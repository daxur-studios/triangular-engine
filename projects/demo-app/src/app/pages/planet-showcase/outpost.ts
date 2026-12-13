import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3, Color } from 'three';
import { GradeControl, domainPoint, type BakedHeights, type LocalGrade, type Vec3 } from 'triangular-engine/lod-surface/core';

/** Seek a dry sunlit hillside between four samples, preferring a 10% grade near the river camera. */
export function findOutpost({ side, layout, texels }: BakedHeights, rivers: Uint8Array, sun: Vec3, region: Vector3) {
  const r = layout.sizeM;
  const point: Vec3 = [0, 0, 0], up: Vec3 = [0, 0, 0];
  let best = Infinity;
  let site: LocalGrade | undefined;
  for (let f = 0; f < 6; f++) {
    for (let j = 4; j < side - 4; j += 4) {
      for (let i = 4; i < side - 4; i += 4) {
        const a = (f * side + j) * side + i;
        const b = a + side;
        if (Math.min(texels[a], texels[a+1], texels[b], texels[b+1]) < 60 ||
            Math.max(rivers[a], rivers[a+1], rivers[b], rivers[b+1]) > 0) continue;
        const dx = (texels[a+1] + texels[b+1] - texels[a] - texels[b]) / 2;
        const dy = (texels[b] + texels[b+1] - texels[a] - texels[a+1]) / 2;
        const slope = Math.hypot(dx, dy) * (side - 1) / (r * Math.PI / 2);
        domainPoint(layout, f, (i + 0.5) / (side - 1), (j + 0.5) / (side - 1), point, up);
        if (up[0]*sun[0] + up[1]*sun[1] + up[2]*sun[2] < 0.45) continue;
        const heightM = (texels[a] + texels[a+1] + texels[b] + texels[b+1]) / 4;
        const distance = Math.hypot(point[0] - region.x, point[1] - region.y, point[2] - region.z);
        const score = Math.abs(slope - 0.1) * 120 + distance / 90000 + heightM / 3000;
        if (score < best) {
          best = score;
          site = { direction: [...up], heightM, radiusM: 48, shoulderM: 52 };
        }
      }
    }
  }
  return site && new Outpost({ ...site, control: new GradeControl(24) }, r);
}

/** Local Y is the pad normal. One draw for the hangar, control tower, apron and solar racks. */
export class Outpost extends Group {
  readonly upAxis: Vector3;
  private readonly parts = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 128);

  constructor(readonly grade: LocalGrade, radius: number) {
    super();
    this.upAxis = new Vector3(...grade.direction);
    this.position.copy(this.upAxis).multiplyScalar(radius + grade.heightM);
    const east = new Vector3(0, 1, 0).cross(this.upAxis).normalize();
    this.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(east, this.upAxis, east.clone().cross(this.upAxis)));
    let count = 0;
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => {
      this.parts.setMatrixAt(count, new Matrix4().makeScale(w, h, d).setPosition(x, y + h / 2, z));
      this.parts.setColorAt(count++, new Color(color));
    };
    const white = '#e1e6de', steel = '#485466', glass = '#143547', orange = '#ff7427';
    box(0,-0.4,0,66,0.65,54,'#777e7c');
    box(-13,0.25,-9,32,10,22,white);
    box(-13,10.25,-9,33,0.6,23,steel);
    box(-13,0.25,2,24,8,0.5,steel);
    for (let j = 0; j < 5; j++) box(-13,1+j*1.5,2.3,23,0.17,0.2,glass);
    box(-13,8.4,2.2,29,1,0.6,orange);
    for (const x of [-29,-26,0,3]) box(x,0.25,2,0.6,10,1,steel);
    box(9,0.25,-13,8,15,8,white);
    box(9,15,-13,12,1,12,orange);
    box(9,16,-13,11,4,11,glass);
    box(9,20,-13,12,0.8,12,white);
    box(9,20,-13,0.4,8,0.4,steel);
    box(9,28,-13,0.7,1,0.7,orange);
    for (const x of [20,27]) for (let j = 0; j < 4; j++) {
      box(x,0.25,-20+5*j,2,1.6,2,steel);
      box(x,1.85,-20+5*j,6.7,0.3,4.6,'#25457b');
    }
    box(13,0.25,13,22,0.08,22,steel);
    for (const sign of [-1,1]) {
      box(13+sign*9,0.34,13,0.4,0.04,18,orange);
      box(13,0.34,13+sign*9,18,0.04,0.4,orange);
      box(13+sign*3,0.34,13,1.5,0.04,10,white);
      box(-13+sign*10,0.26,15,0.4,0.04,22,white);
    }
    box(13,0.34,13,6,0.04,1.5,white);
    for (let j=0; j<6; j++) box(-13,0.26,5+j*4,0.5,0.04,2,orange);
    this.parts.count = count;
    this.add(this.parts);
  }

  release(): void {
    this.removeFromParent();
    this.parts.dispose();
    this.parts.geometry.dispose();
    this.parts.material.dispose();
  }
}
