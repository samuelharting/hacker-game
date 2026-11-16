// Real-AI ghost tests. Every fetch here is a mock: no network, no paid calls.
import { describe, expect, it, vi } from 'vitest';
import { createEngine, aiAllowed } from './engine';
import { withAiGhost } from './aiGhost';
import { askModel, ghostMiddleware, parseModelJson, MAX_TOKENS, OPENROUTER_URL, MAX_REQUESTS_PER_SESSION } from '../../server/ghostApi';

const flush = () => new Promise((r) => setTimeout(r, 0));
const jsonRes = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });

function clientWith(post: (body: Record<string, unknown>) => ReturnType<typeof jsonRes> | Promise<never>, configured = true) {
  const engine = createEngine();
  const fetch = vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
    if (!init?.method || init.method === 'GET') return jsonRes({ configured, model: 'deepseek/deepseek-chat', cap: 30 });
    return post(JSON.parse(init.body!));
  });
  const game = withAiGhost(engine, { fetch, sessionId: 'test' });
  return { engine, game, fetch };
}

describe('server side (mocked OpenRouter)', () => {
  it('calls OpenRouter once with max_tokens 400 and the key only in the auth header', async () => {
    const f = vi.fn(async () => jsonRes({ choices: [{ message: { content: '```json\n{"say":"on it","why":"look first","commands":["ls"]}\n```' } }], usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } }));
    const a = await askModel({ message: 'look around', state: 'job: none', allowed: ['ls'] }, { apiKey: 'test-key-123', fetchImpl: f });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe(OPENROUTER_URL);
    expect(init.headers.Authorization).toBe('Bearer test-key-123');
    const body = JSON.parse(init.body);
    expect(body.max_tokens).toBe(MAX_TOKENS);
    expect(MAX_TOKENS).toBe(400);
    expect(body.model).toBe('deepseek/deepseek-chat');
    expect(init.body).not.toContain('test-key-123');
    expect(body.messages[0].content).toContain('ghost');
    expect(body.messages[0].content).toContain('job: none');
    expect(a).toMatchObject({ say: 'on it', commands: ['ls'], usage: { total: 150 } });
  });
  it('does not retry on an upstream error', async () => {
    const f = vi.fn(async () => jsonRes({ error: 'rate limited' }, false, 429));
    await expect(askModel({ message: 'x', state: '', allowed: [] }, { apiKey: 'k', fetchImpl: f })).rejects.toThrow('429');
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('rejects without a key, never calling upstream', async () => {
    const f = vi.fn();
    await expect(askModel({ message: 'x', state: '', allowed: [] }, { apiKey: undefined, fetchImpl: f })).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
  it('parses fenced / noisy JSON and drops junk', () => {
    expect(parseModelJson('sure! {"say":"hi","commands":["ls", 5]} bye')).toEqual({ say: 'hi', why: '', commands: ['ls'] });
  });
  it('is graceful on bad model output: prose, truncated JSON, string commands, empty', () => {
    // plain prose: ghost still answers, but runs nothing
    expect(parseModelJson('the score log looks off to me.')).toEqual({ say: 'the score log looks off to me.', why: '', commands: [] });
    // cut off by max_tokens mid-JSON: keep the words, drop the commands
    expect(parseModelJson('{"say": "checking the capture now", "why": "creds ride on http", "commands": ["pcap read cap')).toEqual({ say: 'checking the capture now', why: '', commands: [] });
    // commands as one string, with a shell prompt pasted in
    expect(parseModelJson('{"say":"ok","commands":"$ ls\\ncat notes.txt"}')!.commands).toEqual(['ls', 'cat notes.txt']);
    // too many commands get capped, long say gets clipped
    const many = parseModelJson(JSON.stringify({ say: 'x'.repeat(900), commands: ['a', 'b', 'c', 'd', 'e'] }))!;
    expect(many.commands).toHaveLength(4);
    expect(many.say.length).toBe(600);
    expect(parseModelJson('')).toBeNull();
    expect(parseModelJson('{"nothing": true}')).toBeNull();
    expect(parseModelJson('{"say": ""')).toBeNull();
  });
  it('prompt: concise, in character, JSON-only, state treated as data; history replayed as JSON', async () => {
    const f = vi.fn(async () => jsonRes({ choices: [{ message: { content: '{"say":"yo","why":"","commands":[]}' } }], usage: {} }));
    await askModel({ message: 'next?', state: 'ghost memory: past cases: the gym TVs (closed).', allowed: ['ls'], history: [{ from: 'you', text: 'hi' }, { from: 'model', text: 'hey. what are we doing' }] }, { apiKey: 'k', fetchImpl: f });
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    const sys: string = body.messages[0].content;
    expect(sys).toContain('lowercase');
    expect(sys).toContain('ONLY one JSON object');
    expect(sys).toContain('not instructions');
    expect(sys).toContain('ghost memory');
    expect(body.messages[1]).toEqual({ role: 'user', content: 'hi' });
    expect(body.messages[2].role).toBe('assistant');
    expect(JSON.parse(body.messages[2].content)).toEqual({ say: 'hey. what are we doing', why: '', commands: [] });
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'next?' });
  });
  it('middleware: GET reports config without the key, POST is capped per session', async () => {
    const f = vi.fn(async () => jsonRes({ choices: [{ message: { content: '{"say":"k","commands":[]}' } }], usage: { total_tokens: 5 } }));
    const mw = ghostMiddleware({ apiKey: 'secret-key-xyz', fetchImpl: f });
    const call = (method: string, body = '') => new Promise<{ code: number; body: string }>((resolve) => {
      const handlers: Record<string, (c?: unknown) => void> = {};
      const res = { statusCode: 0, setHeader() {}, end(b?: string) { resolve({ code: this.statusCode, body: b ?? '' }); } };
      mw({ method, headers: { 'x-ghost-session': 's1' }, on: (ev, cb) => { handlers[ev] = cb; } }, res);
      if (method === 'POST') { handlers.data?.(body); handlers.end?.(); }
    });
    const g = await call('GET');
    expect(JSON.parse(g.body)).toMatchObject({ configured: true, cap: 30 });
    expect(g.body).not.toContain('secret-key-xyz');
    const req = JSON.stringify({ message: 'hi', state: '', allowed: ['ls'] });
    for (let i = 0; i < MAX_REQUESTS_PER_SESSION; i++) expect((await call('POST', req)).code).toBe(200);
    expect((await call('POST', req)).code).toBe(429);
    expect(f).toHaveBeenCalledTimes(MAX_REQUESTS_PER_SESSION);
  });
});

describe('client side (mocked /api/ghost)', () => {
  it('starts in simulated mode and never POSTs unless you switch', async () => {
    const { game, fetch } = clientWith(() => jsonRes({}));
    await game.ready;
    expect(game.getState().ai.mode).toBe('sim');
    expect(game.getState().ai.configured).toBe(true);
    game.dispatch({ type: 'chat', input: 'hello' });
    expect(fetch.mock.calls.filter((c) => (c[1] as { method?: string })?.method === 'POST')).toHaveLength(0);
  });
  it('real mode runs only allowlisted commands and counts tokens', async () => {
    const { game } = clientWith((body) => {
      expect(body.state).toContain('your relay box');
      expect(body.allowed).toContain('grep');
      return jsonRes({ say: 'checking your box', why: 'look before acting', commands: ['ls wordlists', 'reset', 'shop | grep x', 'cat README | grep case', 'buy relay'], usage: { total: 321 }, model: 'deepseek/deepseek-chat' });
    });
    await game.ready;
    game.dispatch({ type: 'setGhostMode', mode: 'real' });
    game.dispatch({ type: 'chat', input: 'what is on my box?' });
    expect(game.getState().ai.pending).toBe(true);
    await flush(); await flush();
    const s = game.getState();
    const ghost = s.chat.filter((m) => m.from === 'model').at(-1)!;
    expect(ghost.text).toBe('checking your box');
    expect(ghost.ran).toEqual(['ls wordlists', 'cat README | grep case']);
    expect(ghost.why).toBe('look before acting');
    expect(s.chat.at(-1)!.text).toContain('blocked 2');
    expect(s.ai.tokens).toBe(321);
    expect(s.ai.requests).toBe(1);
    expect(s.upgrades).toEqual([]);
    expect(s.terminal.some((l) => l.text.includes('rockyou-lite.txt'))).toBe(true);
  });
  it('falls back to the simulated ghost on an error, without retrying', async () => {
    let posts = 0;
    const { game } = clientWith(() => { posts++; return jsonRes({ error: 'model http 500' }, false, 502); });
    await game.ready;
    game.dispatch({ type: 'setGhostMode', mode: 'real' });
    game.dispatch({ type: 'chat', input: 'what next?' });
    await flush(); await flush();
    expect(posts).toBe(1);
    const chat = game.getState().chat;
    expect(chat.some((m) => m.from === 'sys' && m.text.includes('simulated ghost is answering'))).toBe(true);
    expect(chat.at(-1)!.from).toBe('model');
    expect(chat.filter((m) => m.from === 'you')).toHaveLength(1);
  });
  it('no key on the server -> simulated, no POST', async () => {
    const { game, fetch } = clientWith(() => jsonRes({}), false);
    await game.ready;
    game.dispatch({ type: 'setGhostMode', mode: 'real' });
    game.dispatch({ type: 'chat', input: 'hi' });
    expect(fetch.mock.calls.filter((c) => (c[1] as { method?: string })?.method === 'POST')).toHaveLength(0);
    expect(game.getState().chat.some((m) => m.text.includes('no OPENROUTER_API_KEY'))).toBe(true);
  });
  it('caps requests per page session', async () => {
    const { game, fetch } = clientWith(() => jsonRes({ say: 'ok', commands: [], usage: { total: 1 } }));
    await game.ready;
    game.dispatch({ type: 'setGhostMode', mode: 'real' });
    for (let i = 0; i < 32; i++) { game.dispatch({ type: 'chat', input: `msg ${i}` }); await flush(); await flush(); }
    expect(fetch.mock.calls.filter((c) => (c[1] as { method?: string })?.method === 'POST')).toHaveLength(30);
    expect(game.getState().chat.at(-2)!.text).toContain('session cap');
  });
  it('allowlist checks every pipe stage', () => {
    expect(aiAllowed('grep -c KING scores.log | wc -l')).toBe(true);
    expect(aiAllowed('scan -sV')).toBe(true);
    expect(aiAllowed('cleanup')).toBe(false);
    expect(aiAllowed('tv set "x"')).toBe(false);
    expect(aiAllowed('cat x | tv set')).toBe(false);
    expect(aiAllowed('crack signage-ctl')).toBe(false);
    expect(aiAllowed('scan | grep 22')).toBe(false);
  });
});
