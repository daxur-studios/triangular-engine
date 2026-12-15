import { defineVideo } from '@daxur-studios/stop-motion-ui';
import { kokoroNarration } from '../kokoro-narration.mjs';
import ready from '../inhabited-ready.cjs';

export default defineVideo({
  baseURL:'http://triangular-demo.localhost:4200',
  viewport:{width:1440,height:810},
  browser:{channel:'chrome',args:['--use-angle=d3d11','--enable-unsafe-webgpu','--ignore-gpu-blocklist']},
  captureFps:30,
  pointer:{x:99,y:610},
  audioProvider:kokoroNarration(),
  segments:[
    {id:'land',caption:'Seed 17    /    Roads between rivers',
      narration:'Look past the first two towns. The pale roads now lead to other river crossings.'},
    {id:'depart',caption:'01    /    Follow the road',
      narration:'Imagine taking grain to the next market. Follow the road out of the pine forest.'},
    {id:'arrive',caption:'02    /    Through the clearing',
      narration:'Watch the bend around the stream. Look for the striped awning and the two towers across the bridge.'},
    {id:'zoom',caption:'03    /    From orbit to the bridge',
      narration:'Now keep an eye on that crossing as we fly in from orbit. The forest resolves into individual trees.'},
    {id:'region',caption:'04    /    Back to the region',
      narration:'Whoever controls a bridge here could affect several towns along the same route.'}
  ],
  async ready(page) {
    await page.goto('/planet-showcase?seed=17&detail=world');
    const button=name=>page.getByRole('button',{name,exact:true});
    await button('Towns').waitFor({timeout:90000});
    await page.waitForFunction(()=>window.ng.getComponent(document.querySelector('app-planet-showcase')).ready());
    await page.reload();
    await button('Follow road').waitFor({timeout:90000});
    await page.addStyleTag({content:'app-planet-showcase section:has(input[aria-label="Distance"]) {margin-bottom:74px;zoom:0.85} .capture-controls {display:none!important}'});
    await page.waitForFunction(()=>{
      const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
      return c.valleyReady() && c.population()?.costs.cached && c.land()?.terrain()?.stats.drawn;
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
    await video.segment('land',async()=>{await video.hold(5500);});
    await video.segment('depart',async()=>{await click('Follow road');await video.hold(6900);});
    await video.segment('arrive',async()=>{
      await page.waitForFunction(()=>!window.ng.getComponent(document.querySelector('app-planet-showcase')).trip);
      await video.hold(2400);
    });
    await video.segment('zoom',async()=>{await click('Fly');await video.hold(9000);});
    await video.segment('region',async()=>{
      await page.waitForFunction(()=>{
        const c=window.ng.getComponent(document.querySelector('app-planet-showcase'));
        return c.zoom()===1 && c.tourStart===undefined;
      },undefined,{timeout:18000});
      await video.hold(1300);
    });
  },
});
