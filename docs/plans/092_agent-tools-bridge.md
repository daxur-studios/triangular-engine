---
type: Plan
title: "Agent tools bridge"
description: "Let agents inspect and drive a running scene through one tool registry, over WebMCP or in-page calls."
timestamp: 2026-11-29T00:00:00Z
tags: [engineering-records, agents, webmcp, inspection]
record: /docs/engineering-records/092_agent-tools-bridge.md
map_schema: 1
document_id: plan-092
initiative_id: "agent-tools-bridge"
performance: []
---

# Plan 092: Agent tools bridge

Status: **in progress**. Evidence and decisions: [ER 092](/docs/engineering-records/092_agent-tools-bridge.md).

<!-- tri:scope -->

## Intended outcome

An agent working on a triangular-engine app can ask the running page what is on screen, how fast it runs and what
the camera sees, without parsing the DOM or the HUD. A new optional entry, `triangular-engine/agent-tools`, holds one
tool registry per page. The engine registers its own read-only tools (scene inspection, telemetry, camera, screenshot)
for each `EngineService`; a game registers its domain tools (saves, missions, parts) on the same registry. The
registry forwards every tool to a WebMCP runtime (`document.modelContext` or `navigator.modelContext`) when one is
present, and can also expose the tools on `window` so a browser-automation agent can call them with plain JavaScript.

Out of scope: shipping the WebMCP polyfill or relay (the app chooses and loads them), an editor, and any tool that
changes game state in phase `registry-read-tools`.

## Phases and acceptance

- **registry-read-tools** — `AgentToolRegistry`, `injectEngineAgentTools()` and four read-only engine tools: `scene_inspect`, `engine_telemetry`, `camera_get`, `scene_screenshot`. Acceptance: headless specs show tools register, forward to a fake `modelContext`, unregister when the scene is destroyed, return bounded JSON, and pick the right engine when several are registered; the library builds.
- **demo-and-guide** — A demo page wires the tools, the entry README documents setup with a WebMCP relay and the in-page `window` handle, and the `triangular-engine` skill points agents to it. Acceptance: the demo page loads at the served demo URL and `window.__triangularAgentTools.call('scene_inspect')` returns the page's objects.
- **write-tools** — Opt-in tools that change the view: `camera_set`, pause/resume and single-step. Acceptance: specs show each is off unless enabled and carries MCP destructive/read-only hints.
- **consumer-adoption** — A consumer game moves its own WebMCP tools onto the shared registry. Acceptance: the consumer's tools and the engine tools are listed together through one relay.

## Relationships

- related-to: [Plan 052](/docs/plans/052_page_test_sessions_and_performance_comparison.md)
<!-- /tri:scope -->

## Current phase status

| Phase               | State       |
| ------------------- | ----------- |
| registry-read-tools | done        |
| demo-and-guide      | done        |
| write-tools         | planned     |
| consumer-adoption   | planned     |

Both completed phases are backed by the headless specs, the library build and the browser check recorded in
[ER 092](/docs/engineering-records/092_agent-tools-bridge.md).

<!-- tri:review version="1" scope-hash="e55da5052efc56dc8b64165fccd9b555df4f128d2ba97641beb5afee7cf31d75" reviewed="2026-11-29" reviewer="agent" -->
<!-- tri:item id="Q1" kind="assumption" applies-to="registry-read-tools,demo-and-guide" blocks="none" state="open" -->

- [ ] The `window` handle (`window.__triangularAgentTools`) is on by default only in Angular dev mode.
  - Why it matters: in a production build any page script could call the tools; read-only tools leak little, but write tools would not be safe.
  - Next action: agent keeps the dev-mode default; the developer can say if production pages should expose it too.
    <!-- /tri:item -->
<!-- /tri:review -->

## Delivery progress

Record dated milestones, evidence and material changes in the linked Engineering Record.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
