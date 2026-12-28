import type { PlanetAtmosphere } from 'triangular-engine/atmosphere';
import type { PlanetCloudShell } from 'triangular-engine/cloud-volumes';
import { createCloudGroundShadowsSpikeScene } from './create-cloud-ground-shadows-spike-scene';

describe('cloud ground shadow spike', () => {
  it('projects from the radial direction, regardless of the terrain slope', () => {
    let shadowAt: ((context: unknown) => unknown) | undefined;
    const atmosphere = {
      binding: { lighting: ({ directShadow }: { directShadow: (context: unknown) => unknown }) => {
        shadowAt = directShadow;
        return () => undefined;
      } },
    } as unknown as PlanetAtmosphere;
    const groundShadowAt = vi.fn();
    const shell = { groundShadowAt } as unknown as PlanetCloudShell;
    const surface = { setLightingStage: vi.fn() };
    const handle = createCloudGroundShadowsSpikeScene({ atmosphere, shell, surface });
    const radialDirection = {};

    shadowAt!({ radialDirection, sphereNormal: {} });

    expect(groundShadowAt.mock.lastCall![0]).toBe(radialDirection);
    handle.dispose();
    expect(surface.setLightingStage).toHaveBeenCalledWith(null);
  });
});
