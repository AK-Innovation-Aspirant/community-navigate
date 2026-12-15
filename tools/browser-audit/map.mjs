// Runs inside the browser. This adapter only reads the mounted MapLibre instance.
// The pixel checks below examine the painted WebGL framebuffer.
export async function inspectMap({expected, shape, place}) {
  const container=document.querySelector('.map-canvas');
  const key=Object.keys(container ?? {}).find(k=>k.startsWith('__reactFiber$'));
  let map;
  for(let fiber=key && container[key];fiber && !map;fiber=fiber.return) {
    for(let hook=fiber.memoizedState;hook?.next || hook?.memoizedState;hook=hook.next) {
      const ref=hook.memoizedState?.current;
      if(ref?.getCanvas?.()===container.querySelector('canvas')) {map=ref;break;}
    }
  }
  if(!map) throw new Error('Map audit adapter could not find mounted MapLibre instance');
  const [routeData,arrivalData]=await Promise.all([map.getSource('route').getData(),map.getSource('arrival').getData()]);
  const route=routeData.features[0]?.geometry.coordinates ?? [];
  const approach=arrivalData.features[0]?.geometry.coordinates;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Map did not paint a frame')),2500);
    map.once('render',()=>{
      clearTimeout(timer);
      try {
        const canvas=map.getCanvas();
        const gl=map.painter.context.gl;
        const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
        const pixels=new Uint8Array(width*height*4);
        gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        const ratio=width/canvas.clientWidth;
        const selected=place && map.getFilter('place-selection')?.[2]===place.mapFeatureLabel
          ? place.id : map.getFilter('selection')?.[2];
        const draw=route.map(p=>map.project(p));
        const footprint=shape.map(p=>map.project(p));
        const blue=[];
        for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
          const i=((height-y-1)*width+x)*4;
          if(Math.abs(pixels[i]-48)<=6 && Math.abs(pixels[i+1]-103)<=6 && Math.abs(pixels[i+2]-191)<=6) {
            blue.push([x/ratio,y/ratio]);
          }
        }
        const samples=[];
        for(let i=1;i<draw.length;i++) {
          const a=draw[i-1],b=draw[i];
          const length=Math.hypot(b.x-a.x,b.y-a.y);
          for(let j=4;j<length;j+=9) samples.push([a.x+(b.x-a.x)*j/length,a.y+(b.y-a.y)*j/length]);
        }
        const painted=samples.filter(([x,y])=>blue.some(([px,py])=>(px-x)**2+(py-y)**2<=16)).length;
        const distanceToLine=([x,y])=>{
          let nearest=Infinity;
          for(let i=1;i<draw.length;i++) {
            const a=draw[i-1],b=draw[i], dx=b.x-a.x,dy=b.y-a.y;
            const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy || 1)));
            nearest=Math.min(nearest,(x-a.x-t*dx)**2+(y-a.y-t*dy)**2);
          }
          return nearest;
        };
        const stray=blue.filter((p,i)=>i%6===0 && distanceToLine(p)>36).length;
        const rect=canvas.getBoundingClientRect();
        const viewport=window.visualViewport;
        const inView=({x,y})=>x>=5 && y>=5 && x<=canvas.clientWidth-5 && y<=canvas.clientHeight-5 &&
          rect.top+y>=viewport.offsetTop && rect.bottom-canvas.clientHeight+y<viewport.offsetTop+viewport.height &&
          rect.left+x>=viewport.offsetLeft && rect.left+x<viewport.offsetLeft+viewport.width;
        const frame=[...draw,...footprint].every(inView);
        const near=(a,b)=>a && b && Math.hypot(a[0]-b[0],a[1]-b[1])<0.000003;
        const destination=expected ? !!(near(route.at(-1),expected) && near(approach,expected)) : !approach && route.length===0;
        const marker=approach && map.project(approach);
        let orange=false;
        if(marker) for(let dy=-3;dy<=3;dy++) for(let dx=-3;dx<=3;dx++) {
          const x=Math.round((marker.x+dx)*ratio),y=Math.round((marker.y+dy)*ratio);
          if(x<0||x>=width||y<0||y>=height) continue;
          const i=((height-y-1)*width+x)*4;
          if(Math.abs(pixels[i]-210)<=8 && Math.abs(pixels[i+1]-135)<=8 && Math.abs(pixels[i+2]-69)<=8) orange=true;
        }
        const badge=Array.from(container.querySelectorAll('.villa-location-marker'))
          .find(el=>el.dataset.villaId===selected && el.getAttribute('aria-pressed')==='true');
        const glyph=badge?.querySelector('span');
        const badgeRect=glyph?.getBoundingClientRect();
        const placeLabel=place && Array.from(container.querySelectorAll('.place-map-label[aria-pressed="true"]'))
          .find(el=>el.textContent===place.name);
        const placeRect=placeLabel?.getBoundingClientRect();
        const identified=place && placeRect && placeRect.width>0 &&
          inView({x:(placeRect.left+placeRect.right)/2-rect.left,y:(placeRect.top+placeRect.bottom)/2-rect.top}) ? 'place'
          : badgeRect && glyph.textContent===selected && badgeRect.width>0 &&
          inView({x:(badgeRect.left+badgeRect.right)/2-rect.left,y:(badgeRect.top+badgeRect.bottom)/2-rect.top})
          ? 'marker'
          : map.getLayer('villa-selected-label') && map.queryRenderedFeatures({layers:['villa-selected-label']})
            .some(feature=>feature.properties.id===selected) ? 'polygon' : null;
        const badgeClearance=badgeRect && marker ? Math.hypot(
          Math.max(badgeRect.left-rect.left-marker.x,0,marker.x-(badgeRect.right-rect.left)),
          Math.max(badgeRect.top-rect.top-marker.y,0,marker.y-(badgeRect.bottom-rect.top)),
        ) : null;
        const badgeOverlaps=!!badgeRect && [...container.querySelectorAll('.villa-location-marker span')]
          .filter(node=>node!==glyph).some(node=>{
            const box=node.getBoundingClientRect();
            return badgeRect.left<box.right && box.left<badgeRect.right && badgeRect.top<box.bottom && box.top<badgeRect.bottom;
          });
        const zoom=map.getZoom();
        resolve({identified,badgeClearance,badgeOverlaps,blue:blue.length,painted,samples:samples.length,stray,frame,destination,selected,orange,zoom,
          routePoints:route.length,moving:map.isMoving(),actualEnd:route.at(-1)});
      } catch(error) {reject(error);}
    });
    map.triggerRepaint();
  });
}
