/* ROTA BR 0.7: pure metric road and lane dynamics. */
(function(root){
"use strict";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
function smooth(input,step=2.5){
 let pts=[];for(const p of input){if(Number.isFinite(p.x)&&Number.isFinite(p.z)&&(!pts.length||dist(pts[pts.length-1],p)>.25))pts.push({x:p.x,z:p.z})}
 if(pts.length<2)throw Error("Traçado insuficiente");
 // Remove small cartographic zigzags, preserving junctions and endpoints within 1.2 m.
 const keep=new Set([0,pts.length-1]),stack=[[0,pts.length-1]];
 while(stack.length){let [a,b]=stack.pop();const A=pts[a],B=pts[b],dx=B.x-A.x,dz=B.z-A.z,den=dx*dx+dz*dz;let best=1.2,index=-1;for(let i=a+1;i<b;i++){const p=pts[i],t=clamp(((p.x-A.x)*dx+(p.z-A.z)*dz)/(den||1),0,1),d=Math.hypot(p.x-A.x-dx*t,p.z-A.z-dz*t);if(d>best){best=d;index=i}}if(index>=0){keep.add(index);stack.push([a,index],[index,b])}}
 pts=pts.filter((_,i)=>keep.has(i));
 const out=[pts[0]];let last=pts[0];
 function append(p){if(dist(last,p)<1e-5)return;out.push(p);last=p}
 function line(p){const a=last,n=Math.max(1,Math.ceil(dist(a,p)/step));for(let i=1;i<=n;i++)append(lerp(a,p,i/n))}
 for(let i=1;i<pts.length-1;i++){
  const a=pts[i-1],b=pts[i],c=pts[i+1],ab=dist(a,b),bc=dist(b,c);
  const ux=(b.x-a.x)/ab,uz=(b.z-a.z)/ab,vx=(c.x-b.x)/bc,vz=(c.z-b.z)/bc;
  const turn=Math.acos(clamp(ux*vx+uz*vz,-1,1));if(turn<.025){line(b);continue}
  // Bounded quadratic fillet: stays within adjacent segments, no spline overshoot.
  const cut=Math.min(ab*.44,bc*.44,Math.max(5,18*Math.tan(Math.min(turn,2.8)/2)),42);
  const p={x:b.x-ux*cut,z:b.z-uz*cut},q={x:b.x+vx*cut,z:b.z+vz*cut};line(p);
  const n=Math.max(4,Math.ceil(cut*2/step),Math.ceil(turn/.12));for(let j=1;j<=n;j++){const t=j/n,u=1-t;append({x:u*u*p.x+2*u*t*b.x+t*t*q.x,z:u*u*p.z+2*u*t*b.z+t*t*q.z})}
 }
 line(pts[pts.length-1]);
 let s=0;return out.map((p,i)=>{if(i)s+=dist(out[i-1],p);const a=out[Math.max(0,i-1)],b=out[Math.min(out.length-1,i+1)],d=dist(a,b)||1;return {...p,s,tx:(b.x-a.x)/d,tz:(b.z-a.z)/d}})
}
function wrapAngle(a){return Math.atan2(Math.sin(a),Math.cos(a))}
function laneLimit(curvature,grip=1){return Math.sqrt(2.6*Math.max(.3,grip)/Math.max(.0008,Math.abs(curvature)))}
function safeGap(v){return 3+Math.max(0,v)*1.35}
// Anticipate signed road controls. Each car owns its stop/amber memory.
function trafficControl(c,events,dt,grip=1){
 const records={...(c.controlRecords||{})};let cap=Infinity,target=Infinity,reason="cruise";const brake=3.5*clamp(grip,.3,1),speed=Math.max(0,c.speed);
 function constrain(v,why){if(v<target){target=v;reason=why}}
 function stop(g,why){if(g<cap){cap=Math.max(0,g);reason=why}}
 for(const e of events||[]){
  if(e.dir!==c.dir||e.enforce===false||!Number.isFinite(e.s))continue;
  const d=(e.s-c.s)*c.dir,g=d-c.l/2-1;
  if(d< -c.l-5){delete records[e.id];continue}if(d>180)continue;
  if(e.kind==="speed"&&d>=0&&Number.isFinite(e.value)){const v=Math.max(0,e.value/3.6);constrain(Math.sqrt(v*v+2*brake*Math.max(0,d-3)),"speed-limit")}
  if(e.kind==="yield"&&d>=-c.l/2){constrain(Math.sqrt(4.5**2+2*brake*Math.max(0,g)),"yield")}
  if(e.kind==="stop"&&d>=0){
   const r={...(records[e.id]||{dwell:0,done:false})};
   if(!r.done&&g<=2&&g>=-.5&&speed<=.25)r.dwell+=dt;
   if(r.dwell>=1)r.done=true;
   records[e.id]=r;if(!r.done)stop(g,"stop-sign");
  }
  if(e.kind==="signal"&&d>=0){
   const r={...(records[e.id]||{})};
   if(e.phase==="amber"&&r.amberStop===undefined)r.amberStop=g>=speed*speed/(2*brake)+speed*.5;
   if(e.phase!=="amber")delete r.amberStop;
   records[e.id]=r;
   if(e.phase==="red"||e.phase==="amber"&&r.amberStop)stop(g,e.phase==="red"?"red-light":"amber-light");
  }
 }
 return {cap,target,reason,records};
}
// Four-lane exercise only: reserve both lanes while a lane change is in progress.
function occupied(c){return c.maneuver?[c.lane,c.maneuver.target]:[c.lane]}
const RAMPS={entryStart:140,entryEnd:480,exitStart:800,exitEnd:1150,aux:9,main:5.4};
function laneChangePlan(cars,player,length,dt,curvature,grip=1,ramps=false,network=false){
 const work=cars.map(c=>({...c,maneuver:c.maneuver?{...c.maneuver}:null,offset:c.offset??c.lane,signal:"",changeCooldown:Math.max(0,(c.changeCooldown||0)-dt),passes:c.passes||0}));
 function available(c,target){
  const candidates=work.filter(o=>o.id!==c.id&&!o.waiting&&o.dir===c.dir&&occupied(o).includes(target));
  if(player&&Math.abs(player.offset-target)<(player.w+c.w)/2+.8)candidates.push({...player,speed:Math.max(0,(player.speed||0)*c.dir)});
  return candidates.every(o=>{const d=(o.s-c.s)*c.dir,gap=Math.abs(d)-(c.l+o.l)/2,other=Math.max(0,o.speed||0),v=Math.max(0,c.speed);
   return d>0?gap>Math.max(8,v*1.4)+Math.max(0,v-other)*3.8:gap>Math.max(8,other*1.4)+Math.max(0,other-v)*3.8;
  });
 }
 for(const c of work){
  if(c.waiting){c.maneuver=null;c.offset=c.lane;continue}
  if(network&&typeof network==='object'&&network.toll&&!c.branchId&&Math.abs(c.s-network.toll.s)<network.toll.approach+65&&!c.maneuver)continue;
  if(c.maneuver){
   const m=c.maneuver;c.signal=Math.abs(m.target)<Math.abs(c.lane)?"←":"→";
   if(m.age<.8&&!available(c,m.target)){c.maneuver=null;c.signal="";c.offset=c.lane;c.changeCooldown=2;continue}
   // Preserve the reservation during the entire lateral transition.
   m.age+=dt;const t=clamp((m.age-.8)/3,0,1),e=t*t*(3-2*t);c.offset=c.lane+(m.target-c.lane)*e;
   if(t>=1){if(Math.abs(m.target)<Math.abs(c.lane))c.passes++;c.lane=m.target;c.offset=c.lane;c.maneuver=null;c.signal="";c.changeCooldown=4}
   continue;
  }
  if(network&&c.dir===1&&c.branchId){const ret=returnSpec(c.branchId);if(c.lane===33)continue;if(c.lane===9&&c.s>=ret.join-1.05&&grip>=.55&&available(c,5.4)){c.maneuver={target:5.4,age:0};c.signal="←"}continue}
  if(network&&c.dir===1&&['A','B'].includes(c.routeChoice)){const b=branchSpec(c.routeChoice);if(c.s>=b.start-100&&c.s<b.commit){if(c.lane===9)continue;if(c.lane===5.4&&c.s>=b.start+5&&c.s<b.commit-70&&grip>=.55&&available(c,9)){c.maneuver={target:9,age:0};c.signal="→"}else if(c.lane===1.8&&c.s<b.commit-100&&available(c,5.4)){c.maneuver={target:5.4,age:0};c.signal="→"}continue}}
  if(network&&typeof network==='object'&&c.dir===1&&!c.branchId){const e=(network.works||[]).find(e=>e.lanes.length===1&&e.lanes.includes(c.lane)&&c.s>=e.s-100&&c.s<e.s);if(e){const target=1.8;if(c.speed<18&&available(c,target)){c.maneuver={target,age:.8};c.signal='←'}continue}if((network.works||[]).some(e=>e.lanes.length===1&&c.s>=e.s-100&&c.s<=e.end+25))continue}
  if(ramps&&c.dir===1&&c.lane===RAMPS.aux){if(c.rampRole==="entry"&&c.s>=RAMPS.entryStart+35&&c.s<RAMPS.entryEnd-18&&grip>=.55&&available(c,RAMPS.main)){c.maneuver={target:RAMPS.main,age:0};c.signal="←"}continue}
  if(ramps&&c.rampRole==="exit"&&c.dir===1&&c.s>=RAMPS.exitStart-60&&c.s<RAMPS.exitEnd){if(c.lane===RAMPS.main&&c.s>=RAMPS.exitStart+15&&c.s<RAMPS.exitEnd-120&&grip>=.55&&available(c,RAMPS.aux)){c.maneuver={target:RAMPS.aux,age:0};c.signal="→"}else if(c.lane===1.8&&c.s<RAMPS.exitEnd-160&&available(c,RAMPS.main)){c.maneuver={target:RAMPS.main,age:0};c.signal="→"}continue}
  if(c.changeCooldown>0||c.speed<4||grip<.55||c.s<65||length-c.s<85||[0,30,65].some(d=>Math.abs(curvature(clamp(c.s+c.dir*d,0,length)))>.012))continue;
  const outer=c.dir*5.4,inner=c.dir*1.8;if(c.lane!==outer&&c.lane!==inner)continue;
  const ahead=work.filter(o=>o.id!==c.id&&!o.waiting&&o.dir===c.dir&&occupied(o).includes(c.lane)&&(o.s-c.s)*c.dir>0).sort((a,b)=>(a.s-b.s)*c.dir)[0];
  const blocker=ahead&&(ahead.s-c.s)*c.dir-(ahead.l+c.l)/2<Math.max(35,c.speed*3)&&c.cruise-ahead.speed>2;
  const target=c.lane===outer?(blocker?inner:null):outer;
  if(target!==null&&available(c,target)){
   // Return to the right only if the next vehicle is not immediately slower.
   if(target===outer&&work.some(o=>o.id!==c.id&&!o.waiting&&o.dir===c.dir&&occupied(o).includes(outer)&&(o.s-c.s)*c.dir>0&&(o.s-c.s)*c.dir<Math.max(45,c.speed*4)&&o.speed+2<c.cruise))continue;
   c.maneuver={target,age:0};c.signal=target===inner?"←":"→";
  }
 }
 return work;
}
function trafficPlan(cars,player,length,dt,curvature,grip=1,barriers=[],events=[],options={}){
 if(options.network)cars=prepareNetworkTraffic(cars,player,options.network);
 if(options.laneChanges)cars=laneChangePlan(cars,player,length,dt,curvature,grip,!!options.ramps,options.network||false);
 // Snapshot and process front-to-back separately in each direction.
 const updates=[];for(const offset of new Set(cars.map(c=>c.lane))){
 const dir=Math.sign(offset)||1,lane=cars.filter(c=>c.lane===offset&&!c.waiting).sort((a,b)=>dir*(b.s-a.s));let ahead=null;
 for(const c of lane){
  const speed=Math.max(0,c.speed),control=trafficControl(c,events,dt,grip),target=Math.min(c.cruise,control.target,...[0,8,18,32].map(d=>laneLimit(curvature(clamp(c.s+dir*d,0,length)),grip)));
  let cap=control.cap,rampTarget=Infinity;
  if(options.network&&c.branchId){const ret=returnSpec(c.branchId);rampTarget=14;if(c.lane===33){cap=Math.min(cap,Math.max(0,ret.join-c.s));}else if(c.lane===9){rampTarget=Math.min(14,Math.sqrt(Math.max(0,2*2.5*(ret.end-1-c.s))));cap=Math.min(cap,Math.max(0,ret.end-1-c.s))}}
  if(options.ramps&&c.lane===RAMPS.aux&&c.dir===1){if(c.rampRole==='entry'){cap=Math.min(cap,Math.max(0,RAMPS.entryEnd-25-c.s));rampTarget=18}else if(c.rampRole==='exit'){rampTarget=Math.max(4,Math.min(14,Math.sqrt(16+2*2.5*Math.max(0,RAMPS.exitEnd-20-c.s))));}}
  if(ahead)cap=Math.min(cap,(ahead.s-c.s)*dir-(ahead.l+c.l)/2-2.5);
  if(options.laneChanges)for(const o of cars){if(o.id===c.id||o.waiting||o.dir!==dir||o.lane===c.lane||!occupied(o).some(k=>occupied(c).includes(k)))continue;const d=(o.s-c.s)*dir;if(d>0)cap=Math.min(cap,d-(o.l+c.l)/2-2.5)}
  let playerGap=Infinity;
  if(player&&((c.lane!==33&&occupied(c).some(k=>Math.abs(player.offset-k)<(player.w+c.w)/2+.2))||Math.abs(player.offset-(c.offset??c.lane))<(player.w+c.w)/2+.2)){let g=(player.s-c.s)*dir-(player.l+c.l)/2-2.5;if(g>=-(player.l+c.l)/2)playerGap=g}
  cap=Math.min(cap,playerGap);for(const b of barriers){const d=(b.s-c.s)*dir;if(b.dir===dir&&d>=0&&(b.carId==null||b.carId===c.id))cap=Math.min(cap,Math.max(0,d-c.l/2-1));}
  let desired=Math.min(target,rampTarget);if(Number.isFinite(cap))desired=Math.min(desired,Math.max(0,(cap-1)/1.35),Math.sqrt(Math.max(0,2*3.5*cap)));
  let next=clamp(desired,speed-5*clamp(grip,.3,1)*dt,speed+1.6*dt);let travel=Math.min(next*dt,Math.max(0,cap));next=dt>0?travel/dt:0;
  let s=c.s+dir*travel,waiting=s>length-8||s<8||options.ramps&&c.rampRole==='exit'&&c.lane===RAMPS.aux&&s>=RAMPS.exitEnd-8;if(waiting)s=clamp(s,8,length-8);
  const u={...c,s,speed:next,waiting,braking:next<speed-.1,controlRecords:control.records,controlReason:control.reason};if(options.network&&c.branchId&&c.lane===33)u.offset=branchCenter(s,c.branchId);if(options.network&&c.branchId&&c.lane===5.4&&!c.maneuver){u.branchId=null;u.routeChoice='done';u.returnCount=(c.returnCount||0)+1}updates.push(u);if(!waiting)ahead=u;
 }
 }
 // Respawn only into an unoccupied entry zone, never teleport into an existing car.
 for(const c of cars.filter(c=>c.waiting)){
  const respawnLane=options.ramps&&c.rampRole==='entry'?RAMPS.aux:options.ramps&&c.rampRole==='exit'?RAMPS.main:c.lane,start=options.ramps&&c.rampRole==='entry'?RAMPS.entryStart+12:c.dir===1?12:length-12,clear=updates.every(o=>o.waiting||!occupied(o).includes(respawnLane)||Math.abs(o.s-start)>(o.l+c.l)/2+18)&&(!player||Math.abs(player.s-start)>35);
  updates.push({...c,s:clear?start:c.s,speed:0,waiting:!clear,braking:false,controlRecords:clear?{}:c.controlRecords,controlReason:"cruise",lane:clear?respawnLane:c.lane,offset:clear?respawnLane:c.lane,maneuver:null,signal:"",branchId:clear?null:c.branchId,routeChoice:clear?null:c.routeChoice})
 }
 return updates
}
const BRANCH={id:'A',name:'Terminal A',start:800,commit:1150,end:1450,destination:1432,offset:9,spread:24};
const BRANCHES=[BRANCH,{id:'B',name:'Terminal B',start:1480,commit:1650,end:1950,destination:1932,offset:9,spread:24}];
const NETWORK_END=2182,RETURN={from:1950,join:2100,end:2160},RETURN_A={from:1450,join:1540,end:1600};
function returnSpec(id){return id==='A'?RETURN_A:RETURN}
function branchSpec(id){return BRANCHES.find(b=>b.id===id)||BRANCH}
function branchCenter(s,id){const b=branchSpec(id),t=clamp((s-b.commit)/200,0,1),ret=returnSpec(id),r=clamp((s-ret.from)/(ret.join-ret.from),0,1);return b.offset+b.spread*(t*t*(3-2*t)-r*r*(3-2*r))}
function branchHeading(s,id){const b=branchSpec(id),t=clamp((s-b.commit)/200,0,1);const ret=returnSpec(id),r=clamp((s-ret.from)/(ret.join-ret.from),0,1);return Math.atan(b.spread*(6*t*(1-t)/200-6*r*(1-r)/(ret.join-ret.from)))}
function branchDistance(from,to,id){let a=Math.min(from,to),b=Math.max(from,to),n=Math.max(1,Math.ceil((b-a)/2)),sum=0;for(let i=1;i<=n;i++){let s=a+(b-a)*i/n,p=a+(b-a)*(i-1)/n;sum+=Math.hypot(s-p,branchCenter(s,id)-branchCenter(p,id))}return sum}
function shortestPath(edges,start,end){const dist=new Map([[start,0]]),prev=new Map(),pending=new Set([start]);while(pending.size){const n=[...pending].sort((a,b)=>dist.get(a)-dist.get(b))[0];pending.delete(n);if(n===end){const path=[n];while(prev.has(path[0]))path.unshift(prev.get(path[0]));return {distance:dist.get(n),path}}for(const e of edges){if(e.from!==n||!Number.isFinite(e.weight)||e.weight<0)continue;const d=dist.get(n)+e.weight;if(d<(dist.get(e.to)??Infinity)){dist.set(e.to,d);prev.set(e.to,n);pending.add(e.to)}}}return null}
function networkPlans(p){const s=p.s,edges=[],targets=[];if(p.branch){const b=branchSpec(p.branchId);edges.push({from:'here',to:b.id,weight:branchDistance(s,b.destination,b.id)});targets.push({id:b.id,name:b.name,destination:b.destination})}else{let prev='here',at=s;for(const b of BRANCHES){if(s>=b.commit)continue;const fork='fork'+b.id;edges.push({from:prev,to:fork,weight:b.commit-at},{from:fork,to:b.id,weight:branchDistance(b.commit,b.destination,b.id)});targets.push({id:b.id,name:b.name,destination:b.destination,commit:b.commit});prev=fork;at=b.commit}edges.push({from:prev,to:'main',weight:Math.abs(NETWORK_END-at)});targets.push({id:'main',name:'Terminal principal',destination:NETWORK_END})}return targets.map(t=>({...t,...shortestPath(edges,'here',t.id)}))}
function networkPlan(p,target='main',options){if(options?.reconnect){const plans=connectedPlans(p,options);return plans.find(x=>x.id===target)||plans.slice().sort((a,b)=>a.distance-b.distance)[0]}const plans=networkPlans(p);return plans.find(x=>x.id===target)||plans.slice().sort((a,b)=>a.distance-b.distance)[0]}
function networkMetrics(cars){const active=cars.filter(c=>!c.waiting&&c.dir===1),segments=[{id:'approach',from:0,to:1650,branch:false},{id:'main',from:1650,to:2200,branch:false},{id:'A',from:1150,to:1600,branch:true},{id:'B',from:1650,to:2160,branch:true}];return segments.map(q=>{const list=active.filter(c=>(q.branch?c.branchId===q.id:!c.branchId)&&c.s>=q.from&&c.s<q.to);return {id:q.id,count:list.length,queued:list.filter(c=>c.speed<3).length,speed:list.length?Math.max(3,list.reduce((a,c)=>a+c.speed,0)/list.length):q.branch?14:18}})}
function mergeQueues(cars){return BRANCHES.map(b=>{const ret=returnSpec(b.id),list=cars.filter(c=>!c.waiting&&c.branchId===b.id&&c.s>=ret.join-65&&c.lane!==5.4);return {id:b.id,count:list.length,stopped:list.filter(c=>c.speed<3).length}})}
function prepareNetworkTraffic(cars,player,options){const work=cars.map(c=>({...c}));for(const c of work.slice().sort((a,b)=>b.s-a.s||a.id-b.id)){
 if(c.waiting||c.dir!==1)continue;
 if(c.branchId){const ret=returnSpec(c.branchId);if(c.lane===33&&c.s>=ret.join-1.05){const clear=work.every(o=>o.id===c.id||o.waiting||Math.abs((o.offset??o.lane)-9)>(o.w+c.w)/2+.5||Math.abs(o.s-c.s)>(o.l+c.l)/2+8)&&(!player||Math.abs(player.offset-9)>(player.w+c.w)/2+.5||Math.abs(player.s-c.s)>(player.l+c.l)/2+8);if(clear){c.lane=9;c.offset=9;c.maneuver=null}}continue}
 if(c.rampRole)continue;
 const b=BRANCHES.find(b=>c.s>=b.start-100&&c.s<b.commit);
 if(b&&c.s<b.start&&(!c.routeChoice||c.routeChoice==='main')&&!c.maneuver){const route=networkPlan({s:c.s},'main',{...options,reconnect:true}),forced=b.id==='A'?c.id%6===0:c.id%4===0;const queue=mergeQueues(work).find(q=>q.id===b.id),mandatory=(options.closures||[]).some(q=>q.detour===b.id);c.routeChoice=mandatory||queue.stopped<2&&(forced||route.returns.includes(b.id)&&c.id%2===0)?b.id:'main'}
 if(['A','B'].includes(c.routeChoice)){const b=branchSpec(c.routeChoice);if(c.lane===9&&c.s>=b.commit){c.branchId=b.id;c.lane=33;c.offset=branchCenter(c.s,b.id);c.maneuver=null}else if(c.s>=b.commit){if(c.maneuver?.target===9){c.maneuver=null;c.offset=c.lane;c.signal=""}c.routeChoice='main'}}
 }return work}
function variableMessages(stats,queues){return BRANCHES.map(b=>{const q=queues.find(x=>x.id===b.id)||{count:0,stopped:0},segment=stats.find(x=>x.id===(b.id==='A'?'approach':'main')),ramp=stats.find(x=>x.id===b.id),main=congestionLevel(segment),side=congestionLevel(ramp);if(q.stopped>=2||side==='heavy')return {id:b.id,level:'warning',lines:['RETORNO '+b.id+' COM FILA','REDUZA A VELOCIDADE']};if(main==='heavy'&&side!=='heavy')return {id:b.id,level:'warning',lines:['TRAFEGO INTENSO','DESVIO '+b.id+' DISPONIVEL']};return {id:b.id,level:'normal',lines:['SAIDA '+b.id+' A DIREITA','MANTENHA DISTANCIA']}})}
function connectedPlans(p,options={}){
 const s=p.s,edges=[],targets=[],mainSpeed=Math.max(3,options.mainSpeed||18),approachSpeed=Math.max(3,options.approachSpeed||mainSpeed),speedFor=id=>Math.max(3,id==='A'?(options.branchASpeed||14):(options.branchSpeed||14));
 const nodes=[{id:'forkA',s:BRANCH.commit},{id:'joinA',s:RETURN_A.end},{id:'forkB',s:BRANCHES[1].commit},{id:'joinB',s:RETURN.end},{id:'main',s:NETWORK_END}];
 const add=(from,to,distance,speed,delay=0)=>edges.push({from,to,distance,weight:distance/speed+delay});
 const target=(id,name,destination)=>targets.push({id,name,destination});
 let prev='here',at=s;
 if(p.branch){const b=branchSpec(p.branchId),ret=returnSpec(b.id);if(s<=b.destination){add('here',b.id,branchDistance(s,b.destination,b.id),speedFor(b.id));target(b.id,b.name,b.destination)}add('here','return'+b.id,branchDistance(s,Math.max(s,ret.join),b.id)+Math.max(0,ret.end-Math.max(s,ret.join)),speedFor(b.id));add('return'+b.id,'join'+b.id,0,mainSpeed);prev='join'+b.id;at=ret.end}
 for(const n of nodes){if(n.s<=at&&n.id!=='main')continue;const delay=(options.closures||[]).filter(c=>c.from>=at&&c.from<n.s).reduce((sum,c)=>sum+Math.max(0,c.remaining||0),0);add(prev,n.id,Math.abs(n.s-at),at<1650?approachSpeed:mainSpeed,delay);prev=n.id;at=n.s;
  if(n.id.startsWith('fork')){const b=branchSpec(n.id.slice(-1)),ret=returnSpec(b.id);add(n.id,b.id,branchDistance(b.commit,b.destination,b.id),speedFor(b.id));target(b.id,b.name,b.destination);add(n.id,'return'+b.id,branchDistance(b.commit,ret.join,b.id)+ret.end-ret.join,speedFor(b.id));add('return'+b.id,'join'+b.id,0,mainSpeed)}}
 target('main','Terminal principal',NETWORK_END);
 return targets.map(t=>{const route=shortestPath(edges,'here',t.id);if(!route)return null;const distance=route.path.slice(1).reduce((sum,n,i)=>sum+edges.find(e=>e.from===route.path[i]&&e.to===n).distance,0),returns=route.path.filter(n=>n.startsWith('return')).map(n=>n.slice(-1));return {...t,path:route.path,distance,eta:route.distance,returns,viaReturn:returns.length>0}}).filter(Boolean)
}
function congestionLevel(segment){if(!segment||!segment.count)return 'empty';return segment.queued>=2||segment.speed<5?'heavy':segment.speed<10?'slow':'free'}
function auxiliaryAt(s){return s>=RAMPS.entryStart&&s<=RAMPS.entryEnd||BRANCHES.some(b=>s>=b.start&&s<=b.commit)}
function rampDrive(state,next,control,vehicle,reconnect=false){
 const margin=vehicle.w/2+.12,mainMax=7.2-margin,auxMax=10.8-margin;
 let s=next.s,offset=next.offset,speed=next.speed,branch=!!state.branch;
 if(branch){
  const b=branchSpec(state.branchId),returns=reconnect,ret=returnSpec(b.id),end=returns?ret.end-.05:b.end,old=branchCenter(state.s,b.id),newS=clamp(s,b.commit,end),center=branchCenter(newS,b.id);
  if(returns&&newS>=ret.join){const o=clamp(offset+(center-old),-7.2+margin,auxMax);if(o<=mainMax)return {s:newS,offset:o,speed,branch:false};return {s:newS,offset:Math.max(mainMax+.001,o),speed:newS>=end||s<b.commit?0:speed,branch:true,branchId:b.id}}
  const local=clamp(offset-old,-1.8+margin,1.8-margin);
  return {s:newS,offset:center+local,speed:newS===end||s<b.commit?0:speed,branch:true,branchId:b.id};
 }
 const inAux=auxiliaryAt;
 const choice=BRANCHES.find(b=>state.s<b.commit&&s>=b.commit&&state.s>=b.start&&offset>=7.2+margin);
 if(choice){return {s,offset:branchCenter(s,choice.id)+clamp(offset-choice.offset,-1.8+margin,1.8-margin),speed,branch:true,branchId:choice.id}}
 const leaving=inAux(state.s)&&!inAux(s);
 if(leaving&&state.offset>mainMax){const boundary=state.s<=RAMPS.entryEnd?RAMPS.entryEnd:(BRANCHES.find(b=>state.s>=b.start&&state.s<=b.commit)?.commit??state.s);
  if(s>state.s&&state.s<boundary)return {s:boundary-.05,offset:clamp(offset,-7.2+margin,auxMax),speed:0,branch:false};
  if(s<state.s)return {s:state.s,offset:clamp(offset,-7.2+margin,auxMax),speed:0,branch:false};
 }
 return {s,offset:clamp(offset,-7.2+margin,inAux(s)?auxMax:mainMax),speed,branch:false};
}
const STRUCTURES={bridge:{start:490,deckStart:600,deckEnd:680,end:790,height:6.4},tunnel:{start:900,end:1040,clearance:5.5,halfWidth:11.5,limit:60}};
function structureHeight(s){const b=STRUCTURES.bridge,t=clamp(Math.min((s-b.start)/(b.deckStart-b.start),(b.end-s)/(b.end-b.deckEnd)),0,1);return b.height*t*t*(3-2*t)}
function structureAt(s){const b=STRUCTURES.bridge,t=STRUCTURES.tunnel;return s>=t.start&&s<=t.end?'tunnel':s>=b.start&&s<=b.end?'bridge':null}
/* Match tagged tunnel geometry to the simulated route, not merely a nearby road. */
function tunnelRanges(points,project,tangent){
 const ranges=[];for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);if(!Number.isFinite(d)||d<.5)continue;const pa=project(a),pb=project(b),pm=project({x:(a.x+b.x)/2,z:(a.z+b.z)/2}),t=tangent(pm.s);if(![pa.s,pb.s,pm.s,pa.d,pb.d,pm.d,t.x,t.z].every(Number.isFinite)||Math.max(pa.d,pb.d,pm.d)>5||Math.abs(dx*t.x+dz*t.z)/d<.85||Math.abs(pa.s-pb.s)<d*.65)continue;const start=Math.min(pa.s,pb.s),end=Math.max(pa.s,pb.s);ranges.push({start,end})}
 ranges.sort((a,b)=>a.start-b.start);const merged=[];for(const r of ranges){const last=merged.at(-1);if(last&&r.start<=last.end+.5)last.end=Math.max(last.end,r.end);else merged.push({...r})}return merged.filter(r=>r.end-r.start>=8&&r.end-r.start<=1500)
}
function tunnelSections(start,end,low=false){
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>1500)return [];
 const n=Math.ceil((end-start)/(low?12:8));return Array.from({length:n},(_,i)=>({start:start+(end-start)*i/n,end:start+(end-start)*(i+1)/n,lamp:i%(low?2:2)===0}))
}
// Common visual section: clear carriageway, deck below driving surface and edge barriers.
// Schematic grade-separated crossing; not surveyed clearance or foundation data.
function crossingBridge(points,project,tangent,low=false){
 if(!Array.isArray(points)||points.length<2||points.length>120||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)))return [];
 const segments=[];let length=0,crosses=false;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);if(L<.5)continue;length+=L;if(length>600)return [];
 const pa=project(a),pb=project(b),mid=project({x:(a.x+b.x)/2,z:(a.z+b.z)/2}),t=tangent(mid.s);
 if(![pa.offset,pb.offset,pa.d,pb.d,mid.s,t.x,t.z].every(Number.isFinite))return [];
 if(pa.offset*pb.offset<=0&&Math.abs(pa.offset-pb.offset)>=6&&Math.abs(dx*t.x+dz*t.z)/L<.75){const k=Math.abs(pa.offset)/(Math.abs(pa.offset)+Math.abs(pb.offset)),at=project({x:a.x+dx*k,z:a.z+dz*k});if(at.d<=5)crosses=true}
 segments.push({a,b,L,start:length-L});
 }
 if(!crosses)return [];
 const out=[];for(const {a,b,L,start} of segments){const n=Math.ceil(L/(low?12:8));for(let i=0;i<n;i++){const p=k=>({x:a.x+(b.x-a.x)*k/n,z:a.z+(b.z-a.z)*k/n}),u=p(i),v=p(i+1),mid={x:(u.x+v.x)/2,z:(u.z+v.z)/2},at=project(mid);if(at.d>180)continue;
 const station=start+L*(i+.5)/n,spacing=low?30:24,support=Math.floor((station+L/(2*n))/spacing)>Math.floor((station-L/(2*n))/spacing)&&at.d>=9;
 out.push({a:u,b:v,length:L/n,s:at.s,lift:6.2,support});
 }}
 return out;
}
function bridgeParts(width,length){
 if(!Number.isFinite(width)||!Number.isFinite(length)||width<7.8||width>24||length<=0||length>13)return [];
 const out=[{kind:"deck",x:0,y:-.23,w:width,h:.46,l:length+.10}];
 for(const side of [-1,1]){out.push({kind:"parapet",x:side*(width/2-.13),y:.43,w:.22,h:.86,l:length+.10});out.push({kind:"girder",x:side*width*.29,y:-.65,w:.45,h:.42,l:length+.10})}
 return out
}
function structureEvents(){const t=STRUCTURES.tunnel;return [1,-1].flatMap(dir=>[{id:'tunnel-entry-'+dir,kind:'speed',s:dir===1?t.start-35:t.end+35,value:t.limit,dir,enforce:true,source:'Túnel didático'},{id:'tunnel-exit-'+dir,kind:'speed',s:dir===1?t.end:t.start,value:80,dir,enforce:true,source:'Rodovia didática'}])}
const LOOP={straight:450,radius:65,length:900+130*Math.PI};
function wrapS(s,length){if(s>=0&&s<length)return s;const r=s%length;return r<0?r+length:r===0?0:r}
function loopGap(from,to,length,dir=1){return wrapS((to-from)*dir,length)}
function loopSeparation(a,b,length){return Math.min(loopGap(a,b,length),loopGap(b,a,length))}
function loopPose(s,reverse=false){const R=LOOP.radius,L=LOOP.straight,C=Math.PI*R;let t=wrapS(reverse?-s:s,LOOP.length),x,z,tx,tz;if(t<L){x=0;z=t;tx=0;tz=1}else if(t<L+C){const a=(t-L)/R;x=R*(1-Math.cos(a));z=L+R*Math.sin(a);tx=Math.sin(a);tz=Math.cos(a)}else if(t<2*L+C){x=2*R;z=2*L+C-t;tx=0;tz=-1}else{const a=(t-2*L-C)/R;x=R*(1+Math.cos(a));z=-R*Math.sin(a);tx=-Math.sin(a);tz=-Math.cos(a)}return {x,z,tx:reverse?-tx:tx,tz:reverse?-tz:tz}}
function loopNodes(reverse=false){const n=Math.ceil(LOOP.length/2);return Array.from({length:n+1},(_,i)=>{const s=i*LOOP.length/n;return {...loopPose(s,reverse),s}})}
function loopTargets(length,s){return [0.25,0.55,0.85].map((fraction,i)=>({id:'L'+(i+1),name:'Terminal '+(i+1),destination:length*fraction,distance:loopGap(s,length*fraction,length)}))}
function loopTraffic(cars,player,length,dt,curvature,grip=1){return cars.map(c=>{if(c.waiting)return {...c,waiting:false};let cap=Infinity;for(const o of [...cars,...(player?[{...player,id:'player',lane:player.offset,dir:1}]:[])]){if(o.id===c.id||o.waiting||Math.abs((o.offset??o.lane)-(c.offset??c.lane))>(o.w+c.w)/2+.3)continue;const d=loopGap(c.s,o.s,length,c.dir);cap=Math.min(cap,Math.max(0,d-(o.l+c.l)/2-2.5))}const target=Math.min(c.cruise,...[0,8,18,32].map(d=>laneLimit(curvature(wrapS(c.s+c.dir*d,length)),grip)),Number.isFinite(cap)?Math.max(0,(cap-1)/1.35):Infinity);const v=clamp(target,Math.max(0,c.speed-5*dt),c.speed+1.6*dt),travel=Math.min(v*dt,cap),raw=c.s+c.dir*travel;return {...c,s:wrapS(raw,length),speed:dt>0?travel/dt:0,waiting:false,braking:v<c.speed-.1,signal:'',offset:c.lane,laps:(c.laps||0)+(raw>=length||raw<0?1:0)}})}
function guidedMove(state,control,dt,geometry,vehicle){
 const {s,offset,speed}=state,curve=geometry.curvature(s),grip=control.grip,cap=control.autoBrake?Math.min(vehicle.max,...[0,8,18,32].map(d=>laneLimit(geometry.curvature(clamp(s+Math.sign(speed||1)*d,0,geometry.length)),grip))):vehicle.max;
 let nv=clamp(speed+control.accel*dt,-5,cap);if(control.brake&&Math.abs(nv)<.18)nv=0;
 const lateral=Number.isFinite(control.lateralVelocity)?clamp(control.lateralVelocity,-Math.min(3.2,Math.abs(nv)*.18),Math.min(3.2,Math.abs(nv)*.18)):clamp(control.steer,-1,1)*Math.min(3.2,Math.abs(nv)*.18);
 const halfWidth=geometry.halfWidth||3.6;let nextOffset=geometry.ramps?offset+lateral*dt:clamp(offset+lateral*dt,-halfWidth-(geometry.extraLeft||0)+vehicle.w/2+.12,halfWidth+(geometry.extraRight||0)-vehicle.w/2-.12);
 if(geometry.loop){nextOffset=clamp(nextOffset,vehicle.w/2+.12,halfWidth-vehicle.w/2-.12);const raw=s+nv*dt/Math.max(.55,1-curve*nextOffset);return {s:wrapS(raw,geometry.length),offset:nextOffset,speed:nv,laps:(state.laps||0)+(raw>=geometry.length&&nv>0?1:0)}}
 let ns=clamp(s+nv*dt/(Math.max(.55,1-curve*nextOffset)),0,geometry.length);
 if(ns===0||ns===geometry.length)nv=0;
 const next={s:ns,offset:nextOffset,speed:nv};return geometry.ramps?rampDrive(state,next,control,vehicle,!!geometry.reconnect):next
}
/* Two-way driving on the guided corridor. dir=-1 travels against the route's s axis: the move is solved in a
 * mirrored frame (s'=L-s, offset'=-offset, curvature'=-curvature) so the right-hand lane stays the legal one. */
