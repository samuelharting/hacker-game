import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { compileFilter, filterPackets, followStream, hexRows, packetBytes, packetDetail } from './pcap';
import { neonGuestCapture } from './captures';

const term = (e: ReturnType<typeof createEngine>, input: string) => e.dispatch({ type: 'term', input });
const chat = (e: ReturnType<typeof createEngine>, input: string) => e.dispatch({ type: 'chat', input });
const lastGhost = (e: ReturnType<typeof createEngine>) => e.getState().chat.filter((m) => m.from === 'model').at(-1)!;

describe('display filters', () => {
  const pk = neonGuestCapture();
  it('protocol names, ports, addresses, streams, contains, boolean ops', () => {
    expect(filterPackets(pk, 'http').packets.every((p) => p.proto === 'HTTP')).toBe(true);
    expect(filterPackets(pk, 'http').packets.length).toBeGreaterThan(4);
    const p8080 = filterPackets(pk, 'tcp.port == 8080').packets;
    expect(p8080.length).toBeGreaterThan(6);
    expect(p8080.every((p) => p.sport === 8080 || p.dport === 8080)).toBe(true);
    expect(filterPackets(pk, 'ip.src == 10.0.7.12').packets.every((p) => p.src === '10.0.7.12')).toBe(true);
    expect(filterPackets(pk, 'dns').packets).toHaveLength(2);
    expect(filterPackets(pk, 'frame contains "pass"').packets).toHaveLength(1);
    expect(filterPackets(pk, 'http && ip.dst == 10.0.7.40').packets.every((p) => p.dst === '10.0.7.40')).toBe(true);
    expect(filterPackets(pk, '!tcp').packets.every((p) => p.proto !== 'TCP')).toBe(true);
    expect(filterPackets(pk, 'tcp.stream eq 2 or dns').packets.length).toBe(filterPackets(pk, 'tcp.stream == 2').packets.length + 2);
  });
  it('bad filters return an error (the bar goes red)', () => {
    expect(typeof compileFilter('tcp.port ==')).toBe('string');
    expect(typeof compileFilter('banana')).toBe('string');
    expect(typeof compileFilter('ip.flux == 3')).toBe('string');
    expect(filterPackets(pk, 'banana').error).toBeTruthy();
  });
  it('detail tree, hex rows and follow stream', () => {
    const post = pk.find((p) => /POST/.test(p.info))!;
    const tree = packetDetail(post);
    expect(tree.map((l) => l.title).join('\n')).toMatch(/Frame .*bytes on wire[\s\S]*Ethernet II[\s\S]*Internet Protocol Version 4, Src: 10.0.7.12[\s\S]*Transmission Control Protocol, Src Port: 51544, Dst Port: 8080[\s\S]*Hypertext Transfer Protocol/);
    const rows = hexRows(packetBytes(post));
    expect(rows[0].off).toBe('0000');
    expect(rows.map((r) => r.ascii).join('')).toContain('pass=Pump1tUp');
    const conv = followStream(pk, 2);
    expect(conv[0]).toMatchObject({ from: 'client' });
    expect(conv.some((m) => m.from === 'server')).toBe(true);
  });
});

describe('viewer in the game', () => {
  it('pcap read opens the viewer; filter/select/follow go through the engine; the sniff route wins the gym job', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'pcap read captures/neonguest-lot.pcap');
    let v = e.getState().pcap!;
    expect(v.file).toBe('/home/n0body/captures/neonguest-lot.pcap');
    expect(v.opened).toBe(1);
    term(e, 'pcap filter banana');
    expect(e.getState().terminal.at(-1)!.kind).toBe('err');
    term(e, 'pcap filter http');
    expect(e.getState().pcap!.filter).toBe('http');
    const post = v.packets.find((p) => /POST/.test(p.info))!;
    e.dispatch({ type: 'pcap', op: 'select', value: post.n });
    expect(e.getState().flags.foundCreds).toBe(true);
    e.dispatch({ type: 'pcap', op: 'follow', value: post.stream });
    v = e.getState().pcap!;
    expect(v.follow).toBe(post.stream);
    for (const c of ['scan', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "sniffed"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect']) term(e, c);
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.debrief!.find((d) => d.topic === 'Credentials')!.whatHappened).toContain('sniffed');
    term(e, 'pcap close');
    expect(e.getState().pcap).toBeNull();
  });
  it('wireshark alias opens the same viewer', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'wireshark captures/neonguest-lot.pcap');
    expect(e.getState().pcap?.packets.length).toBeGreaterThan(10);
  });
  it('ghost checks the capture for creds: first with too narrow a filter, then right when asked', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    chat(e, 'check the capture for creds');
    let g = lastGhost(e);
    expect(g.ran).toEqual(['pcap read captures/neonguest-lot.pcap', 'pcap filter tcp.port == 80']);
    expect(g.text).toContain('no creds');
    expect(e.getState().pcap?.filter).toBe('tcp.port == 80');
    expect(e.getState().flags.foundCreds).toBeFalsy();
    chat(e, 'are you sure? that admin panel was on 8080');
    g = lastGhost(e);
    expect(g.ran).toContain('pcap filter frame contains "pass" || frame contains "Authorization"');
    expect(g.ran!.at(-1)).toMatch(/^pcap follow \d+$/);
    expect(e.getState().pcap?.follow).not.toBeNull();
    expect(e.getState().flags.foundCreds).toBe(true);
  });
});
