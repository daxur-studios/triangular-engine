import type { TestSuite } from 'triangular-engine/testing';

export interface MorphCase {
  seed: number;
  pose: 'Quay';
  rings: boolean;
  water: 'Fresh' | 'Off';
  trees: boolean;
  town: boolean;
  clouds: boolean;
  grid: boolean;
}

/** Same flight with land alone, then with the bay water, town and forest layers. */
export const morphSuites: readonly TestSuite<MorphCase>[] = [{
  id: 'bay-morph', version: 1, title: 'Caldera Bay · globe to map and back',
  purpose: 'performance', requiresVisualReview: true,
  scenarios: [false, true].flatMap(combined => [false, true].map(rings => ({
    id: (combined ? 'bay-' : 'land-') + (rings ? 'rings' : 'tree'),
    label: (combined ? 'Bay' : 'Land') + (rings ? ' · clipmap' : ' · quadtree'),
    settings: {
      seed: 3, pose: 'Quay' as const, rings, water: combined ? 'Fresh' as const : 'Off' as const,
      trees: combined, town: combined, clouds: false, grid: false,
    },
    warmupMs: 1200, durationMs: 5000,
    budgets: rings ? { landCpu: { median: 0.5 } } : undefined,
  }))),
}];
