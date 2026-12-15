---
type: Plan
title: "Reliable agent runs and visual comparisons"
description: "Implementation goals and acceptance criteria."
timestamp: 2026-12-13T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/102_agent-test-reliability.md
map_schema: 1
document_id: plan-102
initiative_id: "agent-test-reliability"
performance: []
---

# Plan 102: Reliable agent runs and visual comparisons

Status: **in progress**. [ER 102](/docs/engineering-records/102_agent-test-reliability.md)

**TL;DR.** Trust the saved result first. Compare like with like. Keep a small runner on any page where someone wants to watch. Give agents the same actions without clicks.

<!-- tri:scope -->

## Intended outcome

A developer can leave routine verification to an agent across apps, keep working or playing, and still watch the exact live test on demand. Report functional, timing and visual evidence independently. Preserve existing consumers, saved history, manual comparison and dev-only boundaries. No global graphics changes.

## Phases and acceptance

- **receipts** — Correlate unattended requests and saves, preserve selected reruns and expose required outcomes. Acceptance: concurrent launches cannot satisfy each other, a two-case job waits for both saves, partial evidence survives and a required failed or inconclusive measurement cannot exit successfully.
- **comparisons** — Select earlier compatible measurements and protect explicit references. Acceptance: unrelated scenarios, incompatible hardware, unverified conditions, changed metrics and broken saves cannot silently become automatic references. Show deltas or a reason and retain manual diagnosis.
- **scheduling** — Let ready work proceed during bounded waits. Acceptance: noisy checks can finish during play, an idle client alone cannot block, a waiting timing job never holds the machine indefinitely, and missing telemetry cannot certify quiet.
- **display** — Separate permission, focus, actual renderer and load. Acceptance: in a permitted test environment, visible unattended work requires expiring away permission before and during launch, returns the screen on interruption and closes only its own window. Verify RTX by default and opt into integrated graphics separately. Never pool adapters or visible and headless timing.
- **observer** — Keep an embeddable runner with compact run, watch, cancel, replay and case selection. Acceptance: an agent discovers the same dev-only catalog and uses the same lifecycle without focus or clipboard changes. Test two opted-in apps, keyboard and mobile, accurate history counts and paging beyond 300 rows. Keep production opt-in.
- **visuals** — Pin simulation time, seed, quality, assets, camera and viewport for image and motion regression. Acceptance: repeat an unchanged shot, detect a seeded defect, retain an unaffected control and show originals, wipe, highlighted differences and exact frame links. Preserve approved lossless evidence and separate agent observations from human approval.
- **motion** — Pair a live moving-cloud test with paced offline export and input walkthroughs. Acceptance: replay the same trajectory at fixed 60 Hz or higher, flag flicker and block artefacts over neighbouring frames, and document any live-only issue. Pace, pause or abort capture during play. Use Stop Motion UI for narrated HUD and input evidence. Exclude encoding from timings.
- **trends** — Track median, p95, stutters, noise and direction over builds. Acceptance: a seeded slowdown triggers a clean confirmation and identifies the first affected build. Retain attempts, flag missing or mixed build provenance including dirty inputs, protect approved references and expand from affected scenes plus controls to wider regression coverage.

## Relationships

- builds-on [page sessions](/docs/plans/052_page_test_sessions_and_performance_comparison.md)
- builds-on [results](/docs/plans/058_test_results_page_and_thumbnails.md)
- builds-on [recordings](/docs/plans/072_testing-video-recordings.md)
- builds-on [retention](/docs/plans/073_visual-verification-evidence-retention.md)
- builds-on [addressable frames](/docs/plans/083_addressable-visual-evidence.md)
<!-- /tri:scope -->

## Current phase status

| Phase | State |
| --- | --- |
| receipts | done |
| comparisons | done |
| scheduling | done |
| display | in_progress |
| observer | in_progress |
| visuals | planned |
| motion | planned |
| trends | planned |

<!-- tri:review version="1" scope-hash="d5c902254c58d4fe2f3889f1e8329ddbcd16b90a58ae438f7a7c3e2d59d59d8d" reviewed="2026-12-13" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

- [x] Exercise exact job receipts, budget failure, incomplete batches and an unattended headless smoke run.
- [x] Check comparative history against negative fixtures and archived index rows.
- [x] Simulate queue contention, unavailable readings and game-client-only load.
- [ ] Verify display permission and hardware on an explicitly permitted host. This repository's automated checks remain headless.
- [x] Pilot the opt-in compact runner on Atmosphere Lab with one case, ordered links, explicit review and unattended saves.
- [ ] Pilot the compact observer and visual evidence in two apps, then expand trend coverage.

## Operating policy

Use unit tests for logic and hidden noisy runs for routine functional checks. Mark uncertain timings for retest. A busy GPU delays only evidence that needs quiet. Use short bounded attempts and recheck conditions at admission. The two-minute default starts with the first GPU probe. Time queued behind earlier work is separate. Keep both reasons visible. Independent light hidden functional checks may reuse a verified shared GPU slot without joining the queue twice. Keep A/B rounds together. Avoid resource spikes during play and test actual impact before promising concurrent video export.

A cloud fly-through needs two views. Step the scene clock for reproducible frame comparisons and inspect motion-compensated differences where possible. Watch the same path live for missed presentation deadlines, input feel, temporal history resets and irregular cadence. A smooth exported clip cannot rule those out.
