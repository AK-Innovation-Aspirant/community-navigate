import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {calculateRoute, distance} from '../../src/routing.ts';

const [beforeDirectory,afterDirectory,output]=process.argv.slice(2);
assert.ok(beforeDirectory && afterDirectory,'Supply the baseline and recovered package directories.');
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name),'utf8'));
function load(dir) {
  const manifest=read(dir,'community.json');
  const network=read(dir,'network.json');
  const features=read(dir,'approaches.geojson').features;
  const points=new Map(features.map(feature=>[feature.properties.id,feature]));
  assert.equal(points.size,features.length);
  const villas=new Map(manifest.villas.map(villa=>[villa.id,villa]));
  assert.equal(villas.size,246);
  const routes=new Map();
  for (const villa of villas.values()) {
    const point=points.get(villa.id);
    assert.equal(Boolean(villa.approach),Boolean(point),villa.id);
    if (!point) continue;
    assert.ok(['provisional','verified','approximate','road-level'].includes(point.properties.status),villa.id);
    assert.ok(point.properties.fraction>=0 && point.properties.fraction<=1);
    const route=calculateRoute(network,manifest.entranceNode,point.properties,true);
    assert.ok(route,villa.id);
    assert.ok(distance(route.coordinates.at(-1),point.geometry.coordinates)<.15,villa.id);
    assert.ok(route.legs.every(leg=>['allowed','admitted'].includes(leg.edge.access)),villa.id);
    routes.set(villa.id,route);
  }
  return {villas,points,routes};
}
for(const name of ['map.geojson','network.json','plots.geojson','footprints.geojson','verified-arrivals.geojson']) {
  assert.deepEqual(read(afterDirectory,name),read(beforeDirectory,name),name);
}
const baseline=load(beforeDirectory);
const recovered=load(afterDirectory);
assert.deepEqual([...baseline.villas.keys()],[...recovered.villas.keys()]);
const rows=['villa,road,result,confidence,edge,fraction,approach_offset_m,gate_route_m'];
for (const [id,villa] of recovered.villas) {
  const point=recovered.points.get(id)?.properties;
  const prior=baseline.points.get(id);
  const route=recovered.routes.get(id);
  const result=prior?'unchanged':route?'recovered':'unresolved';
  if (prior) {
    assert.deepEqual(recovered.points.get(id),prior,id);
    assert.deepEqual(route,baseline.routes.get(id),id);
  }
  rows.push([id,villa.road,result,point?.status,point?.edge,point?.fraction,point?.geometryOffsetM,route?.length.toFixed(2)].join(','));
}
writeFileSync(output ?? new URL('routing-audit.csv',import.meta.url),rows.join('\n')+'\n');
console.log(`${baseline.routes.size} → ${recovered.routes.size} routes; ${246-recovered.routes.size} unresolved; all existing routes and geometry identical.`);
