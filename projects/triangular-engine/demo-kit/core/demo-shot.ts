/** A host's prediction for one angle. Use the same time grid for every candidate. */
export interface IDemoShot<T extends string> {
  /** Stable identifier used to hold the active view across frames. */
  readonly angle: T;
  /** One row per subject. Clear fractions in [0, 1] now and at equal future simulation intervals. */
  readonly visibility: readonly (readonly number[])[];
  /** Higher is better. Hosts can favour subject size, separation and lead room. */
  readonly composition: number;
}

/**
 * Prefer sustained visibility over composition. Hold a usable current view
 * through a short obstruction. On a switch, prefer smaller dips, then better
 * composition, then input order. Exclude clipped candidates before calling.
 *
 * Set persistence to the number of consecutive affected samples needed to
 * change shots. Four samples 200 ms apart span 600 ms. With persistence one
 * even a single dip counts. Supply at least that many samples per angle.
 */
export function chooseDemoShot<T extends string>(
  shots: readonly [IDemoShot<T>, ...IDemoShot<T>[]],
  current: T | undefined,
  persistence: number,
): T {
  const subjects = shots[0].visibility.length;
  const count = shots[0].visibility[0]?.length ?? 0;
  if (!Number.isInteger(persistence) || persistence < 1 || persistence > count) {
    throw new RangeError('Shot persistence must be between one and the sample count');
  }
  function rank(shot: IDemoShot<T>) {
    if (shot.visibility.length !== subjects || !Number.isFinite(shot.composition)) {
      throw new RangeError('Shots need equal subject counts and finite composition scores');
    }
    let sustained = 1;
    let worst = 1;
    // A fast object can pass several actors without lingering on any one.
    for (const samples of shot.visibility) {
      if (samples.length !== count) throw new RangeError('Shots need equal sample counts');
      for (let i = 0; i < count; i++) {
        const sample = samples[i];
        if (!(sample >= 0 && sample <= 1)) throw new RangeError('Visibility must be between zero and one');
        worst = Math.min(worst, sample);
        if (i + 1 < persistence) continue;
        // The clearest sample in a window limits the severity of continuous cover.
        let clearest = sample;
        for (let j = 1; j < persistence && clearest < 1; j++) {
          clearest = Math.max(clearest, samples[i - j]);
        }
        sustained = Math.min(sustained, clearest);
      }
    }
    return { ...shot, sustained, worst };
  }

  const candidates = shots.map(rank);
  const best = candidates.reduce((a, b) => {
    if (a.sustained !== b.sustained) return a.sustained > b.sustained ? a : b;
    if (a.worst !== b.worst) return a.worst > b.worst ? a : b;
    return a.composition >= b.composition ? a : b;
  });
  const active = candidates.find(shot => shot.angle === current);
  // Require a material gain when none of the alternatives is clear.
  if (active && (active.sustained === best.sustained ||
      (best.sustained < 1 && best.sustained - active.sustained < 0.2))) return active.angle;
  return best.angle;
}
