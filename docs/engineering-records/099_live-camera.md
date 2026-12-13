---
type: EngineeringRecord
title: "Live camera tracking in Moon Boop"
description: "Dated decisions, findings and evidence for Live camera tracking in Moon Boop."
timestamp: 2026-12-12T00:00:00Z
tags: [engineering-records]
record_id: er-099
scope_history_schema: 1
plans:
  - /docs/plans/099_live-camera.md
performance: []
---

# Engineering Record 099: Live camera tracking in Moon Boop

Plan: [PLAN-099](/docs/plans/099_live-camera.md).

## 2026-12-12 — Starting

**Goal.** Keep the collector framed through brief crossings and changes of direction. Recover from lasting cover without assuming a future route or changing game rules.

**Assumption.** Use the shared demo, local Kokoro and existing development controls. Verify against real renders.

## History

**2026-12-12 [finding]** The first garden run changed angles six times within 14 game seconds. Two changes happened in immediate succession on approach to the garden. The departure fixture exposed full loss of visibility near the tower. The collector and the cats occupied the same position when unloading. Waiting alone still led to a glide through the tower.

**[decision]** In Moon Boop, require each alternative to beat the current view for 450 ms of simulation time. Reset its clock as soon as the gain is lost. Reset all clocks on view changes, a clear frame, fixture application and restore. Resolve paused or finished scenes immediately. Keep the existing 1.2 second glide for partial cover. Cut if the current angle loses all three landmarks and another angle is clearer. The raised camera looks from behind the garden. Render the collector and cargo at the far edge of the tower with a local offset that fades to zero at the lift and sources. Camera aim and landmarks follow the rendered human. The game model, time, score, engine API and recording library are unchanged.

**[verification]** The shared live Angular build passed. Queued Chrome probes at 1360×880 used the development API and ordinary collection actions. In 16 game seconds the revised garden route changed once (profile to raised, about 3.3 s). A first test wrongly expected the glide to have ended before the first garden sight line cleared. The durable test looks for a settled visibility advantage on the second visit as well as one change over both trips. It observes brief cover at the second pickup. After Cat 4 left, the five-cat tower run switched from front to raised at 7.35 s. One transitional sample was fully hidden before the next sample cleared at the same simulation time. A cut does not guarantee every rendered frame is clear.

**[verification]** Ran npm run test:summary first, then the queued headless tools/scene-tests/moon-boop-check.mjs at 1440×960. Final run passed 12/12 with no page errors, including the second pickup, recovery before a normal glide could finish, pause, manual control, selection, cancellation and reset. No full testing-entry suite, hardware timing or free-steering player test. The CLI records check reports existing errors on 081, 087 and 088. No new dependency, publish or commit.

**[media]** Stop Motion UI doctor passed. Exclusive Chrome capture of tools/scene-tests/moon-boop-live.video.mjs with local Kokoro produced the [narrated take](file:///D:/code/stop-motion-ui/artifacts/videos/moon-boop-live/run-lOx9hI/demo.mp4), 16.833 s, 1,013,983 bytes, 1360×880 HEVC/AAC, 505 frames. FFprobe and full decode passed. Reviewed the transcript, 34 half-second samples and the fourth segment frame. Foliage covers part of the legs before the lift. No listening test, phone playback or human visual approval.

**[debrief]** The garden changes angle once and total cover allows an emergency cut. [Listen (0:46)](file:///D:/code/triangular-workspace/artifacts/speech/er-099-debrief.m4a) · [WAV](file:///D:/code/triangular-workspace/artifacts/speech/er-099-debrief.wav)

<details><summary>Script</summary>

> As of December twelfth, twenty twenty six, this is a check on the automatic camera in Moon Boop. In the garden the camera used to switch six times in fourteen seconds. Now it changes once and stays steady as the collector turns around and goes back for another cat. The camera waits for a better view to stay clear for just under half a second. If it loses sight of the collector completely, it can cut straight to another view. The part for you to judge is whether that first lift feels natural. Next, I would try a character controlled by a player who can turn at any moment. One detail worth knowing is that the collector used to stand inside the cat tower. Moving the visible character to the edge made the shot clearer without changing the game clock or the score.

</details>

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
