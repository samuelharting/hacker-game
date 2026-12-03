// Mission 7 (finale): Who Set You Up. A friendly insider leaks you the task
// force's file on you: someone took over the city's bus-stop ad screens with
// "PAY YOUR GYM DUES" and every piece of evidence points at your relay.
// Investigate your own case with the same toolkit, find the client who framed
// you, then choose an ending. Fictional people, fictional city, prank stakes.
// Lesson: incident response (timeline, evidence integrity, attribution).
import type { Investigation } from './types';
import type { Packet, Row, VFS } from '../shell';
import type { Host } from '../world';
import { md5 } from '../shell';
import { finish, pcapNode, tcpSession, udp } from '../captures';

export const FINALE_ID = 'who-set-you-up';
export const FRAME_PW = 'legday4life';
export const FRAME_HASH = md5(FRAME_PW);
const RELAY = '10.66.0.2';
const SCREENS = '172.20.4.10';

export function busStopCapture(): Packet[] {
  return finish([
    udp(0, RELAY, '10.66.0.1', 53100, 53, 'DNS', 'Standard query 0x1a2b A screens.metro-transit.example'),
    tcpSession(1, RELAY, SCREENS, 50211, 80, 'HTTP', [
      ['c', 'POST /api/login HTTP/1.1  (busadmin)', 'POST /api/login HTTP/1.1\nHost: screens.metro-transit.example\nUser-Agent: LegDayUploader/0.3 (+gains)\nContent-Type: application/json\n\n{"user":"busadmin","pass":"(redacted by task force)"}'],
      ['s', 'HTTP/1.1 200 OK  (session)', 'HTTP/1.1 200 OK\nSet-Cookie: sess=7f3e19c0'],
      ['c', 'POST /api/playlist HTTP/1.1  (all_stops)', 'POST /api/playlist HTTP/1.1\nHost: screens.metro-transit.example\nUser-Agent: LegDayUploader/0.3 (+gains)\nCookie: sess=7f3e19c0\n\n{"target":"all_stops","slide":"PAY YOUR GYM DUES. -n0body"}'],
      ['s', 'HTTP/1.1 200 OK  (214 screens updated)', 'HTTP/1.1 200 OK\n{"updated":214}'],
    ]),
    udp(2, RELAY, '10.66.0.1', 53101, 53, 'DNS', 'Standard query 0x1a2c A stream.kzap.example'),
    tcpSession(3, '172.20.9.4', SCREENS, 41022, 80, 'HTTP', [['c', 'GET /api/health HTTP/1.1  (monitor)', 'GET /api/health HTTP/1.1\nUser-Agent: transit-monitor/1.0'], ['s', 'HTTP/1.1 200 OK', 'HTTP/1.1 200 OK\n{"ok":true}']]),
  ], [0, 0.3, 1.2, 4.0]);
}

function boardTables(): Record<string, Row[]> {
  return {
    users: [
      { handle: 'n0body', joined: '2026-11-01', billing_name: '(none)', wallet: '84nB0dY...q1' },
      { handle: 'leglday_larry', joined: '2026-10-28', billing_name: 'R. Lawrence', wallet: '84LgDy...x7' },
      { handle: 'coin_op_carla', joined: '2025-06-02', billing_name: 'C. Okafor', wallet: '84CoPc...a2' },
      { handle: 'the_undercity_mods', joined: '1999-01-01', billing_name: 'board staff', wallet: '84MoDs...00' },
      { handle: 'dj_static', joined: '2024-02-14', billing_name: 'S. Tran', wallet: '84DjSt...k9' },
      { handle: 'late_night_lena', joined: '2025-11-30', billing_name: 'L. Moreau', wallet: '84LnHm...m3' },
    ],
    payments: [
      { id: 4402, ts: '2026-11-02 18:10', from_handle: 'leglday_larry', to_handle: 'n0body', amount: 0.35, memo: 'neon gym tvs. nice work kid' },
      { id: 4419, ts: '2026-11-05 22:40', from_handle: 'coin_op_carla', to_handle: 'n0body', amount: 0.6, memo: 'arcade case closed' },
      { id: 4433, ts: '2026-11-08 20:02', from_handle: 'the_undercity_mods', to_handle: 'n0body', amount: 0.9, memo: 'moondaddy case' },
      { id: 4447, ts: '2026-11-11 01:15', from_handle: 'dj_static', to_handle: 'n0body', amount: 1.2, memo: 'dead air. polka is over' },
      { id: 4458, ts: '2026-11-13 02:30', from_handle: 'late_night_lena', to_handle: 'n0body', amount: 0.9, memo: 'garage test' },
      { id: 4460, ts: '2026-11-13 09:00', from_handle: 'the_undercity_mods', to_handle: 'leglday_larry', amount: 0.02, memo: 'refund: relay patch-through fee' },
      { id: 4466, ts: '2026-11-13 23:50', from_handle: 'late_night_lena', to_handle: 'locksmith_lou', amount: 0.1, memo: 'new cage keypad' },
      { id: 4471, ts: '2026-11-14 03:02', from_handle: 'leglday_larry', to_handle: 'task_force_tipline', amount: 0.05, memo: 'anonymous tip: n0body did the bus stops. relay 10.66.0.2' },
      { id: 4472, ts: '2026-11-14 09:30', from_handle: 'dj_static', to_handle: 'kzap_polka_fund', amount: 0.01, memo: 'ok fine, sunday polka hour' },
    ],
  };
}

