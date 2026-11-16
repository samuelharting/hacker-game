// Fake packet captures for the story game (fictional hosts, made-up traffic).
// Small builders keep the data readable: a TCP session is a handshake, some
// messages, and a close. Numbers and timestamps are filled in at the end.
import type { Packet, VNode } from './shell';

type Raw = Omit<Packet, 'n' | 'time'> & { dt?: number };
export type Msg = [dir: 'c' | 's', info: string, payload?: string];

export function tcpSession(stream: number, client: string, server: string, sport: number, dport: number, proto: string, msgs: Msg[], opts: { close?: boolean } = {}): Raw[] {
  const base = { stream, transport: 'TCP' as const };
  const c2s = { src: client, dst: server, sport, dport };
  const s2c = { src: server, dst: client, sport: dport, dport: sport };
  const out: Raw[] = [
    { ...base, ...c2s, proto: 'TCP', info: `${sport} → ${dport} [SYN] Seq=0 Win=64240 Len=0`, dt: 0.004 },
    { ...base, ...s2c, proto: 'TCP', info: `${dport} → ${sport} [SYN, ACK] Seq=0 Ack=1 Win=65160 Len=0`, dt: 0.002 },
    { ...base, ...c2s, proto: 'TCP', info: `${sport} → ${dport} [ACK] Seq=1 Ack=1 Win=64240 Len=0`, dt: 0.001 },
  ];
  for (const [dir, info, payload] of msgs) out.push({ ...base, ...(dir === 'c' ? c2s : s2c), proto, info, payload, dt: 0.03 + (payload?.length ?? 0) / 4000 });
  if (opts.close !== false) out.push({ ...base, ...c2s, proto: 'TCP', info: `${sport} → ${dport} [FIN, ACK] Seq=… Win=64240 Len=0`, dt: 0.01 });
  return out;
}
export function udp(stream: number, src: string, dst: string, sport: number, dport: number, proto: string, info: string, payload?: string): Raw {
  return { stream, src, dst, sport, dport, proto, info, payload, transport: 'UDP', dt: 0.02 };
}
export function arp(src: string, info: string): Raw {
  return { stream: -1, src, dst: 'broadcast', proto: 'ARP', info, dt: 0.05 };
}

/** Number the packets and give them timestamps (seconds since the first frame). */
export function finish(groups: (Raw | Raw[])[], gaps: number[] = []): Packet[] {
  const flat: Raw[] = [];
  groups.forEach((g, gi) => {
    const items = Array.isArray(g) ? g : [g];
    items.forEach((r, i) => flat.push(i === 0 && gaps[gi] ? { ...r, dt: (r.dt ?? 0) + gaps[gi] } : r));
  });
  let t = 0;
  return flat.map((r, i) => {
    t += i === 0 ? 0 : r.dt ?? 0.01;
    const { dt: _dt, ...p } = r;
    return { ...p, n: i + 1, time: t.toFixed(6) };
  });
}

export const pcapNode = (packets: Packet[]): VNode => ({ content: '', kind: 'pcap', packets, perms: '-rw-r-----', owner: 'n0body' });

// ------------------------------------------------------------------ Neon Gym: sniffed from the parking lot
const PC = '10.0.7.12';
const SIGN = '10.0.7.40';
const GW = '10.0.7.1';
const PHONE = '10.0.7.66';
export function neonGuestCapture(): Packet[] {
  return finish([
    arp(PHONE, `Who has ${GW}? Tell ${PHONE}`),
    udp(0, PHONE, GW, 53122, 53, 'DNS', 'Standard query 0x1a2b A protein-shakes.example', 'protein-shakes.example A?'),
    udp(0, GW, PHONE, 53, 53122, 'DNS', 'Standard query response 0x1a2b A 203.0.113.9'),
    tcpSession(1, PHONE, '203.0.113.9', 50110, 443, 'TLS', [['c', 'Client Hello (SNI=protein-shakes.example)'], ['s', 'Server Hello, Certificate'], ['c', 'Application Data'], ['s', 'Application Data']]),
    tcpSession(2, PC, SIGN, 51544, 8080, 'HTTP', [
      ['c', 'GET /admin HTTP/1.1', 'GET /admin HTTP/1.1\nHost: signage-ctl:8080\nUser-Agent: FrontDeskBrowser/9'],
      ['s', 'HTTP/1.1 401 Unauthorized', 'HTTP/1.1 401 Unauthorized\nWWW-Authenticate: Basic realm="SignageCtl"'],
      ['c', 'POST /login HTTP/1.1  (application/x-www-form-urlencoded)', 'POST /login HTTP/1.1\nHost: signage-ctl:8080\nContent-Type: application/x-www-form-urlencoded\n\nuser=signage&pass=Pump1tUp%21&remember=1'],
      ['s', 'HTTP/1.1 302 Found  (Location: /playlist)', 'HTTP/1.1 302 Found\nLocation: /playlist\nSet-Cookie: sid=7f3a9c'],
      ['c', 'GET /playlist HTTP/1.1', 'GET /playlist HTTP/1.1\nHost: signage-ctl:8080\nCookie: sid=7f3a9c'],
      ['s', 'HTTP/1.1 200 OK  (text/html)', 'HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>Playlist</h1> lobby-tv: promo_loop.mp4'],
    ]),
    tcpSession(3, PHONE, '198.51.100.20', 50122, 80, 'HTTP', [
      ['c', 'GET /playlist/leg-day-bangers.m3u HTTP/1.1', 'GET /playlist/leg-day-bangers.m3u HTTP/1.1\nHost: tunes.example'],
      ['s', 'HTTP/1.1 200 OK  (audio/x-mpegurl)', 'HTTP/1.1 200 OK\n\n#EXTM3U\nmotivational_airhorn.mp3\neye_of_the_treadmill.mp3'],
    ]),
    udp(4, '10.0.7.30', '203.0.113.50', 41000, 443, 'UDP', 'SecureWatch heartbeat (encrypted)'),
  ], [0, 0.4, 0.1, 0.2, 2.1, 0.6, 1.4]);
}
