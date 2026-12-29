const fs=require('node:fs');
const assert=require('node:assert/strict');
const test=(async (source) => {
const check=(x,msg)=>{if(!x)throw Error(msg)};
let assertions=0;const ck=(x,msg)=>{check(x,msg);assertions++};
function fixture(mode){
 const hashes=[],created=[],removed=[],events={},calls=[];
 const element={dataset:{},replaceChildren(){calls.push('clear')},querySelector(){return null}};
 const doc={head:{appendChild(n){created.push(n);queueMicrotask(()=>n.onload?.())}},body:{appendChild(n){created.push(n);queueMicrotask(()=>n.onload?.())}},createElement(tag){return {tag,dataset:{},remove(){removed.push(this)}}},querySelector(){return null}};
 const map={geoObjects:{add(x){created.push(x)},remove(x){removed.push(x)}},events:{add(n,f){events[n]=f}},behaviors:{enable(n){calls.push('enable:'+n)}},container:{fitToViewport(){calls.push('fit')}},controls:{get(){return{options:{set(name,value){calls.push(['control-option',name,value])}}}}},setCenter(coords,zoom,opts){calls.push(['center',coords,zoom,opts]);return Promise.resolve()},destroy(){calls.push('destroy')}};
 const window={};
 if(mode==='yandex'||mode==='reject'||mode==='constructor-fails')window.ymaps={ready(f,e){mode==='reject'?e(Error('denied')):f()},Map:function(){if(mode==='constructor-fails')throw Error('map error');return map},Placemark:function(coords,props,opts){this.coords=coords;this.opts=opts;this.events={add:(k,f)=>this[k]=f};this.geometry={getCoordinates:()=>this.coords,setCoordinates:v=>this.coords=v}},templateLayoutFactory:{createClass:html=>html}};
 const layer={clearLayers(){calls.push('leaflet-clear')},addTo(){return this}};
 const lmap={setView(){return this},attributionControl:{setPrefix(){}},on(n,f){events[n]=f},flyTo(coords,z){calls.push(['leaflet-fly',coords,z])},invalidateSize(){calls.push('leaflet-fit')},remove(){calls.push('leaflet-remove')}};
 window.L={map:()=>lmap,tileLayer:()=>({addTo(){return this}}),control:{zoom:()=>({addTo(){return this}})},layerGroup:()=>layer,divIcon:x=>x,marker(coords,opts){const m={coords,opts,on(k,f){this[k]=f;return this},addTo(gr){created.push(this);this.group=gr;return this},getLatLng(){return{lat:this.coords[0],lng:this.coords[1]}},setLatLng(v){this.coords=v}};return m}};
 if(mode==='load-failure'){delete window.ymaps;doc.head.appendChild=n=>{created.push(n);queueMicrotask(()=>n.onerror?.())}}
 new Function('window','document','setTimeout','clearTimeout',source)(window,doc,setTimeout,clearTimeout);
 return {window,element,map,calls,events,created,removed};
}
let f=fixture('yandex'),closed=0;
let p=await f.window.MuseumMapProvider.create({element:f.element,key:'fake-key',center:[54,22],zoom:13,onBackgroundClick:()=>closed++});
ck(p.name==='yandex'&&f.element.dataset.mapProvider==='yandex','Yandex active');
const spec={html:'<div class="poi-pin"><span>⌂</span></div>',size:[34,34],anchor:[17,33]};
let clicked=0;
p.addMarker([54,22],spec,()=>clicked++);p.addMarker([54.1,22.1],spec,()=>clicked++);
const gps=p.addMarker([54.2,22.2],{html:'<div class="user-dot"></div>',size:[17,17],anchor:[8.5,8.5]},null,true);
ck(f.created.length===3,'three markers');ck(f.created[0].opts.iconLayout.includes('left:-17px;top:-33px'),'layout anchors relative to point');ck(f.created[0].opts.iconShape.coordinates[0][0]===-30&&f.created[0].opts.iconShape.coordinates[1][0]===30,'hitbox includes rotated visual');ck(f.element.dataset.poiCount==='2'&&f.element.dataset.guestCount==='0','published marker count excludes GPS');
f.created[0].click({stopPropagation(){}});ck(clicked===1,'pin click');
f.events.click({get(){return f.map}});ck(closed===1,'background click');
gps.setLatLng([54.3,22.3]);ck(gps.getLatLng()[0]===54.3,'GPS move');
p.clearMarkers();ck(f.removed.length===2&&!f.removed.includes(f.created[2]),'filter clears only normal pins');ck(f.element.dataset.poiCount==='0','clear published count');
ck(f.calls.some(x=>Array.isArray(x)&&x[0]==='control-option'&&x[1]==='size'&&x[2]==='small'),'compact native zoom avoids GPS overlay');
p.flyTo([54,22],15);p.invalidateSize();ck(f.calls.includes('fit')&&f.calls.includes('enable:scrollZoom'),'resize/scroll policy');ck(f.calls.some(x=>Array.isArray(x)&&x[0]==='center'&&x[2]===15),'fly target');
for(const mode of ['reject','constructor-fails','load-failure','no-key']){
 f=fixture(mode);p=await f.window.MuseumMapProvider.create({element:f.element,key:mode==='no-key'?'':'fake-key',center:[54,22],zoom:13,onBackgroundClick:()=>{}});
 ck(p.name==='osm'&&f.element.dataset.mapProvider==='osm',mode+' fallback');
 p.addMarker([54,22],spec,()=>{});let gp=p.addMarker([54,22],spec,null,true);
 gp.setLatLng([54.4,22.4]);ck(gp.getLatLng()[0]===54.4,mode+' fallback GPS');
 p.clearMarkers();p.invalidateSize();p.flyTo([54,22],15);ck(f.calls.includes('leaflet-clear')&&f.calls.includes('leaflet-fit'),mode+' fallback behavior');
}
return assertions;
});
(async()=>{const checks=await test(fs.readFileSync('museum-map-provider.js','utf8'));assert.equal(checks,25);console.log('PASS '+checks+' provider checks (Yandex facade + four OSM fallbacks)');})().catch(error=>{console.error(error);process.exit(1)});
