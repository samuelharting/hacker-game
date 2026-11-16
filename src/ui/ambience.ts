// Ambience mix: which background layers play, and how loud (0..1), for where you are.
// Pure so it can be tested; sound.ts turns it into WebAudio gains.
import type { GameState } from '../contract';

export type View = 'room' | 'zoom-in' | 'focus' | 'zoom-out' | 'desktop' | 'gym' | 'intro';
export type Layer = 'rain' | 'room' | 'hum' | 'gym' | 'garage' | 'tension';
export type Mix = Record<Layer, number>;

export const TENSION_FROM = 60;

/** Den: lo-fi rain + room tone. Looking at a CRT: its hum rises. On site: that scene's own bed.
 *  Tension fades in with trace above 60% while you're still in the job (not after a burn or payout). */
export function ambienceMix(view: View, s: Pick<GameState, 'trace' | 'jobPhase' | 'activeJobId' | 'flags'>): Mix {
  const mix: Mix = { rain: 0.55, room: 0.5, hum: 0.15, gym: 0, garage: 0, tension: 0 };
  if (view === 'zoom-in' || view === 'focus') Object.assign(mix, { rain: 0.32, room: 0.4, hum: 0.75 });
  else if (view === 'desktop') Object.assign(mix, { rain: 0.3, room: 0.4, hum: 0.5 });
  else if (view === 'gym') {
    const garage = s.activeJobId === 'parking-garage';
    Object.assign(mix, { rain: garage ? 0.18 : 0.04, room: 0, hum: 0, gym: garage ? 0 : 1, garage: garage ? 1 : 0 });
  }
  const live = s.jobPhase === 'inside' || s.jobPhase === 'exfil' || s.jobPhase === 'recon';
  if (live && s.trace > TENSION_FROM) mix.tension = Math.min(1, (s.trace - TENSION_FROM) / (100 - TENSION_FROM));
  return mix;
}
