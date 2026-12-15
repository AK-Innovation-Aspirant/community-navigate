import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import type {FeatureCollection,Point,Polygon} from 'geojson';
import type {Arrival,Coord,Manifest,Network,Road} from '../src/community.ts';
import {resolveCommunitySlug,searchDestinations,searchVillas} from '../src/community.ts';
import {calculateRoute,distance,interpolate} from '../src/routing.ts';
import {advance,assessFix,roadMatch,simulatedFix,startNavigation} from '../src/positioning.ts';
import {receiveLocation} from '../src/navigation-session.ts';

const bundle = new URL('../public/communities/sterling-villa-grande/',import.meta.url);
const read = <T>(path:string):T => JSON.parse(readFileSync(new URL(path,bundle),'utf8'));
const community=read<Manifest>('community.json');
const sterling=read<Network>('network.json');
const approaches=read<FeatureCollection<Point,Arrival>>('approaches.geojson').features;
const xy=(x:number,y:number):Coord=>[x/111320,y/110630];
const road=(id:string,a:string,b:string,options:Partial<Road>={}):Road=>
  ({id,way:id,a,b,length:40,name:`Lane ${id}`,access:'allowed',ab:true,ba:true,...options});
const network:Network={
  nodes:{a:xy(0,0),b:xy(40,0),c:xy(80,0),d:xy(40,40),e:xy(80,40)},
  edges:[road('east','a','b',{ab:true,ba:false}),road('last','b','c'),
    road('deviation','b','d'),road('north','d','e'),road('return','e','c')],
};
const destination:Arrival={id:'A1',edge:'last',fraction:.75,status:'provisional',source:'Test'};

test('Sterling package keeps source geometry, approaches, gates and unresolved villas separate',()=>{
  assert.equal(community.physicalEntrances,1);
  assert.notEqual(community.entranceNode,community.exitNode);
  assert.equal(community.villas.length,246);
  assert.equal(new Set(community.villas.map(v=>v.id)).size,246);
  assert.equal(new Set(community.villas.map(v=>v.road)).size,17);
  assert.equal(read<FeatureCollection>('footprints.geojson').features.length,184);
  assert.equal(read<FeatureCollection>('plots.geojson').features.length,60);
  const visible=read<FeatureCollection>('footprints.geojson').features.concat(read<FeatureCollection>('plots.geojson').features);
  const markers=read<FeatureCollection<Point>>('villa-locations.geojson').features;
  assert.equal(community.villaLocationMarkers,true);
  assert.deepEqual(markers.map(f=>f.properties?.id),['A19','C122']);
  for(const marker of markers) {
    const id=marker.properties?.id;
    assert.ok(!visible.some(f=>f.properties?.id===id));
    assert.equal(marker.properties?.confidence,'approximate');
    const separation=distance(marker.geometry.coordinates as Coord,approaches.find(f=>f.properties.id===id)!.geometry.coordinates as Coord);
    assert.ok(separation>0);
    assert.ok(Math.abs(separation-marker.properties?.roadsideSeparationM)<.1);
  }
  assert.deepEqual(new Set([...visible,...markers].map(f=>f.properties?.id)),new Set(community.villas.map(v=>v.id)));
  assert.equal(read<FeatureCollection>('verified-arrivals.geojson').features.length,0);
  assert.ok(approaches.length > 200);
  assert.equal(community.signage.length,0);
  const ids = new Set(approaches.map(f=>f.properties.id));
  for (const v of community.villas) assert.equal(Boolean(v.approach),ids.has(v.id));
  assert.equal(ids.size,246);
  for (const id of ['A19','C122']) assert.equal(community.villas.find(v=>v.id===id)?.geometry,'Unplaced');
  for (const segment of sterling.edges) {
    assert.ok(segment.length > 0 && sterling.nodes[segment.a] && sterling.nodes[segment.b]);
  }
});

