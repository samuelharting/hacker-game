import { describe, expect, it } from 'vitest';
import { aiAllowed, createEngine } from './engine';
import { parseSave, toSave } from './save';
import { runPipeline } from './shell';
import { INVESTIGATIONS } from './missions';
import { BIO_B64, SCAM_WALLET, SHARED_HASH } from './missions/moonDaddy';
import { SOURCE_AUTH } from './missions/deadAir';
import { FRAME_HASH } from './missions/whoSetYouUp';
import { GARAGE_NOTES } from './missions/garage';

type E = ReturnType<typeof createEngine>;
const term = (e: E, ...inputs: string[]) => inputs.forEach((input) => e.dispatch({ type: 'term', input }));
const output = (e: E) => e.getState().terminal.at(-1)!;
const gymReady = () => {
  const e = createEngine();
  e.dispatch({ type: 'takeJob', id: 'neon-gym' });
  term(e, 'scan', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup');
  return e;
};
const arcade = () => {
  const e = createEngine();
  const save = toSave(e.getState());
  save.rep = 5;
  save.forum['neon-gym'] = 'done';
  e.dispatch({ type: 'load', save });
  e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
  return e;
};
const resume = (e: E) => {
  const save = parseSave(JSON.stringify(toSave(e.getState(), 0, e.jobSnapshot())))!;
  expect(save).not.toBeNull();
  const next = createEngine();
  next.dispatch({ type: 'load', save });
  return next;
};
const startCase = (id: string) => {
  const e = createEngine();
  const save = toSave(e.getState());
  const order = Object.keys(save.forum);
  save.rep = 30;
  for (const prior of order.slice(0, order.indexOf(id))) save.forum[prior] = 'done';
  if (id === 'blue-gym') {
    save.ending = 'flip';
    for (const prior of order) save.forum[prior] = 'done';
  }
  e.dispatch({ type: 'load', save });
  e.dispatch({ type: 'takeJob', id });
  expect(e.getState().activeJobId).toBe(id);
  return e;
};

describe('bug hunt: trace boundary', () => {
  it('burns instead of paying when disconnect itself reaches exactly 100', () => {
    const e = gymReady();
    const { xmr, rep } = e.getState();
    e.getState().trace = 99.4;
    term(e, 'disconnect');
    expect(e.getState().trace).toBe(100);
    expect(e.getState().jobPhase).toBe('burned');
    expect(e.getState().xmr).toBe(xmr);
    expect(e.getState().rep).toBe(rep);
  });

  it('burns between ghost commands before a later disconnect can pay', () => {
    const e = gymReady();
    const { xmr } = e.getState();
    e.getState().trace = 91.4;
    e.dispatch({ type: 'ghostAI', say: 'checking', why: '', tokens: 0, commands: ['login signage wrong', 'disconnect'] });
    expect(e.getState().trace).toBe(100);
    expect(e.getState().jobPhase).toBe('burned');
    expect(e.getState().xmr).toBe(xmr);
  });
});

describe('bug hunt: save gates', () => {
  it.each([0, 30])('rechecks old open statuses against current prerequisites at rep %s', (rep) => {
    const e = createEngine();
    const save = toSave(e.getState());
    save.rep = rep;
    save.forum['moondaddy'] = 'open';
    e.dispatch({ type: 'load', save: parseSave(JSON.stringify(save))! });
    expect(e.getState().forum.find((p) => p.id === 'moondaddy')!.status).toBe('locked');
    e.dispatch({ type: 'takeJob', id: 'moondaddy' });
    expect(e.getState().activeJobId).toBeNull();
  });
});

describe('bug hunt: toolkit input', () => {
  it.each(['echo hi |', '| echo hi', 'echo hi || wc -l', 'echo "unterminated', "echo 'unterminated"])(
    'rejects malformed syntax before executing: %s', (input) => {
      const e = createEngine();
      term(e, input);
      expect(output(e).kind).toBe('err');
      expect(runPipeline(input, { fs: e._internal().relay, cwd: '/home/n0body' }).ok).toBe(false);
      expect(aiAllowed(input)).toBe(false);
    },
  );

  it.each(['ls -z', 'grep -z password wordlists/rockyou-lite.txt', 'sort -z wordlists/rockyou-lite.txt', 'head -z wordlists/rockyou-lite.txt', 'echo hi | wc -z', 'echo aGk= | base64 -z'])(
    'rejects unknown flags: %s', (input) => {
      const e = createEngine();
      term(e, input);
      expect(output(e).kind).toBe('err');
      expect(output(e).text).toMatch(/option/i);
    },
  );

  it('tail -n 0 returns zero lines', () => {
    const e = createEngine();
    term(e, 'echo hello | tail -n 0 | wc -l');
    expect(output(e).text).toBe('0');
  });

  it.each(['head -n nope', 'tail -n -1', 'strings -n -1', 'strings -n 1e999', 'head -n'])(
    'reports invalid counts without throwing: %s', (input) => {
      const e = createEngine();
      expect(() => term(e, `echo hello | ${input}`)).not.toThrow();
      expect(output(e).kind).toBe('err');
    },
  );

  it.each(['toString', 'constructor', '__proto__'])('SQL treats inherited property %s as a missing table', (name) => {
    const e = arcade();
    term(e, 'connect palace-office', 'login carla Muncher4Life');
    expect(() => term(e, `sql "SELECT * FROM ${name}"`)).not.toThrow();
    expect(output(e).kind).toBe('err');
    expect(output(e).text).toContain('no such table');
  });

  it('handles a very long quoted multiline argument without overflowing the output stack', () => {
    const e = createEngine();
    expect(() => term(e, `echo "${'line\n'.repeat(150_000)}"`)).not.toThrow();
    expect(e.getState().terminal.length).toBeLessThanOrEqual(400);
  });
});

describe('bug hunt: evidence', () => {
  it.each(['cat "kev:arcadeking!"', 'accuse kev:arcadeking!'])(
    'an error containing a clue is not evidence: %s', (input) => {
      const e = arcade();
      term(e, input);
      expect(e._internal().found.has('who')).toBe(false);
      expect(output(e).kind).toBe('err');
    },
  );

  it.each(INVESTIGATIONS.map((m) => [m.id, m.culprit] as const))(
    '%s refuses missing, partial and unknown names without inventing evidence', (id, culprit) => {
      const e = startCase(id);
      const { xmr, rep } = e.getState();
      for (const name of ['', culprit.slice(0, -1), 'nobody_on_the_list']) {
        term(e, `accuse ${name}`, 'evidence');
        expect(e._internal().found.size).toBe(0);
        expect(e._internal().accused).toBeNull();
        expect(e.getState().jobPhase).toBe('briefed');
      }
      term(e, `accuse @${culprit.toUpperCase()}`);
      expect(output(e).text).toContain('evidence missing');
      expect(e.getState().trace).toBe(6);
      expect(e.getState().xmr).toBe(xmr);
      expect(e.getState().rep).toBe(rep);
    },
  );
});

describe('bug hunt: ghost boundary', () => {
  it.each([
    'reset', 'buy relay', 'tv set nope', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'accuse kev', 'eval reset',
    'cat wordlists/rockyou-lite.txt | reset', 'scan | reset', 'crack signage-ctl',
    '"reset"', '$(reset)', 'echo okay | crack signage-ctl',
    'status; reset', 'status && reset', 'status\nreset', 'echo "reset | buy relay"',
  ])('never executes restricted verbs through %s', (command) => {
    const e = gymReady();
    const { xmr, rep } = e.getState();
    e.dispatch({ type: 'ghostAI', say: 'test', why: '', tokens: 0, commands: [command] });
    expect(e.getState().activeJobId).toBe('neon-gym');
    expect(e.getState().jobPhase).toBe('inside');
    expect(e.getState().xmr).toBe(xmr);
    expect(e.getState().rep).toBe(rep);
    expect(e.getState().upgrades).toEqual([]);
    expect(e._internal().tvMsg).toBe('hi');
    expect(e._internal().usedCrack).toBe(false);
    // re-authenticating writes a fresh log line, so the clean state is gone again
    expect(e._internal().logsWiped).toBe(command !== 'login admin admin');
  });
});

describe('bug hunt: save compatibility and mission resume', () => {
  it('empty input and a failed pipe leave the relay usable', () => {
    const e = createEngine();
    const before = e.getState().terminal.length;
    term(e, '', '   \n\t');
    expect(e.getState().terminal.length).toBe(before);
    term(e, 'cat missing | cd /');
    expect(output(e).kind).toBe('err');
    term(e, 'pwd', 'echo "a | b"');
    expect(e.getState().terminal.at(-3)!.text).toBe('/home/n0body');
    expect(output(e).text).toBe('a | b');
  });

  it('retains campaign progress when an old or corrupt job cannot resume', () => {
    const e = arcade();
    const save = toSave(e.getState(), 0, e.jobSnapshot());
    for (const job of [undefined, null, { ...save.job, phase: 'obsolete' }, { ...save.job, trace: 'broken' }]) {
      const parsed = parseSave(JSON.stringify({ ...save, job }))!;
      expect(parsed).not.toBeNull();
      expect(parsed.job).toBeNull();
      const next = createEngine();
      next.dispatch({ type: 'load', save: parsed });
      expect(next.getState().rep).toBe(save.rep);
      expect(next.getState().forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open');
      expect(next.getState().activeJobId).toBeNull();
    }
    for (const raw of ['{bad', 'null', '[]', JSON.stringify({ ...save, v: 0 }), JSON.stringify({ ...save, v: 999 })]) {
      expect(parseSave(raw)).toBeNull();
    }
  });

  it.each([
    ['arcade-kingpin', [
      'grep KNG cases/arcade-kingpin/scores.log', 'connect palace-office', 'login carla Muncher4Life',
      `sql "SELECT * FROM scores WHERE initials = 'KNG'"`,
      "grep KNG /var/log/leaderboard/admin-api.log | head -n 1 | awk '{print $6}' | cut -d= -f2 | base64 -d",
      'accuse kev',
    ]],
    ['moondaddy', [
      'cd cases/moondaddy', `echo ${BIO_B64} | base64 -d`, `grep ${SCAM_WALLET} profiles.txt`,
      'connect undercity-mod', 'login modbot BanHammer!',
      `sql "SELECT handle, last_ip FROM users WHERE pw_hash = '${SHARED_HASH}'"`,
      'disconnect', `crack ${SHARED_HASH} crypto-words.txt`, 'accuse grandpa_gains',
    ]],
    ['dead-air', [
      'pcap follow cases/dead-air/midnight.pcap 3', `echo ${SOURCE_AUTH} | base64 -d`,
      'connect kzap-automation', 'login static NightOwl99',
      'grep hex /srv/playout/backup/streamcast.conf.bak | cut -d= -f2 | xxd -r -p',
      'grep 10.99.1.77 /var/log/auth.log', 'accuse ivy',
    ]],
    ['who-set-you-up', [
      'grep legday cases/who-set-you-up/relay-auth.log', 'pcap follow cases/who-set-you-up/busstop.pcap 1',
      `crack ${FRAME_HASH} wordlists/board-handles.txt`, 'connect board-db', 'login mod_ro readonly42',
      `sql "SELECT * FROM payments WHERE to_handle = 'task_force_tipline'"`, 'accuse leglday_larry', 'flip',
    ]],
    ['blue-gym', [
      'pcap follow cases/blue-gym/guest-wifi.pcap 1', 'connect neon-siem', 'login blueteam CoffeeFirst!',
      'grep ALERT /var/log/ids/alerts.log', `sql "SELECT * FROM guest_portal WHERE device = 'noob-deck'"`,
      'accuse kid_kilowatt',
    ]],
  ] as [string, string[]][])('%s can finish after reloading at every command boundary', (id, commands) => {
    let e = startCase(id);
    const before = e.getState().xmr;
    for (const command of commands) {
      const { trace, rep } = e.getState();
      e = resume(e);
      expect(e.getState().trace).toBe(trace);
      expect(e.getState().rep).toBe(rep);
      term(e, command);
    }
    expect(e.getState().jobPhase).toBe('paid');
    expect(e.getState().xmr).toBeGreaterThan(before);
  });

  it('gym can finish after reloading at every command boundary', () => {
    let e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    for (const command of ['scan', 'connect frontdesk-pc', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set hi', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect']) {
      e = resume(e);
      term(e, command);
    }
    expect(e.getState().jobPhase).toBe('paid');
    expect(e.getState().achievements).toContain('clean');
  });

  it('garage resumes with all notes and the open cage, then pays once on leaving', () => {
    let e = startCase('parking-garage');
    e.dispatch({ type: 'garage', event: 'start' });
    for (const note of GARAGE_NOTES) {
      e.dispatch({ type: 'garage', event: 'note', value: note.id });
      e = resume(e);
    }
    e.dispatch({ type: 'garage', event: 'code', value: '3629' });
    e = resume(e);
    expect(e._internal().garage!.notes.size).toBe(3);
    expect(e.getState().flags.garageOpen).toBe(true);
    const before = e.getState().xmr;
    e.dispatch({ type: 'garage', event: 'start' });
    e.dispatch({ type: 'garage', event: 'leave' });
    const paid = e.getState().xmr;
    expect(paid).toBeGreaterThan(before);
    e.dispatch({ type: 'garage', event: 'leave' });
    expect(e.getState().jobPhase).toBe('paid');
    expect(e.getState().xmr).toBe(paid);
  });
});
