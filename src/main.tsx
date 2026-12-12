import {lazy,Suspense,useCallback,useEffect,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {Community,Villa} from './community.ts';
import {loadCommunity,resolveCommunitySlug,searchVillas} from './community.ts';
import {calculateRoute,interpolate} from './routing.ts';
import type {Fix,Navigation} from './positioning.ts';
import {advance,simulatedFix,startNavigation} from './positioning.ts';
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

const formatDistance = (length:number) => `${Math.max(0,Math.round(length))} m`;

function NavigationPage({community}:{community:Community}) {
  const {info,network,arrivals}=community;
  const [destination,setDestination]=useState<Villa>();
  const [query,setQuery]=useState('');
  const [searchOpen,setSearchOpen]=useState(false);
  const [activeOption,setActiveOption]=useState(-1);
  const [mode,setMode]=useState<'idle'|'live'|'simulate'>('idle');
  const [accepted,setAccepted]=useState(false);
  const [heading,setHeading]=useState(false);
  const [fix,setFix]=useState<Fix>();
  const [nav,setNav]=useState<Navigation>();
  const [gpsError,setGpsError]=useState('');
  const [clock,setClock]=useState(Date.now());
  const [startedAt,setStartedAt]=useState(0);
  const [simSpeed,setSimSpeed]=useState(1);
  const arrival=destination ? arrivals[destination.approach ?? destination.id] : undefined;
  const edge=arrival && network.edges.find(e=>e.id===arrival.edge);
  const preview=useMemo(()=>arrival ? calculateRoute(network,info.entranceNode,arrival,true) : null,[arrival,network,info]);
  const arrivalCoord=useMemo(()=>edge && arrival ? interpolate(network.nodes[edge.a],network.nodes[edge.b],arrival.fraction)
    : undefined,[edge,arrival,network]);
  const results=useMemo(()=>searchVillas(info.villas,query),[info.villas,query]);

  const stop=useCallback(()=>{
    setMode('idle');
    setFix(undefined);
    setNav(undefined);
    setHeading(false);
  },[]);
  const select=useCallback((villa:Villa)=>{
    stop();
    setGpsError('');
    setDestination(villa);
    setQuery(villa.id);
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
      setFix(observation);
      setNav(state=>advance(state ?? startNavigation(preview),network,arrival,observation,now,true));
    };
    const timer=window.setInterval(()=>setClock(Date.now()),1000);
    function hidden() {
      if (document.hidden) {
        setFix(undefined);
        setNav(state=>state && {...state,status:'waiting',offCount:0,arrivals:0,last:undefined,course:undefined,match:undefined});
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
        setGpsError(error.code===1 ? 'Location permission was denied. You can still use the route preview.'
          : 'GPS is unavailable. Check location settings or use the preview.');
        stop();
      },{enableHighAccuracy:true,maximumAge:1000,timeout:15000});
    } else {
      setGpsError('Live GPS requires HTTPS or localhost and a browser with location support.');
      stop();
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
    if (!preview || (next==='live' && !accepted)) return;
    setGpsError('');
    setNav(startNavigation(preview));
    setStartedAt(Date.now());
    setClock(Date.now());
    setMode(next);
  }

  const route=nav?.route ?? preview;
  const stale=mode!=='idle' && clock-(fix?.at ?? startedAt)>12000;
  const confident=mode!=='idle' && !stale && (nav?.status==='following'||nav?.status==='rerouted');
  const activeFix=fix && clock-fix.at<=12000 ? fix : undefined;
  const upcoming=confident && nav?.route.instructions.find(step=>step.at>0 && step.at>=nav.progress-3);
  const status=stale ? 'Waiting for a fresh GPS fix' : nav?.status==='uncertain'
    ? 'Location uncertain. Guidance paused.'
    : nav?.status==='off-route' ? 'Checking your road before rerouting…'
      : nav?.status==='rerouted' ? 'Route updated'
        : nav?.status==='arrived' ? 'Near the mapped villa approach'
          : confident ? 'On route' : 'Waiting for your location';
  const readableRoad=(name:string)=>name.match(/^\d+$/) ? `Lane ${name}` : name;
  return <div className="app">
    <header className="topbar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">↗</span><span>Community Navigate</span></div>
      <span className="site-pill"><span aria-hidden="true"/> {mode==='simulate' ? 'GPS simulation' : 'Private community'}</span>
    </header>
    <main className="workspace">
      <aside className="trip-panel" aria-label="Trip planner">
        <div className="place">
          <div className="locality"><span aria-hidden="true">●</span> {info.locality}</div>
          <h1>{info.name}</h1>
        </div>
        <form className="search" onSubmit={event=>{
          event.preventDefault();
          const option=results[activeOption] ?? results[0];
          if (option && query.trim()) select(option);
        }}>
          <label htmlFor="villa-query">Destination</label>
          <div className="search-input"><span aria-hidden="true">⌕</span>
            <input id="villa-query" placeholder="Search by villa number" value={query} autoComplete="off"
              role="combobox" aria-autocomplete="list" aria-expanded={searchOpen}
              aria-controls="villa-options" aria-activedescendant={searchOpen && activeOption>=0 ? `villa-option-${activeOption}` : undefined}
              onFocus={()=>setSearchOpen(true)} onBlur={()=>setSearchOpen(false)}
              onChange={e=>{setQuery(e.target.value);setSearchOpen(true);setActiveOption(-1);}}
              onKeyDown={e=>{
                if (e.key==='Escape') {setSearchOpen(false);setActiveOption(-1);}
                if (e.key==='ArrowDown'||e.key==='ArrowUp') {
                  e.preventDefault();setSearchOpen(true);
                  setActiveOption(index=>Math.max(-1,Math.min(results.length-1,index+(e.key==='ArrowDown'?1:-1))));
                }
              }}/>
            {query && <button type="button" aria-label="Clear destination" onClick={()=>{
              stop();setDestination(undefined);setQuery('');setSearchOpen(false);setActiveOption(-1);setGpsError('');
            }}>×</button>}
          </div>
          {searchOpen && <ul id="villa-options" className="search-results" role="listbox" aria-label="Villa suggestions">
            {results.length ? results.map((villa,i)=><li key={villa.id} id={`villa-option-${i}`} role="option"
              aria-selected={i===activeOption} onPointerDown={e=>e.preventDefault()} onClick={()=>select(villa)}>
              <span><i className={`type-${villa.category}`}/><strong>{villa.id}</strong></span>
              <small>{readableRoad(villa.road)}</small>
            </li>) : <li className="no-results">No villas match that number.</li>}
          </ul>}
        </form>

        {!destination && <div className="start-card">
          <div className="start-icon" aria-hidden="true">↪</div><div><strong>From the main gate</strong>
          <p>Choose a villa or tap it on the map to preview your route.</p></div>
        </div>}
        {destination && <section className="trip-card" aria-label="Selected destination">
          <div className="trip-name"><i className={`type-${destination.category}`}/><div>
            <h2>Villa {destination.id}</h2><p>{readableRoad(destination.road)}</p></div>
            {route && <strong className="distance">{formatDistance(route.length-(nav?.progress ?? 0))}</strong>}
          </div>
          {!preview && <p className="notice">Navigation unavailable. {destination.reason || 'No permitted connecting route.'}</p>}
          {preview && mode==='idle' && <>
            <p className="tip">{arrival?.status==='verified' ? 'Verified road approach' : 'Provisional road approach · confirm the villa on arrival.'}</p>
            <label className="consent"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>
              I have permission to enter and understand this is a field-test route.</label>
            <button className="primary" disabled={!accepted} onClick={()=>start('live')}>Start live navigation <span aria-hidden="true">↗</span></button>
            <button className="secondary" onClick={()=>start('simulate')}>Simulate GPS</button>
          </>}
          {mode!=='idle' && <div className="live" role="status">
            <strong>{status}</strong>
            {upcoming && <p>{upcoming.text}{upcoming.kind!=='arrival' && ` in ${formatDistance(upcoming.at-(nav?.progress ?? 0))}`}</p>}
            {nav?.status==='arrived' && <p>Confirm the villa number and approach on site.</p>}
            {activeFix && <small>Reported accuracy ±{Math.round(activeFix.accuracy)} m</small>}
            <div className="live-actions"><button className="secondary" onClick={stop}>{mode==='simulate'?'Stop simulation':'Stop navigation'}</button>
              <label><input type="checkbox" checked={heading} onChange={e=>setHeading(e.target.checked)}/> Heading view</label></div>
          </div>}
          {gpsError && <p role="alert" className="notice">{gpsError}</p>}
        </section>}
        {route && mode==='idle' && <details className="steps">
          <summary>Route steps</summary>
          <ol>{route.instructions.map((step,i)=><li key={i}><span>{step.text}</span><small>{formatDistance(step.at)}</small></li>)}</ol>
        </details>}
        <details className="map-info"><summary>Map and route details</summary>
          <p>{info.routingProfile}. The gate and access rules need on-site confirmation. Villa geometry and road approaches are provisional unless marked verified.</p>
          <p>Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Footprints from <a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a> and OSM.</p>
          <p><a href={`${import.meta.env.BASE_URL}communities/${info.id}/SOURCES.md`}>Dataset credits, licences and downloads</a></p>
          {destination && <p>Villa geometry: {destination.provider || destination.geometry}.</p>}
          {mode==='idle' && <label>Simulation speed <select value={simSpeed} onChange={e=>setSimSpeed(Number(e.target.value))}>
            <option value={1}>Standard</option><option value={1.3}>Fast</option></select></label>}
        </details>
      </aside>
      <Suspense fallback={<section className="map-panel" aria-label="Community map"><div className="map-message">Loading the community map…</div></section>}>
      <MapView community={community} selected={destination?.id} route={route} fix={activeFix}
        course={confident?nav?.course:undefined} heading={heading} arrival={arrivalCoord} onSelect={mapSelect}/>
      </Suspense>
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Application/>);