test('C122 is on the schematic perimeter side of Lane 08, south of C123 and opposite B51–B52',()=>{
  const marker=read<FeatureCollection<Point>>('villa-locations.geojson').features.find(f=>f.properties?.id==='C122')!;
  const c122=approaches.find(f=>f.properties.id==='C122')!;
  const c123=approaches.find(f=>f.properties.id==='C123')!;
  assert.equal(c122.properties.edge,c123.properties.edge);
  const edge=sterling.edges.find(e=>e.id===c122.properties.edge)!;
  assert.equal(edge.name,'Lane 08');
  const [x0,y0]=sterling.nodes[edge.a], [x1,y1]=sterling.nodes[edge.b];
  const side=([x,y]:number[]) => (x1-x0)*(y-y0)-(y1-y0)*(x-x0);
  const markerSide=side(marker.geometry.coordinates);
  assert.ok(markerSide<0);
  const plots=[...read<FeatureCollection<Polygon>>('plots.geojson').features,
    ...read<FeatureCollection<Polygon>>('footprints.geojson').features];
  const plot=(id:string)=>plots.find(f=>f.properties?.id===id)!.geometry.coordinates[0];
  assert.ok(marker.geometry.coordinates[1]<Math.min(...plot('C123').map(([,y])=>y)));
  for (const id of ['B51','B52']) assert.ok(plot(id).every(point=>side(point)*markerSide<0),id);
});

test('each published Sterling approach is reachable and the route ends on its coordinate',()=>{
  for (const f of approaches) {
    const result=calculateRoute(sterling,community.entranceNode,f.properties,true);
    assert.ok(result, f.properties.id);
    assert.ok(distance(result!.coordinates.at(-1)!,f.geometry.coordinates as Coord)<.15);
    assert.ok(result!.legs.every(l=>l.edge.access==='allowed'||l.edge.access==='admitted'));
  }
});

test('community routes resolve under the Pages base and local development root',()=>{
  assert.equal(resolveCommunitySlug('/community-navigate/','/community-navigate/'),null);
  assert.equal(resolveCommunitySlug('/community-navigate/future-community/','/community-navigate/'),'future-community');
  assert.equal(resolveCommunitySlug('/future-community','/'),'future-community');
  assert.equal(resolveCommunitySlug('/community-navigate-other/future-community/','/community-navigate/'),'');
  assert.equal(resolveCommunitySlug('/community-navigate/a/b/','/community-navigate/'),'');
});

test('villa search finds exact, formatted and unplaced villa IDs',()=>{
  assert.equal(searchVillas(community.villas,' villa a-19 ')[0]?.id,'A19');
  assert.equal(searchVillas(community.villas,'c122')[0]?.geometry,'Unplaced');
  assert.deepEqual(searchVillas(community.villas,'invalid'),[]);
});

test('the clubhouse is a separate searchable amenity with an admitted roadside approach',()=>{
  const place=community.places?.[0]!;
  assert.equal(place.kind,'amenity');
  assert.deepEqual(searchDestinations(community,'Club house'),[place]);
  assert.deepEqual(searchDestinations(community,'Villa A19'),searchVillas(community.villas,'Villa A19'));
  assert.ok(!community.villas.some(v=>v.id===place.id));
  assert.ok(read<FeatureCollection>('map.geojson').features.some(f=>f.properties?.label===place.mapFeatureLabel));
  const edge=sterling.edges.find(e=>e.id===place.arrival.edge)!;
  assert.equal(edge.access,'admitted');
  assert.equal(edge.name,'Outer radial');
  assert.equal(place.arrival.status,'approximate');
  const route=calculateRoute(sterling,community.entranceNode,place.arrival,true)!;
  assert.equal(Math.round(route.length),346);
  assert.deepEqual(route.coordinates.at(-1),interpolate(sterling.nodes[edge.a],sterling.nodes[edge.b],place.arrival.fraction));
});

