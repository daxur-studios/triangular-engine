# Ocean crossing

A standalone rendering experiment for [Plan 080](../../docs/plans/080_lod-water.md). Run `node tools/ocean-crossing/build.mjs` from the workspace and open the local output `artifacts/ocean-crossing/Ocean.html`. No server required.

Choose a world, press **Dive** or scrub the slider. **Waterline** centres the camera on mean sea level. Adjust **Lens** while just above or below the surface to change the radius of the dry region. Drag to look around. The cylinder starts at the axis and the camera settles into the rotating frame during descent. The pale bands are visual guides on the far wall.

The WebGL prototype is isolated from the published water entry. The pass receives linear scene colour, standard perspective depth, a camera basis, a sun direction and a tangent-frame height in metres. The cylinder axis is local Z. Shape, colours, ripple intensity, viewing radius and time are inputs. There is no horizon mesh swap. Shading ripples do not move the mean surface or the markers. The viewing sphere changes the image only.

Open work includes integration with moving world origins, actual wave heights, rough-water occlusion, dry interiors, shoreline depth, terrain and a production renderer backend. No underwater refraction or physical rotation forces are modelled. The depth path assumes opaque objects.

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
