// Finale ending card: a short full-screen title card per ending, over the room.
// "stay" closes it (the room itself shows the ending), "new game" resets.
import type { Action, GameState } from '../contract';
import { ENDINGS } from '../engine/missions/whoSetYouUp';
import { button, el } from './dom';

export function createEnding(root: HTMLElement, dispatch: (a: Action) => void) {
  const card = el('div', 'ending-screen');
  card.hidden = true;
  const tag = button('', 'ending-tag', () => show());
  tag.hidden = true;
  root.append(card, tag);
  let shown: string | null = null;
  let current: GameState['ending'] = null;

  function show() {
    if (!current) return;
    const e = ENDINGS[current];
    card.replaceChildren();
    card.dataset.ending = current;
    const inner = el('div', 'ending-inner');
    inner.append(
      el('span', 'micro-label', 'UNDERCITY // FINAL ENTRY'),
      el('h1', '', e.title),
      ...e.lines.map((l) => el('p', '', l)),
      el('div', 'ending-sub', current === 'dark' ? 'the end.' : current === 'flip' ? 'the end. (or the start: new game+ is on the board.)' : 'the end. the board remembers.'),
    );
    const actions = el('div', 'ending-actions');
    actions.append(
      button('stay in the room', 'text-button', () => { card.hidden = true; tag.hidden = false; }),
      button('new game', 'primary-button', () => { card.hidden = true; tag.hidden = true; shown = null; dispatch({ type: 'reset' }); }),
    );
    inner.append(actions);
    card.append(inner);
    card.hidden = false;
    tag.hidden = true;
  }

  return {
    update(s: GameState) {
      current = s.ending;
      if (!s.ending) {
        card.hidden = true;
        tag.hidden = true;
        shown = null;
        return;
      }
      tag.textContent = `THE END // ${ENDINGS[s.ending].title}  ·  show`;
      if (shown !== s.ending) {
        shown = s.ending;
        // let the debrief land first, then the title card
        setTimeout(show, 600);
      }
    },
  };
}
