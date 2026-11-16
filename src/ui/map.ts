import type { GameState, MapNode } from '../contract';
import { el, type View } from './dom';

const ns = 'http://www.w3.org/2000/svg';
function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

export function createMap(): View<GameState> {
  const element = el('div', 'map-view');
  const top = el('div', 'map-heading');
  const count = el('span', 'micro-label');
  top.append(el('span', 'dim', 'NETWORK TOPOLOGY'), count);
  const svg = svgNode('svg', { viewBox: '0 0 420 240', role: 'img', 'aria-label': 'Discovered fictional network nodes' });
  const empty = el('div', 'map-empty', 'Run scan to discover the network.');
  const footer = el('div', 'map-legend');
  footer.append(el('span', 'owned-key', '● owned'), el('span', '', '○ discovered'), el('span', 'dim', 'LOCAL SIMULATION'));
  element.append(top, svg, empty, footer);
  // Stable slots keep existing nodes in place when a new one is discovered.
  const slots = new Map<string, number>();
  return {
    element,
    update(state) {
      const nodes = state.map.filter(node => node.discovered);
      const origin = nodes.find(node => node.kind === 'you');
      const others = nodes.filter(node => node !== origin);
      for (const node of others) if (!slots.has(node.id)) slots.set(node.id, slots.size);
      count.textContent = `${nodes.length.toString().padStart(2, '0')} NODES`;
      empty.hidden = others.length > 0;
      const positions = new Map<string, { x: number; y: number }>();
      if (origin) positions.set(origin.id, { x: 210, y: 120 });
      for (const node of others) {
        const slot = slots.get(node.id)!;
        const angle = -Math.PI / 2 + (slot % 6) * Math.PI / 3;
        const ring = Math.floor(slot / 6);
        positions.set(node.id, { x: 210 + Math.cos(angle) * Math.max(70, 160 - ring * 32), y: 110 + Math.sin(angle) * Math.max(35, 78 - ring * 16) });
      }
      svg.replaceChildren();
      const drawn = new Set<string>();
      for (const node of nodes) for (const link of node.links) {
        const from = positions.get(node.id);
        const to = positions.get(link);
        const key = [node.id, link].sort().join('|');
        if (!from || !to || drawn.has(key)) continue;
        drawn.add(key);
        svg.append(svgNode('line', { x1: String(from.x), y1: String(from.y), x2: String(to.x), y2: String(to.y), class: 'map-link' }));
      }
      function draw(node: MapNode): void {
        const position = positions.get(node.id)!;
        const group = svgNode('g', { class: `map-node${node.owned ? ' owned' : ''}${node.kind === 'you' ? ' you-node' : ''}`, transform: `translate(${position.x}, ${position.y})` });
        const title = svgNode('title', {});
        title.textContent = `${node.label} · ${node.kind} · ${node.owned ? 'owned' : 'discovered'}`;
        if (node.kind === 'you') group.append(svgNode('circle', { r: '18', class: 'map-origin-ring' }));
        group.append(title, svgNode('circle', { r: node.kind === 'you' ? '9' : '6' }));
        const text = svgNode('text', { y: '27', 'text-anchor': 'middle' });
        const address = node.label.match(/\s+(\d+\.\d+\.\d+\.\d+)$/);
        text.textContent = address ? node.label.slice(0, address.index) : node.label;
        const label = svgNode('text', { y: '39', 'text-anchor': 'middle', class: 'map-kind' });
        label.textContent = node.kind === 'you' ? 'LOCALHOST' : address ? `${address[1]} / ${node.kind.toUpperCase()}` : node.kind.toUpperCase();
        group.append(text, label);
        svg.append(group);
      }
      nodes.forEach(draw);
    },
  };
}
