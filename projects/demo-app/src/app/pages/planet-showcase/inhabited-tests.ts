import type { EngineService } from 'triangular-engine';
import type { TestContext, TestObservation, TestSuite } from 'triangular-engine/testing';

export interface Flight {
  seed: number;
  rings: boolean;
  frames: number;
  crossing: number;
  clouds: false;
  water: 'Fresh';
}

export function flightSuites(seed: number): readonly TestSuite<Flight>[] {
  return [
    {
      id: 'inhabited-' + seed,
      version: 1,
      title: 'Inhabited globe · seed ' + seed,
      purpose: 'performance',
      requiresVisualReview: false,
      scenarios: [false, true].map((rings) => ({
        id: rings ? 'clipmap' : 'quadtree',
        label: rings ? 'Clipmap' : 'Quadtree',
        settings: { seed, rings, frames: 720, crossing: 0, clouds: false, water: 'Fresh' },
        warmupMs: 1000,
        durationMs: 12000,
      })),
    },
  ];
}

// Two identical orbit → bridge → orbit passes. Drive by render count, even if frames stall.
export const flightZoom = (step: number) => 0.5 + 0.5 * Math.cos((2 * Math.PI * step) / 360);

interface FlightHost {
  engine: EngineService;
  seek(t: number): void;
  selection(): number;
  visible(): boolean;
  error(): string;
  timingError(): string;
}

/** Measure a fixed number of complete renders. Never include a partial frame or the warm-up. */
export async function measureFlight(host: FlightHost, frames: number, context: TestContext): Promise<TestObservation> {
  const { engine } = host;
  const sampler = engine.fpsController.frameSampler;
  if (sampler.isActive) throw Error('Frame sampler in use');
  context.signal.throwIfAborted();
  const wall: number[] = [],
    selection: number[] = [],
    cpu: number[] = [],
    wait: number[] = [];
  let last = 0,
    tick = 0,
    missing = 0,
    over = 0,
    worst = 0;
  const ticks = engine.tick$.subscribe(() => (tick = performance.now()));
  sampler.start();
  const renders = engine.renderComplete$.subscribe(({ renderedAt }) => {
    if (context.signal.aborted || wall.length >= frames) return;
    if (last && tick >= last) {
      const gap = renderedAt - last;
      wall.push(gap);
      cpu.push(renderedAt - tick);
      wait.push(tick - last);
      selection.push(host.selection());
      if (gap > 1000 / 60) over++;
      if (gap > wall[worst]) worst = wall.length - 1;
      if (!host.visible()) missing++;
    }
    last = renderedAt;
    if (wall.length < frames) host.seek(flightZoom(wall.length + 1));
  });
  let summary;
  try {
    while (wall.length < frames) {
      if (host.error()) throw Error(host.error());
      await context.wait(20);
    }
  } finally {
    renders.unsubscribe();
    ticks.unsubscribe();
    summary = sampler.stop();
  }
  const validGpu =
    !host.timingError() &&
    summary.gpuMedianMs !== null &&
    summary.gpuSamples > 0 &&
    summary.gpuPasses?.selfTest?.passed;
  return {
    metrics: [
      { name: 'frameGap', unit: 'ms', source: 'Completed render intervals', samples: wall },
      { name: 'tickToRender', unit: 'ms', source: 'Engine tick to render submission', samples: cpu },
      {
        name: 'betweenTicks',
        unit: 'ms',
        source: 'Previous render completion to next tick including camera update',
        samples: wait,
      },
      { name: 'landCpu', unit: 'ms', source: 'Land selection and upload', samples: selection },
      { name: 'overBudget', unit: 'frames', source: 'Intervals over 16.67 ms', samples: [over] },
      { name: 'worstGap', unit: 'ms', source: 'Longest completed render interval', samples: [wall[worst]] },
      ...(validGpu
        ? [
            {
              name: 'gpuMedian',
              unit: 'ms',
              source: 'Engine GPU frame sampler median',
              samples: [summary.gpuMedianMs!],
            },
          ]
        : []),
    ],
    checks: [
      { name: 'Completed both zooms', passed: wall.length === frames },
      { name: 'Populated land and requested selector visible throughout', passed: !missing },
    ],
    details: {
      frames,
      over,
      missing,
      worst,
      cpuAtWorst: cpu[worst],
      landAtWorst: selection[worst],
      betweenAtWorst: wait[worst],
      gpuSamples: summary.gpuSamples,
      verdict: summary.verdict,
    },
    validityIssues: [
      ...summary.invalidReasons,
      ...(validGpu ? [] : [host.timingError() || 'No verified GPU timestamps']),
    ],
    limitations: [
      'Headless intervals measure render callbacks, not displayed frames. Navigation is measured separately.',
    ],
  };
}
