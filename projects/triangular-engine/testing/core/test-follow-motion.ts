/** One completed render. Supply CSS pixel offsets from the expected screen
 * position and increasing path progress in a stable coordinate system. */
export interface FollowMotionSample {
  x: number;
  y: number;
  travel: number;
}

/** Analyse a continuous forward drive with a locked follow camera.
 * Drift is relative to frame zero. A reversal is a pair of successive
 * screen displacements with opposing components above the noise floor.
 * Report metrics only. The caller owns the tolerances and warm-up window. */
export function measureFollowMotion(samples: readonly FollowMotionSample[], noisePx = 0.5) {
  if (samples.length < 3 || !Number.isFinite(noisePx) || noisePx < 0) {
    throw new RangeError('Expected at least three frames and a non-negative pixel threshold');
  }
  const first = samples[0];
  let jitterPx = 0, peakFrame = 0, reversals = 0, stalls = 0, backwards = 0;
  let lastDx = 0, lastDy = 0;
  for (let i = 0; i < samples.length; i++) {
    const { x, y, travel } = samples[i];
    if (![x, y, travel].every(Number.isFinite)) throw new RangeError('Invalid motion sample at frame ' + i);
    const drift = Math.hypot(x - first.x, y - first.y);
    if (drift > jitterPx) {
      jitterPx = drift;
      peakFrame = i;
    }
    if (!i) continue;
    const prev = samples[i - 1];
    const dx = x - prev.x, dy = y - prev.y;
    if (dx * lastDx + dy * lastDy < -noisePx * noisePx) reversals++;
    if (travel === prev.travel) stalls++;
    if (travel < prev.travel) backwards++;
    lastDx = dx;
    lastDy = dy;
  }
  return { frames: samples.length, travel: samples[samples.length - 1].travel - first.travel,
    jitterPx, peakFrame, reversals, stalls, backwards };
}
