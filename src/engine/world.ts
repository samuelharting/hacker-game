// Fictional in-memory world for the first contract: Neon Gym.
// Every host, file and person here is made up story data.
import type { Row, VFS } from './shell';
import type { Account, HttpApp } from './net';

export interface VFile {
  name: string;
  body: string;
}

export interface Host {
  ip: string;
  id: string; // map node id
  name: string;
  kind: 'router' | 'device' | 'server' | 'tv' | 'camera';
  // how you get a shell on it
  access: 'open' | 'login' | 'none';
  user?: string;
  pass?: string;
  files: VFile[];
  // shown when you connect
  banner: string;
  // extra trace added the moment you connect (monitored boxes)
  connectTrace?: number;
  // hidden until a scan from a host that can see it
  hiddenUntil?: 'scan' | 'signage';
  // nmap-style service table (fictional products)
  ports?: { port: string; service: string; version: string; state?: 'open' | 'filtered' }[];
  // where the host's `files` live in its fake filesystem (default /home/<user> or /srv/share)
  home?: string;
  // in-memory filesystem + sql tables for the fake shell toolkit
  fs?: VFS;
  tables?: Record<string, Row[]>;
  // this host keeps the logs that matter for `cleanup`
  logHost?: boolean;
  // ---- real-semantics services (see net.ts) ----
  accounts?: Account[];
  ssh?: { banner: string };
  http?: HttpApp & { port?: number; tables?: Record<string, Record<string, string>[]> };
  via?: Record<string, Host>; // peer ip -> host, so URLs/ssh names resolve from this box
  urlBase?: string;
  flag?: string; // lore flag planted in /root/flag.txt on login hosts
  kernel?: string;
  suid?: { path: string; note?: string }[];
  cron?: string[];
  processes?: string[];
  exploits?: { id: string; title: string; root?: boolean }[];
  version?: string; // service fingerprint for searchsploit/exploit
}

