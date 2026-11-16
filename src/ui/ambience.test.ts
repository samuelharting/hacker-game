import { describe, expect, it } from 'vitest';
import { ambienceMix } from './ambience';

const st = (o: Partial<{ trace: number; jobPhase: string; activeJobId: string | null }> = {}) =>
  ({ trace: 0, jobPhase: 'idle', activeJobId: null, flags: {}, ...o }) as Parameters<typeof ambienceMix>[1];

describe('ambience mix', () => {
  it('den: rain + room tone, quiet hum; the CRT hum rises when zoomed in', () => {
    const room = ambienceMix('room', st());
    expect(room.rain).toBeGreaterThan(0.4);
    expect(room.room).toBeGreaterThan(0.4);
    const focus = ambienceMix('focus', st());
    expect(focus.hum).toBeGreaterThan(room.hum * 3);
    expect(ambienceMix('zoom-in', st()).hum).toBe(focus.hum);
    expect(focus.gym + focus.garage + focus.tension).toBe(0);
  });

  it('on site: gym hum for the gym, drips for the garage, den bed off', () => {
    const gym = ambienceMix('gym', st({ activeJobId: 'neon-gym', jobPhase: 'recon' }));
    expect(gym).toMatchObject({ gym: 1, garage: 0, room: 0, hum: 0 });
    const garage = ambienceMix('gym', st({ activeJobId: 'parking-garage', jobPhase: 'inside' }));
    expect(garage).toMatchObject({ gym: 0, garage: 1, room: 0, hum: 0 });
  });

  it('tension fades in above 60% trace while the job is live, never after a burn or payout', () => {
    expect(ambienceMix('room', st({ trace: 60, jobPhase: 'inside' })).tension).toBe(0);
    expect(ambienceMix('room', st({ trace: 80, jobPhase: 'inside' })).tension).toBeCloseTo(0.5);
    expect(ambienceMix('focus', st({ trace: 100, jobPhase: 'inside' })).tension).toBe(1);
    expect(ambienceMix('room', st({ trace: 100, jobPhase: 'burned' })).tension).toBe(0);
    expect(ambienceMix('room', st({ trace: 90, jobPhase: 'paid' })).tension).toBe(0);
  });
});
