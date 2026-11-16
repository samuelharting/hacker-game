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

  const hashInMsg = raw.match(/\b([a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64}|\$2[aby]\$\S+)\b/i)?.[1];
  if (hashInMsg && has(t, 'crack', 'reverse', 'password')) {
    const wl = Object.keys(c.fs).find((k) => /wordlist|rockyou|\.lst$/.test(k));
    if (!wl) return { text: 'no wordlist on this box. go back to your relay, the wordlists live there.', run: [], why: '' };
    const r = c.exec(`crack ${hashInMsg} ${wl}`);
    return { text: r.ok && r.out.startsWith('[+]') ? `cracked it: ${r.out.split(' : ')[1]?.split(' ')[0]}.` : `no luck: ${r.out}`, run: [`hashid ${hashInMsg}`, `crack ${hashInMsg} ${wl}`], why: 'identify the hash type first, then try every word in the list against it.', explain: 'fast unsalted hashes like MD5 fall to wordlists in seconds. real systems use slow salted hashes (bcrypt, argon2).' };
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
    if (!file) return { text: 'decode what? name the file, or paste the string.', run: [], why: '' };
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
    const cap = Object.keys(c.fs).find((k) => c.fs[k].kind === 'pcap' && (!file || k === file)) ?? Object.keys(c.fs).find((k) => c.fs[k].kind === 'pcap');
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
  if (!triage) return null;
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

/** Match words in the request to a file on this box ("score log" -> scores.log). */
function pickFile(t: string, c: CopilotCtx): string | null {
  const words = t.split(/[^a-z0-9_.-]+/).filter((w) => w.length > 2 && !['the', 'and', 'for', 'find', 'file', 'rows', 'weird', 'this', 'that', 'what', 'with', 'from', 'look'].includes(w));
  let best: string | null = null;
  let score = 0;
  for (const path of Object.keys(c.fs)) {
    if (c.fs[path].kind === 'pcap') continue;
    const name = path.split('/').pop()!.toLowerCase();
    let sc = 0;
    if (t.includes(name)) sc += 10;
    for (const w of words) {
      const stem = w.replace(/s$/, '');
      if (name.includes(stem)) sc += stem === 'log' ? 1 : 3;
    }
    if (path.startsWith(c.cwd)) sc += 0.5;
    if (sc > score) { score = sc; best = path; }
  }
  if (!best || score < 1) return null;
  return best.startsWith(`${c.cwd}/`) ? best.slice(c.cwd.length + 1) : best;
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