export function neonGymHosts(): Host[] {
  const board = ['lobby-tv', 'cardio-tv'];
  const accounts = [
    { user: 'signage', pass: 'Pump1tUp!', groups: ['signage'], home: '/home/signage' },
    { user: 'admin', pass: 'admin', groups: ['admin'], home: '/root', sudo: 'all' as const }, // factory default, still enabled
  ];
  const display = { msg: null as string | null };
  return [
    {
      ip: '10.0.7.1',
      id: 'gw',
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 8.9 (NeonGuest gw)' }, { port: '80/tcp', service: 'http', version: 'NeonGuest portal 2.1' }, { port: '443/tcp', service: 'https', version: 'NeonGuest admin (login)' }],
      name: 'neon-gw',
      kind: 'router',
      access: 'login',
      user: 'admin',
      pass: 'Ne0nGym!2024',
      accounts: [{ user: 'admin', pass: 'Ne0nGym!2024', groups: ['admin'], home: '/home/admin', sudo: 'all' }],
      ssh: { banner: 'NeonGym Guest Gateway v2.1 - authorized staff only' },
      kernel: '5.15.0-91-generic',
      files: [],
      banner: 'NeonGym Guest Gateway v2.1 - authorized staff only',
    },
    {
      ip: '10.0.7.12',
      id: 'desk',
      ports: [{ port: '80/tcp', service: 'http', version: 'nginx 1.18.0 (directory index)' }, { port: '445/tcp', service: 'smb', version: 'Samba 4.13 (share "Public", guest ok)' }],
      name: 'frontdesk-pc',
      kind: 'device',
      access: 'open',
      files: [
        {
          name: 'shift_schedule.txt',
          body: [
            'MON  open: Dana   close: Marcus',
            'TUE  open: Dana   close: Priya',
            'WED  open: Tyler  close: Marcus',
            '** Tyler pls stop leaving the TV remote in the smoothie fridge **',
          ].join('\n'),
        },
        {
          name: 'notes.txt',
          body: [
            'reminders for new front desk staff:',
            '- wifi for guests is NeonGuest / no password',
            '- if the lobby TVs freeze, log into the signage box',
            '    host: signage-ctl   user: signage   pass: Pump1tUp!',
            '- do NOT unplug the camera recorder, security co. gets an alert',
            '- smoothie machine code is 0451',
          ].join('\n'),
        },
        {
          name: 'members_export.csv',
          body: '[members_export.csv] 2,114 rows - not part of your contract. ghost: "leave it, that\'s how people get burned."',
        },
      ],
      http: {
        server: 'nginx/1.18.0 (Ubuntu)',
        port: 80,
        words: ['/', '/Public', '/Public/notes.txt', '/Public/shift_schedule.txt'],
        routes: [
          { method: 'GET', path: '/', handle: (_, st) => ({ status: 301, headers: { Location: '/Public/', 'Content-Type': 'text/html' }, body: '<html><body><a href="/Public/">Public</a></body></html>' }) },
          { method: 'GET', path: '/Public/', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: ['<!doctype html><html><head><title>Index of /Public/</title></head><body><h1>Index of /Public/</h1><pre>', '<a href="members_export.csv">members_export.csv</a>', '<a href="notes.txt">notes.txt</a>', '<a href="shift_schedule.txt">shift_schedule.txt</a>', '</pre><hr><address>frontdesk-pc at 10.0.7.12</address></body></html>'].join('\n') }) },
          { method: 'GET', path: '/Public', handle: () => ({ status: 301, headers: { Location: '/Public/' }, body: '<a href="/Public/">moved</a>' }) },
          { method: 'GET', path: '/Public/notes.txt', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/plain' }, body: NOTES }) },
          { method: 'GET', path: '/Public/shift_schedule.txt', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/plain' }, body: SHIFTS }) },
          { method: 'GET', path: '/Public/members_export.csv', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/csv' }, body: 'id,name,email\n1,test,test@example.invalid\n... 2114 rows' }) },
        ],
      },
      home: '/srv/share/Public',
      banner: 'frontdesk-pc: shared folder "Public" (guest ok)',
      hiddenUntil: 'scan',
    },
    {
      ip: '10.0.7.30',
      id: 'cam',
      ports: [{ port: '554/tcp', service: 'rtsp', version: 'NVR-4000 (monitored by SecureWatch)' }, { port: '443/tcp', service: 'https', version: 'SecureWatch uplink', state: 'filtered' }],
      name: 'cam-recorder',
      kind: 'camera',
      access: 'none',
      files: [],
      banner: 'NVR-4000 :: session logged and forwarded to SecureWatch monitoring',
      connectTrace: 18,
      hiddenUntil: 'scan',
    },
    {
      ip: '10.0.7.40',
      id: 'sign',
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 8.9 (SignageCtl 3.4)' }, { port: '8080/tcp', service: 'http', version: 'SignageCtl web 3.4 (HTTP Basic)' }],
      name: 'signage-ctl',
      kind: 'server',
      access: 'login',
      user: 'signage',
      pass: 'Pump1tUp!',
      accounts,
      ssh: { banner: 'SignageCtl 3.4 :: 2 displays online' },
      kernel: '5.10.0-26-amd64',
      files: [
        { name: 'signage.log', body: '2026-11-14 18:02 playlist reload ok\n2026-11-14 23:59 nightly reboot\n2026-11-15 06:00 display cardio-tv online\n2026-11-15 06:00 display lobby-tv online' },
        { name: 'playlist.cfg', body: 'lobby-tv:  promo_loop.mp4\ncardio-tv: promo_loop.mp4\nticker:    "NEW YEAR NEW YOU - 20% OFF PERSONAL TRAINING"' },
        { name: 'README.gym', body: 'signage-ctl controls the lobby and cardio displays.\nadmin panel: http://10.0.7.40:8080/ (basic auth)\nthe admin panel writes the playlist both TVs poll every 5s.\nif you change the playlist from here, run: playlist reload' },
      ],
      flag: 'UNDERCITY{guest_wifi_is_not_a_vlan}',
      fs: {
        '/var/log/auth.log': { content: 'Nov 15 06:00:01 signage-ctl CRON[881]: session opened for user root\nNov 15 06:00:01 signage-ctl CRON[881]: session closed for user root', owner: 'root', perms: '-rw-r-----' },
      },
      suid: [{ path: '/bin/bash', note: 'bash keeps euid' }],
      exploits: [{ id: 'CVE-2024-6387', title: 'OpenSSH 8.5p1 < 9.8p1 - regreSSHion RCE', root: true }],
      version: 'openssh 8.9',
      processes: ['root         1  0.0  0.2   9810  5011 ?        Ss   Nov14   0:01 /sbin/init', 'root       302  0.0  0.3  14400  7811 ?        Ss   Nov14   0:00 /usr/sbin/sshd -D', 'root       412  0.0  0.2   7220  4410 ?        Ss   Nov14   0:00 /usr/sbin/nginx -g daemon off;'],
      http: {
        server: 'SignageCtl/3.4',
        port: 8080,
        words: ['/admin', '/api', '/api/displays', '/api/playlist'],
        routes: [
          { method: 'GET', path: '/', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<!doctype html><h1>SignageCtl 3.4</h1><p>login at <a href="/admin">/admin</a></p>' }) },
          { method: 'GET', path: '/admin', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<!doctype html><h2>Admin login</h2><form method="POST" action="/login"><input name="user"><input name="pass" type="password"><button>go</button></form>' }) },
          { method: 'POST', path: '/login', handle: (r, st) => {
            const a = accounts.find((x) => x.user === r.form.user && x.pass === r.form.pass);
            if (!a) return { status: 401, body: '<h2>401</h2>' };
            const sid = 's' + (Object.keys(st.cookies).length + 7);
            st.cookies[sid] = a.user;
            return { status: 302, headers: { Location: '/admin', 'Set-Cookie': `sid=${sid}; HttpOnly` }, body: '' };
          } },
          { method: 'GET', path: '/admin/', auth: 'session', hidden: true, handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<h2>displays</h2><ul><li>lobby-tv</li><li>cardio-tv</li></ul><form method="POST" action="/api/playlist"><input name="msg"><button>push</button></form>' }) },
          { method: 'GET', path: '/api/displays', auth: 'basic', hidden: true, handle: () => ({ status: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ displays: [...board] }) }) },
          { method: 'POST', path: '/api/playlist', auth: 'basic', hidden: true, handle: (r, st) => {
            const msg = r.form.msg ?? '';
            if (!msg) return { status: 400, body: '{"error":"msg required"}' };
            display.msg = msg;
            st.vars.msg = msg;
            st.vars.pushed = '1';
            return { status: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true, displays: board, msg }) };
          } },
        ],
      },
      banner: 'SignageCtl 3.4 :: 2 displays online',
      hiddenUntil: 'scan',
    },
    {
      ip: '10.0.7.41',
      id: 'tv1',
      name: 'lobby-tv',
      kind: 'tv',
      ports: [{ port: '9000/tcp', service: 'display', version: 'SignageCtl display agent 3.4' }],
      access: 'none',
      files: [],
      banner: 'display only',
      hiddenUntil: 'signage',
      http: {
        server: 'SignageCtl display/3.4',
        port: 9000,
        routes: [{ method: 'GET', path: '/', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/plain' }, body: `PLAYING promo_loop.mp4\nTICKER ${display.msg ?? 'NEW YEAR NEW YOU - 20% OFF PERSONAL TRAINING'}` }) }],
      },
    },
    {
      ip: '10.0.7.42',
      ports: [{ port: '9000/tcp', service: 'display', version: 'SignageCtl display agent 3.4' }],
      id: 'tv2',
      name: 'cardio-tv',
      kind: 'tv',
      access: 'none',
      files: [],
      banner: 'display only',
      hiddenUntil: 'signage',
      http: {
        server: 'SignageCtl display/3.4',
        port: 9000,
        routes: [{ method: 'GET', path: '/', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/plain' }, body: `PLAYING promo_loop.mp4\nTICKER ${display.msg ?? 'NEW YEAR NEW YOU - 20% OFF PERSONAL TRAINING'}` }) }],
      },
    },
  ];
}

const NOTES = [
  'reminders for new front desk staff:',
  '- wifi for guests is NeonGuest / no password',
  '- if the lobby TVs freeze, log into the signage box',
  '    host: signage-ctl   user: signage   pass: Pump1tUp!',
  '- do NOT unplug the camera recorder, security co. gets an alert',
  '- smoothie machine code is 0451',
].join('\n');
const SHIFTS = [
  'MON  open: Dana   close: Marcus',
  'TUE  open: Dana   close: Priya',
  'WED  open: Tyler  close: Marcus',
  '** Tyler pls stop leaving the TV remote in the smoothie fridge **',
].join('\n');

/** Your own relay box: a home dir with a wordlist and a readme. Missions drop evidence here. */
export function relayFs(): VFS {
  return {
    '/home/n0body/README': { content: ['relay box. nothing on it is real except your mistakes.', 'case files from clients land in ~/cases/.', 'wordlists live in ~/wordlists/.'].join('\n') },
    '/home/n0body/wordlists/rockyou-lite.txt': { content: ['123456', 'password', 'qwerty', 'letmein', 'dragon', 'monkey', 'iloveyou', 'sunshine', 'princess', 'football', 'admin', 'welcome', 'shadow', 'master', 'summer2026', 'trustno1'].join('\n') },
    '/home/n0body/wordlists/common.txt': { content: ['admin', 'login', 'api', 'backup', 'config', 'robots.txt', 'playlist', 'status', 'private', 'logs', 'scores', 'uploads', 'dev', 'old', 'db', 'git', 'env'].join('\n') },
    '/home/n0body/wordlists/users.txt': { content: ['admin', 'root', 'guest', 'signage', 'operator', 'manager', 'support', 'carla', 'kev'].join('\n') },
    '/home/n0body/wordlists/short.txt': { content: ['admin', 'password', '123456', 'letmein', 'neon', 'gym', 'signage', 'summer', 'winter', 'changeme', 'Pump1tUp!'].join('\n') },
    '/home/n0body/.bash_history': { content: ['ls', 'cat README', 'help'].join('\n'), perms: '-rw-------', owner: 'n0body' },
  };
}
