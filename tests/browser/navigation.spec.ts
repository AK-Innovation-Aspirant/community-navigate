import {test,expect,type Page} from '@playwright/test';
import {mkdirSync,readFileSync} from 'node:fs';
import type {Arrival,Manifest,Network} from '../../src/community.ts';
import {calculateRoute,bearing,interpolate} from '../../src/routing.ts';
import {assessFix,roadMatch,simulatedFix,type Fix} from '../../src/positioning.ts';
import {inspectMap} from '../../tools/browser-audit/map.mjs';

const communityPath='/community-navigate/sterling-villa-grande/';
const bundle=new URL('../../public/communities/sterling-villa-grande/',import.meta.url);
const read=<T>(file:string):T=>JSON.parse(readFileSync(new URL(file,bundle),'utf8'));
const network=read<Network>('network.json');
const entrance=read<Manifest>('community.json').entranceNode;
const arrival=read<{features:{properties:Arrival}[]}>('approaches.geojson').features
  .find(feature=>feature.properties.id==='B73')!.properties;
const preview=calculateRoute(network,entrance,arrival,true)!;
const startFix=simulatedFix(preview,85,0);
const startMatch=roadMatch(network,startFix,true,startFix.heading)!;
const liveRoute=calculateRoute(network,startMatch,arrival,true)!;
const deviation=network.edges.flatMap(edge=>{
  if (liveRoute.legs.some(leg=>leg.edge.id===edge.id)) return [];
  const a=network.nodes[edge.a],b=network.nodes[edge.b];
  const fix:Fix={coord:interpolate(a,b,.5),accuracy:3,at:0,speed:4,heading:edge.ab?bearing(a,b):bearing(b,a)};
  const match=roadMatch(network,fix,true,fix.heading);
  const route=match?.edge===edge.id && calculateRoute(network,match,arrival,true);
  return route && Math.round(route.length)!==Math.round(liveRoute.length) ? [{fix,route}] : [];
})[0];

async function mockLocation(page:Page) {
  await page.addInitScript(()=>{
    document.addEventListener('DOMContentLoaded',()=>{
      document.documentElement.dataset.watchCount='0';
      document.documentElement.dataset.clearCount='0';
    });
    Object.defineProperties(navigator.geolocation,{
      watchPosition:{value:(success:PositionCallback,failure:PositionErrorCallback)=>{
        document.documentElement.dataset.watchCount='1';
        window.addEventListener('test-fix',event=>{
          const fix=(event as CustomEvent<Fix>).detail;
          const [longitude,latitude]=fix.coord;
          success({coords:{longitude,latitude,accuracy:fix.accuracy,heading:fix.heading,speed:fix.speed},timestamp:fix.at} as GeolocationPosition);
        });
        window.addEventListener('test-denial',()=>failure({code:1} as GeolocationPositionError),{once:true});
        window.addEventListener('test-unavailable',()=>failure({code:2} as GeolocationPositionError));
        return 7;
      }},
      getCurrentPosition:{value:(success:PositionCallback)=>{
        document.documentElement.dataset.probe='1';
        window.addEventListener('test-probe-fix',event=>{
          const fix=(event as CustomEvent<Fix>).detail;
          success({coords:{longitude:fix.coord[0],latitude:fix.coord[1],accuracy:fix.accuracy},timestamp:fix.at} as GeolocationPosition);
        },{once:true});
      }},
      clearWatch:{value:()=>{document.documentElement.dataset.clearCount='1';}},
    });
  });
}

async function sendFix(page:Page,fix:Fix) {
  await page.evaluate(fix=>window.dispatchEvent(new CustomEvent('test-fix',{detail:fix})),fix);
}

async function selectByEnter(page:Page) {
  const input=page.getByRole('combobox',{name:'Destination'});
  await input.fill('B73');
  await input.press('Enter');
}

