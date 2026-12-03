// Full campaign: new game -> every contract in unlock order -> finale ending.
// No rep or wallet hacks: the board's unlock gates have to work on their own.
import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { BIO_B64, SCAM_WALLET, SHARED_HASH } from './missions/moonDaddy';
import { SOURCE_AUTH } from './missions/deadAir';
import { GARAGE_NOTES } from './missions/garage';
import { FRAME_HASH } from './missions/whoSetYouUp';

type E = ReturnType<typeof createEngine>;
const term = (e: E, ...lines: string[]) => lines.forEach((input) => e.dispatch({ type: 'term', input }));
const status = (e: E, id: string) => e.getState().forum.find((p) => p.id === id)!.status;
const take = (e: E, id: string) => {
  expect(status(e, id), `${id} should be open at rep ${e.getState().rep}`).toBe('open');
  e.dispatch({ type: 'takeJob', id });
  expect(e.getState().activeJobId).toBe(id);
};
const paid = (e: E) => expect(e.getState().jobPhase).toBe('paid');

describe('full campaign', () => {
  it('new game to the expose ending, in order, without hacks', () => {
    const e = createEngine();
    expect(e.getState().forum.filter((p) => p.status === 'open').map((p) => p.id)).toEqual(['neon-gym']);

    take(e, 'neon-gym');
    term(e, 'scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "pay your dues"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect');
    paid(e);

    take(e, 'arcade-kingpin');
    term(e, 'grep KNG cases/arcade-kingpin/scores.log', 'connect palace-office', 'login carla Muncher4Life', `sql "SELECT * FROM scores WHERE initials = 'KNG'"`, "grep KNG /var/log/leaderboard/admin-api.log | head -n 1 | awk '{print $6}' | cut -d= -f2 | base64 -d", 'accuse kev');
    paid(e);

    take(e, 'moondaddy');
    term(e, 'cd cases/moondaddy', `echo ${BIO_B64} | base64 -d`, `grep ${SCAM_WALLET} profiles.txt`, 'connect undercity-mod', 'login modbot BanHammer!', `sql "SELECT handle, last_ip FROM users WHERE pw_hash = '${SHARED_HASH}'"`, 'sudo -i', 'cat /root/flag.txt', 'disconnect', `crack ${SHARED_HASH} crypto-words.txt`, 'accuse grandpa_gains');
    paid(e);

    take(e, 'dead-air');
    term(e, 'pcap read cases/dead-air/midnight.pcap');
    const rogue = e.getState().pcap!.packets.find((p) => /Polka Uprising/.test(p.info) && /SOURCE/.test(p.info))!;
    e.dispatch({ type: 'pcap', op: 'follow', value: rogue.stream });
    term(e, `echo ${SOURCE_AUTH} | base64 -d`, 'connect kzap-automation', 'login static NightOwl99', 'grep hex /srv/playout/backup/streamcast.conf.bak | cut -d= -f2 | xxd -r -p', 'grep 10.99.1.77 /var/log/auth.log', 'exploit CVE-2024-6387', 'cat /root/flag.txt', 'accuse ivy');
    paid(e);

    take(e, 'festival-glitch');
    term(e, 'scan', 'gobuster dir -u http://10.13.5.20:8080/ -w wordlists/common.txt', 'curl -s -u admin:admin http://10.13.5.20:8080/admin', 'curl -s -u admin:admin -d "scene=DROP" http://10.13.5.20:8080/api/scene', 'curl -s http://10.13.5.21/', 'ssh root@10.13.5.20', 'root', 'cat /root/flag.txt', 'accuse paul');
    paid(e);

    take(e, 'parking-garage');
    e.dispatch({ type: 'garage', event: 'start' });
    for (const n of GARAGE_NOTES) e.dispatch({ type: 'garage', event: 'note', value: n.id });
    e.dispatch({ type: 'garage', event: 'code', value: '3629' });
    e.dispatch({ type: 'garage', event: 'leave' });
    paid(e);

    take(e, 'who-set-you-up');
    term(e, 'grep legday cases/who-set-you-up/relay-auth.log', 'pcap read cases/who-set-you-up/busstop.pcap');
    const up = e.getState().pcap!.packets.find((p) => /playlist/.test(p.info))!;
    e.dispatch({ type: 'pcap', op: 'follow', value: up.stream });
    term(e, `crack ${FRAME_HASH} wordlists/board-handles.txt`, 'connect board-db', 'login mod_ro readonly42', `sql "SELECT * FROM payments WHERE to_handle = 'task_force_tipline'"`, 'sudo -i', 'cat /root/flag.txt', 'accuse leglday_larry', 'expose');
    const s = e.getState();
    expect(s.ending).toBe('expose');
    paid(e);
    expect(s.forum.every((p) => p.status === 'done')).toBe(true);
    expect(s.rep).toBeGreaterThanOrEqual(20);
  });
});
