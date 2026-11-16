// Mission 6: Parking Garage (on-site 3D). late_night_lena runs the fictional
// Halfmoon Parking garage and hired you for an after-hours physical security
// test: can someone get into the staff cage without the night guard noticing?
// The guard is not told (that's the test). Lesson: physical security.
import type { DebriefItem, ForumPost } from '../../contract';

export const GARAGE_ID = 'parking-garage';
export const CAGE_LEVEL = 3;

export interface GarageNote {
  id: 'pillar' | 'windshield' | 'booth';
  where: string;
  text: string;
  /** the rule this note gives, as a check on a 4-digit code */
  rule(d: number[]): boolean;
}

export const GARAGE_NOTES: GarageNote[] = [
  {
    id: 'pillar',
    where: 'taped to pillar C3',
    text: 'NEW CAGE CODE (dont write it down!!) - all 4 digits different, they add up to 20',
    rule: (d) => new Set(d).size === 4 && d.reduce((a, b) => a + b, 0) === 20,
  },
  {
    id: 'windshield',
    where: 'under a wiper, on the attendant\'s hatchback',
    text: `reminder for the new guy: the code starts with the level the cage is on (level ${CAGE_LEVEL})`,
    rule: (d) => d[0] === CAGE_LEVEL,
  },
  {
    id: 'booth',
    where: 'on the pay booth window, inside',
    text: 'cage: ends in 9. 2nd number is double the 1st. easy!',
    rule: (d) => d[3] === 9 && d[1] === d[0] * 2,
  },
];

export const digitsOf = (code: string): number[] | null => (/^\d{4}$/.test(code) ? [...code].map(Number) : null);

/** Every 4-digit code that fits the notes you've read (all three = exactly one). */
export function codesMatching(notes: GarageNote[] = GARAGE_NOTES): string[] {
  const outp: string[] = [];
  for (let i = 0; i < 10000; i++) {
    const code = String(i).padStart(4, '0');
    const d = digitsOf(code)!;
    if (notes.every((n) => n.rule(d))) outp.push(code);
  }
  return outp;
}

export const GARAGE_CODE = codesMatching()[0];

export function checkCode(code: string): 'open' | 'wrong' | 'invalid' {
  if (!digitsOf(code)) return 'invalid';
  return code === GARAGE_CODE ? 'open' : 'wrong';
}

export const GARAGE_SPOT_TRACE = 34; // suspicion per flashlight catch (balance: the third catch ends it)
export const GARAGE_WRONG_TRACE = 12; // the keypad beeps loudly on a wrong code (a failed login is 8)

export const garagePost: Omit<ForumPost, 'status' | 'id'> & { minRep: number } = {
  handle: 'late_night_lena',
  title: 'halfmoon parking // test my night guard (on site)',
  body: [
    'i manage halfmoon parking, 3 levels, one night guard (dale). i think our "secure" staff cage is not secure.',
    'come in after hours, get into the cage on level 3 without dale catching you. dale does not know. that is the point.',
    'i signed the paperwork, you have my letter if anyone asks. no breaking anything. just prove it.',
    '0.9 XMR. bring a flashlight. actually dont, dale has one.',
  ].join('\n'),
  payoutXmr: 0.9,
  difficulty: 3,
  minRep: 11, // one under the guaranteed rep so the gate never sits razor-thin
  after: ['dead-air'], // story order
};

export const GARAGE_PAYOUT = 0.9;
export const GARAGE_REP = 3;

export function garageDebrief(r: { notes: Set<string>; opened: boolean; spotted: number; wrong: number; win: boolean }): DebriefItem[] {
  const items: DebriefItem[] = [
    { topic: 'Written-down codes', whatHappened: `you found ${r.notes.size}/3 notes about the cage code. each one alone was useless, together they gave it away.`, realWorld: 'never write access codes down, even "in pieces". hints add up. rotate codes when staff change.', good: r.notes.size === 3 },
    { topic: 'Guard patrols', whatHappened: r.spotted ? `dale's flashlight caught you ${r.spotted}x.` : 'you timed dale\'s patrol and never got lit up.', realWorld: 'predictable patrol loops are easy to time. vary routes and timing, and add cameras on the blind spots.', good: r.spotted === 0 },
    { topic: 'Keypad locks', whatHappened: r.opened ? (r.wrong ? `the cage opened after ${r.wrong} wrong tr${r.wrong > 1 ? 'ies' : 'y'}, and nobody was alerted.` : 'the cage opened first try.') : 'you never got the cage open.', realWorld: 'keypads should lock out and alert after a few wrong codes. badges + PIN beat a shared code.', good: r.opened && r.wrong === 0 },
    { topic: 'Authorization', whatHappened: 'you had lena\'s signed letter. that is what makes this a test, not a break-in.', realWorld: 'real physical tests always carry a signed authorization letter and a scope.', good: true },
  ];
  if (!r.win) items.push({ topic: 'Stay out of the light', whatHappened: 'dale spotted you too many times and called it in. test failed.', realWorld: 'a good guard who escalates is the control working. that part is a win for lena.', good: false });
  return items;
}
