# Ocean crossing

A standalone rendering experiment for [Plan 080](../../docs/plans/080_lod-water.md). Run `node tools/ocean-crossing/build.mjs` from the workspace and open the local output `artifacts/ocean-crossing/Ocean.html`. No server required.

Choose a world, press **Dive** or scrub the slider. **Waterline** centres the camera on mean sea level. Adjust **Lens** while just above or below the surface to change the radius of the dry region. Drag to look around. The cylinder starts at the axis and the camera settles into the rotating frame during descent. The pale bands are visual guides on the far wall.

The WebGL prototype is isolated from the published water entry. The pass receives linear scene colour, standard perspective depth, a camera basis, a sun direction and a tangent-frame height in metres. The cylinder axis is local Z. Shape, colours, ripple intensity, viewing radius and time are inputs. There is no horizon mesh swap. Shading ripples do not move the mean surface or the markers. The viewing sphere changes the image only.

The first demo uses a still surface. Both demos assume opaque object depth. Moving origins, dry interiors, shoreline depth, refraction and a production backend remain open.

## Riding the swell

The second demo adds a 4.16 tonne tug on soft moorings. Choose **Calm**, **Swell** or **Storm** to restart the test with a 0.24, 1.10 or 2.75 m swell scale. **Tug** returns to the boat. **Waterline** follows the local surface. **Hold sim** stops wave and vessel steps while fine ripples continue. **Freeze** stops both clocks. Changing worlds restarts the same test. The marker posts are fixed.

The optional adapter expects a compatible local simulation checkout with the four modules imported by `physics.ts` under `src`, plus an existing release `target/wasm32-unknown-unknown/release/beam_core.wasm`. The normal build does not require it. From the workspace run `node tools/ocean-crossing/build.mjs <simulation-root>` and open the local-only `artifacts/ocean-crossing/OceanWaves.html`. Use the installed TypeScript compiler with `-p artifacts/ocean-crossing/waves-tsconfig.json`. Run the checks below with `--waves` appended to the browser commands, and use `waves.video.mjs` for capture with output under `artifacts/videos/ocean-waves/`. Results have a `waves-` prefix.

Eight rigidly connected points sample local immersion and vertical water speed at 60 Hz. The plane uses uniform gravity, the planet radial gravity and the habitat a rotating frame about Z. The adapter maps that axis onto the sampler's X axis. Buoyancy acts along the local patch Y axis. This is one-way coupling. The tug generates no wake.

The renderer caches spatial phase once for a 205 × 205 grid. Six coefficients per tick reproduce the sampler's three linear deep-water components. The centre has 20 cm spacing. Displacement fades between 34 and 66 m horizontally and between 80 and 150 m altitude. A depth pass finds the first displaced surface beyond the viewing sphere. The analytic far ocean continues to the horizon. The patch stays at this berth. Nonlinear shoaling and breaking waves need a different input. Automatic sleep and moving patch transitions still need tests.

### Tug measurements · 2026-12-24

1920 × 1080, headless Chromium, integrated AMD Radeon Graphics, D3D11. GPU milliseconds for both water passes together. The timing control uses the same scene and mean ocean with displacement disabled. Fixed high views skip the local pass. Split and submerged views use storm waves.

| Shape | High | Calm | Swell | Storm | Waterline | Below |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Planet | 0.382 | 1.227 | 1.202 | 1.383 | 1.263 | 1.376 |
| Cylinder | 0.910 | 1.501 | 1.510 | 1.592 | 1.780 | 1.651 |
| Plane | 0.565 | 1.112 | 1.220 | 1.308 | 1.415 | 1.494 |

In the three tug presets, paired median increments were 0.514–0.738 ms. The slowest full batch averaged 2.556 ms in calm cylinder water. The provisional 1 ms open-water goal remains unmet. Separate CPU medians were 0.011–0.027 ms per vessel step over 14 batches of 120 steps after two warmups. These timings exclude scene setup, opaque drawing and presentation.

Across nine 12-second runs sampled at 5 Hz, the largest tilt in each run was 4.47–4.53° calm, 20.23–20.41° in swell and 48.98–49.83° in storms. At 4,320 moving hull points the CPU reconstruction of the actual triangles differed from the independent sampler by at most 3.32 mm. Separately, 864 GPU depth checks from above at fixed grid vertices agreed within 0.16 mm including depth quantisation. Neither test measures perceived alignment at arbitrary viewing angles.

## At the shore

