// Fake shell toolkit for the story game. Every command here works only on
// in-memory game files, tables and captures handed in through ShellCtx.
// It is a text-processing toy (grep/sort/uniq/base64/sql-lite...), not a network tool.

export interface Packet { n: number; time: string; src: string; dst: string; proto: string; info: string; stream: number; payload?: string; sport?: number; dport?: number; transport?: "TCP" | "UDP" }
export interface VNode {
  content: string;
  perms?: string; // e.g. -rw-r--r--
  owner?: string;
  kind?: 'text' | 'binary' | 'pcap' | 'pdf' | 'config' | 'db';
  packets?: Packet[]; // for kind 'pcap'
}
export type VFS = Record<string, VNode>; // absolute paths, e.g. /var/log/scores.log
export type Row = Record<string, string | number>;

export interface ShellCtx {
  fs: VFS;
  cwd: string;
  tables?: Record<string, Row[]>;
  // game hook: called with the absolute path of every file a command reads
  onRead?: (path: string) => void;
}
export interface ShellResult { out: string; ok: boolean }

// ------------------------------------------------------------------ parsing
export function tokenize(line: string): string[][] {
  const stages: string[][] = [[]];
  let cur = '';
  let q: '"' | "'" | null = null;
  let had = false;
  const push = () => { if (had) stages[stages.length - 1].push(cur); cur = ''; had = false; };
  for (const ch of line) {
    if (q) {
      if (ch === q) q = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; had = true; continue; }
    if (ch === '|') { push(); stages.push([]); continue; }
    if (/\s/.test(ch)) { push(); continue; }
    cur += ch;
    had = true;
  }
  push();
  // Reject the whole line before any stage executes; do not silently repair syntax.
  return q || stages.some((s) => !s.length) ? [] : stages;
}

export function resolve(cwd: string, p: string): string {
  if (!p) return cwd;
  const parts = (p.startsWith('/') ? p : `${cwd}/${p}`).split('/');
  const outp: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') outp.pop();
    else outp.push(part);
  }
  return `/${outp.join('/')}`;
}

const SHELL_CMDS = new Set(['cat', 'ls', 'grep', 'sort', 'uniq', 'head', 'tail', 'wc', 'base64', 'xxd', 'strings', 'file', 'hashid', 'crack', 'find', 'sql', 'pcap', 'echo', 'awk', 'cut', 'pwd', 'cd']);
export const SHELL_COMMANDS = SHELL_CMDS;
export const isShellCommand = (line: string) => {
  const t = tokenize(line);
  return t.length > 1 || (t.length === 1 && SHELL_CMDS.has(t[0][0]));
};

// ------------------------------------------------------------------ runner
export function runPipeline(line: string, ctx: ShellCtx): ShellResult {
  const stages = tokenize(line);
  if (!stages.length && line.trim()) return err('shell: syntax error (unclosed quote or empty pipe stage)');
  let input: string | null = null;
  for (const argv of stages) {
    const r = runOne(argv, input, ctx);
    if (!r.ok) return r;
    input = r.out;
  }
  return { out: input ?? '', ok: true };
}

const err = (msg: string): ShellResult => ({ out: msg, ok: false });
const ok = (out: string): ShellResult => ({ out, ok: true });

function flags(argv: string[], withValue: string[] = [], allowed?: string) {
  const f = new Set<string>();
  const v: Record<string, string> = {};
  const rest: string[] = [];
  let error: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { rest.push(...argv.slice(i + 1)); break; }
    if (withValue.includes(a)) {
      v[a] = argv[++i] ?? '';
      if (!v[a]) error = `option ${a} requires a value`;
      continue;
    }
    const glued = withValue.find((w) => a.startsWith(w) && a.length > w.length);
    if (glued) { v[glued] = a.slice(glued.length); continue; }
    if (/^-[a-zA-Z]+$/.test(a)) {
      for (const c of a.slice(1)) {
        f.add(c);
        if (allowed !== undefined && !allowed.includes(c)) error = `unknown option -${c}`;
      }
      continue;
    }
    if (allowed !== undefined && a.startsWith('-') && a !== '-') error = `unknown option ${a}`;
    rest.push(a);
  }
  return { f, v, rest, error };
}

