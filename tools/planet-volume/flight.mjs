import { eye } from './earth.mjs';

export const durations = [6500,4600,5300,4600,5300,4300,4500,4500];
export const titles = ['From orbit to the plateau','Under the arch','Resolution follows the camera',
  'Drilling across a face boundary','Through the new tunnel','Polar skylight',
  'Instant switch   /   10× slow motion','Blended switch   /   10× slow motion'];
export function view(shot,t) {
  const f = t*t*(3-2*t);
  let site=0, from, to, focus, cut=false;
  if (!shot) {
    const h = 72 * (15800000/72)**(1-f);
    from = [h*0.21,-127-h*0.24,h];
    focus = [from[0],from[1]+58,h*0.61];
    to = [0,0,19];
  } else if (shot===1) {
    from = [15-18*f,-144+178*t,72-58*Math.min(1,t*1.7)];
    focus = [from[0],Math.min(0,from[1]+58),from[2]*0.61];
    to = [0,80,9+13*f];
  } else if (shot===2) {
    site=1;
    from = [-88, -370, 435];
    to = [0,0,0];
    focus = [-185+370*f, 28, 36-12*Math.sin(t*Math.PI)];
  } else if (shot===3) {
    site=1;
    from = [-146+60*t,-52+53*f,63-36*f];
    to = [0,0,26];
    focus = [from[0]+49,from[1],27];
    cut=t>=0.42;
  } else if (shot===4) {
    site=1;
    from = [-86+184*t,1,27];
    to = [170,2,24];
    cut=true;
  } else if (shot>=6) {
    from = [60,-173,61];
    to = [0,0,19];
    focus = [0,-35,t*durations[shot]>=1800 ? 27 : 205];
  } else {
    site=2;
    from = [1,-98+103*t,23];
    to = [1,23,22+43*f];
    cut=true;
  }
  return {site,from:eye(site,...from),to:eye(site,...to),camera:eye(site,...(focus??from)),cut};
}
