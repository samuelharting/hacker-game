/** How far up from the bottom edge the den's hint bar reaches (px, plus a gap), or 0 when it isn't shown.
 *  The tutorial banner sits at least this high, so the two never overlap however the bar wraps. */
export function hintClearance(rect: { top: number; height: number }, viewHeight: number, gap = 10): number {
  if (!(rect.height > 0)) return 0;
  return Math.max(0, Math.ceil(viewHeight - rect.top + gap));
}
