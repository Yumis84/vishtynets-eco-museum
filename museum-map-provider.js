/* Museum map renderer. Existing coordinates, filters and card UI remain in app.js. */
(()=>{
'use strict';
const API='https://api-maps.yandex.ru/2.1.79/';
const TIMEOUT=9000;
let yandexRequest=null,leafletRequest=null;
const quiet=result=>{if(result&&typeof result.then==='function')result.then(()=>{},()=>{});};
function bounded(work,ms=TIMEOUT){
  return new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);fn(value)};
    const timer=setTimeout(()=>finish(reject,new Error('Map loading timed out')),ms);
    try{work(v=>finish(resolve,v),e=>finish(reject,e||new Error('Map unavailable')))}catch(error){finish(reject,error)}
  });
}
function loadYandex(key){
  if(window.ymaps)return bounded((resolve,reject)=>window.ymaps.ready(()=>resolve(window.ymaps),reject));
  if(!yandexRequest){
    let script;
    yandexRequest=bounded((resolve,reject)=>{
      script=document.createElement('script');
      script.dataset.museumYandexMap='1';
      script.src=API+'?apikey='+encodeURIComponent(key)+'&lang=ru_RU&csp=true';
      script.async=true;
      script.onload=()=>{try{if(!window.ymaps)throw new Error('Yandex API missing');window.ymaps.ready(()=>resolve(window.ymaps),reject)}catch(e){reject(e)}};
      script.onerror=()=>reject(new Error('Yandex API unavailable'));
      document.head.appendChild(script);
    }).catch(error=>{script?.remove();yandexRequest=null;throw error});
  }
  return yandexRequest;
}
function loadLeaflet(){
  if(window.L)return Promise.resolve(window.L);
  if(!leafletRequest){
    let script;
    leafletRequest=bounded((resolve,reject)=>{
      if(!document.querySelector('link[data-leaflet]')){
        const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';css.dataset.leaflet='1';document.head.appendChild(css);
      }
      script=document.querySelector('script[data-leaflet]');
      const loaded=()=>window.L?resolve(window.L):reject(new Error('Leaflet missing'));
      const failed=()=>reject(new Error('Leaflet unavailable'));
      if(script){
        script.addEventListener('load',loaded,{once:true});script.addEventListener('error',failed,{once:true});
        if(window.L)loaded();
      }else{
        script=document.createElement('script');script.dataset.leaflet='1';script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        script.onload=loaded;script.onerror=failed;document.body.appendChild(script);
      }
    }).catch(error=>{script?.remove();leafletRequest=null;throw error});
  }
  return leafletRequest;
}
function makeYandex(api,{element,center,zoom,onBackgroundClick}){
  let map;
  try{
    map=new api.Map(element,{center,zoom,controls:['zoomControl']},{suppressMapOpenBlock:false,autoFitToViewport:'always'});
    // Do not request geocoder, panorama, search, router or any additional API.
    // The visitor may still drag, pinch, double-click and use the zoom buttons.
    map.behaviors.enable('scrollZoom');
    const control=map.controls.get('zoomControl');
    if(control){control.options.set('position',{right:14,bottom:124});control.options.set('size','small')}
    map.events.add('click',event=>{if(event.get('target')===map)onBackgroundClick()});
    const pins=new Map(),layouts=new Map();
    const publishCounts=()=>{const kinds=[...pins.values()];element.dataset.poiCount=String(kinds.filter(x=>x==='poi').length);element.dataset.guestCount=String(kinds.filter(x=>x==='guest').length)};publishCounts();
    const surface={
      name:'yandex',
      clearMarkers(){for(const pin of pins.keys())map.geoObjects.remove(pin);pins.clear();publishCounts()},
      addMarker(coords,{html,size,anchor,kind},onClick,permanent=false){
        // A custom Yandex HTML layout is anchored through CSS; iconOffset is not
        // reliable for this layout. Include the rotated pin's visible bounds.
        const layoutKey=html+'|'+size.join(',')+'|'+anchor.join(',');
        let Layout=layouts.get(layoutKey);
        if(!Layout){const markup='<div style="position:absolute;left:'+(-anchor[0])+'px;top:'+(-anchor[1])+'px;width:'+size[0]+'px;height:'+size[1]+'px">'+html+'</div>';Layout=api.templateLayoutFactory.createClass(markup);layouts.set(layoutKey,Layout)}
        const padding=permanent?3:13;
        const pin=new api.Placemark(coords,{},{
          iconLayout:Layout,
          iconShape:{type:'Rectangle',coordinates:[[-anchor[0]-padding,-anchor[1]-padding],[size[0]-anchor[0]+padding,size[1]-anchor[1]+padding]]},
          hasBalloon:false,hasHint:false,openBalloonOnClick:false,
          zIndex:permanent?3000:1000
        });
        if(onClick)pin.events.add('click',event=>{event.stopPropagation();onClick()});
        map.geoObjects.add(pin);
        if(!permanent){pins.set(pin,kind||'poi');publishCounts()}
        return {getLatLng:()=>pin.geometry.getCoordinates(),setLatLng:ll=>pin.geometry.setCoordinates(ll)};
      },
      flyTo(ll,z){quiet(map.setCenter(ll,z,{duration:250}))},
      invalidateSize(){map.container.fitToViewport()}
    };
    return surface;
  }catch(error){try{map?.destroy()}catch{}throw error}
}
function makeLeaflet(L,{element,center,zoom,onBackgroundClick}){
  const map=L.map(element,{zoomControl:false,attributionControl:true}).setView(center,zoom);
  map.attributionControl.setPrefix(false);
  map.on('click',onBackgroundClick);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  L.control.zoom({position:'bottomright'}).addTo(map);
  const markerLayer=L.layerGroup().addTo(map);
  return {
    name:'osm',
    clearMarkers(){markerLayer.clearLayers()},
    addMarker(coords,{html,size,anchor},onClick,permanent=false){
      const pin=L.marker(coords,{icon:L.divIcon({className:'',html,iconSize:size,iconAnchor:anchor})}).addTo(permanent?map:markerLayer);
      if(onClick)pin.on('click',onClick);
      return {getLatLng:()=>{const p=pin.getLatLng();return[p.lat,p.lng]},setLatLng:ll=>pin.setLatLng(ll)};
    },
    flyTo(ll,z){map.flyTo(ll,z)},
    invalidateSize(){map.invalidateSize()}
  };
}
async function create(options){
  const {element,key}=options;
  element.replaceChildren();
  if(key){
    try{
      const api=await loadYandex(key);
      const surface=makeYandex(api,options);
      element.dataset.mapProvider='yandex';
      return surface;
    }catch(error){
      element.replaceChildren();
    }
  }
  const renderer=makeLeaflet(await loadLeaflet(),options);
  element.dataset.mapProvider='osm';
  return renderer;
}
window.MuseumMapProvider=Object.freeze({create});
})();