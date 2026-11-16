// Packet-viewer logic for the story game's fake captures: display filters,
// a protocol detail tree and a hex dump, all derived from in-memory Packet data.
import type { Packet } from './shell';

// ------------------------------------------------------------------ display filters
// Supports: proto names (http, tcp, udp, dns, arp, telnet, ftp, mqtt, rtsp...),
// tcp.port/udp.port/tcp.srcport/tcp.dstport == N, ip.src/ip.dst/ip.addr == X,
// tcp.stream == N (or eq), frame contains "text", && / and, || / or, ! / not, parentheses.
type Pred = (p: Packet) => boolean;

const TCP_APPS = new Set(['http', 'telnet', 'ftp', 'ssh', 'smb', 'rtsp', 'mqtt', 'tls', 'smtp', 'icy', 'rtmp', 'pop', 'imap', 'irc']);
export const isTcp = (p: Packet) => p.proto.toUpperCase() === 'TCP' || TCP_APPS.has(p.proto.toLowerCase()) || (p.transport ?? '').toUpperCase() === 'TCP';
export const isUdp = (p: Packet) => ['UDP', 'DNS', 'DHCP', 'NTP', 'SSDP', 'MDNS'].includes(p.proto.toUpperCase()) || (p.transport ?? '').toUpperCase() === 'UDP';

export function compileFilter(expr: string): Pred | string {
  const src = expr.trim();
  if (!src) return () => true;
  const toks = src.match(/"[^"]*"|==|!=|&&|\|\||[()!]|[^\s()!=&|"]+/g) ?? [];
  let i = 0;
  const peek = () => toks[i];
  const next = () => toks[i++];
  function parseOr(): Pred | string {
    let l = parseAnd();
    while (typeof l !== 'string' && (peek() === '||' || peek()?.toLowerCase() === 'or')) {
      next();
      const r = parseAnd();
      if (typeof r === 'string') return r;
      const a = l;
      l = (p) => a(p) || r(p);
    }
    return l;
  }
  function parseAnd(): Pred | string {
    let l = parseNot();
    while (typeof l !== 'string' && (peek() === '&&' || peek()?.toLowerCase() === 'and')) {
      next();
      const r = parseNot();
      if (typeof r === 'string') return r;
      const a = l;
      l = (p) => a(p) && r(p);
    }
    return l;
  }
  function parseNot(): Pred | string {
    if (peek() === '!' || peek()?.toLowerCase() === 'not') {
      next();
      const r = parseNot();
      return typeof r === 'string' ? r : (p) => !r(p);
    }
    if (peek() === '(') {
      next();
      const r = parseOr();
      if (next() !== ')') return 'missing )';
      return r;
    }
    return parseAtom();
  }
  function parseAtom(): Pred | string {
    const field = next()?.toLowerCase();
    if (!field) return 'unexpected end of filter';
    const op = peek()?.toLowerCase();
    if (op === '==' || op === 'eq' || op === '!=' || op === 'ne' || op === 'contains') {
      next();
      const raw = next();
      if (raw === undefined) return `"${field}" needs a value`;
      const val = raw.replace(/^"(.*)"$/, '$1');
      const neg = op === '!=' || op === 'ne';
      const test = fieldTest(field, op === 'contains' ? 'contains' : 'eq', val);
      if (typeof test === 'string') return test;
      return neg ? (p) => !test(p) : test;
    }
    if (field === 'tcp') return isTcp;
    if (field === 'udp') return isUdp;
    if (field === 'ip') return () => true;
    if (/^[a-z][a-z0-9-]*$/.test(field)) {
      if (KNOWN_PROTOS.has(field)) return (p) => p.proto.toLowerCase() === field;
      return `"${field}" is neither a field nor a protocol name.`;
    }
    return `unexpected "${field}"`;
  }
  const out = parseOr();
  if (typeof out === 'string') return out;
  if (i < toks.length) return `unexpected "${toks[i]}"`;
  return out;
}
const KNOWN_PROTOS = new Set(['http', 'dns', 'arp', 'telnet', 'ftp', 'ssh', 'smb', 'rtsp', 'mqtt', 'tls', 'smtp', 'icmp', 'dhcp', 'ntp', 'icy', 'rtmp', 'lumanet', 'irc', 'pop', 'imap', 'ssdp', 'mdns']);

function fieldTest(field: string, op: 'eq' | 'contains', val: string): Pred | string {
  const num = parseInt(val, 10);
  switch (field) {
    case 'ip.src': return (p) => p.src === val;
    case 'ip.dst': return (p) => p.dst === val;
    case 'ip.addr': return (p) => p.src === val || p.dst === val;
    case 'tcp.port': return (p) => isTcp(p) && (p.sport === num || p.dport === num);
    case 'udp.port': return (p) => isUdp(p) && (p.sport === num || p.dport === num);
    case 'tcp.srcport': return (p) => isTcp(p) && p.sport === num;
    case 'tcp.dstport': return (p) => isTcp(p) && p.dport === num;
    case 'tcp.stream': case 'udp.stream': return (p) => p.stream === num;
    case 'frame': case 'frame.data': case 'data':
      if (op !== 'contains') return 'use: frame contains "text"';
      return (p) => `${p.info}\n${p.payload ?? ''}`.toLowerCase().includes(val.toLowerCase());
    case 'http.request.method': return (p) => p.proto.toLowerCase() === 'http' && p.info.toUpperCase().startsWith(val.toUpperCase());
    case 'http.host': return (p) => p.proto.toLowerCase() === 'http' && /host:\s*(\S+)/i.exec(p.payload ?? '')?.[1] === val;
    default: return `"${field}" isn't a field this viewer knows. try ip.src, ip.dst, ip.addr, tcp.port, udp.port, tcp.stream, frame contains`;
  }
}

