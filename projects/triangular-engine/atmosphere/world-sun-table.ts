import { DataTexture, LinearFilter } from 'three';
import { float, texture, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { earthAtmosphereProfile } from './atmosphere-presets';
import { sunTransmittance } from './atmosphere-reference-integrator';

const width = 128,
  height = 32;
const top = 48000;
const low = -0.16,
  span = 0.66;
let table: DataTexture | undefined;

/** A small Earth reference column. RGB is direct sunlight surviving the
 * path to a scattering point. Alpha integrates the remaining sunlit column above the geometric shadow.
 * Cache in local solar coordinates, independent of the view and projection. */
export function worldSunTable(): DataTexture {
  if (table) return table;
  const profile = earthAtmosphereProfile();
  const data = new Uint8Array(4 * width * height);
  for (let y = 0; y < height; y++) {
    const radius = profile.planetRadiusM + top * (y / (height - 1)) ** 2;
    for (let x = 0; x < width; x++) {
      const mu = low + (span * x) / (width - 1);
      const side = Math.sqrt(1 - mu * mu);
      const rgb = sunTransmittance(profile, [0, radius, 0], [side, mu, 0], 20);
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(255 * rgb[c]);
      // The source at one height switches off sharply in the planet's shadow.
      // Integrate the exponential density above that tangent instead of
      // drawing two hard stripes at the two representative heights.
      const rise = mu < 0 ? Math.max(0, profile.planetRadiusM / side - radius) : 0;
      data[i + 3] = Math.round(255 * Math.exp(-rise / profile.rayleigh.scaleHeightM));
    }
  }
  table = new DataTexture(data, width, height);
  table.minFilter = table.magFilter = LinearFilter;
  table.needsUpdate = true;
  return table;
}

export function columnLight(sun: Node<'float'>, heightM: Node<'float'>) {
  const u = sun
    .sub(low)
    .mul((width - 1) / span)
    .add(0.5)
    .div(width);
  const v = heightM
    .max(0)
    .div(top)
    .sqrt()
    .mul(height - 1)
    .add(0.5)
    .div(height);
  return texture(worldSunTable(), vec2(u, v)).level(float(0));
}
