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
  results.push({kind:o.kind||"Veículo",gap,leadSpeed,ttc:Number.isFinite(ttc)?ttc:null,level:critical?"critical":warning?"warning":"info"});
 }
 const rank={critical:0,warning:1,info:2};return results.sort((a,b)=>rank[a.level]-rank[b.level]||a.gap-b.gap)[0]||null;
}
// Relative proximity in vehicle axes; on guided routes use signed arc coordinates.
function surroundings(p,objects=[],signal="",laneEnabled=true,steer=0){
 const out={left:null,right:null,rear:null,lane:null};if(!p||![p.x,p.z,p.yaw,p.w,p.l,p.speed].every(Number.isFinite))return out;
 const fx=Math.sin(p.yaw),fz=Math.cos(p.yaw),rank={critical:0,warning:1,info:2};
 function choose(k,v){const prev=out[k];if(!prev||rank[v.level]<rank[prev.level]||rank[v.level]===rank[prev.level]&&v.gap<prev.gap)out[k]=v}
 for(const o of objects){
  if(o.waiting||![o.x,o.z].every(Number.isFinite))continue;
  const dx=o.x-p.x,dz=o.z-p.z,delta=(o.yaw??p.yaw)-p.yaw;
  let along=dx*fx+dz*fz,lat=dx*fz-dz*fx,halfL=(Math.abs(Math.cos(delta))*(o.l||1)+Math.abs(Math.sin(delta))*(o.w||.6))/2,halfW=(Math.abs(Math.sin(delta))*(o.l||1)+Math.abs(Math.cos(delta))*(o.w||.6))/2,vel=(o.speed||0)*Math.cos(delta);
  if(p.road&&o.road&&[p.road.s,p.road.offset,o.road.s,o.road.offset].every(Number.isFinite)){along=o.road.s-p.road.s;lat=o.road.offset-p.road.offset;halfL=(o.l||1)/2;halfW=(o.w||.6)/2;vel=(o.speed||0)*(o.road.dir===-1?-1:1)}
  const sideGap=Math.max(0,Math.abs(lat)-p.w/2-halfW),longGap=Math.max(0,Math.abs(along)-p.l/2-halfL),kind=o.kind||"Veículo";
  if(Math.abs(lat)>.5&&Math.abs(lat)<=6&&sideGap<=3){
   const k=lat<0?"left":"right",intent=signal===(k==="left"?"←":"→")||steer*(k==="left"?-1:1)>.35,occupied=along>=-12-p.l/2-halfL&&along<=3+p.l/2+halfL,closing=vel-p.speed,ttc=along<0&&closing>.2&&vel>=0?longGap/closing:null,approach=!occupied&&along<0&&along>=-65&&ttc!==null&&ttc<=4;
   if(occupied||approach)choose(k,{kind,gap:Math.hypot(sideGap,longGap),level:intent||occupied&&sideGap<.25&&longGap<.5?"critical":"warning",blind:occupied,approach,ttc, intent});
  }
  if(along<0&&along>=-65&&Math.abs(lat)<=p.w/2+halfW+.25&&vel>=0){
   const closing=vel-p.speed,ttc=closing>.1?longGap/closing:null,critical=longGap<=2||ttc!==null&&ttc<=2.5,warning=longGap<=6||ttc!==null&&ttc<=5;
   choose("rear",{kind,gap:longGap,ttc,level:critical?"critical":warning?"warning":"info"});
  }
 }
 if(laneEnabled&&p.road&&Number.isFinite(p.road.offset)&&p.speed>=5){const centers=p.road.centers||[1.8],center=centers.reduce((a,b)=>Math.abs(b-p.road.offset)<Math.abs(a-p.road.offset)?b:a),shift=p.road.offset-center,k=shift<0?"left":"right";if(Math.abs(shift)+p.w/2>=1.8&&signal!==(k==="left"?"←":"→"))out.lane=k}
 return out;
}
function create(){let distance=0,elapsed=0,average=0,alert=null,profile=null,surround=null,remaining=0,eta=null,queued=0;return {reset(carry=false){if(!carry){distance=0;elapsed=0;average=0}alert=null;surround=null;eta=null;remaining=0;queued=0},step(dt,metres){if(!Number.isFinite(dt)||dt<=0)return;elapsed+=dt;distance+=Math.max(0,Math.min(Number.isFinite(metres)?metres:0,200));average=distance/Math.max(1,elapsed)},update(o){alert=front(o.player,o.objects||[]);surround=surroundings(o.player,o.objects||[],o.signal,o.laneEnabled,o.steer);profile=o.profile;remaining=Math.max(0,o.remaining||0);const nearby=(o.traffic||[]).filter(c=>!c.waiting&&c.dir===1&&c.s>=o.s&&c.s-o.s<=300);queued=nearby.filter(c=>c.speed<3).length;const cruise=Math.max(2,Math.min(o.limit/3.6,18)*profile.factor*.8),observed=elapsed>20?clamp(average,2,cruise*1.3):cruise,pace=Math.max(1.5,Math.min(cruise,observed*.65+cruise*.35));eta=o.done?0:Math.ceil(remaining/pace+(o.pickup?20:0)+queued*5);return this.snapshot()},snapshot(){return {distance,elapsed,average,alert,surround,profile,remaining,eta,queued}}}}
function duration(s){if(!Number.isFinite(s))return "—";s=Math.max(0,Math.round(s));const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return (h?h+"h ":"")+m+"min"+(s<60?" "+s%60+"s":"")}
function arrival(seconds,date=new Date()){if(!Number.isFinite(seconds))return "—";const end=new Date(date.getTime()+seconds*1000);return arrivalFormat.format(end)}
// Compare validated routes against local simulated events; proximity does not establish a legal turn or live traffic.
function routeExposure(coords,point){
 if(!Array.isArray(coords)||coords.length<2||!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))return {distance:Infinity,along:0};
 const k=111320*Math.cos(point[0]*Math.PI/180),xy=p=>[(p[1]-point[1])*k,(p[0]-point[0])*111132];let best=Infinity,along=0,total=0,a=xy(coords[0]);
 for(let i=1;i<coords.length;i++){const b=xy(coords[i]),dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);if(L>0){const t=clamp(-(a[0]*dx+a[1]*dz)/(L*L),0,1),d=Math.hypot(a[0]+dx*t,a[1]+dz*t);if(d<best){best=d;along=total+t*L}total+=L}a=b}return {distance:best,along}
}
function compareAlternatives(routes,profile,events=[]){
 const factor=clamp(Number.isFinite(profile?.factor)?profile.factor:1,.25,1),local=events.filter(e=>Array.isArray(e.point)&&e.point.length===2&&e.point.every(Number.isFinite)&&Number.isFinite(e.delay)&&e.delay>0).slice(0,16);
 return routes.map((r,i)=>{const base=r.duration/factor,hits=[];let delay=0;
 for(const e of local){const p=routeExposure(r.coords,e.point),radius=e.kind==="queue"?22:18;if(p.distance>radius)continue;const approach=base*clamp(p.along/Math.max(1,r.distance),0,1),cost=e.kind==="queue"?clamp(e.delay,0,60):clamp(e.delay-approach,0,120);if(cost<=0)continue;delay+=cost;hits.push({kind:e.kind,label:e.label||"Ocorrência simulada",delay:Math.round(cost)})}
 return {...r,originalIndex:i,simulatedDelay:Math.round(delay),simulatedEta:Math.ceil(base+delay),simulatedHits:hits}
 }).sort((a,b)=>a.simulatedEta-b.simulatedEta||a.distance-b.distance||a.originalIndex-b.originalIndex)
}
async function alternatives(c,R,request){const p=[c.a,c.b].map(x=>[x[1],x[0]].join(",")).join(";"),suffix="/route/v1/driving/"+p+"?overview=full&geometries=geojson&steps=true&alternatives=true";let error,last=[];for(const host of ["https://routing.openstreetmap.de/routed-car","https://router.project-osrm.org"]){try{const data=await request(host+suffix),routes=[];for(const r of (data.routes||[]).slice(0,4)){try{const normalized=R.fromOSRM({routes:[r]},c,host);const start=normalized.coords[0];if(Math.hypot((start[0]-c.a[0])*111132,(start[1]-c.a[1])*111320*Math.cos(c.a[0]*Math.PI/180))>25)continue;if(!Number.isFinite(r.duration)||r.duration<=0)continue;const key=normalized.coords.map(p=>p.map(x=>x.toFixed(5)).join(",")).join(";");if(routes.some(x=>x.key===key))continue;routes.push({...normalized,duration:r.duration,key})}catch{}}if(routes.length>1)return routes;if(routes.length)last=routes}catch(e){error=e}}if(last.length)return last;throw Error(error?.message||"Nenhuma rota válida disponível.")}
function navigation(o){const q=o.next,dist=q&&Number.isFinite(q.s)?Math.max(0,q.s-o.s):null,description=String(q?.description||'Siga o percurso'),modifier=String(q?.modifier||'').toLowerCase();let direction='straight';if(q?.kind==='arrive'||/^chegada|pare na zona/i.test(description))direction='arrive';else if(q?.kind==='roundabout'||q?.kind==='rotary'||/^rotatória/i.test(description))direction='roundabout';else if(modifier==='uturn'||/retorno|reincorpore/i.test(description))direction='return';else if(modifier.includes('left')||/esquerda/i.test(description)&&!/direita/i.test(description))direction='left';else if(modifier.includes('right')||/direita/i.test(description)&&!/esquerda/i.test(description))direction='right';
 const status=o.done?'arrived':o.off?'off-route':o.reverse?'wrong-way':'route',key=q?Math.round(q.s)+'|'+description:'continue',symbol={straight:'↑',left:'↰',right:'↱',return:'↶',roundabout:'⟳',arrive:'●'}[direction];return {model:'navigation-v1',key,status,direction,symbol,distance:dist,description,road:q?.name||'',text:status==='off-route'?'Fora do percurso · retorne à pista':status==='wrong-way'?'Sentido contrário ao percurso':status==='arrived'?'Destino alcançado':description}}
