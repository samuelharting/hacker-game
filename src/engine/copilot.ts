// ghost as an AI copilot for triage. It picks toolkit commands for plain-words
// requests ("find the weird rows in the score log"), runs them against the
// in-memory files of the box you're on, and summarizes. Like a real AI helper
// it sometimes uses a slightly wrong flag, so the player has to verify.
import type { Row, ShellResult, VFS } from './shell';
import { hashGuess } from './shell';
import { filterPackets } from './pcap';

export interface CopilotCtx {
  fs: VFS;
  cwd: string;
  tables?: Record<string, Row[]>;
  exec: (line: string) => ShellResult; // quiet run, used to read results before answering
  sloppy: boolean; // true = this answer gets the slightly wrong flag
  lastSlip: CopilotReply | null; // the previous sloppy answer, for "are you sure?"
  focus?: string; // folder of the case you're on: its files win ties against old jobs' files
  recent?: string; // the last few terminal lines, so "decode that" can mean what's on screen
}
export interface CopilotReply {
  text: string;
  run: string[];
  why: string;
  explain?: string;
  slipped?: boolean;
  fix?: string[]; // the right commands, used when the player asks ghost to double-check
  fixText?: string;
}

const has = (t: string, ...w: string[]) => w.some((x) => t.includes(x));
const q = (s: string) => (/^[\w./~-]+$/.test(s) ? s : `'${s}'`);