test('production homepage lists communities and opens a refreshable navigation page',async({page,request})=>{
  const root='/community-navigate/';
  const community=root+'sterling-villa-grande/';
  const manifest=root+'communities/sterling-villa-grande/';
  const packageRequests:string[]=[];
  page.on('request',req=>{
    if (new URL(req.url()).pathname.startsWith(manifest)) packageRequests.push(req.url());
  });
  expect((await page.goto(root))?.ok()).toBeTruthy();
  await expect(page.getByRole('heading',{name:'Community Navigate',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Available communities'})).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Destination'})).toHaveCount(0);
  expect((await page.reload())?.ok()).toBeTruthy();
  const link=page.getByRole('link',{name:/Sterling Villa Grande/});
  await expect(link).toHaveAttribute('href',community);
  expect(packageRequests).toEqual([]);
  await link.click();
  await expect(page.getByRole('heading',{name:'Sterling Villa Grande'})).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(community);
  expect((await page.reload())?.ok()).toBeTruthy();
  await expect(page.getByRole('combobox',{name:'Destination'})).toBeVisible();
  expect((await request.get(root+'missing-community/')).status()).toBe(404);
  expect((await (await request.get(manifest+'community.json')).json()).id).toBe('sterling-villa-grande');
  const map=await request.get(manifest+'map.geojson');
  expect(map.ok()).toBeTruthy();
  expect((await map.json()).type).toBe('FeatureCollection');
});

