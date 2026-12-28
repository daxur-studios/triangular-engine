# Triangular Engine Workspace

## Getting Started

This repository contains the `triangular-engine` Angular library and its demo app.

For AI-agent and maintainer conventions, start with [AGENTS.md](AGENTS.md). For the consumer-facing API, start with the [library README](projects/triangular-engine/README.md).

Open the library README here: [triangular-engine](projects/triangular-engine/README.md)

### Triangular Engine

Install with `pnpm install --frozen-lockfile` after restoring the [local packages](docs/local-packages.md).
Use `pnpm run build:triangular-engine` for the library or `pnpm run watch` during development.

### Unit tests

- `pnpm test` checks types and runs Vitest in Node and headless Chromium.
- `pnpm run test:logic` runs pure logic (`*.test.ts`). Append a file name to focus a run.
- `pnpm run test:affected` uses the previous Node run in this checkout to select affected tests.
- For TestBed, DOM, worker or GPU tests (`*.spec.ts`), use `pnpm exec ng test triangular-engine --watch=false --include="**/engine-webgpu-startup.spec.ts"`. Use `../testing/**/*.spec.ts` for a secondary entry point.
- `pnpm run test:gpu` requests WebGPU in Chromium. Playwright scene tests remain separate.

### Demo App

Run `pnpm exec ng serve demo-app -o` to serve the demo app. `pnpm run start` prepares a linked library and starts its watch build; it does not start the demo server.

# See roadmap at [roadmap.md](instructions/roadmap.md)

# See summary at [summary.md](instructions/summary.md)
