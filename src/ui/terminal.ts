import type { Action, GameState, TermLine } from '../contract';
import { el, scrollBottom, type View } from './dom';

export function createTerminal(dispatch: (action: Action) => void): View<GameState> {
  const element = el('div', 'terminal-view');
  const banner = el('div', 'terminal-banner');
  banner.append(el('span', 'connection-dot'), el('span', '', 'LOCAL SHELL'), el('span', 'terminal-path', '~/undercity'));
  const output = el('div', 'terminal-output');
  output.setAttribute('role', 'log');
  output.setAttribute('aria-label', 'Terminal scrollback');
  const form = el('form', 'terminal-input');
  const prompt = el('label', 'prompt', '❯');
  const input = el('input');
  input.id = 'terminal-command';
  input.name = 'command';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Terminal command');
  input.placeholder = 'type help to get started';
  prompt.htmlFor = input.id;
  const cursor = el('span', 'block-cursor', ' ');
  const inputWrap = el('div', 'terminal-input-wrap');
  inputWrap.append(input, cursor);
  form.append(prompt, inputWrap, el('span', 'input-hint', '↵'));
  const footer = el('div', 'panel-footer');
  footer.append(el('span', '', '↑↓ history'), el('span', '', 'all systems fictional'));
  element.append(banner, output, form, footer);

  let rendered: TermLine[] = [];
  const pending: { node: HTMLElement; text: string; cursor: number }[] = [];
  const history: string[] = [];
  let historyIndex = 0;
  let draft = '';
  let frame = 0;
  let lastTime = 0;
  let budget = 0;
  const measure = document.createElement('canvas').getContext('2d');
  function updateCursor(): void {
    if (!measure) return;
    measure.font = getComputedStyle(input).font;
    const prefix = input.value.slice(0, input.selectionStart ?? input.value.length);
    const left = measure.measureText(prefix).width - input.scrollLeft;
    cursor.style.left = `${Math.max(0, Math.min(input.clientWidth - 8, left))}px`;
  }
  for (const name of ['input', 'keyup', 'click', 'scroll', 'focus']) input.addEventListener(name, updateCursor);

  function animate(now: number): void {
    budget += Math.min((now - lastTime) / 1000, 0.1) * 400;
    lastTime = now;
    while (pending.length && budget >= 1) {
      const line = pending[0];
      const count = Math.min(Math.floor(budget), line.text.length - line.cursor);
      line.cursor += count;
      budget -= count;
      line.node.textContent = line.text.slice(0, line.cursor);
      if (line.cursor >= line.text.length) pending.shift();
    }
    scrollBottom(output);
    frame = pending.length ? requestAnimationFrame(animate) : 0;
  }
  function skip(): void {
    for (const line of pending) line.node.textContent = line.text;
    pending.length = 0;
    cancelAnimationFrame(frame);
    frame = 0;
    scrollBottom(output);
  }
  window.addEventListener('keydown', skip);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    skip();
    if (history.at(-1) !== text) history.push(text);
    historyIndex = history.length;
    draft = '';
    input.value = '';
    updateCursor();
    dispatch({ type: 'term', input: text });
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Tab') event.preventDefault();
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (historyIndex === history.length) draft = input.value;
    historyIndex = Math.max(0, Math.min(history.length, historyIndex + (event.key === 'ArrowUp' ? -1 : 1)));
    input.value = historyIndex === history.length ? draft : history[historyIndex];
    input.setSelectionRange(input.value.length, input.value.length);
    updateCursor();
  });
  return {
    element,
    show() { scrollBottom(output); },
    update(state) {
      let unchanged = 0;
      while (unchanged < rendered.length && unchanged < state.terminal.length &&
        rendered[unchanged].text === state.terminal[unchanged].text && rendered[unchanged].kind === state.terminal[unchanged].kind) unchanged++;
      if (unchanged === rendered.length && unchanged === state.terminal.length) return;
      const initial = rendered.length === 0;
      if (unchanged < rendered.length) {
        skip();
        while (output.children.length > unchanged) output.lastElementChild?.remove();
      }
      for (const line of state.terminal.slice(unchanged)) {
        const node = el('div', `term-line term-${line.kind}`);
        output.append(node);
        if (!initial && line.kind === 'out' && line.text.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          pending.push({ node, text: line.text, cursor: 0 });
        } else node.textContent = line.text || '\u00a0';
      }
      rendered = state.terminal.map(line => ({ ...line }));
      if (pending.length && !frame) {
        lastTime = performance.now();
        budget = 0;
        frame = requestAnimationFrame(animate);
      }
      scrollBottom(output);
    },
    destroy() {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', skip);
    },
  };
}
