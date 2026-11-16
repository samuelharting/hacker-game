// "sharkfin": the Wireshark-style packet viewer window. Reads the fake capture
// the engine has open (state.pcap); every change goes back through the engine
// so pop-outs, the den CRT and ghost all see the same view.
import type { Action, GameState, PcapPacket } from '../contract';
import { compileFilter, filterPackets, followStream, hexRows, packetBytes, packetDetail, isTcp, isUdp } from '../engine/pcap';
import { button, el, type View } from './dom';

const QUICK = ['http', 'tcp.port == 8080', 'dns', '!tcp', 'frame contains "pass"'];

function rowClass(p: PcapPacket): string {
  const pr = p.proto.toLowerCase();
  if (/\[(syn|fin|rst)/i.test(p.info)) return 'pk-ctl';
  if (pr === 'http') return 'pk-http';
  if (pr === 'tls') return 'pk-tls';
  if (pr === 'arp') return 'pk-arp';
  if (pr === 'dns' || isUdp(p)) return 'pk-udp';
  if (isTcp(p) && pr !== 'tcp') return 'pk-app';
  return 'pk-tcp';
}
const frameLen = (p: PcapPacket) => 14 + 20 + (isTcp(p) ? 20 : isUdp(p) ? 8 : 0) + (p.payload?.length ?? 0);

export function createPcap(dispatch: (action: Action) => void): View<GameState> {
  const element = el('div', 'pcap-view');
  // toolbar
  const toolbar = el('div', 'pcap-toolbar');
  const logo = el('span', 'pcap-logo');
  logo.append(el('span', 'fin', '◢'), el('span', '', 'sharkfin'));
  const fileTag = el('span', 'pcap-file', 'no capture');
  const followBtn = button('follow stream', 'pcap-btn', () => {
    const s = cur?.pcap;
    const p = s?.packets.find((x) => x.n === s.selected);
    if (p && p.stream >= 0) dispatch({ type: 'pcap', op: 'follow', value: p.stream });
  });
  followBtn.title = 'Follow the TCP/UDP stream of the selected packet';
  const closeBtn = button('close capture', 'pcap-btn ghosty', () => dispatch({ type: 'pcap', op: 'close' }));
  toolbar.append(logo, fileTag, el('span', 'pcap-spacer'), followBtn, closeBtn);
  // filter bar
  const filterBar = el('form', 'pcap-filterbar');
  const filterIcon = el('span', 'pcap-filter-icon', '⛉');
  const filter = el('input');
  filter.className = 'pcap-filter';
  filter.placeholder = 'Apply a display filter … e.g. http, tcp.port == 8080, ip.src == 10.0.7.12';
  filter.spellcheck = false;
  filter.autocomplete = 'off';
  filter.setAttribute('aria-label', 'Display filter');
  const applyBtn = button('apply', 'pcap-btn');
  applyBtn.type = 'submit';
  filterBar.append(filterIcon, filter, applyBtn);
  const chips = el('div', 'pcap-chips');
  for (const q of QUICK) chips.append(button(q, 'pcap-chip', () => { filter.value = q; validate(); dispatch({ type: 'pcap', op: 'filter', value: q }); }));
  const filterErr = el('div', 'pcap-filter-err');
  // panes
  const list = el('div', 'pcap-list');
  list.tabIndex = 0;
  list.setAttribute('role', 'grid');
  list.setAttribute('aria-label', 'Packet list');
  const head = el('div', 'pcap-row pcap-head');
  for (const h of ['No.', 'Time', 'Source', 'Destination', 'Protocol', 'Length', 'Info']) head.append(el('span', '', h));
  const rows = el('div', 'pcap-rows');
  list.append(head, rows);
  const detail = el('div', 'pcap-detail');
  const hex = el('div', 'pcap-hex');
  const panes = el('div', 'pcap-panes');
  panes.append(list, detail, hex);
  const status = el('div', 'pcap-status');
  const statL = el('span');
  const statR = el('span', '', 'Profile: Default');
  status.append(el('span', 'pcap-dot'), statL, statR);
  // follow-stream sheet
  const follow = el('div', 'pcap-follow');
  follow.hidden = true;
  const empty = el('div', 'pcap-empty');
  empty.append(el('div', 'pcap-empty-fin', '◢'), el('p', '', 'No capture open.'), el('p', 'dim', 'In the terminal: pcap read <file>   ·   or ask ghost to check a capture'));
  element.append(toolbar, filterBar, chips, filterErr, panes, status, follow, empty);

  let cur: GameState | null = null;
  let lastKey = '';

  function validate(): boolean {
    const v = filter.value.trim();
    const res = v ? compileFilter(v) : null;
    const bad = typeof res === 'string';
    filter.classList.toggle('valid', !!v && !bad);
    filter.classList.toggle('invalid', bad);
    filterErr.textContent = bad ? res as string : '';
    return !bad;
  }
  filter.addEventListener('input', validate);
  filterBar.addEventListener('submit', (e) => {
    e.preventDefault();
    if (validate()) dispatch({ type: 'pcap', op: 'filter', value: filter.value.trim() });
  });
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    e.stopPropagation();
    const s = cur?.pcap;
    if (!s) return;
    const shown = filterPackets(s.packets, s.filter).packets;
    const i = shown.findIndex((p) => p.n === s.selected);
    const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (next) dispatch({ type: 'pcap', op: 'select', value: next.n });
  });

  function render(s: GameState) {
    const v = s.pcap;
    element.classList.toggle('is-empty', !v);
    empty.hidden = !!v;
    if (!v) { fileTag.textContent = 'no capture'; return; }
    fileTag.textContent = `${v.file.split('/').pop()}  ·  on ${v.host}`;
    if (document.activeElement !== filter && filter.value.trim() !== v.filter) { filter.value = v.filter; validate(); }
    const { packets: shown } = filterPackets(v.packets, v.filter);
    rows.replaceChildren();
    const t0 = 0;
    for (const p of shown) {
      const r = el('div', `pcap-row ${rowClass(p)}${p.n === v.selected ? ' selected' : ''}`);
      r.setAttribute('role', 'row');
      r.append(el('span', 'num', String(p.n)), el('span', 'num', (parseFloat(p.time) - t0).toFixed(6)), el('span', '', p.src), el('span', '', p.dst), el('span', '', p.proto), el('span', 'num', String(frameLen(p))), el('span', 'info', p.info));
      r.addEventListener('click', () => { dispatch({ type: 'pcap', op: 'select', value: p.n }); list.focus(); });
      r.addEventListener('dblclick', () => { if (p.stream >= 0) dispatch({ type: 'pcap', op: 'follow', value: p.stream }); });
      rows.append(r);
    }
    statL.textContent = `Packets: ${v.packets.length} · Displayed: ${shown.length} (${((shown.length / Math.max(1, v.packets.length)) * 100).toFixed(1)}%)${v.filter ? `  ·  filter: ${v.filter}` : ''}`;
    // detail + hex for the selected frame
    const sel = v.packets.find((p) => p.n === v.selected);
    detail.replaceChildren();
    hex.replaceChildren();
    followBtn.disabled = !sel || sel.stream < 0;
    if (!sel) {
      detail.append(el('div', 'pcap-hint', 'select a packet to dissect it'));
    } else {
      packetDetail(sel).forEach((layer, i, all) => {
        const d = el('details', 'pcap-layer');
        d.open = i === all.length - 1 || i === 3;
        d.append(el('summary', '', layer.title));
        for (const line of layer.lines) d.append(el('div', 'pcap-field', line));
        detail.append(d);
      });
      const payloadStart = packetBytes({ ...sel, payload: '' }).length;
      hexRows(packetBytes(sel)).forEach((row, i) => {
        const line = el('div', 'pcap-hexrow');
        const inPayload = (i + 1) * 16 > payloadStart;
        line.append(el('span', 'off', row.off), el('span', `hx${inPayload ? ' pl' : ''}`, row.hex), el('span', `asc${inPayload ? ' pl' : ''}`, row.ascii));
        hex.append(line);
      });
      const selRow = rows.querySelector<HTMLElement>('.selected');
      selRow?.scrollIntoView({ block: 'nearest' });
    }
    // follow stream sheet
    follow.hidden = v.follow === null;
    if (v.follow !== null) {
      follow.replaceChildren();
      const first = v.packets.find((p) => p.stream === v.follow);
      const kind = first && isUdp(first) ? 'UDP' : 'TCP';
      const bar = el('div', 'pcap-follow-bar');
      bar.append(el('strong', '', `Follow ${kind} Stream (${kind.toLowerCase()}.stream eq ${v.follow})`), el('span', 'pcap-spacer'),
        button('filter to this stream', 'pcap-btn', () => dispatch({ type: 'pcap', op: 'filter', value: `tcp.stream == ${v.follow}` })),
        button('back', 'pcap-btn ghosty', () => dispatch({ type: 'pcap', op: 'follow', value: null })));
      const body = el('div', 'pcap-follow-body');
      const msgs = followStream(v.packets, v.follow);
      if (!msgs.length) body.append(el('div', 'pcap-hint', 'no payload in this stream (encrypted or just handshakes).'));
      for (const m of msgs) body.append(el('pre', `fs-${m.from}`, m.text));
      const legend = el('div', 'pcap-follow-legend');
      legend.append(el('span', 'fs-client', `client ${first?.src ?? ''}:${first?.sport ?? ''}`), el('span', 'fs-server', `server ${first?.dst ?? ''}:${first?.dport ?? ''}`), el('span', '', `${msgs.length} messages`));
      follow.append(bar, body, legend);
    }
  }

  return {
    element,
    show() { rows.querySelector<HTMLElement>('.selected')?.scrollIntoView({ block: 'nearest' }); },
    update(state) {
      cur = state;
      const key = JSON.stringify(state.pcap && { f: state.pcap.file, fl: state.pcap.filter, s: state.pcap.selected, fo: state.pcap.follow, o: state.pcap.opened });
      if (key === lastKey) return;
      lastKey = key;
      render(state);
    },
  };
}