test('GPS separates poor accuracy, bad timing, jumps and ambiguous stationary fixes',()=>{
  const first={coord:xy(20,0),accuracy:4,at:15000};
  const assess=(fix:typeof first,last?:typeof first)=>assessFix(network,fix,last,15000,true);
  assert.deepEqual(assess({...first,accuracy:22.1}),{kind:'rejected',reason:'accuracy'});
  assert.deepEqual(assess({...first,at:2000}),{kind:'rejected',reason:'stale'});
  assert.deepEqual(assess(first,first),{kind:'ignored',reason:'duplicate'});
  assert.deepEqual(assess({...first,coord:xy(60,40)},{...first,at:14500}),{kind:'rejected',reason:'jump'});
  assert.equal(assess({...first,accuracy:22}).kind,'matched');
  const parallel:Network={nodes:{...network.nodes,g:xy(0,12),h:xy(40,12)},edges:[road('road','a','b'),road('parallel','g','h')]};
  assert.deepEqual(assessFix(parallel,{...first,accuracy:10,coord:xy(20,6)},undefined,15000,true),
    {kind:'unmatched',reason:'ambiguous'});
  assert.equal(assessFix(parallel,first,undefined,15000,true).kind,'matched');
  const uncertain=receiveLocation({},network,destination,{...first,coord:xy(1000,1000),accuracy:60,at:14500},15000);
  assert.equal(uncertain.last,undefined);
  assert.equal(uncertain.issue,'accuracy');
  assert.equal(receiveLocation(uncertain,network,destination,first,15000).nav?.status,'following');
});

test('directed shortest path accounts for partial edges and access',()=>{
  const result=calculateRoute(network,'a',destination,true)!;
  assert.equal(result.length,70);
  assert.deepEqual(result.legs.map(l=>l.edge.id),['east','last']);
  assert.equal(calculateRoute(network,'b',{edge:'east',fraction:.4},true),null);
  assert.equal(calculateRoute(network,{edge:'east',fraction:.8},{edge:'east',fraction:.2},true),null);
  assert.ok(Math.abs(calculateRoute(network,{edge:'east',fraction:.2},{edge:'east',fraction:.8},true)!.length-24)<.001);
  for (const access of ['unknown','denied','admitted'] as const) {
    const gated={...network,edges:network.edges.map(e=>e.id==='east'?{...e,access}:e)};
    assert.equal(calculateRoute(gated,'a',destination,false),null);
    assert.equal(Boolean(calculateRoute(gated,'a',destination,true)),access==='admitted');
  }
});

test('right or left guidance uses road direction and cannot traverse disconnected nodes',()=>{
  const directed=calculateRoute(network,'a',{edge:'deviation',fraction:.5},true)!;
  assert.equal(directed.instructions[1]?.kind,'left');
  assert.equal(calculateRoute({...network,nodes:{...network.nodes,z:xy(8,5)}},'z',destination,true),null);
});

test('nearby parallel roads and coarse accuracy remain ambiguous',()=>{
  const close={nodes:{a:xy(0,0),b:xy(40,0),c:xy(0,8),d:xy(40,8)},
    edges:[road('first','a','b'),road('second','c','d')]};
  assert.equal(roadMatch(close,{coord:xy(15,4),accuracy:9,at:0},true),undefined);
  assert.equal(roadMatch(close,{coord:xy(15,0),accuracy:35,at:0},true),undefined);
  assert.equal(roadMatch(close,{coord:xy(15,1),accuracy:3,at:0},true)?.edge,'first');
});

test('simulation progresses and needs two good arrival observations',()=>{
  const route=calculateRoute(network,'a',destination,true)!;
  let state=startNavigation(route);
  let clock=0;
  for (let metres=0;metres<=56;metres+=8) {
    clock+=1000;
    state=advance(state,network,destination,simulatedFix(route,metres,clock),clock,true);
  }
  assert.ok(state.progress>=55);
  state=advance(state,network,destination,simulatedFix(route,69,clock+1000),clock+1000,true);
  assert.notEqual(state.status,'arrived');
  state=advance(state,network,destination,simulatedFix(route,70,clock+2000),clock+2000,true);
  assert.equal(state.status,'arrived');
});

test('bad fixes suppress guidance, and three stable off-route observations reroute',()=>{
  const original=calculateRoute(network,'a',destination,true)!;
  let state=startNavigation(original);
  state=advance(state,network,destination,{coord:xy(7,0),accuracy:4,at:1000},1000,true);
  state=advance(state,network,destination,{coord:xy(100,100),accuracy:4,at:2000},2000,true);
  assert.equal(state.status,'uncertain');
  state=advance(state,network,destination,{coord:xy(10,0),accuracy:4,at:3000},23000,true);
  assert.equal(state.status,'uncertain');
  for (let i=0;i<3;i++) {
    const time=24000+i*1000;
    state=advance(state,network,destination,{coord:xy(40,15+i*3),accuracy:3,at:time},time,true);
    assert.equal(state.status,i<2?'off-route':'rerouted');
  }
  assert.notEqual(state.route,original);
  assert.equal(state.changes,1);
});

