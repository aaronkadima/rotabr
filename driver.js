/* Driver information and simulated traffic, independent of automatic braking. */
(function(root){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function trafficProfile(hour,weekday,urban=true,mode="auto"){const peak=mode==="peak"||mode==="auto"&&weekday>=1&&weekday<=5&&(hour>=7&&hour<10||hour>=17&&hour<20);return {peak, factor:peak?(urban?.48:.72):1,density:peak?(urban?1.65:1.25):1,label:peak?"Pico simulado":"Trânsito normal simulado"}}
const clockFormat=new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}),arrivalFormat=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
function clock(date=new Date()){const parts=clockFormat.formatToParts(date),get=k=>parts.find(p=>p.type===k)?.value;return {hour:Number(get("hour")),weekday:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(get("weekday")),time:get("hour")+":"+get("minute")}}
function cruiseFactor(profile,s,length,dir=1){if(!profile?.peak)return 1;const at=Math.min(length*.70,Math.max(180,length*.28)),width=Math.min(160,length*.12);return profile.factor*(Math.abs(s-at)<width&&dir===1?.38:1)}
function front(p,objects){
 if(!p||![p.x,p.z,p.yaw,p.w,p.l,p.speed].every(Number.isFinite))return null;
 const fx=Math.sin(p.yaw),fz=Math.cos(p.yaw),results=[];
 for(const o of objects){
  if(o.waiting||!Number.isFinite(o.x)||!Number.isFinite(o.z))continue;
  const delta=(o.yaw??p.yaw)-p.yaw,dx=o.x-p.x,dz=o.z-p.z;
  let along=dx*fx+dz*fz,side=Math.abs(dx*fz-dz*fx),extent=Math.abs(Math.cos(delta))*(o.l||1)/2+Math.abs(Math.sin(delta))*(o.w||.6)/2,wide=Math.abs(Math.sin(delta))*(o.l||1)/2+Math.abs(Math.cos(delta))*(o.w||.6)/2,leadSpeed=(o.speed||0)*Math.cos(delta);
  // Guided driving follows the road arc, not a tangent extending past bends.
  if(p.road&&o.road&&[p.road.s,p.road.offset,o.road.s,o.road.offset].every(Number.isFinite)){
   along=o.road.s-p.road.s;side=Math.abs(o.road.offset-p.road.offset);extent=(o.l||1)/2;wide=(o.w||.6)/2;leadSpeed=(o.speed||0)*(o.road.dir===-1?-1:1);
  }
  if(along<=0||along>120||side>p.w/2+wide+.40)continue;
  const gap=Math.max(0,along-p.l/2-extent),closing=Math.max(0,p.speed-leadSpeed),ttc=closing>.1?gap/closing:Infinity,critical=gap<=Math.max(5,p.speed*.75)||ttc<=2.5,warning=gap<=Math.max(18,p.speed*1.6)||ttc<=5;
  results.push({kind:o.kind||"Veículo",gap,ttc:Number.isFinite(ttc)?ttc:null,level:critical?"critical":warning?"warning":"info"});
 }
 const rank={critical:0,warning:1,info:2};return results.sort((a,b)=>rank[a.level]-rank[b.level]||a.gap-b.gap)[0]||null;
}
function create(){let distance=0,elapsed=0,average=0,alert=null,profile=null,remaining=0,eta=null,queued=0;return {reset(carry=false){if(!carry){distance=0;elapsed=0;average=0}alert=null;eta=null;remaining=0;queued=0},step(dt,metres){if(!Number.isFinite(dt)||dt<=0)return;elapsed+=dt;distance+=Math.max(0,Math.min(Number.isFinite(metres)?metres:0,200));average=distance/Math.max(1,elapsed)},update(o){alert=front(o.player,o.objects||[]);profile=o.profile;remaining=Math.max(0,o.remaining||0);const nearby=(o.traffic||[]).filter(c=>!c.waiting&&c.dir===1&&c.s>=o.s&&c.s-o.s<=300);queued=nearby.filter(c=>c.speed<3).length;const cruise=Math.max(2,Math.min(o.limit/3.6,18)*profile.factor*.8),observed=elapsed>20?clamp(average,2,cruise*1.3):cruise,pace=Math.max(1.5,Math.min(cruise,observed*.65+cruise*.35));eta=o.done?0:Math.ceil(remaining/pace+(o.pickup?20:0)+queued*5);return this.snapshot()},snapshot(){return {distance,elapsed,average,alert,profile,remaining,eta,queued}}}}
function duration(s){if(!Number.isFinite(s))return "—";s=Math.max(0,Math.round(s));const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return (h?h+"h ":"")+m+"min"+(s<60?" "+s%60+"s":"")}
function arrival(seconds,date=new Date()){if(!Number.isFinite(seconds))return "—";const end=new Date(date.getTime()+seconds*1000);return arrivalFormat.format(end)}
async function alternatives(c,R,request){const p=[c.a,c.b].map(x=>[x[1],x[0]].join(",")).join(";"),suffix="/route/v1/driving/"+p+"?overview=full&geometries=geojson&steps=true&alternatives=true";let error,last=[];for(const host of ["https://routing.openstreetmap.de/routed-car","https://router.project-osrm.org"]){try{const data=await request(host+suffix),routes=[];for(const r of (data.routes||[]).slice(0,4)){try{const normalized=R.fromOSRM({routes:[r]},c,host);if(root.RotaCustom&&root.RotaCustom.meters(normalized.coords[0],c.a)>100)continue;if(!Number.isFinite(r.duration)||r.duration<=0)continue;const key=normalized.coords.map(p=>p.map(x=>x.toFixed(5)).join(",")).join(";");if(routes.some(x=>x.key===key))continue;routes.push({...normalized,duration:r.duration,key})}catch{}}if(routes.length>1)return routes;if(routes.length)last=routes}catch(e){error=e}}if(last.length)return last;throw Error(error?.message||"Nenhuma rota válida disponível.")}
const api={trafficProfile,cruiseFactor,clock,front,create,duration,arrival,alternatives};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaDriver=api;
})(typeof window!=="undefined"?window:globalThis);