function voiceGuide(){let lastKey='',stage='',last=-Infinity;return {reset(){lastKey='';stage='';last=-Infinity},update(n,now,enabled){if(!enabled||!n||!Number.isFinite(now))return null;const d=n.distance,key=n.status==='route'?n.key:n.status,band=n.status!=='route'?n.status:d===null||d>300?null:d<=40?'now':d<=120?'near':'far';if(!band)return null;if(key!==lastKey){stage='';lastKey=key}if(band===stage||now-last<4)return null;const rank={far:1,near:2,now:3};if(rank[band]&&rank[stage]>=rank[band])return null;stage=band;last=now;if(n.status!=='route')return n.text;const metres=Math.max(10,Math.round(d/10)*10);return band==='now'?'Agora, '+n.description.toLowerCase()+(n.road?' · '+n.road:''):'Em '+metres+' metros, '+n.description.toLowerCase()+(n.road?' · '+n.road:'')}}}
/* HUD combines existing sensors; no new hazard detector or automatic control. */
function hud(o={}){const kmh=Number.isFinite(o.speed)?Math.max(0,Math.round(Math.abs(o.speed)*3.6)):0,limit=Number.isFinite(o.limit)&&o.limit>0?Math.round(o.limit):null,n=o.navigation,a=o.alert,s=o.surround||{},overspeed=limit!==null&&kmh>limit;let level='normal',message='',symbol=n?.symbol||'↑',distance=Number.isFinite(n?.distance)?n.distance>=1000?(n.distance/1000).toFixed(1)+' km':Math.round(n.distance)+' m':'—',maneuver=n?.text||'Siga o percurso';
 if(o.aeb?.mode==='braking'||o.aeb?.mode==='hold'){level='critical';message='AEB · FRENAGEM AUTOMÁTICA'}
 else if(a?.level==='critical'||a?.level==='warning'){level=a.level;message=(level==='critical'?'FREIE · ':'ATENÇÃO · ')+(a.kind||'Obstáculo')+(Number.isFinite(a.gap)?' '+Math.round(a.gap)+' m':'')}
 else if(n?.status==='off-route'||n?.status==='wrong-way'){level='warning';message=n.text;symbol='!';distance='—'}
 else if(s.left?.level==='critical'||s.right?.level==='critical'||s.rear?.level==='critical'){level='warning';const side=s.left?.level==='critical'?'left':s.right?.level==='critical'?'right':'rear',v=s[side];message=(side==='rear'?'ATENÇÃO · traseira':v.blind?'PONTO CEGO · ':v.approach?'APROXIMAÇÃO · ':'ATENÇÃO · ')+(side==='left'?'esquerda':side==='right'?'direita':'')}
 else if(o.lka?.mode==='correcting'){level='warning';message='LKA · CORREÇÃO DE FAIXA'}
 else if(s.lane){level='warning';message='Verifique a faixa · '+(s.lane==='left'?'esquerda':'direita')}
 else if(overspeed){level='warning';message='Acima do limite'}
 if(n?.status==='arrived'){symbol='●';distance='—'}
 return {model:'hud-v1',kmh,limit,overspeed,symbol,distance,maneuver,level,message,night:!!o.night}}
