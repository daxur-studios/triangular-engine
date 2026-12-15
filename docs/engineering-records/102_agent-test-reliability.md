---
type: EngineeringRecord
title: "Reliable agent runs and visual comparisons"
description: "Dated decisions, findings and evidence for Reliable agent runs and visual comparisons."
timestamp: 2026-12-13T00:00:00Z
tags: [engineering-records]
record_id: er-102
scope_history_schema: 1
plans:
  - /docs/plans/102_agent-test-reliability.md
performance: []
---

# Engineering Record 102: Reliable agent runs and visual comparisons

Plan: [PLAN-102](/docs/plans/102_agent-test-reliability.md).

## 2026-12-13 — Starting

**Goal.** Agents can tell what finished, what changed and what still needs attention. An observer can run and watch the same scenario on demand.

1. **[finding]** Review reproduced exit zero for a failed timing budget. Of 647 historical automatic pairs, 420 shared no scenario. The launcher uses a time window and the first matching save, even for multi-save batches.
2. **[decision]** Keep the reusable page component, existing suite authoring and attended real-time observation. Fixed-step footage complements live cloud motion and cannot certify frame pacing.
3. **[decision]** Allow noisy functional checks during play. An idle game client alone has no veto. Bound quiet waits and let ready work pass. Keep disruptive unattended display use subject to explicit away permission.
4. **[decision]** Start with launch attribution, independent outcomes and conservative numeric comparisons. Keep automatic history separate from approved references. No automatic reference promotion.

5. **[action]** Added a request ID to autostarts, independent run IDs, per-case rerun links and version 1 job receipts. Validate the requested mode, profile, load, repetitions and exact selected saves. Report incomplete jobs separately. Preserve manual copying and suppress automatic clipboard use during agent runs.
6. **[action]** Added functional and performance requirements to the launcher. Explicit timing failures cannot return success. Strict performance requires valid assessed measurements and load evidence. Pending visual review stays separate.
7. **[action]** Indexed scenario and environment fingerprints, metric sources and complete case coverage. The receiver and JSON summary resolve earlier comparable measurements per case and metric. Clean measurements support timings. Matching noisy observations support diagnostic counts, pixels and luminance. Accepted baselines remain separate.
8. **[action]** Made unattended display permission expiring and checked again at launch and during the run. Quiet checks use the receiver's configured NVIDIA index, ignore the presence of idle clients, require readings, wait two minutes by default and release the ticket between attempts. Running jobs still hold their normal slot.
9. **[verification]** Launcher and summary suites passed 37 Node checks. Five focused receiver checks passed. The temporary receiver test demonstrated two different compatible prior saves across a one-row page. Fixtures covered cross-job interference, incomplete batches, missed budgets, adapter and source differences, timing exclusion, low-load clients and a queue ticket parked past the former age cutoff.
10. **[finding]** All 814 previous rows remain manually inspectable where the old index format permits. 618 lack load tags, 187 are noisy and nine further rows lack context. No legacy row was promoted to an automatic timing reference.
11. **[verification]** Document validation reports older errors in plans 081, 087 and 088. No errors were reported for 102. The first headless suite exposed two UI regressions. Restored manual button timing and the empty-history explanation before rerunning.

12. **[finding]** An actual noisy smoke job queued behind a mix of earlier parallel and exclusive jobs for several minutes. The launcher has a separate wait for quiet load. This change releases a waiting ticket during external-condition sleeps. It does not implement parallel execution of active browser launches or change the machine scheduler.

13. **[decision]** The standalone ticket still drained the machine for a noisy functional check. Add an explicit path to consume a verified running parallel GPU ticket from a parent scheduler, limited to noisy headless functional checks. Keep standalone queue semantics and avoid a second admission or scheduler changes.
14. **[verification]** All 219 headless testing-entry specs passed on rerun. The library and shared demo built successfully. Launcher and JSON summary suites now pass 38 checks, including rejection of mismatched or inactive shared slots.
15. **[verification]** Released the waiting standalone smoke ticket before it started Chrome. A shared GPU slot admitted the two-case atmosphere job while another job was still running. The receiver saved both cases under one job with distinct run IDs on the NVIDIA GeForce RTX 3080 Laptop GPU, WebGPU, headless. Both automated checks passed. Performance was not requested. Visual review is pending.

16. **[verification]** A second two-case headless survey matched four observations per case to the correct earlier save and excluded all millisecond measurements. The live receiver initially used the old comparison code. Recycled only its idle per-app child through the host lifecycle. The live index now matches both agent comparisons exactly.
17. **[finding]** Both survey attempts reported automated pass by design. Their suppressed ground-coverage checks recorded 2.26 and 2.92 uncovered pixels against a one-pixel limit, respectively. Reproducible measurements do not imply an acceptable image. No rendering or threshold was changed.
18. **[action]** Surface positive survey counts even when filtering the JSON summary. Explicit functional and performance requirements reject those warnings. Preserve the original default survey verdict and historical receipts. The updated launcher and summary suites pass 39 Node checks.

