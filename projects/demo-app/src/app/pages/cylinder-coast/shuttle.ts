import { CommandBatch, MOVE_ZERO, STEP_SECONDS, World } from '@daxur-studios/ribcage';
import { Vector3 } from 'three';
import { Address, radius } from './habitat';
import { depth, inertial, local, roof, width } from './dock';

// Twin running rails on the roof. All dimensions are reference metres.
export const gauge = 21, axle = 32, rail = roof + 24, railRadius = 2, shoe = 9;
export const railEnd = 420;
const start = -145, drop = 19, mass = 100;
const firstRail = 9, firstBeam = 18;
export const firstShoe = firstRail + 4;
const sign = (i: number, bit: number) => (i & bit ? 1 : -1);

/** Four sliding shoes on a braced chassis. The solver owns the normal reaction.
 * Velocities in this contact group are relative to the rotating deck. Transport
 * both vessels together between steps, including when the building is edited. */
export class Shuttle {
  readonly feet = Array.from({length:4}, () => new Vector3());
  readonly centre = new Vector3();
  speed = 0;
  drive: -1 | 0 | 1 = 0;
  contacts = 0;
  landed = false;
  losses = 0;
  maxGap = 0;
  private readonly previous = new Vector3();
  private readonly previousX = new Float64Array(4);
  private readonly point = new Vector3();

  constructor(private readonly scale: number) {
    this.reset();
  }

  private reset() {
    this.drive = this.speed = this.contacts = this.losses = this.maxGap = 0;
    this.landed = false;
    this.centre.set(0, rail + railRadius + shoe + drop, start);
    this.previous.copy(this.centre);
    this.feet.forEach((p,i) => p.copy(this.centre).add(new Vector3(sign(i,1)*gauge,0,sign(i,2)*axle)));
    this.feet.forEach((p,i) => this.previousX[i]=p.x);
  }

  build(cmd: CommandBatch, site: Address) {
    const node = (x: number,y: number,z: number,inv: number,r: number) => {
      const p = inertial(local(site,x,y,z),0,this.scale);
      cmd.addNode(p.x,p.y,p.z,inv,r*this.scale);
    };
    const beam = (a:number,b:number,length:number) => cmd.addBeam(a,b,{
      rest:length*this.scale,compliance:0,damping:0,yieldStrain:1,breakStrain:2
    });
    // Append to the eight corner nodes and eighteen frame beams.
    for (let i=0;i<4;i++) node(sign(i,1)*gauge,rail,sign(i,2)*railEnd,0,railRadius);
    for (let i=0;i<2;i++) beam(firstRail+i,firstRail+i+2,railEnd*2);
    for (let i=0;i<4;i++) beam(5+i,firstRail+i,Math.hypot(width/2-gauge,depth/2-railEnd,rail-roof));
    for (const p of this.feet) node(p.x,p.y,p.z,1/mass,shoe);
    for (let i=0;i<4;i++) for(let j=i+1;j<4;j++)
      beam(firstShoe+i,firstShoe+j,this.feet[i].distanceTo(this.feet[j]));
    cmd.setCollide('beams',firstBeam,[true,true]);
    cmd.setCollide('nodes',firstShoe,[true,true,true,true]);
    cmd.setContact(0,4);
  }

  relaunch(cmd: CommandBatch,world: World,site: Address,spin:number) {
    this.reset();
    const p=this.feet[0];
    const delta = inertial(local(site,p.x,p.y,p.z),spin,this.scale)
      .sub(this.point.fromArray(world.positions(),firstShoe*3));
    cmd.sendMove([delta.x,delta.y,delta.z],[0,0,0],[{node:firstShoe, mode:MOVE_ZERO}]);
  }

  forces(cmd: CommandBatch,site:Address,spin:number,omega:number) {
    const angle = spin + site.s / radius, c = Math.cos(angle), s = Math.sin(angle);
    const {scale,drive,speed,centre} = this;
    const vz=speed, vy=(centre.y-this.previous.y)*scale/STEP_SECONDS;
    const room=Math.max(0, (railEnd-axle-35-centre.z*drive)*scale);
    const target=drive*Math.min(48*Math.sqrt(scale),Math.sqrt(2*7*room));
    // Longitudinal motor and brake, including hill hold. No normal constraint
    // or height correction here. A lateral guide keeps the shoes over the rails.
    const motor=this.contacts===4 ? Math.max(-12,Math.min(12,(target-vz)*4)) : 0;
    this.feet.forEach(({x,y,z},i)=>{
      const vx=(x-this.previousX[i])*scale/STEP_SECONDS;
      this.previousX[i]=x;
      const fx= -80*(x-sign(i,1)*gauge)*scale-14*vx;
      const fy=omega**2*(site.h+y-radius)*scale-2*omega*vz;
      const fz=omega**2*z*scale+2*omega*vy+motor-(this.contacts===4 ? omega**2*centre.z*scale+2*omega*vy : 0);
      cmd.addForce(firstShoe+i,mass*fx,mass*(fy*c+fz*s),mass*(fz*c-fy*s));
    });
    this.previous.copy(centre);
  }

  read(world: World,site:Address,spin:number) {
    const angle=spin+site.s/radius,c=Math.cos(angle),s=Math.sin(angle);
    const pos=world.positions(), pairs=world.craftPairs();
    this.centre.set(0,0,0);
    let mask=0,gap=0;
    for(let i=0;i<pairs.kind.length;i++) {
      const index=pairs.a[i]-firstShoe;
      if (pairs.kind[i]!==1 || index<0 || index>=4 || pairs.b[i]!==firstBeam+(index&1)) continue;
      const distance=Math.abs(pairs.gap[i]);
      if(distance<0.001) mask|=1<<index;
      gap=Math.max(gap,distance);
    }
    this.contacts=0;
    this.feet.forEach((p,i)=>{
      const {x,y,z}=this.point.fromArray(pos,(firstShoe+i)*3).divideScalar(this.scale);
      p.set(x-site.x,y*c-z*s+radius-site.h,y*s+z*c);
      this.centre.addScaledVector(p,0.25);
      if(mask&(1<<i)) this.contacts++;
    });
    this.speed=(this.centre.z-this.previous.z)*this.scale/STEP_SECONDS;
    if(this.contacts===4) this.landed=true;
    if(this.landed) {
      if(this.contacts!==4) this.losses++;
      this.maxGap=Math.max(this.maxGap,gap);
    }
  }
}
