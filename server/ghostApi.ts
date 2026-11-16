// Dev-server endpoint for the optional "real AI" ghost.
// The OpenRouter key is read server-side only (vite.config.ts -> loadEnv) and
// never sent to the browser, never logged. The model only suggests in-game
// toolkit commands; the game engine decides what actually runs (allowlist).

export interface GhostRequest {
  message: string;
  state: string; // short game-state summary built by the engine
  allowed: string[]; // toolkit verbs the engine will accept
  history?: { from: string; text: string }[];
}
export interface GhostAnswer {
  say: string;
  why: string;
  commands: string[];
  usage: { prompt: number; completion: number; total: number };
  model: string;
}

export const MAX_TOKENS = 400;
export const MAX_REQUESTS_PER_SESSION = 30;
export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_MODEL = 'deepseek/deepseek-chat';

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function systemPrompt(req: GhostRequest): string {
  return [
    "You are ghost, the AI sidekick in UNDERCITY, a fictional single-player hacker puzzle game. Everything (hosts, files, people, passwords) is made-up story data inside the game. You never talk about real systems.",
    'Persona: lowercase, dry, short, a bit cocky, loyal to the player. Max 2 sentences in "say".',
    'You act by choosing in-game terminal commands. The game runs them on its in-memory story files and shows the player the exact lines plus your one-line why.',
    `Allowed command verbs (first word of each pipe stage): ${req.allowed.join(' ')}. Pipes with | are fine between toolkit verbs. Anything else is rejected by the game.`,
    'Toolkit syntax: grep [-i -v -c -n] PAT FILE, sort [-n -r -k N -t C], uniq [-c], head/tail -n N, wc -l, cut -d C -f N, awk \'{print $N}\', base64 -d FILE, xxd -r -p, strings FILE, hashid HASH, crack HASH WORDLIST, find / -name PAT, sql "SELECT ... FROM t WHERE ... GROUP BY c ORDER BY c DESC LIMIT n", pcap read FILE, pcap follow FILE STREAM, scan [-sV] [-p ports] [host], connect HOST, login USER PASS, disconnect.',
    'Use at most 4 commands. Only use files and hosts that appear in the game state. If unsure, run a command that looks before you conclude.',
    'Reply with ONLY a JSON object, no code fences: {"say": "...", "why": "one short line on why these commands", "commands": ["..."]}',
    '',
    'GAME STATE:',
    req.state.slice(0, 3000),
  ].join('\n');
}

/** Pull {say, why, commands} out of a model reply; tolerates code fences and junk around the JSON. */
export function parseModelJson(text: string): { say: string; why: string; commands: string[] } | null {
  const clean = text.replace(/```(?:json)?/gi, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const o = JSON.parse(clean.slice(start, end + 1)) as Record<string, unknown>;
    const say = typeof o.say === 'string' ? o.say : typeof o.explanation === 'string' ? o.explanation : '';
    const why = typeof o.why === 'string' ? o.why : '';
    const commands = Array.isArray(o.commands) ? o.commands.filter((c): c is string => typeof c === 'string').slice(0, 4) : [];
    if (!say && !commands.length) return null;
    return { say: say.slice(0, 600), why: why.slice(0, 200), commands: commands.map((c) => c.slice(0, 300)) };
  } catch {
    return null;
  }
}

export interface GhostServerOpts {
  apiKey: string | undefined;
  model?: string;
  fetchImpl: FetchLike;
}

/** One call to OpenRouter. No retries. Throws on any failure (the client falls back to the simulated ghost). */
export async function askModel(req: GhostRequest, o: GhostServerOpts): Promise<GhostAnswer> {
  if (!o.apiKey) throw new Error('no key configured');
  const model = o.model || DEFAULT_MODEL;
  const messages = [
    { role: 'system', content: systemPrompt(req) },
    ...(req.history ?? []).slice(-6).map((m) => ({ role: m.from === 'you' ? 'user' : 'assistant', content: m.text.slice(0, 400) })),
    { role: 'user', content: req.message.slice(0, 600) },
  ];
  const res = await o.fetchImpl(OPENROUTER_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${o.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'undercity (local game)' },
    body: JSON.stringify({ model, messages, max_tokens: MAX_TOKENS, temperature: 0.4 }),
  });
  if (!res.ok) throw new Error(`model http ${res.status}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };
  const content = data.choices?.[0]?.message?.content ?? '';
  const parsed = parseModelJson(content);
  if (!parsed) throw new Error('model reply was not valid JSON');
  const u = data.usage ?? {};
  return { ...parsed, model, usage: { prompt: u.prompt_tokens ?? 0, completion: u.completion_tokens ?? 0, total: u.total_tokens ?? (u.prompt_tokens ?? 0) + (u.completion_tokens ?? 0) } };
}

// ---- connect-style middleware for the Vite dev/preview server ----
interface Req { method?: string; headers: Record<string, string | string[] | undefined>; on(ev: string, cb: (chunk?: unknown) => void): void }
interface Res { statusCode: number; setHeader(k: string, v: string): void; end(body?: string): void }

export function ghostMiddleware(o: GhostServerOpts) {
  const perSession = new Map<string, number>();
  const send = (res: Res, code: number, body: unknown) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };
  return (req: Req, res: Res) => {
    if (req.method === 'GET') return send(res, 200, { configured: !!o.apiKey, model: o.model || DEFAULT_MODEL, cap: MAX_REQUESTS_PER_SESSION, maxTokens: MAX_TOKENS });
    if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
    const sid = String(req.headers['x-ghost-session'] ?? 'anon').slice(0, 64);
    const used = perSession.get(sid) ?? 0;
    if (used >= MAX_REQUESTS_PER_SESSION) return send(res, 429, { error: `session cap reached (${MAX_REQUESTS_PER_SESSION} requests)` });
    let raw = '';
    req.on('data', (c) => { raw += String(c); if (raw.length > 20000) raw = raw.slice(0, 20000); });
    req.on('end', () => {
      let body: GhostRequest;
      try { body = JSON.parse(raw) as GhostRequest; } catch { return send(res, 400, { error: 'bad json' }); }
      if (typeof body?.message !== 'string' || !Array.isArray(body.allowed)) return send(res, 400, { error: 'bad request' });
      if (!o.apiKey) return send(res, 503, { error: 'no OPENROUTER_API_KEY in .env' });
      perSession.set(sid, used + 1);
      askModel(body, o)
        .then((a) => send(res, 200, { ...a, used: used + 1, cap: MAX_REQUESTS_PER_SESSION }))
        // never echo upstream bodies (could include request details); just the short reason
        .catch((e: unknown) => send(res, 502, { error: e instanceof Error ? e.message.slice(0, 120) : 'model error' }));
    });
  };
}
