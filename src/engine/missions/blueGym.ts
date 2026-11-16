// New game+ (after the "Flip" ending): you work defense now. Neon Gym's lobby TVs
// got hijacked again, this time by a new kid on the guest wifi, and the task force
// sends you to investigate from the defender's chair. Same toolkit, other side.
// Fictional gym, fictional people. Lesson: detection, default creds, attribution.
import type { Investigation } from './types';
import type { Packet, Row, VFS } from '../shell';
import { arp, finish, pcapNode, tcpSession, udp } from '../captures';

export const BLUE_ID = 'blue-gym';
const KID = '10.0.7.77';
const SIGN = '10.0.7.40';
const GW = '10.0.7.1';
const SIEM = '10.0.7.50';

export function guestWifiCapture(): Packet[] {
  return finish([
    arp(KID, `Who has ${GW}? Tell ${KID}`),
    udp(0, KID, GW, 50001, 53, 'DNS', 'Standard query 0x7c01 A signage-ctl.neon.local', 'signage-ctl.neon.local A?'),
    tcpSession(1, KID, SIGN, 52010, 8080, 'HTTP', [
      ['c', 'POST /login HTTP/1.1  (application/x-www-form-urlencoded)', 'POST /login HTTP/1.1\nHost: signage-ctl:8080\nUser-Agent: NoobDeck/1.0\n\nuser=signage&pass=password1'],
      ['s', 'HTTP/1.1 401 Unauthorized', 'HTTP/1.1 401 Unauthorized'],
      ['c', 'POST /login HTTP/1.1  (application/x-www-form-urlencoded)', 'POST /login HTTP/1.1\nHost: signage-ctl:8080\nUser-Agent: NoobDeck/1.0\n\nuser=admin&pass=admin'],
      ['s', 'HTTP/1.1 302 Found  (Location: /playlist)', 'HTTP/1.1 302 Found\nLocation: /playlist\nSet-Cookie: sid=91be00'],
      ['c', 'POST /playlist HTTP/1.1', 'POST /playlist HTTP/1.1\nHost: signage-ctl:8080\nUser-Agent: NoobDeck/1.0\nCookie: sid=91be00\n\nlobby-tv=LEG DAY IS CANCELLED FOREVER&cardio-tv=LEG DAY IS CANCELLED FOREVER'],
      ['s', 'HTTP/1.1 200 OK', 'HTTP/1.1 200 OK\n\nplaylist saved'],
    ]),
    udp(2, '10.0.7.30', '203.0.113.50', 41000, 443, 'UDP', 'SecureWatch heartbeat (encrypted)'),
  ], [0, 0.3, 1.2, 0.8]);
}

function idsAlerts(): string {
  const lines: string[] = [
    '2026-12-02 17:40:11 INFO  guest-wifi dhcp lease 10.0.7.21 (galaxy-s30)',
    '2026-12-02 17:52:03 INFO  guest-wifi dhcp lease 10.0.7.77 (noob-deck)',
  ];
  for (let i = 0; i < 9; i++) lines.push(`2026-12-02 17:58:${String(10 + i * 3).padStart(2, '0')} ALERT signage-ctl login FAILED src=${KID} user=${['signage', 'root', 'admin', 'signage', 'manager', 'neon', 'signage', 'guest', 'admin'][i]}`);
  lines.push(`2026-12-02 17:58:41 ALERT possible brute force: 9 failed logins to signage-ctl from ${KID} in 31s`);
  lines.push(`2026-12-02 17:59:02 WARN  signage-ctl login OK user=admin src=${KID} (guest network!)`);
  lines.push('2026-12-02 18:00:00 INFO  signage-ctl playlist changed (lobby-tv, cardio-tv)');
  lines.push('2026-12-02 18:03:47 INFO  guest-wifi dhcp lease 10.0.7.31 (larrys-phone)');
  return lines.join('\n');
}

function portalRows(): Row[] {
  return [
    { mac: 'a4:5e:60:11:02:9c', device: 'galaxy-s30', member: 'jess_lifts', signed_up: '2026-11-30 07:02' },
    { mac: '3c:22:fb:7a:10:01', device: 'noob-deck', member: 'kid_kilowatt', signed_up: '2026-12-02 17:51' },
    { mac: 'f0:18:98:44:aa:3e', device: 'larrys-phone', member: 'leglday_larry', signed_up: '2026-12-02 18:03' },
    { mac: '88:66:5a:0c:7d:20', device: 'frontdesk-pc', member: 'brad (staff)', signed_up: '2025-01-05 09:00' },
  ];
}

