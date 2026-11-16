import type { GameState } from '../contract';
import { button, el, type View } from './dom';

export function createDebrief(close: () => void): View<GameState> {
  const element = el('div', 'debrief-view');
  return {
    element,
    update(state) {
      element.replaceChildren();
      const items = state.debrief;
      if (!items) {
        element.append(el('div', 'empty-state', 'Finish a contract to receive your debrief.'));
        return;
      }
      const burned = state.jobPhase === 'burned';
      const header = el('div', 'debrief-heading');
      const caseNo = `CASE FILE  #${(state.activeJobId ?? 'job').toUpperCase()}-${String(Math.floor(state.xmr * 1000)).padStart(4, '0')}`;
      header.append(el('span', 'micro-label', caseNo), el('h2', '', burned ? 'Signal lost.' : 'Leave no loose ends.'), el('p', 'dim', `subject: @${state.handle}   ·   classification: EYES ONLY`));
      const stamp = el('div', `dossier-stamp ${burned ? 'stamp-burned' : 'stamp-closed'}`, burned ? 'BURNED' : 'CASE CLOSED');
      element.append(stamp, header);
      for (const item of items) {
        const row = el('article', `debrief-item${item.good ? ' good' : ' bad'}`);
        const content = el('div');
        content.append(el('h3', '', item.topic), el('p', '', item.whatHappened));
        const takeaway = el('div', 'defense-takeaway');
        takeaway.append(el('span', 'micro-label', 'HOW A REAL ADMIN STOPS THIS'), el('p', '', item.realWorld));
        content.append(takeaway);
        row.append(el('span', 'debrief-result', item.good ? '✓' : '×'), content);
        element.append(row);
      }
      element.append(button('close report', 'primary-button', close));
    },
  };
}
