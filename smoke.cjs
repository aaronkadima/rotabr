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
  if(state.rules.length<5||!Number.isFinite(state.bank)||Math.abs(state.bank)>.05001)throw Error('Training rules or road banking missing');
  if(!await page.locator('#roadLesson').textContent()||!await page.locator('#limitSource').textContent())throw Error('Driving instruction HUD missing');
  await page.screenshot({path:'rotabr-smoke.png'});
  if(errors.length)throw Error(errors.join('; '));
  console.log('PASS: local engine, mission start, rendered frame, acceleration');
  await page.goto('http://127.0.0.1:8080/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.locator('#quickStart').click({timeout:30000});
  await page.waitForFunction(()=>!document.getElementById('garage').open&&document.getElementById('diagnostic').textContent.includes('Jogável'),{},{timeout:45000});
  await page.keyboard.press('c');await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.getElementById('kmh').textContent)>=3,{},{timeout:20000});await page.keyboard.up('w');
  if(errors.length)throw Error(errors.join('; '));console.log('PASS: PROD 0.7 launch and acceleration');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