19. **[finding]** Two attempts to queue strict confirmation encountered a locked scheduler database before browser launch. Confirmed each old ticket had gone before retrying. Historical survey receipts retain their original exits. Updated summaries expose the warnings.
20. **[verification]** Final package build passed. Compared all seven launcher, receiver, summary, comparison, job, baseline and machine scripts with their built copies. The shared app reported a successful rebuild. The strict launch overlapped that rebuild and timed out. Its receipt had exit 2, both missing IDs and no unrelated run. A further attempt hit another scheduler database lock.
21. **[verification]** Offline replay confirmed both survey scenarios had identical settings to the strict v2 cases except for report-only mode. Reinstating the suppressed checks caused both sessions to fail and the launcher to reject both. This exercises the recorded outcomes, not a fresh strict render. No real gameplay, live display interruption, alternate GPU selection or clean timing evidence was evaluated.
22. **[debrief]** The runner stays available for close observation. The paired atmosphere survey shows why a repeatable measurement and a passing image check need separate reporting. [Listen (0:51)](file:///D:/code/triangular-workspace/artifacts/speech/er-102-debrief.m4a) · [WAV](file:///D:/code/triangular-workspace/artifacts/speech/er-102-debrief.wav)
    <details><summary>Script</summary>

    > As of the thirteenth of December, this is the first testing update for engineering record one hundred and two. The runner stays on the page for live watching. Agents can now request a batch and get one receipt covering every case. A small hidden check can use a shared graphics slot, and a test waiting for quiet gives up its place between attempts. There is nothing you need to click. We ran two atmosphere views twice on the laptop's Nvidia card. Each view found its own earlier measurements. The comparisons matched, but both views exceeded a ground coverage limit. The survey had marked those checks as informational. Agents now see that warning, and a strict request rejects it. Next I recommend a moving cloud test, pairing live playback with a repeatable clip. The easy thing to miss is that a smooth recording can hide uneven frame delivery. That is why both views matter.

    </details>

## 2026-12-13 — Waiting for a quiet GPU

23. **[finding]** Yielding only between probes left two gaps. A pending GPU probe could hold up a test with a different condition, and an old probe regained priority over every ready job after 30 minutes. The quiet deadline also charged time behind other tests after a lost claim.
24. **[change]** Recognise the quiet GPU ticket condition even alongside display permission. Ready checks may pass it at any age. Keep order among GPU probes, leave the queue during retry sleeps, publish claims atomically and recheck after a race. Once the test starts, retain exclusive access. Count queued delay separately from actual sampling and retry time. The standalone queue budget defaults to 120 minutes and the GPU budget remains two minutes. A wait expiry saves a receipt with exit 3, the reason and missing cases.
25. **[verification]** 42 launcher and summary tests passed. A simulated competitor won admission during the first probe and occupied the queue for 150 seconds. The launcher took fresh readings and used 60 seconds of its GPU budget, including a busy retry. An isolated CLI timeout with a local receiver saved both requested case IDs as missing without opening Chrome. Two mixed-launcher checks with a 31-minute-old ticket let a shared GPU test and a CPU benchmark run while sampling, then blocked a later test for the active measurement. GPU load was simulated. Existing consumers need the updated launcher for the new budgets and receipts.

## 2026-12-14 — Browser admission during CPU checks

26. **[finding]** A pending quiet CPU ticket regained priority after 30 minutes. It also blocked a browser's GPU probe from the outset.
27. **[change]** Recognise the existing CPU threshold condition. Both ready browser jobs and GPU probes can pass it regardless of age. The running flag still takes priority over the condition. Existing consumers need the updated launcher.
28. **[verification]** Added an isolated 55-minute-old CPU ticket. Both browser modes could pass it and neither could overlap a running measurement. The new test failed before the fix and passed with all 43 launcher and summary checks.

## 2026-12-15 — First compact runner pilot

29. **[finding]** A passive case link filled the batch while the prominent action still ran the entire suite. Launch links always requested autostart and could inherit stale recording choices.
30. **[change]** Keep the expanded layout as the default. The compact layout runs the selected case, ordered batch or whole suite through the same path as autostart. A pinned default applies only without a test link. Keep manual review separate, suppress automatic clipboard writes, expose a development catalog on opted-in pages and distinguish survey issues from an automated pass. Atmosphere Lab uses the bottom centre overlay with controls outside the measured canvas.
31. **[verification]** 228 headless specs passed. The browser pilot used a stub receiver and clipboard at 1280 × 800 and 390 × 844. A passive link waited, Enter ran only the named case, the canvas dimensions stayed fixed through capture and review, Cancel stopped a replay and two cases ran in link order. The real headless launcher saved both cases in order on the RTX 3080 Laptop GPU. Its noisy functional gate correctly failed on existing coverage diagnostics of 3.06 and 2.26 uncovered pixels against a one-pixel limit. No visual acceptance or timing claim. A second host, large history paging and permitted visible checks remain open.

32. **[verification]** The library built successfully. The moving low-orbit morph case also saved through the launcher and flagged 3.01 uncovered pixels. Some quick windows hit their cap without settling. The compact runner reported inconclusive measurements separately from the coverage warning. No threshold changes.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
