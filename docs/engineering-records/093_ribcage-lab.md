---
type: EngineeringRecord
title: "Ribcage lab: consumer-side rocket filming"
description: "Dated decisions, findings and evidence for Ribcage lab: consumer-side rocket filming."
timestamp: 2026-12-10T00:00:00Z
tags: [engineering-records]
record_id: er-093
scope_history_schema: 1
plans:
  - /docs/plans/093_ribcage-lab.md
performance: []
---

# Engineering Record 093: Ribcage lab: consumer-side rocket filming

Plan: [PLAN-093](/docs/plans/093_ribcage-lab.md).

## 2026-12-10 — Starting

**Goal.** A demo-app page that runs ribcage's two-stage flight through the engine and DemoKit, with a browser spec that
fails when the follow camera loses the craft or the frame is blank. Acceptance per phase is in the plan.

**Dependency (Q1).** The owner approved `"ribcage": "file:ignore/packages/ribcage-0.10.0-0522a77.tgz"` as a devDependency.
`npm install` needed `--legacy-peer-deps` because of an existing, unrelated peer conflict (`postprocessing` 6.39.5 wants
`three` below 0.187; the repo has 0.187.0). The lockfile diff adds only ribcage, and `three` resolves to the root copy.
`angular.json` copies `beam_core.wasm` to `/ribcage/` in the demo app, where the page fetches it for `Core.load`.

## 2026-12-10 — link-and-page and scene-spec done

**Page.** `/ribcage-lab` (`projects/demo-app/src/app/pages/ribcage-lab/`). `RibcageFlightScene` owns the ribcage
`World`, applies `prepareTwoStageFlight().setup`, steps one fixed step at a time from accumulated `tick$` time (at most 4
steps a frame) and stages like `runTwoStageFlight` (decoupler bottom ring at `STAGE_ALTITUDE`). It draws each stage's
live beams as `LineSegments`, the terrain from `terrainTriangles`, exhaust cones, and `ribcage/three`'s debug view
(colliders). It reports the followed stage as an `IDemoSubject` (whole stack before staging); DemoKit runs the `side`
camera at 40 m framing with trail, velocity/thrust arrows and the telemetry strip. The demo app's `tsconfig.app.json`
was missing the `triangular-engine/demo-kit` path; added.

**Test hook.** `window.ribcageLab` exposes `pause`, `follow`, `stepTo(step)` (steps, then waits for a rendered frame)
and `screenBox()`, which projects all eight corners of the framed bounds after a render and reports `inFront`,
`inside` and size shares. This is the same idea as ribcage's own `__ribcage.subject()` framing guard, kept page-local
instead of extending the shared `SceneTestAdapter` (whose `projectToScreen` only checks the depth of the bounds centre).

**Spec.** `tests/served/ribcage-lab.spec.ts` with `playwright.served.config.ts` (`npm run test:scene:served`). It
targets the served demo and never starts `ng serve`. At steps 120 (liftoff), 560 (just after staging at 499), 1500
(upper burn) and 2800 (after upper flameout at 2748), and for the spent stage on the ground, it asserts the box is in
front, inside the canvas, at least 3% of the canvas, and that over 2% of the pixels in the box differ from the sky
colour. A control case switches DemoKit to `free` after staging and expects the guard to fail.

**Checks.**
- `daxur app status triangular-demo --json --wait`: `ok`.
- Browser pane, `/ribcage-lab`: no console errors; liftoff and spent-stage screenshots show the craft framed;
  `screenBox()` stayed inside the canvas at steps 428, 510, 900, 1500, 2400, 2800 (height share 0.12 to 0.22).
- Spec (`daxur queue run --parallel ... npx playwright test -c playwright.served.config.ts`): not yet passed. The one run
  hit the daxur host mid-restart ("Starting live server" page), so both cases timed out waiting for `ribcageLab.ready()`.
  The host then stayed down: every rebuild compiled but failed with `EPERM` renaming its `dist` folder, and the app
  served HTTP 500. Re-run `npm run test:scene:served` once the host serves again.

**Scope change (2026-12-10).** The scene-spec acceptance moved from `window.__sceneTest.projectToScreen` to the page's
`window.ribcageLab.screenBox()`, and gained a pixel check and a control case: the shared adapter's in-frustum check
cannot catch a craft that is off to the side of the canvas, which is the failure seen in ribcage's video.

**ribcage consumer friction** (to feed back to ribcage):
- `prepareTallRocket` / `runRocketBurn` (the tall rocket) are not exported, so only the two-stage flight is filmable.
- `Terrain`, `landingField`, `heightAt` and `compileTerrain` are not exported; only `terrainTriangles` is.
- `runTwoStageFlight` owns its loop, so a frame-by-frame consumer copies the staging trigger.
- No per-vessel centre, velocity or "subject" helper. Upper and lower node sets are assembled by hand from `ownNodes`
  plus `decouplers[0].top/bottom`, and velocity comes from finite differences. A packaged `subject()` like the one
  ribcage's own pages now use would replace about 60 lines here.
- `ribcage/three`'s `createDebugView` draws debug primitives only, not the beams, so every consumer writes its own beam
  renderer; it also types its parent as `Scene` though a `Group` works.

**Spec passed (2026-12-10).** `npm run test:scene:served` through `daxur queue run`: 2 passed (12.6 s) once the host was
live. An earlier run that day lost its first case to the host's "Starting live server" page while it switched modes.

**Scope change (2026-12-10, owner request).** Added the `npm-package` phase: the local `.tgz` dependency is temporary and
ribcage should be published to npm and installed normally. Checked the same day: the npm name `ribcage` is taken by an
unrelated package; `@daxur-studios/ribcage` is not published; ribcage's `package.json` is `"private": true` and the
repository has no LICENSE or README.

## History

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->

- **ribcage renamed (2026-12-10).** The package is now `@daxur-studios/ribcage`, marked public, in its own repository; not yet published. This repo still installs the older archive under the name `ribcage` until the `npm-package` phase.

- **npm-package done (2026-12-10).** The owner published `@daxur-studios/ribcage@0.10.0`; this repo now depends on `^0.10.0` from the registry (imports and the wasm asset path renamed), and the old `ribcage-*.tgz` archive is deleted. Demo app builds with no errors and the served scene spec passed 2/2. The lockfile also takes the current checksum of the local `portal-layout` archive, which had been rebuilt: the stale one made `npm install` fail partway and leave `node_modules` incomplete until reinstalled.