function caseFiles(): VFS {
  const base = `/home/n0body/cases/${BLUE_ID}`;
  return {
    [`${base}/brief.txt`]: { content: [
      'from: taskforce_dana',
      're: first assignment. you know this gym.',
      '',
      "neon gym's lobby TVs said 'LEG DAY IS CANCELLED FOREVER' at 6pm yesterday. the 6pm crowd rioted (politely).",
      'the gym took your advice from last time: they bought a little SIEM box that collects alerts.',
      'neon-siem is 10.0.7.50. login: blueteam / CoffeeFirst! (yes, we told them to change it).',
      '',
      'we also grabbed a capture off the guest wifi: guest-wifi.pcap.',
      'find out how they got in and who it was. tie the device to a person before you name anyone.',
      'suspects the gym gave us: kid_kilowatt (new member), leglday_larry (ex-member, still angry), brad (front desk).',
      'p.s. we know about the november thing. you are not a suspect. probably.',
    ].join('\n') },
    [`${base}/guest-wifi.pcap`]: pcapNode(guestWifiCapture()),
  };
}

const used = (line: string) => /\b(grep|sort|uniq|awk|cut|sql|head|tail|wc)\b/.test(line);

export const blueGym: Investigation = {
  id: BLUE_ID,
  ngPlus: true,
  post: {
    handle: 'taskforce_dana',
    title: 'new game+ // blue team: someone hijacked the neon gym TVs (again)',
    body: [
      'welcome to the task force. your first case is a place you know well.',
      'a new kid got onto neon gym signage from the guest wifi. this time you are on the other side.',
      'their SIEM, a capture, the guest portal. find how, find who.',
      'pay is a salary now. 0.4 XMR equivalent, plus a desk plant.',
    ].join('\n'),
    payoutXmr: 0.4,
    difficulty: 2,
    minRep: 0,
  },
  intro: [
    'task force case files on your relay: ~/cases/blue-gym/  (brief.txt, guest-wifi.pcap)',
    'neon-siem 10.0.7.50 holds the alerts and the guest portal (creds in the brief). trace = the kid noticing the gym is onto them and wiping their laptop.',
    'you are the defender now: no cleanup, no hiding. just evidence.',
  ],
  ghostIntro: "blue team, round one. same tools, we just point them the other way. read the brief, then ask me to triage the SIEM alerts.",
  subnet: '10.0.7.0/24',
  hosts: () => [
    {
      ip: SIEM, id: 'siem', name: 'neon-siem', kind: 'server', access: 'login', user: 'blueteam', pass: 'CoffeeFirst!',
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 9.6' }, { port: '514/udp', service: 'syslog', version: 'rsyslog 8 (collector)' }, { port: '5432/tcp', service: 'postgresql', version: 'GuestPortal DB 2' }],
      files: [{ name: 'README', body: ['neon-siem: collects alerts from the gym network.', 'alerts:   /var/log/ids/alerts.log', 'signage:  /var/log/signage/history.log', 'leases:   /var/lib/dhcp/leases.txt', 'portal:   sql table guest_portal (who signed up which device for the guest wifi)'].join('\n') }],
      fs: {
        '/var/log/ids/alerts.log': { content: idsAlerts(), owner: 'siem' },
        '/var/log/signage/history.log': { content: [
          '2026-11-14 18:06 playlist set by user=signage src=10.0.7.88 msg="pay your dues"   (nov incident, closed)',
          `2026-12-02 18:00 playlist set by user=admin src=${KID} msg="LEG DAY IS CANCELLED FOREVER"`,
        ].join('\n'), owner: 'siem' },
        '/var/lib/dhcp/leases.txt': { content: ['10.0.7.12  frontdesk-pc   88:66:5a:0c:7d:20', '10.0.7.21  galaxy-s30     a4:5e:60:11:02:9c', '10.0.7.31  larrys-phone   f0:18:98:44:aa:3e', `${KID}  noob-deck      3c:22:fb:7a:10:01`].join('\n'), owner: 'dhcp' },
        '/etc/signage/defaults.conf': { content: ['# signage-ctl factory accounts', 'signage = (changed after the november incident)', 'admin   = admin    # factory default. TODO: disable'].join('\n'), owner: 'root', perms: '-rw-r--r--' },
      },
      tables: { guest_portal: portalRows() },
      banner: 'neon-siem :: alerts are only useful if someone reads them',
    },
  ],
  caseFiles,
  objectives: [
    { id: 'alerts', text: 'find the attack in the SIEM alerts' },
    { id: 'default', text: 'work out how they actually got in' },
    { id: 'who', text: 'tie the device to a person' },
  ],
  clues: [
    { id: 'alerts', note: `the alerts show a burst of failed signage logins from ${KID}, then a success. somebody guessed.`, match: (e) => used(e.line) && new RegExp(KID.replace(/\./g, '\\.')).test(e.out) && /FAILED|brute/i.test(e.out) },
    { id: 'default', note: 'they got in as admin / admin: a factory default account nobody disabled after november.', match: (e) => /user=admin&pass=admin/.test(e.out) || /admin\s+=\s+admin/.test(e.out) || /login OK user=admin/.test(e.out) },
    { id: 'device', note: `${KID} is a device called noob-deck (mac 3c:22:fb:7a:10:01).`, match: (e) => new RegExp(`${KID.replace(/\./g, '\\.')}\\s+noob-deck`, 'i').test(e.out) },
    { id: 'who', note: 'the guest portal says noob-deck was signed up by kid_kilowatt, 7 minutes before the attack.', match: (e) => /noob-deck/.test(e.out) && /kid_kilowatt/.test(e.out) },
    { id: 'you', note: 'the november playlist change came from 10.0.7.88. that was you. old news, closed case.', match: (e) => /10\.0\.7\.88/.test(e.out) && /pay your dues/.test(e.out) },
  ],
  required: ['alerts', 'default', 'who'],
  suspects: ['kid_kilowatt', 'leglday_larry', 'brad', 'n0body'],
  culprit: 'kid_kilowatt',
  traceInside: 0.35,
  noisy: (line) => (/^crack\b/.test(line) ? 4 : 0),
  payout: 0.4,
  rep: 3,
  hint(found) {
    if (!found.has('alerts')) return 'log into neon-siem (creds in the brief) and grep the IDS alerts for ALERT. who keeps failing?';
    if (!found.has('default')) return 'a lot of failures, then one success. which user worked? check the alert log, the capture, or /etc/signage/.';
    if (!found.has('device')) return 'an IP is a device, not a person. the DHCP leases on the SIEM name the device behind it.';
    if (!found.has('who')) return 'the guest portal table knows who signed each device up: sql "SELECT * FROM guest_portal WHERE device = \'noob-deck\'"';
    return 'device, account, person: all lined up. when you are sure: accuse <name>.';
  },
  winText: [
    'taskforce_dana: kid_kilowatt. 16 years old, "just wanted to see if it worked". it did.',
    'taskforce_dana: no charges. the gym gave him a free month if he helps them test the new setup. you just made a blue teamer.',
    'taskforce_dana: admin/admin is disabled, signage is off the guest wifi, and somebody now actually reads the alerts. good first day.',
  ],
  wrongText: (name) => [
    `you named ${name}. dana checked.`,
    name === 'n0body' ? 'dana: "you were at the office with me at 6pm. nice try, very funny."' : name === 'leglday_larry' ? 'larry only joined the guest wifi at 18:03. the TVs changed at 18:00. he was in the parking lot yelling about his refund.' : `${name} has an alibi and a lawyer named "my mom".`,
    'the real kid saw the gym asking questions, factory-reset the laptop and stopped coming in. case cold.',
  ],
  burnText: [
    "!!! the kid saw the SIEM box poking at the guest network and got spooked.",
    'he factory-reset noob-deck and cancelled his membership. no device, no case.',
  ],
  debrief({ found, win, accused }) {
    const items = [
      { topic: 'Detection', whatHappened: found.has('alerts') ? 'the SIEM caught 9 failed logins in 31 seconds and flagged it as brute force. it was all there, nobody had read it.' : 'the alerts were in the SIEM the whole time. you did not get to them.', realWorld: 'alerts only help if someone triages them. tune them, route the loud ones to a person, and review the rest daily.', good: found.has('alerts') },
      { topic: 'Default credentials', whatHappened: found.has('default') ? 'the way in was admin / admin, a factory account nobody disabled after the first incident.' : 'you never found how they got in.', realWorld: 'change or disable every default account on new gear (Security+: secure baselines, hardening). one leftover account undoes every other fix.', good: found.has('default') },
      { topic: 'Segmentation', whatHappened: 'the signage box was still reachable from the guest wifi. same hole as november.', realWorld: 'put management interfaces on their own VLAN. guests should reach the internet and nothing else.', good: false },
      { topic: 'Attribution', whatHappened: accused === 'kid_kilowatt' ? 'you went IP -> device (DHCP lease) -> person (guest portal) before naming anyone.' : 'you named someone before the device and the person lined up.', realWorld: 'an IP is a device, a device is not a person. chain your evidence: logs, leases, sign-ups, and timestamps.', good: accused === 'kid_kilowatt' && found.has('device') },
      { topic: 'Both sides', whatHappened: found.has('you') ? 'you found your own november intrusion in the history log. the defenders saw you too.' : 'the history log still has your november entry in it, from 10.0.7.88.', realWorld: 'every attack leaves records somewhere. that is why logging off-box matters, for attackers and defenders alike.', good: true },
    ];
    if (!win && !accused) items.push({ topic: 'Quiet investigations', whatHappened: 'the kid noticed the gym was onto him and wiped the evidence.', realWorld: 'preserve evidence first (copy logs, image the device) before the suspect knows you are looking.', good: false });
    return items;
  },
};
