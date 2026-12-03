// Mission 5: Festival Glitch. The light rig on the main stage is frozen on a
// test scene twenty minutes before the drop. Fictional festival, fictional crew.
// Lesson: default creds on OT/stage gear, config drift, change control before a show.
import type { Investigation } from './types';
import type { HttpReq, HttpReply } from '../net';
import type { VFS } from '../shell';
import type { Host } from '../world';

const ID = 'festival-glitch';
const RIG = '10.13.5.20';
const BRIDGE = '10.13.5.21';

function caseFiles(): VFS {
  const base = `/home/n0body/cases/${ID}`;
  return {
    [`${base}/brief.txt`]: { content: [
      'from: glowstick_gang',
      're: main stage, 22 minutes to the drop',
      '',
      'the light rig is stuck on a scene called "TEST_Q4" and the desk is not taking input.',
      'paul built it, then left for another festival and did not leave the gear book. the controller is rig-ctl (10.13.5.20).',
      'the DMX bridge is 10.13.5.21. there is a hazer on 10.13.5.22.',
      'if it is still on TEST_Q4 at the drop the crew is going to riot (dance). fix it, then confirm from the bridge.',
      '0.8 XMR. move. we are not joking about the 22 minutes.',
    ].join('\n') },
    [`${base}/scenes.txt`]: { content: ['TEST_Q4      full white, 100% — the "we are still loading" scene', 'OPENING       cool blues, strobes on the 4', 'DROP          warm wash + haze, the one we need', 'BLACKOUT      everything down'].join('\n') },
  };
}

