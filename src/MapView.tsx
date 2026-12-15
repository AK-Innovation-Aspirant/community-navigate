import { useEffect,useRef,useState } from 'react';
import maplibre from 'maplibre-gl';
import type {ExpressionSpecification,FilterSpecification,GeoJSONSource,Map as MapInstance} from 'maplibre-gl';
import type {Feature,FeatureCollection,Position} from 'geojson';
import type {Community,Coord} from './community.ts';
import type {Fix} from './positioning.ts';
import type {Route} from './routing.ts';
import 'maplibre-gl/dist/maplibre-gl.css';

type Props = { community:Community; selected?:string; route:Route|null; fix?:Fix; course?:number;
  heading:boolean; onHeadingToggle:()=>void; arrival?:Coord; onSelect:(id:string)=>void };
const category:ExpressionSpecification = ['match',['get','category'],'A','#83c9b7','B','#f2c16d','C','#a5bcec','D','#c6a5ed','#dedfd7'];
function collection(features:Feature[] = []):FeatureCollection { return {type:'FeatureCollection',features}; }
function point(coordinates:Position, properties:Record<string,unknown> = {}):Feature {
  return {type:'Feature',geometry:{type:'Point',coordinates},properties};
}
function line(coordinates:Position[]):Feature {
  return {type:'Feature',geometry:{type:'LineString',coordinates},properties:{}};
}
function labelPosition(f:Feature):Position | undefined {
  const shape = f.geometry;
  if (shape.type === 'Point') return shape.coordinates;
  const ring = shape.type === 'Polygon' ? shape.coordinates[0]
    : shape.type === 'MultiPolygon' ? shape.coordinates[0][0] : undefined;
  if (!ring?.length) return;
  return [ring.reduce((sum,p)=>sum+p[0],0)/ring.length,ring.reduce((sum,p)=>sum+p[1],0)/ring.length];
}

function accuracyCircle(fix:Fix):Feature {
  const [x,y] = fix.coord;
  const radius = Math.max(1,fix.accuracy);
  const ring = Array.from({length:49},(_,i)=>{
    const theta = i/48*Math.PI*2;
    return [x+radius*Math.cos(theta)/(111320*Math.cos(y*Math.PI/180)),y+radius*Math.sin(theta)/110630];
  });
  ring[48] = ring[0];
  return {type:'Feature',geometry:{type:'Polygon',coordinates:[ring]},properties:{}};
}

function addLabel(map:MapInstance, label:string, villa:boolean):string {
  const id = (villa ? 'villa:' : 'feature:')+label;
  if (map.hasImage(id)) return id;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = villa ? 'bold 22px system-ui' : 'bold 24px system-ui';
  ctx.font=font;
  canvas.width=Math.ceil(ctx.measureText(label).width)+12;
  canvas.height=36;
  ctx.font=font;
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.strokeStyle='#fffcf4';
  ctx.lineWidth=4;
  ctx.lineJoin='round';
  ctx.fillStyle='#18322a';
  ctx.strokeText(label,canvas.width/2,canvas.height/2);
  ctx.fillText(label,canvas.width/2,canvas.height/2);
  map.addImage(id,ctx.getImageData(0,0,canvas.width,canvas.height),{pixelRatio:2});
  return id;
}

