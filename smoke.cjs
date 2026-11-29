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
  await page.screenshot({path:'rotabr-smoke.png'});
  if(errors.length)throw Error(errors.join('; '));
  console.log('PASS: local engine, mission start, rendered frame, acceleration');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