export const festivalGlitch: Investigation = {
  id: ID,
  post: {
    handle: 'glowstick_gang',
    title: 'festival glitch // main stage rig frozen on a test scene, 22 min to the drop',
    body: [
      'we run lights for the undercity festival. the main rig is stuck on TEST_Q4 and the desk is dead.',
      'the guy who built it left without the gear book. default build, probably never hardened.',
      'controller, bridge, hazer are listed. get the DROP scene back, confirm it, and keep the hazer alive.',
      '0.8 XMR. the drop is at midnight and we are historically bad at time.',
    ].join('\n'),
    payoutXmr: 0.8,
    difficulty: 3,
    minRep: 11,
    after: ['dead-air'],
  },
  intro: [
    'glowstick_gang dropped the case on your relay: ~/cases/festival-glitch/  (brief.txt, scenes.txt)',
    'rig-ctl is 10.13.5.20 (admin panel :8080, ssh). trace = the rig desk pinging paul every time it errors.',
    'chain: find the panel, default creds, push the DROP scene, confirm on the bridge, then clean up.',
  ],
  ghostIntro: 'showtime. he built it and bounced without the book, so the defaults are probably still in. gobuster the panel first.',
  subnet: '10.13.5.0/24',
  hosts: (): Host[] => {
    const live = { scene: 'TEST_Q4' };
    return [
    {
      ip: RIG, id: 'rig', name: 'rig-ctl', kind: 'server', access: 'login', user: 'root', pass: 'root',
      accounts: [{ user: 'root', pass: 'root', groups: ['root'], home: '/root', sudo: 'all' }, { user: 'admin', pass: 'admin', groups: ['web'], home: '/home/admin' }],
      ssh: { banner: 'RigCtl 1.8 :: main stage :: scene TEST_Q4' },
      kernel: '5.10.0-26-amd64',
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 8.4p1 Debian' }, { port: '8080/tcp', service: 'http', version: 'RigCtl web 1.8 (HTTP Basic)' }],
      files: [
        { name: 'gearbook.txt', body: ['rig build: RigCtl 1.8', 'desk: USB, do not unplug mid-show', 'scene file: /etc/lighting/scene.cfg', 'paul: "admin panel is fine, nobody will find it"', 'TODO: change the login before the festival (paul, in august)'].join('\n') },
      ],
      fs: {
        '/etc/lighting/scene.cfg': { content: 'current = TEST_Q4\ndmx_universe = 1\nhazer = auto', owner: 'root' },
        '/var/log/rig/control.log': { content: ['2026-12-03 23:31 rig boot ok', '2026-12-03 23:31 scene load TEST_Q4', '2026-12-03 23:38 desk timeout (USB)', '2026-12-03 23:41 web login FAILED from 10.13.5.5'].join('\n') },
      },
      flag: 'UNDERCITY{default_creds_on_stage_gear}',
      suid: [{ path: '/usr/bin/xxd', note: 'xxd can read root files' }],
      exploits: [{ id: 'CVE-2024-6387', title: 'OpenSSH 8.5p1 < 9.8p1 - regreSSHion RCE', root: true }],
      version: 'openssh 8.4',
      processes: ['root         1  0.0  0.2   9810  5011 ?        Ss   23:31   0:01 /sbin/init', 'root       221  0.4  0.9  21000 15112 ?        Ss   23:31   0:00 /usr/local/bin/rigctl --serve'],
      http: {
        server: 'RigCtl/1.8',
        port: 8080,
        words: ['/admin', '/api', '/api/scene', '/api/diag'],
        routes: [
          { method: 'GET', path: '/', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<h1>RigCtl 1.8</h1><p>main stage lighting. <a href="/api/diag">diag</a></p>' }) },
          { method: 'GET', path: '/admin', auth: 'basic', hidden: true, handle: () => ({ status: 200, headers: { 'Content-Type': 'text/html' }, body: '<h2>scene desk</h2><form method="POST" action="/api/scene"><input name="scene" value="DROP"><button>push</button></form>' }) },
          { method: 'GET', path: '/api/diag', hidden: true, handle: () => ({ status: 200, headers: { 'Content-Type': 'text/plain' }, body: ['build: 1.8 (2026-08-14)', 'auth: basic, default admin/admin', 'desk: USB 1.1 (timeout)', 'scene: TEST_Q4', 'last deploy: paul'].join('\n') }) },
          { method: 'POST', path: '/api/scene', auth: 'basic', hidden: true, handle: (r: HttpReq, st): HttpReply => {
            const scene = (r.form.scene ?? '').toUpperCase();
            if (!['TEST_Q4', 'OPENING', 'DROP', 'BLACKOUT'].includes(scene)) return { status: 400, body: `{"error":"unknown scene ${scene}"}` };
            live.scene = scene;
            st.vars.scene = scene;
            return { status: 200, headers: { 'Content-Type': 'application/json', 'Set-Cookie': `scene=${scene}` }, body: JSON.stringify({ ok: true, scene }) };
          } },
          { method: 'GET', path: '/api/scene', handle: () => ({ status: 200, headers: { 'Content-Type': 'application/json' }, body: '{"scene":"TEST_Q4"}' }) },
        ],
      },
      banner: 'RigCtl 1.8 :: scene TEST_Q4 :: desk timeout',
    },
    {
      ip: BRIDGE, id: 'bridge', name: 'dmx-bridge', kind: 'device', access: 'open', hiddenUntil: 'scan',
      ports: [{ port: '80/tcp', service: 'http', version: 'DMXBridge 9000 status page' }],
      files: [],
      http: {
        server: 'DMXBridge/9000',
        port: 80,
        routes: [
          { method: 'GET', path: '/', handle: () => ({ status: 200, headers: { 'Content-Type': 'text/plain' }, body: `universe 1: ${live.scene}\nframes: ${live.scene === 'DROP' ? 'warm wash + haze' : 'full white, no haze'}` }) },
        ],
      },
      banner: 'DMX bridge :: universe 1 :: TEST_Q4',
    },
    {
      ip: '10.13.5.22', id: 'hazer', name: 'hazer', kind: 'device', access: 'none', hiddenUntil: 'scan',
      ports: [{ port: '9000/tcp', service: 'http', version: 'HazerNet 2' }],
      files: [], banner: 'hazer :: fluid 62% :: auto',
    },
  ];
  },
  caseFiles,
  objectives: [
    { id: 'panel', text: 'find the rig control panel' },
    { id: 'creds', text: 'get past the default login' },
    { id: 'scene', text: 'push the DROP scene before the deadline' },
    { id: 'confirm', text: 'confirm the scene on the DMX bridge' },
    { id: 'root', text: 'get root on the rig and grab the flag' },
  ],
  clues: [
    { id: 'panel', note: 'the rig exposes a web desk on 8080 and it is in the wordlist like a confession.', match: (e) => /gobuster/.test(e.line) && /\/admin/.test(e.out) },
    { id: 'creds', note: 'admin/admin still works. paul never changed it.', match: (e) => /^curl/.test(e.line) && /-u admin:admin/.test(e.line) && /scene desk|200|ok/.test(e.out) },
    { id: 'diag', note: 'the diag endpoint says the build is default and the desk is timing out on USB 1.1.', match: (e) => /\/api\/diag/.test(e.line) && /default admin\/admin/.test(e.out) },
    { id: 'scene', note: 'DROP accepted: warm wash plus haze, the actual show look.', match: (e) => /\/api\/scene/.test(e.line) && /scene=DROP/.test(e.line) && /"ok":true/.test(e.out) },
    { id: 'confirm', note: 'the bridge now reports warm wash + haze: the scene took.', match: (e) => /curl/.test(e.line) && /dmx-bridge|10\.13\.5\.21/.test(e.line) && /warm wash/.test(e.out) },
    { id: 'root', note: 'root/root on ssh: the same default, one layer down.', match: (e) => /root@10\.13\.5\.20|root@rig-ctl/.test(e.line) && /Welcome to/.test(e.out) },
  ],
  required: ['creds', 'scene'],
  suspects: ['paul', 'rig', 'crew'],
  culprit: 'paul',
  traceInside: 0.7,
  noisy: (line) => (/^hydra\b/.test(line) ? 3 : 0),
  payout: 0.8,
  rep: 3,
  hint(found) {
    if (!found.has('panel')) return 'the rig answers on 8080. gobuster it: gobuster dir -u http://10.13.5.20:8080/ -w wordlists/common.txt';
    if (!found.has('creds')) return 'paul never changed the build login. try the obvious: curl -u admin:admin http://10.13.5.20:8080/admin';
    if (!found.has('scene')) return 'push DROP: curl -u admin:admin -d "scene=DROP" http://10.13.5.20:8080/api/scene';
    if (!found.has('confirm')) return 'prove it from the bridge: curl http://10.13.5.21/';
    return 'scene is live and confirmed. ssh root@10.13.5.20 (root/root), cat /root/flag.txt, then accuse paul.';
  },
  winText: [
    'glowstick_gang: DROP is live, haze is running, the front row is losing it. you saved the set.',
    'glowstick_gang: paul woke up to eleven messages and one photo of his own default admin/admin login.',
    'glowstick_gang: he is doing the gear book now. in pen. thank you.',
  ],
  wrongText: (name) => [
    `you named ${name}.`,
    name === 'rig' ? 'the rig is the victim, not the culprit. it did what it was built to do.' : name === 'crew' ? 'the crew called you and asked if you were okay. they built nothing, they just dance.' : `${name} has an alibi and a USB cable.`,
    'the rig is still on TEST_Q4. the drop happens under full white. nobody is hurt, everybody is annoyed.',
  ],
  burnText: [
    '!!! the rig desk gave up and went to the show backup: TEST_Q4 locked, panel offline.',
    'the crew is now holding a phone flashlight over the stage. it is not the same.',
  ],
  debrief({ found, win, accused, ghostSlips, caughtSlips }) {
    const items = [
      { topic: 'Default credentials', whatHappened: found.has('creds') ? 'admin/admin got in. the build was never hardened.' : 'the way in was a default login nobody changed.', realWorld: 'stage/OT gear ships with defaults. change them at install and put them in the asset register.', good: found.has('creds') },
      { topic: 'Config drift', whatHappened: found.has('diag') ? 'the diag page showed a test scene still loaded and a USB desk timing out.' : 'the controller was left in a test state.', realWorld: 'snapshot a known-good config before showtime, and diff against it after every change.', good: found.has('diag') },
      { topic: 'Change control', whatHappened: accused === 'paul' ? 'paul built it, skipped the gear book, and left defaults behind.' : 'the builder left no handover and the defaults stayed.', realWorld: 'a gear book and a signed handover cost ten minutes and save the show.', good: accused === 'paul' },
      { topic: 'Verify from the other side', whatHappened: found.has('confirm') ? 'you confirmed the scene on the DMX bridge instead of trusting the panel.' : 'you never checked the bridge.', realWorld: 'verify the output device, not the control plane. they disagree more than anyone admits.', good: found.has('confirm') },
    ];
    if (ghostSlips) items.push({ topic: 'Check your AI', whatHappened: caughtSlips ? 'ghost slipped and you re-checked.' : 'ghost slipped and you did not re-check.', realWorld: 'AI is a fast first pass, not an authority.', good: caughtSlips > 0 });
    if (!win && !accused) items.push({ topic: 'Showtime pressure', whatHappened: 'the deadline won.', realWorld: 'have a manual fallback for every automated system on a deadline.', good: false });
    return items;
  },
};
