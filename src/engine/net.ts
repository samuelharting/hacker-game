// Real-semantics network layer for the story game. Nothing here touches a real
// network: hosts expose simulated services (HTTP routes, SSH accounts) and these
// commands speak to them the way the real tools do, computing output from state.
import type { Host } from './world';
import type { VFS } from './shell';
import { resolve } from './shell';

export interface HttpReq {
  method: string;
  path: string;
  query: Record<string, string>;
  form: Record<string, string>;
  headers: Record<string, string>;
  body: string;
  user: string | null; // authenticated basic/session user
}
export interface HttpReply { status: number; headers?: Record<string, string>; body: string; }
export interface HttpRoute {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string; // exact or /thing/:id
  auth?: 'basic' | 'session';
  /** shown by gobuster when a wordlist entry matches the path */
  hidden?: boolean;
  /** SQL injection: param name -> table sqlmap can dump */
  injectable?: Record<string, string>;
  handle: (req: HttpReq, st: HttpState) => HttpReply;
}
export interface HttpApp {
  server: string;
  routes: HttpRoute[];
  /** paths that should appear to exist for directory busting */
  words?: string[];
}
export interface HttpState {
  cookies: Record<string, string>; // cookie -> user
  session: string | null; // current browser-style session id
  vars: Record<string, string>; // app state (playlist message, etc.)
}

export interface Account { user: string; pass?: string; groups: string[]; home: string; sudo?: string[] | 'all'; keyOnly?: boolean }
export interface NetSession {
  cookies: Record<string, Record<string, string>>; // host id -> jar
  pending: { kind: 'ssh-pass'; user: string; host: string } | null;
  pendingFtp?: { user: string; host: string; cwd: string } | null;
}

export interface NetCtx {
  host: Host;
  cwd: string;
  fs: VFS;
  authed: boolean;
  user: string | null; // logged-in user on this host
  net: NetSession;
  http: HttpState;
  out: (text: string, kind?: 'out' | 'err' | 'sys' | 'warn' | 'ok') => void;
  trace: (n: number) => void;
  write: (path: string, content: string) => string; // resolved path
  wordlist: (name: string) => string[] | null;
}

