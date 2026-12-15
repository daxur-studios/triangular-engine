import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import ready from '../inhabited-ready.cjs';

const seed = Number(process.env.SHOWCASE_SEED ?? 3);
const segments = {
  3:[
    {id:'land',caption:'01    /    Seed 3    ·    River country',
      narration:'Each pair of towns needs a river crossing and enough dry land for two streets.'},
    {id:'in',caption:'Seed 3    /    From coast to crossing',
      narration:'Follow the red and teal roofs inland. The wider the river, the longer the bridge has to be.'},
    {id:'out',caption:'Seed 3    /    From trees to woodland',
      narration:'Watch the woods on the way up. Individual trees give way to painted crowns in the same places.'},
  ],
  17:[
    {id:'land',caption:'02    /    Seed 17    ·    Settled coast',
      narration:'On seed seventeen, several crossings fit on the same stretch of coast.'},
    {id:'towns',caption:'Seed 17    /    Street frontage',
      narration:'Look at the gap between the forest and the street. The trees leave space for homes and fields.'},
    {id:'next',caption:'Seed 17    /    Another river',
      narration:'Here is another crossing on the same planet. Both banks have to pass the same checks.'},
  ],
  42:[
    {id:'land',caption:'03    /    Seed 42    ·    The snow line',
      narration:'On seed forty two, the river runs right along the edge of the snow.'},
    {id:'in',caption:'Seed 42    /    A narrower reach',
      narration:'The pines stop at the clearing, and the road bends to meet a shorter bridge.'},
    {id:'out',caption:'Seed 42    /    Back to orbit',
      narration:'The roads connect each pair. You can still see the gaps where a longer trade route could join the towns together.'},
  ],
}[seed];
if (!segments) throw Error('Set SHOWCASE_SEED to 3, 17 or 42');

export default defineVideo({
  baseURL:'http://triangular-demo.localhost:4200',
  viewport:{width:1440,height:810},
  browser:{channel:'chrome',args:['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist']},
  captureFps:30,
  pointer:{x:99,y:610},
  audioProvider:kokoroNarration(),
  segments,
  async ready(page) {
    await page.goto('/planet-showcase?seed='+seed+'&detail=world');
    const button=name=>page.getByRole('button',{name,exact:true});
    await button('Towns').waitFor({timeout:90000});
    await page.addStyleTag({content:'app-planet-showcase section:has(input[aria-label="Distance"]) {margin-bottom:74px;zoom:0.85} .capture-controls {display:none!important}'});
    await page.waitForFunction(()=>{
      const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
      return c.valleyReady() && c.population()?.sites.length>1 && c.land()?.terrain()?.stats.drawn;
    });
    await button('Towns').click();
    await ready(page);
    await button('Globe').click();
    await page.evaluate(async()=>{
      const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
      await new Promise(resolve=>{
        let n=0;
        const sub=c.engine.renderComplete$.subscribe(()=>{if(++n===150){sub.unsubscribe();resolve();}});
      });
    });
    await button('Region').click();
    await ready(page);
  },
  async run({page,video}) {
    const click=name=>video.click(page.getByRole('button',{name,exact:true}));
    await video.segment('land',async()=>{await video.hold(5600);});
    if(seed===17){
      await video.segment('towns',async()=>{await click('Towns');await video.hold(6500);});
      await video.segment('next',async()=>{
        await click('›');
        await page.waitForFunction(()=>window.ng.getComponent(document.querySelector('app-planet-showcase')).focus()===1);
        await video.hold(4800);
        await click('Region');
        await video.hold(2400);
      });
    }else{
      await video.segment('in',async()=>{await click('Fly');await video.hold(8800);});
      await video.segment('out',async()=>{
        await page.waitForFunction(()=>{
          const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
          return c.zoom()===1 && c.tourStart===undefined;
        },undefined,{timeout:18000});
        await video.hold(1300);
      });
    }
  },
});
