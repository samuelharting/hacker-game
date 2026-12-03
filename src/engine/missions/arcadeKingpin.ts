// Mission 2: Arcade Kingpin. Someone keeps posting impossible high scores on
// Pixel Palace's Galaxy Muncher leaderboard as "KNG". Fictional arcade, fictional people.
// Lesson: audit logs + data integrity (trust the cabinet, not the API), base64 is not encryption.
import type { Investigation } from './types';
import type { Row, VFS } from '../shell';
import type { HttpReply, HttpReq } from '../net';
import type { Host } from '../world';
import { toB64 } from '../shell';

const ID = 'arcade-kingpin';
export const KEV_AUTH = toB64('kev:arcadeking!'); // 15 chars -> no padding, survives cut -d=
const CARLA_AUTH = toB64('carla:Muncher4Life');

const PLAYERS: [string, number][] = [['TIF', 1_204_000], ['BOB', 640_000], ['ZZZ', 310_000], ['ACE', 880_000], ['MOM', 150_000], ['DAD', 95_000], ['JNX', 720_000]];
const DAYS = ['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14'];
const KNG_NIGHTS: [string, string, number][] = [['2026-11-09', '03:12:44', 9_999_990], ['2026-11-10', '03:14:02', 9_999_995], ['2026-11-12', '03:11:37', 9_999_999], ['2026-11-13', '03:16:20', 9_999_999], ['2026-11-14', '03:13:05', 10_000_000]];

