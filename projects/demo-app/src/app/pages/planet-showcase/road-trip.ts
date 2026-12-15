import { CatmullRomCurve3, Vector3, type PerspectiveCamera } from 'three';
import { RADIUS } from './inlet';
import { miniatureScale as unit } from './valley-layout';
import type { SettlementMap } from './settled-world';

/** The regional camera holds a fixed compass bearing along the road. The
 * camera target follows the bends and backs off midway to show both ends. */
export class RoadTrip {
  readonly start=performance.now();
  readonly from:number;
  readonly to:number;
  private readonly path:CatmullRomCurve3;
  private readonly across:Vector3;
  private readonly rise:number;

  constructor({sites,roads}:SettlementMap,index:number) {
    const {a,b,line}=roads[index];
    this.from=a;
    this.to=b;
    const start=sites[a].origin, end=sites[b].origin;
    this.path=new CatmullRomCurve3([start,...line,end]);
    this.across=end.clone().sub(start);
    this.rise=this.across.length()*0.52;
  }

  place(camera:PerspectiveCamera,t:number) {
    const u=0.5-0.5*Math.cos(Math.PI*t);
    const target=this.path.getPointAt(u).normalize().multiplyScalar(RADIUS+4*unit);
    const up=target.clone().normalize(), back=this.across.clone().cross(up).normalize();
    const mid=Math.sin(Math.PI*t)**2, pitch=0.74+0.55*mid, distance=171*unit+this.rise*mid;
    camera.up.copy(up);
    camera.position.copy(target).addScaledVector(up,Math.sin(pitch)*distance)
      .addScaledVector(back,Math.cos(pitch)*distance);
    camera.lookAt(target);
    camera.near=distance*0.01;
    camera.fov=44;
    camera.updateProjectionMatrix();
  }
}
