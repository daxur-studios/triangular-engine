---
type: EngineeringRecord
title: "Body-specific planetary geology"
description: "Dated decisions, findings and evidence for Body-specific planetary geology."
timestamp: 2026-12-24T00:00:00Z
tags: [engineering-records]
record_id: er-107
scope_history_schema: 1
plans:
  - /docs/plans/107_body-geology.md
performance: []
---

# Engineering Record 107: Body-specific planetary geology

Plan: [PLAN-107](/docs/plans/107_body-geology.md).

## 2026-12-24 — Moon geology

**Problem.** The `moon` profile stored one height per map cell. With 3,000 cells and seed 42, 50 of 67 craters were narrower
than two cells, so they showed as single lumps. It also added Earth-style ridges. A finer graph would only move the limit.

**Decision.** Replace it with an ordered history: basins, old craters, lava plains, faults and channels, then young craters.
Each event acts on the ground older events left. Craters reset what they hit, and lava fills low ground inside a wandering
outline. The result is one continuous function of direction. An index of bins about 1° wide finds nearby events.

- Craters of 20 km and larger are placed individually, 5,185 of them. Smaller ones come from hashed lattices and store nothing.
- Lengths use the real Moon's kilometres and scale to the configured radius, which keeps slopes true.
- `footprintM` fades craters that are too small for the sample spacing.
- Cells receive a mean height and a landform for maps and labels.

**Measurements.** Seed 42, AMD Ryzen 9 5900HX with Radeon Graphics, Node v22.23.2, with other heavy jobs held back. Body radius 200 km. The
map graph was already cached, so build times exclude it.

| | Previous Moon | Geology Moon |
| --- | --- | --- |
| World build, median of 7 | 192 ms | 618 ms |
| Of which geology | | 247 ms |
| Height sample, full detail, median | 1.0 µs | 7.1 µs |
| Height sample at 30 m / 300 m spacing, median | | 5.6 / 3.3 µs |
| World memory | 5.7 MB | 7.9 MB |
| Of which packed events and index | | 2.9 MB |
| Height range | 14,499 m | 1,481 m |

Median slopes for highlands / lava, with distances at the real Moon's scale:

| Distance | Previous Moon | Geology Moon |
| --- | --- | --- |
| 50 m | 2.88° / 2.02° | 5.36° / 1.32° |
| 500 m | 2.87° / 2.00° | 3.85° / 0.86° |
| 2,700 m | 2.84° / 1.97° | 2.74° / 0.61° |
| 20,000 m | 2.59° / 1.80° | 1.38° / 0.28° |

**Against the real Moon.**

- Published medians are 7.5° for highlands and 2.0° for lava at 17 m, with Hurst exponents of 0.95 and 0.76
  ([Rosenburg et al. 2011](https://agupubs.onlinelibrary.wiley.com/doi/10.1029/2010JE003716)). Extrapolated, that
  gives about 7.1° and 1.5° at 50 m, and 5.8° and 0.6° at 2.7 km. Lava is close at both. Highlands reach about three
  quarters of the slope at 50 m and half at 2.7 km.
- Lava covers 16.7 % of the surface, close to the
  [usual figure of 16 %](https://en.wikipedia.org/wiki/Lunar_mare).
- The crater count follows [Head et al. 2010](https://svs.gsfc.nasa.gov/3662).
- Crater depth, rim and floor proportions were written from memory and have not been checked against a source.
- Basins mostly set the height range, so raising the background relief widens it only a little.

**Checks.** The headless worldgen suite passed, 371 of 371, including nine new geology tests. Pictures of seeds 7, 42 and 77
were inspected from orbit, and 7 and 42 also down to 2 m. They are CPU drawings of the height function without a game renderer.
No hardware rendering, collision or frame cost has been checked.

**Reproduce.** From the repository root:

- `node tools/geology/pictures.mjs 42 both` draws the comparison sheet.
- `node --expose-gc tools/geology/bench.mjs 42` measures time, memory and slopes. Run it with nothing else active.
- `node tools/geology/film.mjs <folder> 15,18` draws the film frames.

**For the terrain work.**

- The height bake copies known world settings only, so it must also pass `geology`. The cell-planet render pipeline
  throws for geology worlds because it builds its own world and would silently draw the previous Moon.
- Use one fixed `footprintM` for everything that must agree, such as collision and the ground drawn beneath it.
- Sample heights at the bake's own spacing. Interpolating cell heights would bring the original problem back.
- `sample()` also returns surface unit, albedo and exposure for materials.
- The sea level sits below all ground at 1.38 km under the datum on a 200 km body, so relative heights include that offset.
- Overhangs and tunnels can use a feature's ID, centre and radius as a local site. The rim arch below is the first.

## 2026-12-25 — Landmark brief: the rim arch

**Goal.** One natural arch on a crater rim, big enough to fly through, as the first 3D landmark on the Moon. It is not built
in any renderer yet. This is the brief for the terrain work in Plan 106 (editable planetary terrain).

![The arch on its rim from four cameras](/docs/engineering-records/assets/107_moon-rim-arch.webp)

**Site.** [moon-rim-arch.json](/tools/geology/moon-rim-arch.json) holds the seed, crater, anchor and arch dimensions.

- Seed 2071829295 on a 200 km body, which is what a consumer gets when it hashes the stock `home-moon` ID. Another seed or
  radius needs its own site. Run `node tools/geology/arch-site.mjs <seed> <radiusM>`.
- Crater 7969, 7.4 km across. The arch stands on its rim at latitude 8.5° south, under an ordinary equatorial orbit.
- The ground drops 526 m to the crater floor on one side and 162 m on the other. The feet stand within 3.3 m of the crest.
- Axes are along the rim, up and outward from the crater, right-handed, with the origin on the rim crest.

**Shape.** [arch-shape.mjs](/tools/geology/arch-shape.mjs) gives a signed distance in metres with no dependency on a mesher.

- The rock is about 300 m long, 150 m high and up to 72 m thick. The opening is 140 m wide and 110 m high.
- A ball of 51 m radius fits straight through at 56 m above the crest. A level line there clears the ground by at least
  54 m, from half a radius past the crater's centre to 4 km outside.
- Legs reach 80 m below the crest. `joinGround` adds the fillet where rock meets ground.

**Acceptance for the terrain work.**

- [ ] The drawn and collided surfaces both come from the same distance function and ground at `footprintM` 4.
- [ ] The ordinary ground does not cover the opening or poke through the legs.
- [ ] A ray through the opening hits nothing. A ray down from above the roof hits the roof, then the ground below it.
- [ ] The opening stays visible from 1, 3, 10 and 30 km. Plan 106 Q2 covers this risk.
- [ ] A craft flies through, and a rover drives under the roof and parks on top.
- [ ] Frame cost is measured with and without the arch.

**Checks.** `node --test tools/geology/arch.test.mjs` passes four tests covering the site, axes, clear opening and solid legs.
Site search was also tried on seeds 7, 42 and 77. Over 98 % of young craters had a usable rim, so other landmarks have
plenty of choice. Search takes about 10 s and is a one-off tool. Pictures are CPU drawings. Nothing here has been rendered,
collided with or flown in a game.

**Reproduce the picture.** `node tools/geology/arch-picture.mjs`

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
