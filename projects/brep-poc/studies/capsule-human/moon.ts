import * as T from 'three';

const pi = Math.PI;
const ball = new T.SphereGeometry(1, 36, 24);
const materials = new Map<string, T.MeshStandardMaterial>();
function clay(col: string) {
  if (!materials.has(col))
    materials.set(
      col,
      new T.MeshStandardMaterial({ color: col, roughness: 0.86 }),
    );
  return materials.get(col)!;
}
function oval(
  parent: T.Object3D,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h = w,
  d = w,
) {
  const mesh = new T.Mesh(ball, clay(c));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}

export function shadow(scene: T.Scene) {
  const mat = new T.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    uniforms: { opacity: { value: 1 } },
    vertexShader: `varying vec2 q;
      void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 q;uniform float opacity;
      void main(){gl_FragColor=vec4(.21,.1,.14,opacity*pow(max(0.,1.-dot(q,q)),3.));}`,
  });
  const plane = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  plane.rotation.x = -pi / 2;
  scene.add(plane);
  return (
    x: number,
    z: number,
    w: number,
    d: number,
    opacity: number,
    yaw = 0,
  ) => {
    plane.position.set(x, 0.7, z);
    plane.scale.set(w, d, 1);
    plane.rotation.z = yaw;
    mat.uniforms.opacity.value = opacity;
  };
}

// A miniature moon garden with the backdrop much farther away than the trail.
export function moon(scene: T.Scene) {
  const sky = document.createElement('canvas');
  sky.width = 1536;
  sky.height = 900;
  const ctx = sky.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 570);
  grad.addColorStop(0, '#62689f');
  grad.addColorStop(0.53, '#ebacc1');
  grad.addColorStop(1, '#ffddb9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, sky.width, sky.height);
  let seed = 177;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 108; i++) {
    const x = rand() * 1536,
      y = rand() * 390,
      r = 1 + rand() * 1.8;
    ctx.fillStyle = 'rgba(255,244,212,' + (0.25 + rand() * 0.75) + ')';
    ctx.beginPath();
    if (i % 8 === 0) {
      for (let j = 0; j < 8; j++) {
        const size = (j % 2 ? 1 : 3.8) * r;
        ctx.lineTo(
          x + size * Math.cos((j * pi) / 4),
          y + size * Math.sin((j * pi) / 4),
        );
      }
    } else ctx.arc(x, y, r, 0, pi * 2);
    ctx.fill();
  }
  const texture = new T.CanvasTexture(sky);
  texture.colorSpace = T.SRGBColorSpace;
  scene.background = texture;
  const key = new T.DirectionalLight(0xffe6ce, 2.1);
  key.position.set(0.56, 1, 0.68);
  scene.add(key, new T.HemisphereLight(0xfff8ee, 0xf6c0ad, 1.61));
  const floor = new T.Mesh(new T.PlaneGeometry(12000, 10000), clay('#f3c798'));
  floor.rotation.x = -pi / 2;
  floor.position.set(0, 0, 3920);
  scene.fog = new T.FogExp2('#ffd7bd', 0.00023);
  const horizon = new T.Group();
  horizon.add(floor);
  scene.add(horizon);
  for (let j = 0; j < 3; j++) {
    for (let x = -2600; x <= 2600; x += 285) {
      const h = 115 + rand() * 190;
      oval(
        horizon,
        ['#b091a4', '#d29494', '#f3ae8b'][j],
        x,
        -h * 0.61,
        -1610 + j * 360,
        310 + rand() * 210,
        h,
        300,
      );
    }
  }
  const planet = new T.Group();
  horizon.add(planet);
  planet.rotation.z = 0.32;
  planet.rotation.x = 0.17;
  oval(planet, '#ffa35e', 0, 0, 0, 64);
  const rings = new T.Mesh(
    new T.TorusGeometry(98, 6, 14, 100),
    clay('#ffe6aa'),
  );
  rings.rotation.x = pi / 2;
  planet.add(rings);
  const satellite = oval(horizon, '#ffdfbb', -280, 215, -1350, 17);

  for (let i = 0; i < 249; i++) {
    const x = rand() * 4100 - 1230;
    const z = rand() * 2250 - 660;
    const lateral = z - 0.47 * x;
    const outside = lateral > 700 || lateral < -365;
    const r = outside ? 10 + rand() * 42 : 2 + rand() * 5;
    const col = ['#e59c77', '#e7b08e', '#ffe1b6', '#c78169'][i % 4];
    oval(scene, col, x, 0, z, r * 1.44, r * 0.79, r).rotation.y = rand() * pi;
    if (outside) {
      shadow(scene)(x - r * 0.46, z - r * 0.3, 2.6 * r, 1.88 * r, 0.29);
    }
    if (outside && i % 4 === 0 && lateral > -600 && (z < 0 || z > 1000)) {
      for (let j = -1; j <= 1; j++) {
        const h = 29 + rand() * 41;
        const leaf = oval(
          scene,
          j ? '#529696' : '#71b2ac',
          x + j * 16,
          h * 0.72,
          z - 42,
          12,
          h,
          12,
        );
        leaf.rotation.z = -j * 0.43;
        oval(scene, '#fd9146', x + j * 29, h * 1.54, z - 42, 10);
      }
    }
  }
  const heartShape = new T.Shape();
  heartShape.moveTo(0, -19);
  heartShape.bezierCurveTo(-42, 9, -14, 30, 0, 13);
  heartShape.bezierCurveTo(14, 30, 42, 9, 0, -19);
  const heart = new T.Mesh(
    new T.ExtrudeGeometry(heartShape, {
      depth: 6,
      bevelThickness: 4,
      bevelSize: 3,
      bevelSegments: 5,
    }),
    clay('#fc4661'),
  );
  scene.add(heart);
  return (
    x: number,
    z: number,
    yaw: number,
    width: number,
    t: number,
    love: number,
  ) => {
    horizon.position.set(x, 0, z);
    horizon.rotation.y = yaw;
    const aspect = innerWidth / innerHeight;
    texture.repeat.set(Math.min(1, aspect * 0.59), Math.min(1, 1.7 / aspect));
    texture.offset.set((1 - texture.repeat.x) / 2, 1 - texture.repeat.y);
    planet.position.set(-0.274 * width, 182, -1240);
    satellite.position.set(0.38 * width, 164, -1350);
    heart.visible = love > 0;
    heart.scale.setScalar(love * (1 + 0.09 * Math.sin(11 * t)));
    heart.position.set(-84, 240 + 47 * (t - 4.22), 93);
    heart.rotation.set(0, 0.25 * Math.sin(4 * t), -0.16);
  };
}