test('direct community URL shows the map, and search previews a route without GPS',async({page})=>{
  await mockLocation(page);
  await page.goto(communityPath);
  await expect(page.getByRole('heading',{name:'Sterling Villa Grande'})).toBeVisible();
  const canvas=page.locator('.map-canvas');
  await expect(canvas).toHaveAttribute('data-ready','true',{timeout:20_000});
  expect((await canvas.boundingBox())!.height).toBeGreaterThan(300);
  const input=page.getByRole('combobox',{name:'Destination'});
  await input.fill('C122');
  await page.getByRole('option',{name:/C122/}).click();
  await expect(page.getByText('Estimated roadside location. Check the villa number.')).toBeVisible();
  await input.fill('B7');
  await page.getByRole('option',{name:/B73/}).click();
  await expect(page.getByRole('heading',{name:'Villa B73'})).toBeVisible();
  await page.getByRole('button',{name:'Clear destination'}).click();
  await selectByEnter(page);
  await expect(page.getByRole('heading',{name:'Villa B73'})).toBeVisible();
  await expect(page.locator('.distance strong')).toHaveText(`${Math.round(preview.length)} m`);
  await expect(page.getByRole('button',{name:'Start navigation'})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Simulate GPS'})).toHaveCount(0);
  await expect(page.locator('details.map-info')).toHaveJSProperty('open',false);
  await expect(page.locator('html')).toHaveAttribute('data-watch-count','0');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('permission denial keeps the gate preview available',async({page})=>{
  await mockLocation(page);
  await page.goto(communityPath);
  await selectByEnter(page);
  await page.getByRole('button',{name:'Start navigation'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-watch-count','1');
  await expect(page.getByRole('status')).toHaveText('Finding your location...');
  await page.evaluate(()=>window.dispatchEvent(new Event('test-denial')));
  await expect(page.getByRole('alert')).toHaveText('Enable location access to start navigation.');
  await expect(page.getByText('from main gate')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-clear-count','1');
});

test('live GPS waits for accuracy, starts away from the gate, reroutes and ends',async({page},testInfo)=>{
  const screenshots=process.env.CAPTURE_NAVIGATION==='1' && testInfo.project.name==='phone';
  async function capture(name:string) {
    if (!screenshots) return;
    await expect(page.locator('.map-canvas')).toHaveAttribute('data-ready','true',{timeout:20_000});
    await page.waitForTimeout(650);
    const folder='test-results/navigation-screenshots';
    mkdirSync(folder,{recursive:true});
    await page.screenshot({path:`${folder}/${name}.png`});
  }
  await mockLocation(page);
  await page.goto(communityPath);
  await capture('01-initial-map');
  await selectByEnter(page);
  await capture('02-route-preview');
  await page.getByRole('button',{name:'Start navigation'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-watch-count','1');
  const time=Date.now();
  await sendFix(page,{...startFix,accuracy:60,at:time-8500});
  await expect(page.getByRole('status')).toHaveText('Location uncertain. Move to an open area.');
  await sendFix(page,{...startFix,at:time-8000});
  await expect(page.locator('.distance strong')).toHaveText(`${Math.round(liveRoute.length)} m`);
  await expect(page.getByRole('status')).toContainText(/main drive/i);
  await expect(page.getByText(/reported accuracy/i)).toHaveCount(0);
  await capture('03-active-navigation');
  for (let i=0;i<3;i++) {
    await sendFix(page,{...deviation.fix,at:time-1000+i*100});
    if (i<2) await expect(page.getByRole('status')).toHaveText('Updating your route...');
  }
  await expect(page.locator('.distance strong')).toHaveText(`${Math.round(deviation.route.length)} m`);
  await page.getByRole('button',{name:'End navigation'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-clear-count','1');
  await expect(page.getByRole('button',{name:'Start navigation'})).toBeVisible();
  await expect(page.locator('.distance strong')).toHaveText(`${Math.round(preview.length)} m`);
});

test('developer mode retains GPS simulation',async({page})=>{
  await page.goto(communityPath+'?dev=1');
  await selectByEnter(page);
  await page.getByRole('button',{name:'Simulate GPS'}).click();
  await expect(page.getByText('GPS simulation')).toBeVisible();
  await page.getByRole('button',{name:'Stop simulation'}).click();
  await expect(page.getByRole('button',{name:'Simulate GPS'})).toBeVisible();
});

test('clubhouse search and map tap share a route and support live GPS from inside the community',async({page})=>{
  const place=read<Manifest>('community.json').places![0];
  const clubhouse=calculateRoute(network,entrance,place.arrival,true)!;
  const start=simulatedFix(clubhouse,85,0);
  const routeFromFix=calculateRoute(network,roadMatch(network,start,true,start.heading)!,place.arrival,true)!;
  await mockLocation(page);
  await page.goto(communityPath);
  const input=page.getByRole('combobox',{name:'Destination'});
  await input.fill('club h');
  await page.getByRole('option',{name:/Clubhouse/}).tap();
  await expect(page.getByRole('heading',{name:'Clubhouse'})).toBeVisible();
  await expect(page.locator('.distance strong')).toHaveText('346 m');
  await expect(page.locator('html')).toHaveAttribute('data-watch-count','0');
  await page.getByRole('button',{name:'Clear destination'}).tap();
  await page.getByRole('button',{name:'Clubhouse',exact:true}).tap();
  await expect(page.locator('.distance strong')).toHaveText('346 m');
  await expect(page.getByRole('button',{name:'Fit route'})).toBeEnabled();
  const shape=read<{features:{properties:{label?:string};geometry:{coordinates:number[][][]}}[]}>('map.geojson')
    .features.find(feature=>feature.properties.label===place.mapFeatureLabel)!.geometry.coordinates[0];
  await expect.poll(async()=>{
    const frame=await page.evaluate(inspectMap,{expected:clubhouse.coordinates.at(-1),shape});
    return frame.destination && frame.frame && frame.orange && frame.painted>0 && !frame.moving;
  }).toBe(true);
  await page.getByRole('button',{name:'Start navigation'}).tap();
  await expect(page.locator('html')).toHaveAttribute('data-watch-count','1');
  await sendFix(page,{...start,at:Date.now()});
  await expect(page.locator('.distance strong')).toHaveText(`${Math.round(routeFromFix.length)} m`);
  await expect(page.getByText('remaining')).toBeVisible();
});

test('GPS keeps the active route through signal loss, probes a quiet watch and exports locally',async({page})=>{
  await page.clock.install();
  await mockLocation(page);
  await page.goto(communityPath+'?dev=1');
  await selectByEnter(page);
  await page.getByText('Map and route details').click();
  const recording=page.getByLabel('Record GPS diagnostics for next trip');
  await expect(recording).not.toBeChecked();
  await expect(page.getByRole('button',{name:'Download GPS diagnostics'})).toBeDisabled();
  await recording.check();
  await page.getByRole('button',{name:'Start navigation'}).click();
  const html=page.locator('html');
  await expect(html).toHaveAttribute('data-watch-count','1');
  await sendFix(page,{...startFix,accuracy:32,at:Date.now()});
  await expect(page.getByRole('status')).toHaveText('Location uncertain. Move to an open area.');
  await expect(page.locator('.live p')).toHaveCount(0);
  const at=await page.evaluate(()=>Date.now());
  await sendFix(page,{coord:startFix.coord,accuracy:3,at});
  await expect(page.getByText('remaining')).toBeVisible();
  await page.evaluate(()=>window.dispatchEvent(new Event('test-unavailable')));
  await expect(page.getByRole('status')).toHaveText('Location signal lost. Trying to reconnect...');
  await expect(page.locator('.live p')).toHaveCount(0);
  await expect(page.getByText('remaining')).toBeVisible();
  await page.clock.fastForward(13000);
  await expect(html).toHaveAttribute('data-probe','1');
  await page.evaluate(coord=>window.dispatchEvent(new CustomEvent('test-probe-fix',
    {detail:{coord,accuracy:3,at:Date.now()}})),startFix.coord);
  await expect(page.getByRole('status')).toContainText(/main drive/i);
  await page.getByRole('button',{name:'End navigation'}).click();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download GPS diagnostics'}).click();
  const report=JSON.parse(readFileSync((await (await download).path())!,'utf8'));
  expect(report.firstUsableMs).toBeGreaterThanOrEqual(0);
  expect(report.events).toContainEqual(expect.objectContaining({event:'fix',coordinates:startFix.coord,
    assessment:{kind:'rejected',reason:'accuracy'}}));
  expect(report.events).toContainEqual(expect.objectContaining({event:'fix',origin:'probe',
    candidates:expect.arrayContaining([expect.objectContaining({eligible:true})])}));
  expect(report.events).toContainEqual(expect.objectContaining({event:'state',message:'Location signal lost. Trying to reconnect...'}));
});

test('an ambiguous stationary fix offers no turn guidance and a subsequent clear fix can start navigation',async({page})=>{
  const at=Date.now();
  const ambiguous=network.edges.map(edge=>({
    coord:interpolate(network.nodes[edge.a],network.nodes[edge.b],.5),accuracy:22,at,
  })).find(fix=>{
    const result=assessFix(network,fix,undefined,at,true);
    return result.kind==='unmatched' && result.reason==='ambiguous';
  })!;
  expect(ambiguous).toBeDefined();
  await mockLocation(page);
  await page.goto(communityPath);
  await selectByEnter(page);
  await page.getByRole('button',{name:'Start navigation'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-watch-count','1');
  const now=Date.now();
  await sendFix(page,{...ambiguous,at:now-9000});
  await expect(page.getByRole('status')).toContainText('Checking which road you are on.');
  await expect(page.locator('.live p')).toHaveCount(0);
  await expect(page.getByText('from main gate')).toBeVisible();
  await sendFix(page,{coord:startFix.coord,accuracy:3,at:now});
  await expect(page.getByText('remaining')).toBeVisible();
});

test('live arrival reports proximity and stops watching',async({page})=>{
  await mockLocation(page);
  await page.goto(communityPath);
  await selectByEnter(page);
  await page.getByRole('button',{name:'Start navigation'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-watch-count','1');
  const time=Date.now()-3000;
  const near=simulatedFix(preview,preview.length-5,time);
  const target=simulatedFix(preview,preview.length,time+1000);
  await sendFix(page,near);
  await expect(page.getByText('remaining')).toBeVisible();
  await sendFix(page,{...target,accuracy:30,at:time+500});
  await expect(page.getByRole('status')).toHaveText('Location uncertain. Move to an open area.');
  await expect(page.locator('.live p')).toHaveCount(0);
  await sendFix(page,target);
  await expect(page.getByText("You're near your destination.")).toHaveCount(0);
  await sendFix(page,{...target,at:time+2000});
  await expect(page.getByRole('status')).toHaveText("You're near your destination.");
  await expect(page.locator('html')).toHaveAttribute('data-clear-count','1');
});

test('villa suggestions select by touch and after input focus is lost',async({page})=>{
  await page.goto(communityPath);
  const input=page.getByRole('combobox',{name:'Destination'});
  const suggest=()=>page.getByRole('option',{name:/B73/});
  const expectPreview=async()=>{
    await expect(page.getByRole('heading',{name:'Villa B73'})).toBeVisible();
    await expect(page.locator('.distance strong')).toHaveText('128 m');
    await expect(page.getByRole('button',{name:'Fit route'})).toBeEnabled();
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(input).not.toBeFocused();
  };
  await input.fill('B73');
  await suggest().tap();
  await expectPreview();
  await page.getByRole('button',{name:'Clear destination'}).tap();
  await input.fill('B73');
  // An iOS keyboard may dismiss and blur the input before the tap activates.
  await input.blur();
  await suggest().tap();
  await expectPreview();
});

test('D1 previews a provisional route and C124 names its estimated junction destination',async({page})=>{
  await page.goto(communityPath);
  const input=page.getByRole('combobox',{name:'Destination'});
  await input.fill('D1');
  await page.getByRole('option',{name:/D1/}).tap();
  await expect(page.getByRole('heading',{name:'Villa D1'})).toBeVisible();
  await expect(page.locator('.distance strong')).toHaveText('266 m');
  await expect(page.getByText('Approximate approach. Confirm the villa on arrival.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Fit route'})).toBeEnabled();
  await input.fill('C124');
  await page.getByRole('option',{name:/^C124\b/}).tap();
  await expect(page.getByRole('heading',{name:'Villa C124'})).toBeVisible();
  await expect(page.getByText('Western Main drive junction',{exact:true})).toBeVisible();
  await expect(page.getByText(/Estimated roadside location\. Check the villa number\./)).toBeVisible();
  await expect(page.getByRole('button',{name:'Start navigation'})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Fit route'})).toBeEnabled();
});

test('Lane 07 inferred numbers have distinct provisional routes and a warning',async({page})=>{
  await page.goto(communityPath);
  const input=page.getByRole('combobox',{name:'Destination'});
  for (const [villa,distance] of [['B63','520 m'],['B83','505 m']]) {
    await input.fill(villa);
    await input.press('Enter');
    await expect(page.getByRole('heading',{name:`Villa ${villa}`})).toBeVisible();
    await expect(page.locator('.distance strong')).toHaveText(distance);
    await expect(page.getByText('Villa numbering inferred from the layout. Check the door number.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Fit route'})).toBeEnabled();
  }
});

test('both estimated location badges are labelled and can select a villa from the map',async({page})=>{
  await page.goto(communityPath);
  const input=page.getByRole('combobox',{name:'Destination'});
  for (const [id,distance] of [['A19','351 m'],['C122','750 m']]) {
    const marker=page.getByRole('button',{name:`Villa ${id}, estimated map location`,exact:true});
    await expect(marker).toBeVisible();
    await input.fill(id);
    await input.press('Enter');
    await expect(marker).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.distance strong')).toHaveText(distance);
    await page.getByRole('button',{name:'Clear destination'}).click();
    await expect(marker).toHaveAttribute('aria-pressed','false');
    await marker.tap();
    await expect(page.getByRole('heading',{name:`Villa ${id}`,exact:true})).toBeVisible();
    await expect(marker).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.distance strong')).toHaveText(distance);
  }
});
