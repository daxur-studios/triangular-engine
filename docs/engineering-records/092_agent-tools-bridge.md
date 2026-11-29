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

**Checks.** Pending; recorded below when phase `registry-read-tools` lands.

## History

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