const FLAG_OPTIONS: Record<string, [string, string[]]> = {
  ls: ['la', []], grep: ['ivcn', []], sort: ['nr', ['-k', '-t']], uniq: ['c', []],
  head: ['', ['-n']], tail: ['', ['-n']], wc: ['lwc', []], base64: ['d', []],
  xxd: ['rp', []], strings: ['', ['-n']], find: ['', ['-name']],
  awk: ['', ['-F']], cut: ['', ['-d', '-f']],
};

function readFile(ctx: ShellCtx, p: string): VNode | null {
  const path = resolve(ctx.cwd, p);
  const n = ctx.fs[path] ?? null;
  if (n) ctx.onRead?.(path);
  return n;
}
const isDir = (ctx: ShellCtx, path: string) => Object.keys(ctx.fs).some((k) => k.startsWith(path === '/' ? '/' : `${path}/`) && k !== path);

function textOf(ctx: ShellCtx, file: string | undefined, input: string | null, cmd: string): ShellResult {
  if (file) {
    const n = readFile(ctx, file);
    if (!n) return err(`${cmd}: ${file}: No such file or directory`);
    if (n.kind === 'pcap') return err(`${cmd}: ${file}: binary capture file (try: pcap read ${file})`);
    return ok(n.content);
  }
  if (input === null) return err(`${cmd}: missing file operand`);
  return ok(input);
}
const lines = (t: string) => (t === '' ? [] : t.replace(/\n$/, '').split('\n'));

