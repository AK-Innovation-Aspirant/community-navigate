import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {chromium,devices,request,webkit} from 'playwright';
import {calculateRoute,interpolate} from '../../src/routing.ts';
import {inspectMap} from './map.mjs';
import {renderReports} from './report.mjs';

const {values:options}=parseArgs({options:{
  deployed:{type:'string',default:'https://ak-innovation-aspirant.github.io/community-navigate/sterling-villa-grande/'},
  local:{type:'string',default:'http://127.0.0.1:4174/community-navigate/sterling-villa-grande/'},
  output:{type:'string',default:'test-results/exhaustive-browser-audit'},
  workers:{type:'string',default:'4'}, resume:{type:'boolean',default:false}, 'retry-failures':{type:'boolean',default:false}, villas:{type:'string'}, modes:{type:'string',default:'sequential,fresh'},
  targets:{type:'string',default:'deployed,local'}, engines:{type:'string',default:'chromium,webkit'},
  methods:{type:'string',default:'dropdown,enter'}, groups:{type:'string'},
}});
const ids=['A','B','C','D'].flatMap((prefix,i)=>Array.from({length:[33,88,124,1][i]},(_,n)=>prefix+(n+1)));
const out=resolve(options.output);
await mkdir(join(out,'screenshots'),{recursive:true});
const fileNames=['community.json','network.json','map.geojson','footprints.geojson','plots.geojson','approaches.geojson','verified-arrivals.geojson','SOURCES.md'];
const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
const api=await request.newContext({timeout:15000});
const targetNames=options.targets.split(',');
const targets={};
for(const name of targetNames) {
  const url=options[name];
  const response=await api.get(url,{headers:{'Cache-Control':'no-cache'}});
  if(!response.ok()) throw new Error(`${name} page status ${response.status()}`);
  const root=new URL('../',url);
  const html=await response.text();
  const assets={};
  const assetQueue=[...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(m=>new URL(m[1],url).href);
  const visited=new Set();
  while(assetQueue.length) {
    const asset=assetQueue.shift();
    if(visited.has(asset)) continue;
    visited.add(asset);
    const res=await api.get(asset);
    if(!res.ok()) throw new Error(`Asset ${asset}: ${res.status()}`);
    const body=await res.body();
    assets[new URL(asset).pathname.split('/').at(-1)]=sha(body);
    for(const m of body.toString().matchAll(/(?:["'])(\.?\/?(?:assets\/)?MapView-[\w-]+\.(?:js|css))["']/g)) {
      assetQueue.push(new URL(m[1].startsWith('assets/') ? m[1] : m[1].replace(/^\.\//,''),
        m[1].startsWith('assets/') ? root : asset).href);
    }
  }
  const data={}, hashes={};
  const files=[...fileNames];
  for(const file of files) {
    const res=await api.get(new URL('communities/sterling-villa-grande/'+file,root).href);
    if(!res.ok()) throw new Error(`${name} ${file}: ${res.status()}`);
    const body=await res.body();
    hashes[file]=sha(body);
    if(file.endsWith('json')) data[file]=JSON.parse(body);
    if(file==='community.json' && data[file].villaLocationMarkers) files.push('villa-locations.geojson');
  }
  const approachFeatures=[...data['approaches.geojson'].features,...data['verified-arrivals.geojson'].features];
  const approaches=Object.fromEntries(approachFeatures.map(feature=>[feature.properties.id,feature.geometry.coordinates]));
  const confidence=Object.fromEntries(approachFeatures.map(f=>[f.properties.id,f.properties.status]));
  const distances=Object.fromEntries(approachFeatures.map(feature=>{
    const route=calculateRoute(data['network.json'],data['community.json'].entranceNode,feature.properties,true);
    return [feature.properties.id,route ? `${Math.round(route.length)} m` : null];
  }));
  const villas=Object.fromEntries(data['community.json'].villas.map(v=>[v.id,v]));
  const places=Object.fromEntries((data['community.json'].places ?? []).map(place=>[place.id,place]));
  const shapes=Object.fromEntries([...data['footprints.geojson'].features,...data['plots.geojson'].features].map(f=>{
    const g=f.geometry;
    return [f.properties.id,g.type==='Polygon'?g.coordinates[0]:g.type==='MultiPolygon'?g.coordinates.flatMap(p=>p[0]):[g.coordinates]];
  }));
  const markers=Object.fromEntries((data['villa-locations.geojson']?.features ?? []).map(f=>[f.properties.id,f.geometry.coordinates]));
  for (const place of Object.values(places)) {
    const {id,arrival,mapFeatureLabel}=place;
    const network=data['network.json'];
    const edge=network.edges.find(edge=>edge.id===arrival.edge);
    const geometry=data['map.geojson'].features.find(feature=>feature.properties.label===mapFeatureLabel)?.geometry;
    if (!edge || !geometry || villas[id]) throw new Error(`Invalid place registration: ${id}`);
    approaches[id]=interpolate(network.nodes[edge.a],network.nodes[edge.b],arrival.fraction);
    confidence[id]=arrival.status;
    const route=calculateRoute(network,data['community.json'].entranceNode,arrival,true);
    distances[id]=route ? `${Math.round(route.length)} m` : null;
    shapes[id]=geometry.type==='Polygon' ? geometry.coordinates[0] : geometry.type==='MultiPolygon'
      ? geometry.coordinates.flatMap(polygon=>polygon[0]) : [geometry.coordinates];
  }
  targets[name]={url,approaches,confidence,distances,villas,shapes,markers,places,checkIdentification:!!data['community.json'].villaLocationMarkers,assets,hashes,headers:response.headers(),htmlHash:sha(Buffer.from(html))};
}
const catalogue=[...ids,...new Set(Object.values(targets).flatMap(target=>Object.keys(target.places)))];
const tested=options.villas ? options.villas.split(',') : catalogue;
if(tested.some(id=>!catalogue.includes(id))) throw new Error('Unknown destination in --villas');
let deployment={};
if(targets.deployed) {
  try {
    const res=await api.get('https://api.github.com/repos/AK-Innovation-Aspirant/community-navigate/deployments?environment=github-pages&per_page=10');
    if(res.ok()) for(const item of await res.json()) {
      const statuses=await api.get(item.statuses_url);
      if(!statuses.ok()) continue;
      const applied=(await statuses.json()).find(status=>status.state==='success');
      if(applied) {deployment={sha:item.sha,updatedAt:applied.created_at,logUrl:applied.log_url,environmentUrl:applied.environment_url};break;}
    }
  } catch(error) {deployment.lookupError=String(error);}
}
await api.dispose();
const metadata={deployment,targets:Object.fromEntries(Object.entries(targets).map(([name,{url,approaches,assets,hashes,headers,htmlHash}])=>[
  name,{url,approaches:Object.keys(approaches).length,assets,hashes,headers,htmlHash},
]))};
if(options.resume) {
  const prior=JSON.parse(await readFile(join(out,'deployment.json'),'utf8'));
  for(const name of targetNames) {
    for(const key of ['hashes','assets']) {
      if(JSON.stringify(prior.targets[name]?.[key])!==JSON.stringify(metadata.targets[name][key])) {
        throw new Error(`Cannot resume because the ${name} ${key} fingerprint changed`);
      }
    }
  }
}
await writeFile(join(out,'deployment.json'),JSON.stringify(metadata,null,2));
console.log('Deployment and bundles',JSON.stringify(metadata,null,2));

const engines={
  chromium:{browser:chromium,profile:devices['Pixel 7'],launch:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}},
  webkit:{browser:webkit,profile:devices['iPhone 13'],launch:{}},
};
const cases=targetNames.flatMap(target=>options.engines.split(',').flatMap(engine=>options.methods.split(',').flatMap(method=>
  options.modes.split(',').map(mode=>({target,engine,method,mode})))))
  .filter(group=>!options.groups || new RegExp(options.groups).test(Object.values(group).join('-')));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const results=[];

async function run(group) {
  const {target,engine,method,mode}=group;
  const bundle=targets[target];
  const destinationIds=tested.filter(id=>ids.includes(id)||Object.hasOwn(bundle.places,id));
  const label=[target,engine,method,mode].join('-');
  const checkpoint=join(out,label+'.json');
  const rows=options.resume ? await readFile(checkpoint,'utf8').then(JSON.parse).catch(error=>{
    if(error.code==='ENOENT') return [];
    throw error;
  }) : [];
  if(rows.some((row,i)=>row.id!==destinationIds[i])) throw new Error('Resume requires the same villa list and order');
  const pending=destinationIds.filter((_,i)=>!rows[i] || (options['retry-failures'] && rows[i].result==='unexpected'));
  if(!pending.length) return rows;
  const {browser:driver,profile,launch}=engines[engine];
  const browser=await driver.launch(launch);
  const context=await browser.newContext({...profile,deviceScaleFactor:1});
  const page=await context.newPage();
  page.setDefaultTimeout(4500);
  let diagnostics=[];
  page.on('pageerror',error=>diagnostics.push({type:'pageerror',text:error.message}));
  page.on('console',message=>{if(message.type()==='error') diagnostics.push({type:'console',text:message.text()});});
  page.on('requestfailed',req=>diagnostics.push({type:'requestfailed',url:req.url(),text:req.failure()?.errorText}));
  page.on('response',res=>{if(res.status()>=400) diagnostics.push({type:'http',url:res.url(),text:String(res.status())});});
  let htmlAsset;
  let previous=null;
  async function open(fresh) {
    const url=new URL(bundle.url);
    if(fresh && !htmlAsset) url.searchParams.set('browser-audit',String(Date.now()));
    const res=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:18000});
    if(!res?.ok()) throw new Error(`Community document returned ${res?.status()}`);
    await page.locator('.map-canvas[data-ready=true]').waitFor({timeout:12000});
    htmlAsset=await page.locator('script[type=module][src]').first().getAttribute('src');
    previous=null;
  }
  try {
    let completed=0;
    for(const id of pending) {
      if(page.isClosed() || !browser.isConnected()) {
        await writeFile(checkpoint,JSON.stringify(rows));
        throw new Error(`Browser closed during ${label}; resume from its checkpoint`);
      }
      diagnostics=[];
      const expected=bundle.approaches[id];
      const place=bundle.places[id];
      const row={...group,id,destinationKind:place?.kind ?? 'villa',expectedApproach:!!expected,expectedDistance:bundle.distances[id],confidence:bundle.confidence[id]};
      let stage='open';
      try {
        if(mode==='fresh' || !previous) await open(mode==='fresh');
        row.appAsset=htmlAsset;
        if(!Object.hasOwn(bundle.assets,htmlAsset.split('/').at(-1))) {
          stage='cache';
          throw new Error('Browser document uses an entry script different from the no-cache fingerprint');
        }
        stage='search';
        const input=page.getByRole('combobox',{name:'Destination'});
        const query=place?.name ?? id;
        await input.fill(query);
        const option=page.getByRole('option',{name:new RegExp(`^${query.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&')}(?:\\s|$)`)});
        await option.waitFor({state:'visible'});
        stage='selection';
        if(method==='dropdown') await option.tap();
        else await input.press('Enter');
        const selection=page.getByRole('region',{name:'Selected destination'});
        await selection.getByRole('heading',{name:place?.name ?? 'Villa '+id,exact:true}).waitFor();
        if(await page.getByRole('listbox').isVisible()) throw new Error('Suggestion list remained open');
        previous=id;
        stage='render';
        const marker=bundle.markers[id];
        const shape=bundle.shapes[id] ?? (marker ? [marker] : []);
        const expectedIdentification=place ? 'place' : bundle.checkIdentification ? (marker && !bundle.shapes[id] ? 'marker' : 'polygon') : null;
        const score=()=>page.evaluate(inspectMap,{expected,shape,place});
        // Let the automatic camera fit settle. Never click the manual Fit route control.
        await delay(450);
        let view=await score();
        if(view.moving || view.selected!==id || (expectedIdentification && view.identified!==expectedIdentification) || !view.destination || (expected && (!view.blue || !view.orange))) {
          row.firstFrame=view;
          await delay(350);
          view=await score();
        }
        Object.assign(row,view);
        row.distance=await selection.evaluate(el=>el.querySelector('.distance strong')?.textContent ?? null);
        row.message=await selection.evaluate(el=>el.querySelector('.notice')?.textContent ?? null);
        const fit=page.getByRole('button',{name:'Fit route'});
        row.fitEnabled=await fit.isEnabled();
        if(row.selected!==id) throw new Error('Map selection filter differs from the chosen destination');
        if(expectedIdentification && row.identified!==expectedIdentification) {
          throw new Error(`Selected map label did not render as ${expectedIdentification}`);
        }
        if(!row.destination) throw new Error('Route geometry or marker endpoint differs from the registered approach');
        if(!expected) {
          if(row.blue>0 || row.routePoints || row.fitEnabled || row.distance) throw new Error('Previous route retained for unavailable destination');
          if(!row.message?.includes('Navigation unavailable')) throw new Error('Unavailable message missing');
          row.result='unavailable';
          row.category='Missing geographic data or road approach';
          row.cause=bundle.villas[id]?.reason || 'No exported road approach for this villa';
        } else {
          if(!row.distance || !/^[1-9]\d* m$/.test(row.distance) || row.distance!==row.expectedDistance || !row.fitEnabled) {
            stage='route';
            throw new Error(`Route distance or route control missing or invalid: expected ${row.expectedDistance}, displayed ${row.distance}`);
          }
          if(!row.blue || !row.orange || row.painted<Math.ceil(row.samples*.75)) {
            throw new Error(`Painted blue route coverage ${row.painted}/${row.samples}; arrival marker ${row.orange}`);
          }
          if(expectedIdentification==='marker' && !(row.badgeClearance>=6)) {
            throw new Error('Estimated villa badge obscures the roadside destination');
          }
          if(expectedIdentification==='marker' && row.badgeOverlaps) {
            throw new Error('Estimated villa badge obscures another villa badge');
          }
          if(!row.frame) throw new Error('Automatic frame clipped a route vertex or selected property');
          if(row.stray>Math.max(5,row.blue/60)) throw new Error('Blue pixels outside the new route corridor');
          if(row.confidence==='road-level') {
            if(!row.message?.includes('Road directions only. Villa entrance unknown.') ||
                await page.getByRole('button',{name:'Start navigation'}).isVisible()) {
              throw new Error('Road-level preview implies a villa-specific arrival');
            }
          }
          if(row.confidence==='approximate' &&
              !await page.getByText(place ? 'Estimated roadside approach. The entrance has not been verified.' : 'Estimated roadside location. Check the villa number.').isVisible()) {
            throw new Error('Estimated roadside approach has no uncertainty warning');
          }
          row.result='visible';
          row.category='';
          row.cause='';
        }
      } catch(error) {
        row.result='unexpected';
        row.stage=stage;
        row.cause=String(error.message);
        row.category=stage==='search'?'Search or selection failure':stage==='selection'?
          engine==='webkit'?'Browser-specific interaction failure':'Search or selection failure':
          stage==='cache'?'Deployment or caching discrepancy':stage==='open'?'Other identified cause':stage==='route'?'Routing algorithm failure':
          !row.destination && row.routePoints?'Incorrect destination':
          /retained|outside the new route|selection filter/.test(row.cause)?'Stale application state':'Map rendering failure';
        const attempt=(rows[destinationIds.indexOf(id)]?.priorAttempts?.length ?? -1)+1;
        row.screenshot=`screenshots/${label}-${id}${rows[destinationIds.indexOf(id)] ? '-retry-'+(attempt+1) : ''}.png`;
        await page.screenshot({path:join(out,row.screenshot),timeout:4500}).catch(()=>{delete row.screenshot;});
        // A bad navigation must not invalidate all later sequential cases.
        if(stage==='open' || stage==='search' || stage==='selection') previous=null;
      }
      row.diagnostics=diagnostics;
      if((place || ['A1','A2','A3'].includes(id)) && mode==='sequential' && !row.screenshot) {
        row.screenshot=`screenshots/${label}-${id}.png`;
        await page.screenshot({path:join(out,row.screenshot),timeout:4500}).catch(()=>{delete row.screenshot;});
      }
      const index=destinationIds.indexOf(id);
      if(rows[index]) {
        const {priorAttempts=[],...prior}=rows[index];
        row.priorAttempts=[...priorAttempts,prior];
      }
      rows[index]=row;
      completed++;
      if(completed%10===0 || completed===pending.length) {
        await writeFile(checkpoint,JSON.stringify(rows));
        console.log(label,`${completed}/${pending.length}`,`unexpected ${rows.filter(r=>r.result==='unexpected').length}`);
      }
    }
  } finally {
    await browser.close();
  }
  return rows;
}

async function worker() {
  while(cases.length) results.push(...await run(cases.shift()));
}
await Promise.all(Array.from({length:Math.max(1,Number(options.workers))},worker));
await writeFile(join(out,'results.json'),JSON.stringify(results,null,2));
await renderReports(out,tested,results,metadata);
