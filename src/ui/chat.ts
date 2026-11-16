import type { Action, ChatMsg, GameState } from '../contract';
import { button, el, icon, scrollBottom, type View } from './dom';
import { trustLabel, trustScore } from '../engine/ghostMemory';

export function createChat(dispatch: (action: Action) => void): View<GameState> {
  const element = el('div', 'chat-view');
  const identity = el('div', 'ghost-identity');
  const avatar = el('div', 'ghost-avatar', 'g_');
  const info = el('div');
  info.append(el('strong', '', 'ghost'), el('div', 'dim', 'end-to-end encrypted · disappearing msgs on'));
  const status = el('span', 'status-tag', '● ONLINE');
  // settings: simulated ghost (default) or the real model through the dev server
  const modeBox = el('div', 'ghost-mode');
  modeBox.setAttribute('role', 'group');
  modeBox.setAttribute('aria-label', 'Ghost model');
  const simBtn = button('simulated', 'mode-btn', () => dispatch({ type: 'setGhostMode', mode: 'sim' }));
  const realBtn = button('real AI', 'mode-btn', () => dispatch({ type: 'setGhostMode', mode: 'real' }));
  modeBox.append(simBtn, realBtn);
  identity.append(avatar, info, modeBox, status);
  // trust meter: share of ghost's slips you made it re-check (all time)
  const trust = el('div', 'ghost-trust');
  const trustBar = el('div', 'trust-bar');
  const trustFill = el('div', 'trust-fill');
  trustBar.append(trustFill);
  trustBar.setAttribute('role', 'meter');
  trustBar.setAttribute('aria-label', 'Slips you caught');
  trustBar.setAttribute('aria-valuemin', '0');
  trustBar.setAttribute('aria-valuemax', '100');
  const trustText = el('span', 'trust-text', 'no slips yet');
  trust.append(el('span', 'trust-label', 'trust check'), trustBar, trustText);
  trust.title = 'how often you caught ghost using a wrong flag (ask "are you sure?" after a triage)';
  const messages = el('div', 'chat-messages');
  messages.setAttribute('role', 'log');
  messages.setAttribute('aria-label', 'Chat with ghost');
  const thinking = el('div', 'thinking');
  const dots = el('span', 'typing-dots');
  dots.append(el('i'), el('i'), el('i'));
  thinking.append(dots, el('span', 'typing-label', 'ghost is typing'));
  thinking.hidden = true;
  const form = el('form', 'chat-form');
  const input = el('textarea');
  input.rows = 1;
  input.name = 'message';
  input.placeholder = 'Tell ghost what you have in mind…';
  input.setAttribute('aria-label', 'Message ghost');
  const send = button('', 'send-button');
  send.type = 'submit';
  send.title = 'Send message';
  send.setAttribute('aria-label', 'Send message');
  send.append(icon('arrow'));
  form.append(input, send);
  const footer = el('div', 'panel-footer');
  const modelTag = el('span', 'model-tag', 'SIMULATED MODEL / v0.1');
  const tokenTag = el('span', 'token-tag', 'verify everything.');
  footer.append(modelTag, tokenTag);
  element.append(identity, trust, messages, thinking, form, footer);

  let seen: ChatMsg[] = [];
  let queue: ChatMsg[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let awaiting = false;
  let offline = false;

  function append(msg: ChatMsg): void {
    const row = el('div', `chat-row row-${msg.from}`);
    if (msg.from === 'model') row.append(el('span', 'mini-avatar', 'g_'));
    const bubble = el('article', `chat-bubble from-${msg.from}`);
    if (msg.from === 'sys') {
      const m = msg.text.match(/^([a-z0-9_ ]{2,20}):/i);
      bubble.append(el('div', 'chat-speaker', m ? m[1].replace(/_/g, ' ') : 'system'));
    }
    bubble.append(el('p', '', msg.text));
    const now = new Date();
    const stamp = el('span', 'chat-time', `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}${msg.from === 'you' ? '  ✓✓' : ''}`);
    if (msg.ran?.length) {
      const ran = el('div', 'ran-commands');
      ran.append(el('span', 'micro-label', 'RAN'));
      for (const command of msg.ran) ran.append(el("code", "", command));
      if (msg.why) ran.append(el('span', 'ran-why', `why: ${msg.why}`));
      bubble.append(ran);
    }
    if (msg.explain) {
      const note = el('details', 'mentor-note');
      note.append(el('summary', '', 'why this works'), el('p', '', msg.explain));
      bubble.append(note);
    }
    bubble.append(stamp);
    row.append(bubble);
    messages.append(row);
    scrollBottom(messages);
  }
  function drain(): void {
    if (timer) return;
    while (queue.length && queue[0].from !== 'model') append(queue.shift()!);
    if (!queue.length) {
      thinking.hidden = !awaiting;
      return;
    }
    thinking.hidden = false;
    timer = setTimeout(() => {
      timer = undefined;
      const next = queue.shift();
      if (next) append(next);
      awaiting = false;
      drain();
    }, 600);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || offline) return;
    input.value = '';
    awaiting = true;
    thinking.hidden = false;
    dispatch({ type: 'chat', input: text });
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  return {
    element,
    show() { scrollBottom(messages); },
    update(state) {
      offline = state.flags.aiOffline === true || state.flags.ghostOffline === true;
      status.textContent = offline ? '○ OFFLINE' : '● ONLINE';
      status.classList.toggle('offline', offline);
      input.disabled = offline;
      send.disabled = offline;
      input.placeholder = offline ? 'ghost is offline. You’re on your own.' : 'Tell ghost what you have in mind…';
      const mem = state.ghost;
      const score = mem ? trustScore(mem) : null;
      trustFill.style.width = `${score ?? 0}%`;
      trustBar.setAttribute('aria-valuenow', String(score ?? 0));
      trust.classList.toggle('low', score !== null && score < 40);
      trust.classList.toggle('mid', score !== null && score >= 40 && score < 75);
      trustText.textContent = mem && score !== null ? `caught ${mem.caught}/${mem.slips} · ${trustLabel(mem)}` : 'no slips yet';
      const ai = state.ai;
      simBtn.classList.toggle('active', ai.mode === 'sim');
      realBtn.classList.toggle('active', ai.mode === 'real');
      simBtn.setAttribute('aria-pressed', String(ai.mode === 'sim'));
      realBtn.setAttribute('aria-pressed', String(ai.mode === 'real'));
      realBtn.title = ai.configured === false ? 'no OPENROUTER_API_KEY on the dev server: real mode will fall back to simulated' : `real model via OpenRouter (${ai.model})`;
      realBtn.classList.toggle('unavailable', ai.configured === false);
      modelTag.textContent = ai.mode === 'real' ? `REAL / ${ai.model.split('/').pop()}${ai.configured === false ? ' (no key)' : ''}` : 'SIMULATED MODEL / v0.1';
      tokenTag.textContent = ai.mode === 'real' || ai.tokens ? `${ai.tokens.toLocaleString()} tok · ${ai.requests}/${ai.cap} req` : 'verify everything.';
      if (ai.pending) { awaiting = true; thinking.hidden = false; }
      const samePrefix = seen.length <= state.chat.length && seen.every((msg, index) => JSON.stringify(msg) === JSON.stringify(state.chat[index]));
      if (!samePrefix) {
        clearTimeout(timer);
        timer = undefined;
        queue = [];
        awaiting = false;
        messages.replaceChildren();
        state.chat.forEach(append);
        thinking.hidden = true;
      } else {
        // Existing transcript is immediate; new model replies get a short thinking beat.
        const incoming = state.chat.slice(seen.length);
        if (!seen.length && !awaiting) incoming.forEach(append);
        else {
          queue.push(...incoming);
          if (incoming.some(msg => msg.from === 'model' || msg.from === 'sys')) awaiting = false;
          drain();
        }
      }
      seen = structuredClone(state.chat);
    },
    destroy() { clearTimeout(timer); },
  };
}
