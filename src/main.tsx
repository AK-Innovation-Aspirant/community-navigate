import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {Community,Destination} from './community.ts';
import {destinationName,loadCommunity,resolveCommunitySlug,searchDestinations} from './community.ts';
import {calculateRoute,interpolate} from './routing.ts';
import type {Fix} from './positioning.ts';
import {MAX_FIX_AGE_MS,simulatedFix,startNavigation} from './positioning.ts';
import {receiveLocation} from './navigation-session.ts';
import type {Session} from './navigation-session.ts';
import {gpsDiagnostics} from './gps-diagnostics.ts';
import './style.css';

const MapView=lazy(()=>import('./MapView.tsx'));

function Application() {
  const base = import.meta.env.BASE_URL;
  const slug = resolveCommunitySlug(window.location.pathname, base);
  if (slug !== null) return <CommunityNavigation slug={slug} base={base}/>;

  return <main className="community-directory">
    <header>
      <span className="brand-mark" aria-hidden="true">↗</span>
      <h1>Community Navigate</h1>
    </header>
    <h2>Available communities</h2>
    {__COMMUNITIES__.length ? <ul className="community-list">
      {__COMMUNITIES__.map(community => <li key={community.id}>
        <a href={`${base}${community.id}/`}>
          <span>
            <strong>{community.name}</strong>
            {community.locality && <small>{community.locality}</small>}
          </span>
          <span aria-hidden="true">→</span>
        </a>
      </li>)}
    </ul> : <p>No communities available.</p>}
  </main>;
}

function CommunityNavigation({slug,base}:{slug:string; base:string}) {
  const [community,setCommunity] = useState<Community>();
  const [error,setError] = useState('');
  useEffect(()=>{
    const request=new AbortController();
    loadCommunity(slug,base,request.signal).then(setCommunity).catch(error=>{
      if (!request.signal.aborted) setError(String(error.message));
    });
    return ()=>request.abort();
  },[slug,base]);
  if (!community) return <main className="loading"><strong>Community Navigate</strong><p role={error?'alert':undefined}>
    {error || 'Loading community map…'}</p></main>;
  return <NavigationPage community={community}/>;
}

const developerMode = import.meta.env.DEV || new URLSearchParams(window.location.search).get('dev')==='1';
const formatDistance = (length:number) => `${Math.max(0,Math.round(length))} m`;

