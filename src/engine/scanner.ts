// nmap-style scanner output for the story game. It only formats the `ports`
// tables of fictional in-memory hosts. Nothing here touches a real network.
import type { Host } from './world';

export interface ScanOpts { versions: boolean; ports: number[] | null; target: string | null; fast: boolean }

export function parseScanArgs(args: string[]): ScanOpts | string {
  const o: ScanOpts = { versions: false, ports: null, target: null, fast: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-sV' || a === '-A') o.versions = true;
    else if (a === '-F' || a === '-T4' || a === '-T5') o.fast = true;
    else if (a === '-sS' || a === '-sT' || a === '-Pn' || a === '-n' || a === '-v') continue;
    else if (a === '-p' || a.startsWith('-p')) {
      const list = a === '-p' ? args[++i] : a.slice(2);
      if (!list) return 'scan: option -p requires a port list (e.g. -p 22,80 or -p 1-1024)';
      if (list === '-') { o.ports = null; continue; }
      const ports: number[] = [];
      for (const part of list.split(',')) {
        const m = part.match(/^(\d+)(?:-(\d+))?$/);
        if (!m) return `scan: bad port spec '${part}'`;
        const lo = +m[1];
        const hi = m[2] ? +m[2] : lo;
        if (hi - lo > 65535 || lo < 1 || hi > 65535) return `scan: bad port range '${part}'`;
        for (let p = lo; p <= hi && ports.length < 70000; p++) ports.push(p);
      }
      o.ports = ports;
    } else if (a.startsWith('-')) return `scan: unknown option ${a}. try -sV, -p <ports>, -F`;
    else o.target = a;
  }
  return o;
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381);

/** Format one host the way nmap does. Returns the report lines. */
export function hostReport(h: Host, o: ScanOpts): string[] {
  const table = h.ports ?? [];
  const lat = (0.0012 + (hash(h.ip) % 90) / 10000).toFixed(4);
  const out = [`Nmap scan report for ${h.name} (${h.ip})`, `Host is up (${lat}s latency).`];
  type Row = { port: string; state: string; service: string; version: string };
  let rows: Row[];
  if (o.ports) {
    rows = o.ports.map((p) => {
      const hit = table.find((t) => parseInt(t.port, 10) === p);
      return hit ? { port: hit.port, state: hit.state ?? 'open', service: hit.service, version: hit.version } : { port: `${p}/tcp`, state: 'closed', service: guessService(p), version: '' };
    });
    // like nmap: big ranges collapse the closed ones
    if (rows.length > 12) {
      const closed = rows.filter((r) => r.state === 'closed').length;
      rows = rows.filter((r) => r.state !== 'closed');
      if (closed) out.push(`Not shown: ${closed} closed tcp ports (reset)`);
    }
  } else {
    rows = table.map((t) => ({ port: t.port, state: t.state ?? 'open', service: t.service, version: t.version }));
    out.push(`Not shown: ${(o.fast ? 100 : 1000) - rows.length} closed tcp ports (reset)`);
  }
  if (!rows.length) {
    out.push(`All ${o.ports?.length ?? 1000} scanned ports on ${h.name} (${h.ip}) are in ignored states.`);
    return out;
  }
  const wp = Math.max(8, ...rows.map((r) => r.port.length + 1));
  const ws = Math.max(6, ...rows.map((r) => r.state.length + 1));
  const wv = Math.max(8, ...rows.map((r) => r.service.length + 1));
  out.push(`${'PORT'.padEnd(wp)} ${'STATE'.padEnd(ws)} ${o.versions ? 'SERVICE'.padEnd(wv) + ' VERSION' : 'SERVICE'}`);
  for (const r of rows) out.push(`${r.port.padEnd(wp)} ${r.state.padEnd(ws)} ${o.versions ? r.service.padEnd(wv) + ' ' + r.version : r.service}`.trimEnd());
  return out;
}

export function scanReport(hosts: Host[], o: ScanOpts, range: string, ipsScanned: number, now = new Date()): string {
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${now.toTimeString().slice(0, 5)}`;
  const lines = [`Starting nmap-lite 7.94 (undercity build) at ${stamp}`];
  for (const h of hosts) lines.push(...hostReport(h, o), '');
  if (o.versions) lines.push('Service detection performed. Please report any incorrect results to the void.');
  const secs = (0.8 + hosts.length * (o.versions ? 1.9 : 0.55) + (o.ports && o.ports.length > 1000 ? 4 : 0)).toFixed(2);
  lines.push(`Nmap done: ${ipsScanned} IP address${ipsScanned === 1 ? '' : 'es'} (${hosts.length} host${hosts.length === 1 ? '' : 's'} up) scanned in ${secs} seconds   [${range}]`);
  return lines.join('\n');
}

const WELL_KNOWN: Record<number, string> = { 21: 'ftp', 22: 'ssh', 23: 'telnet', 25: 'smtp', 53: 'domain', 80: 'http', 110: 'pop3', 139: 'netbios-ssn', 143: 'imap', 443: 'https', 445: 'microsoft-ds', 554: 'rtsp', 1883: 'mqtt', 3306: 'mysql', 3389: 'ms-wbt-server', 5432: 'postgresql', 6379: 'redis', 8000: 'http-alt', 8080: 'http-proxy', 9000: 'cslistener' };
function guessService(p: number): string {
  return WELL_KNOWN[p] ?? 'unknown';
}