function guidedMoveDir(state,control,dt,geometry,vehicle){
 const dir=state.dir===-1&&!geometry.ramps&&!geometry.loop?-1:1;
 if(dir===1){const n=guidedMove(state,control,dt,geometry,vehicle);if(state.dir)n.dir=1;return n}
 const L=geometry.length,m=guidedMove({...state,s:L-state.s,offset:-state.offset},control,dt,{...geometry,extraRight:geometry.extraLeft||0,extraLeft:geometry.extraRight||0,curvature:x=>-geometry.curvature(clamp(L-x,0,L))},vehicle);
 return {...m,s:L-m.s,offset:-m.offset,dir:-1}
}
/* U-turn ("retorno"): a timed 180° arc from the current lane to the mirrored lane of the opposite carriageway. */
const UTURN={duration:3.4,radius:2.6,speed:2.2};
function uTurnStart(state,geometry,vehicle){
 const dir=state.dir===-1?-1:1,half=geometry.halfWidth||3.6,lane=clamp(Math.max(1.6,Math.abs(state.offset)),1.2,half-vehicle.w/2-.12);
 const s0=clamp(state.s,UTURN.radius+1,geometry.length-UTURN.radius-1);
 return {...state,s:s0,speed:UTURN.speed,dir,turn:{t:0,from:state.offset,to:-dir*lane,s0,dir0:dir}}
}
function uTurnStep(state,dt){
 const k=state.turn,t=Math.min(1,k.t+dt/UTURN.duration),e=t*t*(3-2*t),th=Math.PI*e;
 const s=k.s0+k.dir0*UTURN.radius*Math.sin(th),offset=k.from+(k.to-k.from)*(1-Math.cos(th))/2;
 if(t>=1)return {...state,s:k.s0,offset:k.to,speed:1.4,dir:-k.dir0,turn:null,yawAdd:k.dir0>0?Math.PI:0};
 return {...state,s,offset,speed:UTURN.speed,turn:{...k,t},yawAdd:(k.dir0>0?0:Math.PI)-th}
}
/* Roadside pull-in bay ("baia/recuo") for loading stops: full width over the platform, linear tapers at both ends. */
function bayWidth(bays,s){let w=0;for(const b of bays||[]){const d=Math.abs(s-b.s),core=b.length/2-b.taper;if(d<=core)w=Math.max(w,b.width);else if(d<core+b.taper)w=Math.max(w,b.width*(1-(d-core)/b.taper))}return w}
function travelYaw(state){return state.turn?(state.yawAdd||0):state.dir===-1?Math.PI:0}
/* Estimated longitudinal profile from a terrain DEM; not surveyed pavement elevations. */
function elevationProfile(values,length,limit=.12){
 if(!Array.isArray(values)||values.length<2||values.length>360||!values.every(v=>Number.isFinite(v)&&v>=-500&&v<=9000)||!Number.isFinite(length)||length<=0||!Number.isFinite(limit)||limit<=0||limit>.3)throw Error('Perfil DEM inválido');
 const n=values.length,spacing=length/(n-1),cap=spacing*limit;
 const clean=values.map((v,i)=>{if(i===0||i===n-1)return v;const a=values[i-1],b=values[i+1];return Math.abs(a-b)<cap*2&&Math.abs(v-(a+b)/2)>Math.max(8,cap*2)?(a+b)/2:v});
 const smooth=clean.map((v,i)=>i===0||i===n-1?v:(clean[i-1]+2*v+clean[i+1])/4);
 const f=smooth.slice(),r=smooth.slice();for(let i=1;i<n;i++)f[i]=clamp(f[i],f[i-1]-cap,f[i-1]+cap);for(let i=n-2;i>=0;i--)r[i]=clamp(r[i],r[i+1]-cap,r[i+1]+cap);
 const heights=f.map((v,i)=>(v+r[i])/2);let ascent=0,descent=0,maxGrade=0;for(let i=1;i<n;i++){const d=heights[i]-heights[i-1];ascent+=Math.max(0,d);descent+=Math.max(0,-d);maxGrade=Math.max(maxGrade,Math.abs(d)/spacing)}
 return {model:'dem-profile-v1',heights,spacing,length,datum:heights[0],minimum:Math.min(...heights),maximum:Math.max(...heights),ascent,descent,maxGrade,samples:n,corrected:clean.filter((v,i)=>v!==values[i]).length};
}
function profileAt(p,s){if(!p||!Number.isFinite(s))return null;const f=clamp(s,0,p.length)/p.spacing,i=Math.min(p.heights.length-2,Math.floor(f));return p.heights[i]+(p.heights[i+1]-p.heights[i])*(f-i)}
function profileGraphic(p){const fmt=v=>v.toFixed(2),range=Math.max(1,p.maximum-p.minimum);return p.heights.map((v,i)=>fmt(4+232*i/(p.samples-1))+','+fmt(55-47*(v-p.minimum)/range)).join(' ')}
const api={crossingBridge,bridgeParts,tunnelRanges,tunnelSections,elevationProfile,profileAt,profileGraphic,STRUCTURES,structureHeight,structureAt,structureEvents,LOOP,loopPose,loopNodes,wrapS,loopGap,loopSeparation,loopTraffic,loopTargets,RAMPS,BRANCH,BRANCHES,NETWORK_END,RETURN,RETURN_A,returnSpec,congestionLevel,mergeQueues,variableMessages,connectedPlans,networkMetrics,prepareNetworkTraffic,branchCenter,branchHeading,branchDistance,branchSpec,shortestPath,networkPlans,networkPlan,auxiliaryAt,rampDrive,smooth,wrapAngle,laneLimit,safeGap,trafficControl,laneChangePlan,trafficPlan,guidedMove,guidedMoveDir,UTURN,uTurnStart,bayWidth,uTurnStep,travelYaw};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaRoad=api;
})(typeof window!=="undefined"?window:globalThis);