const now = () => (globalThis as { __labClock?: () => Date }).__labClock?.() ?? new Date();
const stamp = () => now().toUTCString().slice(5, 22).replace(/^/, '') + ' GMT';
const statusText: Record<number, string> = { 200: 'OK', 201: 'Created', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error' };
const title = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ------------------------------------------------------------------ HTTP
export function newHttpState(): HttpState {
  return { cookies: {}, session: null, vars: {} };
}
export function newNetSession(): NetSession {
  return { cookies: {}, pending: null };
}

export function hostUrl(host: Host, port = 80) {
  const tls = host.http?.routes.some((r) => r.path === '/__tls');
  return `${tls ? 'https' : 'http'}://${host.ip}${port === 80 || port === 443 ? '' : `:${port}`}`;
}

function routeMatch(r: HttpRoute, method: string, path: string): Record<string, string> | null {
  if (r.method !== method) return null;
  const a = r.path.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export interface CurlOpts {
  method: string | null;
  data: string | null;
  headers: Record<string, string>;
  basic: string | null;
  silent: boolean;
  include: boolean;
  verbose: boolean;
  location: boolean;
  output: string | null;
  closer: boolean;
  vars: Record<string, string>;
}

export function parseCurl(args: string[]): CurlOpts | string {
  const o: CurlOpts = { method: null, data: null, headers: {}, basic: null, silent: false, include: false, verbose: false, location: false, output: null, closer: false, vars: {} };
  let url: string | null = null;
  const take = (i: number, flag: string) => {
    const v = args[i + 1];
    return v === undefined ? `curl: option ${flag}: requires parameter` : v;
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-s' || a === '--silent') o.silent = true;
    else if (a === '-i' || a === '--include') o.include = true;
    else if (a === '-v' || a === '--verbose') o.verbose = true;
    else if (a === '-L' || a === '--location') o.location = true;
    else if (a === '-f' || a === '--fail' || a === '-k' || a === '--insecure') { /* accepted */ }
    else if (a === '-c' || a === '--cookie-jar') { const r = take(i, a); if (typeof r === 'string' && r.startsWith('curl:')) return r; o.closer = true; o.output = o.output ?? r; i++; }
    else if (a === '-b' || a === '--cookie') { const r = take(i, a); if (typeof r === 'string' && r.startsWith('curl:')) return r; o.headers.Cookie = o.headers.Cookie ? `${o.headers.Cookie}; ${r}` : r; i++; }
    else if (a === '-o' || a === '--output') { const r = take(i, a); if (typeof r === 'string' && r.startsWith('curl:')) return r; o.output = r; i++; }
    else if (a === '-u' || a === '--user') { const r = take(i, a); if (typeof r === 'string' && r.startsWith('curl:')) return r; o.basic = r; i++; }
    else if (a === '-X' || a === '--request') { const r = take(i, a); if (typeof r === 'string' && r.startsWith('curl:')) return r; o.method = r.toUpperCase(); i++; }
    else if (a === '-d' || a === '--data' || a === '--data-raw') { const r = take(i, a); if (typeof r === 'string' && r.startsWith('curl:')) return r; o.data = r; i++; }
    else if (a === '-H' || a === '--header') { const r = take(i, a); if (typeof r === 'string' && r.startsWith('curl:')) return r; const idx = r.indexOf(':'); if (idx < 0) return `curl: bad header '${r}'`; o.headers[r.slice(0, idx).trim()] = r.slice(idx + 1).trim(); i++; }
    else if (a.startsWith('-')) return `curl: unknown option ${a}`;
    else if (!url) url = a;
  }
  if (!url) return 'usage: curl [-s -i -L -u user:pass -X METHOD -d DATA -H "K: v" -o FILE] URL';
  return Object.assign(o, { url } as object) as CurlOpts & { url: string };
}

function formEncode(data: string, headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!data || headers['Content-Type']?.startsWith('application/json')) return out;
  for (const part of data.split('&')) {
    const [k, v = ''] = part.split('=');
    out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  return out;
}

export function runCurl(rawArgs: string[], ctx: NetCtx): void {
  const parsed = parseCurl(rawArgs);
  if (typeof parsed === 'string') return ctx.out(parsed, 'err');
  const o = parsed as CurlOpts & { url: string };
  const m = o.url.match(/^https?:\/\/([^/:]+)(?::(\d+))?(\/[^\s?]*)?(?:\?(\S*))?$/);
  if (!m) return ctx.out(`curl: (3) URL using bad/illegal format or missing URL: ${o.url}`, 'err');
  const [, hostPart, port, path = '/', qs = ''] = m;
  const host = hostPart === ctx.host.ip || hostPart === ctx.host.name ? ctx.host : ctx.host.via?.[hostPart];
  if (!host) return ctx.out(`curl: (6) Could not resolve host: ${hostPart}`, 'err');
  if (!host.http) return ctx.out(`curl: (7) Failed to connect to ${host.ip} port ${port ?? 80}: Connection refused`, 'err');
  const portNum = parseInt(port ?? '80', 10);
  const appPort = (host.http as HttpApp & { port?: number }).port ?? 80;
  if (portNum !== appPort && !(appPort === 80 && portNum === 80)) return ctx.out(`curl: (7) Failed to connect to ${host.ip} port ${portNum}: Connection refused`, 'err');

  const method = o.method ?? (o.data !== null ? 'POST' : 'GET');
  const query: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(qs)) query[k] = v;
  const form = formEncode(o.data ?? '', { ...o.headers, 'Content-Type': o.headers['Content-Type'] ?? (o.data ? 'application/x-www-form-urlencoded' : '') });
  const jar = (ctx.net.cookies[host.id] ??= {});
  const cookieHdr = [jar.cookie ?? '', o.headers.Cookie ?? ''].filter(Boolean).join('; ');
  const req: HttpReq = { method, path, query, form, headers: { ...o.headers, Cookie: cookieHdr }, body: o.data ?? '', user: null };
  if (o.basic) {
    const [u, p = ''] = o.basic.split(':');
    if (host.http.routes.some((r) => r.auth === 'basic') && checkBasic(host, u, p)) req.user = u;
  }
  if (jar.cookie && ctx.http.cookies[jar.cookie]) req.user = ctx.http.cookies[jar.cookie];

  if (o.verbose) ctx.out(`*   Trying ${host.ip}:${portNum}...\n* Connected to ${host.ip} (${host.ip}) port ${portNum}\n> ${method} ${path}${qs ? `?${qs}` : ''} HTTP/1.1\n> Host: ${hostPart}\n${Object.entries(req.headers).filter(([, v]) => v).map(([k, v]) => `> ${k}: ${v}`).join('\n')}`);
  ctx.trace(0.4);
  const route = host.http.routes.find((r) => routeMatch(r, method, path));
  let reply: HttpReply;
  if (!route) reply = { status: 404, body: '<html><body><h1>404 Not Found</h1></body></html>' };
  else if (route.auth && !req.user) reply = { status: 401, headers: { 'WWW-Authenticate': `Basic realm="${host.name}"` }, body: '<html><body><h1>401 Authorization Required</h1></body></html>' };
  else {
    reply = route.handle({ ...req, query: { ...routeMatch(route, method, path)!, ...query } }, ctx.http);
    if (reply.status === 401) { /* bad creds */ }
  }
  // Set-Cookie
  const sc = reply.headers?.['Set-Cookie'];
  if (sc) {
    const val = sc.split(';')[0];
    const [name, ...rest] = val.split('=');
    jar[name] = rest.join('=');
    if (name === 'sid' && reply.status < 400) ctx.http.cookies[rest.join('=')] = req.user ?? 'guest';
  }
  const loc = reply.headers?.Location;
  if (o.location && loc) {
    const next = loc.startsWith('http') ? loc : `${host.urlBase ?? `http://${host.ip}`}${loc}`;
    ctx.out(`* Request completely sent off\n< HTTP/1.1 ${reply.status} ${statusText[reply.status] ?? ''}\n* Issue another request to this URL: '${next}'`);
    const [nPath, nQs = ''] = next.replace(/^https?:\/\/[^/]+/, '').split('?');
    return runCurl([...(o.basic ? ['-u', o.basic] : []), ...(cookieHdr ? ['-H', `Cookie: ${cookieHdr}`] : []), `${host.urlBase ?? `http://${host.ip}`}${nPath}${nQs ? `?${nQs}` : ''}`], ctx);
  }
  const headers = { Server: host.http.server, Date: stamp(), 'Content-Type': reply.headers?.['Content-Type'] ?? 'text/html; charset=utf-8', 'Content-Length': String(reply.body.length), Connection: 'keep-alive', ...reply.headers };
  const showHeaders = o.include || o.verbose;
  const text = `${showHeaders ? `HTTP/1.1 ${reply.status} ${statusText[reply.status] ?? 'Unknown'}\n${Object.entries(headers).filter(([k]) => k !== 'Set-Cookie' || o.verbose).map(([k, v]) => `${k}: ${k === 'Set-Cookie' ? `${v.split(';')[0]} [stored]` : v}`).join('\n')}\n\n` : ''}${reply.body}`;
  if (o.output) {
    const p = ctx.write(o.output, reply.body);
    ctx.out(`  % Total    % Received % Xferd  Average Speed\n100  ${reply.body.length}  100  ${reply.body.length}    0     0   9.9M      0 --:--:-- --:--:-- --:--:-- 9.9M\nsaved to ${p}${showHeaders ? ` (HTTP ${reply.status})` : ''}`);
  } else ctx.out(text);
}

export function checkBasic(host: Host, user: string, pass: string): boolean {
  return (host.accounts ?? []).some((a) => a.user === user && a.pass === pass);
}

// ------------------------------------------------------------------ gobuster
export function runGobuster(args: string[], ctx: NetCtx): void {
  const urlIdx = args.findIndex((a) => a === '-u' || a === '--url');
  const wlIdx = args.findIndex((a) => a === '-w' || a === '--wordlist');
  if (urlIdx < 0 || wlIdx < 0) return ctx.out('usage: gobuster dir -u http://host/ -w wordlist [--status-codes 200,301,401]', 'err');
  const url = args[urlIdx + 1];
  const wlName = args[wlIdx + 1];
  const words = ctx.wordlist(wlName);
  if (!words) return ctx.out(`gobuster: wordlist ${wlName}: no such file`, 'err');
  const m = url?.match(/^https?:\/\/([^/:]+)(?::(\d+))?\/?/);
  if (!m) return ctx.out('gobuster: bad URL', 'err');
  const host = m[1] === ctx.host.ip || m[1] === ctx.host.name ? ctx.host : ctx.host.via?.[m[1]];
  if (!host?.http) return ctx.out(`gobuster: ${url}: connection refused`, 'err');
  const port = parseInt(m[2] ?? '80', 10);
  if (port !== ((host.http as HttpApp & { port?: number }).port ?? 80)) return ctx.out(`gobuster: ${url}: connection refused`, 'err');
  ctx.out(['===============================================================', 'Gobuster v3.6', 'by OJ Reeves (@TheColonial) & Christian Mehlmauer (@firefart)', '===============================================================', `[+] Url:                     http://${host.ip}${port === 80 ? '' : `:${port}`}/`, '[+] Method:                  GET', '[+] Threads:                 10', `[+] Wordlist:                ${wlName}`, '==============================================================='].join('\n'));
  ctx.trace(1 + Math.min(6, words.length / 200));
  const paths = new Set<string>((host.http.words ?? []));
  for (const r of host.http.routes) if (r.hidden) paths.add(r.path.split(':')[0].replace(/\/$/, ''));
  const hits: string[] = [];
  for (const w of words) {
    const p = `/${w.replace(/^\//, '')}`;
    if (!paths.has(p) && !paths.has(p.replace(/\/$/, ''))) continue;
    const route = host.http.routes.find((r) => routeMatch(r, 'GET', p) || routeMatch(r, 'POST', p));
    const status = route?.auth ? 401 : route ? 200 : 301;
    hits.push(`${p.padEnd(22)} (Status: ${status}) [Size: ${40 + (w.length * 7) % 300}]`);
  }
  if (!hits.length) ctx.out(`[*] ${words.length} requests, 0 found (use a better list)`);
  else ctx.out([...hits, `[*] ${words.length} requests done`].join('\n'));
}

// ------------------------------------------------------------------ hydra
export interface HydraOpts { user: string | null; users: string | null; pass: string | null; passes: string | null; target: string | null; service: string }
export function parseHydra(args: string[]): HydraOpts | string {
  const o: HydraOpts = { user: null, users: null, pass: null, passes: null, target: null, service: 'ssh' };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-l') o.user = args[++i] ?? null;
    else if (a === '-L') o.users = args[++i] ?? null;
    else if (a === '-p') o.pass = args[++i] ?? null;
    else if (a === '-P') o.passes = args[++i] ?? null;
    else if (a === '-t' || a === '-o' || a === '-f' || a === '-V') { if (a === '-t' || a === '-o') i++; }
    else if (a === 'ssh' || a === 'ssh://' || a.startsWith('ssh://')) { o.service = 'ssh'; if (a.startsWith('ssh://')) o.target = a.slice(6); }
    else if (a.startsWith('-')) return `hydra: unknown option ${a}`;
    else o.target = a;
  }
  if (!o.target) return 'usage: hydra -l user -P wordlist ssh://host   (or -L users)';
  if (!o.user && !o.users) return 'hydra: supply a login: -l user or -L list';
  if (!o.pass && !o.passes) return 'hydra: supply a password: -p pass or -P list';
  return o;
}

export function runHydra(args: string[], ctx: NetCtx): { ok: boolean; tries: number } {
  const o = parseHydra(args);
  if (typeof o === 'string') { ctx.out(o, 'err'); return { ok: false, tries: 0 }; }
  const host = o.target === ctx.host.ip || o.target === ctx.host.name ? ctx.host : ctx.host.via?.[o.target!];
  if (!host) { ctx.out(`hydra: ${o.target}: no route`, 'err'); return { ok: false, tries: 0 }; }
  if (!host.accounts?.length || !host.ssh) { ctx.out(`hydra: ${o.target}: no ssh service`, 'err'); return { ok: false, tries: 0 }; }
  const users = o.users ? ctx.wordlist(o.users) : [o.user!];
  const passes = o.passes ? ctx.wordlist(o.passes) : [o.pass!];
  if (!users || !passes) { ctx.out(`hydra: wordlist not found`, 'err'); return { ok: false, tries: 0 }; }
  const total = users.length * passes.length;
  ctx.out([`Hydra v9.5 (c) 2023 by van Hauser/THC & David Maciejak - Please do not use in commercial projects without permission`, ``, `[DATA] max 16 tasks per 1 server, overall 16 tasks, ${total} login tries (l:${users.length}/p:${passes.length}), ~${Math.max(1, Math.ceil(total / 16))} tries per task`, `[DATA] attacking ssh://${host.ip}:22/`].join('\n'));
  ctx.trace(1.5);
  const attempts: string[] = [];
  let found: { user: string; pass: string } | null = null;
  for (const u of users) {
    for (const p of passes) {
      if (found) break;
      const ok = host.accounts.some((a) => a.user === u && a.pass === p);
      attempts.push(`[ATTEMPT] target ${host.ip} - login "${u}" - pass "${p}" - ${attempts.length + 1} of ${total}`);
      ctx.trace(0.12);
      if (ok) found = { user: u, pass: p };
    }
  }
  const tail = attempts.slice(-10);
  ctx.out([...tail, found ? `[22][ssh] host: ${host.ip}   login: ${found.user}   password: ${found.pass}` : '', ``, found ? `1 of 1 target successfully completed, 1 valid password found` : `0 of 1 target completed, 0 valid passwords found`].filter(Boolean).join('\n'));
  return { ok: !!found, tries: total };
}

// ------------------------------------------------------------------ sqlmap
export function runSqlmap(args: string[], ctx: NetCtx): void {
  const uIdx = args.findIndex((a) => a === '-u');
  const url = uIdx >= 0 ? args[uIdx + 1] : args.find((a) => a.startsWith('http'));
  if (!url) return ctx.out('usage: sqlmap -u "http://host/item?id=1" [--dump] [--tables]', 'err');
  const dump = args.includes('--dump');
  const tables = args.includes('--tables');
  const m = url.match(/^https?:\/\/([^/:]+)(?::(\d+))?(\/[^?]*)\?(\S+)/);
  if (!m) return ctx.out('sqlmap: bad URL (need a query string)', 'err');
  const host = m[1] === ctx.host.ip || m[1] === ctx.host.name ? ctx.host : ctx.host.via?.[m[1]];
  if (!host?.http) return ctx.out('sqlmap: connection refused', 'err');
  const path = m[3];
  const qs = Object.fromEntries(new URLSearchParams(m[4]));
  const route = host.http.routes.find((r) => routeMatch(r, 'GET', path));
  const injectable = route ? Object.entries(route.injectable ?? {}) : [];
  const param = injectable.find(([p]) => p in qs)?.[0];
  if (!route || !param) {
    ctx.out([`[*] starting @ ${stamp()}`, `[INFO] testing connection to the target URL`, `[INFO] testing if the target URL content is stable`, `[WARNING] GET parameter '${Object.keys(qs)[0] ?? '?'}' does not seem to be injectable`].join('\n'), 'warn');
    return;
  }
  const table = injectable.find(([p]) => p === param)![1];
  const base = { ...qs };
  const app = host.http as HttpApp & { tables?: Record<string, Record<string, string>[]> };
  const rows = app.tables?.[table] ?? (host.tables as unknown as Record<string, Record<string, string>[]> | undefined)?.[table] ?? [];
  ctx.out([`[*] starting @ ${stamp()}`, `[INFO] testing connection to the target URL`, `[INFO] testing if GET parameter '${param}' is dynamic`, `[INFO] heuristic (basic) test shows that GET parameter '${param}' might be injectable`, `[INFO] testing for SQL injection on GET parameter '${param}'`, `it looks like the back-end DBMS is 'MySQL'.`, `[INFO] fetching entries for table '${table}'`].join('\n'));
  ctx.trace(3);
  const cols = Object.keys(rows[0] ?? {});
  if (!rows.length) return ctx.out(`[INFO] table '${table}' is empty`);
  if (tables) return ctx.out(`Database: app\n[1 table]\n+-------+\n| ${table} |\n+-------+`);
  if (dump) {
    const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c]).length)));
    const fmt = (v: string[]) => v.map((x, i) => x.padEnd(w[i])).join(' | ');
    return ctx.out([`Database: app`, `Table: ${table}`, `${rows.length} entries`, `+${w.map((n) => '-'.repeat(n)).join('-+-')}+`, `| ${fmt(cols)} |`, `+${w.map((n) => '-'.repeat(n)).join('-+-')}+`, ...rows.map((r) => `| ${fmt(cols.map((c) => String(r[c])))} |`), `+${w.map((n) => '-'.repeat(n)).join('-+-')}+`].join('\n'));
  }
  ctx.out(`[INFO] GET parameter '${param}' is vulnerable. use --dump to extract table '${table}'.`);
  void base;
}

