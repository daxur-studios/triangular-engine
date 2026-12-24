import * as T from 'three';

/** A moored harbour tug. Local X runs from the stern to the bow. */
export function tug() {
  const hull=new T.Group();
  const paint=(color:number)=>new T.MeshStandardMaterial({color,flatShading:true,side:T.DoubleSide});
  const coal=paint(0x162334), red=paint(0xc83c20), gold=paint(0xffae19);
  const cream=paint(0xfff3d6), teal=paint(0x047487), glass=paint(0x11476a);
  function part(geo:T.BufferGeometry,m:T.Material,x:number,y:number,z=0) {
    const mesh=new T.Mesh(geo,m);
    mesh.position.set(x,y,z);
    hull.add(mesh);
    return mesh;
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material) {
    return part(new T.BoxGeometry(w,h,d),m,x,y,z);
  }
  function post(x:number,base:number,z:number,h:number,r:number,m:T.Material) {
    return part(new T.CylinderGeometry(r,r,h,12),m,x,base+h/2,z);
  }
  const rim=[[-3.7,-.86],[-3.2,-1.28],[1.94,-1.28],[3.15,-.94],[4.2,0],
             [3.15,.94],[1.94,1.28],[-3.2,1.28],[-3.7,.86]];
  function band(y:number,h:number,scale:number,top:number,m:T.Material) {
    const points:number[]=[];
    function at(i:number,s:number,b:number) {
      const [x,z]=rim[i%rim.length];
      return [x*s,y+b+Math.max(0,x-1.8)**2*.053,z*s];
    }
    for(let i=0;i<rim.length;i++) {
      const a=at(i,scale,0),b=at(i+1,scale,0),c=at(i+1,top,h),d=at(i,top,h);
      points.push(...a,...b,...c,...a,...c,...d,0,y+h,0,...d,...c);
      if(y<0) points.push(0,y,0,...a,...b);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.computeVertexNormals();
    part(geo,m,0,0);
  }
  band(-.36,.92,.68,.96,red);
  band(.56,.62,.96,1,teal);
  band(1.18,.16,1.03,1.03,coal);
  band(1.34,.09,1,1,cream);
  box(.24,1.9,0,3,.94,1.8,gold);
  box(.51,2.43,0,2.44,.16,2.09,coal);
  box(.51,2.96,0,2.24,.98,1.85,cream);
  for(const side of [-1,1]) {
    for(let i=0;i<3;i++) box(-.21+i*.72,3.06,side*.94,.6,.57,.04,glass);
    for(let i=0;i<4;i++) box(-.86+i*.7,2.01,side*.91,.4,.29,.04,coal);
    box(1.64,3.06,side*.44,.04,.57,.75,glass);
    for(const x of [-2.94,-1.86,1.53,2.58]) {
      const z=side*(x>2?1.18:1.29);
      part(new T.TorusGeometry(.29,.108,8,20),coal,x,.98,z);
      post(x,1.38,z,.19,.025,cream);
    }
    part(new T.TorusGeometry(.245,.07,8,28),red,.36,2.46,side*1.09);
    for(const x of [-3.13,-2.52,-1.91]) post(x,1.39,side*1.12,.53,.024,cream);
    box(-2.52,1.91,side*1.12,1.32,.04,.045,cream);
  }
  box(.51,3.49,0,2.57,.17,2.16,gold);
  post(-1.67,1.41,0,1.67,.335,coal);
  post(-1.67,2.53,0,.34,.345,red);
  post(.26,3.53,0,1.42,.043,cream);
  box(.26,4.39,0,.88,.055,.055,cream);
  box(-.06,4.74,0,.54,.28,.025,red);
  post(.26,4.94,0,.11,.076,new T.MeshBasicMaterial({color:0xfffaab}));
  return hull;
}

export function mooringPose(hull:T.Group,p:Float64Array) {
  const right=new T.Vector3(),across=new T.Vector3(),v=new T.Vector3();
  hull.position.set(0,0,0);
  for(let i=0;i<8;i++) {
    v.fromArray(p,3*i);
    hull.position.add(v);
    right.addScaledVector(v,i<4?-1:1);
    across.addScaledVector(v,i%2?1:-1);
  }
  hull.position.multiplyScalar(.125);
  const up=across.clone().cross(right).normalize();
  hull.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right.normalize(),up,across.normalize()));
  return Math.acos(T.MathUtils.clamp(up.y,-1,1))*180/Math.PI;
}
