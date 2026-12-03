// Mission 4: Dead Air. Every night at midnight someone hijacks KZAP 99.1's
// stream and plays polka. Fictional radio station, fictional people.
// Lesson: secrets in configs/backups, rotate keys, offboard accounts, change control.
import type { Investigation } from './types';
import type { Packet, VFS } from '../shell';
import type { Host } from '../world';
import { toB64 } from '../shell';
import { finish, pcapNode, tcpSession, udp } from '../captures';

const ID = 'dead-air';
export const SOURCE_PW = 'Kz4p-Midnite!'; // never rotated
export const SOURCE_AUTH = toB64(`source:${SOURCE_PW}`);
export const SOURCE_HEX = [...SOURCE_PW].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

const ENC = '10.99.1.10';
const STUDIO_A = '10.99.1.30';
const ROGUE = '10.99.1.77';

export function midnightCapture(): Packet[] {
  return finish([
    tcpSession(0, STUDIO_A, ENC, 49200, 8000, 'HTTP', [
      ['c', 'SOURCE /live HTTP/1.0  (static_after_dark)', `SOURCE /live HTTP/1.0\nAuthorization: Basic ${SOURCE_AUTH}\nice-name: Static After Dark\nUser-Agent: StudioA-Encoder/2.2`],
      ['s', 'HTTP/1.0 200 OK', 'HTTP/1.0 200 OK'],
      ['c', '[audio] mpeg frames (static_after_dark)', '[mp3 frames: dj_static says "that was the last one, see you tomorrow, night owls"]'],
    ]),
    udp(1, '10.99.1.20', '10.99.1.1', 123, 123, 'NTP', 'NTP Version 4, client'),
    tcpSession(2, '10.99.2.15', ENC, 51000, 8000, 'HTTP', [['c', 'GET /live HTTP/1.1  (listener)', 'GET /live HTTP/1.1\nHost: stream.kzap.example\nUser-Agent: CarRadio/1.0'], ['s', 'HTTP/1.1 200 OK  (audio/mpeg)', 'HTTP/1.1 200 OK\nContent-Type: audio/mpeg\nicy-name: KZAP 99.1']]),
    tcpSession(3, ROGUE, ENC, 50077, 8000, 'HTTP', [
      ['c', 'SOURCE /live HTTP/1.0  (Polka Uprising)', `SOURCE /live HTTP/1.0\nAuthorization: Basic ${SOURCE_AUTH}\nice-name: Polka Uprising\nice-description: midnight belongs to the accordion now\nUser-Agent: butt 0.1.37 (studio-b-pc)`],
      ['s', 'HTTP/1.0 200 OK', 'HTTP/1.0 200 OK'],
      ['c', '[audio] mpeg frames (Polka Uprising)', '[mp3 frames: an accordion. so much accordion.]'],
    ], { close: false }),
    udp(4, '10.99.2.40', '10.99.1.1', 53311, 53, 'DNS', 'Standard query 0x7f00 A stream.kzap.example'),
    tcpSession(5, '10.99.2.40', ENC, 51022, 8000, 'HTTP', [['c', 'GET /live HTTP/1.1  (listener)', 'GET /live HTTP/1.1\nHost: stream.kzap.example\nUser-Agent: SmartSpeaker/3'], ['s', 'HTTP/1.1 200 OK  (audio/mpeg)', 'HTTP/1.1 200 OK\nicy-name: KZAP 99.1 (now: Polka Uprising)']]),
  ], [0, 0.5, 0.4, 1.9, 0.3, 0.2]);
}

function caseFiles(): VFS {
  const base = `/home/n0body/cases/${ID}`;
  return {
    [`${base}/brief.txt`]: { content: [
      'from: dj_static',
      're: dead air (well, polka air)',
      '',
      'i host "static after dark", 11pm to midnight on KZAP 99.1.',
      'every night this week, the second my show ends, our stream gets hijacked by "Polka Uprising".',
      'the owner thinks i am doing it as a bit. i am not. i hate polka. i have a polka-related childhood trauma.',
      '',
      'attached: midnight.pcap, captured on the studio network last night at 23:59.',
      'encoder box: kzap-encoder 10.99.1.10 (login static / NightOwl99). playout box: kzap-automation 10.99.1.20 (same login).',
      'suspects in my head: rex_rumble (morning show, hates me), chuck (our engineer, "set it up once, never touched it again"),',
      'ivy (our intern until oct 31, got fired for playing polka during a funeral ad).',
    ].join('\n') },
    [`${base}/midnight.pcap`]: pcapNode(midnightCapture()),
  };
}