// ------------------------------------------------------------------ ssh / scp
export function sshTarget(args: string[], ctx: NetCtx): { user: string; host: Host } | string {
  const a = args.filter((x) => !x.startsWith('-'));
  const spec = a[0];
  if (!spec) return 'usage: ssh user@host';
  const [user, hostPart] = spec.includes('@') ? spec.split('@') : [ctx.user ?? 'root', spec];
  const host = hostPart === ctx.host.ip || hostPart === ctx.host.name ? ctx.host : ctx.host.via?.[hostPart];
  if (!host) return `ssh: Could not resolve hostname ${hostPart}: Name or service not known`;
  if (!host.ssh) return `ssh: connect to host ${host.ip} port 22: Connection refused`;
  return { user, host };
}

export function sshCheck(host: Host, user: string, pass: string): boolean {
  return (host.accounts ?? []).some((a) => a.user === user && (!a.pass || a.pass === pass));
}

// ------------------------------------------------------------------ exploit db (fictional entries, real CVE shape)
export const EXPLOITS: { id: string; title: string; match: string }[] = [
  { id: 'CVE-2023-38408', title: 'OpenSSH < 9.3p2 - Remote Code Execution (ssh-agent forwarding)', match: 'openssh' },
  { id: 'CVE-2024-6387', title: 'OpenSSH 8.5p1 < 9.8p1 - regreSSHion Remote Code Execution', match: 'openssh 8.9' },
  { id: 'CVE-2021-41773', title: 'Apache httpd 2.4.49 - Path Traversal', match: 'apache 2.4.49' },
  { id: 'CVE-2019-11043', title: 'PHP-FPM 7.1 - Underflow to RCE', match: 'php-fpm' },
  { id: 'CVE-2022-22965', title: 'Spring4Shell - ClassLoader RCE', match: 'spring' },
  { id: 'CVE-2016-5195', title: 'Linux Kernel 2.6.22 < 4.8.3 - Dirty COW (SUID)', match: 'kernel 4.' },
  { id: 'CVE-2021-4034', title: 'polkit pkexec 0.105 - Local Privilege Escalation (PwnKit)', match: 'polkit' },
  { id: 'CVE-2019-14287', title: 'sudo < 1.8.28 - sudo -u#-1 Privilege Escalation', match: 'sudo 1.8.' },
];

