// Optional real-model ghost. Wraps the engine on the host tab: when the player
// switched ghost to "real AI", chat messages go to the dev server's /api/ghost
// (which holds the key), and the reply comes back as a `ghostAI` action. The
// engine only runs allowlisted toolkit commands. Any error -> simulated ghost.
// One request at a time, hard cap per page session, never retries.
import type { Action, Engine } from '../contract';
import { AI_VERBS } from './engine';

type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function withAiGhost(engine: Engine, opts: { fetch: FetchLike; sessionId: string; endpoint?: string }): Engine & { ready: Promise<void> } {
  const url = opts.endpoint ?? '/api/ghost';
  let inflight = false;

  const ready = opts.fetch(url, { method: 'GET' })
    .then(async (r) => {
      const j = (r.ok ? await r.json() : null) as { configured?: boolean; model?: string; cap?: number } | null;
      // the Vite SPA fallback answers unknown paths with HTML, so require the real JSON shape
      if (j && typeof j.configured === 'boolean') engine.dispatch({ type: 'aiInfo', configured: j.configured, model: j.model, cap: j.cap });
      else engine.dispatch({ type: 'aiInfo', configured: false });
    })
    .catch(() => engine.dispatch({ type: 'aiInfo', configured: false }));

  function askReal(input: string) {
    const st = engine.getState();
    if (inflight) return engine.dispatch({ type: 'ghostFallback', input, reason: 'still waiting on the last answer' });
    if (st.ai.requests >= st.ai.cap) return engine.dispatch({ type: 'ghostFallback', input, reason: `session cap of ${st.ai.cap} requests reached` });
    if (st.ai.configured === false) return engine.dispatch({ type: 'ghostFallback', input, reason: 'no OPENROUTER_API_KEY on the dev server' });
    engine.dispatch({ type: 'chatUser', input });
    inflight = true;
    const history = engine.getState().chat.slice(-7, -1).filter((m) => m.from !== 'sys').map((m) => ({ from: m.from, text: m.text }));
    opts.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ghost-session': opts.sessionId },
      body: JSON.stringify({ message: input, state: engine.aiContext?.() ?? '', allowed: AI_VERBS, history }),
    })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as { say?: string; why?: string; commands?: unknown; usage?: { total?: number }; model?: string; error?: string } | null;
        if (!r.ok || !j || typeof j.say !== 'string') throw new Error(j?.error ?? `http ${r.status}`);
        engine.dispatch({ type: 'ghostAI', say: j.say, why: j.why ?? '', commands: Array.isArray(j.commands) ? j.commands.filter((c): c is string => typeof c === 'string') : [], tokens: j.usage?.total ?? 0, model: j.model });
      })
      .catch((e: unknown) => engine.dispatch({ type: 'ghostFallback', input, reason: e instanceof Error ? e.message : 'error' }))
      .finally(() => { inflight = false; });
  }

  return {
    ready,
    getState: () => engine.getState(),
    subscribe: (fn) => engine.subscribe(fn),
    aiContext: () => engine.aiContext?.() ?? '',
    dispatch(a: Action) {
      if (a.type === 'chat' && engine.getState().ai.mode === 'real') return askReal(a.input);
      engine.dispatch(a);
    },
  };
}
