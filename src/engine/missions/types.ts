// Investigation missions (story jobs after the gym). The client owns or is the
// victim of a fictional system; the player digs through in-memory evidence
// with the toolkit, then names the culprit. Trace = the culprit noticing you.
import type { DebriefItem, ForumPost } from '../../contract';
import type { Host } from '../world';
import type { VFS } from '../shell';

/** What a clue matcher gets to look at after every command (or viewer action). */
export interface ClueEvent {
  line: string; // the command as typed ('' for viewer clicks)
  out: string; // what it printed (or the packet payloads the player looked at)
  host: string | null; // host id the player is on (null = relay)
  ok: boolean;
}

export interface Clue {
  id: string;
  /** shown in the terminal + case notes the moment it's found */
  note: string;
  match(e: ClueEvent): boolean;
}

export interface Investigation {
  id: string;
  /** finale: a correct accusation opens the ending choice instead of closing the case */
  endings?: boolean;
  /** new game+: only appears on the board after the Flip ending */
  ngPlus?: boolean;
  post: Omit<ForumPost, 'status' | 'id'> & { minRep: number };
  /** terminal lines when you take the job */
  intro: string[];
  ghostIntro: string;
  subnet: string; // shown in scan output
  hosts(): Host[];
  /** case files the client hands over, mounted on your relay under ~/cases/<id>/ */
  caseFiles(): VFS;
  objectives: { id: string; text: string }[];
  clues: Clue[];
  /** clues that must be found before an accusation sticks */
  required: string[];
  suspects: string[]; // lowercase handles you can accuse
  culprit: string;
  traceInside: number; // trace per second while connected to their boxes
  /** extra trace when certain commands run (the culprit is watching some things) */
  noisy?: (line: string, host: string | null) => number;
  payout: number;
  rep: number;
  /** ghost hint for the current progress */
  hint(found: Set<string>): string;
  winText: string[];
  wrongText: (name: string) => string[];
  burnText: string[];
  debrief(r: { found: Set<string>; win: boolean; accused: string | null; ghostSlips: number; caughtSlips: number; trace: number }): DebriefItem[];
}
