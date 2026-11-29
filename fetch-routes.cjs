const fs=require('node:fs'),path=require('node:path'),R=require('./routing.js');
const dir=process.argv[2]||'routes';fs.mkdirSync(dir,{recursive:true});
(async()=>{for(const [key,c] of Object.entries(R.CORRIDORS)){let dest=path.join(dir,key+'.json');try{let old=R.validate(JSON.parse(fs.readFileSync(dest,'utf8')),c);console.log('Cached',key,old.provider,old.distance);continue}catch{}
try{let r=await R.retrieve(c,async url=>{const res=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{'User-Agent':'ROTA-BR educational simulator route snapshot (github.com/aaronkadima/rotabr)','Accept':'application/json'}});if(!res.ok)throw Error('HTTP '+res.status);return res.json()},name=>console.log('Request',key,name));fs.writeFileSync(dest,JSON.stringify(r));console.log('REAL ROUTE',key,r.provider,r.coords.length,Math.round(r.distance),'m')}catch(e){console.warn('UNAVAILABLE',key,e.message)}
await new Promise(r=>setTimeout(r,1200));}
console.log('Available route files:',fs.readdirSync(dir).join(', '));})().catch(e=>{console.error(e);process.exit(1)});
