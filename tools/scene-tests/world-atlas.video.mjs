import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import ready from '../inhabited-ready.cjs';

export default defineVideo({
  baseURL:'http://triangular-demo.localhost:4200',
  viewport:{width:1440,height:810},
  browser:{channel:'chrome',args:['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist']},
  captureFps:30,
  pointer:{x:100,y:588},
  audioProvider:kokoroNarration(),
  segments:[
    {id:'natural',caption:'01    /    River country     •     Irregular cells',
      narration:'Watch the roads around these two settlements. Here are the natural cell boundaries.'},
    {id:'regular',caption:'02    /    Same terrain     •     Regular cells',
      narration:'Switch to hexagons. The forests and river stay put. Both grids use the same route finder.'},
    {id:'open',caption:'03    /    Follow the gold circle',
      narration:'That gold circle marks our crossing. Keep an eye on it as the globe unfolds.'},
    {id:'detail',caption:'04    /    A closer look at the crossing',
      narration:'Zoom in on the flat map. The roofs and forests are painted onto the ground here.'},
    {id:'pan',caption:'05    /    Shift the map east',
      narration:'Move the map east. The crossing heads towards the edge. The world underneath stays connected.'},
    {id:'centre',caption:'06    /    Bring the crossing home',
      narration:'Now bring the crossing back to the centre, and compare the irregular cells again.'},
    {id:'return',caption:'07    /    Back to the river',
      narration:'Hide the borders, fold the map back up, and return to the same roads.'}
  ],
  async ready(page) {
    await page.goto('/planet-showcase?seed=17&detail=world');
    await page.waitForFunction(()=>{
      const element=document.querySelector('app-planet-showcase');
      return element && window.ng?.getComponent(element)?.startup.combined;
    },undefined,{timeout:90000});
    await page.addStyleTag({content:'app-planet-showcase section:has(input) {margin-bottom:74px;zoom:0.85} .capture-controls {display:none!important}'});
    const button=name=>page.getByRole('button',{name,exact:true});
    await button('Region').click();
    await ready(page);
    await button('Hex').click();
    await button('Off').click();
  },
  async run({page,video}) {
    const click=name=>video.click(page.getByRole('button',{name,exact:true}));
    const settle=async (target)=>{
      await page.waitForFunction(t=>{
        const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
        return !c.animation && c.land().terrain().surface.morphState.morph===t &&
          c.sea().terrain().surface.morphState.morph===t;
      },target);
    };
    await video.segment('natural',async()=>{await video.hold(1500);await click('Voronoi');await video.hold(4300);});
    await video.segment('regular',async()=>{await click('Hex');await video.hold(6100);});
    await video.segment('open',async()=>{
      await click('Atlas');await video.hold(2100);await click('Flat map');await settle(1);await video.hold(1200);
    });
    await video.segment('detail',async()=>{
      await click('Off');await click('Zoom in');await video.hold(4700);await click('Fit map');await click('Hex');
    });
    await video.segment('pan',async()=>{
      await click('East 120°');await settle(1);await video.hold(3500);
    });
    await video.segment('centre',async()=>{
      await click('Centre crossing');await settle(1);await click('Voronoi');await video.hold(3500);
    });
    await video.segment('return',async()=>{
      await click('Off');await click('Sphere');await settle(0);await video.hold(800);
      await click('Exit atlas');
      // A clipped screenshot while screencasting changes the size of a captured frame.
      await page.waitForFunction(()=>{
        const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
        return !c.centre() && c.population().visible && c.land().terrain().stats.drawn && c.zoom()===0.68;
      });
      await video.hold(1700);
    });
  },
});