function caseFiles(): VFS {
  const base = `/home/n0body/cases/${FINALE_ID}`;
  return {
    [`${base}/dossier.txt`]: { content: [
      'from: a friend on the board (mod, read-only, do not ask)',
      '',
      'the metro task force has a file on you. nov 14, 02:14: all 214 bus-stop screens in the city said',
      '"PAY YOUR GYM DUES. -n0body". harmless. embarrassing for them. so now they want a name, and they have yours.',
      '',
      'their evidence, all of it real:',
      '  1. the upload came from YOUR relay (10.66.0.2). copy of your relay auth log attached.',
      '  2. a capture of the upload (busstop.pcap).',
      `  3. the "busadmin" account was created that night. its password hash: ${FRAME_HASH}`,
      '     they tried rockyou on it. no hit. they think that proves a "pro".',
      '  4. an anonymous tip came in at 03:02 with your handle and your relay ip. paid through the board.',
      '',
      'real evidence, wrong conclusion. somebody else made it. read-only creds for the board db:',
      '  board-db 10.66.1.5   user mod_ro   pass readonly42   (tables: users, payments)',
      'go quiet. if whoever did this watches the db, they will see you looking.',
    ].join('\n') },
    [`${base}/relay-auth.log`]: { content: [
      '2026-11-13 21:02:11 Accepted password for n0body from 10.66.9.30 (home)',
      '2026-11-13 23:40:55 session closed for n0body',
      '2026-11-14 01:58:02 Failed publickey for mods-backup@undercity from 10.66.1.5',
      '2026-11-14 02:11:40 Accepted publickey for n0body from 10.0.7.88 key=lawrence@legday-laptop',
      '2026-11-14 02:14:09 n0body: run LegDayUploader --all-stops',
      '2026-11-14 02:20:31 session closed for n0body (10.0.7.88)',
      '2026-11-14 08:15:00 Accepted password for n0body from 10.66.9.30 (home)',
    ].join('\n') },
    [`${base}/busstop.pcap`]: pcapNode(busStopCapture()),
    [`${base}/payload.bin`]: { kind: 'binary', content: `\u0000\u0001SLD\u0002\u0000PAY YOUR GYM DUES. -n0body\u0000\u0007\u0013\u0000font=Impact\u0000\u0004\u0011built with LegDayUploader 0.3\u0000\u0002\u0000\u0005(c) R.L.\u0000` },
    '/home/n0body/.ssh/authorized_keys': { content: [
      'ssh-ed25519 AAAAC3Nz...n0b n0body@home',
      'ssh-ed25519 AAAAC3Nz...Lg7 lawrence@legday-laptop   # added during the neon gym job ("relay\'s patched you through")',
    ].join('\n'), perms: '-rw-------', owner: 'n0body' },
    '/home/n0body/wordlists/board-handles.txt': { content: [
      '# ghost: every handle on the board + the usual suffixes. people reuse their handles in passwords.',
      'n0body123', 'nobody4life', 'kingofcoins', 'carla2025', 'muncher4life', 'moondaddy1', 'gainz4life', 'polka4ever', 'staticnight',
      'legday123', 'legdaylarry', FRAME_PW, 'lenanight', 'halfmoon1', 'undercity99',
    ].join('\n') },
  };
}

