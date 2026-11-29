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
function trafficPlan(cars,player,length,dt,curvature,grip=1,barriers=[],events=[]){
 // Snapshot and process front-to-back separately in each direction.
 const updates=[];for(const offset of new Set(cars.map(c=>c.lane))){
 const dir=Math.sign(offset)||1,lane=cars.filter(c=>c.lane===offset&&!c.waiting).sort((a,b)=>dir*(b.s-a.s));let ahead=null;
 for(const c of lane){
  const speed=Math.max(0,c.speed),control=trafficControl(c,events,dt,grip),target=Math.min(c.cruise,control.target,...[0,8,18,32].map(d=>laneLimit(curvature(clamp(c.s+dir*d,0,length)),grip)));
  let cap=control.cap;
  if(ahead)cap=Math.min(cap,(ahead.s-c.s)*dir-(ahead.l+c.l)/2-2.5);
  let playerGap=Infinity;
  if(player&&Math.abs(player.offset-c.lane)<(player.w+c.w)/2+.2){let g=(player.s-c.s)*dir-(player.l+c.l)/2-2.5;if(g>=-(player.l+c.l)/2)playerGap=g}
  cap=Math.min(cap,playerGap);for(const b of barriers){const d=(b.s-c.s)*dir;if(b.dir===dir&&d>=0&&(b.carId==null||b.carId===c.id))cap=Math.min(cap,Math.max(0,d-c.l/2-1));}
  let desired=target;if(Number.isFinite(cap))desired=Math.min(desired,Math.max(0,(cap-1)/1.35),Math.sqrt(Math.max(0,2*3.5*cap)));
  let next=clamp(desired,speed-5*clamp(grip,.3,1)*dt,speed+1.6*dt);let travel=Math.min(next*dt,Math.max(0,cap));next=dt>0?travel/dt:0;
  let s=c.s+dir*travel,waiting=s>length-8||s<8;if(waiting)s=clamp(s,8,length-8);
  const u={...c,s,speed:next,waiting,braking:next<speed-.1,controlRecords:control.records,controlReason:control.reason};updates.push(u);if(!waiting)ahead=u;
 }
 }
 // Respawn only into an unoccupied entry zone, never teleport into an existing car.
 for(const c of cars.filter(c=>c.waiting)){
  const start=c.dir===1?12:length-12,clear=updates.every(o=>o.waiting||o.lane!==c.lane||Math.abs(o.s-start)>(o.l+c.l)/2+18)&&(!player||Math.abs(player.s-start)>35);
  updates.push({...c,s:clear?start:c.s,speed:0,waiting:!clear,braking:false,controlRecords:clear?{}:c.controlRecords,controlReason:"cruise"})
 }
 return updates
}
function guidedMove(state,control,dt,geometry,vehicle){
 const {s,offset,speed}=state,curve=geometry.curvature(s),grip=control.grip,cap=control.autoBrake?Math.min(vehicle.max,...[0,8,18,32].map(d=>laneLimit(geometry.curvature(clamp(s+Math.sign(speed||1)*d,0,geometry.length)),grip))):vehicle.max;
 let nv=clamp(speed+control.accel*dt,-5,cap);if(control.brake&&Math.abs(nv)<.18)nv=0;
 const lateral=clamp(control.steer,-1,1)*Math.min(3.2,Math.abs(nv)*.18);
 const halfWidth=geometry.halfWidth||3.6;let nextOffset=clamp(offset+lateral*dt,-halfWidth+vehicle.w/2+.12,halfWidth-vehicle.w/2-.12);
 let ns=clamp(s+nv*dt/(Math.max(.55,1-curve*nextOffset)),0,geometry.length);
 if(ns===0||ns===geometry.length)nv=0;
 return {s:ns,offset:nextOffset,speed:nv}
}
const api={smooth,wrapAngle,laneLimit,safeGap,trafficControl,trafficPlan,guidedMove};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaRoad=api;
})(typeof window!=="undefined"?window:globalThis);