/* ACC is a simulated longitudinal controller, independent of the emergency alert. */
function adaptiveCruise(o={}){
 const speed=Math.max(0,Number(o.speed)||0),set=Math.max(0,Number(o.setSpeed)||0),limit=Number.isFinite(o.limit)&&o.limit>0?o.limit/3.6:set,headway=clamp(Number(o.headway)||2,1.5,2.5),desiredGap=4+headway*speed,lead=o.lead&&Number.isFinite(o.lead.gap)&&Number.isFinite(o.lead.leadSpeed)?o.lead:null;
 let target=Math.min(set,limit),mode='cruise';if(lead){const follow=clamp(lead.leadSpeed+(lead.gap-desiredGap)*.35,0,target);if(follow<target){target=follow;mode='follow'}if(lead.gap<=4||lead.leadSpeed<0){target=0;mode='follow'}}
 const error=target-speed,hold=target<.2&&speed<.25,throttle=error>.35?clamp(error*.32,.08,1):0,brake=hold?1:error<-.4?clamp(-error*.30,.08,1):0;
 return {model:'acc-v1',target,mode,desiredGap,gap:lead?.gap??null,throttle,brake};
}
/* Simulated AEB: conservative longitudinal demand from the existing front radar. */
function emergencyBrake(o={}){
 const speed=Math.max(0,Number(o.speed)||0),age=Number(o.age),lead=o.lead,available=!!o.enabled&&!!o.eligible&&Number.isFinite(age)&&age>=0&&age<=.6;
 const result={model:'aeb-v1',mode:!o.enabled?'off':available?'ready':'unavailable',brake:0,gap:null,ttc:null,required:null,threshold:null};
 if(!available||!lead||!Number.isFinite(lead.gap)||!Number.isFinite(lead.leadSpeed))return result;
 const closing=Math.max(0,speed-lead.leadSpeed),gap=Math.max(0,lead.gap-closing*age),ttc=closing>.1?gap/closing:null;
 const decel=clamp(Number(o.decel)||3,.8,8),required=closing*closing/(2*Math.max(.25,gap-2)),threshold=2+closing*.35+closing*closing/(2*decel);
 Object.assign(result,{gap,ttc,required,threshold});
 if(o.previousActive&&speed<.35&&gap<3&&lead.leadSpeed<.35){result.mode='hold';result.brake=1}
 else if(speed>=.35&&closing>.2&&(gap<=threshold||ttc!==null&&ttc<=1.2)){result.mode='braking';result.brake=1}
 else if(speed>=.35&&closing>.2&&(gap<=threshold+closing*.8||ttc!==null&&ttc<=3)){result.mode='warning'}
 return result;
}
/* Lane keeping on marked, simulated lanes; driver steering has priority. */
function laneKeep(o={}){
 const offset=o.offset,width=o.width,speed=o.speed,centers=(o.centers||[]).filter(Number.isFinite),manual=Math.abs(Number(o.steer)||0)>.05||!!o.signal;
 const out={model:'lka-v1',mode:!o.enabled?'off':'unavailable',center:null,error:null,clearance:null,command:0};
 if(!o.enabled||!o.eligible||![offset,width,speed].every(Number.isFinite)||width<=0||speed<5||!centers.length)return out;
 const center=centers.reduce((a,b)=>Math.abs(offset-b)<Math.abs(offset-a)?b:a),error=offset-center,clearance=1.8-width/2-Math.abs(error);
 Object.assign(out,{center,error,clearance,mode:manual?'override':'ready'});
 if(manual||Math.abs(error)>1.8)return out;
 const velocity=Number(o.lateralVelocity)||0,predicted=error+velocity*.35,margin=Math.max(.12,1.8-width/2-.25);
 if(Math.abs(error)<.08&&Math.abs(velocity)<.12)return out;
 if(Math.abs(error)>=margin||Math.abs(predicted)>=margin){
  const command=clamp(-.70*error-.28*velocity,-.42,.42);
  if(Math.abs(command)>.025){out.mode='correcting';out.command=command}
 }
 return out;
}
/* Low-speed surround view in the vehicle's local metric coordinates. */
function parking(p,objects=[],steer=0){
 const out={model:'parking-v1',sensors:{front:null,rear:null,left:null,right:null},objects:[],nearest:null,level:'clear',width:1.8,length:4,steer:0};
 if(!p||![p.x,p.z,p.yaw,p.w,p.l].every(Number.isFinite)||p.w<=0||p.l<=0)return out;
 out.width=p.w;out.length=p.l;out.steer=clamp(Number(steer)||0,-1,1);
 const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw);
 for(const o of objects){
  if(o.waiting||![o.x,o.z].every(Number.isFinite))continue;
  const dx=o.x-p.x,dz=o.z-p.z,x=dx*cos-dz*sin,y=dx*sin+dz*cos,angle=(Number.isFinite(o.yaw)?o.yaw:p.yaw)-p.yaw,w=Number.isFinite(o.w)&&o.w>0?o.w:1,l=Number.isFinite(o.l)&&o.l>0?o.l:1;
  const hx=(Math.abs(Math.cos(angle))*w+Math.abs(Math.sin(angle))*l)/2,hy=(Math.abs(Math.cos(angle))*l+Math.abs(Math.sin(angle))*w)/2;
  const gx=Math.max(0,Math.abs(x)-hx-p.w/2),gy=Math.max(0,Math.abs(y)-hy-p.l/2),gap=Math.hypot(gx,gy);
  if(Math.abs(x)>12+hx||Math.abs(y)>12+hy)continue;
  out.objects.push({x,y,w,l,angle:angle*180/Math.PI,gap});
  if(gap>3)continue;
  const sideX=x<0?'left':'right',sideY=y<0?'rear':'front',side=gx>gy?sideX:gy>gx?sideY:Math.abs(x)/p.w>Math.abs(y)/p.l?sideX:sideY;
  if(out.sensors[side]===null||gap<out.sensors[side])out.sensors[side]=gap;
  if(out.nearest===null||gap<out.nearest)out.nearest=gap;
 }
 out.objects.sort((a,b)=>a.gap-b.gap);out.objects=out.objects.slice(0,24);
 out.level=out.nearest===null?'clear':out.nearest<=.45?'critical':out.nearest<=1.2?'warning':'info';
 return out;
}
function parkingMarkup(v){
 const scale=6,fmt=n=>Number(n).toFixed(2),x=a=>100+a*scale,y=a=>100-a*scale;
 const rect=(a,b,w,l,angle,fill)=>'<rect x="'+fmt(x(a)-w*scale/2)+'" y="'+fmt(y(b)-l*scale/2)+'" width="'+fmt(w*scale)+'" height="'+fmt(l*scale)+'" rx="3" transform="rotate('+fmt(angle)+' '+fmt(x(a))+' '+fmt(y(b))+')" fill="'+fill+'" stroke="#c8d7db" stroke-width=".7"/>';
 const W=v.width*scale/2,L=v.length*scale/2,colors={clear:'#4a8d79',info:'#89c9b2',warning:'#ffc65b',critical:'#ff5b53'};
 let m='<rect width="200" height="200" rx="10" fill="#12252d"/><path d="M0 100H200 M100 0V200" stroke="#314852" stroke-dasharray="4 5"/>';
 for(const [key,a,b,c,d] of [['front',100-W,100-L-6,100+W,100-L-6],['rear',100-W,100+L+6,100+W,100+L+6],['left',100-W-6,100-L,100-W-6,100+L],['right',100+W+6,100-L,100+W+6,100+L]]){const n=v.sensors[key],level=n===null?'clear':n<=.45?'critical':n<=1.2?'warning':'info';m+='<path d="M'+fmt(a)+' '+fmt(b)+'L'+fmt(c)+' '+fmt(d)+'" stroke="'+colors[level]+'" stroke-width="4" stroke-linecap="round"/>'}
 for(const o of v.objects)m+=rect(o.x,o.y,o.w,o.l,o.angle,o.gap<=.45?'#a83b37':o.gap<=1.2?'#ba853c':'#536b78');
 for(const dx of [-W,W])m+='<path d="M'+fmt(100+dx)+' '+fmt(100+L+10)+' Q'+fmt(100+dx-v.steer*10)+' 155 '+fmt(100+dx-v.steer*24)+' 182" fill="none" stroke="#8bc9b3" stroke-width="1.5" stroke-dasharray="4 3"/>';
 return m+rect(0,0,v.width,v.length,0,'#357c91')+'<path d="M94 94L100 87 106 94" stroke="#fff" fill="none" stroke-width="2"/>';
}
/* Single arbitration point for longitudinal and lateral simulated assistance. */
function coordinateADAS(o={}){
 const manual=o.manual||{},acc=o.acc,lka=o.lka,aeb=o.aeb,s=o.surround||{},fresh=!!o.fresh;
 const steer=clamp(Number(manual.steer)||0,-1,1),reverse=!!manual.reverse,manualLong=!!manual.throttle||!!manual.brake||reverse,manualLat=Math.abs(steer)>.05||!!manual.signal;
 const emergency=!!(fresh&&!reverse&&aeb?.brake>0),cruise=!!(fresh&&!manualLong&&!emergency&&acc),correction=clamp(Number(lka?.command)||0,-.42,.42),side=correction<0?'left':'right',blocked=!!(correction&&fresh&&s[side]&&(s[side].blind||s[side].approach||s[side].level==='critical'));
 const lateral=!!(fresh&&!reverse&&!manualLat&&!emergency&&!blocked&&lka?.mode==='correcting'&&correction);
 const throttleDemand=emergency?0:cruise?clamp(acc.throttle||0,0,1):manual.throttle&&!manual.brake?1:0,brakeDemand=emergency?1:cruise?clamp(acc.brake||0,0,1):manual.brake?1:0;
 return {model:'adas-v1',longitudinal:emergency?'aeb':cruise?'acc':'manual',lateral:lateral?'lka':'manual',throttle:throttleDemand>0&&brakeDemand===0,brake:brakeDemand>0,reverse:reverse&&!emergency,steer:lateral?correction:steer,throttleDemand:brakeDemand>0?0:throttleDemand,brakeDemand,cancelACC:!!acc&&(emergency||manualLong||!fresh),lkaBlocked:blocked&&lka?.mode==='correcting',fresh};
}
function adasPriority(o={}){
 const s=o.surround||{},a=o.alert,park=o.parking,side=['left','right','rear'].find(k=>s[k]?.level==='critical');
 if(o.control?.longitudinal==='aeb')return {source:'aeb',level:'critical',text:'AEB · frenagem automática',pan:0};
 if(a?.level==='critical')return {source:'front',level:'critical',text:'Radar frontal · freie',pan:0};
 if(side)return {source:'surround',level:'critical',text:'Risco '+({left:'à esquerda',right:'à direita',rear:'na traseira'}[side]),pan:side==='left'?-.85:side==='right'?.85:0};
 if(park?.visible&&park.level==='critical')return {source:'parking',level:'critical',text:'Estacionamento · obstáculo próximo',pan:0};
 if(a?.level==='warning')return {source:'front',level:'warning',text:'Radar frontal · atenção',pan:0};
 if(o.control?.lkaBlocked)return {source:'lka',level:'warning',text:'LKA · correção bloqueada por veículo lateral',pan:0};
 if(o.control?.lateral==='lka')return {source:'lka',level:'warning',text:'LKA · correção lateral',pan:0};
 if(park?.visible&&park.level==='warning')return {source:'parking',level:'warning',text:'Estacionamento · atenção',pan:0};
 if(park?.visible&&park.level==='info')return {source:'parking',level:'info',text:'Estacionamento · proximidade',pan:0};
 if(o.control?.longitudinal==='acc')return {source:'acc',level:'info',text:'ACC · controle longitudinal',pan:0};
 return {source:'none',level:'clear',text:'ADAS · monitoramento',pan:0};
}
const WEATHER_PRESETS={clear:{temperature_2m:26,precipitation:0,weather_code:0,cloud_cover:15,wind_speed_10m:8},rain:{temperature_2m:23,precipitation:2,weather_code:63,cloud_cover:90,wind_speed_10m:18},storm:{temperature_2m:21,precipitation:12,weather_code:95,cloud_cover:100,wind_speed_10m:40},fog:{temperature_2m:17,precipitation:0,weather_code:45,cloud_cover:85,wind_speed_10m:4}};
function weatherModel(w,source='Open-Meteo'){
 if(!w||!['temperature_2m','precipitation','weather_code','cloud_cover','wind_speed_10m'].every(k=>Number.isFinite(w[k]))||w.precipitation<0||w.wind_speed_10m<0)throw Error('Meteorologia incompleta');
 const code=w.weather_code,cloud=clamp(w.cloud_cover/100,0,1),storm=code>=95&&code<=99,fog=code===45||code===48,rain=w.precipitation>0||code>=51&&code<=99,rate=w.precipitation,wet=rain?clamp(.25+Math.sqrt(rate)*.17+(storm?.2:0),.25,1):0;
 return {source,kind:storm?'storm':fog?'fog':rain?'rain':cloud>.7?'cloudy':'clear',label:storm?'Tempestade':fog?'Neblina':rain?'Chuva':cloud>.7?'Nublado':'Tempo seco',temperature:w.temperature_2m,wind:w.wind_speed_10m,cloud,wet,rain:rain?clamp(.18+Math.sqrt(rate)*.17,.18,.85):0,visibility:fog?180:storm?350:rain?Math.max(500,2500-rate*100):5000,day:w.is_day!==0,stamp:typeof w.time==='string'?w.time:''};
}
function weatherPreset(mode,day=true){return weatherModel({...WEATHER_PRESETS[mode]||WEATHER_PRESETS.clear,is_day:day?1:0},'Cenário simulado')}
function weatherTransition(state,target,dt){dt=clamp(Number(dt)||0,0,1);const approach=(a,b,tau)=>a+(b-a)*(1-Math.exp(-dt/tau));return {wet:approach(state.wet,target.wet,target.wet>state.wet?12:65),rain:approach(state.rain,target.rain,3),visibility:approach(state.visibility,target.visibility,5),cloud:approach(state.cloud,target.cloud,8)}}
/* Approximate astronomical solar position using UTC, latitude and longitude. */
function solarPosition(date,lat,lon){
 const d=new Date(date),rad=Math.PI/180;if(!Number.isFinite(d.getTime())||!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180)throw Error('Posição solar inválida');
 const day=(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())-Date.UTC(d.getUTCFullYear(),0,1))/86400000+1,h=d.getUTCHours()+d.getUTCMinutes()/60+d.getUTCSeconds()/3600,g=2*Math.PI/365*(day-1+(h-12)/24);
 const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g)),dec=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g),ha=((h*60+eq+4*lon)/4-180)*rad,L=lat*rad;
 const east=-Math.cos(dec)*Math.sin(ha),north=Math.cos(L)*Math.sin(dec)-Math.sin(L)*Math.cos(dec)*Math.cos(ha),up=clamp(Math.sin(L)*Math.sin(dec)+Math.cos(L)*Math.cos(dec)*Math.cos(ha),-1,1),alt=Math.asin(up)/rad,az=(Math.atan2(east,north)/rad+360)%360,daylight=clamp((alt+8)/23,0,1);
 return {altitude:alt,azimuth:az,east,north,up,daylight,phase:alt< -6?'Noite':alt<0?(east>=0?'Amanhecer':'Anoitecer'):alt<12?(east>=0?'Manhã':'Entardecer'):'Dia'};
}
function solarClock(base,elapsed,mode='real',lon=0){const d=new Date(base);if(mode==='real')return d;if(mode==='cycle')return new Date(d.getTime()+Math.max(0,elapsed||0)*119000);const hours={dawn:6,day:12,dusk:18,night:0};if(!(mode in hours))return d;d.setUTCHours(0,0,0,0);return new Date(d.getTime()+(hours[mode]-lon/15)*3600000)}
function autoHeadlights(mode,solar,weather,tunnel=false){return mode==='on'||mode==='auto'&&(!!tunnel||!solar||solar.altitude<8||(weather?.visibility??5000)<1000||(weather?.rain??0)>.25)}
const api={routeExposure,compareAlternatives,solarPosition,solarClock,autoHeadlights,weatherModel,weatherPreset,weatherTransition,coordinateADAS,adasPriority,parking,parkingMarkup,laneKeep,emergencyBrake,adaptiveCruise,hud,navigation,voiceGuide,trafficProfile,cruiseFactor,clock,front,surroundings,create,duration,arrival,alternatives};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaDriver=api;
})(typeof window!=="undefined"?window:globalThis);