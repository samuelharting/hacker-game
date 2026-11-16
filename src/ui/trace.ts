import type { GameState } from '../contract';
import { el, type View } from './dom';

export function createTrace(): View<GameState> {
  const element = el('div', 'trace-view');
  const heading = el('div', 'trace-heading');
  const value = el('span', 'trace-value');
  heading.append(el('span', 'micro-label', 'TRACE'), value);
  const meter = el('div', 'trace-meter');
  meter.setAttribute('role', 'progressbar');
  meter.setAttribute('aria-label', 'Trace level');
  meter.setAttribute('aria-valuemin', '0');
  meter.setAttribute('aria-valuemax', '100');
  const fill = el('div', 'trace-fill');
  meter.append(fill);
  const phaseRow = el('div', 'phase-row');
  const phase = el('span', 'phase-label');
  const activity = el('span', 'dim');
  phaseRow.append(phase, activity);
  const objectives = el('div', 'objectives');
  element.append(heading, meter, phaseRow, el('div', 'section-label', 'MISSION OBJECTIVES'), objectives);
  let objectiveKey = '';
  return {
    element,
    update(state) {
      const trace = Math.min(100, Math.max(0, state.trace));
      value.replaceChildren(document.createTextNode(Math.floor(trace).toString().padStart(2, '0')), el('small', '', '%'));
      fill.style.width = `${trace}%`;
      element.style.setProperty('--trace-color', trace > 70 ? 'var(--red)' : trace > 40 ? 'var(--amber)' : 'var(--green)');
      element.classList.toggle('trace-critical', trace > 70);
      meter.setAttribute('aria-valuenow', trace.toFixed(1));
      phase.textContent = `● ${state.jobPhase.toUpperCase()}`;
      activity.textContent = state.traceRate > 0 && ['inside', 'exfil'].includes(state.jobPhase) ? `+${state.traceRate.toFixed(1)} / sec` : 'signal quiet';
      const key = JSON.stringify(state.objectives);
      if (key === objectiveKey) return;
      objectiveKey = key;
      objectives.replaceChildren();
      if (!state.objectives.length) objectives.append(el('p', 'empty-state', 'Take a contract to begin.'));
      for (const objective of state.objectives) {
        const row = el('div', `objective${objective.done ? ' complete' : ''}`);
        row.append(el('span', 'objective-check', objective.done ? '✓' : '·'), el('span', '', objective.text));
        objectives.append(row);
      }
    },
  };
}