function NavigationPage({community}:{community:Community}) {
  const {info,network,arrivals}=community;
  const [destination,setDestination]=useState<Destination>();
  const [query,setQuery]=useState('');
  const [searchOpen,setSearchOpen]=useState(false);
  const [activeOption,setActiveOption]=useState(-1);
  const [mode,setMode]=useState<'idle'|'live'|'simulate'>('idle');
  const searchInput=useRef<HTMLInputElement>(null);
  const searchForm=useRef<HTMLFormElement>(null);
  const [heading,setHeading]=useState(false);
  const [session,setSession]=useState<Session>({});
  const {nav}=session;
  const [gpsError,setGpsError]=useState('');
  const [gpsIssue,setGpsIssue]=useState<'timeout'|'unavailable'|'reacquiring'>();
  const [recordGps,setRecordGps]=useState(false);
  const diagnostics=useRef<ReturnType<typeof gpsDiagnostics>|undefined>(undefined);
  const [clock,setClock]=useState(Date.now());
  const [startedAt,setStartedAt]=useState(0);
  const [simSpeed,setSimSpeed]=useState(1);
  const villa=destination && 'category' in destination ? destination : undefined;
  const arrival=destination && ('category' in destination ? arrivals[destination.approach ?? destination.id] : destination.arrival);
  const roadOnly=arrival?.status==='road-level';
  const edge=arrival && network.edges.find(e=>e.id===arrival.edge);
  const preview=useMemo(()=>arrival ? calculateRoute(network,info.entranceNode,arrival,true) : null,[arrival,network,info]);
  const arrivalCoord=useMemo(()=>edge && arrival ? interpolate(network.nodes[edge.a],network.nodes[edge.b],arrival.fraction)
    : undefined,[edge,arrival,network]);
  const results=useMemo(()=>searchDestinations(info,query),[info,query]);

  useEffect(()=>{
    if (!searchOpen) return;
    function closeOutside(event:PointerEvent) {
      if (event.target instanceof Node && !searchForm.current?.contains(event.target)) setSearchOpen(false);
    }
    document.addEventListener('pointerdown',closeOutside,true);
    return ()=>document.removeEventListener('pointerdown',closeOutside,true);
  },[searchOpen]);

  const stop=useCallback(()=>{
    setMode('idle');
    setSession({});
    setGpsError('');
    setGpsIssue(undefined);
    setHeading(false);
  },[]);
  const select=useCallback((selected:Destination)=>{
    stop();
    setDestination(selected);
    setQuery('category' in selected ? selected.id : selected.name);
    searchInput.current?.blur();
    setSearchOpen(false);
    setActiveOption(-1);
  },[stop]);
  const mapSelect=useCallback((id:string)=>{
    const selected=info.villas.find(v=>v.id===id) ?? info.places?.find(place=>place.id===id);
    if (selected) select(selected);
  },[info,select]);

  const finished = nav?.status==='arrived';
  useEffect(()=>{
    if (mode==='idle' || !preview || !arrival || finished) return;
    let active=true;
    let current:Session=mode==='simulate' ? {nav:startNavigation(preview)} : {};
    const recorder=diagnostics.current;
    let lastCallback=Date.now();
    let newestTimestamp=-Infinity;
    const receive=(observation:Fix,origin:string)=>{
      if (!active || document.hidden) return;
      const now=Date.now();
      if (Number.isFinite(observation.at) && observation.at<=now+1000 &&
          now-observation.at<=MAX_FIX_AGE_MS && observation.at>newestTimestamp) {
        newestTimestamp=observation.at;
        lastCallback=now;
      }
      setClock(now);
      const next=receiveLocation(current,network,arrival,observation,now,recorder?.observe(observation,now,origin));
      if (next===current) return;
      if (next.nav?.match && next.nav.status!=='uncertain') recorder?.usable(now);
      const from=current.nav?.status ?? current.status ?? 'acquiring';
      const to=next.nav?.status ?? next.status ?? 'acquiring';
      if (from!==to || (current.nav?.issue ?? current.issue)!==(next.nav?.issue ?? next.issue)) {
        recorder?.record('navigation-transition',{from,to,reason:next.nav?.issue ?? next.issue,
          roadEdge:next.nav?.match?.edge,progressM:next.nav?.progress},now);
      }
      current=next;
      setGpsIssue(undefined);
      setSession(next);
    };
    const acquisitionTimeout=15000;
    const options:PositionOptions={enableHighAccuracy:true,maximumAge:1000,timeout:acquisitionTimeout};
    let watch:number|undefined;
    let generation=0;
    let probePending=false;
    let lastProbe=0;
    let receivedWatchResponse=false;
    let replay:number|undefined;
    const geo=navigator.geolocation;
    function clearWatch() {
      generation++;
      probePending=false;
      if (watch!==undefined) geo.clearWatch(watch);
      watch=undefined;
    }
    function onPosition(position:GeolocationPosition,origin:string) {
      const {longitude,latitude,accuracy,heading,speed}=position.coords;
      receive({coord:[longitude,latitude],accuracy,at:position.timestamp,
        heading:Number.isFinite(heading) ? heading ?? undefined : undefined,
        speed:Number.isFinite(speed) ? speed ?? undefined : undefined},origin);
    }
    function onError(error:GeolocationPositionError,origin:string) {
      recorder?.record('browser-error',{origin,code:error.code,message:error.message});
      if (error.code===1) {
        active=false;
        clearWatch();
        stop();
        setGpsError('Enable location access to start navigation.');
      } else {
        setGpsIssue(error.code===3?'timeout':'unavailable');
      }
    }
    function startWatch() {
      const token=++generation;
      lastCallback=Date.now();
      watch=geo.watchPosition(
        position=>{
          if (!active || token!==generation) return;
          receivedWatchResponse=true;
          onPosition(position,'watch');
        },
        error=>{
          if (!active || token!==generation) return;
          receivedWatchResponse=true;
          onError(error,'watch');
        },options);
    }
    const timer=window.setInterval(()=>{
      const now=Date.now();
      setClock(now);
      if (mode!=='live' || document.hidden || watch===undefined || !receivedWatchResponse || probePending ||
          now-lastCallback<=MAX_FIX_AGE_MS || now-lastProbe<acquisitionTimeout) return;
      const token=generation;
      const callbackAtRequest=lastCallback;
      probePending=true;
      lastProbe=now;
      recorder?.record('recovery-probe');
      geo.getCurrentPosition(position=>{
        if (!active || token!==generation) return;
        probePending=false;
        onPosition(position,'probe');
      },error=>{
        if (!active || token!==generation) return;
        probePending=false;
        if (error.code===1 || lastCallback===callbackAtRequest) onError(error,'probe');
        else recorder?.record('superseded-probe-error',{code:error.code,message:error.message});
      },{...options,maximumAge:0});
    },1000);
    function visibility() {
      recorder?.record('visibility',{hidden:document.hidden});
      if (mode!=='live' || !geo || !window.isSecureContext || !active) return;
      if (document.hidden) clearWatch();
      else {
        setClock(Date.now());
        setGpsIssue('reacquiring');
        startWatch();
      }
    }
    document.addEventListener('visibilitychange',visibility);
    if (mode==='simulate') {
      let travelled=0;
      const tick=()=>{
        if (document.hidden) return;
        receive(simulatedFix(preview,travelled,Date.now()),'simulation');
        travelled=Math.min(preview.length+8,travelled+8*simSpeed);
      };
      tick();
      replay=window.setInterval(tick,simSpeed === 1 ? 1000 : 450);
    } else if (geo && window.isSecureContext) {
      if (!document.hidden) startWatch();
    } else {
      recorder?.record('browser-unavailable',{secureContext:window.isSecureContext});
      stop();
      setGpsError('Location access is unavailable in this browser.');
    }
    return ()=>{
      active=false;
      clearWatch();
      window.clearInterval(replay);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',visibility);
      recorder?.record('watch-ended');
    };
  },[mode,preview,arrival,network,stop,simSpeed,finished]);

  function start(next:'live'|'simulate') {
    if (!preview || roadOnly || !destination) return;
    diagnostics.current=developerMode && recordGps ? gpsDiagnostics(info.id,destination.id,next) : undefined;
    diagnostics.current?.record('start');
    setGpsError('');
    setGpsIssue(undefined);
    setSession(next==='simulate' ? {nav:startNavigation(preview)} : {});
    setStartedAt(Date.now());
    setClock(Date.now());
    setMode(next);
  }

  const route=nav?.route ?? preview;
  const stale=clock-(nav?.last?.at ?? startedAt)>MAX_FIX_AGE_MS;
  const confident=!!nav && !stale && !gpsIssue && (nav.status==='following'||nav.status==='rerouted');
  const activeFix=confident || (!stale && !gpsIssue && (nav?.status==='off-route' || finished)) ? nav?.last : undefined;
  const upcoming=confident && nav.route.instructions.find(step=>step.kind!=='arrival' && step.at>0 && step.at>=nav.progress-3);
  const currentLeg=confident && nav.route.legs.find(leg=>leg.start+leg.length>nav.progress);
  const guidance=upcoming ? `${upcoming.text} in ${formatDistance(upcoming.at-(nav?.progress ?? 0))}`
    : currentLeg ? `Follow ${currentLeg.edge.name}` : '';
  const fixIssue=nav?.issue ?? session.issue;
  const lostLocation=!!nav?.last && (stale || !!gpsIssue);
  const status=finished ? (arrival?.status==='approximate'
    ? villa ? "You're near the estimated roadside point. Check the villa number."
      : `You're near the ${destination ? destinationName(destination) : 'destination'} roadside approach.`
    : "You're near your destination.")
    : lostLocation
      ? 'Location signal lost. Trying to reconnect...'
      : gpsIssue==='unavailable' ? 'Location temporarily unavailable. Retrying...'
        : gpsIssue==='reacquiring' ? 'Finding your location...'
          : fixIssue==='accuracy' ? 'Location uncertain. Move to an open area.'
            : fixIssue==='ambiguous' || fixIssue==='course' ? 'Checking which road you are on. If safe, move along the road.'
              : fixIssue==='no-road' ? 'Looking for a nearby mapped road.'
                : fixIssue ? 'Waiting for a reliable location...'
                  : session.status==='unavailable' ? 'No route from your location.'
                    : nav?.status==='off-route' ? (nav.offCount>=3 ? 'No route from your location.' : 'Updating your route...')
                      : confident ? '' : gpsIssue==='timeout' || clock-startedAt>15000 ? 'Still finding your location...' : 'Finding your location...';
  useEffect(()=>{
    if (mode!=='idle') diagnostics.current?.record('state',{navigation:nav?.status,
      acquisition:session.status,fixIssue,browserIssue:gpsIssue,message:status});
  },[mode,nav?.status,session.status,fixIssue,gpsIssue,status]);
  const readableRoad=(name:string)=>name.match(/^\d+$/) ? `Lane ${name}` : name;
  return <div className="app">
    <header className="topbar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">↗</span><span>Community Navigate</span></div>
      {mode==='simulate' && <span className="site-pill">GPS simulation</span>}
    </header>
    <main className="workspace">
      <aside className="trip-panel" aria-label="Trip planner">
        <div className="trip-search">
        <div className="place">
          <h1>{info.name}</h1>
        </div>
        <form ref={searchForm} className="search" onBlur={event=>{
          // Safari can blur the field without a new focus target before activating a suggestion.
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setSearchOpen(false);
        }} onSubmit={event=>{
          event.preventDefault();
          const option=results[activeOption] ?? results[0];
          if (option && query.trim()) select(option);
        }}>
          <label htmlFor="villa-query">Destination</label>
          <div className="search-input"><span aria-hidden="true">⌕</span>
            <input ref={searchInput} id="villa-query" placeholder="Search villas or places" value={query} autoComplete="off"
              role="combobox" aria-autocomplete="list" aria-expanded={searchOpen}
              aria-controls={searchOpen ? "villa-options" : undefined} aria-activedescendant={searchOpen && activeOption>=0 ? `villa-option-${activeOption}` : undefined}
              onFocus={()=>setSearchOpen(true)}
              onChange={e=>{setQuery(e.target.value);setSearchOpen(true);setActiveOption(-1);}}
              onKeyDown={e=>{
                if (e.key==='Escape') {setSearchOpen(false);setActiveOption(-1);}
                if (e.key==='ArrowDown'||e.key==='ArrowUp') {
                  e.preventDefault();setSearchOpen(true);
                  setActiveOption(index=>Math.max(-1,Math.min(results.length-1,index+(e.key==='ArrowDown'?1:-1))));
                }
              }}/>
            {query && <button type="button" aria-label="Clear destination" onClick={()=>{
              stop();setDestination(undefined);setQuery('');setSearchOpen(false);setActiveOption(-1);
            }}>×</button>}
          </div>
          {searchOpen && <ul id="villa-options" className="search-results" role="listbox" aria-label="Destination suggestions">
            {results.length ? results.map((villa,i)=><li key={villa.id} role="presentation">
              <button type="button" tabIndex={-1} id={`villa-option-${i}`} role="option"
                aria-selected={i===activeOption} onClick={()=>select(villa)}>
                <span>{'category' in villa && <i className={`type-${villa.category}`}/>}<strong>{'category' in villa ? villa.id : villa.name}</strong></span>
                <small>{readableRoad(villa.road)}</small>
              </button>
            </li>) : <li className="no-results">No destinations match your search.</li>}
          </ul>}
        </form>

        </div>
        <div className="trip-summary">
        {destination && <section className="trip-card" aria-label="Selected destination">
          <div className="trip-name">{villa && <i className={`type-${villa.category}`}/>}<div>
            <h2>{destinationName(destination)}</h2><p>{readableRoad(destination.road)}</p></div>
            {route && <div className="distance">
              <strong>{formatDistance(route.length-(nav?.progress ?? 0))}</strong>
              <small>{nav ? 'remaining' : 'from main gate'}</small>
            </div>}
          </div>
          {!preview && <div className="notice" role="status">
              <strong>{villa ? 'Navigation unavailable for this villa.' : 'Navigation unavailable for this destination.'}</strong>
              {villa?.reason && <p>{villa.reason}</p>}
            </div>}
          {preview && arrival?.numbering?.status==='inferred' && <p className="tip">Villa numbering inferred from the layout. Check the door number.</p>}
          {preview && roadOnly && <p className="notice"><strong>{arrival?.label}</strong><br/>
            Road directions only. Villa entrance unknown.</p>}
          {preview && arrival?.status==='approximate' && <p className="tip">
            {arrival.endpointLabel && <><strong>{arrival.endpointLabel}</strong><br/></>}
            {villa ? 'Estimated roadside location. Check the villa number.' : 'Estimated roadside approach. The entrance has not been verified.'}
          </p>}
          {preview && arrival?.status==='provisional' && <p className="tip">Approximate approach. Confirm the villa on arrival.</p>}
          {preview && !roadOnly && mode==='idle' && <>
            <button className="primary" onClick={()=>start('live')}>Start navigation <span aria-hidden="true">↗</span></button>
            {developerMode && <button className="secondary" onClick={()=>start('simulate')}>Simulate GPS</button>}
          </>}
          {mode!=='idle' && <>
            <div className="live" role="status">
              {status && <strong>{status}</strong>}
              {guidance && <p>{guidance}</p>}
            </div>
            <button className="secondary" onClick={stop}>{mode==='simulate'?'Stop simulation':'End navigation'}</button>
          </>}
          {gpsError && <p role="alert" className="notice">{gpsError}</p>}
        </section>}
        <details className="map-info"><summary>Map and route details</summary>
          {preview && mode==='idle' && <ol className="steps">{preview.instructions.map((step,i)=>
            <li key={i}>{step.kind==='arrival' && (roadOnly || !villa) ? `Reach ${arrival?.label ?? destination?.id}` : step.text} <small>{formatDistance(step.at)}</small></li>)}</ol>}
          <p>{info.routingProfile}. The gate and access rules need on-site confirmation. Villa geometry and road approaches are provisional unless marked verified.</p>
          <p>Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Footprints from <a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a> and OSM.</p>
          <p><a href={`${import.meta.env.BASE_URL}communities/${info.id}/SOURCES.md`}>Dataset credits, licences and downloads</a></p>
          {villa && <p>Villa geometry: {villa.provider || villa.geometry}.</p>}
          {developerMode && <div>
            <label><input type="checkbox" checked={recordGps} disabled={mode!=='idle'}
              onChange={e=>setRecordGps(e.target.checked)}/> Record GPS diagnostics for next trip</label>
            <button type="button" className="secondary" disabled={!diagnostics.current} onClick={()=>diagnostics.current?.download()}>Download GPS diagnostics</button>
          </div>}
          {developerMode && mode==='idle' && <label>Simulation speed <select value={simSpeed} onChange={e=>setSimSpeed(Number(e.target.value))}>
            <option value={1}>Standard</option><option value={1.3}>Fast</option></select></label>}
        </details>
        </div>
      </aside>
      <Suspense fallback={<section className="map-panel" aria-label="Community map"><div className="map-message">Loading the community map…</div></section>}>
      <MapView community={community} selected={destination?.id} route={route} fix={activeFix}
        course={confident?nav?.course:undefined} heading={heading} onHeadingToggle={()=>setHeading(current=>!current)} arrival={arrivalCoord} onSelect={mapSelect}/>
      </Suspense>
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Application/>);
