---
type: EngineeringRecord
title: "Agent tools bridge"
description: "Dated decisions, findings and evidence for the agent tools bridge."
timestamp: 2026-11-29T00:00:00Z
tags: [engineering-records]
record_id: er-092
scope_history_schema: 1
plans:
  - /docs/plans/092_agent-tools-bridge.md
performance: []
---

# Engineering Record 092: Agent tools bridge

Plan: [PLAN-092](/docs/plans/092_agent-tools-bridge.md).

## 2026-11-29 — Starting

**Goal.** Let agents inspect a running scene through tools instead of screenshots and DOM parsing.

**Finding (audit, 2026-11-29).** The engine already has `inspectScene()`, `FPSController.formatTelemetryForAgent()`
and `ScreenshotService.capture()`, but only the scene-inspection lab page calls `inspectScene`. A consumer game built
its own WebMCP tool registry for domain tools (saves, missions, parts) with no engine tools on it. Godot and Unity
agents get this through MCP servers; no Angular or three.js wrapper ships one.

**Decision.** A new optional entry `triangular-engine/agent-tools`, not core, because WebMCP is an optional
integration. One root `AgentToolRegistry` per page; engines join it through `injectEngineAgentTools()` inside the
component that provides `EngineService`, so per-scene engines and multi-viewport pages both work. Tool shape follows
the WebMCP draft (`name`, `description`, `inputSchema`, `annotations`, `execute`) and returns MCP content blocks, so a
consumer's existing tools can move over unchanged. The first phase is read-only.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/092_agent-tools-bridge.md).

**Checks.** Pending at this point; see the 2026-11-29 entry below.

## History

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

## 2026-11-29 — Demo page wired; browser check and review answers

**Changes.** `scene-inspection-lab` now calls `injectEngineAgentTools({ label: 'inspection' })` and shows the label and the dev-mode call in its panel. Specs were added for the injected-engine wiring and teardown, a 300-object bound, reserved engine tool names, and a throwing tool called through a WebMCP runtime. `AgentToolRegistry.register` now wraps every tool's `execute`, because a WebMCP runtime calls that function directly and bypasses `call()`'s try/catch; a throw therefore becomes an `isError` result on both transports. The entry README records the reserved names and the explicit-label advice, and `docs/entry-points.md` lists the entry's real dependencies.

**Evidence (served demo app, Angular dev mode, 2026-11-29).** `/scene-inspection-lab` loaded at `http://triangular-demo.localhost:4200`. `window.__triangularAgentTools.list()` returned four tools, each with `readOnlyHint: true`, and these calls succeeded:

| Call | Result |
| --- | --- |
| `scene_inspect` | 24 objects, 1 warning, 6.2 KB text |
| `scene_inspect { nameIncludes: 'tower', detail: 'standard', includeBounds: true }` | 3 named objects with bounds, 1.4 KB |
| `engine_telemetry` | 445 characters |
| `camera_get` | `PerspectiveCamera` at (18, 14, 24) |
| `scene_screenshot { maxSize: 256, format: 'image/webp' }` | image block, 9.4 KB base64 |
| unknown name | `isError`, lists the four registered tools |

No console errors before or after the calls. A strict `tsc` check of the entry and its spec passed. The demo app's dev build compiled the entry and the page.

**Verification.** `npx ng test triangular-engine --include '../agent-tools/**/*.spec.ts' --watch=false --browsers=ChromeHeadless` executed 14 specs, all passing. `npm run build:triangular-engine` built `triangular-engine/agent-tools` with the rest of the package (46 s). The first try used `agent-tools/**/*.spec.ts`, but this builder resolves `include` from `projects/triangular-engine/src`, so it matched no file and ran 0 tests; the main test target now also lists `../agent-tools/**/*.spec.ts`. The earlier queued jobs were started with the ineffective pattern, which is why their result was not evidence.

**Still unverified.** Production-mode window-handle absence, and a real page with two `EngineService` providers on one page (the host specs use fake targets).

**Review answers.**

1. Keep the registry + host split. The registry owns transport and lifecycle; the host owns engine-specific multi-scene aggregation. Consumers need `register()` without an engine, and write tools will need the same registry.
2. The demo page and the skill pointer give agents a working example, but the `scene-page` schematic is where a new page would get the tools automatically. Recommend an opt-in `agentTools` prompt rather than on by default.
3. Not answered here. It needs a scripted prompt in two or three consumer or agent sessions; the demo page makes that test reproducible.
4. The in-page window handle is enough for this harness: `browser.evaluate` called it for the table above. WebMCP remains the path for external MCP clients, not a prerequisite for a desktop agent.
5. Coverage now includes multi-target selection, `DestroyRef` teardown, a 300-object bound and a runtime-invoked throw. Still missing are the real `EngineService` + `ScreenshotService` integration (the spec uses fakes), production mode, and two real engine components on one page.

**Naming.** `scene_inspect`, `engine_telemetry`, `camera_get` and `scene_screenshot` are reserved; a game tool reusing one fails at registration. Pages with several scenes should set an explicit `label`, because the `engine-<instance>` fallback is only known to the page author.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