export const deadAir: Investigation = {
  id: ID,
  post: {
    handle: 'dj_static',
    title: 'dead air // someone hijacks KZAP 99.1 at midnight with polka',
    body: [
      'local radio, midnight slot. every night someone takes over our stream and plays polka for an hour.',
      'listeners are confused. one guy says it "changed his life". that is not the point.',
      'i have a packet capture and access to our boxes. find out who it is and how they get in.',
      '1.2 XMR and a shout-out on air (anonymous, obviously, you weirdo).',
    ].join('\n'),
    payoutXmr: 1.2,
    difficulty: 3,
    minRep: 8, // one under the guaranteed rep so the gate never sits razor-thin
    after: ['moondaddy'], // story order
  },
  intro: [
    'dj_static sent the case files: ~/cases/dead-air/  (brief.txt, midnight.pcap)',
    'boxes: kzap-encoder 10.99.1.10 and kzap-automation 10.99.1.20 (creds in the brief). trace = the hijacker noticing.',
    'tip: open the capture with `pcap read cases/dead-air/midnight.pcap` and follow the stream that matters.',
  ],
  ghostIntro: 'radio job. the capture is the crime scene. want me to open it? ask me to "check the capture for creds".',
  subnet: '10.99.1.0/24',
  hosts: (): Host[] => [
    {
      ip: ENC, id: 'enc', name: 'kzap-encoder', kind: 'server', access: 'login', user: 'static', pass: 'NightOwl99',
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 8.4' }, { port: '8000/tcp', service: 'http', version: 'StreamCast 2.4 (source: Basic auth, no TLS)' }],
      files: [{ name: 'README', body: 'encoder box. if the stream is down: unplug it, count to ten, plug it in. -chuck' }],
      flag: 'UNDERCITY{shared_logins_never_die}',
      suid: [{ path: '/usr/bin/find', note: 'now the source password is right there too' }],
      fs: {
        '/var/log/streamcast/ingest.log': { content: [
          '2026-11-14 23:00:02 source connected /live from 10.99.1.30 user=source agent=StudioA-Encoder/2.2',
          '2026-11-14 23:59:58 source disconnected /live (10.99.1.30)',
          '2026-11-15 00:00:01 source connected /live from 10.99.1.77 user=source agent=butt-0.1.37',
          '2026-11-15 00:59:40 source disconnected /live (10.99.1.77)',
        ].join('\n') },
        '/etc/streamcast/streamcast.conf': { content: ['mount = /live', 'source-auth = basic', 'source-password = (see vault)   # chuck 2025: "we should rotate this"', 'allowed-sources = any         # TODO restrict to studio-a', 'tls = off'].join('\n') },
      },
      http: {
        server: 'StreamCast/2.4',
        port: 8000,
        words: ['/live', '/status'],
        routes: [
          { method: 'GET', path: '/live', handle: () => ({ status: 200, headers: { 'Content-Type': 'audio/mpeg', 'icy-name': 'KZAP 99.1' }, body: '[mp3 frames — currently: static_after_dark]' }) },
          { method: 'POST', path: '/live', auth: 'basic', hidden: true, handle: (r) => ({ status: 200, headers: { 'Content-Type': 'text/plain', 'icy-name': r.headers['Icy-Name'] ?? 'unknown encoder' }, body: `SOURCE accepted. you are on air as "${r.headers['Icy-Name'] ?? 'unknown'}".` }) },
          { method: 'GET', path: '/status', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/plain' }, body: 'mount /live: up\nsource-auth: basic\nallowed-sources: any' }) },
        ],
      },
      banner: 'StreamCast encoder :: on air light is ON',
    },
    {
      ip: '10.99.1.20', id: 'auto', name: 'kzap-automation', kind: 'server', access: 'login', user: 'static', pass: 'NightOwl99', connectTrace: 4,
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 8.4 (shared ops logins)' }, { port: '5900/tcp', service: 'vnc', version: 'PlayoutDesk VNC' }],
      files: [{ name: 'motd.txt', body: 'playout automation. shared login for all ops. yes, all of them. yes, still.' }],
      flag: 'UNDERCITY{hex_is_not_encryption}',
      suid: [{ path: '/usr/bin/find', note: 'find . -exec /bin/sh -p \\; -quit' }],
      exploits: [{ id: 'CVE-2024-6387', title: 'OpenSSH 8.5p1 < 9.8p1 - regreSSHion RCE', root: true }],
      version: 'openssh 8.4',
      fs: {
        '/srv/playout/backup/streamcast.conf.bak': { content: ['# backup before upgrade -chuck 2026-10-02', 'mount = /live', `source-password-hex = ${SOURCE_HEX}`, 'allowed-sources = any'].join('\n'), perms: '-rw-r--r--', owner: 'chuck' },
        '/srv/playout/backup/CHANGES.txt': { content: ['2026-10-02 chuck: backed up encoder config before upgrade (hex so nobody reads it lol)', '2026-10-31 owner: ivy is done. somebody remove her logins.', '2026-11-01 chuck: will do monday', '2026-11-08 chuck: (it was not monday)'].join('\n') },
        '/etc/ops-users.txt': { content: ['user     status', 'static   active', 'rex      active', 'chuck    active', 'ivy      active   # intern, left 2026-10-31'].join('\n') },
        '/var/log/auth.log': { content: [
          '2026-11-14 18:02:11 login ok user=rex from 10.99.2.88 (vnc)',
          '2026-11-14 22:57:40 login ok user=static from 10.99.1.30 (ssh)',
          '2026-11-14 23:57:02 login ok user=ivy from 10.99.1.77 (ssh)',
          '2026-11-14 23:57:31 ivy: cat /srv/playout/backup/streamcast.conf.bak',
          '2026-11-15 01:00:12 logout user=ivy',
        ].join('\n') },
        '/var/lib/dhcp/leases.txt': { content: ['10.99.1.30  studio-a-pc', '10.99.1.77  studio-b-pc    (unused since the remodel)', '10.99.2.88  rex-laptop'].join('\n') },
      },
      banner: 'PlayoutDesk automation :: 1 other session active (ivy@10.99.1.77)',
    },
  ],
  caseFiles,
  objectives: [
    { id: 'rogue', text: 'find the rogue stream source in the capture' },
    { id: 'leak', text: 'find where the stream key leaked from' },
    { id: 'login', text: 'tie the hijack to a login' },
    { id: 'root', text: 'escalate on the automation box and grab the flag' },
  ],
  clues: [
    { id: 'rogue', note: 'at 00:00:01 a second SOURCE connects to /live from 10.99.1.77 (studio-b-pc) as "Polka Uprising", with the real station password.', match: (e) => /SOURCE \/live/.test(e.out) && /Polka Uprising/.test(e.out) && /ice-name|Authorization/.test(e.out) },
    { id: 'key', note: `the source auth decodes to source:${SOURCE_PW}. the same password the real studio uses. never rotated.`, match: (e) => e.out.includes(`source:${SOURCE_PW}`) },
    { id: 'leak', note: 'a world-readable backup on kzap-automation holds the source password as hex. hex is not encryption.', match: (e) => e.out.includes(SOURCE_PW) && (/xxd/.test(e.line) || e.host === 'auto') && !e.out.includes(`source:${SOURCE_PW}`) },
    { id: 'login', note: 'ivy (fired oct 31, account never removed) logged into automation from 10.99.1.77 at 23:57 and read the backup.', match: (e) => /login ok user=ivy from 10\.99\.1\.77/.test(e.out) },
    { id: 'offboard', note: 'ivy\'s account is still active. "will do monday" (it was not monday).', match: (e) => /ivy\s+active/.test(e.out) || /it was not monday/.test(e.out) },
  ],
  required: ['rogue', 'leak', 'login'],
  suspects: ['ivy', 'rex_rumble', 'chuck', 'dj_static'],
  culprit: 'ivy',
  traceInside: 0.66, // balance: ~84% at 20 s per command without the relay, still above moondaddy
  noisy: (line, host) => (host === 'auto' && /^find\s+\/(\s|$)/.test(line) ? 3 : host === 'auto' && /^cat\s+\/var\/log\/auth\.log/.test(line) ? 2 : 0),
  payout: 1.2,
  rep: 3,
  hint(found) {
    if (!found.has('rogue')) return 'open the capture (pcap read cases/dead-air/midnight.pcap). two different machines send SOURCE /live. follow the one that is not studio-a.';
    if (!found.has('leak')) return 'the hijacker had the real password. where would it leak? chuck "backed up" the config on kzap-automation. find it, then decode what is in it (xxd -r -p).';
    if (!found.has('login')) return 'who was on kzap-automation right before midnight? the auth log knows. grep it for 10.99.1.77 instead of dumping it.';
    return 'you have the stream, the leak and the login. the boxes are yours if you want proof: once you find the key, POST /live on 10.99.1.10:8000 with it and put yourself on air. then accuse <name>. the automation box has a SUID find for root.';
  },
  winText: [
    'dj_static: IT WAS IVY. she admitted it on air, live, during my show. she said "polka is the people\'s music". the phones lit up.',
    'dj_static: chuck rotated the password (for real), deleted the backup, and finally removed her login. on a tuesday.',
    'dj_static: the owner gave ivy a weekly polka hour. on sunday mornings. ratings are... up?',
  ],
  wrongText: (name) => [
    `you sent dj_static the name ${name}.`,
    name === 'chuck' ? 'chuck: "i\'m bad at my job, not evil." (both true. he left the key lying around, but he did not use it.)' : name === 'rex_rumble' ? 'rex_rumble went on his morning show and roasted dj_static for 40 minutes. he was at a bowling league at midnight. there are photos.' : 'that went about as well as you would expect.',
    'that midnight: polka. again. louder.',
  ],
  burnText: [
    '!!! ivy saw your session in `who` on the automation box.',
    'she logged out, cleared her history, and the next night the polka came from a different IP. trail gone.',
  ],
  debrief({ found, win, accused, ghostSlips, caughtSlips }) {
    const items = [
      { topic: 'Packet analysis', whatHappened: found.has('rogue') ? 'you filtered the capture to the SOURCE connections and followed the rogue one from studio-b-pc.' : 'you never pinned down the rogue stream in the capture.', realWorld: 'captures show who talked to what. defenders keep flow logs and alerts for "new source on a sensitive service".', good: found.has('rogue') },
      { topic: 'Plaintext protocols', whatHappened: found.has('key') ? 'the stream password rode in a Basic auth header with no TLS. one base64 decode.' : 'the password was sitting in the capture in base64.', realWorld: 'encrypt admin and ingest protocols (TLS), and restrict which hosts may connect as a source.', good: found.has('key') },
      { topic: 'Secrets in configs', whatHappened: found.has('leak') ? 'a world-readable backup held the password as hex. "hex so nobody reads it" is not a control.' : 'the key leaked from a backup you never found.', realWorld: 'keep secrets in a vault, never in config backups. scan for secrets, lock file permissions, rotate after any exposure.', good: found.has('leak') },
      { topic: 'Offboarding', whatHappened: found.has('login') ? 'ivy left oct 31. her login still worked two weeks later.' : 'the hijack came through an account that should not exist anymore.', realWorld: 'disable accounts the day someone leaves. review access regularly. shared logins make this worse.', good: found.has('login') },
      { topic: 'Negligent vs malicious', whatHappened: accused === 'chuck' ? 'you blamed chuck. his backup leaked the key, but he never used it.' : 'chuck left the key around, ivy used it. you named the one who acted.', realWorld: 'incident reports separate root cause (weak change control) from the actor. fix both.', good: accused !== 'chuck' },
    ];
    if (ghostSlips) items.push({ topic: 'Check your AI', whatHappened: caughtSlips ? `ghost slipped ${ghostSlips}x and you made it re-check.` : `ghost slipped ${ghostSlips}x and you never asked it to re-check.`, realWorld: 'AI triage is fast, not right. re-run the query yourself before you act on it.', good: caughtSlips > 0 });
    if (!win && !accused) items.push({ topic: 'Stay quiet', whatHappened: 'ivy was logged into the same box and saw you.', realWorld: 'check who else is on a system before you investigate on it. collect logs off-box.', good: false });
    return items;
  },
};
