// Fictional in-memory world for the first contract: Neon Gym.
// Every host, file and person here is made up story data.
import type { Row, VFS } from './shell';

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
}

export function neonGymHosts(): Host[] {
  return [
    {
      ip: '10.0.7.1',
      id: 'gw',
      ports: [{ port: '80/tcp', service: 'http', version: 'NeonGuest portal 2.1' }, { port: '443/tcp', service: 'https', version: 'NeonGuest admin (login)' }],
      name: 'neon-gw',
      kind: 'router',
      access: 'login',
      user: 'admin',
      pass: 'Ne0nGym!2024',
      files: [],
      banner: 'NeonGym Guest Gateway v2.1 - authorized staff only',
    },
    {
      ip: '10.0.7.12',
      id: 'desk',
      ports: [{ port: '445/tcp', service: 'smb', version: 'file share "Public" (guest ok)' }],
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
      home: '/srv/share/Public',
      banner: 'frontdesk-pc: shared folder "Public" mounted read-only (no password)',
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
      ports: [{ port: '22/tcp', service: 'ssh', version: 'SignageCtl 3.4 shell' }, { port: '8080/tcp', service: 'http', version: 'SignageCtl web' }],
      name: 'signage-ctl',
      kind: 'server',
      access: 'login',
      user: 'signage',
      pass: 'Pump1tUp!',
      files: [
        { name: 'signage.log', body: '2026-11-14 18:02 playlist reload ok\n2026-11-14 23:59 nightly reboot\n2026-11-15 06:00 display cardio-tv online\n2026-11-15 06:00 display lobby-tv online' },
        { name: 'playlist.cfg', body: 'lobby-tv:  promo_loop.mp4\ncardio-tv: promo_loop.mp4\nticker:    "NEW YEAR NEW YOU - 20% OFF PERSONAL TRAINING"' },
      ],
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
    },
  ];
}

/** Your own relay box: a home dir with a wordlist and a readme. Missions drop evidence here. */
export function relayFs(): VFS {
  return {
    '/home/n0body/README': { content: ['relay box. nothing on it is real except your mistakes.', 'case files from clients land in ~/cases/.', 'wordlists live in ~/wordlists/.'].join('\n') },
    '/home/n0body/wordlists/rockyou-lite.txt': { content: ['123456', 'password', 'qwerty', 'letmein', 'dragon', 'monkey', 'iloveyou', 'sunshine', 'princess', 'football', 'admin', 'welcome', 'shadow', 'master', 'summer2026', 'trustno1'].join('\n') },
    '/home/n0body/.bash_history': { content: ['ls', 'cat README', 'help'].join('\n'), perms: '-rw-------', owner: 'n0body' },
  };
}
