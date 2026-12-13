import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {chromium,devices,webkit} from 'playwright';
import {inspectMap} from './map.mjs';

const {values}=parseArgs({options:{
  url:{type:'string',default:'https://ak-innovation-aspirant.github.io/community-navigate/sterling-villa-grande/'},
  output:{type:'string',default:'test-results/sterling-stress'},
}});
const {url,output}=values;
await mkdir(output,{recursive:true});
const root=new URL('../communities/sterling-villa-grande/',url);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const scenarios=[
  ['A1','B73','A1','A2','A1','C122','A1'],
  ['B65','A1','B85','A1','B29','A1','C8','A1'],
  ['D1','C21','A1','B83','A1','A4','A1'],
];
const targetIds=['A1','B65','B85','B29','C8'];
const results=[];
const all=await Promise.allSettled([
  exercise('chromium',chromium,devices['Pixel 7'],{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}),
  exercise('webkit',webkit,devices['iPhone 13'],{}),
]);
await writeFile(join(output,'stress-results.json'),JSON.stringify({results,engines:all.map(r=>
  r.status==='fulfilled'?r.value:{error:String(r.reason)})},null,2));
if(all.some(r=>r.status==='rejected') || results.some(r=>r.error)) process.exitCode=1;
console.log('Stress route checks:',results.length,'failures:',results.filter(r=>r.error).length);

async function exercise(engine,driver,profile,launch) {
  const browser=await driver.launch(launch);
  try {
    for(const condition of ['normal','delayed']) {
      const context=await browser.newContext({...profile,deviceScaleFactor:1});
      try {
        if(condition==='delayed') await context.route('**/*',async route=>{
          const request=route.request();
          const responseDelay=request.resourceType()==='document'?350:
            request.resourceType()==='script'?550:/\/communities\//.test(request.url())?800:0;
          if(responseDelay) await delay(responseDelay);
          await route.continue();
        });
        const data=await context.request.get(new URL('approaches.geojson',root).href);
        assert.ok(data.ok());
        const approaches=Object.fromEntries((await data.json()).features.map(f=>[f.properties.id,f.geometry.coordinates]));
        const page=await context.newPage();
        const diagnostics=[];
        page.on('pageerror',error=>diagnostics.push(error.message));
        page.on('console',message=>{if(message.type()==='error') diagnostics.push(message.text());});
        page.on('requestfailed',req=>diagnostics.push(req.url()+' '+req.failure()?.errorText));
        page.on('response',res=>{if(res.status()>=400) diagnostics.push(res.url()+' '+res.status());});
        async function open() {
          const res=await page.goto(url,{waitUntil:'domcontentloaded'});
          assert.ok(res?.ok());
        }
        async function select(id,method) {
          const input=page.getByRole('combobox',{name:'Destination'});
          await input.fill(id);
          if(method==='tap') await page.getByRole('option',{name:new RegExp(`^${id}(?:\\s|$)`)}).tap();
          else await input.press('Enter');
          await page.getByRole('heading',{name:'Villa '+id,exact:true}).waitFor();
        }
        async function verify(id,flow,method) {
          const row={engine,condition,flow,method,id,diagnostics:[...diagnostics],frames:[]};
          try {
            await page.locator('.map-canvas[data-ready=true]').waitFor();
            const selection=page.getByRole('region',{name:'Selected destination'});
            row.distance=await selection.locator('.distance strong').textContent();
            assert.match(row.distance,/^[1-9]\d* m$/);
            if(id==='A1') assert.equal(row.distance,'424 m');
            for(let attempt=0;attempt<8;attempt++) {
              const frame=await page.evaluate(inspectMap,{expected:approaches[id],shape:[]});
              row.frames.push(frame);
              if(!frame.moving && frame.selected===id && frame.destination && frame.orange && frame.blue>0 &&
                  frame.samples>0 && frame.painted>=Math.ceil(frame.samples*.75) && frame.frame &&
                  frame.stray<=Math.max(5,frame.blue/60)) {
                if(targetIds.includes(id) && (flow==='cold' || flow==='rapid-0')) {
                  await page.screenshot({path:join(output,`${engine}-${condition}-${flow}-${method}-${id}.png`)});
                }
                return;
              }
              await delay(145);
            }
            throw new Error('Route did not settle with the expected painted line and destination');
          } catch(error) {
            row.error=String(error);
            await page.screenshot({path:join(output,`${engine}-${condition}-${flow}-${method}-${id}-failure.png`)}).catch(()=>{});
          } finally {
            results.push(row);
          }
        }
        for(const method of ['tap','enter']) {
          for(const id of targetIds) {
            await open();
            await select(id,method); // Search can become available before the map finishes loading.
            await verify(id,'cold',method);
          }
          await open();
          for(let i=0;i<scenarios.length;i++) {
            const sequence=scenarios[i];
            // Transition immediately after the UI confirms selection. No wait for the intervening map animations.
            for(const id of sequence) await select(id,method);
            await verify(sequence.at(-1),'rapid-'+i,method);
          }
        }
      } finally {
        await context.close();
      }
    }
    return engine;
  } finally {
    await browser.close();
  }
}
