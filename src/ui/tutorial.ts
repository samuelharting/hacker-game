// First-run tutorial banner: ghost's one gentle prompt for the current step of the gym job.
import type { Action, GameState } from '../contract';
import { tutorialStep } from '../engine/tutorial';
import { button, el } from './dom';

/** `code` spans in the hint text become <code>. */
function withCode(text: string): DocumentFragment {
  const f = document.createDocumentFragment();
  text.split('`').forEach((part, i) => f.append(i % 2 ? el('code', '', part) : document.createTextNode(part)));
  return f;
}

export function createTutorial(root: HTMLElement, dispatch: (a: Action) => void) {
  const box = el('aside', 'tutorial-banner');
  box.setAttribute('role', 'status');
  box.setAttribute('aria-live', 'polite');
  box.hidden = true;
  root.append(box);
  let key = '';
  return {
    update(s: GameState) {
      const st = s.flags.onsite ? null : tutorialStep(s); // out of the way during the on-site walk
      const next = st ? st.id : '';
      if (next === key) return;
      key = next;
      box.hidden = !st;
      if (!st) return;
      const head = el('div', 'tutorial-head');
      head.append(el('span', 'tutorial-who', 'ghost'), el('span', 'tutorial-step', `tutorial ${st.n}/${st.of}`));
      const text = el('p', 'tutorial-text', st.text);
      const hint = el('p', 'tutorial-hint');
      hint.append(withCode(st.hint));
      const skip = button('skip tutorial', 'tutorial-skip', () => dispatch({ type: 'tutorial', op: 'skip' }));
      box.replaceChildren(head, text, hint, skip);
      box.classList.remove('is-new');
      void box.offsetWidth;
      box.classList.add('is-new');
    },
  };
}