test('noise-free simulation reaches every published Sterling approach',()=>{
  for (const {properties:approach} of approaches) {
    const route=calculateRoute(sterling,community.entranceNode,approach,true)!;
    let state=startNavigation(route);
    let timestamp=1000;
    for (let metres=0;metres<route.length+35;metres+=5) {
      state=advance(state,sterling,approach,simulatedFix(route,metres,timestamp),timestamp,true);
      timestamp+=1000;
    }
    assert.equal(state.status,'arrived',approach.id);
  }
});

test('live acquisition waits for a usable fix and starts the route at the matched road position',()=>{
  let session=receiveLocation({},network,destination,{coord:xy(20,0),accuracy:4,at:1000},14000);
  assert.equal(session.status,'uncertain');
  assert.equal(session.nav,undefined);
  session=receiveLocation(session,network,destination,{coord:xy(20,0),accuracy:30,at:14000},14000);
  assert.equal(session.status,'uncertain');
  assert.equal(session.nav,undefined);
  session=receiveLocation(session,network,destination,{coord:xy(20,0),accuracy:4,at:15000},15000);
  assert.equal(session.nav?.status,'following');
  assert.equal(session.nav?.match?.edge,'east');
  assert.equal(session.nav?.route.length,50);
  assert.deepEqual(session.nav?.route.coordinates[0],xy(20,0));
});

test('routing audit accounts for all 246 villas and checks recovered approaches and inferred numbering',()=>{
  const unrouted=community.villas.filter(v=>!v.approach);
  assert.deepEqual(unrouted,[]);
  assert.equal(approaches.length,246);
  for (const [status,ids] of [
    ['approximate',['A4','A19','C21','C122','C123','C124']],['road-level',[]],
  ] as const) {
    assert.deepEqual(approaches.filter(f=>f.properties.status===status).map(f=>f.properties.id),ids);
  }
  const recovered=approaches.filter(f=>f.properties.source.startsWith('Current villa geometry'));
  assert.deepEqual(recovered.map(f=>f.properties.id),['A2','A3','A7','B9','B63','B67','B83','D1']);
  assert.ok(recovered.every(f=>f.properties.status==='provisional'));
  for (const [id,edge,fraction] of [
    ['C21','759785461:0',0],['C123','791378207:0',0],['C124','1278979349:0',1],
  ] as const) {
    const endpoint=approaches.find(f=>f.properties.id===id)!.properties;
    assert.equal(endpoint.edge,edge);
    assert.equal(endpoint.fraction,fraction);
    assert.ok(endpoint.endpointLabel);
  }
  const b = (id:string) => recovered.find(f=>f.properties.id===id)!.properties;
  for (const id of ['B63','B83']) {
    assert.equal(b(id).numbering?.printedLabel,'B83');
    assert.equal(b(id).numbering?.status,'inferred');
    assert.equal(b(id).edge,'791378209:0');
  }
  assert.ok(b('B83').fraction < b('B63').fraction);
  const d1=community.villas.find(v=>v.id==='D1')!;
  assert.equal(d1.road,'18');
  assert.equal(d1.category,'D');
  assert.ok(read<FeatureCollection>('footprints.geojson').features.some(f=>f.properties?.id==='D1'));
  const d1Approach=recovered.find(f=>f.properties.id==='D1')!.properties;
  const a21=approaches.find(f=>f.properties.id==='A21')!.properties;
  assert.equal(d1Approach.edge,'759785472:6');
  assert.equal(d1Approach.edge,a21.edge);
  assert.ok(0<d1Approach.fraction && d1Approach.fraction<a21.fraction);
  assert.ok(calculateRoute(sterling,community.entranceNode,d1Approach,true));
});
