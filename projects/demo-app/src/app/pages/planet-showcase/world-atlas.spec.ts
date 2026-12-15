import { PerspectiveCamera, Vector3 } from 'three';
import { buildPlanetGraphCore, findCellAt, findCellPath } from 'triangular-engine/worldgen';
import { crossingCentre, frameAtlas, regularGrid, wrapLongitude } from './world-atlas';

describe('Inhabited atlas', () => {
  const regular = regularGrid(17);
  const natural = buildPlanetGraphCore({seed:17,cellCount:1000,jitter:0.15,relaxationIterations:2});

  it('closes a geodesic sphere with 990 hexagons and twelve pentagons', () => {
    expect(regular.cells.filter(c => c.neighbors.length===6).length).toBe(990);
    expect(regular.cells.filter(c => c.neighbors.length===5).length).toBe(12);
    expect(regular.cells.every(c => c.corners.length===c.neighbors.length &&
      c.neighbors.every(id=>regular.cells[id].neighbors.includes(c.id)))).toBeTrue();
  });

  for (const graph of [natural,regular]) {
    it('takes the short route across the map cut on ' + graph.cells.length + ' cells', () => {
      const at = (deg:number) => findCellAt(graph, {x:Math.sin(deg*Math.PI/180),y:0,z:Math.cos(deg*Math.PI/180)}).id;
      const start = at(172), end = at(-172);
      const route = findCellPath(graph,start,end)!;
      expect(route[0]).toBe(start);
      expect(route.at(-1)).toBe(end);
      expect(route.length).toBeLessThan(9);
      expect(route.every((id,i)=>!i || graph.cells[id].neighbors.includes(route[i-1]))).toBeTrue();
    });
  }

  it('keeps the crossing direction centred through the bend and wraps longitude', () => {
    const camera = new PerspectiveCamera(44,16/9);
    const direction = new Vector3(0.001,0.37,-1).normalize();
    const centre = crossingCentre(direction);
    expect(wrapLongitude(181)).toBe(-179);
    expect(wrapLongitude(-181)).toBe(179);
    for (const morph of [0,0.25,0.5,0.75,1]) {
      frameAtlas(camera,centre,morph,1);
      expect(camera.getWorldDirection(new Vector3()).dot(direction)).toBeCloseTo(-1,8);
      expect(camera.near).toBeGreaterThan(0);
      expect(camera.far).toBeGreaterThan(camera.position.length());
    }
  });
});