/** Plain-words request -> copilot reply, or null if it's not a toolkit/triage ask. */
export function copilotReply(raw: string, c: CopilotCtx): CopilotReply | null {
  const t = raw.toLowerCase();

  // "are you sure?" -> rerun the last sloppy triage with the right flags
  if (c.lastSlip?.fix && has(t, 'sure', 'verify', 'double check', 'double-check', 'check again', 'wrong', 'recheck', 're-check', 'redo', 'check that', 'really')) {
    return { text: c.lastSlip.fixText ?? 'reran it properly.', run: c.lastSlip.fix, why: 'reran with the right flags to check my own work.', explain: 'always re-run an AI\'s query yourself before you act on it. a single flag changes the answer.' };
  }

  const HASH = /\b([a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64}|\$2[aby]\$\S+)\b/i;
  // "crack the shared hash": no hash pasted, so use the newest one on screen
  const onScreen = has(t, 'crack') && has(t, 'hash') ? (c.recent ?? '').split('\n').reverse().map((l) => l.match(HASH)?.[1]).find(Boolean) : undefined;
  const hashInMsg = raw.match(HASH)?.[1] ?? onScreen;
  if (hashInMsg && has(t, 'crack', 'reverse', 'password')) {
    // every wordlist on the box, the case's own lists first, big generic ones last
    const lists = Object.keys(c.fs).filter((k) => /wordlist|rockyou|words|\.lst$/.test(k) && c.fs[k].kind !== 'pcap').sort((a, b) => Number(!!c.focus && b.startsWith(c.focus)) - Number(!!c.focus && a.startsWith(c.focus)) || Number(/rockyou/.test(b)) - Number(/rockyou/.test(a)));
    if (!lists.length) return { text: 'no wordlist on this box. go back to your relay, the wordlists live there.', run: [], why: '' };
    const run = [`hashid ${hashInMsg}`];
    let r: ShellResult = { ok: false, out: '' };
    for (const wl of lists.slice(0, 4)) {
      run.push(`crack ${hashInMsg} ${q(rel(wl, c.cwd))}`);
      r = c.exec(`crack ${hashInMsg} ${wl}`);
      if (r.ok && r.out.startsWith('[+]')) break;
    }
    return { text: r.ok && r.out.startsWith('[+]') ? `cracked it${run.length > 2 ? ` on list ${run.length - 1}` : ''}: ${r.out.split(' : ')[1]?.split(' ')[0]}.` : `no luck on ${run.length - 1} list${run.length > 2 ? 's' : ''}: ${r.out}`, run, why: 'identify the hash type first, then try every word in the list against it.', explain: 'fast unsalted hashes like MD5 fall to wordlists in seconds. real systems use slow salted hashes (bcrypt, argon2).' };
  }
  if (hashInMsg || has(t, 'what hash', 'hash type', 'hashid', 'identify the hash')) {
    const h = hashInMsg ?? findHash(c);
    if (!h) return { text: "i don't see a hash. paste it in, or tell me which file it's in.", run: [], why: '' };
    const guess = hashGuess(h)[0];
    return { text: `that's ${guess === 'MD5' ? 'an MD5' : guess} hash${guess === 'MD5' ? ' (or NTLM, same length, check the context)' : ''}.`, run: [`hashid ${h}`], why: 'hash length and format give away the algorithm.', explain: 'identifying the hash type is step one of any cracking job. defenders pick slow, salted hashes so this step leads nowhere.' };
  }

  const file = pickFile(t, c);

  if (has(t, 'base64', 'decode', 'encoded')) {
    const B64RE = /[A-Za-z0-9+/]{12,}={0,2}/g;
    const tokenInMsg = raw.match(/\b[A-Za-z0-9+/]{12,}={0,2}(?=\s|$)/)?.[0];
    if (tokenInMsg && /[0-9+/=]|[A-Z].*[a-z]/.test(tokenInMsg)) {
      const line = `echo ${tokenInMsg} | base64 -d`;
      const r = c.exec(line);
      return { text: r.ok ? `decoded: ${r.out.slice(0, 160)}` : "that's not valid base64.", run: [line], why: 'base64 is an encoding, not encryption. -d turns it back.', explain: 'base64 hides nothing. secrets "obscured" with it are plain text to anyone who looks.' };
    }
    if (!file) {
      // "decode that" / "the base64 in that KNG line": use what's on screen, lines that share a word with the ask first
      const words = t.split(/[^a-z0-9_]+/).filter((w) => w.length > 2 && !['the', 'base64', 'decode', 'that', 'line', 'this', 'value', 'encoded', 'string'].includes(w));
      const lines = (c.recent ?? '').split('\n').reverse();
      const ranked = [...lines.filter((l) => words.some((w) => l.toLowerCase().includes(w))), ...lines];
      for (const l of ranked) {
        const tok = (l.match(B64RE) ?? []).find((x) => x.length % 4 === 0 && /[A-Z]/.test(x) && /[a-z]/.test(x) && /\d|=/.test(x));
        if (!tok) continue;
        const line = `echo ${tok} | base64 -d`;
        const r = c.exec(line);
        if (!r.ok) continue;
        return { text: `decoded the one on screen: ${r.out.slice(0, 160)}`, run: [line], why: 'took the base64 value from the output we just looked at and decoded it.', explain: 'HTTP Basic auth is just user:password in base64. anyone who can read the log or the traffic can read the password.' };
      }
      return { text: 'decode what? name the file, or paste the string.', run: [], why: '' };
    }
    const line = `base64 -d ${q(file)}`;
    const r = c.exec(line);
    if (r.ok) return { text: `decoded: ${r.out.slice(0, 160)}`, run: [line], why: 'base64 is an encoding, not encryption. -d turns it back.', explain: 'base64 hides nothing. secrets "obscured" with it are plain text to anyone who looks.' };
    // not a base64 file: look for base64-looking tokens inside it (auth headers, config values)
    const content = c.exec(`cat ${q(file)}`).out;
    const tokens = [...new Set((content.match(B64RE) ?? []).filter((x) => x.length % 4 === 0 && /[A-Z]/.test(x) && /[a-z]/.test(x) && /\d|=/.test(x)))];
    if (tokens.length) {
      const run = [`grep -c ${tokens[0]} ${q(file)}`, `echo ${tokens[0]} | base64 -d`];
      const dec = c.exec(run[1]);
      return { text: dec.ok ? `found a base64 blob in ${file.split('/').pop()} (${tokens.length} distinct). first one decodes to: ${dec.out.slice(0, 120)}` : 'found something base64-ish but it does not decode.', run, why: 'pulled the base64-looking value out of the file and decoded it.', explain: 'HTTP Basic auth is just user:password in base64. anyone who can read the log or the traffic can read the password.' };
    }
    const hex = `xxd -r -p ${q(file)}`;
    const rh = c.exec(hex);
    return { text: rh.ok ? `not base64, it was hex: ${rh.out.slice(0, 160)}` : "that doesn't decode as base64 or hex.", run: [line, hex], why: 'tried base64 first, then hex when that failed.' };
  }
  if (has(t, 'capture', 'pcap', 'packets', 'traffic')) {
    const caps = Object.keys(c.fs).filter((k) => c.fs[k].kind === 'pcap').sort((a, b) => Number(!!c.focus && b.startsWith(c.focus)) - Number(!!c.focus && a.startsWith(c.focus)));
    const cap = caps.find((k) => !file || k === file) ?? caps[0];
    if (!cap) return { text: 'no capture files on this box.', run: [`find / -name '*.pcap'`], why: 'looking for capture files first.' };
    const rel = cap.startsWith(`${c.cwd}/`) ? cap.slice(c.cwd.length + 1) : cap;
    if (has(t, 'cred', 'pass', 'login', 'secret', 'key', 'token')) {
      const pk = c.fs[cap].packets ?? [];
      const good = 'frame contains "pass" || frame contains "Authorization"';
      const bad = 'tcp.port == 80'; // the slip: assumes web = port 80, misses the admin panel on 8080
      const hits = filterPackets(pk, good).packets;
      const stream = hits.find((p) => p.stream >= 0)?.stream;
      const fix = [`pcap read ${rel}`, `pcap filter ${good}`, ...(stream !== undefined ? [`pcap follow ${stream}`] : [])];
      if (c.sloppy) {
        const badHits = filterPackets(pk, bad).packets.filter((p) => /pass/i.test(p.payload ?? ''));
        return {
          text: badHits.length ? 'found a password in the web traffic.' : `filtered to web traffic. ${filterPackets(pk, bad).packets.length} packets, no creds in there. capture looks clean.`,
          run: [`pcap read ${rel}`, `pcap filter ${bad}`],
          why: 'creds usually ride on plain HTTP, so i filtered to web traffic.',
          explain: 'a display filter only shows what you asked for. a narrow filter can hide the one packet that matters.',
          slipped: true,
          fix,
          fixText: stream !== undefined ? `my filter was too narrow: port 80 only, and the admin panel talks on 8080. searching the payloads instead: stream ${stream} has it in plain text.` : 'searched every payload for "pass" this time. nothing.',
        };
      }
      return {
        text: stream !== undefined ? `stream ${stream} has a login in plain text. following it.` : 'searched every payload for "pass". nothing in this capture.',
        run: fix,
        why: 'search every payload for "pass", then follow the stream that has it.',
        explain: 'anything sent over plain HTTP is readable by anyone on the same network. that is the whole case for TLS everywhere.',
      };
    }
    return { text: `opened ${cap.split('/').pop()}. look at the protocols and streams, then follow the one that matters.`, run: [`pcap read ${cap}`], why: 'read the packet list before following any stream.', explain: 'unencrypted protocols put everything on the wire in plain text. that is why everything should be TLS.' };
  }
  if (has(t, 'strings', 'binary', 'firmware')) {
    if (!file) return null;
    return { text: 'pulled the readable text out of it.', run: [`strings ${q(file)}`], why: 'binaries still carry plain-text strings: banners, paths, sometimes passwords.' };
  }
  if (has(t, 'find file', 'find the file', 'where is', 'look for files', 'find all')) {
    const word = t.match(/(?:named|called|for)\s+['"]?([\w.*-]+)/)?.[1] ?? '*.log';
    const pat = word.includes('*') ? word : `*${word}*`;
    const line = `find / -name '${pat}'`;
    const r = c.exec(line);
    return { text: r.out ? `found ${r.out.split('\n').length}:\n${r.out}` : 'nothing matches.', run: [line], why: 'find walks the whole filesystem and matches names.' };
  }

  const dupe = has(t, 'same', 'duplicate', 'reuse', 'shared', 'shares', 'match');
  if (dupe && c.tables && Object.keys(c.tables).length) return dupeTriage(t, c);
  // whole words only: "account" is not "count", "laptop" is not "top", "suspects" is not "sus"
  const triage = /\b(weird|odd|suspicious|outliers?|anomal\w*|triage|analy[sz]\w*|impossible|fake|most|top|summari[sz]\w*|count|strange|sus)\b/.test(t);
  if (!triage) return tableIntent(t, c) ?? readIntent(t, c);
  const aboutData = !!file || /\b(log|logs|file|files|rows?|table|tables|database|db|sql|csv)\b/.test(t);
  if (!aboutData) return null;
  if (c.tables && Object.keys(c.tables).length && (has(t, 'table', 'database', 'db', 'sql') || !file)) return sqlTriage(t, c);
  if (!file) {
    const logs = Object.keys(c.fs).filter((k) => /\.(log|csv|txt)$/.test(k));
    return logs.length
      ? { text: `which file? i see: ${logs.map((k) => k.split('/').pop()).join(', ')}`, run: [], why: '' }
      : { text: 'nothing to triage on this box.', run: [], why: '' };
  }
  return fileTriage(file, c);
}

function findHash(c: CopilotCtx): string | null {
  for (const n of Object.values(c.fs)) {
    const m = n.content.match(/\b([a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64})\b/i);
    if (m) return m[1];
  }
  return null;
}

const STOP = new Set(['the', 'and', 'for', 'find', 'file', 'files', 'rows', 'weird', 'this', 'that', 'what', 'whats', "what's", 'with', 'from', 'look', 'read', 'open', 'show', 'cat', 'print', 'view', 'check', 'see', 'into', 'inside', 'contents', 'content', 'please', 'can', 'you', 'pull', 'out', 'anything', 'there', 'thing', 'one', 'list', 'about', 'all', 'some', 'its', 'any']);
const EXTS = new Set(['log', 'txt', 'csv', 'conf', 'bak', 'cfg', 'bin', 'json', 'pcap', 'md']);
const ALIAS: Record<string, string[]> = { backup: ['bak'], config: ['conf', 'cfg'], setting: ['conf', 'cfg'], capture: ['pcap'], dump: ['sql', 'txt'] };
const stemOf = (w: string) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '');
function near(a: string, b: string): boolean {
  // one typo (insert, delete, swap or change) on words long enough to mean something
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

/** Score every file on this box against loose words ("profiles", "the log", "auth log", "the backup"). */
export function rankFiles(t: string, c: { fs: VFS; cwd: string; focus?: string }): { path: string; score: number }[] {
  const words = t.split(/[^a-z0-9_.'-]+/).filter((w) => w.length > 1 && !STOP.has(w));
  const outp: { path: string; score: number }[] = [];
  for (const path of Object.keys(c.fs)) {
    if (c.fs[path].kind === 'pcap') continue;
    const full = path.split('/').pop()!.toLowerCase();
    const dot = full.lastIndexOf('.');
    const base = dot > 0 ? full.slice(0, dot) : full;
    const ext = dot > 0 ? full.slice(dot + 1) : '';
    const dirs = path.toLowerCase().split('/').slice(0, -1).join('/');
    let sc = 0;
    if (t.includes(full)) sc += 10;
    for (const w of words) {
      const stem = stemOf(w);
      if (EXTS.has(stem) && stem === ext) { sc += 2; continue; }
      if (ALIAS[stem] && ALIAS[stem].includes(ext)) sc += 2;
      if (stem.length < 3) continue;
      if (base.includes(stem)) sc += 3;
      else if (base.split(/[-_.]/).some((part) => near(part, stem) || near(stemOf(part), stem))) sc += 2.5;
      else if (dirs.includes(stem)) sc += 1.5;
    }
    if (!sc) continue;
    if (path.startsWith(`${c.cwd}/`)) sc += 0.5;
    if (c.focus && path.startsWith(c.focus)) sc += 1; // the case you're on beats old jobs' files
    if (/\/\.|\/(readme|motd\.txt)$/i.test(path)) sc -= 0.25; // dotfiles + banners lose ties
    outp.push({ path, score: sc });
  }
  return outp.sort((a, b) => b.score - a.score);
}
const rel = (p: string, cwd: string) => (p.startsWith(`${cwd}/`) ? p.slice(cwd.length + 1) : p);

/** Match words in the request to a file on this box ("score log" -> scores.log). */
function pickFile(t: string, c: CopilotCtx): string | null {
  const best = rankFiles(t, c)[0];
  if (!best || best.score < 1) return null;
  return rel(best.path, c.cwd);
}

/** "who paid the tipline? check the payments table": filter the table by a word from the question instead of dumping it. */
function tableIntent(t: string, c: CopilotCtx): CopilotReply | null {
  if (!c.tables) return null;
  const words = t.split(/[^a-z0-9_.'-]+/).filter((w) => w.length > 3 && !STOP.has(w));
  const name = Object.keys(c.tables).find((k) => words.some((w) => stemOf(w) === stemOf(k.toLowerCase())));
  if (!name) return null;
  const rows = c.tables[name];
  for (const w of words) {
    if (stemOf(w) === stemOf(name.toLowerCase())) continue;
    for (const col of Object.keys(rows[0] ?? {})) {
      const hit = rows.find((row) => String(row[col]).toLowerCase().includes(stemOf(w)));
      if (!hit || typeof hit[col] !== 'string') continue;
      const line = `sql "SELECT * FROM ${name} WHERE ${col} = '${hit[col]}'"`;
      return { text: `"${w}" shows up in ${name}.${col}. filtered on that instead of dumping the whole table.`, run: [line], why: 'a WHERE clause pulls only the rows that matter (and full dumps on a watched db get noticed).', explain: 'targeted queries are faster and quieter. defenders log and alert on bulk reads.' };
    }
  }
  return { text: `nothing in your question matches a value in ${name}, so here's all of it. careful, full dumps get noticed.`, run: [`sql "SELECT * FROM ${name}"`], why: 'no filter to use, so read the whole table.' };
}

/** "read the profiles", "open the log", "show me the backup": find the file, then read it the right way. */
function readIntent(t: string, c: CopilotCtx): CopilotReply | null {
  if (!/\b(read|open|show|cat|print|view|dump|see|look at|check|contents?|pull up|what'?s in|whats in)\b/.test(t)) return null;
  const ranked = rankFiles(t, c).filter((x) => x.score >= 1);
  if (!ranked.length) return null;
  const [a, b] = ranked;
  if (b && b.score === a.score) {
    const tied = ranked.filter((x) => x.score === a.score).slice(0, 5).map((x) => x.path.split('/').pop());
    return { text: `a few files fit that: ${tied.join(', ')}. which one?`, run: [], why: '' };
  }
  const file = rel(a.path, c.cwd);
  const node = c.fs[a.path];
  const name = a.path.split('/').pop()!;
  if (node.kind === 'binary') return { text: `${name} is binary. pulled the readable strings out.`, run: [`strings ${q(file)}`], why: 'cat on a binary prints garbage. strings keeps only the readable runs.' };
  const n = node.content.split('\n').length;
  if (n > 40) return { text: `${name} is ${n} lines. here's the top. ask me to find the weird rows if you want triage.`, run: [`wc -l ${q(file)}`, `head -n 25 ${q(file)}`], why: 'big file: check the size and skim the top before dumping it.' };
  return { text: `here's ${name}.`, run: [`cat ${q(file)}`], why: `"${t.slice(0, 40)}" matched ${name}.` };
}

interface Shape { delim: string | null; header: string[] | null; cols: string[][]; rows: string[] }
function shape(content: string): Shape {
  const lines = content.replace(/\n$/, '').split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  const delim = lines.every((l) => l.includes(',')) ? ',' : null;
  const split = (l: string) => (delim ? l.split(delim) : l.trim().split(/\s+/));
  let rows = lines;
  let header: string[] | null = null;
  const first = split(lines[0] ?? '');
  if (first.length > 1 && first.every((x) => /^[a-z_ ]+$/i.test(x)) && lines.length > 1 && split(lines[1]).some((x) => /\d/.test(x))) {
    header = first;
    rows = lines.slice(1);
  }
  const width = Math.min(...rows.map((r) => split(r).length));
  const cols: string[][] = [];
  for (let i = 0; i < width; i++) cols.push(rows.map((r) => split(r)[i]));
  return { delim, header, cols, rows };
}
const isNum = (v: string) => /^-?\d+(\.\d+)?$/.test(v);

function fileTriage(file: string, c: CopilotCtx): CopilotReply {
  const r = c.exec(`cat ${q(file)}`);
  if (!r.ok) return { text: r.out, run: [], why: '' };
  const sh = shape(r.out);
  const name = file.split('/').pop()!;
  if (!sh.cols.length || sh.rows.length < 3) return { text: `${name} is tiny, just read it.`, run: [`cat ${q(file)}`], why: 'small file: reading beats analyzing.' };
  const n = sh.rows.length;
  // categorical column: who/what shows up (player, user, ip...)
  const prefer = /initials|player|user|name|src|ip|account|handle/i;
  const cand = sh.cols.map((col, i) => ({ i, distinct: new Set(col).size, numeric: col.every(isNum), pref: !!sh.header?.[i] && prefer.test(sh.header[i]) }))
    .filter((x) => !x.numeric && x.distinct > 1 && x.distinct < n);
  cand.sort((a, b) => Number(b.pref) - Number(a.pref) || a.distinct - b.distinct);
  const cat = cand[0];
  // numeric column with the biggest spread: scores, bytes, amounts
  const nums = sh.cols.map((col, i) => ({ i, col })).filter((x) => x.col.every(isNum)).map((x) => {
    const v = x.col.map(Number).sort((a, b) => a - b);
    return { i: x.i, spread: v[v.length - 1] / Math.max(1, v[Math.floor(v.length / 2)]) };
  }).sort((a, b) => b.spread - a.spread);
  const num = nums[0];
  const field = (i: number) => (sh.delim ? `cut -d, -f${i + 1} ${q(file)}` : `awk '{print $${i + 1}}' ${q(file)}`);
  const hdrSkip = sh.header ? ' | grep -v ' + q(sh.header[cat?.i ?? 0]) : '';
  const run = [`wc -l ${q(file)}`, `head -n 3 ${q(file)}`];
  const fix: string[] = [...run];
  const lines: string[] = [`${name}: ${n} rows.`];
  let fixLines: string[] = [`ok, redid it with sort before uniq. ${name}: ${n} rows.`];
  let slipped = false;
  if (cat) {
    const good = `${field(cat.i)}${hdrSkip} | sort | uniq -c | sort -nr | head -n 5`;
    const bad = `${field(cat.i)}${hdrSkip} | uniq -c | sort -nr | head -n 5`; // the classic: uniq without sort only merges neighbors
    const useBad = c.sloppy;
    const line = useBad ? bad : good;
    run.push(line);
    fix.push(good);
    const top = (c.exec(line).out.split('\n')[0] ?? '').trim().match(/^(\d+)\s+(.+)$/);
    const topGood = (c.exec(good).out.split('\n')[0] ?? '').trim().match(/^(\d+)\s+(.+)$/);
    const col = sh.header?.[cat.i] ?? `column ${cat.i + 1}`;
    if (top) lines.push(`most rows by ${col}: ${top[2]} (${top[1]}).`);
    if (topGood) fixLines.push(`most rows by ${col}: ${topGood[2]} (${topGood[1]}).${top && top[2] !== topGood[2] ? ` not ${top[2]}. my bad.` : top && top[1] !== topGood[1] ? ' same name, but my count was off.' : ''}`);
    slipped = useBad;
  }
  if (num) {
    const col = sh.header?.[num.i] ?? `column ${num.i + 1}`;
    const sortLine = sh.delim ? `sort -t, -k ${num.i + 1} -n -r ${q(file)} | head -n 3` : `sort -k ${num.i + 1} -n -r ${q(file)} | head -n 3`;
    run.push(sortLine);
    fix.push(sortLine);
    const top = c.exec(sortLine).out.split('\n')[0];
    if (num.spread > 5 && top) { lines.push(`biggest ${col} is way off the median: ${top}`); fixLines.push(`biggest ${col}: ${top}`); }
  }
  if (c.tables && Object.keys(c.tables).length) lines.push(`there's also a database here (${Object.keys(c.tables).join(', ')}). ask me to check the table.`);
  if (!slipped) fixLines = [];
  return {
    text: lines.join(' '),
    run,
    why: cat ? 'count rows per name to see who dominates, then sort the numbers to spot outliers.' : 'sort the numbers to spot outliers.',
    explain: 'this is SOC triage: shrink a big log to the few lines that matter. the AI does the typing, you still check the result.',
    slipped,
    fix: slipped ? fix : undefined,
    fixText: slipped ? fixLines.join(' ') : undefined,
  };
}

/** "does anyone share a hash / ip / wallet?": group by a column and look at the repeats. */
function dupeTriage(t: string, c: CopilotCtx): CopilotReply {
  const [name, rows] = Object.entries(c.tables!).find(([k]) => t.includes(k.replace(/s$/, ''))) ?? Object.entries(c.tables!)[0];
  const keys = Object.keys(rows[0] ?? {});
  const col = keys.find((k) => t.includes(k.replace(/_/g, ' ')) || t.includes(k)) ?? keys.find((k) => /hash/i.test(k) && /hash|password|pw/.test(t)) ?? keys.find((k) => /ip/i.test(k) && /\bip\b/.test(t)) ?? keys.find((k) => /hash/i.test(k)) ?? keys[1];
  const who = keys.find((k) => /handle|user|name|initials|player/i.test(k)) ?? keys[0];
  const group = `sql "SELECT ${col}, count(*) FROM ${name} GROUP BY ${col} ORDER BY count(*) DESC LIMIT 3"`;
  const top = c.exec(group).out.split('\n')[2]?.split('|').map((x) => x.trim());
  const run = [group];
  if (!top || Number(top[1]) < 2) return { text: `no repeats in ${name}.${col}. every value is unique.`, run, why: `group by ${col} and count: anything above 1 is shared.` };
  const detail = `sql "SELECT ${who}, ${col} FROM ${name} WHERE ${col} = '${top[0]}'"`;
  run.push(detail);
  const names = c.exec(detail).out.split('\n').slice(2, -1).map((l) => l.split('|')[0].trim());
  return { text: `${top[1]} rows share the same ${col}: ${names.join(', ')}.`, run, why: `group by ${col} and count, then pull the rows behind the repeat.`, explain: 'unsalted hashes leak password reuse: the same password always gives the same hash. salts make every hash unique.' };
}

function sqlTriage(t: string, c: CopilotCtx): CopilotReply {
  const [name, rows] = Object.entries(c.tables!).find(([k]) => t.includes(k.replace(/s$/, ''))) ?? Object.entries(c.tables!)[0];
  const keys = Object.keys(rows[0] ?? {});
  const numCols = keys.filter((k) => rows.every((r) => typeof r[k] === 'number') && !/^id$/i.test(k));
  const prefer = /player|user|name|account|handle|initials/i;
  const who = keys.find((k) => prefer.test(k)) ?? keys.find((k) => typeof rows[0][k] === 'string');
  const big = numCols.map((k) => {
    const v = rows.map((r) => Number(r[k])).sort((a, b) => a - b);
    return { k, spread: v[v.length - 1] / Math.max(1, v[Math.floor(v.length / 2)]) };
  }).sort((a, b) => b.spread - a.spread)[0];
  const run = [`sql "SELECT count(*) FROM ${name}"`];
  const fix = [...run];
  const lines = [`${name}: ${rows.length} rows.`];
  let fixText = '';
  let slipped = false;
  if (big) {
    const good = `sql "SELECT * FROM ${name} ORDER BY ${big.k} DESC LIMIT 5"`;
    const bad = `sql "SELECT * FROM ${name} ORDER BY ${big.k} LIMIT 5"`; // forgot DESC: shows the smallest
    const line = c.sloppy ? bad : good;
    slipped = c.sloppy;
    run.push(line);
    fix.push(good);
    const firstRow = c.exec(line).out.split('\n')[2];
    lines.push(`top of the list by ${big.k}: ${firstRow?.replace(/\s*\|\s*/g, ' | ')}. ${slipped ? 'nothing looks crazy to me.' : ''}`);
    fixText = `yeah, i forgot DESC, so i was looking at the lowest ${big.k}s. real top: ${c.exec(good).out.split('\n')[2]?.replace(/\s*\|\s*/g, ' | ')}.`;
  }
  if (who) {
    const line = `sql "SELECT ${who}, count(*) FROM ${name} GROUP BY ${who} ORDER BY count(*) DESC LIMIT 5"`;
    run.push(line);
    fix.push(line);
    const r = c.exec(line).out.split('\n')[2];
    if (r) lines.push(`most rows: ${r.replace(/\s*\|\s*/g, ' x')}.`);
  }
  return {
    text: lines.join(' '),
    run,
    why: big ? `sort by ${big.k} to surface outliers, then group by ${who ?? 'name'} to see who's behind them.` : 'count and group the rows.',
    explain: 'a database row has no memory of who typed it unless you log that. integrity checks and audit tables are what make "who changed this" answerable.',
    slipped,
    fix: slipped ? fix : undefined,
    fixText: slipped ? fixText : undefined,
  };
}
