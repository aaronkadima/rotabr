// Real-browser smoke test for the offline circuit. Run from the assembled site.
const { chromium } = require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname==='127.0.0.1'?route.continue():route.abort()});
  await page.goto('http://127.0.0.1:8080/dev/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.locator('#quickStart').click({timeout:30000});
  await page.waitForFunction(()=>!document.getElementById('garage').open&&document.getElementById('diagnostic').textContent.includes('Jogável'),{},{timeout:45000});
  async function checkRadar(p,detect=false){await p.waitForFunction(detect=>{const a=document.getElementById('dashAlert'),d=document.getElementById('digitalDash'),r=a.getBoundingClientRect(),b=d.getBoundingClientRect(),style=getComputedStyle(a),state=window.RotaDebug.snapshot().driver;return r.width>100&&r.height>=24&&r.top>=b.top&&r.bottom<=b.bottom&&r.left>=b.left&&r.right<=b.right&&style.visibility==='visible'&&style.display!=='none'&&(!detect||state?.alert&&a.dataset.level!=='clear'&&/\d+ m/.test(a.textContent))},detect,{timeout:20000});}
  await checkRadar(page,true);await page.evaluate(()=>{const a=window.RotaDebug.snapshot().driver?.surround;if(!a||!['left','right','rear','lane'].every(k=>k in a))throw Error('Missing integrated surround sensors');const d=document.getElementById('digitalDash').getBoundingClientRect();for(const id of ['dashLeft','dashRight','dashRear']){const el=document.getElementById(id),r=el.getBoundingClientRect();if(r.width<40||r.top<d.top||r.bottom>d.bottom||!el.dataset.level)throw Error('Invalid sensor layout '+id)}});await page.screenshot({path:'rotabr-radar-smoke.png'});console.log('PASS: live forward vehicle detection and unclipped radar row in desktop');

  await page.keyboard.press('c');await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.getElementById('kmh').textContent)>=3,{},{timeout:20000});await page.keyboard.up('w');
  await page.keyboard.down('w');await page.keyboard.down('d');
  await page.waitForTimeout(2500);await page.keyboard.up('d');
  await page.waitForTimeout(2000);await page.keyboard.up('w');
  const state=await page.evaluate(()=>window.RotaDebug.snapshot());
  if(!state.active||!state.guided||state.player.s<=6||Math.abs(state.player.offset)+state.player.width/2>3.61)throw Error('Guided lane bounds or progression failed: '+JSON.stringify(state.player));
  for(const c of state.traffic){if(c.scale.some(x=>Math.abs(x-1)>1e-6)||c.position.some(x=>!Number.isFinite(x)))throw Error('Invalid AI transform: '+c.id)}
  for(const d of [-1,1]){const lane=state.traffic.filter(c=>c.dir===d&&!c.waiting).sort((a,b)=>a.s-b.s);for(let i=1;i<lane.length;i++)if(lane[i].s-lane[i-1].s<(lane[i].l+lane[i-1].l)/2-.01)throw Error('Traffic overlap')}
  console.log('PASS: assisted progress, lane bounds, AI transforms and spacing',JSON.stringify(state.player));
  if(!['radar','fuel','policepost','cyclist','scooter','pedestrian'].every(k=>state.life.some(a=>a.kind===k)))throw Error('Missing simulated life actor');
  await page.locator('#pauseGame').click();const frozen=await page.evaluate(()=>window.RotaDebug.snapshot());await page.waitForTimeout(700);const still=await page.evaluate(()=>window.RotaDebug.snapshot());if(!still.paused||still.player.s!==frozen.player.s)throw Error('Pause did not freeze simulation');
  await page.locator('#pauseGame').click();await page.locator('#camera').click();if(!await page.locator('#cockpit').isVisible())throw Error('Cockpit not visible');
  await page.waitForFunction(()=>document.querySelector('#cpSpeedNeedle')?.getAttribute('transform')?.includes('rotate(')&&document.querySelector('#cockpitSpeed')?.textContent!=='',{},{timeout:10000});
  if(await page.locator('#cockpitArt').count()!==1||await page.locator('#cpMirrors').count()!==1)throw Error('Detailed cockpit artwork missing');
  await page.locator('#settingsOpen').click();await page.locator('#wipers').click();await page.waitForFunction(()=>document.querySelector('#cpWipers')?.getAttribute('opacity')==='1',{},{timeout:10000});
  await page.locator('#settingsOpen').click();await page.locator('#wipers').click();await page.waitForFunction(()=>document.querySelector('#cpWipers')?.getAttribute('opacity')==='0',{},{timeout:10000});await page.locator('#settingsOpen').click();await page.locator('#wipers').click();
  await page.waitForFunction(()=>['cpRearView','cpLeftView','cpRightView'].every(id=>document.getElementById(id)?.querySelector('rect')),{},{timeout:10000});
  const svc=await page.evaluate(()=>window.RotaDebug.snapshot().services);if(!svc?.events.some(e=>e.kind==='toll')||!svc.events.some(e=>e.kind==='weigh'))throw Error('Training service events missing');
  console.log('PASS: live rearward views and training services');
  await page.screenshot({path:'rotabr-cockpit-smoke.png'});await page.locator('#camera').click();await page.locator('#camera').click();console.log('PASS: vector cockpit artwork and live wiper controls');
  console.log('PASS: simulated life, pause and cockpit');
  if(!state.transit||!state.transit.events.some(e=>e.kind==='rail')||!state.transit.events.some(e=>e.kind==='walk'))throw Error('Missing crossing simulation');
  if(!['railbed','gate','barrier','zebra','metro','metrodeck','busstop'].every(k=>state.transit.objects.some(o=>o.kind===k)))throw Error('Missing transit models');
  if(still.transit.clock!==frozen.transit.clock)throw Error('Transit clock advances during pause');
  await page.evaluate(()=>{const J=window.RotaTransit.create(1200,false,false);J.addJunction(600,'test',0);for(let i=0;i<225;i++)J.step(.1,[]);if(J.snapshot().filter(x=>x.kind==='crosscar').length!==2||J.barriers().length!==2)throw Error('Cross street coordination failed');if(!window.RotaDebug.snapshot().transit.events.some(e=>e.kind==='junction'))throw Error('Training junction missing')});console.log('PASS: transit models, coordinated training junction and pause synchronization');
  if(state.rules.length<5||!Number.isFinite(state.bank)||Math.abs(state.bank)>.05001)throw Error('Training rules or road banking missing');
  if(!await page.locator('#roadLesson').textContent()||!await page.locator('#limitSource').textContent())throw Error('Driving instruction HUD missing');
  await page.screenshot({path:'rotabr-smoke.png'});
  if(errors.length)throw Error(errors.join('; '));
  if(state.visuals.textures<8||state.visuals.trees<1)throw Error('Procedural materials or trees missing');
  if(state.visuals.vehicleDetail!=='full')throw Error('Detailed player mesh missing in local renderer');
  console.log('PASS: local material library, multi-crown trees and full vehicle geometry');
  console.log('PASS: local engine, mission start, rendered frame, acceleration');
  {
  await page.locator('#settingsOpen').click();await page.locator('#surfaceMode').selectOption('wet');await page.locator('#settingsClose').click();
  await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.dynamics?.mu<.5&&document.getElementById('dashGrip').textContent.includes('molhada')},{},{timeout:20000});
  await page.screenshot({path:'rotabr-dynamics-smoke.png'});
  await page.locator('#settingsOpen').click();await page.locator('#surfaceMode').selectOption('dry');await page.locator('#settingsClose').click();
  await page.waitForFunction(()=>window.RotaDebug.snapshot().dynamics?.mu>.8&&document.getElementById('dashGrip').textContent.includes('seca'),{},{timeout:20000});
  await page.keyboard.down('w');try{await page.waitForFunction(()=>window.RotaDebug.snapshot().player.speed>1,{},{timeout:20000})}finally{await page.keyboard.up('w')}
  await page.keyboard.down(' ');try{await page.waitForFunction(()=>Math.abs(window.RotaDebug.snapshot().player.speed)<.18,{},{timeout:20000})}finally{await page.keyboard.up(' ')}
  await page.locator('#settingsOpen').click();await page.locator('#surfaceMode').selectOption('auto');await page.locator('#settingsClose').click();
  console.log('PASS: dry and wet traction display, manual acceleration and brake');
  }

  const profiles=await page.evaluate(()=>Object.keys(window.RotaVehicleUI.profiles).map(key=>{const host=document.createElement('div'),ui=window.RotaCockpit.mount(host,key);ui.update({speed:60,energy:70,belt:true,offset:1.8,s:100,wet:.8,steer:1,throttle:true,traffic:[]},.1);const art=host.querySelector('#cockpitArt');if(!art||art.dataset.vehicle!==key||host.querySelector('#cockpitSpeed').textContent!=='60'||host.querySelector('#cpWipers').getAttribute('opacity')!==(key==='moto'?'0':'1'))throw Error('Invalid cockpit: '+key);return key}));
  if(profiles.length!==5)throw Error('Missing vehicle profiles');
  await page.locator('#menu').click();await page.locator('#vehicle').selectOption('moto');await page.locator('#start').click();
  await page.waitForFunction(()=>!document.getElementById('garage').open&&window.RotaDebug.snapshot().active&&window.RotaDebug.snapshot().cockpitProfile==='moto',{},{timeout:45000});
  await page.locator('#camera').click();await page.waitForFunction(()=>!document.getElementById('cockpit').hidden&&document.querySelector('#cockpitArt').dataset.vehicle==='moto'&&document.getElementById('wipers').hidden,{},{timeout:15000});
  const motoStart=await page.evaluate(()=>window.RotaDebug.snapshot().player.s);await page.keyboard.down('ArrowUp');try{await page.waitForFunction(s=>window.RotaDebug.snapshot().player.s>s+3,motoStart,{timeout:25000})}finally{await page.keyboard.up('ArrowUp')}
  console.log('PASS: actual cockpit acceleration in local scenario');
  await page.screenshot({path:'rotabr-moto-smoke.png'});console.log('PASS: five browser cockpit profiles and actual motorcycle mission');
  await page.goto('http://127.0.0.1:8080/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.locator('#quickStart').click({timeout:30000});
  await page.waitForFunction(()=>!document.getElementById('garage').open&&document.getElementById('diagnostic').textContent.includes('Jogável'),{},{timeout:45000});
  await page.keyboard.press('c');await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.getElementById('kmh').textContent)>=3,{},{timeout:20000});await page.keyboard.up('w');
  if(errors.length)throw Error(errors.join('; '));console.log('PASS: PROD 0.7 launch and acceleration');
  // Geographical integration test, with deterministic mock route/style/DEM rather than external API availability.
  const zlib=require('node:zlib');
  function pngChunk(type,data){const b=Buffer.concat([Buffer.from(type),data]);let crc=0xffffffff;for(const n of b){crc^=n;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}let len=Buffer.alloc(4),check=Buffer.alloc(4);len.writeUInt32BE(data.length);check.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([len,b,check])}
  const ih=Buffer.alloc(13);ih.writeUInt32BE(256);ih.writeUInt32BE(256,4);ih[8]=8;ih[9]=2;const raw=Buffer.alloc((256*3+1)*256);for(let y=0;y<256;y++)for(let x=0;x<256;x++){let i=y*769+1+x*3;raw[i]=128;raw[i+1]=10;raw[i+2]=0}
  const dem=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',ih),pngChunk('IDAT',zlib.deflateSync(raw)),pngChunk('IEND',Buffer.alloc(0))]);
  const coords=[[-43.1908,-22.8998],[-43.1898,-22.8998],[-43.1888,-22.8994],[-43.145,-22.890],[-43.1057,-22.8803]];const distance=coords.slice(1).reduce((sum,p,i)=>sum+Math.hypot((p[0]-coords[i][0])*111320*Math.cos(p[1]*Math.PI/180),(p[1]-coords[i][1])*111132),0);
  const style={version:8,sources:{roads:{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:coords},properties:{}}},buildings:{type:'geojson',data:{type:'Feature',geometry:{type:'Polygon',coordinates:[[[-43.1904,-22.8996],[-43.1902,-22.8996],[-43.1902,-22.89945],[-43.1904,-22.89945],[-43.1904,-22.8996]]]},properties:{}}}},layers:[{id:'background',type:'background',paint:{'background-color':'#c6c9aa'}},{id:'street',type:'line',source:'roads',paint:{'line-color':'#777b7c','line-width':16}},{id:'test-buildings',type:'fill-extrusion',source:'buildings',paint:{'fill-extrusion-color':'#c3b9a7','fill-extrusion-height':15}}]};
  const obstructing={type:'Feature',geometry:{type:'Polygon',coordinates:[[[-43.19078,-22.89982],[-43.19063,-22.89982],[-43.19063,-22.89977],[-43.19078,-22.89977],[-43.19078,-22.89982]]]},properties:{render_height:35}};const safe={type:'Feature',geometry:{type:'Polygon',coordinates:[[[-43.19075,-22.89965],[-43.19065,-22.89965],[-43.19065,-22.8996],[-43.19075,-22.8996],[-43.19075,-22.89965]]]},properties:{render_height:15}};style.sources.buildings.data={type:'FeatureCollection',features:[obstructing,safe]};
  await page.unroute('**/*');await page.route('**/*',async route=>{const u=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};if(u.hostname==='127.0.0.1'&&u.pathname.includes('/routes/'))return route.fulfill({status:404,body:'unavailable'});if(u.hostname==='127.0.0.1')return route.continue();if(u.hostname==='routing.openstreetmap.de')return route.fulfill({status:503,body:'unavailable',headers});if(u.hostname==='router.project-osrm.org')return route.fulfill({json:{routes:[{distance,geometry:{coordinates:coords},legs:[]}]},headers});if(u.hostname==='tiles.openfreemap.org')return route.fulfill({json:style,headers});if(u.hostname==='s3.amazonaws.com')return route.fulfill({body:dem,contentType:'image/png',headers});if(u.hostname==='overpass-api.de')return route.fulfill({json:{elements:[{type:'node',id:101,lat:-22.89966,lon:-43.19055,tags:{natural:'tree',height:'7'}}]},headers});return route.abort()});
  await page.goto('http://127.0.0.1:8080/dev/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.locator('#corridor').selectOption('rio');await page.locator('#worldMode').selectOption('geo');await page.locator('#start').click({timeout:30000});
  await page.waitForFunction(()=>{const x=window.RotaDebug?.snapshot();return x?.geo?.ready&&x.geo.frameCount>1&&document.getElementById('geoWorld').classList.contains('active')},{},{timeout:45000});
  await page.waitForFunction(()=>{const c=window.RotaDebug.snapshot().geo?.clearance;return c?.removed>=1&&c?.kept>=1},{},{timeout:30000});
  await page.locator('#camera').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().geo?.clearance?.mode==='protected'&&!document.getElementById('cockpit').hidden,{},{timeout:15000});
  const before=await page.evaluate(()=>window.RotaDebug.snapshot());if(before.autoBrake!==false)throw Error('Automatic braking should be off by default');
  await page.keyboard.press('t');if(!(await page.evaluate(()=>window.RotaDebug.snapshot().autoBrake)))throw Error('Brake assist toggle failed');await page.keyboard.press('t');
  await page.keyboard.press('c');await page.keyboard.down('w');try{await page.waitForFunction(s=>window.RotaDebug.snapshot().player.s>s+4,before.player.s,{timeout:30000})}finally{await page.keyboard.up('w')}
  await page.waitForFunction(c=>{const x=window.RotaDebug.snapshot();return x.cameraMode===1&&x.geo.cameraUpdates>c.geo.cameraUpdates&&Math.hypot(x.geo.center[0]-c.geo.center[0],x.geo.center[1]-c.geo.center[1])>.000008&&Number(document.querySelector('#cockpitSpeed').textContent)>0},before,{timeout:20000});
  console.log('PASS: geographic cockpit drives and camera follows, automatic braking independently toggled');
  await page.screenshot({path:'rotabr-clearance-smoke.png'});await page.locator('#camera').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().geo?.clearance?.mode==='panoramic',{},{timeout:15000});await page.locator('#camera').click();console.log('PASS: camera clearance, obstructing building excluded and neighboring building retained');
  await page.waitForFunction(()=>window.RotaDebug.snapshot().geo?.patternCount===6,{},{timeout:15000});
  await page.waitForFunction(()=>window.RotaDebug.snapshot().geo?.treeCount>=1,{},{timeout:30000});
  await page.locator('#settingsOpen').click();await page.locator('#geoDetails').uncheck();await page.locator('#settingsClose').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().geo?.details===false&&window.RotaDebug.snapshot().geo?.treeCount===0,{},{timeout:15000});
  await page.locator('#settingsOpen').click();await page.locator('#geoDetails').check();await page.locator('#settingsClose').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().geo?.details===true&&window.RotaDebug.snapshot().geo?.treeCount>=1,{},{timeout:15000});
  await page.waitForFunction(()=>window.RotaDebug.snapshot().geo?.vehicleDetail==='full',{},{timeout:15000});
  console.log('PASS: map materials, mapped tree, detail switch and full player geometry');
  if(await page.locator('[data-geo-theme]').count()!==3)throw Error('Missing theme selectors');await page.locator('#settingsOpen').click();await page.locator('[data-geo-theme=urban]').click();await page.locator('#geoRelief').uncheck();await page.locator('#settingsClose').click();
  const nextStart=await page.evaluate(()=>window.RotaDebug.snapshot().player.s);await page.keyboard.down('w');
  try{
   const input=await page.evaluate(()=>window.RotaDebug.snapshot().controls);if(!input.keys.includes('w'))throw Error('Keyboard not routed to game: '+JSON.stringify(input));
   await page.waitForFunction(s=>window.RotaDebug.snapshot().player.s>s+2,nextStart,{timeout:35000});
  }catch(e){console.error('Geo driving diagnostic',JSON.stringify(await page.evaluate(()=>window.RotaDebug.snapshot())));await page.screenshot({path:'rotabr-geo-smoke.png'});throw e}finally{await page.keyboard.up('w')}
  const geo=await page.evaluate(()=>window.RotaDebug.snapshot());if(geo.geo.theme!=='urban'||geo.geo.terrainOn!==false||!geo.geo.shown||geo.geo.frameCount<2)throw Error('Map renderer controls failed: '+JSON.stringify(geo.geo));
  await page.screenshot({path:'rotabr-geo-smoke.png'});await page.locator('#settingsOpen').click();await page.locator('#geoToggle').click();if(await page.locator('#geoWorld').evaluate(el=>el.classList.contains('active')))throw Error('Local fallback did not restore');
  if(errors.length)throw Error(errors.join('; '));console.log('PASS: alternate route provider, metric map vehicle layer, mock geographic driving, theme, relief, local fallback');
  await page.locator('#menu').click();await page.locator('#corridor').selectOption('serra');await page.locator('#previewMap').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().geo?.preview&&document.getElementById('geoWorld').classList.contains('active'),{},{timeout:30000});await page.locator('#settingsOpen').click();await page.locator('[data-geo-theme=night]').click();await page.locator('#settingsClose').click();if((await page.evaluate(()=>window.RotaDebug.snapshot().geo.theme))!=='night')throw Error('Preview theme failed');console.log('PASS: independent geographic preview');
  await page.goto('http://127.0.0.1:8080/dev/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.locator('#corridor').selectOption('ferry');await page.locator('#worldMode').selectOption('local');await page.locator('#start').click();
  await page.waitForFunction(()=>window.RotaDebug.snapshot().active&&window.RotaDebug.snapshot().marine?.phase==='waiting'&&!document.getElementById('garage').open,{},{timeout:45000});
  const port=await page.evaluate(()=>window.RotaDebug.snapshot());
  if(!port.guided||port.roadSource.includes('Geometria OSM')||!['ferry','pier','container','portcrane','terminal'].every(k=>port.marineObjects.some(o=>o.kind===k)))throw Error('Maritime training assets or provenance missing');
  await page.keyboard.press('c');await page.keyboard.down('w');try{await page.waitForFunction(s=>window.RotaDebug.snapshot().player.s>s+3,port.player.s,{timeout:25000})}finally{await page.keyboard.up('w')}
  await page.screenshot({path:'rotabr-marine-smoke.png'});if(errors.length)throw Error(errors.join('; '));console.log('PASS: maritime training launch, port models and road approach');
  await page.goto('http://127.0.0.1:8080/dev/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.locator('#corridor').selectOption('custom');
  await page.waitForFunction(()=>!document.getElementById('customRoute').hidden,{},{timeout:10000});
  await page.locator('#start').click();if(!await page.locator('#garage').isVisible())throw Error('Invalid custom route should stay in garage');
  await page.locator('#citySearch').fill('São Paulo');await page.locator('#cityApply').click();
  if(!(await page.locator('#customA').inputValue()).includes('-23.550500'))throw Error('Capital selection failed');
  await page.locator('#customMapToggle').click();await page.waitForFunction(()=>document.querySelector('#customMap .leaflet-container')||document.getElementById('customMap').classList.contains('leaflet-container'),{},{timeout:10000});
  await page.locator('#customA').fill('-22.8998, -43.1908');await page.locator('#customB').fill('-22.8803, -43.1057');await page.locator('#customB').press('Tab');
  await page.locator('#swapCustom').click();if(!(await page.locator('#customA').inputValue()).includes('-22.880300'))throw Error('Swap endpoints failed');await page.locator('#swapCustom').click();
  await page.screenshot({path:'rotabr-custom-smoke.png'});
  await page.locator('#worldMode').selectOption('local');await page.locator('#start').click();
  await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.mission?.custom&&s.roadSource.includes('Geometria OSM')&&!document.getElementById('garage').open},{},{timeout:60000});
  const custom=await page.evaluate(()=>window.RotaDebug.snapshot());if(Math.abs(custom.mission.a[0]+22.8998)>1e-6||Math.abs(custom.mission.b[1]+43.1057)>1e-6||custom.mission.reward<180)throw Error('Custom route endpoints or reward mismatch');
  await page.keyboard.press('c');await page.keyboard.down('w');try{await page.waitForFunction(s=>window.RotaDebug.snapshot().player.s>s+3,custom.player.s,{timeout:25000})}finally{await page.keyboard.up('w')}
  if(errors.length)throw Error(errors.join('; '));console.log('PASS: custom mission endpoint validation, capital search, map, swap, real route pipeline and driving');
  // Distinct controlled atlas data, not claims about actual infrastructure.
  await page.route('https://overpass-api.de/api/interpreter',route=>route.fulfill({json:{elements:[{type:'way',id:99901,center:{lat:-22.8998,lon:-43.19},tags:{name:'Ponte de teste',bridge:'yes',material:'concrete'}},{type:'way',id:99902,center:{lat:-22.9,lon:-43.19},tags:{name:'Viaduto de teste',bridge:'viaduct',highway:'primary'}},{type:'node',id:99903,lat:-22.901,lon:-43.19,tags:{name:'Estação de teste',railway:'station'}}]},headers:{'access-control-allow-origin':'*'}}));
  await page.locator('#atlas').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().atlas?.count===3,{},{timeout:25000});
  await page.locator('#atlasCategory').selectOption('bridge');await page.waitForFunction(()=>window.RotaDebug.snapshot().atlas.filtered===1,{},{timeout:10000});await page.locator('.atlas-record').first().click();
  if(!(await page.locator('#atlasDetail').textContent()).includes('Não confirmada'))throw Error('Missing maintenance provenance');
  if(await page.locator('#atlasDetail a').getAttribute('href')!=='https://www.openstreetmap.org/way/99901')throw Error('OSM source link incorrect');
  const download=page.waitForEvent('download');await page.locator('#atlasExport').click();const file=await download;if(file.suggestedFilename()!=='rotabr-atlas.geojson')throw Error('GeoJSON export unavailable');
  await page.screenshot({path:'rotabr-atlas-smoke.png'});await page.locator('#closeBook').click();if(errors.length)throw Error(errors.join('; '));console.log('PASS: atlas regional inventory, category filter, source detail and GeoJSON download');
  await page.locator('#menu').click();await page.locator('#atlasGarage').click();await page.waitForFunction(()=>document.getElementById('book').open,{},{timeout:10000});await page.locator('#closeBook').click();
  await page.locator('#careerGarage').click();await page.waitForFunction(()=>document.getElementById('careerDialog').open&&window.RotaDebug.snapshot().career.job!==null,{},{timeout:10000});
  await page.locator('#careerDialog details summary').click();
  for(const [i,j] of [0,1,2,0,1].entries())await page.locator('input[name="career-q'+i+'"][value="'+j+'"]').check();
  await page.locator('#careerCheck').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().career.theory===true&&document.getElementById('careerExamStatus').textContent.includes('5/5'),{},{timeout:10000});await page.screenshot({path:'rotabr-career-smoke.png'});await page.locator('#careerClose').click();
  console.log('PASS: career dialog, active logistics contract and educational exam');
  await page.locator('#playMode').selectOption('explore');await page.locator('#corridor').selectOption('custom');await page.locator('#customA').fill('-22.8998, -43.1908');await page.locator('#customB').fill('-22.8803, -43.1057');await page.locator('#worldMode').selectOption('local');await page.locator('#start').click();
  await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.freeExplore&&s.exploration?.segments===1&&!document.getElementById('garage').open},{},{timeout:60000});
  await page.locator('#dashBelt').click();await page.waitForFunction(()=>document.getElementById('dashProtection').textContent.includes('ON'),{},{timeout:10000});
  await page.locator('#nextDestination').click();await page.waitForFunction(()=>document.getElementById('garage').open&&document.getElementById('continueStatus').textContent.includes('posição atual'),{},{timeout:10000});
  const from=(await page.locator('#customA').inputValue()).split(',').map(Number),to=[-22.890,-43.145];await page.locator('#customB').fill(to.join(', '));
  await page.route('https://router.project-osrm.org/route/v1/driving/**',route=>{const points=[from,[(from[0]+to[0])/2,(from[1]+to[1])/2],to];const d=points.slice(1).reduce((n,p,i)=>n+Math.hypot((p[0]-points[i][0])*111132,(p[1]-points[i][1])*111320*Math.cos(p[0]*Math.PI/180)),0);return route.fulfill({json:{routes:[{distance:d,geometry:{coordinates:points.map(p=>[p[1],p[0]])},legs:[]}]},headers:{'access-control-allow-origin':'*'}})});
  await page.locator('#start').click();await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.exploration?.segments===2&&s.career.job===null&&!document.getElementById('garage').open},{},{timeout:60000});
  await page.waitForFunction(()=>document.getElementById('dashProtection').textContent.includes('ON'),{},{timeout:10000});await page.screenshot({path:'rotabr-explore-smoke.png'});console.log('PASS: free exploration continuation, validated origin and preserved protection');
  {
  await page.locator('#settingsOpen').click();await page.locator('#trafficMode').selectOption('peak');await page.locator('#settingsClose').click();
  await page.waitForFunction(()=>{const d=window.RotaDebug.snapshot().driver;return d?.profile?.peak&&d.eta>0&&d.elapsed>0&&document.getElementById('dashArrival').textContent.includes('Chegada')},{},{timeout:15000});
  await page.route('https://routing.openstreetmap.de/routed-car/route/v1/driving/**',route=>{const u=new URL(route.request().url()),xy=u.pathname.split('/').at(-1).split(';').map(p=>p.split(',').map(Number)),[a,b]=xy.map(([lon,lat])=>[lat,lon]),make=(delta,duration)=>{const p=[a,[(a[0]+b[0])/2+delta,(a[1]+b[1])/2],b],distance=p.slice(1).reduce((n,x,i)=>n+Math.hypot((x[0]-p[i][0])*111132,(x[1]-p[i][1])*111320*Math.cos(x[0]*Math.PI/180)),0);return {distance,duration,geometry:{coordinates:p.map(q=>[q[1],q[0]])},legs:[]}};return route.fulfill({json:{routes:[make(0,350),make(.002,430)]},headers:{'access-control-allow-origin':'*'}})});
  await page.locator('#routeAlternativesOpen').click();await page.waitForFunction(()=>document.querySelectorAll('#alternativeResults .fleet-card').length===2,{},{timeout:35000});if(!await page.locator('#alternativeResults button').first().isEnabled())throw Error('Stopped exploration should allow alternate route selection');await page.screenshot({path:'rotabr-driver-smoke.png'});await page.locator('#routeAlternativesClose').click();
  await page.locator('#settingsOpen').click();await page.locator('#trafficMode').selectOption('normal');await page.locator('#settingsClose').click();console.log('PASS: driver dashboard metrics, peak traffic setting and two validated alternative routes');
  }

  await page.locator('#settingsOpen').click();await page.locator('#fleetOpen').click();await page.waitForFunction(()=>document.getElementById('fleetDialog').open&&document.querySelectorAll('#fleetList .fleet-card').length===5,{},{timeout:10000});
  if(!(await page.locator('#fleetList').textContent()).includes('Próprio')||!(await page.locator('#fleetList').textContent()).includes('Empréstimo'))throw Error('Ownership indicators missing');
  if(!await page.locator('[data-fleet="van"]').isDisabled())throw Error('Transactions must be disabled during driving');
  await page.screenshot({path:'rotabr-fleet-smoke.png'});await page.locator('#fleetClose').click();await page.locator('#stopMission').click();
  await page.addInitScript(()=>{if(!sessionStorage.getItem('fleet-smoke-seeded')){const s=JSON.parse(localStorage.getItem('rotabr-v3-score')||'{}');s.money=10000;localStorage.setItem('rotabr-v3-score',JSON.stringify(s));sessionStorage.setItem('fleet-smoke-seeded','1')}});
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('#fleetGarage').click();await page.locator('[data-fleet="van"]').click();
  await page.waitForFunction(()=>window.RotaDebug.snapshot().fleet.van.owned,{},{timeout:10000});
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.RotaDebug.snapshot().fleet?.van.owned,{},{timeout:10000});
  console.log('PASS: fleet modal, purchase using game balance and ownership persistence');
  await page.locator('#companyGarage').click();await page.locator('#companyInput').fill('Transportadora Teste');await page.locator('#companyCreate').click();await page.locator('[data-company-vehicle="hatch"]').click();await page.locator('[data-contract="training"]').click();
  if(await page.locator('#companyContract').inputValue()!=='training'||await page.locator('#corridor').inputValue()!=='training')throw Error('Contract preparation failed');
  await page.locator('#worldMode').selectOption('local');await page.locator('#start').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().active&&window.RotaDebug.snapshot().company.job?.id==='training'&&!document.getElementById('garage').open,{},{timeout:45000});
  await page.locator('#settingsOpen').click();await page.locator('#companyOpen').click();await page.waitForFunction(()=>document.getElementById('companyDialog').open,{},{timeout:10000});if(!await page.locator('[data-company-vehicle="hatch"]').isDisabled())throw Error('Active contract assignment guard missing');await page.screenshot({path:'rotabr-company-smoke.png'});await page.locator('#companyClose').click();await page.locator('#stopMission').click();
  await page.waitForFunction(()=>!window.RotaDebug.snapshot().company.job&&window.RotaDebug.snapshot().company.history[0]?.status==='abandoned',{},{timeout:10000});console.log('PASS: company setup, fleet assignment, contract launch and cancellation');
  await page.locator('#companyGarage').click();await page.locator('[data-company-vehicle="van"]').click();await page.locator('#staffOpen').click();await page.locator('#staffName').fill('Motorista Teste');await page.locator('#staffHire').click();await page.locator('#staffVehicle').selectOption('van');await page.locator('#staffSend').click();
  await page.waitForFunction(()=>window.RotaDebug.snapshot().staff.jobs.some(j=>j.vehicle==='van'),{},{timeout:10000});await page.screenshot({path:'rotabr-staff-smoke.png'});await page.locator('#staffClose').click();await page.locator('#companyClose').click();
  await page.locator('#vehicle').selectOption('van');await page.locator('#start').click();if(!(await page.locator('#loading').textContent()).includes('operação autônoma'))throw Error('Reserved vehicle can be driven');
  await page.locator('#vehicle').selectOption('hatch');console.log('PASS: employee hiring, dispatch and reserved vehicle guard in browser');
  // Controlled road fixture for a long itinerary; no claim about the actual PB–PE route.
  await page.locator('#playMode').selectOption('journey');await page.locator('#journeyA').selectOption('PB');await page.locator('#journeyB').selectOption('PE');
  const ends=await page.evaluate(()=>['PB','PE'].map(uf=>window.RotaCustom.cities.find(c=>c[1]===uf).slice(2)));
  await page.route('https://routing.openstreetmap.de/routed-car/route/v1/driving/**',route=>{const [a,b]=ends,pts=Array.from({length:101},(_,i)=>[a[0]+(b[0]-a[0])*i/100,a[1]+(b[1]-a[1])*i/100]);const distance=pts.slice(1).reduce((n,p,i)=>n+Math.hypot((p[0]-pts[i][0])*111132,(p[1]-pts[i][1])*111320*Math.cos((p[0]+pts[i][0])*Math.PI/360)),0);return route.fulfill({json:{routes:[{distance,geometry:{coordinates:pts.map(p=>[p[1],p[0]])},legs:[]}]},headers:{'access-control-allow-origin':'*'}})});
  await page.locator('#journeyPlan').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().journey?.count>=2,{},{timeout:45000});const j=await page.evaluate(()=>window.RotaDebug.snapshot().journey);if(j.stages.some(s=>s.distance>65000))throw Error('Long stage exceeds limit');
  await page.screenshot({path:'rotabr-journey-smoke.png'});await page.locator('#worldMode').selectOption('local');await page.locator('#start').click();
  await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.longJourney&&s.journey?.index===0&&!document.getElementById('garage').open},{},{timeout:90000});
  await page.locator('#nextDestination').click();if((await page.evaluate(()=>window.RotaDebug.snapshot().journey.index))!==0)throw Error('Journey skipped an unfinished stage');console.log('PASS: interstate itinerary planner, first stage launch and premature advancement guard');
  {
  await page.locator('#settingsOpen').click();await page.locator('#incidentMode').selectOption('on');await page.locator('#stopMission').click();
  await page.locator('#playMode').selectOption('explore');await page.locator('#corridor').selectOption('custom');await page.locator('#customA').fill('-22.8998, -43.1908');await page.locator('#customB').fill('-22.9088, -43.1908');
  await page.route('https://routing.openstreetmap.de/routed-car/route/v1/driving/**',route=>{const pts=Array.from({length:21},(_,i)=>[-43.1908,-22.8998-.009*i/20]);return route.fulfill({json:{routes:[{distance:1000.188,duration:120,geometry:{coordinates:pts},legs:[]}]},headers:{'access-control-allow-origin':'*'}})});
  await page.locator('#start').click();await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.freeExplore&&!s.longJourney&&s.incidents?.events.some(e=>e.state==='active')&&!document.getElementById('garage').open},{},{timeout:60000});
  await page.waitForFunction(()=>!document.getElementById('dashIncident').hidden&&document.getElementById('dashIncident').textContent.includes('Obras'),{},{timeout:15000});
  await page.screenshot({path:'rotabr-incident-smoke.png'});console.log('PASS: incident activation, GPS and digital dashboard in a controlled road scenario');
  }

  // The four-lane circuit is isolated from real OSM routes.
  await page.locator('#settingsOpen').click();await page.locator('#stopMission').click();
  await page.locator('#playMode').selectOption('delivery');await page.locator('#companyContract').selectOption('');
  await page.locator('#corridor').selectOption('highway');await page.locator('#vehicle').selectOption('hatch');await page.locator('#worldMode').selectOption('local');await page.locator('#guidedMode').check();await page.locator('#start').click();
  await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.roadHalfWidth===7.2&&!document.getElementById('garage').open&&new Set(s.traffic.map(c=>c.lane)).size===4},{},{timeout:60000});
  await page.keyboard.down('w');await page.waitForFunction(()=>window.RotaDebug.snapshot().player.speed>5,{},{timeout:30000});await page.keyboard.down('d');
  await page.waitForFunction(()=>window.RotaDebug.snapshot().player.offset>3.7,{},{timeout:30000});await page.keyboard.up('d');await page.keyboard.up('w');
  await page.evaluate(()=>{const R=window.RotaRoad,base={dir:1,l:4,w:1.8,waiting:false,lane:5.4},cars=[{...base,id:1,s:155,speed:7,cruise:7},{...base,id:2,s:120,speed:14,cruise:22}];let sim=cars,passed=false,returned=false;for(let i=0;i<1800;i++){sim=R.trafficPlan(sim,null,1000,1/30,()=>0,1,[],[],{laneChanges:true});const c=sim.find(x=>x.id===2),o=sim.find(x=>x.id===1);if(c.passes&&c.s>o.s+4)passed=true;if(passed&&c.lane===5.4&&!c.maneuver){returned=true;break}}if(!returned)throw Error('Autonomous pass failed')});console.log('PASS: four-lane training route, traffic allocation, manual lane change and autonomous pass');
  await page.locator('#settingsOpen').click();await page.locator('#stopMission').click();await page.locator('#corridor').selectOption('roundabout');await page.locator('#start').click();
  await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.guided&&s.autoBrake&&s.transit?.events.some(e=>e.kind==='roundabout')&&s.traffic.every(c=>c.dir===1)&&!document.getElementById('garage').open},{},{timeout:60000});
  await page.evaluate(()=>{const T=window.RotaTransit,r=T.create(500,false,false);r.addRoundabout();for(let i=0;i<120;i++)r.step(.1,[{s:220,l:4}]);if(r.events[0].phase!=='warning')throw Error('Occupied roundabout not protected');r.step(.1,[]);if(r.events[0].phase!=='closed'||!r.snapshot()[0].world)throw Error('Roundabout admission failed')});console.log('PASS: roundabout scenario and secondary entry guard');
  await page.locator('#settingsOpen').click();await page.locator('#stopMission').click();await page.locator('#corridor').selectOption('ramps');await page.locator('#start').click();
  await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.ramps?.aux===9&&s.traffic.some(c=>c.rampRole==='entry')&&s.traffic.some(c=>c.rampRole==='exit')&&!document.getElementById('garage').open},{},{timeout:60000});
  await page.evaluate(()=>{const R=window.RotaRoad,c={id:1,s:200,lane:9,dir:1,l:4,w:1.8,speed:12,cruise:22,rampRole:'entry'};let a=[c];for(let i=0;i<150;i++)a=R.trafficPlan(a,null,1600,1/30,()=>0,1,[],[],{laneChanges:true,ramps:true});if(a[0].lane!==5.4)throw Error('Ramp merge failed')});await page.evaluate(()=>{const R=window.RotaRoad,g={length:1600,curvature:()=>0,halfWidth:7.2,ramps:true},v={w:1.8,max:35},c={accel:0,steer:0,grip:1,brake:false};let p=R.guidedMove({s:1149.8,offset:9,speed:12},c,.1,g,v);if(!p.branch)throw Error('Exit not selected');for(let i=0;i<900;i++)p=R.guidedMove(p,c,1/30,g,v);if(p.s!==1450||p.speed!==0)throw Error('Branch terminal failed')});console.log('PASS: ramp training scene, merge logic and selectable branch');
  await page.locator('#routeAlternativesOpen').click();await page.waitForFunction(()=>document.querySelectorAll('[data-network-target]').length===3);await page.locator('[data-network-target="B"]').click();await page.waitForFunction(()=>window.RotaDebug.snapshot().network?.target==='B'&&window.RotaDebug.snapshot().player.destination===1932);console.log('PASS: offline graph destination selection and dashboard integration');await page.evaluate(()=>{const R=window.RotaRoad,g={length:2200,curvature:()=>0,halfWidth:7.2,ramps:true,reconnect:true},v={w:1.8,max:35},c={accel:0,steer:-1,grip:1,brake:false};let p={s:2100,offset:9,speed:10,branch:true,branchId:'B'};for(let i=0;i<200&&p.branch;i++)p=R.guidedMove(p,c,1/30,g,v);if(p.branch||!R.networkPlan({s:1600},'main',{reconnect:true,mainSpeed:4,branchSpeed:14}).viaReturn)throw Error('Reconnect or weighted route failed')});console.log('PASS: return geometry logic and weighted bypass');await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.network?.segments?.length===4&&s.traffic.some(c=>c.branchId==='B'||c.returnCount>0)});console.log('PASS: live branch traffic and segment monitoring');await page.evaluate(()=>{const R=window.RotaRoad,p=R.networkPlan({s:1460,branch:true,branchId:'A'},'B',{reconnect:true});if(p.id!=='B'||!p.returns.includes('A')||R.branchCenter(R.RETURN_A.join,'A')!==9)throw Error('A return graph failed')});console.log('PASS: A return connected to downstream destination');await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.network?.pmv?.length===2&&s.network?.mergeQueues?.length===2&&s.traffic.some(c=>c.branchId==='A'||c.returnCount>0)});console.log('PASS: autonomous A traffic and live PMV state');
  await page.locator('#settingsOpen').click();await page.locator('#stopMission').click();await page.locator('#corridor').selectOption('loop');await page.locator('#start').click();await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.loop?.length>1200&&s.traffic.some(c=>c.dir===1)&&s.traffic.some(c=>c.dir===-1)&&!document.getElementById('garage').open},{},{timeout:60000});await page.locator('#routeAlternativesOpen').click();await page.waitForFunction(()=>document.querySelectorAll('[data-loop-target]').length===3);await page.locator('[data-loop-target="L1"]').click();await page.waitForFunction(()=>Math.abs(window.RotaDebug.snapshot().player.destination-window.RotaDebug.snapshot().loop.length*.25)<.01);await page.evaluate(()=>{const R=window.RotaRoad,L=R.LOOP.length,c={s:L-.1,offset:1.8,speed:10},p=R.guidedMove(c,{accel:0,steer:0,grip:1}, .1,{length:L,curvature:()=>0,halfWidth:3.6,loop:true},{w:1.8,max:35});if(p.laps!==1||p.s>2)throw Error('Loop seam failed')});console.log('PASS: closed circuit scene and terminal selection');
  await page.locator('#settingsOpen').click();await page.locator('#stopMission').click();await page.locator('#corridor').selectOption('junctions');await page.locator('#start').click();await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.transit?.events?.filter(e=>e.kind==='junction').length===2&&s.transit?.events?.some(e=>e.kind==='overpass')&&s.transit?.objects?.some(e=>e.gradeSeparated)&&!document.getElementById('garage').open},{},{timeout:60000});await page.evaluate(()=>{const s=window.RotaDebug.snapshot(),T=window.RotaTransit;if(s.rules.filter(e=>e.kind==='signal').length!==4||T.overpassHeight(0)<6)throw Error('Intersection scene integration failed')});console.log('PASS: coordinated multi-junction and grade-separated scene');
  await page.locator('#settingsOpen').click();await page.locator('#stopMission').click();await page.locator('#corridor').selectOption('structures');await page.locator('#start').click();await page.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.active&&s.structures?.bridge?.height===6.4&&s.network?.plans?.length===3&&s.rules.filter(e=>e.id.startsWith('tunnel-')).length===4&&!document.getElementById('garage').open},{},{timeout:60000});await page.evaluate(()=>{const R=window.RotaRoad;if(R.structureAt(950)!=='tunnel'||R.structureHeight(640)!==6.4)throw Error('Structural route profile failed')});console.log('PASS: integrated structures and access scene');
  await page.close();
  const phone=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});const mobile=await phone.newPage(),mobileErrors=[];mobile.on('pageerror',e=>mobileErrors.push(e.message));
  await mobile.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await mobile.goto('http://127.0.0.1:8080/dev/',{waitUntil:'domcontentloaded',timeout:90000});await mobile.locator('#quickStart').click();
  await mobile.waitForFunction(()=>window.RotaDebug.snapshot().active&&!document.getElementById('garage').open&&document.body.classList.contains('driving'),{},{timeout:45000});
  if(!await mobile.locator('#touch').isVisible())throw Error('Touch controls hidden');const ms=await mobile.evaluate(()=>window.RotaDebug.snapshot());if(!ms.mobileUI.economy||ms.visuals.vehicleDetail!=='light')throw Error('Mobile economy or simplified mesh missing');
  const pedal=await mobile.locator('#touch [data-key="w"]').boundingBox(),left=await mobile.locator('#touch [data-key="a"]').boundingBox();
  const cdp=await phone.newCDPSession(mobile);const point=(b,id)=>({x:b.x+b.width/2,y:b.y+b.height/2,id});
  try{await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(pedal,1),point(left,2)]});
   await mobile.waitForFunction(()=>{const s=window.RotaDebug.snapshot();return s.controls.keys.includes('w')&&s.controls.keys.includes('a')&&s.mobileUI.pointers.length===2},{},{timeout:10000});
   await mobile.waitForFunction(p=>{const s=window.RotaDebug.snapshot();return s.player.s>p.s+2&&s.player.offset<p.offset-.1},ms.player,{timeout:25000});
  }finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
  await mobile.waitForFunction(()=>window.RotaDebug.snapshot().mobileUI.pointers.length===0&&!window.RotaDebug.snapshot().controls.keys.includes('w'),{},{timeout:10000});
  await mobile.locator('#camera').tap();await mobile.waitForFunction(()=>!document.getElementById('cockpit').hidden,{},{timeout:10000});
  await checkRadar(mobile);const layout=await mobile.evaluate(()=>{const d=document.getElementById('digitalDash').getBoundingClientRect(),t=document.getElementById('touch').getBoundingClientRect(),h=document.getElementById('topbar').getBoundingClientRect();return {dash:d.height,road:d.top-h.bottom,overlap:d.bottom>t.top,overflow:document.documentElement.scrollWidth>innerWidth,aspect:document.getElementById('cockpitArt').getAttribute('preserveAspectRatio')}});
  if(layout.overlap||layout.overflow||layout.road<200||layout.aspect.includes('none'))throw Error('Mobile layout '+JSON.stringify(layout));
  await mobile.screenshot({path:'rotabr-mobile-portrait.png'});await mobile.locator('#settingsOpen').tap();await mobile.waitForFunction(()=>document.getElementById('settingsDialog').open,{},{timeout:10000});const f=await mobile.evaluate(()=>window.RotaDebug.snapshot().player.s);await mobile.waitForTimeout(500);if((await mobile.evaluate(()=>window.RotaDebug.snapshot().player.s))!==f)throw Error('Settings should suspend driving');await mobile.locator('#settingsClose').tap();
  await mobile.setViewportSize({width:844,height:390});await mobile.waitForTimeout(500);await checkRadar(mobile);await mobile.screenshot({path:'rotabr-mobile-landscape.png'});console.log('PASS: mobile multi-touch acceleration and steering, release, portrait/landscape dashboard and modal suspension');
  {
  await mobile.locator('#settingsOpen').tap();await mobile.locator('#mobilityOpen').tap();
  await mobile.waitForFunction(()=>window.RotaDebug.snapshot().mobility?.kind==='rail'&&document.getElementById('mobilityCanvas').getBoundingClientRect().height>100,{},{timeout:30000});
  const trainStart=await mobile.evaluate(()=>window.RotaDebug.snapshot().mobility.s);await mobile.keyboard.down('w');try{await mobile.waitForFunction(s=>window.RotaDebug.snapshot().mobility.s>s+2,trainStart,{timeout:25000})}finally{await mobile.keyboard.up('w')}
  await mobile.locator('#mobilityPause').tap();const railFrozen=await mobile.evaluate(()=>window.RotaDebug.snapshot().mobility.s);await mobile.waitForTimeout(350);if((await mobile.evaluate(()=>window.RotaDebug.snapshot().mobility.s))!==railFrozen)throw Error('Rail pause failed');await mobile.screenshot({path:'rotabr-rail-smoke.png'});
  await mobile.locator('#mobilityMode').selectOption('ship');await mobile.waitForFunction(()=>window.RotaDebug.snapshot().mobility?.kind==='ship',{},{timeout:30000});
  const power=await mobile.locator('#mobilityControls [data-move="w"]').boundingBox(),rudder=await mobile.locator('#mobilityControls [data-move="d"]').boundingBox();
  try{await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(power,1),point(rudder,2)]});await mobile.waitForFunction(()=>{const p=window.RotaDebug.snapshot().mobility;return p.s>42&&p.x>.1&&p.yaw>0},{},{timeout:30000})}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
  await mobile.screenshot({path:'rotabr-ship-smoke.png'});await mobile.locator('#mobilityClose').tap();await mobile.waitForFunction(()=>window.RotaDebug.snapshot().mobility===null&&!document.getElementById('mobilityDialog').open,{},{timeout:15000});await mobile.locator('#settingsClose').tap();
  }
  if(mobileErrors.length)throw Error(mobileErrors.join('; '));await phone.close();console.log('PASS: rail keyboard motion and pause, maritime simultaneous touch steering and throttle, return to road');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
