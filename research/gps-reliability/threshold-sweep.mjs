import {readFileSync} from 'node:fs';
import {assessFix} from '../../src/positioning.ts';
import {interpolate,traversable} from '../../src/routing.ts';

const network=JSON.parse(readFileSync(new URL('../../public/communities/sterling-villa-grande/network.json',import.meta.url),'utf8'));
const edges=network.edges.filter(edge=>traversable(edge,true) && edge.length>=10);
const byID=new Map(edges.map(edge=>[edge.id,edge]));
console.log('accuracy_m,total,same_edge,same_named_connected_edge,other_edge,ambiguous,no_road,accuracy_rejected');
for (const accuracy of [4,10,16,22,27]) {
  const counts={same:0,connected:0,other:0,ambiguous:0,'no-road':0,accuracy:0};
  for (const edge of edges) {
    const a=network.nodes[edge.a], b=network.nodes[edge.b];
    for (const fraction of [.25,.5,.75]) {
      const [lon,lat]=interpolate(a,b,fraction);
      const eastScale=111320*Math.cos(lat*Math.PI/180);
      const dx=(b[0]-a[0])*eastScale, dy=(b[1]-a[1])*110630;
      const length=Math.hypot(dx,dy);
      for (const offset of [-accuracy/2,0,accuracy/2]) {
        const coord=[lon-dy/length*offset/eastScale,lat+dx/length*offset/110630];
        const result=assessFix(network,{coord,accuracy,at:1000},undefined,1000,true);
        if (result.kind!=='matched') {
          if (!(result.reason in counts)) throw Error(result.reason);
          counts[result.reason]++;
          continue;
        }
        const matched=byID.get(result.match.edge) ?? network.edges.find(road=>road.id===result.match.edge);
        if (matched.id===edge.id) counts.same++;
        else if (matched.name===edge.name && [edge.a,edge.b].some(node=>matched.a===node || matched.b===node)) counts.connected++;
        else counts.other++;
      }
    }
  }
  console.log([accuracy,edges.length*9,...Object.values(counts)].join(','));
}
