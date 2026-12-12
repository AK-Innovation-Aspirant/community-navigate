import type {Coord,Network,RoadPosition,Arrival} from './community.ts';
import {angle,bearing,calculateRoute,distance,interpolate,project,traversable} from './routing.ts';
import type {Route} from './routing.ts';

export type Fix = {coord: Coord; accuracy: number; at: number; heading?: number; speed?: number};
type Match = RoadPosition & {coord: Coord; forward?: boolean};
export type Navigation = {route: Route; status: 'waiting'|'uncertain'|'off-route'|'following'|'rerouted'|'arrived';
  progress: number; offCount: number; arrivals: number; last?: Fix; match?: Match; course?: number; changes:number};
export const startNavigation = (route: Route): Navigation =>
  ({route,status:'waiting',progress:0,offCount:0,arrivals:0,changes:0});

export function roadMatch(network: Network, fix: Fix, admitted: boolean, course?: number): Match | undefined {
  if (fix.accuracy > 22 || fix.accuracy <= 0 || !Number.isFinite(fix.accuracy)) return;
  const candidates = network.edges.filter(e => traversable(e,admitted)).flatMap(edge => {
    const [a,b] = [network.nodes[edge.a],network.nodes[edge.b]];
    const snap = project(fix.coord,a,b);
    if (snap.distance > Math.max(5,fix.accuracy)) return [];
    const forward = course === undefined ? undefined : Math.abs(angle(course,bearing(a,b))) <= 63;
    const backward = course === undefined ? undefined : Math.abs(angle(course,bearing(b,a))) <= 63;
    if (course !== undefined && !(forward && edge.ab) && !(backward && edge.ba)) return [];
    return [{edge:edge.id, coord:snap.coord, fraction:snap.fraction, distance:snap.distance,
      forward: course === undefined ? undefined : !!forward}];
  }).sort((a,b) => a.distance-b.distance);
  const best = candidates[0];
  if (!best || candidates.some(c => c.edge !== best.edge && distance(c.coord,best.coord) > 4 &&
      c.distance-best.distance < Math.max(3,fix.accuracy*.65))) return;
  return best;
}

export function assessFix(network: Network, fix: Fix, last: Fix | undefined, now: number, admitted: boolean):
  {kind:'ignored'|'rejected'|'unmatched'} | {kind:'matched'; match:Match; course?:number} {
  if (last && fix.at <= last.at) return {kind:'ignored'};
  if (now-fix.at > 12000 || fix.at > now+1000 || !fix.coord.every(Number.isFinite)) return {kind:'rejected'};
  const moved = last ? distance(last.coord,fix.coord) : 0;
  const elapsed = last ? (fix.at-last.at)/1000 : 0;
  if (last && elapsed < 6 && moved > 18*elapsed+last.accuracy+fix.accuracy) return {kind:'rejected'};
  const course = fix.heading !== undefined && (fix.speed ?? 0) > 1.3 ? fix.heading
    : last && moved > Math.max(6,(last.accuracy+fix.accuracy)*.7) && elapsed <= 8
      ? bearing(last.coord,fix.coord) : undefined;
  const match = roadMatch(network,fix,admitted,course);
  return match ? {kind:'matched',match,course} : {kind:'unmatched'};
}

export function advance(state: Navigation, network: Network, destination: Arrival, fix: Fix,
                        now: number, admitted: boolean): Navigation {
  if (state.status === 'arrived') return state;
  const assessment = assessFix(network,fix,state.last,now,admitted);
  if (assessment.kind === 'ignored') return state;
  const pause = {...state,status:'uncertain' as const,offCount:0,arrivals:0,match:undefined,course:undefined};
  if (assessment.kind !== 'matched') return assessment.kind === 'unmatched' ? {...pause,last:fix} : pause;
  const {match,course} = assessment;
  const common = {...state,last:fix,match,course};
  const route = state.route;
  const onRoute = route.legs.flatMap(leg => {
    if (leg.edge.id !== match.edge || (course !== undefined &&
        Math.abs(angle(course,bearing(leg.from,leg.to))) > 80)) return [];
    const projected = project(match.coord,leg.from,leg.to);
    if (projected.distance > 6) return [];
    return [leg.start+projected.fraction*leg.length];
  });
  if (!onRoute.length && route.length > 0.01) {
    const previous = network.edges.find(e=>e.id===state.match?.edge);
    const current = network.edges.find(e=>e.id===match.edge);
    const continuous = previous && current && [previous.a,previous.b].some(id=>id===current.a || id===current.b);
    const offCount = state.offCount && continuous ? state.offCount+1 : 1;
    if (offCount < 3) return {...common,status:'off-route',offCount,arrivals:0};
    const replacement = calculateRoute(network,match,destination,admitted);
    return replacement ? {...startNavigation(replacement),last:fix,match,course,status:'rerouted',changes:state.changes+1}
      : {...common,status:'off-route',offCount,arrivals:0};
  }
  const station = onRoute.sort((a,b) => Math.abs(a-state.progress)-Math.abs(b-state.progress))[0] ?? 0;
  if (station+15 < state.progress) return {...pause,last:fix};
  const progress = Math.max(state.progress,station);
  const target = route.coordinates.at(-1);
  const endpoint = network.edges.find(e=>e.id===destination.edge);
  const matchedEdge = network.edges.find(e=>e.id===match.edge);
  const junction = destination.fraction < .01 ? endpoint?.a : destination.fraction > .99 ? endpoint?.b : undefined;
  const sameApproach = destination.edge===match.edge || (junction && matchedEdge &&
    (matchedEdge.a===junction || matchedEdge.b===junction) && distance(match.coord,network.nodes[junction])<3);
  const near = target && fix.accuracy <= 10 && route.length-station <= 8 &&
    distance(fix.coord,target) <= 12 && sameApproach;
  const arrivals = near ? state.arrivals+1 : 0;
  return {...common,status:arrivals >= 2 ? 'arrived' : 'following',progress,arrivals,offCount:0};
}

export function simulatedFix(route: Route, travelled: number, at: number): Fix {
  const leg = route.legs.find(l => l.start+l.length >= travelled) ?? route.legs.at(-1);
  if (!leg) return {coord:route.coordinates[0],accuracy:3,at};
  const fraction = Math.max(0,Math.min(1,(travelled-leg.start)/leg.length));
  return {coord:interpolate(leg.from,leg.to,fraction),accuracy:3,at,
    heading:bearing(leg.from,leg.to),speed:travelled <= route.length ? 4 : 0};
}
