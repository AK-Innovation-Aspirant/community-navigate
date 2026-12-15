import type {Arrival,Network} from './community.ts';
import {advance,assessFix,startNavigation} from './positioning.ts';
import type {Fix,FixIssue,FixTrace,Navigation} from './positioning.ts';
import {calculateRoute} from './routing.ts';

export type Session = {nav?:Navigation; last?:Fix; status?:'uncertain'|'unavailable'; issue?:FixIssue};

export function receiveLocation(session: Session, network: Network, arrival: Arrival, fix: Fix, now: number, trace?:FixTrace): Session {
  if (session.nav) {
    const nav=advance(session.nav,network,arrival,fix,now,true,trace);
    return nav===session.nav ? session : {nav};
  }
  const assessment = assessFix(network,fix,session.last,now,true,trace);
  if (assessment.kind === 'ignored') return session;
  if (assessment.kind !== 'matched') {
    return {status:'uncertain',issue:assessment.reason,last:assessment.kind === 'unmatched' ? fix : session.last};
  }
  const {match,course} = assessment;
  const route = calculateRoute(network,match,arrival,true);
  return route ? {nav:{...startNavigation(route),last:fix,match,course,status:'following'}}
    : {status:'unavailable',last:fix};
}