export const whoSetYouUp: Investigation = {
  id: FINALE_ID,
  endings: true,
  post: {
    handle: 'unknown_sender',
    title: 'who set you up // the task force has a file on you',
    body: [
      'not a contract. a warning.',
      'the bus-stop screens on nov 14 had your handle on them. the task force has your relay ip, a capture, a hash and a tip.',
      'you did not do it. so somebody you worked for did.',
      'i left the file on your relay. dig fast and quiet. -a friend',
    ].join('\n'),
    payoutXmr: 0,
    difficulty: 5,
    minRep: 14, // one under the guaranteed rep so the gate never sits razor-thin
    after: ['neon-gym', 'arcade-kingpin', 'moondaddy', 'dead-air', 'parking-garage'],
  },
  intro: [
    'a friend dropped the task force file on your relay: ~/cases/who-set-you-up/  (dossier.txt, relay-auth.log, busstop.pcap, payload.bin)',
    'board-db 10.66.1.5 (mod_ro / readonly42) has every payment on the board. trace = the framer noticing you dig.',
    'tip: this is your own relay. look at who else had a key to it.',
  ],
  ghostIntro: "this one's personal. same tools, our own box. start with the relay log, then the capture. i made a wordlist of board handles too, it's in ~/wordlists/.",
  subnet: '10.66.1.0/24',
  hosts: (): Host[] => [
    {
      ip: '10.66.1.5', id: 'bdb', name: 'board-db', kind: 'server', access: 'login', user: 'mod_ro', pass: 'readonly42',
      accounts: [{ user: 'mod_ro', pass: 'readonly42', groups: ['mods'], home: '/home/mod_ro', sudo: 'all' }],
      ssh: { banner: 'undercity board :: read replica :: queries are logged' },
      kernel: '6.1.0-18-amd64',
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 9.0' }, { port: '5432/tcp', service: 'postgresql', version: 'BoardDB 3 (read replica)' }],
      files: [{ name: 'README', body: 'read replica of the undercity board. queries are logged. -mods' }],
      tables: boardTables(),
      flag: 'UNDERCITY{the_ip_is_not_the_person}',
      suid: [{ path: '/usr/bin/pkexec', note: 'polkit 0.105-ish' }],
      exploits: [{ id: 'CVE-2021-4034', title: 'polkit pkexec 0.105 - Local Privilege Escalation (PwnKit)', root: true }],
      version: 'linux kernel 6.1',
      fs: { '/var/log/boarddb/query.log': { content: ['2026-11-14 02:58 leglday_larry: SELECT wallet FROM users WHERE handle = \'n0body\'', '2026-11-14 03:01 leglday_larry: (payment 4471 created)', '2026-11-15 22:00 mod_ro: (you, probably)'].join('\n') } },
      banner: 'undercity board :: read replica :: queries are logged',
    },
    {
      ip: '172.20.4.10', id: 'screens', name: 'bus-screens', kind: 'server', access: 'login', user: 'busadmin', pass: FRAME_PW,
      accounts: [{ user: 'busadmin', pass: FRAME_PW, groups: ['transit'], home: '/home/busadmin' }],
      ssh: { banner: 'MetroTransit screen controller :: 214 stops online' },
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 8.9p1' }, { port: '80/tcp', service: 'http', version: 'TransitScreens 4.2 (HTTP Basic)' }],
      files: [{ name: 'README', body: 'controller for the city bus-stop screens. login is shared with the transit office.' }],
      http: {
        server: 'TransitScreens/4.2',
        port: 80,
        words: ['/api', '/api/playlist', '/api/health'],
        routes: [
          { method: 'GET', path: '/', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<h1>MetroTransit screens</h1><p>214 stops</p>' }) },
          { method: 'GET', path: '/api/health', handle: () => ({ status: 200, headers: { 'Content-Type': 'application/json' }, body: '{"ok":true,"stops":214}' }) },
          { method: 'POST', path: '/api/playlist', auth: 'basic', hidden: true, handle: (r) => ({ status: 200, headers: { 'Content-Type': 'application/json' }, body: `{"updated":214,"slide":"${r.form.slide ?? ''}"}` }) },
        ],
      },
      banner: 'bus-screens :: 214 stops online :: who is n0body',
    },
  ],
  caseFiles,
  objectives: [
    { id: 'relay', text: 'find who else could log into your relay' },
    { id: 'capture', text: 'look at the upload itself in the capture' },
    { id: 'hash', text: 'crack the busadmin password hash' },
    { id: 'tip', text: 'find who paid for the anonymous tip' },
    { id: 'root', text: 'escalate on the board replica and grab the flag' },
  ],
  clues: [
    { id: 'relay', note: 'the 02:11 login to your relay used a key labeled lawrence@legday-laptop, from 10.0.7.88: the neon gym guest wifi. not your key.', match: (e) => /lawrence@legday-laptop/.test(e.out) && /10\.0\.7\.88|authorized|patched/.test(e.out) },
    { id: 'capture', note: 'the upload in the capture was sent by "LegDayUploader/0.3 (+gains)". not a tool you own.', match: (e) => /User-Agent: LegDayUploader/.test(e.out) && /playlist|login/.test(e.out) },
    { id: 'payload', note: 'strings in the payload: "built with LegDayUploader 0.3" and "(c) R.L.".', match: (e) => /built with LegDayUploader/.test(e.out) && /R\.L\./.test(e.out) },
    { id: 'hash', note: `the busadmin hash is unsalted MD5 and cracks to "${FRAME_PW}". whoever made it reuses their handle.`, match: (e) => e.out.includes(`: ${FRAME_PW}`) },
    { id: 'tip', note: 'payment 4471: leglday_larry paid the task force tipline to name you, 48 minutes after the upload.', match: (e) => /4471/.test(e.out) && /leglday_larry/.test(e.out) && /anonymous tip/.test(e.out) },
    { id: 'name', note: 'leglday_larry\'s billing name is R. Lawrence. "-r" from the texts after the gym job. it was him the whole time.', match: (e) => /R\. Lawrence/.test(e.out) },
  ],
  required: ['relay', 'capture', 'hash', 'tip'],
  suspects: ['leglday_larry', 'coin_op_carla', 'the_undercity_mods', 'dj_static', 'late_night_lena'],
  culprit: 'leglday_larry',
  traceInside: 1.15, // balance: ~78% at 20 s per command without the relay; short stay on board-db
  noisy: (line, host) => (host === 'bdb' && /select\s+\*\s+from\s+payments\s*"?\s*$/i.test(line.replace(/^sql\s+/, '')) ? 4 : 0),
  payout: 0,
  rep: 4,
  hint(found) {
    if (!found.has('relay')) return 'start at home. the relay log in the case files shows every login. one of them is not your key. check ~/.ssh/authorized_keys too.';
    if (!found.has('capture')) return 'open the capture (pcap read cases/who-set-you-up/busstop.pcap) and follow the upload. look at the User-Agent.';
    if (!found.has('hash')) return 'hashid the busadmin hash from the dossier, then crack it against wordlists/board-handles.txt. rockyou already failed.';
    if (!found.has('tip')) return 'log into board-db and ask the payments table who paid the tipline. filter with WHERE, a full dump gets noticed.';
    return 'that is the whole frame. if you want the proof yourself: ssh busadmin@172.20.4.10 with the cracked password and POST a slide. the replica is sudo-all for the flag. accuse <name>, then decide.';
  },
  winText: [
    'it was leglday_larry. R. Lawrence. your very first client.',
    'he "patched you through" the relay on the gym job and kept the key. two weeks later he used your relay, his own uploader, and a tip with your name on it.',
    'unknown_sender: you have the whole chain. now choose. type one of:',
    '  expose    publish the evidence. your name gets cleared, his does not.',
    '  go dark   wipe everything and disappear. no name to clear if there is no you.',
    '  flip      take the task force\'s offer: work defense, help them nail him the legal way.',
  ],
  wrongText: (name) => [
    `you posted that ${name} framed you.`,
    name === 'the_undercity_mods' ? 'the mods: "our backup key FAILED to log in. it is right there in your own log." they ban you for a week.' : name === 'late_night_lena' ? 'lena: "i paid a locksmith for a new keypad. because of YOU. i was at the garage all night." she was. there is camera footage.' : `${name} has an alibi, receipts, and a lot of angry replies for you.`,
    'meanwhile the real framer reads the thread and cleans up.',
  ],
  burnText: [
    '!!! the framer saw mod_ro poking the payments table.',
    'payment 4471 got "refunded" and deleted from the replica. the tip stands, the receipt is gone.',
  ],
  debrief({ found, win, accused }) {
    const items = [
      { topic: 'Timeline', whatHappened: found.has('relay') && found.has('tip') ? 'login 02:11, upload 02:14, tip 03:02. lined up, the times told the story.' : 'you never lined up the login, the upload and the tip in time order.', realWorld: 'incident response starts with a timeline across every log source. clocks must be synced (NTP) so times line up.', good: found.has('relay') && found.has('tip') },
      { topic: 'Access you forgot about', whatHappened: found.has('relay') ? 'a client\'s SSH key sat in your authorized_keys since the first job.' : 'someone else\'s key was on your relay the whole game.', realWorld: 'review authorized keys and accounts regularly. remove temporary access the day the job ends.', good: found.has('relay') },
      { topic: 'Evidence integrity', whatHappened: found.has('hash') ? `the "pro" password was ${FRAME_PW}, unsalted MD5, cracked with a list of handles.` : 'the hash stayed uncracked, so the "pro hacker" story stood.', realWorld: 'hash evidence files (chain of custody) and never assume a hash proves skill. unsalted MD5 for passwords is a finding in itself.', good: found.has('hash') },
      { topic: 'Attribution', whatHappened: accused === 'leglday_larry' ? 'the ip pointed at you, the key, the tool and the payment pointed at him.' : 'you named the wrong person from partial evidence.', realWorld: 'an IP address is where traffic came from, not who sent it. attribution needs several independent pieces that agree.', good: accused === 'leglday_larry' },
    ];
    if (!win && !accused) items.push({ topic: 'Stay quiet', whatHappened: 'the framer watched the db and cleaned up.', realWorld: 'preserve evidence before you go looking (snapshots, exports), so the subject cannot delete it.', good: false });
    return items;
  },
};

export type Ending = 'expose' | 'dark' | 'flip';
export const ENDINGS: Record<Ending, { title: string; lines: string[]; payout: number; lesson: { topic: string; whatHappened: string; realWorld: string } }> = {
  expose: {
    title: 'EXPOSED',
    lines: [
      'you post the bundle: relay log, key, capture, cracked hash, payment 4471. timestamps, hashes, all of it.',
      'by morning the task force has it too. the board pins your thread. leglday_larry\'s account goes grey.',
      'the board passes the hat. people you never met call you a legend.',
    ],
    payout: 2.0,
    lesson: { topic: 'Ending: Expose', whatHappened: 'you went public with an evidence package anyone could check.', realWorld: 'good reports show their work: sources, times, hashes. disclose to the people who can act on it.' },
  },
  dark: {
    title: 'GONE DARK',
    lines: [
      'you wipe the relay. you pull the drives and drop them in the river. you sell the rig for cash.',
      'n0body stops posting. the task force file goes cold. so does everything else.',
      'the room is empty now. the rain is still nice.',
    ],
    payout: 0,
    lesson: { topic: 'Ending: Go dark', whatHappened: 'you destroyed your own evidence along with the framer\'s trail.', realWorld: 'wiping systems during an incident destroys the proof you need. preserve first, then clean up.' },
  },
  flip: {
    title: 'FLIPPED',
    lines: [
      'you meet the task force in a diner. you slide them the bundle. they slide you a badge on a lanyard.',
      'they nail larry the boring legal way. you start monday, blue team.',
      'first ticket on your desk: "neon gym, guest wifi. some new kid in the parking lot." it begins again. from the other side.',
    ],
    payout: 1.0,
    lesson: { topic: 'Ending: Flip', whatHappened: 'you handed the evidence to the people who could act on it and switched sides.', realWorld: 'defenders and responders use the same skills. the difference is authorization.' },
  },
};

export function parseEnding(cmd: string, arg: string): Ending | null {
  const c = `${cmd} ${arg}`.trim().toLowerCase();
  if (c === 'expose') return 'expose';
  if (c === 'flip') return 'flip';
  if (c === 'go dark' || c === 'godark' || c === 'dark') return 'dark';
  return null;
}
