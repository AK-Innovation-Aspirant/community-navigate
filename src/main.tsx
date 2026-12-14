import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {Community,Villa} from './community.ts';
import {loadCommunity,resolveCommunitySlug,searchVillas} from './community.ts';
import {calculateRoute,interpolate} from './routing.ts';
import type {Fix} from './positioning.ts';
import {simulatedFix,startNavigation} from './positioning.ts';
import {receiveLocation} from './navigation-session.ts';
import type {Session} from './navigation-session.ts';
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
  const [destination,setDestination]=useState<Villa>();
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
  const [clock,setClock]=useState(Date.now());
  const [startedAt,setStartedAt]=useState(0);
  const [simSpeed,setSimSpeed]=useState(1);
  const arrival=destination ? arrivals[destination.approach ?? destination.id] : undefined;
  const roadOnly=arrival?.status==='road-level';
  const edge=arrival && network.edges.find(e=>e.id===arrival.edge);
  const preview=useMemo(()=>arrival ? calculateRoute(network,info.entranceNode,arrival,true) : null,[arrival,network,info]);
  const arrivalCoord=useMemo(()=>edge && arrival ? interpolate(network.nodes[edge.a],network.nodes[edge.b],arrival.fraction)
    : undefined,[edge,arrival,network]);
  const results=useMemo(()=>searchVillas(info.villas,query),[info.villas,query]);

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
    setHeading(false);
  },[]);
  const select=useCallback((villa:Villa)=>{
    stop();
    setDestination(villa);
    setQuery(villa.id);
    searchInput.current?.blur();
    setSearchOpen(false);
    setActiveOption(-1);
  },[stop]);
  const mapSelect=useCallback((id:string)=>{
    const villa=info.villas.find(v=>v.id===id);
    if (villa) select(villa);
  },[info,select]);

  const finished = nav?.status==='arrived';
  useEffect(()=>{
    if (mode==='idle' || !preview || !arrival || finished) return;
    let active=true;
    const receive=(observation:Fix)=>{
      if (!active || document.hidden) return;
      const now=Date.now();
      setClock(now);
      setSession(state=>receiveLocation(state,network,arrival,observation,now));
    };
    const timer=window.setInterval(()=>setClock(Date.now()),1000);
    function hidden() {
      if (document.hidden) {
        setSession(mode==='simulate' && preview ? {nav:startNavigation(preview)} : {});
        setStartedAt(Date.now());
      }
    }
    document.addEventListener('visibilitychange',hidden);
    let watch:number|undefined;
    let replay:number|undefined;
    if (mode==='simulate') {
      let travelled=0;
      const tick=()=>{
        if (document.hidden) return;
        receive(simulatedFix(preview,travelled,Date.now()));
        travelled=Math.min(preview.length+8,travelled+8*simSpeed);
      };
      tick();
      replay=window.setInterval(tick,simSpeed === 1 ? 1000 : 450);
    } else if (navigator.geolocation && window.isSecureContext) {
      watch=navigator.geolocation.watchPosition(position=>{
        const {longitude,latitude,accuracy,heading,speed}=position.coords;
        receive({coord:[longitude,latitude],accuracy,at:position.timestamp,
          heading:Number.isFinite(heading) ? heading ?? undefined : undefined,
          speed:Number.isFinite(speed) ? speed ?? undefined : undefined});
      },error=>{
        if (!active) return;
        if (error.code===1) {
          stop();
          setGpsError('Enable location access to start navigation.');
        } else {
          setSession({status:'uncertain'});
        }
      },{enableHighAccuracy:true,maximumAge:1000,timeout:15000});
    } else {
      stop();
      setGpsError('Location access is unavailable in this browser.');
    }
    return ()=>{
      active=false;
      if (watch!==undefined) navigator.geolocation.clearWatch(watch);
      window.clearInterval(replay);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',hidden);
    };
  },[mode,preview,arrival,network,stop,simSpeed,finished]);

  function start(next:'live'|'simulate') {
    if (!preview || roadOnly) return;
    setGpsError('');
    setSession(next==='simulate' ? {nav:startNavigation(preview)} : {});
    setStartedAt(Date.now());
    setClock(Date.now());
    setMode(next);
  }

  const route=nav?.route ?? preview;
  const stale=clock-(nav?.last?.at ?? startedAt)>12000;
  const confident=!!nav && !stale && (nav.status==='following'||nav.status==='rerouted');
  const activeFix=confident || (!stale && (nav?.status==='off-route' || finished)) ? nav?.last : undefined;
  const upcoming=confident && nav.route.instructions.find(step=>step.kind!=='arrival' && step.at>0 && step.at>=nav.progress-3);
  const currentLeg=confident && nav.route.legs.find(leg=>leg.start+leg.length>nav.progress);
  const guidance=upcoming ? `${upcoming.text} in ${formatDistance(upcoming.at-(nav?.progress ?? 0))}`
    : currentLeg ? `Follow ${currentLeg.edge.name}` : '';
  const status=finished ? (arrival?.status==='approximate'
    ? "You're near the estimated roadside point. Check the villa number."
    : "You're near your destination.")
    : session.status==='uncertain' || nav?.status==='uncertain' || (stale && !!nav?.last)
      ? 'Location uncertain. Move to an open area.'
      : session.status==='unavailable' ? 'No route from your location.'
        : nav?.status==='off-route' ? (nav.offCount>=3 ? 'No route from your location.' : 'Updating your route...')
          : confident ? '' : 'Finding your location...';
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
            <input ref={searchInput} id="villa-query" placeholder="Search by villa number" value={query} autoComplete="off"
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
          {searchOpen && <ul id="villa-options" className="search-results" role="listbox" aria-label="Villa suggestions">
            {results.length ? results.map((villa,i)=><li key={villa.id} role="presentation">
              <button type="button" tabIndex={-1} id={`villa-option-${i}`} role="option"
                aria-selected={i===activeOption} onClick={()=>select(villa)}>
                <span><i className={`type-${villa.category}`}/><strong>{villa.id}</strong></span>
                <small>{readableRoad(villa.road)}</small>
              </button>
            </li>) : <li className="no-results">No villas match that number.</li>}
          </ul>}
        </form>

        </div>
        <div className="trip-summary">
        {destination && <section className="trip-card" aria-label="Selected destination">
          <div className="trip-name"><i className={`type-${destination.category}`}/><div>
            <h2>Villa {destination.id}</h2><p>{readableRoad(destination.road)}</p></div>
            {route && <div className="distance">
              <strong>{formatDistance(route.length-(nav?.progress ?? 0))}</strong>
              <small>{nav ? 'remaining' : 'from main gate'}</small>
            </div>}
          </div>
          {!preview && <div className="notice" role="status">
              <strong>Navigation unavailable for this villa.</strong>
              {destination.reason && <p>{destination.reason}</p>}
            </div>}
          {preview && arrival?.numbering?.status==='inferred' && <p className="tip">Villa numbering inferred from the layout. Check the door number.</p>}
          {preview && roadOnly && <p className="notice"><strong>{arrival?.label}</strong><br/>
            Road directions only. Villa entrance unknown.</p>}
          {preview && arrival?.status==='approximate' && <p className="tip">
            {arrival.endpointLabel && <><strong>{arrival.endpointLabel}</strong><br/></>}
            Estimated roadside location. Check the villa number.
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
            <li key={i}>{roadOnly && step.kind==='arrival' ? `Reach ${arrival?.label}` : step.text} <small>{formatDistance(step.at)}</small></li>)}</ol>}
          <p>{info.routingProfile}. The gate and access rules need on-site confirmation. Villa geometry and road approaches are provisional unless marked verified.</p>
          <p>Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Footprints from <a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a> and OSM.</p>
          <p><a href={`${import.meta.env.BASE_URL}communities/${info.id}/SOURCES.md`}>Dataset credits, licences and downloads</a></p>
          {destination && <p>Villa geometry: {destination.provider || destination.geometry}.</p>}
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
