const {chromium, devices}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.MAP_TEST_URL||'http://127.0.0.1:8765/';
const out=process.env.MAP_TEST_OUTPUT||'/tmp/map-controls';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true});
 const catalog=await fetch('https://raw.githubusercontent.com/Yumis84/guest-house-map/main/guest-houses.js').then(r=>{assert(r.ok);return r.text()});
 const literal=catalog.match(/window\.GUEST_HOUSES\s*=\s*(\[[\s\S]*?\]);/);assert(literal);
 const expectedGuests=require('node:vm').runInNewContext(literal[1],{}, {timeout:1000}).filter(h=>h&&h.active!==false&&!h.parentId&&Number.isFinite(h.lat)&&Number.isFinite(h.lng)).length;assert(expectedGuests>0);
 const expectedScripts=Object.fromEntries(['app.js','map-v3.js','icons-v3-runtime.js','museum-map-provider.js'].map(p=>[p,require('node:crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex')]));
 const results=[];
 for(const config of [{name:'mobile-390',...devices['iPhone 13']},{name:'mobile-360',viewport:{width:360,height:800},isMobile:true,hasTouch:true},{name:'desktop',viewport:{width:1366,height:900}}]){
  const {name,...options}=config;
  const page=await browser.newPage(options),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const scripts={},captures=[];
  page.on('response',r=>{if(/\/(app|map-v3|icons-v3-runtime|museum-map-provider)\.js\?/.test(r.url()))captures.push((async()=>{scripts[new URL(r.url()).pathname.split('/').pop()]=require('node:crypto').createHash('sha256').update(await r.body()).digest('hex')})())});
  await page.goto(base,{waitUntil:'load'});
  const museum=await page.evaluate(()=>window.MUSEUM_POINTS.find(p=>p.id==='poi_museum'));assert.deepEqual([museum.lat,museum.lng],[54.395122,22.373926],'museum pin matches verified Shkolnaya 5A building');assert.equal(museum.coordinateStatus,'verified_external');
  // Capture route target in a temporary page-local stub; no external navigation.
  const route=await page.evaluate(()=>{let url=null;const open=window.open;window.open=(value)=>{url=value};try{document.querySelector('#routeMuseum').click()}finally{window.open=open}return url});assert.equal(route,'https://yandex.ru/maps/?rtext=~54.395122,22.373926&rtt=auto','home route uses the verified museum pin');
  const serviceWorkers=await page.evaluate(async()=>navigator.serviceWorker?(await navigator.serviceWorker.getRegistrations()).length:0);assert.equal(serviceWorkers,0);
  const click=async selector=>{const loc=page.locator(selector);options.hasTouch?await loc.tap():await loc.click()};
  const chip=c=>`#mapCategories [data-map-category="${c}"]`;
  const pressed=async(selector,on)=>assert.equal(await page.locator(selector).getAttribute('aria-pressed'),String(on),selector);
  const count=async type=>page.locator('#mapCanvas').evaluate((map,name)=>map.dataset.mapProvider==='yandex'?Number(map.dataset[name==='poi-pin'?'poiCount':'guestCount']||0):map.querySelectorAll('.'+name).length,type);
  const snapshot=async step=>results.push({name,step,poi:await count('poi-pin'),guests:await count('guest-pin'),chips:await page.locator('#mapCategories button').evaluateAll(bs=>bs.map(b=>({label:b.dataset.mapCategory,pressed:b.getAttribute('aria-pressed'),active:b.classList.contains('is-active')})))});
  await click(options.hasTouch?'#bottomNav [data-nav="map"]':'.desktop-home-nav [data-nav="map"]');
  await page.waitForSelector('script[data-map-v3-safe]',{state:'attached'});
  await page.waitForFunction(()=>document.querySelector('#mapCategories .map-chip-label'));
  await page.waitForSelector('.poi-pin');
  // Desktop map uses the viewport, while the existing mobile panel and navigation stay intact.
  await page.waitForFunction(()=>{const m=document.querySelector('#mapCanvas'),t=document.querySelector('.screen-map .map-top');if(!m||!t)return false;const r=m.getBoundingClientRect(),p=t.getBoundingClientRect();return innerWidth<1024?Math.abs(r.width-innerWidth)<2:Math.abs(r.width-innerWidth)<2&&p.width<=421});
  const layout=await page.evaluate(()=>{const m=document.querySelector('#mapCanvas').getBoundingClientRect(),p=document.querySelector('.screen-map .map-top').getBoundingClientRect(),c=document.querySelector('#mapCard').getBoundingClientRect(),n=document.querySelector('#bottomNav').getBoundingClientRect();return {w:innerWidth,map:[m.x,m.width],panel:[p.x,p.width],card:[c.x,c.width],nav:[n.x,n.width]}});
  if(layout.w>=1024){assert.deepEqual(layout.map,[0,layout.w]);assert.deepEqual(layout.panel,[20,420]);assert.deepEqual(layout.card,[20,460]);assert(layout.nav[1]<=744,'desktop nav width remains capped')}
  else {assert.equal(layout.panel[0],layout.w<=370?8:10,'mobile panel unchanged');assert.equal(layout.card[0],10,'mobile card unchanged')}
  // Geometry regression for Yandex-only full map, including the offline Leaflet CI run.
  const fullmap=await page.evaluate(()=>{const m=document.querySelector('#mapCanvas'),provider=m.dataset.mapProvider,n=document.querySelector('#bottomNav'),g=document.querySelector('#locateButton'),c=document.querySelector('#mapCard');const before=[m.getBoundingClientRect().height,n.getBoundingClientRect().bottom];m.dataset.mapProvider='yandex';const r=m.getBoundingClientRect(),nav=n.getBoundingClientRect(),loc=g.getBoundingClientRect(),card=c.getBoundingClientRect();const result={width:r.width,height:r.height,viewport:[innerWidth,innerHeight],navBottom:nav.bottom,gpsBottom:loc.bottom,cardBottom:card.bottom,navTop:nav.top,before};m.dataset.mapProvider=provider;return result});
  assert.deepEqual([fullmap.width,fullmap.height],fullmap.viewport,'Yandex canvas fills entire viewport');
  assert(fullmap.viewport[1]-fullmap.navBottom>=24,'native Yandex legal strip is outside floating navigation');
  assert(fullmap.gpsBottom<fullmap.navTop&&fullmap.cardBottom<fullmap.navTop,'GPS/card stay above navigation');
  const total=await count('poi-pin'); assert(total>0);
  await snapshot('initial');
  await click('#mapLayersButton');
  const layer='[data-map-layer="museum"]';
  await pressed(layer,true);
  await click(layer+' strong'); await pressed(layer,false);assert.equal(await count('poi-pin'),0);await snapshot('attractions-off');
  await click(layer+' small'); await pressed(layer,true);assert.equal(await count('poi-pin'),total);
  await click('[data-map-layer="guests"] strong');
  await page.waitForSelector('.guest-pin'); assert.equal(await count('guest-pin'),expectedGuests);await pressed('[data-map-layer="guests"]',true);
  await click('[data-map-layer="guests"] small');await pressed('[data-map-layer="guests"]',false);assert.equal(await count('guest-pin'),0);
  await click('[data-map-layer="guests"] strong');await page.waitForSelector('.guest-pin');assert.equal(await count('guest-pin'),expectedGuests);
  await click(layer);assert.equal(await count('poi-pin'),0);assert.equal(await count('guest-pin'),expectedGuests);
  await click(layer);await click('#sheetClose');
  await click(chip('Все')+' span');await pressed(chip('Все'),false);assert.equal(await count('poi-pin'),0);assert.equal(await count('guest-pin'),expectedGuests);await snapshot('all-off-guests-on');
  await click(chip('Все'));await pressed(chip('Все'),true);assert.equal(await count('poi-pin'),total);
  await click(chip('Гостевые дома'));await pressed(chip('Гостевые дома'),false);assert.equal(await count('guest-pin'),0);assert.equal(await count('poi-pin'),total);
  for(const category of ['Природа','История','Камни','Мосты','Музей']){
   await click(chip(category));await pressed(chip(category),true);
   await click(chip(category));await pressed(chip(category),false);assert.equal(await count('poi-pin'),0);
  }
  await click(chip('Все'));
  await page.locator('#mapSearch').fill('zzzz-no-match');assert.equal(await count('poi-pin'),0);
  await page.locator('#mapSearch').fill('');assert.equal(await count('poi-pin'),total);
  await click('#mapFilterButton');await click('[data-map-sheet-category="Природа"] span');await pressed(chip('Природа'),true);
  await click('#mapLayersButton');await pressed(layer,true);await click('#sheetClose');
  // Mobile overlay folds centrally without resetting search, selected category or markers.
  const fold=page.locator('#mapFoldButton');
  if(options.hasTouch){
   const header=await page.locator('.screen-map .map-title-row').evaluate(row=>{const b=row.querySelector('.round-menu'),r=row.getBoundingClientRect(),m=b.getBoundingClientRect();return {badge:getComputedStyle(row,'::after').display,rightGap:Math.abs(r.right-m.right)}});
   assert.equal(header.badge,'none','verified points badge hidden on mobile');
   assert(header.rightGap<4,'menu aligns to right edge');
   const compact=await fold.evaluate(b=>{const r=b.getBoundingClientRect(),p=b.parentElement.getBoundingClientRect();return {width:r.width,height:r.height,overhang:r.bottom-p.bottom}});
   assert(compact.width>=48&&compact.width<=56&&compact.height>=34&&compact.height<=38,'handle is compact but tappable');
   assert(compact.overhang<=23&&compact.overhang>=18,'handle sits closer to panel edge');
   const before=await count('poi-pin');
   await pressed(chip('Природа'),true);
   assert.equal(await fold.getAttribute('aria-expanded'),'true');
   await click('#mapFoldButton');
   await page.waitForFunction(()=>document.querySelector('.map-top').classList.contains('is-folded'));
   await page.locator('#mapSearch').waitFor({state:'hidden'});
   assert.equal(await fold.getAttribute('aria-expanded'),'false');
   await page.waitForTimeout(300);
   const handle=await fold.boundingBox(); assert(handle&&handle.y>=-1&&handle.y+handle.height<65,'collapsed central handle must remain on-screen');
   assert(Math.abs(handle.x+handle.width/2-page.viewportSize().width/2)<3,'handle must be centered');
   assert.equal(await count('poi-pin'),before);
   await click('#mapFoldButton');
   await page.locator('#mapSearch').waitFor({state:'visible'});
   assert.equal(await fold.getAttribute('aria-expanded'),'true');
   await pressed(chip('Природа'),true);assert.equal(await count('poi-pin'),before);
   await snapshot('fold-and-expand-preserves-filter');
  }else assert.equal(await fold.isVisible(),false,'desktop stays unchanged');

  if(options.hasTouch){await click('#bottomNav [data-nav="home"]');await click('#bottomNav [data-nav="map"]')}else{await click('.screen-map [data-open-menu]');await click('[data-close-menu]')}await pressed(chip('Природа'),true);
  await click(chip('Все'));await click(chip('Гостевые дома'));await page.waitForSelector('.guest-pin');
  // A real tap on an unobstructed map background must dismiss the selected card,
  // and a later marker redraw must not resurrect the dismissed point.
  if(options.hasTouch){await click('#mapFoldButton');await page.locator('#mapSearch').waitFor({state:'hidden'});await page.waitForTimeout(300)}
  const point=await page.evaluate(()=>{
   for(const el of document.querySelectorAll('#mapCanvas .poi-pin')){
    const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
    const hit=document.elementFromPoint(x,y);if(hit?.closest('.poi-pin')===el||(document.querySelector('#mapCanvas')?.dataset.mapProvider==='yandex'&&hit?.closest('#mapCanvas')&&String(hit.className).includes('events-pane')))return {x,y};
   }return null;
  });
  assert(point,'a visible museum marker is required');
  const tapAt=({x,y})=>options.hasTouch?page.touchscreen.tap(x,y):page.mouse.click(x,y);
  await tapAt(point);await page.locator('#mapCard .map-place-card').waitFor({state:'visible'});
  const blank=await page.evaluate(()=>{
   const map=document.querySelector('#mapCanvas'),r=map.getBoundingClientRect();
   for(let y=Math.max(0,r.top)+20;y<Math.min(innerHeight,r.bottom)-20;y+=24)
    for(let x=Math.max(0,r.left)+20;x<Math.min(innerWidth,r.right)-20;x+=24){
     const el=document.elementFromPoint(x,y);
     const nearPin=Array.from(map.querySelectorAll('.poi-pin,.guest-pin,.user-dot')).some(pin=>{const box=pin.getBoundingClientRect();return x>=box.left-12&&x<=box.right+12&&y>=box.top-12&&y<=box.bottom+12});
     if(!nearPin&&el&&map.contains(el)&&!el.closest('.poi-pin,.guest-pin,.user-dot,.leaflet-marker-icon,.leaflet-control,.leaflet-popup,[class*="controls-pane"],[class*="copyright"],[class*="map-open"]'))return {x,y};
    }return null;
  });
  assert(blank,'an unobstructed map background is required');
  await tapAt(blank);
  assert.equal(await page.locator('#mapCard .map-place-card').count(),0,'map background tap must dismiss the card');
  await tapAt(point);await page.locator('#mapCard .map-place-card').waitFor({state:'visible'});
  await tapAt(blank);assert.equal(await page.locator('#mapCard .map-place-card').count(),0,'reopened card must dismiss again');
  if(options.hasTouch){await click('#mapFoldButton');await page.locator('#mapSearch').waitFor({state:'visible'})}
  await page.locator('#mapSearch').dispatchEvent('input');
  assert.equal(await page.locator('#mapCard .map-place-card').count(),0,'marker redraw must not reopen a dismissed card');
  assert.equal(await count('poi-pin'),total);
  await pressed(chip('Гостевые дома'),true);assert.equal(await count('guest-pin'),expectedGuests);
  await page.screenshot({path:`${out}/${name}.png`});await snapshot('final');
  await Promise.all(captures);assert.deepEqual(scripts,expectedScripts);assert.deepEqual(errors,[]);results.push({name,scripts,errors,expectedGuests,serviceWorkers});await page.close();
 }
 // Delayed/error guest service: rapid on/off/on must share a single request; retry works.
 const page=await browser.newPage({...devices['iPhone 13']});let requests=0,release;
 await page.route('**/guest-house-map/main/guest-houses.js',async route=>{requests++;await new Promise(r=>release=r);await route.fulfill({status:503,body:'Unavailable'})});
 await page.goto(base);await page.locator('#bottomNav [data-nav="map"]').tap();await page.waitForSelector('.poi-pin');
 const guest=page.locator('#mapCategories [data-map-category="Гостевые дома"]');
 await Promise.all([page.waitForRequest('**/guest-house-map/main/guest-houses.js'),guest.tap()]);
 await guest.tap();await guest.tap();assert.equal(requests,1);release();
 await page.waitForFunction(()=>document.querySelector('[data-map-category="Гостевые дома"]').getAttribute('aria-pressed')==='false');
 await page.unroute('**/guest-house-map/main/guest-houses.js');await guest.tap();await page.waitForSelector('.guest-pin');assert.equal(await page.locator('#mapCanvas').evaluate(m=>m.dataset.mapProvider==='yandex'?Number(m.dataset.guestCount||0):m.querySelectorAll('.guest-pin').length),expectedGuests);
 results.push({name:'failure-retry',requests,result:'PASS'});
 // Device location: exercise browser-granted coordinates and a denied callback.
 const geo=await browser.newContext({...devices['iPhone 13'],geolocation:{latitude:54.411,longitude:22.411,accuracy:25},permissions:['geolocation']});
 const geoPage=await geo.newPage();
 await geoPage.goto(base);await geoPage.locator('#bottomNav [data-nav="map"]').tap();await geoPage.waitForSelector('.poi-pin');
 await geoPage.locator('#locateButton').tap();
 await geoPage.locator('#mapCanvas .user-dot').waitFor({state:'visible',timeout:15000});
 await geoPage.waitForFunction(()=>document.querySelector('#locateButton').classList.contains('is-located'));
 assert.equal(await geoPage.locator('#mapLocationStatus').isVisible(),false,'success must only highlight the location button');
 assert.equal(await geoPage.locator('#locateButton').isEnabled(),true);
 await geoPage.waitForFunction(()=>{const d=document.querySelector('#mapCanvas .user-dot')?.getBoundingClientRect(),m=document.querySelector('#mapCanvas').getBoundingClientRect();return d&&Math.abs(d.x+d.width/2-(m.x+m.width/2))<8&&Math.abs(d.y+d.height/2-(m.y+m.height/2))<8});
 await geoPage.locator('.leaflet-control-zoom-out,[class*="zoom__minus"]').first().tap();
 await geoPage.locator('#locateButton').tap();
 await geoPage.waitForFunction(()=>document.querySelector('#locateButton').classList.contains('is-located')&&!document.querySelector('#locateButton').disabled);
 assert.equal(await geoPage.locator('#mapCanvas .user-dot').count(),1,'repeat locate must retain one marker');
 assert.equal(await geoPage.locator('#mapLocationStatus').isVisible(),false,'repeat locate must not show a success notice');
 await geoPage.waitForFunction(()=>{const d=document.querySelector('#mapCanvas .user-dot')?.getBoundingClientRect(),m=document.querySelector('#mapCanvas').getBoundingClientRect();return d&&Math.abs(d.x+d.width/2-(m.x+m.width/2))<8&&Math.abs(d.y+d.height/2-(m.y+m.height/2))<8});
 await geo.close();
 const denied=await browser.newPage({...devices['iPhone 13']});
 await denied.addInitScript(()=>{navigator.geolocation.getCurrentPosition=(_ok,fail)=>setTimeout(()=>fail({code:1,message:'Permission denied'}),800)});
 await denied.goto(base);await denied.locator('#bottomNav [data-nav="map"]').tap();await denied.waitForSelector('.poi-pin');
 await denied.locator('#locateButton').tap();
 await denied.waitForFunction(()=>document.querySelector('#locateButton').getAttribute('aria-busy')==='true',{},{timeout:2000});
 assert.equal(await denied.locator('#mapLocationStatus').isVisible(),false,'search must only highlight the location button');
 await denied.waitForFunction(()=>document.querySelector('#mapLocationStatus')?.textContent.includes('доступ к геопозиции'),{},{timeout:5000});
 assert.equal(await denied.locator('#locateButton').isEnabled(),true,'denied location should be retryable');
 assert.equal(await denied.locator('#mapCanvas .user-dot').count(),0,'denial must not invent location');
 await denied.close();results.push({name:'geolocation-granted-and-denied',result:'PASS'});
 // A new chat opens with the approved Alex guide identity, without contacting the backend.
 const guide=await browser.newPage({...devices['iPhone 13']});
 await guide.goto(base);await guide.locator('#bottomNav [data-nav="ai"]').tap();
 await guide.locator('.screen-ai .ai-header-line1').waitFor({state:'visible'});
 assert.match(await guide.locator('.screen-ai .ai-header-line1').innerText(),/Путеводитель Алекс/);
 assert.equal(await guide.locator('.screen-ai .ai-header-line2').innerText(),'Виштынецкая возвышенность');
 assert.equal(await guide.locator('.screen-ai .ai-message-assistant').first().innerText(),"Здравствуйте! Меня зовут Алекс, я ваш путеводитель по Виштынецкой возвышенности. Расскажу о Роминтской пуще, Краснолесье, озере и музее, подскажу интересные места, маршруты и где остановиться.");
 await guide.close();results.push({name:'alex-guide-branding',result:'PASS'});
 // Both old bare-domain messages and full HTTPS URLs render as real, tappable links.
 const links=await browser.newPage({...devices['iPhone 13']});
 await links.addInitScript(()=>localStorage.setItem('vishtynets_ai_history',JSON.stringify([{role:'assistant',text:'Каталог: hostframe.ru. Прямая ссылка: https://hostframe.ru/.'}])));
 await links.context().route('https://hostframe.ru/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<p>Hostframe link target</p>'}));
 await links.goto(base);await links.locator('#bottomNav [data-nav="ai"]').tap();
 const anchors=links.locator('.screen-ai .ai-message-assistant a');
 assert.equal(await anchors.count(),2,'both bare domain and full URL must become anchors');
 for(const a of await anchors.all()){assert.equal(await a.getAttribute('href'),'https://hostframe.ru/');assert.equal(await a.getAttribute('target'),'_blank')}
 const [popup]=await Promise.all([links.waitForEvent('popup'),anchors.first().tap()]);
 await popup.waitForLoadState('domcontentloaded');assert.equal(new URL(popup.url()).hostname,'hostframe.ru');
 await popup.close();await links.close();results.push({name:'alex-hostframe-link',result:'PASS'});
 fs.writeFileSync(`${out}/results.json`,JSON.stringify(results,null,2));
 console.log(JSON.stringify(results,null,2));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
