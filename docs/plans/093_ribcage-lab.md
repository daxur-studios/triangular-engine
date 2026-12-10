---
type: Plan
title: "Ribcage lab: consumer-side rocket filming"
description: "A demo page runs the ribcage physics library and films its rockets with the demo kit, tested from the consumer side."
timestamp: 2026-12-10T00:00:00Z
tags: [engineering-records, demo-kit, ribcage, scene-tests]
record: /docs/engineering-records/093_ribcage-lab.md
map_schema: 1
document_id: plan-093
initiative_id: "ribcage-lab"
performance: []
---

# Plan 093: Ribcage lab: consumer-side rocket filming

Status: **in progress**. Evidence and decisions: [ER 093](/docs/engineering-records/093_ribcage-lab.md).

<!-- tri:scope -->

## Intended outcome

Triangular engine is the main consumer of the ribcage node-beam physics library. A `ribcage-lab` demo page loads a
ribcage rocket scene (the two-stage flight first), steps it, draws it with `ribcage/three`, and reports the craft each
frame as an `IDemoSubject` so `DemoKit` drives a chase or side camera that keeps the rocket framed. A Playwright scene
spec asserts through the page's `window.ribcageLab.screenBox()` (all eight corners of the framed craft's bounds,
projected) that the rocket is in front of the camera, wholly inside the canvas, above a minimum on-screen size and
actually drawn (pixels inside its box differ from the sky) at fixed sim steps through lift-off, staging, coast and
burnout. A narrated demo video shows it.
Friction met while consuming ribcage's API is recorded in ER 093 and fed back to ribcage.

Constraints: ribcage is consumed as the `@daxur-studios/ribcage` package from the npm registry (no local
archive or machine path). Out of scope: changing ribcage itself, the tall-rocket scene if ribcage does not
export it, and gameplay controls.

## Phases and acceptance

- **link-and-page** — ribcage is consumable from the demo app and `/ribcage-lab` runs the two-stage flight with a DemoKit camera. Acceptance: the served demo builds with no errors and the page shows the rocket lifting off, staging and coasting with telemetry (fuel per tank, altitude, speed).
- **scene-spec** — A Playwright spec steps the sim to fixed steps and checks the craft through `window.ribcageLab.screenBox()`. Acceptance: at each checkpoint the craft's projected box is in front of the camera, inside the canvas, above the minimum size and not blank; a control case with the follow camera off fails the same guard; the spec passes against the served demo.
- **video** — A narrated demo video under `artifacts/videos/ribcage-lab/` (local only). Acceptance: ffprobe shows an audio stream and volumedetect shows it is not silent.
- **friction-notes** — ER 093 lists what was missing or awkward as a ribcage consumer. Acceptance: the notes name concrete API gaps (subject reporting, following vessels after staging, scene exports).
- **npm-package** — ribcage is published to npm and installed here like any other package. The unscoped name `ribcage` belongs to an unrelated package, so the target is `@daxur-studios/ribcage`. Acceptance: `package.json` depends on a registry version, the imports, tsconfig and `angular.json` wasm asset use the published name, the `ribcage-*.tgz` archive is gone, and the served demo and scene spec pass.

## Relationships

- related-to: [Plan 092](/docs/plans/092_agent-tools-bridge.md)
<!-- /tri:scope -->

## Current phase status

| Phase          | State   |
| -------------- | ------- |
| link-and-page  | done    |
| scene-spec     | done    |
| video          | planned |
| friction-notes | done    |
| npm-package    | done    |

<!-- tri:review version="1" scope-hash="20977c374f46d9054042b3c0e0003de000e271500aecc5b989c2393981bd0c0e" reviewed="2026-12-10" reviewer="agent" -->
<!-- tri:item id="Q1" kind="intent" applies-to="link-and-page" blocks="link-and-page" state="resolved" -->

- [x] ribcage enters the demo app as a `file:ignore/packages/ribcage-<version>.tgz` dev dependency, like the other local packages.
  - Why it matters: the page imports `ribcage` statically, so without a dependency entry the shared demo build fails; a symlink would also load a second copy of `three`.
  - Next action: none; superseded by the registry dependency from the `npm-package` phase.
  - Resolution: approved by the owner on 2026-12-10; installed with `--legacy-peer-deps` (see ER 093).
    <!-- /tri:item -->
    <!-- /tri:review -->

## Delivery progress

Record dated milestones, evidence and material changes in the linked Engineering Record.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