// ------------------------------------------------------------------ directory listings
export function listingPage(h: Host, path: string, files: VFS): string {
  const prefix = path === '/' ? '/' : `${path}/`;
  const names = Object.keys(files).filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/')).map((k) => k.slice(prefix.length)).sort();
  const rows = names.map((n) => `    <a href="${n}">${n}</a>`).join('\n');
  return `<!doctype html><html><head><title>Index of ${path}</title></head><body><h1>Index of ${path}</h1><pre>\n${rows}\n</pre><hr><address>${h.name} - ${h.http?.server ?? 'httpd'}</address></body></html>`;
}

// ------------------------------------------------------------------ wordlists
export const DEFAULT_WORDLIST = [
  'admin', 'login', 'api', 'backup', 'config', 'robots.txt', 'sitemap.xml', 'uploads', 'images', 'css', 'js',
  'dashboard', 'status', 'health', 'metrics', 'docs', 'dev', 'test', 'old', 'tmp', 'private', 'internal',
  'playlist', 'scores', 'users', 'profiles', 'search', 'report', 'download', 'data', 'db', 'logs', 'git', 'env',
];
export const USERS_WORDLIST = ['admin', 'root', 'guest', 'carla', 'kev', 'dmitri', 'marco', 'signage', 'operator', 'manager', 'support'];

export function resolveDownload(ctx: NetCtx, p: string): string {
  return resolve(ctx.cwd, p);
}
export function fileUrlPath(p: string) {
  return p.startsWith('/') ? p : `/${p}`;
}
export function prettyMethod(m: string) { return title(m.toLowerCase()); }
export function httpStateFor(map: Record<string, HttpState>, id: string): HttpState {
  return (map[id] ??= newHttpState());
}
