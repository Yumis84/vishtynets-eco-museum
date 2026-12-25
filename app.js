(()=>{
'use strict';
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const info=window.MUSEUM_INFO||{};
const points=window.MUSEUM_POINTS||[];
const articles=window.MUSEUM_ARTICLES||[];
const pointById=id=>points.find(p=>p.id===id);
const articleById=id=>articles.find(a=>a.id===id);
const FAVORITES_KEY='vishtynets_v2_favorites';
const favorites=new Set(JSON.parse(localStorage.getItem(FAVORITES_KEY)||'[]'));
const state={screen:'home',previous:'home',exploreCategory:'Все',articleCategory:'Все',articleFavoritesOnly:false,mapCategory:'Все',showMuseum:true,showGuests:false,map:null,markerLayer:null,userMarker:null,guestHouses:[],selectedPoint:null};
const FALLBACK_FOREST='https://raw.githubusercontent.com/falke0039/wystynez/main/sc-pic/i1423.jpg';
const FALLBACK_MUSEUM='https://raw.githubusercontent.com/falke0039/wystynez/main/sc-pic/i1665.jpg';

function saveFavorites(){localStorage.setItem(FAVORITES_KEY,JSON.stringify([...favorites]))}
function isFav(id){return favorites.has(id)}
function toggleFav(id){isFav(id)?favorites.delete(id):favorites.add(id);saveFavorites()}
function imageForPoint(p){
  if(p?.photos?.[0])return p.photos[0];
  const a=(p?.articleIds||[]).map(articleById).find(x=>x?.hero);
  if(a?.hero)return a.hero;
  if((p?.categories||[]).includes('Музей'))return FALLBACK_MUSEUM;
  return FALLBACK_FOREST;
}
function articleFallbackImage(a){
  const key=[a?.category,a?.subcategory,a?.title].filter(Boolean).join(' ').toLowerCase();
  if(/музей|экспозиц|выстав/.test(key))return FALLBACK_MUSEUM;
  if(/публикац|книг|буклет|издан/.test(key))return 'https://raw.githubusercontent.com/falke0039/wystynez/main/sc-pic/i0433.png';
  if(/кам|валун|геолог/.test(key))return 'https://raw.githubusercontent.com/falke0039/wystynez/main/sc-pic/i2157.jpg';
  if(/сосед|праздник|событ|проект/.test(key))return 'https://raw.githubusercontent.com/falke0039/wystynez/main/sc-pic/i2335.jpg';
  return FALLBACK_FOREST;
}
function imageForArticle(a){return a?.hero||a?.images?.[0]?.src||articleFallbackImage(a)}
function categoryIcon(label){return ({'Природа':'⌁','История':'▥','Камни':'●','Валуны':'●','Мосты':'⌁','Культура':'✦','Музей':'⌂','Архитектура':'⌂','Публикации':'▤','Проекты':'◇','Все':'☷'}[label]||'⌖')}
function primaryCategory(p){const cats=p?.categories||[];return cats[0]||p?.category||'Место'}
function haversine(lat1,lng1,lat2,lng2){
  if(![lat1,lng1,lat2,lng2].every(Number.isFinite))return null;
  const R=6371,toRad=x=>x*Math.PI/180,dLat=toRad(lat2-lat1),dLon=toRad(lng2-lng1);
  const a=Math.sin(dLat/2)**2+Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;
  return R*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
function distanceText(p){const d=haversine(54.394535,22.374779,p.lat,p.lng);return d==null?'Координаты уточняются':`${d.toFixed(1).replace('.',',')} км от музея`}

function showScreen(name,{remember=true}={}){
  if(remember&&state.screen!=='menu')state.previous=state.screen;
  state.screen=name;
  $$('.screen').forEach(s=>s.classList.toggle('is-active',s.dataset.screen===name));
  const nav=$('#bottomNav');
  nav.classList.toggle('is-hidden',name==='menu');
  $$('#bottomNav [data-nav]').forEach(b=>b.classList.toggle('is-active',b.dataset.nav===name || (name==='article'&&b.dataset.nav==='articles')));
  if(name==='map')ensureMap();
  if(name==='explore')renderExplore();
  if(name==='articles')renderArticles();
  if(name!=='map')window.scrollTo(0,0);
}
function openMenu(){state.previous=state.screen==='menu'?'home':state.screen;showScreen('menu',{remember:false})}
function closeMenu(){showScreen(state.previous||'home',{remember:false})}

function renderHours(){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kaliningrad',weekday:'short',month:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
  const monday=parts.weekday==='Mon',month=Number(parts.month),winter=month>=11||month<=3;
  const hours=info.openingHours||{};
  const seasonal=winter?hours.winter:hours.summer;
  const match=String(seasonal||'').match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  const seasonalTime=match?.[0]||null;
  const nowMinutes=Number(parts.hour)*60+Number(parts.minute);
  const openMinutes=match?Number(match[1])*60+Number(match[2]):null;
  const closeMinutes=match?Number(match[3])*60+Number(match[4]):null;
  const isOpen=!monday&&match&&nowMinutes>=openMinutes&&nowMinutes<closeMinutes;
  $('#todayHours').textContent=monday?(hours.closed||'Выходной'):(seasonalTime||'Часы работы уточняются');
  $('#todaySeason').textContent=monday?(hours.closed||'Сегодня музей закрыт'):(seasonal||'Проверьте часы работы перед поездкой');
  $('#todayOpen').textContent=monday?'Закрыто':!match?'Уточнить':isOpen?'Открыто':'Закрыто';
  $('#todayOpen').closest('.open-dot').classList.toggle('is-closed',!isOpen);
}

function renderHome(){
  const ids=['poi_vishtynets_lake','poi_tokarevka_bridge','poi_devils_stone','poi_gross_rominten_church'];
  const list=ids.map(pointById).filter(Boolean);
  $('#homeRecommendations').innerHTML=list.map(p=>{
    // Only use photographs explicitly linked to the place (or its related article).
    // A generic forest fallback incorrectly depicts unrelated landmarks as the same place.
    const coverFiles={
      poi_vishtynets_lake:'i0188.jpg',
      poi_tokarevka_bridge:'i0516.jpg',
      poi_gross_rominten_church:'i0503.jpg'
    };
    // Prefer the public preserved GitHub archive. The old domain can be
    // unreliable, and its missing files previously produced blank cards.
    const coverFile=coverFiles[p.id];
    const photo=p.id==='poi_devils_stone' ? 'https://www.eastprussia.ru/wp-content/uploads/2018/01/Teuffel-Stein-12-2014.jpg' : (coverFile
      ? 'https://raw.githubusercontent.com/falke0039/wystynez/main/sc-pic/'+coverFile
      : (p.photos?.[0]||(p.articleIds||[]).map(articleById).find(a=>a?.hero)?.hero||''));
    const backupPhoto=coverFile?'https://www.wystynez.ru/sc-pic/'+coverFile:'';
    // Devil's Stone: photo by K. Karchevsky (2014), source eastprussia.ru/naturdenkmal/.
    // Image is linked from its original publisher, not copied into this repository.
    const theme=({poi_vishtynets_lake:'lake',poi_tokarevka_bridge:'bridge',poi_devils_stone:'stone',poi_gross_rominten_church:'church'})[p.id]||'nature';
    const symbols={lake:'≈',bridge:'⌒',stone:'◆',church:'⌂',nature:'✦'};
    return `<button class="recommend-card recommend-theme-${theme}${photo?' has-photo':' no-photo'}" data-home-point="${esc(p.id)}" type="button">${photo?`<img src="${esc(photo)}" data-backup="${esc(backupPhoto)}" alt="" loading="lazy" onerror="if(!this.dataset.retried && this.dataset.backup){this.dataset.retried='1';this.src=this.dataset.backup}else{this.style.display='none';this.parentElement.classList.remove('has-photo');this.parentElement.classList.add('no-photo')}">`:''}<span class="recommend-fallback" aria-hidden="true"><span class="recommend-theme-symbol">${symbols[theme]}</span></span><span class="recommend-copy"><strong>${esc(p.name)}</strong><small>${esc(primaryCategory(p))}</small></span></button>`;
  }).join('');
  $$('[data-home-point]').forEach(b=>b.onclick=()=>openPlace(b.dataset.homePoint));
}

const EXPLORE_CATEGORIES=['Все','Природа','История','Камни','Мосты','Культура'];
function pointMatchesCategory(p,cat){
  if(cat==='Все')return true;
  const cats=[p.category,...(p.categories||[])].join(' ').toLowerCase();
  if(cat==='Камни')return /валун|камн|геолог/.test(cats);
  return cats.includes(cat.toLowerCase());
}
function renderExplore(){
  const q=($('#exploreSearch')?.value||'').trim().toLowerCase();
  $('#exploreCategories').innerHTML=EXPLORE_CATEGORIES.map(c=>`<button class="${state.exploreCategory===c?'is-active':''}" data-explore-category="${c}" type="button">${categoryIcon(c)} ${c}</button>`).join('');
  $$('[data-explore-category]').forEach(b=>b.onclick=()=>{state.exploreCategory=b.dataset.exploreCategory;renderExplore()});
  const list=points.filter(p=>(p.articleIds||[]).length).filter(p=>pointMatchesCategory(p,state.exploreCategory)).filter(p=>!q||[p.name,p.shortDescription,p.category,...(p.categories||[])].join(' ').toLowerCase().includes(q));
  $('#exploreList').innerHTML=list.length?list.map(p=>`<article class="place-row" data-open-place="${esc(p.id)}"><div class="place-row-media"><img src="${esc(imageForPoint(p))}" alt="" loading="lazy" onerror="this.style.display='none'"></div><div class="place-row-copy"><span class="place-type">${esc(primaryCategory(p))}</span><h3>${esc(p.name)}</h3><p>${esc(p.shortDescription||'')}</p><div class="place-distance">⌖ ${esc(distanceText(p))}</div><button class="fav-button" data-fav-point="${esc(p.id)}" type="button">${isFav(p.id)?'♥':'♡'}</button></div></article>`).join(''):'<div class="surface-card" style="padding:18px;color:#6f756e">По этому фильтру пока нет материалов.</div>';
  $$('[data-open-place]').forEach(row=>row.onclick=e=>{if(e.target.closest('[data-fav-point]'))return;openPlace(row.dataset.openPlace)});
  $$('[data-fav-point]').forEach(b=>b.onclick=e=>{e.stopPropagation();toggleFav(b.dataset.favPoint);renderExplore()});
}

const ARTICLE_CATEGORIES=['Все',...new Set(articles.map(a=>a.category).filter(Boolean))];
function renderArticles(){
  const q=($('#articleSearch')?.value||'').trim().toLowerCase();
  $('#articleCategories').innerHTML=ARTICLE_CATEGORIES.map(c=>`<button class="${state.articleCategory===c?'is-active':''}" data-article-category="${esc(c)}" type="button">${esc(c)}</button>`).join('');
  $$('[data-article-category]').forEach(b=>b.onclick=()=>{state.articleCategory=b.dataset.articleCategory;renderArticles()});
  const list=articles.filter(a=>!state.articleFavoritesOnly||isFav('article:'+a.id)).filter(a=>state.articleCategory==='Все'||a.category===state.articleCategory).filter(a=>!q||[a.title,a.deck,a.category,a.subcategory,...(a.content||[]).map(x=>x.text||'')].join(' ').toLowerCase().includes(q));
  $('#articleList').innerHTML=list.length?list.map(a=>`<button class="article-card" data-open-article="${esc(a.id)}" type="button" style="text-align:left;padding:0"><span class="article-media"><img src="${esc(imageForArticle(a))}" alt="" loading="lazy" onerror="this.style.display='none'"></span><span class="article-copy"><span>${esc(a.category||'Архив музея')}${a.subcategory?' · '+esc(a.subcategory):''}</span><h3>${esc(a.title)}</h3><p>${esc(a.deck||'')}</p></span></button>`).join(''):'<div class="surface-card" style="padding:18px;color:#6f756e">Ничего не найдено.</div>';
  $$('[data-open-article]').forEach(b=>b.onclick=()=>openArticle(b.dataset.openArticle));
  const favButton=$('#articleFavoritesToggle');if(favButton){favButton.classList.toggle('is-active',state.articleFavoritesOnly);favButton.textContent=state.articleFavoritesOnly?'♥ Избранное':'♡ Избранное'}
}

function openPlace(id){
  const p=pointById(id);if(!p)return;
  const related=(p.articleIds||[]).map(articleById).filter(Boolean);
  const route=Number.isFinite(p.lat)&&Number.isFinite(p.lng)?`https://yandex.ru/maps/?rtext=~${p.lat},${p.lng}&rtt=auto`:'';
  showSheet(`<span class="eyebrow">${esc(primaryCategory(p))}</span><h2>${esc(p.name)}</h2><img src="${esc(imageForPoint(p))}" alt="" style="width:100%;height:190px;object-fit:cover;border-radius:14px;margin:12px 0"><p>${esc(p.shortDescription||'')}</p>${p.address?`<h3>Местоположение</h3><p>${esc(p.address)}</p>`:''}<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:15px">${related.length?`<button class="btn-primary" id="sheetArticle" type="button">Читать статью</button>`:''}${route?`<a class="btn-light" style="display:inline-flex;align-items:center;text-decoration:none" href="${route}" target="_blank" rel="noopener">Маршрут</a>`:''}${Number.isFinite(p.lat)?`<button class="btn-light" id="sheetMap" type="button">На карте</button>`:''}</div>`);
  $('#sheetArticle')?.addEventListener('click',()=>{closeSheet();openArticle(related[0].id)});
  $('#sheetMap')?.addEventListener('click',()=>{closeSheet();state.selectedPoint=p;showScreen('map');setTimeout(()=>selectMapPoint(p,true),250)});
}

function openArticle(id){
  const a=articleById(id);if(!a)return;
  state.previous=state.screen==='article'?'articles':state.screen;
  const related=(a.relatedPoiIds||[]).map(pointById).filter(Boolean);
  const blocks=(a.content||[]).map(block=>{
    if(block.type==='heading')return `<h2>${esc(block.text)}</h2>`;
    if(block.type==='gallery'){
      const imgs=(a.images||[]);return imgs.length?`<div class="reader-gallery">${imgs.map(i=>`<img src="${esc(i.src)}" alt="${esc(i.caption||'')}">`).join('')}</div>`:'';
    }
    return `<p>${esc(block.text||'')}</p>`;
  }).join('');
  $('#articleReader').innerHTML=`<div class="reader-hero"><img src="${esc(imageForArticle(a))}" alt="" onerror="this.style.display='none'"><div class="reader-title"><span>${esc(a.category||'Архив музея')}</span><h1>${esc(a.title)}</h1></div></div><div class="reader-body"><div class="reader-meta">${a.date?`<span>◷ ${esc(a.date)}</span>`:''}${a.author?`<span>Автор: ${esc(a.author)}</span>`:''}${a.archival?'<span>Оригинал из архива музея</span>':''}</div>${a.deck?`<div class="reader-lead">${esc(a.deck)}</div>`:''}${blocks}${related.length?`<div class="reader-map-link"><h3>Рядом на карте</h3><p>${related.map(p=>esc(p.name)).join(' · ')}</p><button id="readerMapButton" type="button">Показать на карте</button></div>`:''}</div>`;
  const articleFav=$('#articleFavorite');
  const syncArticleFavorite=()=>{const active=isFav('article:'+id);articleFav.textContent=active?'♥':'♡';articleFav.classList.toggle('is-active',active);articleFav.setAttribute('aria-pressed',String(active));articleFav.setAttribute('aria-label',active?'Убрать из избранного':'Добавить в избранное')};
  syncArticleFavorite();
  articleFav.onclick=()=>{toggleFav('article:'+id);syncArticleFavorite();if(state.articleFavoritesOnly)renderArticles()};
  $('#readerMapButton')?.addEventListener('click',()=>{const p=related.find(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lng));if(!p)return;state.selectedPoint=p;showScreen('map');setTimeout(()=>selectMapPoint(p,true),250)});
  showScreen('article',{remember:false});
}

function showSheet(html){$('#sheetContent').innerHTML=html;$('#infoSheet').classList.add('is-open');$('#infoSheet').setAttribute('aria-hidden','false')}
function closeSheet(){$('#infoSheet').classList.remove('is-open');$('#infoSheet').setAttribute('aria-hidden','true')}
function menuSection(type){
  const maps={
    about:['О музее',`<p>${esc(info.name||'Виштынецкий экомузей')} работает в Краснолесье как музейно-информационный центр Роминтской пущи.</p><p>Новая версия сайта сохраняет старые музейные материалы и связывает их с современной картой территории.</p>`],
    visit:['Посетителям',`<p><strong>Адрес:</strong><br>${esc(info.address||'Краснолесье, ул. Школьная, 5А')}</p><p><strong>Телефон:</strong><br><a href="tel:+79062126823">+7 (906) 212-68-23</a></p><p><strong>Режим:</strong><br>${esc(info.openingHours?.summer||'Апрель–октябрь: 10:00–18:00')}<br>${esc(info.openingHours?.winter||'Ноябрь–март: 10:00–17:00')}<br>${esc(info.openingHours?.closed||'Понедельник — выходной')}</p>`],
    exhibitions:['Экспозиции',listArticles(a=>a.subcategory==='Экспозиции'||a.title.includes('Каменные истории'))],
    education:['Образовательные программы','<p>Раздел будет собран из оригинальных музейных программ после полного legacy-аудита. Здесь не будут публиковаться неподтверждённые старые цены и условия.</p>'],
    projects:['Проекты',listArticles(a=>a.category==='Проекты')],
    publications:['Публикации',listArticles(a=>a.category==='Публикации')],
    chronology:['Хронология','<p>Архив событий музея будет перенесён в хронологию: небольшие события — карточками, крупные авторские материалы — отдельными статьями.</p>'],
    contacts:['Контакты',`<p><strong>${esc(info.shortName||'Виштынецкий экомузей')}</strong></p><p>${esc(info.address||'Краснолесье, ул. Школьная, 5А')}</p><p><a href="tel:+79062126823">+7 (906) 212-68-23</a><br><a href="mailto:${esc(info.email||'wystynez@bk.ru')}">${esc(info.email||'wystynez@bk.ru')}</a></p><p><a href="${esc(info.vk||'https://vk.com/public63127132')}" target="_blank" rel="noopener">ВКонтакте ↗</a></p>`]
  };
  const item=maps[type]||['Раздел','<p>Материалы готовятся.</p>'];
  const compactSections=new Set(['about','visit','contacts']);
  if(compactSections.has(type)){showSheet(`<span class="eyebrow">Виштынецкий экомузей</span><h2>${item[0]}</h2>${item[1]}`);return}
  $('#menuDetailTitle').textContent=item[0];
  $('#menuDetailContent').innerHTML=item[1];
  showScreen('menu-detail',{remember:false});
}
function listArticles(filter){const list=articles.filter(filter).slice(0,12);return list.length?`<div>${list.map(a=>`<button data-sheet-article="${esc(a.id)}" class="btn-light" style="width:100%;margin:4px 0;text-align:left">${esc(a.title)}</button>`).join('')}</div>`:'<p>Материалы будут добавлены после полного разбора старого сайта.</p>'}

async function loadLeaflet(){
  if(window.L)return;
  if(!document.querySelector('link[data-leaflet]')){const link=document.createElement('link');link.rel='stylesheet';link.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';link.dataset.leaflet='1';document.head.appendChild(link)}
  await new Promise((resolve,reject)=>{const existing=document.querySelector('script[data-leaflet]');if(existing){existing.addEventListener('load',resolve,{once:true});if(window.L)resolve();return}const s=document.createElement('script');s.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';s.dataset.leaflet='1';s.onload=resolve;s.onerror=reject;document.body.appendChild(s)})
}
async function ensureMap(){
  try{await loadLeaflet()}catch(e){$('#mapCanvas').innerHTML='<div style="padding:180px 20px;text-align:center;color:#5e695f">Не удалось загрузить карту.</div>';return}
  if(!state.map){state.map=L.map('mapCanvas',{zoomControl:false,attributionControl:true}).setView([54.402,22.387],13);state.map.attributionControl.setPrefix(false);state.map.on('click',()=>{state.selectedPoint=null;$('#mapCard').replaceChildren()});L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(state.map);L.control.zoom({position:'bottomright'}).addTo(state.map);state.markerLayer=L.layerGroup().addTo(state.map);renderMapCategories();renderMapMarkers();setTimeout(()=>state.map.invalidateSize(),50)}else{setTimeout(()=>state.map.invalidateSize(),50);renderMapMarkers()}
}
const MAP_CATEGORIES=['Все','Природа','История','Камни','Мосты','Музей','Гостевые дома'];
function renderMapCategories(){
  $('#mapCategories').innerHTML=MAP_CATEGORIES.map(c=>`<button class="${(c==='Гостевые дома'?state.showGuests:(state.showMuseum&&state.mapCategory===c))?'is-active':''}" data-map-category="${c}" aria-pressed="${c==='Гостевые дома'?state.showGuests:(state.showMuseum&&state.mapCategory===c)}" type="button">${c}</button>`).join('');
  $$('[data-map-category]').forEach(b=>b.onclick=async()=>{const c=b.dataset.mapCategory;if(c==='Гостевые дома'){state.showGuests=!state.showGuests;renderMapCategories();renderMapMarkers();if(state.showGuests)await loadGuestHouses()}else if(c==='Все'){const wasAll=state.mapCategory==='Все'&&state.showMuseum;state.mapCategory='Все';state.showMuseum=!wasAll}else if(state.mapCategory===c&&state.showMuseum){state.showMuseum=false}else{state.mapCategory=c;state.showMuseum=true}renderMapCategories();renderMapMarkers()});
}
function mapPointMatches(p){return Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&(p.articleIds||[]).length&&pointMatchesCategory(p,state.mapCategory)}
function mapPin(content,guest=false){return L.divIcon({className:'',html:`<div class="${guest?'guest-pin':'poi-pin'}"><span>${content}</span></div>`,iconSize:[34,34],iconAnchor:[17,33]})}
function renderMapMarkers(){
  if(!state.showGuests&&$('#mapCard .guest-place-card'))$('#mapCard').innerHTML='';
  if(!state.markerLayer)return;state.markerLayer.clearLayers();const q=($('#mapSearch')?.value||'').trim().toLowerCase();
  if(state.showMuseum)points.filter(mapPointMatches).filter(p=>!q||[p.name,p.shortDescription,p.category,...(p.categories||[])].join(' ').toLowerCase().includes(q)).forEach(p=>{const marker=L.marker([p.lat,p.lng],{icon:mapPin(categoryIcon(primaryCategory(p)))}).addTo(state.markerLayer);marker.on('click',()=>selectMapPoint(p))});
  if(state.showGuests)state.guestHouses.filter(h=>Number.isFinite(h.lat)&&Number.isFinite(h.lng)).filter(h=>!q||[h.name,h.address,h.description].join(' ').toLowerCase().includes(q)).forEach(h=>{const marker=L.marker([h.lat,h.lng],{icon:mapPin('⌂',true)}).addTo(state.markerLayer);marker.on('click',()=>selectGuest(h))});
  if(state.selectedPoint && state.showMuseum && mapPointMatches(state.selectedPoint))selectMapPoint(state.selectedPoint,false);
  else if(!state.showMuseum || (state.selectedPoint && !mapPointMatches(state.selectedPoint))){state.selectedPoint=null;$('#mapCard').innerHTML='';}
}
function selectMapPoint(p,fly=false){
  if(!p||!Number.isFinite(p.lat)||!state.map)return;state.selectedPoint=p;if(fly)state.map.flyTo([p.lat,p.lng],15);
  const related=(p.articleIds||[]).map(articleById).filter(Boolean);
  $('#mapCard').innerHTML=`<article class="map-place-card"><div class="map-place-photo"><img src="${esc(imageForPoint(p))}" alt="" onerror="this.style.display='none'"></div><div class="map-place-copy"><span class="eyebrow">${esc(primaryCategory(p))}</span><h3>${esc(p.name)}</h3><p>${esc(p.shortDescription||'')}</p><div class="map-place-actions">${related.length?`<button data-map-article="${esc(related[0].id)}" type="button">Статья</button>`:''}<a href="https://yandex.ru/maps/?rtext=~${p.lat},${p.lng}&rtt=auto" target="_blank" rel="noopener">Маршрут</a></div></div></article>`;
  $('[data-map-article]')?.addEventListener('click',e=>openArticle(e.currentTarget.dataset.mapArticle));
}
function selectGuest(h){
  state.selectedPoint=null;
  $('#mapCard').innerHTML=`<article class="map-place-card guest-place-card"><div class="map-place-photo">⌂</div><div class="map-place-copy"><span class="eyebrow">Гостевой дом</span><h3>${esc(h.name)}</h3><p>${esc(h.address||h.description||'')}</p><div class="map-place-actions"><button id="openGuestCatalog" type="button">Подробнее</button><a href="https://yandex.ru/maps/?rtext=~${h.lat},${h.lng}&rtt=auto" target="_blank" rel="noopener">Маршрут</a></div></div></article>`;
  $('#openGuestCatalog').onclick=()=>window.open('https://yumis84.github.io/guest-house-map/','_blank','noopener');
}
let guestHousesRequest=null;
async function loadGuestHouses(){
  if(state.guestHouses.length)return;
  if(!guestHousesRequest)guestHousesRequest=(async()=>{
    try{
      const response=await fetch('https://raw.githubusercontent.com/Yumis84/guest-house-map/main/guest-houses.js',{cache:'no-store'});
      if(!response.ok)throw new Error('Guest catalog unavailable');
      const text=await response.text(),match=text.match(/window\.GUEST_HOUSES\s*=\s*(\[[\s\S]*?\]);/);
      if(!match)throw new Error('Invalid guest catalog');
      const houses=Function('"use strict";return ('+match[1]+')')();
      if(!Array.isArray(houses)||!houses.length)throw new Error('Empty guest catalog');
      state.guestHouses=houses.filter(h=>h&&h.active!==false&&!h.parentId&&Number.isFinite(h.lat)&&Number.isFinite(h.lng));
      if(!state.guestHouses.length)throw new Error('No guest coordinates');
    }catch(e){state.showGuests=false}
    finally{guestHousesRequest=null}
  })();
  await guestHousesRequest;
}

function bind(){
  $$('[data-nav]').forEach(b=>b.addEventListener('click',()=>{const n=b.dataset.nav;n==='menu'?openMenu():showScreen(n)}));
  $$('[data-open-menu]').forEach(b=>b.addEventListener('click',openMenu));
  $$('[data-close-menu]').forEach(b=>b.addEventListener('click',closeMenu));
  $$('[data-menu-section]').forEach(b=>b.addEventListener('click',()=>menuSection(b.dataset.menuSection)));
  $('#articleBack').onclick=()=>showScreen(state.previous==='article'?'articles':state.previous||'articles',{remember:false});
  $('#exploreSearch').addEventListener('input',renderExplore);
  $('#articleSearch').addEventListener('input',renderArticles);
  $('#mapSearch').addEventListener('input',renderMapMarkers);
  $('#articleFavoritesToggle').onclick=()=>{state.articleFavoritesOnly=!state.articleFavoritesOnly;renderArticles()};
  $('#favoritesToggle').onclick=()=>{const only=$('#favoritesToggle').classList.toggle('is-active');$('#favoritesToggle').textContent=only?'♥ Избранное':'♡ Избранное';if(only){const q=$('#exploreSearch').value;$('#exploreSearch').value='';const rows=points.filter(p=>isFav(p.id));$('#exploreList').innerHTML=rows.map(p=>`<article class="place-row" data-open-place="${esc(p.id)}"><div class="place-row-media"><img src="${esc(imageForPoint(p))}" alt=""></div><div class="place-row-copy"><span class="place-type">${esc(primaryCategory(p))}</span><h3>${esc(p.name)}</h3><p>${esc(p.shortDescription||'')}</p></div></article>`).join('')||'<div class="surface-card" style="padding:18px;color:#6f756e">Избранных мест пока нет.</div>';$$('[data-open-place]').forEach(r=>r.onclick=()=>openPlace(r.dataset.openPlace));$('#favoritesToggle').dataset.oldQuery=q}else renderExplore()};
  $('#routeMuseum').onclick=()=>window.open('https://yandex.ru/maps/?rtext=~54.394535,22.374779&rtt=auto','_blank','noopener');
  const locateButton=$('#locateButton'), locationStatus=$('#mapLocationStatus');
  let locationStatusTimer;
  function showLocationStatus(message, duration=0){
    clearTimeout(locationStatusTimer);
    locationStatus.textContent=message;
    if(duration)locationStatusTimer=setTimeout(()=>{locationStatus.textContent=''},duration);
  }
  function finishLocationRequest(){
    locateButton.disabled=false;
    locateButton.removeAttribute('aria-busy');
    locateButton.classList.remove('is-locating');
    locateButton.setAttribute('aria-label',state.userMarker?'Моё местоположение найдено. Центрировать карту':'Моё местоположение');
  }
  locateButton.onclick=()=>{
    if(!state.map){showLocationStatus('Карта загружается. Попробуйте ещё раз.',5000);return}
    if(!navigator.geolocation){showLocationStatus('Геопозиция недоступна в этом браузере.',7000);return}
    if(locateButton.disabled)return;
    locateButton.disabled=true;
    locateButton.setAttribute('aria-busy','true');
    locateButton.classList.add('is-locating');
    locateButton.setAttribute('aria-label','Определяю местоположение');
    showLocationStatus('');
    if(state.userMarker)state.map.flyTo(state.userMarker.getLatLng(),15);
    navigator.geolocation.getCurrentPosition(pos=>{
      const ll=[pos.coords.latitude,pos.coords.longitude];
      if(state.userMarker)state.userMarker.setLatLng(ll);
      else state.userMarker=L.marker(ll,{icon:L.divIcon({className:'',html:'<div class="user-dot"></div>',iconSize:[17,17],iconAnchor:[8.5,8.5]})}).addTo(state.map);
      state.map.flyTo(ll,15);
      finishLocationRequest();
      locateButton.classList.add('is-located');
      locateButton.setAttribute('aria-label','Моё местоположение найдено. Центрировать карту');
      showLocationStatus('');
    },error=>{
      finishLocationRequest();
      const message=error.code===1?'Разрешите доступ к геопозиции в настройках сайта.':error.code===3?'Местоположение не определилось вовремя. Попробуйте ещё раз.':'Не удалось определить местоположение. Проверьте геолокацию устройства.';
      showLocationStatus(message,7000);
    },{enableHighAccuracy:true,timeout:15000,maximumAge:30000});
  };
  $('#mapFilterButton').onclick=()=>showSheet('<span class="eyebrow">Карта</span><h2>Фильтры</h2><p>Выберите категорию прямо над картой. На карте показываются только места с проверенными координатами. Непроверенные точки не публикуются как маркеры.</p>');
  $('#mapLayersButton').onclick=()=>{
    const renderLayerSheet=()=>{
      const row=(key,title,description,enabled)=>`<button type="button" data-map-layer="${key}" aria-pressed="${enabled}" aria-label="${title}: ${enabled?'включено':'выключено'}" style="width:100%;display:flex;align-items:center;gap:12px;padding:16px;border:1px solid #d4cbbb;border-radius:20px;margin:12px 0;background:transparent;color:inherit;text-align:left;cursor:pointer;touch-action:manipulation"><span style="flex:1"><strong style="display:block;font-size:18px">${title}</strong><small style="display:block;color:#777;line-height:1.45;margin-top:5px">${description}</small></span><span style="flex:none;text-align:center;min-width:82px;font-size:12px;font-weight:700;color:${enabled?'#456a4f':'#777'}"><span style="display:block;margin-bottom:4px">${enabled?'Включено':'Выключено'}</span><span aria-hidden="true" style="display:block;width:58px;height:34px;margin:auto;padding:4px;border-radius:24px;background:${enabled?'#66836b':'#c8c5bd'}"><span style="display:block;width:26px;height:26px;border-radius:50%;background:white;transform:translateX(${enabled?'24px':'0'})"></span></span></span></button>`;
      $('#sheetContent').innerHTML='<span class="eyebrow">Карта</span><h2>Слои</h2><p>Показывайте или скрывайте группы точек независимо от фильтров.</p>'+
        row('museum','Достопримечательности','Природа, история, камни, мосты и музеи',state.showMuseum)+
        row('guests','Гостевые дома','Объекты размещения',state.showGuests)+
        '<div style="padding:16px;border:1px solid #d4cbbb;border-radius:20px;margin-top:12px"><strong>Маршруты</strong><p style="margin:5px 0 0">Готовятся после проверки координат</p></div>';
    };
    showSheet('');renderLayerSheet();
    // Delegate from the persistent sheet panel: replacing its content cannot lose handlers.
    $('#sheetContent').onclick=async e=>{
      const button=e.target.closest('button[data-map-layer]');
      if(!button)return;
      const layer=button.dataset.mapLayer;
      if(layer==='museum')state.showMuseum=!state.showMuseum;
      if(layer==='guests')state.showGuests=!state.showGuests;
      renderLayerSheet();renderMapCategories();renderMapMarkers();
      if(layer==='guests'&&state.showGuests){await loadGuestHouses();renderMapCategories();renderMapMarkers();if($('#infoSheet').classList.contains('is-open')&&$('#sheetContent [data-map-layer]'))renderLayerSheet()}
    };
  };
  $('#menuDetailBack').onclick=()=>showScreen('menu',{remember:false});
  $('#menuDetailContent').addEventListener('click',e=>{const b=e.target.closest('[data-sheet-article]');if(b)openArticle(b.dataset.sheetArticle)});
  $('#sheetClose').onclick=closeSheet;$('#infoSheet').onclick=e=>{if(e.target.id==='infoSheet')closeSheet()};
  $('#sheetContent').addEventListener('click',e=>{const b=e.target.closest('[data-sheet-article]');if(b){closeSheet();openArticle(b.dataset.sheetArticle)}});
}

renderHours();renderHome();renderExplore();renderArticles();bind();
})();
