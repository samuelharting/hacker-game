import type { GameState } from '../contract';
import { el, type View } from './dom';

export function createTrace(): View<GameState> {
  const element = el('div', 'trace-view');
  const heading = el('div', 'trace-heading');
  const value = el('span', 'trace-value');
  heading.append(el('span', 'micro-label', 'TRACE'), value);
  // analog needle gauge + oscilloscope waveform
  const gauge = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  gauge.setAttribute('viewBox', '0 0 200 112');
  gauge.setAttribute('class', 'trace-gauge');
  gauge.innerHTML = `
    <path d="M14 100 A86 86 0 0 1 186 100" fill="none" stroke="#2a2f3a" stroke-width="10"/>
    <path d="M14 100 A86 86 0 0 1 100 14" fill="none" stroke="#86ab72" stroke-width="10" opacity=".55"/>
    <path d="M100 14 A86 86 0 0 1 160 39" fill="none" stroke="#c9a227" stroke-width="10" opacity=".6"/>
    <path d="M160 39 A86 86 0 0 1 186 100" fill="none" stroke="#c4513f" stroke-width="10" opacity=".75"/>
    ${Array.from({ length: 11 }, (_, i) => { const a = Math.PI * (1 - i / 10); const x1 = 100 + Math.cos(a) * 74, y1 = 100 - Math.sin(a) * 74, x2 = 100 + Math.cos(a) * 64, y2 = 100 - Math.sin(a) * 64; return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#8d9094" stroke-width="1.5"/>`; }).join('')}
    <line class="needle" x1="100" y1="100" x2="100" y2="24" stroke="#e8e2cf" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="100" cy="100" r="6" fill="#d46a58"/>`;
  const needle = gauge.querySelector('.needle') as SVGLineElement;
  const scope = el('canvas', 'trace-scope');
  scope.width = 400;
  scope.height = 70;
  const sctx = scope.getContext('2d');
  let phaseT = 0;
  let level = 0;
  let raf = 0;
  const drawScope = () => {
    raf = requestAnimationFrame(drawScope);
    if (!sctx || document.hidden || !scope.isConnected) return;
    phaseT += 0.06;
    sctx.fillStyle = '#0c0f0c';
    sctx.fillRect(0, 0, 400, 70);
    sctx.strokeStyle = '#1d2a1d';
    sctx.lineWidth = 1;
    for (let x = 0; x < 400; x += 40) { sctx.beginPath(); sctx.moveTo(x, 0); sctx.lineTo(x, 70); sctx.stroke(); }
    sctx.beginPath(); sctx.moveTo(0, 35); sctx.lineTo(400, 35); sctx.stroke();
    sctx.strokeStyle = level > 70 ? '#d46a58' : level > 40 ? '#d4ad4a' : '#9fc27f';
    sctx.lineWidth = 2;
    sctx.beginPath();
    const amp = 4 + level * 0.28;
    const freq = 0.04 + level * 0.0012;
    for (let x = 0; x <= 400; x += 2) {
      const noise = level > 60 ? (Math.random() - 0.5) * level * 0.12 : 0;
      const y = 35 + Math.sin(x * freq + phaseT * (1 + level / 30)) * amp + noise;
      if (x === 0) sctx.moveTo(x, y); else sctx.lineTo(x, y);
    }
    sctx.stroke();
  };
  raf = requestAnimationFrame(drawScope);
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
  element.append(heading, gauge, scope, meter, phaseRow, el('div', 'section-label', 'MISSION OBJECTIVES'), objectives);
  let objectiveKey = '';
  return {
    element,
    destroy() { cancelAnimationFrame(raf); },
    update(state) {
      const trace = Math.min(100, Math.max(0, state.trace));
      value.replaceChildren(document.createTextNode(Math.floor(trace).toString().padStart(2, '0')), el('small', '', '%'));
      fill.style.width = `${trace}%`;
      level = trace;
      needle.setAttribute('transform', `rotate(${-90 + trace * 1.8} 100 100)`);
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