function runOne(argv: string[], input: string | null, ctx: ShellCtx): ShellResult {
  const [cmd, ...args] = argv;
  if (Object.hasOwn(FLAG_OPTIONS, cmd)) {
    const [allowed, withValue] = FLAG_OPTIONS[cmd];
    const { error } = flags(args, withValue, allowed);
    if (error) return err(`${cmd}: ${error}`);
  }
  switch (cmd) {
    case 'echo': return ok(args.join(' '));
    case 'pwd': return ok(ctx.cwd);
    case 'cd': {
      const target = resolve(ctx.cwd, args[0] ?? '/');
      if (!isDir(ctx, target) && target !== '/') return err(`cd: ${args[0]}: No such directory`);
      ctx.cwd = target;
      return ok('');
    }
    case 'cat': {
      if (!args.length) return input === null ? err('cat: missing file operand') : ok(input);
      const outs: string[] = [];
      for (const a of args) {
        const r = textOf(ctx, a, null, 'cat');
        if (!r.ok) return r;
        const n = readFile(ctx, a)!;
        outs.push(n.kind === 'binary' || n.kind === 'pdf' ? n.content.replace(/[\x00-\x08\x0e-\x1f]/g, '.') : r.out);
      }
      return ok(outs.join('\n'));
    }
    case 'ls': {
      const { f, rest } = flags(args);
      const dir = resolve(ctx.cwd, rest[0] ?? '');
      if (ctx.fs[dir]) return ok(f.has('l') ? lsLine(dir.split('/').pop()!, ctx.fs[dir]) : dir.split('/').pop()!);
      const prefix = dir === '/' ? '/' : `${dir}/`;
      const kids = new Map<string, VNode | null>();
      for (const k of Object.keys(ctx.fs)) {
        if (!k.startsWith(prefix)) continue;
        const name = k.slice(prefix.length).split('/')[0];
        if (!f.has('a') && name.startsWith('.')) continue;
        const isFile = k.slice(prefix.length) === name;
        if (!kids.has(name) || isFile) kids.set(name, isFile ? ctx.fs[k] : null);
      }
      if (!kids.size && !isDir(ctx, dir)) return err(`ls: cannot access '${rest[0] ?? dir}': No such file or directory`);
      const names = [...kids.keys()].sort();
      if (!f.has('l')) return ok(names.map((n) => (kids.get(n) ? n : `${n}/`)).join('  '));
      const outl = [`total ${names.length}`];
      if (f.has('a')) outl.push('drwxr-xr-x  root   root       -  .', 'drwxr-xr-x  root   root       -  ..');
      for (const n of names) {
        const node = kids.get(n);
        outl.push(node ? lsLine(n, node) : `drwxr-xr-x  root   root       -  ${n}/`);
      }
      return ok(outl.join('\n'));
    }
    case 'grep': {
      const { f, rest } = flags(args);
      const [pat, file] = rest;
      if (pat === undefined) return err('usage: grep [-i -v -c -n] PATTERN [FILE]');
      const src = textOf(ctx, file, input, 'grep');
      if (!src.ok) return src;
      let re: RegExp;
      try { re = new RegExp(pat, f.has('i') ? 'i' : ''); } catch { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), f.has('i') ? 'i' : ''); }
      const hits: string[] = [];
      lines(src.out).forEach((l, i) => { if (re.test(l) !== f.has('v')) hits.push(f.has('n') ? `${i + 1}:${l}` : l); });
      return ok(f.has('c') ? String(hits.length) : hits.join('\n'));
    }
    case 'sort': {
      const { f, v, rest } = flags(args, ['-k', '-t']);
      const src = textOf(ctx, rest[0], input, 'sort');
      if (!src.ok) return src;
      const key = (l: string) => {
        if (!v['-k']) return l;
        const parts = v['-t'] ? l.split(v['-t']) : l.trim().split(/\s+/);
        return parts[parseInt(v['-k'], 10) - 1] ?? '';
      };
      const ls = lines(src.out).sort((a, b) => {
        const ka = key(a); const kb = key(b);
        if (f.has('n')) return (parseFloat(ka) || 0) - (parseFloat(kb) || 0);
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      });
      if (f.has('r')) ls.reverse();
      return ok(ls.join('\n'));
    }
    case 'uniq': {
      const { f, rest } = flags(args);
      const src = textOf(ctx, rest[0], input, 'uniq');
      if (!src.ok) return src;
      const outl: [string, number][] = [];
      for (const l of lines(src.out)) {
        const last = outl[outl.length - 1];
        if (last && last[0] === l) last[1]++;
        else outl.push([l, 1]);
      }
      return ok(outl.map(([l, n]) => (f.has('c') ? `${String(n).padStart(7)} ${l}` : l)).join('\n'));
    }
    case 'head':
    case 'tail': {
      const { v, rest } = flags(args, ['-n']);
      const count = v['-n'] ?? '10';
      if (!/^\d+$/.test(count) || !Number.isSafeInteger(Number(count))) return err(`${cmd}: invalid line count '${count}'`);
      const n = Number(count);
      const src = textOf(ctx, rest[0], input, cmd);
      if (!src.ok) return src;
      const ls = lines(src.out);
      return ok((cmd === 'head' ? ls.slice(0, n) : n === 0 ? [] : ls.slice(-n)).join('\n'));
    }
    case 'wc': {
      const { f, rest } = flags(args);
      const src = textOf(ctx, rest[0], input, 'wc');
      if (!src.ok) return src;
      const l = lines(src.out).length;
      const w = src.out.split(/\s+/).filter(Boolean).length;
      const c = src.out.length;
      if (f.has('l')) return ok(String(l));
      if (f.has('w')) return ok(String(w));
      if (f.has('c')) return ok(String(c));
      return ok(`${l} ${w} ${c}`);
    }
    case 'base64': {
      const { f, rest } = flags(args);
      const src = textOf(ctx, rest[0], input, 'base64');
      if (!src.ok) return src;
      if (f.has('d')) {
        try { return ok(fromB64(src.out.trim())); } catch { return err('base64: invalid input'); }
      }
      return ok(toB64(src.out));
    }
    case 'xxd': {
      const { f, rest } = flags(args);
      const src = textOf(ctx, rest[0], input, 'xxd');
      if (!src.ok) return src;
      if (f.has('r') && f.has('p')) {
        const hex = src.out.replace(/[^0-9a-fA-F]/g, '');
        if (hex.length % 2) return err('xxd: odd number of hex digits');
        let s = '';
        for (let i = 0; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
        return ok(s);
      }
      if (f.has('p')) return ok([...src.out].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
      const rows: string[] = [];
      for (let i = 0; i < src.out.length; i += 16) {
        const chunk = src.out.slice(i, i + 16);
        const hex = [...chunk].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join(' ');
        rows.push(`${i.toString(16).padStart(8, '0')}: ${hex.padEnd(47)}  ${chunk.replace(/[^\x20-\x7e]/g, '.')}`);
      }
      return ok(rows.join('\n'));
    }
    case 'strings': {
      const { v, rest } = flags(args, ['-n']);
      const count = v['-n'] ?? '4';
      if (!/^\d+$/.test(count) || !Number.isSafeInteger(Number(count)) || Number(count) < 1) return err(`strings: invalid minimum length '${count}'`);
      const min = Number(count);
      if (!rest[0] && input === null) return err('strings: missing file operand');
      const n = rest[0] ? readFile(ctx, rest[0]) : null;
      if (rest[0] && !n) return err(`strings: ${rest[0]}: No such file`);
      const raw = n ? n.content : input!;
      if (min > raw.length) return ok('');
      const runs = raw.match(new RegExp(`[\\x20-\\x7e]{${min},}`, 'g')) ?? [];
      return ok(runs.join('\n'));
    }
    case 'file': {
      if (!args[0]) return err('usage: file FILE');
      const n = readFile(ctx, args[0]);
      if (!n) return err(`${args[0]}: cannot open (No such file or directory)`);
      return ok(`${args[0]}: ${describe(n)}`);
    }
    case 'hashid': {
      const h = args[0] ?? (input ?? '').trim();
      if (!h) return err('usage: hashid HASH');
      return ok(`Analyzing '${h}'\n${hashGuess(h).map((g) => `[+] ${g}`).join('\n')}`);
    }
    case 'crack': {
      const [hash, wl] = args;
      if (!hash || !wl) return err('usage: crack HASH WORDLIST');
      const list = readFile(ctx, wl);
      if (!list) return err(`crack: ${wl}: No such file`);
      const type = hashGuess(hash)[0];
      if (type !== 'MD5') return err(`crack: this rig only does MD5 (that looks like ${type})`);
      const words = lines(list.content);
      for (const word of words) if (md5(word) === hash.toLowerCase()) return ok(`[+] ${hash} : ${word}   (${words.indexOf(word) + 1}/${words.length} tried)`);
      return ok(`[-] exhausted ${words.length} words. not in this list.`);
    }
    case 'find': {
      const { v, rest } = flags(args, ['-name']);
      const base = resolve(ctx.cwd, rest[0] ?? '.');
      const pat = v['-name'];
      const re = pat ? new RegExp(`^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i') : null;
      const hits = Object.keys(ctx.fs).filter((k) => (base === '/' || k.startsWith(`${base}/`)) && (!re || re.test(k.split('/').pop()!))).sort();
      return ok(hits.join('\n'));
    }
    case 'sql': {
      const q = args.join(' ');
      return sql(q, ctx.tables ?? {});
    }
    case 'pcap': {
      const [sub, file, streamArg] = args;
      if (!sub || !file) return err('usage: pcap read FILE  |  pcap follow FILE STREAM');
      const n = readFile(ctx, file);
      if (!n || n.kind !== 'pcap' || !n.packets) return err(`pcap: ${file}: not a capture file`);
      if (sub === 'read') return ok(['  No.  Time      Source          Destination     Proto   Stream  Info', ...n.packets.map((p) => `${String(p.n).padStart(4)}  ${p.time.padEnd(8)}  ${p.src.padEnd(15)} ${p.dst.padEnd(15)} ${p.proto.padEnd(7)} ${String(p.stream).padStart(4)}    ${p.info}`)].join('\n'));
      if (sub === 'follow') {
        const sid = parseInt(streamArg ?? '', 10);
        const pk = n.packets.filter((p) => p.stream === sid && p.payload);
        if (!pk.length) return err(`pcap: no payload data in stream ${streamArg ?? '?'}`);
        return ok(pk.map((p) => `${p.src} > ${p.payload}`).join('\n'));
      }
      return err(`pcap: unknown subcommand '${sub}'`);
    }
    case 'awk': {
      const { v, rest } = flags(args, ['-F']);
      const prog = rest[0] ?? '';
      const m = prog.match(/^\{\s*print\s+(.+?)\s*\}$/);
      if (!m) return err("awk: this awk only knows '{print $N, $M}'");
      const fieldsIdx = m[1].split(/[\s,]+/).map((x) => (x === '$0' ? 0 : parseInt(x.replace('$', ''), 10)));
      const src = textOf(ctx, rest[1], input, 'awk');
      if (!src.ok) return src;
      return ok(lines(src.out).map((l) => {
        const parts = v['-F'] ? l.split(v['-F']) : l.trim().split(/\s+/);
        return fieldsIdx.map((i) => (i === 0 ? l : parts[i - 1] ?? '')).join(' ');
      }).join('\n'));
    }
    case 'cut': {
      const { v, rest } = flags(args, ['-d', '-f']);
      const d = v['-d'] ?? '\t';
      const fi = (v['-f'] ?? '1').split(',').map((x) => parseInt(x, 10) - 1);
      const src = textOf(ctx, rest[0], input, 'cut');
      if (!src.ok) return src;
      return ok(lines(src.out).map((l) => fi.map((i) => l.split(d)[i] ?? '').join(d)).join('\n'));
    }
    default:
      return err(`${cmd}: command not found`);
  }
}

function lsLine(name: string, n: VNode): string {
  return `${(n.perms ?? '-rw-r--r--').padEnd(10)}  ${(n.owner ?? 'root').padEnd(6)} ${(n.owner ?? 'root').padEnd(6)} ${String(n.content.length).padStart(6)}  ${name}`;
}

function describe(n: VNode): string {
  if (n.kind === 'pcap') return 'pcap capture file, link-type EN10MB (Ethernet)';
  if (n.kind === 'pdf') return 'PDF document, version 1.4';
  if (n.kind === 'db') return 'SQLite 3.x database';
  if (n.kind === 'binary') return 'data';
  const t = n.content.trim();
  if (/^[A-Za-z0-9+/=\s]+$/.test(t) && t.length % 4 === 0 && /[A-Z]/.test(t) && /[0-9]/.test(t)) return 'ASCII text (looks base64-encoded)';
  if (/^[0-9a-fA-F\s]+$/.test(t) && t.length > 16) return 'ASCII text (looks hex-encoded)';
  return 'ASCII text';
}

export function hashGuess(h: string): string[] {
  const t = h.trim();
  if (/^\$2[aby]\$/.test(t)) return ['bcrypt', 'Blowfish(OpenBSD)'];
  if (/^[a-f0-9]{32}$/i.test(t)) return ['MD5', 'NTLM', 'MD4'];
  if (/^[a-f0-9]{40}$/i.test(t)) return ['SHA-1', 'RIPEMD-160'];
  if (/^[a-f0-9]{64}$/i.test(t)) return ['SHA-256', 'SHA3-256'];
  return ['Unknown hash'];
}

// ------------------------------------------------------------------ base64 (latin1 strings)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toB64(s: string): string {
  let o = '';
  for (let i = 0; i < s.length; i += 3) {
    const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2);
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    o += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < s.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < s.length ? B64[n & 63] : '=');
  }
  return o;
}
export function fromB64(s: string): string {
  const clean = s.replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4) throw new Error('bad');
  let o = '';
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((clean[i + 2] === '=' ? 0 : B64.indexOf(clean[i + 2])) << 6) | (clean[i + 3] === '=' ? 0 : B64.indexOf(clean[i + 3]));
    o += String.fromCharCode((n >> 16) & 255);
    if (clean[i + 2] !== '=') o += String.fromCharCode((n >> 8) & 255);
    if (clean[i + 3] !== '=') o += String.fromCharCode(n & 255);
  }
  return o;
}

// ------------------------------------------------------------------ sql-lite
// SELECT cols FROM table [WHERE a op b [AND|OR ...]] [ORDER BY col [ASC|DESC]] [LIMIT n]
// plus COUNT(*) and GROUP BY one column.
export function sql(q: string, tables: Record<string, Row[]>): ShellResult {
  const m = q.trim().replace(/;$/, '').match(/^select\s+(.+?)\s+from\s+(\w+)(?:\s+where\s+(.+?))?(?:\s+group\s+by\s+(\w+))?(?:\s+order\s+by\s+(\w+|count\(\*\))(?:\s+(asc|desc))?)?(?:\s+limit\s+(\d+))?$/i);
  if (!m) return err('sql: syntax error (this console supports SELECT ... FROM ... [WHERE] [GROUP BY] [ORDER BY] [LIMIT])');
  const [, colsRaw, table, where, group, order, dir, limit] = m;
  const rows = Object.hasOwn(tables, table.toLowerCase()) ? tables[table.toLowerCase()] : undefined;
  if (!rows) return err(`sql: no such table: ${table}. tables: ${Object.keys(tables).join(', ') || '(none)'}`);
  let res = rows.filter((r) => (where ? evalWhere(where, r) : true));
  const cols = colsRaw.split(',').map((c) => c.trim());
  let outRows: Row[];
  if (group) {
    const g = new Map<string | number, Row[]>();
    for (const r of res) { const k = r[group]; g.set(k, [...(g.get(k) ?? []), r]); }
    outRows = [...g.entries()].map(([k, rs]) => {
      const o: Row = {};
      for (const c of cols) o[c] = /^count\(\*\)$/i.test(c) ? rs.length : c === group ? k : rs[0][c];
      return o;
    });
  } else if (cols.length === 1 && /^count\(\*\)$/i.test(cols[0])) {
    outRows = [{ 'count(*)': res.length }];
  } else {
    outRows = res.map((r) => (cols[0] === '*' ? { ...r } : Object.fromEntries(cols.map((c) => [c, r[c] ?? 'NULL']))));
  }
  if (order) {
    const key = /count/i.test(order) ? Object.keys(outRows[0] ?? {}).find((k) => /count/i.test(k)) ?? order : order;
    outRows.sort((a, b) => {
      const x = a[key], y = b[key];
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return dir?.toLowerCase() === 'desc' ? -c : c;
    });
  }
  if (limit) outRows = outRows.slice(0, parseInt(limit, 10));
  res = outRows;
  if (!res.length) return ok('(0 rows)');
  const headers = Object.keys(res[0]);
  const w = headers.map((h) => Math.max(h.length, ...res.map((r) => String(r[h]).length)));
  const fmt = (vals: string[]) => vals.map((v, i) => v.padEnd(w[i])).join(' | ');
  return ok([fmt(headers), w.map((n) => '-'.repeat(n)).join('-+-'), ...res.map((r) => fmt(headers.map((h) => String(r[h])))), `(${res.length} rows)`].join('\n'));
}

function evalWhere(expr: string, r: Row): boolean {
  const ors = expr.split(/\s+or\s+/i);
  return ors.some((part) => part.split(/\s+and\s+/i).every((c) => evalCond(c.trim(), r)));
}
function evalCond(c: string, r: Row): boolean {
  const m = c.match(/^(\w+)\s*(<=|>=|!=|<>|=|<|>|like)\s*(.+)$/i);
  if (!m) return false;
  const [, col, opRaw, rawVal] = m;
  const op = opRaw.toLowerCase();
  const lhs = r[col];
  if (lhs === undefined) return false;
  const val = rawVal.trim().replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1');
  if (op === 'like') {
    const re = new RegExp(`^${val.replace(/[.+^${}()|[\]\\*?]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')}$`, 'i');
    return re.test(String(lhs));
  }
  const num = typeof lhs === 'number' && !Number.isNaN(Number(val));
  const a: string | number = num ? lhs : String(lhs);
  const b: string | number = num ? Number(val) : val;
  switch (op) {
    case '=': return a === b;
    case '!=': case '<>': return a !== b;
    case '<': return a < b;
    case '>': return a > b;
    case '<=': return a <= b;
    case '>=': return a >= b;
  }
  return false;
}

// ------------------------------------------------------------------ md5 (for the game-side cracker)
export function md5(str: string): string {
  const k: number[] = [];
  for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
  const r = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const bytes: number[] = [];
  for (const ch of unescape(encodeURIComponent(str))) bytes.push(ch.charCodeAt(0));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push(i < 4 ? (bitLen >>> (8 * i)) & 255 : 0);
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let off = 0; off < bytes.length; off += 64) {
    const m: number[] = [];
    for (let i = 0; i < 16; i++) m[i] = bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) | (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24);
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      let f: number, g: number;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const tmp = d;
      d = c;
      c = b;
      const x = (a + f + k[i] + m[g]) | 0;
      b = (b + ((x << r[i]) | (x >>> (32 - r[i])))) | 0;
      a = tmp;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  return [a0, b0, c0, d0].map((n) => [0, 1, 2, 3].map((i) => ((n >>> (8 * i)) & 255).toString(16).padStart(2, '0')).join('')).join('');
}
