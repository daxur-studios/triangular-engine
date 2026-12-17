import {
  ALPINE_PLANET,
  ARCHIPELAGO_PLANET,
  CANYON_PLANET,
  CRATERED_MOON,
  FAR_MOON,
  HOME_MOON,
  HOME_PLANET,
  type ICelestialBody,
  type ISurfaceSampler,
  createCylinderSurfaceSampler,
  createPlaneSurfaceSampler,
  createSurfaceSampler,
} from 'triangular-engine/celestial';
import {
  CylinderTerrainDomain,
  type ICylinderTerrainPatchAddress,
  type IPlaneTerrainPatchAddress,
  type ISphereTerrainPatchAddress,
  type ITerrainField,
  type ITerrainFieldSample,
  type ITerrainPatchMesh,
  type ITerrainSurfaceGenerationRequest,
  PlaneTerrainDomain,
  SPHERE_TERRAIN_FACES,
  SphereTerrainDomain,
  type TerrainVector3,
} from 'triangular-engine/terrain';

export type WorldTopology = 'sphere' | 'plane' | 'cylinder';

export type WorldTerrainAddress =
  | ISphereTerrainPatchAddress
  | IPlaneTerrainPatchAddress
  | ICylinderTerrainPatchAddress;

export const CYLINDER_RADIUS_M = 4_000;
export const CYLINDER_LENGTH_M = 8_000;
const PLANE_ROOT_SIZE_M = 4_096;
/** Root patches on each side of the origin patch, so the plane spans about 37 km. */
const PLANE_ROOT_RADIUS = 4;

export interface IPlanetOption {
  readonly id: string;
  readonly name: string;
  readonly body: ICelestialBody;
}

export const PLANET_OPTIONS: readonly IPlanetOption[] = [
  { id: 'home-planet', name: 'Home Planet (Temperate)', body: HOME_PLANET },
  { id: 'alpine-planet', name: 'Alpine World (High Peaks)', body: ALPINE_PLANET },
  { id: 'canyon-planet', name: 'Canyon World (Arid Rifts)', body: CANYON_PLANET },
  { id: 'archipelago-planet', name: 'Archipelago (Tropical Atolls)', body: ARCHIPELAGO_PLANET },
  { id: 'cratered-moon', name: 'Cratered Moon (Basalt & Maria)', body: CRATERED_MOON },
  { id: 'home-moon', name: 'Moon (Gray)', body: HOME_MOON },
  { id: 'far-moon', name: 'Moon (Icy Cyan Plains)', body: FAR_MOON },
];

export function planetBodyById(id: string): ICelestialBody {
  return PLANET_OPTIONS.find((option) => option.id === id)?.body ?? HOME_PLANET;
}

/** Field and domain shared by the rendered terrain, its worker and the animals. */
export interface IWorldTerrain {
  readonly field: ITerrainField;
  readonly domain: SphereTerrainDomain | PlaneTerrainDomain | CylinderTerrainDomain;
  readonly roots: readonly WorldTerrainAddress[];
}

export function createWorldTerrain(shape: WorldTopology, body: ICelestialBody): IWorldTerrain {
  if (shape === 'sphere') {
    return {
      field: new CelestialTerrainField(createSurfaceSampler(body), shape),
      domain: new SphereTerrainDomain(body.radiusM),
      roots: SPHERE_TERRAIN_FACES.map((face) => ({ face, level: 0, x: 0, y: 0 })),
    };
  }
  if (shape === 'plane') {
    const roots: IPlaneTerrainPatchAddress[] = [];
    for (let x = -PLANE_ROOT_RADIUS; x <= PLANE_ROOT_RADIUS; x++) {
      for (let z = -PLANE_ROOT_RADIUS; z <= PLANE_ROOT_RADIUS; z++) {
        roots.push({ level: 0, x, z });
      }
    }
    return {
      field: new CelestialTerrainField(createPlaneSurfaceSampler(body), shape),
      domain: new PlaneTerrainDomain(PLANE_ROOT_SIZE_M),
      roots,
    };
  }
  const domain = new CylinderTerrainDomain({
    radiusM: CYLINDER_RADIUS_M,
    lengthM: CYLINDER_LENGTH_M,
  });
  const counts = domain.getPatchCounts(0);
  return {
    field: new CelestialTerrainField(createCylinderSurfaceSampler(body, CYLINDER_RADIUS_M), shape),
    domain,
    roots: Array.from({ length: counts.axial * counts.angular }, (_, index) => ({
      level: 0,
      angularIndex: index % counts.angular,
      axialIndex: Math.floor(index / counts.angular),
    })),
  };
}

/** Adapts a celestial surface sampler to the terrain domains' field positions. */
export class CelestialTerrainField implements ITerrainField {
  readonly minElevationM: number;
  readonly maxElevationM: number;

  constructor(
    private readonly sampler: ISurfaceSampler,
    private readonly shape: WorldTopology,
  ) {
    this.minElevationM = sampler.minElevationM;
    this.maxElevationM = sampler.maxElevationM;
  }

  sample([x, y, z]: TerrainVector3): ITerrainFieldSample {
    return { elevationM: this.sampler.sample(this.toSamplerPosition(x, y, z)).elevationM };
  }

  sampleBatch(
    fieldPositions: Float64Array,
    elevationsM = new Float64Array(fieldPositions.length / 3),
  ): Float64Array {
    const positions = new Float64Array(fieldPositions.length);
    for (let offset = 0; offset < positions.length; offset += 3) {
      positions.set(
        this.toSamplerPosition(
          fieldPositions[offset],
          fieldPositions[offset + 1],
          fieldPositions[offset + 2],
        ),
        offset,
      );
    }
    return this.sampler.sampleBatch(positions, elevationsM);
  }

  private toSamplerPosition(x: number, y: number, z: number): [number, number, number] {
    if (this.shape === 'plane') return [x, 0, z];
    if (this.shape === 'cylinder') {
      // Cylinder fields get [axial metres, cos, sin]; the sampler wants [arc length, _, axial].
      return [Math.atan2(z, y) * CYLINDER_RADIUS_M, 0, x];
    }
    const length = Math.hypot(x, y, z) || 1;
    return [x / length, y / length, z / length];
  }
}

/** Height of a rendered vertex above the undisplaced surface. */
export function elevationAt(
  shape: WorldTopology,
  body: ICelestialBody,
  x: number,
  y: number,
  z: number,
): number {
  if (shape === 'plane') return y;
  if (shape === 'cylinder') return CYLINDER_RADIUS_M - Math.hypot(y, z);
  return Math.hypot(x, y, z) - body.radiusM;
}

/** A terrain generation request without the field and domain, which the worker rebuilds. */
export type WorldTerrainWorkerRequest = Omit<
  ITerrainSurfaceGenerationRequest<WorldTerrainAddress>,
  'field' | 'domain'
> & {
  readonly id: number;
  readonly shape: WorldTopology;
  readonly bodyId: string;
};

export interface IWorldTerrainWorkerResponse {
  readonly id: number;
  readonly patch?: ITerrainPatchMesh<WorldTerrainAddress>;
  readonly error?: string;
}