interface ScoreRow { day: string; time: string; cab: string; ini: string; score: number; coins: number; source: string }
function scoreRows(): ScoreRow[] {
  const rows: ScoreRow[] = [];
  let k = 7;
  const rnd = () => (k = (k * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const day of DAYS) {
    for (let i = 0; i < 6; i++) {
      const [ini, base] = PLAYERS[Math.floor(rnd() * PLAYERS.length)];
      const hour = 12 + Math.floor(rnd() * 11); // open noon to 11pm
      rows.push({ day, time: `${String(hour).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}`, cab: ['cab-03', 'cab-07', 'cab-11'][Math.floor(rnd() * 3)], ini, score: Math.round(base * (0.6 + rnd() * 0.5) / 10) * 10, coins: 1 + Math.floor(rnd() * 6), source: 'cabinet' });
    }
  }
  for (const [day, time, score] of KNG_NIGHTS) rows.push({ day, time, cab: 'cab-07', ini: 'KNG', score, coins: 0, source: 'admin-api' });
  return rows.sort((a, b) => `${a.day} ${a.time}`.localeCompare(`${b.day} ${b.time}`));
}

function caseFiles(): VFS {
  const rows = scoreRows();
  const base = `/home/n0body/cases/${ID}`;
  return {
    [`${base}/brief.txt`]: { content: [
      'from: coin_op_carla',
      're: KNG',
      '',
      'some clown named KNG is #1 on galaxy muncher every morning with 9,999,990 points.',
      'TIF (real legend, 9 years running) is crying in the parking lot. the regulars think the machine is haunted.',
      '',
      'attached: scores.log, exported from the cabinets last night.',
      'my office box is palace-office (10.0.42.10). login carla / Muncher4Life. please do not judge the password.',
      'my staff: kev (my nephew, closes on weekends), dmitri (repair tech), marco (day manager). i trust all of them. mostly.',
      '',
      'find out who it is. i will pay. i will also ban them for life.',
      'p.s. kev keeps a "server monitor" app on his phone. no idea what it does. he says it is for security.',
    ].join('\n') },
    [`${base}/scores.log`]: { content: ['date time cabinet initials score coins', ...rows.map((r) => `${r.day} ${r.time} ${r.cab} ${r.ini} ${r.score} coins=${r.coins}`)].join('\n') },
  };
}

function apiLog(): string {
  const lines: string[] = [];
  for (const day of ['2026-11-08', ...DAYS.slice(1)]) {
    lines.push(`${day} 09:01:10 10.0.42.10 GET /api/scores auth=${CARLA_AUTH} status=200`);
    lines.push(`${day} 12:00:02 10.0.42.37 POST /api/heartbeat auth=- status=204`);
    lines.push(`${day} 18:30:45 10.0.42.11 GET /api/scores?top=10 auth=- status=200`);
  }
  for (const [day, time, score] of KNG_NIGHTS) lines.push(`${day} ${time} 10.0.42.23 POST /api/scores auth=${KEV_AUTH} initials=KNG score=${score} status=201`);
  lines.push(`2026-11-11 03:02:19 10.0.42.23 GET /api/scores?top=1 auth=${KEV_AUTH} status=200`);
  return lines.sort().join('\n');
}

function officeTables(): Record<string, Row[]> {
  return { scores: scoreRows().map((r, i) => ({ id: i + 1, initials: r.ini, score: r.score, cabinet: r.cab, day: r.day, hour: parseInt(r.time, 10), coins: r.coins, source: r.source })) };
}

const used = (line: string) => /\b(grep|sort|uniq|awk|cut|sql|head|tail)\b/.test(line);

export const arcadeKingpin: Investigation = {
  id: ID,
  post: {
    handle: 'coin_op_carla',
    title: 'arcade kingpin // someone is faking high scores at pixel palace',
    body: [
      'i own pixel palace. 31 cabinets, 1 ghost.',
      'every morning the galaxy muncher leaderboard says KNG with ten million points. nobody has ever seen KNG play.',
      'my best regular has cried twice this week. i need a name.',
      'i will give you my office box and the logs. no breaking anything, these machines are older than you.',
      '0.6 XMR + free tokens for life.',
    ].join('\n'),
    payoutXmr: 0.6,
    difficulty: 2,
    minRep: 2, // one under the guaranteed rep so the gate never sits razor-thin
    after: ['neon-gym'], // story order: the gym job comes first
  },
  intro: [
    'carla dropped the case files on your relay: ~/cases/arcade-kingpin/  (brief.txt, scores.log)',
    'her office box is palace-office 10.0.42.10 (creds are in the brief). the leaderboard API on :8080 is the way in. trace = the culprit noticing you.',
    'chain: log analysis, web enum, SQLi, token decode, then root. tip: `cat` on big logs is loud. `grep` what you need.',
  ],
  ghostIntro: "arcade job. read the brief, then let me triage the score log: ask me to 'find the weird rows in the score log'.",
  subnet: '10.0.42.0/24',
  hosts: (): Host[] => {
    const accounts = [
      { user: 'carla', pass: 'Muncher4Life', groups: ['staff'], home: '/home/carla', sudo: 'all' as const },
    ];
    const apiAuth = (h: string) => h === CARLA_AUTH || h === KEV_AUTH;
    return [
    {
      ip: '10.0.42.10', id: 'office', name: 'palace-office', kind: 'server', access: 'login', user: 'carla', pass: 'Muncher4Life',
      accounts,
      ssh: { banner: 'PalaceOS 4.2 LTS palace-office (GNU/Linux 5.15.0-91-generic x86_64)' },
      kernel: '5.15.0-91-generic',
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 8.9p1 Ubuntu' }, { port: '3306/tcp', service: 'mysql', version: 'MariaDB 10.6 (leaderboard)' }, { port: '8080/tcp', service: 'http', version: 'Leaderboard admin-api 0.3 (HTTP Basic)' }],
      files: [
        { name: 'shifts.txt', body: ['week of nov 8', 'day manager: marco (mon-fri 10-6)', 'closer: kev (fri, sat, sun + "whenever")', 'repair: dmitri (ON VACATION nov 8-15, at the beach, again. laptop left in the back room)', '', 'reminder: last one out turns off the claw machine. it gets lonely.'].join('\n') },
        { name: 'todo.txt', body: ['- fix cab-11 joystick (dmitri, when back)', '- ask kev why the power bill went up at 3am', '- buy more tickets (the paper kind)'].join('\n') },
      ],
      flag: 'UNDERCITY{basic_auth_is_not_encryption}',
      suid: [{ path: '/usr/bin/find', note: 'GTFOBins: find . -exec /bin/sh -p \\; -quit' }],
      processes: ['root         1  0.0  0.2   9810  5011 ?        Ss   Nov14   0:01 /sbin/init', 'mysql      611  0.1  2.1 440112 88120 ?        Ssl  Nov14   3:22 /usr/sbin/mariadbd', 'root       802  0.0  0.2   7110  4300 ?        Ss   Nov14   0:00 nginx: master process'],
      http: {
        server: 'nginx/1.18.0 (Ubuntu)',
        port: 8080,
        words: ['/api', '/api/scores', '/debug', '/admin', '/api/scores/add'],
        routes: [
          { method: 'GET', path: '/', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<h1>Palace leaderboard API</h1><p>GET /api/scores?top=10</p>' }) },
          { method: 'GET', path: '/api/scores', handle: (r: HttpReq) => {
            const want = r.query.initials ?? '';
            const all = scoreRows();
            const rows = want ? all.filter((x) => x.ini.toLowerCase() === want.toLowerCase()) : all.slice(-10);
            const out = rows.map((x) => `${x.day} ${x.time} ${x.cab} ${x.ini} ${x.score} coins=${x.coins} source=${x.source}`);
            return { status: 200, headers: { 'Content-Type': 'text/plain' }, body: out.join('\n') || '(0 rows)' };
          }, injectable: { initials: 'scores' } },
          { method: 'POST', path: '/api/scores/add', handle: (r: HttpReq): HttpReply => {
            const auth = r.headers.Authorization ?? '';
            const tok = auth.replace(/^Basic\s+/i, '');
            if (!apiAuth(tok)) return { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="scores"' }, body: 'auth required' };
            return { status: 201, headers: { 'Content-Type': 'application/json' }, body: `{"ok":true,"initials":"${r.form.initials ?? '?'}","score":${r.form.score ?? 0}}` };
          }, hidden: true },
          { method: 'GET', path: '/debug', hidden: true, handle: () => ({ status: 200, headers: { 'Content-Type': 'text/plain' }, body: ['# debug: last deploy env', 'API_USER=carla', `API_TOKEN=${CARLA_AUTH}`, 'KIOSK_USER=kev', `KIOSK_TOKEN=${KEV_AUTH}`, 'VALIDATE_COINS=false'].join('\n') }) },
          { method: 'GET', path: '/admin', auth: 'basic', hidden: true, handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<h2>Palace admin</h2><p>POST /api/scores/add</p>' }) },
        ],
      },
      tables: officeTables(),
      fs: {
        '/var/log/leaderboard/admin-api.log': { content: apiLog(), owner: 'leaderboard' },
        '/var/lib/dhcp/leases.txt': { content: ['10.0.42.10  palace-office       (carla)', '10.0.42.11  lobby-tv-board      (kiosk)', '10.0.42.23  repair-laptop       (checked out: dmitri)', '10.0.42.37  cab-07              (galaxy muncher)', '10.0.42.41  marco-phone', '10.0.42.44  kev-phone'].join('\n') },
        '/etc/leaderboard/api.conf': { content: ['# leaderboard admin api', 'listen = 0.0.0.0:8080', 'auth = basic        # TODO real auth some day', 'validate_coins = false   # cabinets send coins, api does not care', 'users = carla, kev'].join('\n') },
      },
      banner: 'PalaceOS office box :: "if it says KNG, it is not me" -carla',
    },
    {
      ip: '10.0.42.23', id: 'laptop', name: 'repair-laptop', kind: 'device', access: 'login', user: 'kev', pass: 'arcadeking!',
      accounts: [{ user: 'kev', pass: 'arcadeking!', groups: ['staff'], home: '/home/kev' }],
      ssh: { banner: 'dmitri\'s repair laptop (do not install games) - stays on the bench' },
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 8.9p1 Ubuntu' }],
      files: [
        { name: 'bench.txt', body: ['DVD-RW: cab-11 (scratched, test)', 'spare PSU (the 400W)', 'monitor cable, HDMI', 'note: kev keeps remoting in from his phone. server monitor app. 10.0.42.44'].join('\n') },
        { name: 'monitor-install.txt', body: ['Server Monitor APK', 'installed 2026-11-08 by K.E.V.', 'account: kev@palace.invalid', 'watches: 10.0.42.10 (palace-office) via the API', 'push alerts on: logins, api calls, 3am anything'].join('\n') },
      ],
      banner: 'repair-laptop :: dmitri\'s bench machine, left logged in',
      hiddenUntil: 'scan',
    },
    {
      ip: '10.0.42.37', id: 'cab', name: 'cab-07', kind: 'device', access: 'open', hiddenUntil: 'scan', home: '/opt/muncher',
      ports: [{ port: '23/tcp', service: 'telnet', version: 'Galaxy Muncher service menu v1.9' }],
      files: [{ name: 'service_menu.txt', body: ['GALAXY MUNCHER SERVICE MENU', '1. coin test ......... OK', '2. joystick test ..... OK', '3. high score table .. LOCAL ONLY (cabinet does not accept remote scores)', '4. ghost mode ........ ENABLED (it is a pac-like game, the ghosts are normal)'].join('\n') }],
      banner: 'cab-07 :: GALAXY MUNCHER :: insert coin',
    },
  ];
  },
  caseFiles,
  objectives: [
    { id: 'impossible', text: 'spot the impossible scores in the cabinet log' },
    { id: 'api', text: 'find how KNG scores got into the database' },
    { id: 'who', text: 'decode who sent them' },
    { id: 'root', text: 'take root on the office box and grab the flag' },
  ],
  clues: [
    { id: 'impossible', note: 'KNG only scores around 3am (arcade closes at 11pm), with coins=0. a cabinet does not run without coins.', match: (e) => used(e.line) && /KNG/.test(e.out) && /coins=0/.test(e.out) },
    { id: 'api', note: "every KNG row in the database came from source 'admin-api', not a cabinet.", match: (e) => /^(sql|sqlmap)\b/.test(e.line) && /admin-api/.test(e.out) && /KNG/.test(e.out) },
    { id: 'ip', note: 'the KNG POSTs to /api/scores all come from 10.0.42.23.', match: (e) => /10\.0\.42\.23/.test(e.out) && /POST \/api\/scores/.test(e.out) && /KNG/.test(e.out) },
    { id: 'laptop', note: "10.0.42.23 is the repair laptop, checked out to dmitri. who is on vacation.", match: (e) => /10\.0\.42\.23\s+repair-laptop/.test(e.out) },
    { id: 'who', note: "the auth header decodes to kev:arcadeking! . that is kev's login.", match: (e) => /kev:arcadeking!/.test(e.out) },
    { id: 'shifts', note: 'kev is the closer. dmitri was at the beach all week.', match: (e) => /closer: kev/.test(e.out) && /VACATION/i.test(e.out) },
  ],
  required: ['impossible', 'api', 'who'],
  suspects: ['kev', 'dmitri', 'marco', 'tif'],
  culprit: 'kev',
  traceInside: 0.4, // balance: ~20 s per command inside ends near 80%, ~25 s near the edge
  noisy: (line, host) => (host === 'office' && /^cat\b.*admin-api\.log/.test(line) ? 4 : /^crack\b/.test(line) ? 3 : 0),
  payout: 0.6,
  rep: 3,
  hint(found) {
    if (!found.has('impossible')) return "start with ~/cases/arcade-kingpin/scores.log. sort it by score, or count rows per initials. what's weird about KNG's rows?";
    if (!found.has('api')) return "cabinets need coins. so how did KNG's rows get in? the box runs an API on 8080: gobuster it, or sqlmap the scores parameter: sqlmap -u \"http://10.0.42.10:8080/api/scores?initials=KNG\" --dump";
    if (!found.has('ip')) return 'the API keeps its own access log: /var/log/leaderboard/admin-api.log on the box. grep it for KNG.';
    if (!found.has('who')) return 'a debug endpoint on 8080 leaks the deploy env, tokens included. the auth token is base64: user:password. decode it.';
    return "you have enough. when you're sure: accuse <name>. and while you're on the box, carla is sudo-all: sudo -i, then cat /root/flag.txt.";
  },
  winText: [
    'carla: "KEVIN." (she typed it in caps. you could hear it.)',
    'carla: kev confessed in 4 seconds. he says he "just wanted to be good at something". he is now banned from galaxy muncher and has to clean the ball pit.',
    'carla: TIF is #1 again and bought everyone nachos. the api is getting real auth and a coin check. thank you, stranger.',
  ],
  wrongText: (name) => [
    `you sent carla the name ${name}. she called them in, furious.`,
    name === 'dmitri' ? 'dmitri: "i was at the BEACH. here is a photo of me and a crab." the crab looks smug.' : `${name} has an alibi and a very confused face.`,
    'meanwhile kev saw the commotion, wiped the api log and changed the password. the trail is cold.',
  ],
  burnText: [
    "!!! kev's server-monitor app pinged him: someone is reading the leaderboard box at 3am.",
    'he wiped admin-api.log, flushed the KNG rows and changed every password. case gone cold.',
  ],
  debrief({ found, win, accused, ghostSlips, caughtSlips }) {
    const items = [
      { topic: 'Log analysis', whatHappened: found.has('impossible') ? 'you sorted and counted the score log instead of reading it line by line, and KNG fell out at 3am with zero coins.' : 'you never pinned down what was wrong with the scores.', realWorld: 'defenders hunt anomalies the same way: sort, count, compare against what "normal" looks like (opening hours, coins in).', good: found.has('impossible') },
      { topic: 'Data integrity', whatHappened: "the admin API accepted any score with no coin check (validate_coins = false), so the database trusted whoever called it.", realWorld: 'validate data at the source and record where every row came from. a "source" column is what cracked this case.', good: found.has('api') },
      { topic: 'Audit logs', whatHappened: found.has('ip') ? 'the API kept an access log with time, IP and auth for every request. that log named the device.' : 'the access log had the answer. you never got to it.', realWorld: 'audit logs answer "who did what, when". ship them somewhere the culprit cannot edit (kev could have wiped them).', good: found.has('ip') },
      { topic: 'Basic auth is not encryption', whatHappened: found.has('who') ? 'the auth value was base64("kev:arcadeking!"). one decode and you had his password.' : 'you never decoded the auth value.', realWorld: 'HTTP Basic auth is just base64. never log it, always wrap it in TLS, prefer per-user tokens with expiry.', good: found.has('who') },
      { topic: 'Devices are not people', whatHappened: accused === 'dmitri' ? 'the IP pointed at dmitri\'s laptop, so you blamed dmitri. he was at the beach.' : found.has('laptop') ? 'the IP pointed at dmitri\'s laptop, but the login was kev\'s. you checked.' : 'you did not need the IP-to-device mapping this time.', realWorld: 'an IP or MAC identifies a machine. tie actions to accounts, and lock unattended devices.', good: accused !== 'dmitri' },
    ];
    if (ghostSlips) items.push({ topic: 'Check your AI', whatHappened: caughtSlips ? `ghost used a wrong flag ${ghostSlips}x and you made it re-check.` : `ghost used a wrong flag ${ghostSlips}x and you never asked it to re-check.`, realWorld: 'AI triage is fast, not right. re-run the query yourself before you act on it.', good: caughtSlips > 0 });
    if (!win && !accused) items.push({ topic: 'Stay quiet', whatHappened: 'kev noticed you before you finished.', realWorld: 'insider threats watch the same systems you do. collect evidence quietly, and copy logs off the box first.', good: false });
    return items;
  },
};