Run `node tools/ocean-crossing/build.mjs <simulation-root> --shore` with the local sampler under `src/ocean.ts`. This build only imports the ocean sampler. Open the local output `artifacts/ocean-crossing/OceanShore.html`. Choose a shape and sea state, use **Beach**, **Overhead** or **Low angle**, and toggle **Foam** to separate white water from the moving surface. The signed number under **Hold sim** measures horizontal wash at the stakes. Positive means inland. Each gap is one metre.

The three shapes use the same uneven test beach, rotated to face the dominant incoming wave. The sand and the water share triangle boundaries. The habitat curves across the beach. Six time weights drive a shallow-water crest correction in the vertex shader. The last in-water phase continues up each strip of exposed sand, keeping the local bed elevation. Independent inland phases produced false puddles. The shader rejects dry fragments and uses the two spare normal-buffer channels for foam cover and bubbles below the surface. Fine ripples can continue while the wave clock is held.

This is a local height field for a dry observer. The crests steepen and break into white water without overturning or generating spray. Rocks obscure water but do not redirect it. The shore extension assumes one monotonic slope per transect. Deep troughs can expose patches of seabed. This is not a flood solver or a mask for dry interiors.

### Foam that stays · 2026-12-24

`foam.ts` keeps foam in a 512 × 512 map over 64 m of beach. Each texel belongs to a parcel of water, not a place on the sand. The map is drawn by placing every patch vertex at its parcel's resting position, so the wash carries foam without resampling or blur. Breakers and the rising front deposit foam, then it fades over a few seconds. Holding the sim also holds the foam. A second 256 × 256 map stays with the ground and remembers where the sand is wet.

Amount becomes appearance through one tileable texture whose values are ranked, so a threshold covers a known share of the area. Foam opens into holes and then threads as it fades. It is lit as a matt surface with relief from the same texture. **Stylized** changes shading only, with larger shapes, flat tones and calmer ripples over the same map.

The travel is approximate. Only the 24 m swell carries foam, by up to 1.2 m offshore and 2.8 m on the beach, so foam lags the longest run-up. The first version followed the full local height. Neighbouring parcels then moved by very different amounts, which pulled the pattern into straight streaks. In a 1.1 m swell its 99th percentile stretch was 6.4 times, and in the 2.75 m storm a tenth of the sampled water folded over. The new motion stays below 1.6 times with no folds in the same samples. Rocks do not collect or divert foam. The map covers one fixed beach. Moving it with a camera, wakes and foam from flowing water are untested.

GPU milliseconds at 1920 × 1080 on integrated AMD Radeon Graphics, headless Chromium, D3D11. Lower medians from the check below. The earlier foam and the new foam ran back to back except for a later rerun of the new foam after optimisation, shown here. Compare small differences with care.

| Beach view | Earlier, both passes | New, both passes | New, foam shading |
| --- | ---: | ---: | ---: |
| Planet calm | 1.437 | 1.603 | 0.204 |
| Planet swell | 1.478 | 1.611 | 0.206 |
| Planet storm | 1.523 | 1.676 | 0.294 |
| Cylinder calm | 1.409 | 1.471 | 0.136 |
| Cylinder swell | 1.542 | 1.662 | 0.293 |
| Cylinder storm | 1.547 | 1.654 | 0.318 |
| Plane calm | 1.473 | 1.521 | 0.102 |
| Plane swell | 1.540 | 1.688 | 0.286 |
| Plane storm | 1.524 | 1.629 | 0.197 |

Low and overhead storm medians were 1.228–1.704 ms. The slowest batch averaged 2.525 ms. Updating the maps adds 0.129–0.132 ms per tick at 30 Hz, outside the table. The sand shader's extra cost was not measured, and neither was the stylized look. Skipping the pattern where there is no foam cut foam shading from 0.282–0.501 ms to 0.102–0.347 ms across the 15 views. These rows predate the streak fix. A rerun with it gave foam shading of 0.108–0.391 ms, both passes at 1.327–1.775 ms and 0.123–0.127 ms per tick, as medians across the same views in a separate run. Use `foam.video.mjs` for the narrated comparison, with a build of commit `c5a6b04f` saved as `OceanShoreStretched.html`.

### Beach measurements · 2026-12-24

These are the original measurements, taken with the earlier foam.


Append `--shore` to the browser check and timing commands below. Use `shore.video.mjs` with output under `artifacts/videos/ocean-shore/`. Results are local in `artifacts/ocean-crossing/shore-surf.json` and `shore-times.json`.

