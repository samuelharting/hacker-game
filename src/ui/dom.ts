export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(label: string, className = '', onClick?: () => void): HTMLButtonElement {
  const node = el('button', className, label);
  node.type = 'button';
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

const paths = {
  terminal: 'm4 5 6 7-6 7m9 0h7',
  ai: 'M5 5h14v11H9l-4 4V5Zm4 5h.01M15 10h.01M9 13h6',
  forum: 'M4 4h16v13H9l-5 4V4Zm4 5h8m-8 4h5',
  trace: 'M3 12h4l3-8 4 16 3-8h4',
  map: 'M6 6h.01M18 6h.01M12 18h.01M7 7l4 9m6-9-4 9M8 6h8M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  debrief: 'M8 3h8v3h4v15H4V6h4m0-3v5h8V3M8 12l2 2 5-4m-7 8h8',
  pcap: 'M3 18h18M5 18c4-1 6-6 7-13 2 6 4 11 8 13M3 21h4m4 0h4m4 0h2',
  popout: 'M14 3h7v7m0-7L11 13M10 4H4v16h16v-6',
  minus: 'M5 12h14',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M6 18 18 6',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5V10Zm7 4v3',
} as const;

export type IconName = keyof typeof paths;
export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

export function iconButton(name: IconName, label: string, onClick: () => void): HTMLButtonElement {
  const node = button('', 'icon-button', onClick);
  node.title = label;
  node.setAttribute('aria-label', label);
  node.append(icon(name));
  return node;
}

export function scrollBottom(node: HTMLElement): void {
  node.scrollTop = node.scrollHeight;
}

export interface View<T> {
  element: HTMLElement;
  update(state: T): void;
  show?(): void;
  destroy?(): void;
}