export default function MapView(props:Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapInstance|null>(null);
  const markers = useRef(new Map<string,maplibre.Marker>());
  const placeMarkers = useRef(new Map<string,maplibre.Marker>());
  const latest = useRef(props);
  latest.current=props;
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  const { community,selected,route,fix,course,heading,arrival } = props;

  const fit = (path?:Coord[], villa?:string) => {
    const map=mapRef.current;
    if (!map) return;
    const place=community.info.places?.find(place=>place.id===villa);
    const feature = place ? community.geography.features.find(f=>f.properties?.label===place.mapFeatureLabel)
      : villa && [...community.footprints.features,...community.plots.features,...community.locations.features].find(feature =>
      feature.properties?.id === villa && ['Polygon','MultiPolygon','Point'].includes(feature.geometry.type));
    const shape = feature && feature.geometry;
    const destination = shape && (shape.type==='Polygon' ? shape.coordinates[0]
      : shape.type==='MultiPolygon' ? shape.coordinates.flatMap(polygon=>polygon[0])
        : shape.type==='Point' ? [shape.coordinates] : []);
    const extents = [...(path ?? []),...(destination || [])];
    map.resize();
    const bounds = new maplibre.LngLatBounds();
    (extents.length ? extents : community.info.bounds).forEach(([lng,lat])=>bounds.extend([lng,lat]));
    map.fitBounds(bounds,{padding:Math.min(64,map.getContainer().clientHeight/5),duration:420,maxZoom:19});
  };

  function separateSelectedBadge(map:MapInstance) {
    const {selected,arrival}=latest.current;
    const marker=selected ? markers.current.get(selected) : undefined;
    if (!marker || !arrival) return;
    const villa=map.project(marker.getLngLat());
    const roadside=map.project(arrival);
    const away=Math.atan2(villa.y-roadside.y,villa.x-roadside.x);
    const element=marker.getElement();
    const badge=element.querySelector('span')!;
    const halfWidth=badge.offsetWidth/2;
    const halfHeight=badge.offsetHeight/2;
    const obstacles=[{point:roadside,w:8,h:8}];
    for (const other of markers.current.values()) {
      if (other===marker) continue;
      const label=other.getElement().querySelector('span')!;
      obstacles.push({point:map.project(other.getLngLat()),w:label.offsetWidth/2+2,h:label.offsetHeight/2+2});
    }
    const canvas=map.getCanvas();
    const radius=32;
    const angles=[0,1,-1,2,-2,3,-3,4].map(turn=>away+turn*Math.PI/4);
    const angle=angles.find(candidate=>{
      const x=villa.x+radius*Math.cos(candidate),y=villa.y+radius*Math.sin(candidate);
      return x>=halfWidth && y>=halfHeight && x+halfWidth<=canvas.clientWidth && y+halfHeight<=canvas.clientHeight &&
        obstacles.every(({point,w,h})=>Math.abs(point.x-x)>w+halfWidth || Math.abs(point.y-y)>h+halfHeight);
    }) ?? away;
    element.style.setProperty('--badge-x',`${radius*Math.cos(angle)}px`);
    element.style.setProperty('--badge-y',`${radius*Math.sin(angle)}px`);
    element.style.setProperty('--badge-angle',`${angle}rad`);
  }

  function update(map:MapInstance, current:Props) {
    const source = (id:string) => map.getSource<GeoJSONSource>(id);
    source('route')?.setData(collection(current.route && current.route.coordinates.length > 1 ? [line(current.route.coordinates)] : []));
    const fixFeatures = current.fix && current.fix.coord.every(Number.isFinite)
      ? [point(current.fix.coord)] : [];
    if (fixFeatures.length && current.fix && Number.isFinite(current.fix.accuracy) && current.fix.accuracy > 0) {
      fixFeatures.unshift(accuracyCircle(current.fix));
    }
    source('fix')?.setData(collection(fixFeatures));
    source('arrival')?.setData(collection(current.arrival ? [point(current.arrival)] : []));
    const selectedFilter:FilterSpecification=['==',['get','id'],current.selected ?? ''];
    if (map.getLayer('selection')) map.setFilter('selection',selectedFilter);
    if (map.getLayer('villa-selected-label')) map.setFilter('villa-selected-label',selectedFilter);
    const place=community.info.places?.find(place=>place.id===current.selected);
    if (map.getLayer('place-selection')) map.setFilter('place-selection',['==',['get','label'],place?.mapFeatureLabel ?? '']);
    for (const [id,marker] of [...markers.current,...placeMarkers.current]) {
      marker.getElement().setAttribute('aria-pressed',String(id===current.selected));
    }
    separateSelectedBadge(map);
  }

  useEffect(()=>{
    if (!container.current) return;
    let map:MapInstance;
    setReady(false);
    setFailed(false);
    try {
      map = new maplibre.Map({container:container.current,style:{version:8,sources:{},layers:[
        {id:'background',type:'background',paint:{'background-color':'#f0eee3'}},
      ]},bounds:community.info.bounds,fitBoundsOptions:{padding:42},maxZoom:21,minZoom:14,
        pitchWithRotate:false,dragRotate:false,attributionControl:false,maxPitch:0});
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current=map;
    map.addControl(new maplibre.AttributionControl({compact:true,customAttribution:[
      '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
      '<a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a>',
    ]}),'bottom-right');
    map.once('load',()=>{
      const display=collection([...community.footprints.features,...community.plots.features]);
      map.addSource('geo',{type:'geojson',data:community.geography});
      map.addSource('villas',{type:'geojson',data:display});
      for (const id of ['route','fix','arrival']) map.addSource(id,{type:'geojson',data:collection()});
      map.addLayer({id:'grounds',type:'fill',source:'geo',filter:['==',['get','kind'],'boundary'],
        paint:{'fill-color':'#e1e8d7','fill-outline-color':'#a9b8a3'}});
      map.addLayer({id:'lake',type:'fill',source:'geo',filter:['==',['get','kind'],'lake'],
        paint:{'fill-color':'#97cdda','fill-outline-color':'#6ba4b2'}});
      map.addLayer({id:'club',type:'fill',source:'geo',filter:['==',['get','kind'],'building'],
        paint:{'fill-color':'#e7a095','fill-outline-color':'#a86c61'}});
      const roads:FilterSpecification = ['==',['geometry-type'],'LineString'];
      map.addLayer({id:'road-border',type:'line',source:'geo',filter:roads,
        layout:{'line-cap':'round','line-join':'round'},
        paint:{'line-color':'#a1a89a','line-width':['interpolate',['linear'],['zoom'],15,1,19,14]}});
      map.addLayer({id:'roads',type:'line',source:'geo',filter:roads,
        layout:{'line-cap':'round','line-join':'round'},
        paint:{'line-color':'#fffdf5','line-width':['interpolate',['linear'],['zoom'],15,.6,19,11]}});
      map.addLayer({id:'villa-fill',type:'fill',source:'villas',paint:{'fill-color':category,'fill-opacity':.87}});
      map.addLayer({id:'villa-edges',type:'line',source:'villas',paint:{'line-color':'#526458','line-opacity':.55,'line-width':.8}});
      map.addLayer({id:'selection',type:'line',source:'villas',filter:['==',['get','id'],''],
        paint:{'line-color':'#173d34','line-width':3}});
      map.addLayer({id:'place-selection',type:'line',source:'geo',filter:['==',['get','label'],''],
        paint:{'line-color':'#173d34','line-width':3}});
      map.addLayer({id:'route-padding',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},
        paint:{'line-color':'#fff','line-width':9}});
      map.addLayer({id:'route-line',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},
        paint:{'line-color':'#3067bf','line-width':5}});
      map.addLayer({id:'gates',type:'circle',source:'geo',filter:['has','physicalGate'],
        paint:{'circle-color':'#264638','circle-radius':4,'circle-stroke-color':'#fff','circle-stroke-width':1.4}});
      const villaLabels=display.features.flatMap(f=>{
        const coord=labelPosition(f);
        return coord && f.properties?.id ? [point(coord,{id:f.properties.id,icon:addLabel(map,String(f.properties.id),true)})] : [];
      });
      const placesByLabel=new Map(community.info.places?.map(place=>[place.mapFeatureLabel,place]));
      map.on('click','club',event=>{
        const place=placesByLabel.get(event.features?.[0]?.properties?.label);
        if (place) latest.current.onSelect(place.id);
      });
      const otherLabels=community.geography.features.flatMap(f=>{
        if (!f.properties?.label || f.properties.role === 'exit') return [];
        const coord=labelPosition(f);
        const place=placesByLabel.get(f.properties.label);
        if (coord && place) {
          const button=document.createElement('button');
          button.type='button';
          button.className='place-map-label';
          button.setAttribute('aria-label',place.name);
          button.textContent=place.name;
          button.addEventListener('click',event=>{
            event.stopPropagation();
            latest.current.onSelect(place.id);
          });
          placeMarkers.current.set(place.id,new maplibre.Marker({element:button}).setLngLat([coord[0],coord[1]]).addTo(map));
          return [];
        }
        const label=f.properties.role === 'entry' ? 'Main gate' : String(f.properties.label);
        return coord ? [point(coord,{icon:addLabel(map,label,false)})] : [];
      });
      map.addSource('features-text',{type:'geojson',data:collection(otherLabels)});
      map.addSource('villa-text',{type:'geojson',data:collection(villaLabels)});
      map.addLayer({id:'places',type:'symbol',source:'features-text',layout:{'icon-image':['get','icon'],'icon-padding':3}});
      map.addLayer({id:'villa-labels',type:'symbol',source:'villa-text',minzoom:17,
        layout:{'icon-image':['get','icon'],'icon-padding':1}});
      map.addLayer({id:'villa-selected-label',type:'symbol',source:'villa-text',filter:['==',['get','id'],''],
        layout:{'icon-image':['get','icon'],'icon-allow-overlap':true,'icon-ignore-placement':true}});
      const polygonIds=new Set(display.features.map(f=>f.properties?.id));
      for (const {geometry,properties} of community.locations.features) {
        const {id,category}=properties;
        if (polygonIds.has(id) || markers.current.has(id)) continue;
        const button=document.createElement('button');
        button.type='button';
        button.className='villa-location-marker';
        button.dataset.villaId=id;
        button.setAttribute('aria-label',`Villa ${id}, estimated map location`);
        const badge=document.createElement('span');
        badge.className=`type-${category}`;
        badge.textContent=id;
        button.append(badge);
        button.addEventListener('click',event=>{
          event.stopPropagation();
          latest.current.onSelect(id);
        });
        const [lng,lat]=geometry.coordinates;
        markers.current.set(id,new maplibre.Marker({element:button}).setLngLat([lng,lat]).addTo(map));
      }
      map.addLayer({id:'accuracy',type:'fill',source:'fix',filter:['==',['geometry-type'],'Polygon'],
        paint:{'fill-color':'#3067bf','fill-opacity':.15,'fill-outline-color':'#3067bf'}});
      map.addLayer({id:'location',type:'circle',source:'fix',filter:['==',['geometry-type'],'Point'],
        paint:{'circle-color':'#2863c5','circle-radius':6,'circle-stroke-color':'#fff','circle-stroke-width':2}});
      map.addLayer({id:'approach',type:'circle',source:'arrival',
        paint:{'circle-color':'#d28745','circle-radius':6,'circle-stroke-color':'#fff','circle-stroke-width':2}});
      map.on('click','villa-fill',event=>{
        const id=event.features?.[0]?.properties?.id;
        if (id) latest.current.onSelect(String(id));
      });
      map.on('mouseenter','villa-fill',()=>{map.getCanvas().style.cursor='pointer';});
      map.on('mouseleave','villa-fill',()=>{map.getCanvas().style.cursor='';});
      update(map,latest.current);
      setReady(true);
    });
    map.on('move',()=>separateSelectedBadge(map));
    map.on('webglcontextlost',()=>{setReady(false);setFailed(true);});
    const observer=new ResizeObserver(()=>map.resize());
    observer.observe(container.current);
    return ()=>{
      observer.disconnect();
      for (const marker of markers.current.values()) marker.remove();
      markers.current.clear();
      for (const marker of placeMarkers.current.values()) marker.remove();
      placeMarkers.current.clear();
      map.remove();
      mapRef.current=null;
    };
  },[community]);

  useEffect(()=>{if (ready && mapRef.current) update(mapRef.current,latest.current);},[ready,selected,route,fix,arrival]);
  useEffect(()=>{if (ready) fit(route?.coordinates,selected);},[ready,route,selected]);
  useEffect(()=>{
    if (ready && heading && fix && course !== undefined) {
      mapRef.current?.easeTo({center:fix.coord,bearing:course,duration:350});
    }
  },[ready,heading,fix,course]);
  useEffect(()=>{if (!heading) mapRef.current?.rotateTo(0,{duration:240});},[heading]);

  return <section className="map-panel" aria-label="Community map">
    <div className="map-canvas" ref={container} data-ready={ready}/>
    {!ready && <div className="map-message">{failed ? 'Interactive map unavailable. You can still use the route steps.' : 'Loading the community map…'}</div>}
    <div className="map-controls">
      <button aria-label="Zoom in" onClick={()=>mapRef.current?.zoomIn()} disabled={!ready}>+</button>
      <button aria-label="Zoom out" onClick={()=>mapRef.current?.zoomOut()} disabled={!ready}>−</button>
      <button aria-label="Recenter map" onClick={()=>fix ? mapRef.current?.easeTo({center:fix.coord}) : fit()} disabled={!ready}>◎</button>
      <button aria-label="Fit route" disabled={!ready || !route} onClick={()=>fit(route?.coordinates,selected)}><span className="fit-icon" aria-hidden="true"/></button>
      {(course!==undefined || heading) && <button aria-label="Follow direction of travel" aria-pressed={heading}
        onClick={props.onHeadingToggle} disabled={!ready}>↑</button>}
    </div>
    <div className="map-key" aria-label="Villa categories">
      {['A','B','C','D'].map(letter=><span key={letter}><i className={`type-${letter}`}/>{letter}</span>)}
      {community.locations.features.length>0 && <span className="location-marker-key"><i/>Estimated location</span>}
    </div>
  </section>;
}
