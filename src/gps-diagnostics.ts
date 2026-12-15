import type {Fix,FixTrace} from './positioning.ts';

type Detail = Record<string,unknown>;
type Event = Detail & {event:string; elapsedMs:number};
const MAX_EVENTS=2000;

export function gpsDiagnostics(community:string,destination:string,mode:string) {
  const startedAt=Date.now();
  const events:Event[]=[];
  let droppedEvents=0;
  let firstUsableMs:number|undefined;
  function record(event:string,detail:Detail={},now=Date.now()) {
    if (events.length===MAX_EVENTS) {
      events.shift();
      droppedEvents++;
    }
    events.push({event,elapsedMs:now-startedAt,...detail});
  }
  return {
    record,
    observe(fix:Fix,now:number,origin:string):FixTrace {
      return (assessment,candidates,course)=>record('fix',{
        origin,coordinates:fix.coord,accuracyM:fix.accuracy,timestamp:fix.at,ageMs:now-fix.at,
        speedMps:fix.speed ?? null,headingDeg:fix.heading ?? null,courseDeg:course ?? null,
        assessment,candidates:candidates ?? [],
      },now);
    },
    usable(now:number) {firstUsableMs ??= now-startedAt;},
    download() {
      const report={version:1,community,destination,mode,startedAt,userAgent:navigator.userAgent,
        firstUsableMs:firstUsableMs ?? null,droppedEvents,events};
      const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
      const link=document.createElement('a');
      link.href=url;
      link.download='community-navigate-gps.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },
  };
}
