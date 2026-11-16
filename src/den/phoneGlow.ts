/** Seconds the phone screen glows when a new DM lands. */
export const DM_GLOW_T = 1.4;
/** Halo opacity for the DM glow, given the seconds left: a quick 0.15 s rise, then a fade to 0. */
export function dmGlow(left: number, dur = DM_GLOW_T): number {
  if (!(left > 0)) return 0;
  const k = Math.min(1, left / dur);
  const rise = Math.min(1, (dur - left) / 0.15);
  return 0.9 * rise * k;
}
