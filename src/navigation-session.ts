import type {Arrival,Network} from './community.ts';
import {advance,assessFix,startNavigation} from './positioning.ts';
import type {Fix,Navigation} from './positioning.ts';
import {calculateRoute} from './routing.ts';

export type Session = {nav?:Navigation; last?:Fix; status?:'uncertain'|'unavailable'};

export function receiveLocation(session: Session, network: Network, arrival: Arrival, fix: Fix, now: number): Session {
  if (session.nav) return {nav:advance(session.nav,network,arrival,fix,now,true)};
  const assessment = assessFix(network,fix,session.last,now,true);
  if (assessment.kind === 'ignored') return session;
  if (assessment.kind !== 'matched') {
    return {status:'uncertain',last:assessment.kind === 'unmatched' ? fix : session.last};
  }
  const {match,course} = assessment;
  const route = calculateRoute(network,match,arrival,true);
  return route ? {nav:{...startNavigation(route),last:fix,match,course,status:'following'}}
    : {status:'unavailable',last:fix};
}
