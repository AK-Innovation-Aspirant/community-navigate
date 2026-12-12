import createGraph from 'ngraph.graph';
import { aStar } from 'ngraph.path';
import type { Coord, Network, Road, RoadPosition } from './community.ts';

export const clamp = (fraction: number) => Math.max(0,Math.min(1,fraction));
const radians = Math.PI / 180;
const metres = (a: Coord,b: Coord): Coord =>
  [(b[0]-a[0])*111320*Math.cos((a[1]+b[1])*radians/2),(b[1]-a[1])*110630];
export const distance = (a: Coord,b: Coord) => Math.hypot(...metres(a,b));
export const bearing = (a: Coord,b: Coord) => {
  const [east,north] = metres(a,b);
  return (Math.atan2(east,north)/radians+360)%360;
};
export const angle = (a: number,b: number) => ((b-a+540)%360)-180;
export const interpolate = (a: Coord,b: Coord,t: number): Coord =>
  [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
export function project(point: Coord, a: Coord, b: Coord) {
  const [x,y] = metres(a,b);
  const [px,py] = metres(a,point);
  const fraction = clamp((px*x+py*y)/(x*x+y*y || 1));
  const coord = interpolate(a,b,fraction);
  return {fraction, coord, distance: distance(coord,point)};
}

export const traversable = (edge: Road, admitted: boolean) =>
  edge.access === 'allowed' || (admitted && edge.access === 'admitted');
export type Origin = string | (RoadPosition & {forward?: boolean});
export type Leg = {edge: Road; from: Coord; to: Coord; length: number; start: number};
export type Instruction = {at: number; text: string; kind: 'start'|'left'|'right'|'continue'|'arrival'};
export type Route = {coordinates: Coord[]; legs: Leg[]; length: number; instructions: Instruction[]};

export function calculateRoute(network: Network, origin: Origin, destination: RoadPosition, admitted: boolean): Route | null {
  const allowed = network.edges.filter(e => traversable(e,admitted));
  const startEdge = typeof origin === 'string' ? null : allowed.find(e => e.id === origin.edge);
  const endEdge = allowed.find(e => e.id === destination.edge);
  const validFraction = (p: RoadPosition) => Number.isFinite(p.fraction) && p.fraction >= 0 && p.fraction <= 1;
  if (!endEdge || !validFraction(destination) ||
      (typeof origin === 'string' ? !network.nodes[origin] : !startEdge || !validFraction(origin))) return null;
  const graph = createGraph<Coord,{edge: Road; length: number}>();
  const start = typeof origin === 'string' ? origin : '@start';
  const end = '@end';
  const positions = {...network.nodes};
  if (typeof origin !== 'string' && startEdge) {
    positions[start] = interpolate(positions[startEdge.a],positions[startEdge.b],origin.fraction);
  }
  positions[end] = interpolate(positions[endEdge.a],positions[endEdge.b],destination.fraction);
  for (const [id,coord] of Object.entries(positions)) graph.addNode(id,coord);

  for (const edge of allowed) {
    const offsets: [string,number][] = [[edge.a,0],[edge.b,1]];
    if (typeof origin !== 'string' && edge.id === origin.edge) offsets.push([start,origin.fraction]);
    if (edge.id === destination.edge) offsets.push([end,destination.fraction]);
    offsets.sort((a,b) => a[1]-b[1]);
    for (let i=1;i<offsets.length;i++) {
      const [a,t] = offsets[i-1];
      const [b,u] = offsets[i];
      const length = edge.length*(u-t);
      const forward = typeof origin === 'string' || origin.forward !== false || a !== start || length < .01;
      const reverse = typeof origin === 'string' || origin.forward !== true || b !== start || length < .01;
      const link = (from: string,to: string) => {
        const previous = graph.getLink(from,to);
        if (!previous || previous.data.length > length) graph.addLink(from,to,{edge,length});
      };
      if (edge.ab && forward) link(a,b);
      if (edge.ba && reverse) link(b,a);
      // Endpoints at a junction share the exact OSM node, regardless of the
      // selected arriving edge's direction.
      if (length < .001) { link(a,b); link(b,a); }
    }
  }
  const path = aStar(graph,{oriented:true,distance:(_from,_to,link) => link.data.length}).find(start,end);
  if (!path.length) return null;
  const ids = path.map(n => String(n.id));
  if (ids[0] !== start) ids.reverse();
  let length = 0;
  const legs: Leg[] = [];
  for (let i=1;i<ids.length;i++) {
    const [a,b] = [ids[i-1],ids[i]];
    const link = graph.getLink(a,b);
    if (!link) return null;
    const {edge,length: segmentLength} = link.data;
    if (segmentLength > .001) legs.push({edge,from:positions[a],to:positions[b],length:segmentLength,start:length});
    length += segmentLength;
  }
  return {legs,length,coordinates:ids.map(id => positions[id]),instructions:instructions(legs,length)};
}

function instructions(legs: Leg[], length: number): Instruction[] {
  if (!legs.length) return [{at:0,text:'You are at the mapped approach',kind:'arrival'}];
  const result: Instruction[] = [{at:0,text:`Follow ${legs[0].edge.name}`,kind:'start'}];
  for (let i=1;i<legs.length;i++) {
    const previous = legs[i-1];
    const leg = legs[i];
    const turn = angle(bearing(previous.from,previous.to),bearing(leg.from,leg.to));
    if (previous.edge.name === leg.edge.name && Math.abs(turn) < 55) continue;
    const kind = Math.abs(turn) < 30 || Math.abs(turn) > 150 ? 'continue' : turn > 0 ? 'right' : 'left';
    const text = Math.abs(turn) > 150 ? 'Check signs before turning around' :
      kind === 'continue' ? `Continue on ${leg.edge.name}` : `Turn ${kind} onto ${leg.edge.name}`;
    if (text !== result.at(-1)?.text) result.push({at:leg.start,text,kind});
  }
  return [...result,{at:length,text:'Reach the mapped villa approach',kind:'arrival'}];
}