export function filterPackets(packets: Packet[], expr: string): { packets: Packet[]; error: string | null } {
  const f = compileFilter(expr);
  if (typeof f === 'string') return { packets, error: f };
  return { packets: packets.filter(f), error: null };
}

// ------------------------------------------------------------------ detail tree + bytes
const mac = (ip: string) => {
  const parts = ip.split('.').map((x) => parseInt(x, 10) || 0);
  return ['02', '4e', ...parts.map((n) => n.toString(16).padStart(2, '0'))].join(':');
};

export function packetDetail(p: Packet): { title: string; lines: string[] }[] {
  const tcp = isTcp(p);
  const udp = isUdp(p);
  const len = frameLen(p);
  const tree: { title: string; lines: string[] }[] = [
    { title: `Frame ${p.n}: ${len} bytes on wire (${len * 8} bits), ${len} bytes captured`, lines: [`Arrival time: +${p.time}s since first frame`, `Frame number: ${p.n}`, `Protocols in frame: eth:ip:${tcp ? 'tcp' : udp ? 'udp' : 'raw'}${p.proto.match(/^(TCP|UDP)$/i) ? '' : ':' + p.proto.toLowerCase()}`] },
    { title: `Ethernet II, Src: ${mac(p.src)}, Dst: ${mac(p.dst)}`, lines: [`Destination: ${mac(p.dst)}`, `Source: ${mac(p.src)}`, 'Type: IPv4 (0x0800)'] },
    { title: `Internet Protocol Version 4, Src: ${p.src}, Dst: ${p.dst}`, lines: ['Version: 4', `Total Length: ${len - 14}`, 'Time to Live: 64', `Protocol: ${tcp ? 'TCP (6)' : udp ? 'UDP (17)' : 'unknown'}`, `Source Address: ${p.src}`, `Destination Address: ${p.dst}`] },
  ];
  if (tcp || udp) {
    const t = tcp ? 'Transmission Control Protocol' : 'User Datagram Protocol';
    tree.push({ title: `${t}, Src Port: ${p.sport ?? '?'}, Dst Port: ${p.dport ?? '?'}${tcp ? `, Len: ${(p.payload ?? '').length}` : ''}`, lines: [`Source Port: ${p.sport ?? '?'}`, `Destination Port: ${p.dport ?? '?'}`, `[Stream index: ${p.stream}]`, ...(tcp ? [`Flags: ${/\bSYN\b/.test(p.info) ? '0x002 (SYN)' : /\bFIN\b/.test(p.info) ? '0x011 (FIN, ACK)' : p.payload ? '0x018 (PSH, ACK)' : '0x010 (ACK)'}`] : [])] });
  }
  if (p.payload) {
    const name = p.proto.toUpperCase() === 'HTTP' ? 'Hypertext Transfer Protocol' : p.proto.toUpperCase() === 'TCP' || p.proto.toUpperCase() === 'UDP' ? 'Data' : `${p.proto} payload`;
    tree.push({ title: name, lines: p.payload.split('\n').slice(0, 14).map((l) => (l.length > 90 ? `${l.slice(0, 90)}…` : l)) });
  }
  return tree;
}

function frameLen(p: Packet): number {
  return 14 + 20 + (isTcp(p) ? 20 : isUdp(p) ? 8 : 0) + (p.payload ?? '').length;
}

/** Bytes of the frame: a made-up header block followed by the payload text. */
export function packetBytes(p: Packet): number[] {
  const out: number[] = [];
  const hex = (s: string) => s.split(':').map((h) => parseInt(h, 16));
  out.push(...hex(mac(p.dst)), ...hex(mac(p.src)), 0x08, 0x00);
  const len = frameLen(p) - 14;
  out.push(0x45, 0x00, (len >> 8) & 255, len & 255, (p.n >> 8) & 255, p.n & 255, 0x40, 0x00, 0x40, isTcp(p) ? 6 : 17, 0xbe, 0xef);
  for (const ip of [p.src, p.dst]) out.push(...ip.split('.').map((x) => (parseInt(x, 10) || 0) & 255));
  const sp = p.sport ?? 0;
  const dp = p.dport ?? 0;
  out.push((sp >> 8) & 255, sp & 255, (dp >> 8) & 255, dp & 255);
  if (isTcp(p)) out.push(0, 0, p.n, 1, 0, 0, 0, 1, 0x50, p.payload ? 0x18 : 0x10, 0xff, 0xff, 0, 0, 0, 0);
  else if (isUdp(p)) out.push(0, 8 + (p.payload ?? '').length, 0, 0);
  for (const ch of p.payload ?? '') out.push(ch.charCodeAt(0) & 255);
  return out;
}

export function hexRows(bytes: number[]): { off: string; hex: string; ascii: string }[] {
  const rows = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const chunk = bytes.slice(i, i + 16);
    rows.push({
      off: i.toString(16).padStart(4, '0'),
      hex: chunk.map((b) => b.toString(16).padStart(2, '0')).join(' '),
      ascii: chunk.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join(''),
    });
  }
  return rows;
}

/** Follow-stream view: payloads of one stream in order, tagged client/server. */
export function followStream(packets: Packet[], stream: number): { from: 'client' | 'server'; text: string }[] {
  const pk = packets.filter((p) => p.stream === stream && p.payload);
  const client = packets.find((p) => p.stream === stream)?.src;
  return pk.map((p) => ({ from: p.src === client ? 'client' : 'server', text: p.payload! }));
}