Headless Chromium on integrated AMD Radeon Graphics, D3D11, 1920 × 1080. GPU milliseconds for the two water passes together. The control applies the deep-water waves over the same sand. Both use a dry camera. The third variant keeps the shallow surface and switches off foam shading. Columns give lower medians. The last two columns are paired differences against that control and the foam-off variant, respectively.

| Beach view | Full | Deep control | Foam off | Full − deep | Foam shading |
| --- | ---: | ---: | ---: | ---: | ---: |
| Planet calm | 1.362 | 1.529 | 1.314 | −0.179 | 0.043 |
| Planet swell | 1.409 | 1.569 | 1.347 | −0.235 | 0.111 |
| Planet storm | 1.314 | 1.550 | 1.264 | −0.241 | 0.038 |
| Cylinder calm | 1.230 | 1.429 | 1.173 | −0.201 | 0.048 |
| Cylinder swell | 1.346 | 1.438 | 1.207 | −0.187 | 0.120 |
| Cylinder storm | 1.412 | 1.755 | 1.329 | −0.264 | 0.054 |
| Plane calm | 1.196 | 1.308 | 1.180 | −0.117 | 0.016 |
| Plane swell | 1.313 | 1.424 | 1.278 | −0.128 | 0.030 |
| Plane storm | 1.517 | 1.733 | 1.371 | −0.222 | 0.102 |

Rotate variant order across 12 batches after two warmups, advancing 37 simulation ticks between batches. Repeat each variant eight times per batch at the same phase. Dry clipping and wave shape change the pixels drawn, so the negative differences are specific to this beach. The foam toggle isolates shading only. Low and overhead storm medians were 1.033–1.334 ms. The slowest full batch averaged 1.831 ms. These exclude setup, opaque objects, UI, CPU sampling and presentation.

At the stake line over 12 seconds sampled at 5 Hz in 10 cm intervals, the most inland wet points were 0.7 / 3.7 / 9.4 m on the planet, 0.6 / 3.3 / 8.6 m in the cylinder and 0.6 / 3.6 / 9.1 m on the plane for calm / swell / storm. These are local measurements, not forecasts. Separate orthographic GPU probes at 143 grid sites once per second in each of the nine cases matched all 15,444 wet/dry flags. Maximum height error was 0.154 mm including 16-bit readback. Foam differed by at most 0.00236 on a 0–1 scale. Both sides use the same shoreline phase mapping.

## Reproduce

Use installed workspace dependencies. Run these checks in a shared functional slot, with GPU access for browser work.

- `node --test tools/ocean-crossing/domain.spec.ts` checks the reference roots, near-surface signs and axial rays.
- `node tools/ocean-crossing/check.mjs` checks the built page, captures six views per world and checks split-view pixels and phone layout. Screenshots are local in `artifacts/ocean-crossing/`.
- Run the installed Stop Motion UI CLI with `doctor tools/ocean-crossing/crossing.video.mjs --json`, then `run tools/ocean-crossing/crossing.video.mjs --out artifacts/videos/ocean-crossing --codec h264 --keep-source --json` for the narrated local demo.

Use an exclusive timing slot for `node tools/ocean-crossing/check.mjs --time`. Local output is `artifacts/ocean-crossing/times.json`. Each row contains the lower median and maximum of 12 paired batches after two warmups. Each batch repeats the pass eight times on a fixed input. The order alternates. The control copies the same colour buffer to the screen. The difference is paired before sorting. GPU timer queries exclude input rendering, setup, physics and presentation. A synchronized wall-clock fallback is labelled separately.

### 2026-12-24 · 1920 × 1080

Headless Chromium, integrated AMD Radeon Graphics, D3D11, GPU timer queries. Full pass in milliseconds, lower median for each view.

| Shape | High | Approach | Low | Near | Waterline | Below |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Planet | 0.348 | 0.579 | 0.618 | 0.566 | 0.429 | 0.626 |
| Cylinder | 0.861 | 0.895 | 0.901 | 0.872 | 0.698 | 0.623 |
| Plane | 0.557 | 0.560 | 0.617 | 0.549 | 0.409 | 0.629 |

The copy alone cost 0.176–0.183 ms. The paired increment ranged from 0.169 to 0.711 ms. These are fixed-view diagnostics, not gameplay frame times. The sky and two marker dimensions were adjusted after the measurement. The timed pass was unchanged.
