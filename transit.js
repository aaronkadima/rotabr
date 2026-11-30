/* ROTA BR 0.11 — scheduled simulated crossing, transit and pedestrian priority. */
(function(root){
"use strict";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const P={};
P.bus=[["box",2.5,2.55,11.7,0,1.75,0,"#e6e8de"],["box",2.53,.35,11.7,0,.92,0,"#237da2"],["box",2.3,1.12,.07,0,2.19,5.87,"#304b59"],["box",2.3,.8,.07,0,2.19,-5.87,"#304b59"]];
for(let z=-4.6;z<=4.7;z+=1.55)for(const x of [-1.26,1.26])P.bus.push(["box",.045,.85,1.32,x,2.22,z,"#354e5e"]);
for(const x of [-1.02,1.02])for(const z of [-3.8,3.8])P.bus.push(["wheel",1.02,.3,1.02,x,.51,z,"#272b30"]);
P.train=[["box",2.9,2.95,14.5,0,1.95,0,"#9c5542"],["box",2.95,.25,14.5,0,.68,0,"#41494a"],["box",2.5,.7,.07,0,2.65,7.27,"#2c3d47"]];
P.metro=[["box",2.9,2.75,14.5,0,1.9,0,"#d5dedb"],["box",2.95,.35,14.5,0,1.1,0,"#376eaa"],["box",2.6,.8,.06,0,2.3,7.27,"#2a424f"]];
for(const k of ["train","metro"]){for(const x of [-1.05,1.05])for(const z of [-5.2,5.2])P[k].push(["wheel",.78,.22,.78,x,.42,z,"#333a3c"]);if(k==="metro")for(let z=-5.8;z<6;z+=2)for(let x of [-1.46,1.46])P[k].push(["box",.045,.86,1.55,x,2.25,z,"#344e5b"])}
P.railbed=[["box",25,.09,2.8,0,.035,0,"#77736b"],...[-.74,.74].map(z=>["box",25,.11,.10,0,.12,z,"#7d8587"]),...Array.from({length:26},(_,i)=>["box",.18,.09,2.6,i-12.5,.08,0,"#514c45"])];
P.gate=[["box",.15,2.5,.15,0,1.25,0,"#d5dbd9"],["box",.36,.28,.20,0,2.15,-.15,"#292f32"],["sphere",.21,.21,.16,0,2.15,-.29,"#e62f31","flash"]];
P.barrier=Array.from({length:7},(_,i)=>["box",.54,.13,.14,(i+.5)*.54,0,0,i%2?"#f3f3e8":"#ca3335"]);
P.zebra=Array.from({length:7},(_,i)=>["box",.48,.022,2.2,(i-3)*.98,.065,0,"#f3f0e5"]);
P.metrodeck=[["box",3.7,.5,26,0,.1,0,"#858c8b"],...[-.75,.75].map(x=>["box",.10,.10,26,x,.42,0,"#666d72"]),["box",1.0,5.3,1.0,0,-2.8,0,"#999d96"]];
P.busstop=[["box",3.6,.17,1.8,0,2.5,0,"#829eaa"],["box",.09,2.5,.09,-1.6,1.25,.68,"#808c8c"],["box",.09,2.5,.09,1.6,1.25,.68,"#808c8c"],["box",3.1,.12,.45,0,.48,.42,"#87918c"]];
// Cross street vehicles use a separate, short metric trajectory.
P.crosscar=[["box",1.8,.55,4.2,0,.65,0,"#567c99"],["box",1.55,.62,2.15,0,1.18,-.25,"#426174"],["box",1.5,.40,.06,0,1.23,.85,"#273b49"],["box",1.5,.40,.06,0,1.23,-1.35,"#273b49"],...[-.86,.86].flatMap(x=>[-1.28,1.28].map(z=>["wheel",.62,.22,.62,x,.32,z,"#272b30"]))];
function junctionStep(e,clock,dt,occupants){
 const t=((clock+e.signalOffset)%36+36)%36,red=t>=21;
 e.phase=red||e.crossAge!==null?"closed":"open";
 const occupied=occupants.some(p=>Math.abs(p.s-e.s)<(p.l||4)/2+6);
 if(e.crossAge!==null){
  e.crossAge+=dt;
  if(e.crossAge>=7.5){e.crossAge=null;e.completed++;e.phase=red?"closed":"open"}
 }
 if(!red)e.served=false;
 // Enter only during the early red interval, after the intersection clears.
 if(red&&t>=22&&t<=26&&!occupied&&!e.served&&e.crossAge===null){e.crossAge=0;e.served=true}
}
function junctionCars(e){
 if(e.crossAge===null)return [];
 const x=-28+56*clamp(e.crossAge/7.5,0,1);
 return [1,-1].map(dir=>({id:e.id+"-cross-"+dir,kind:"crosscar",s:e.s-dir*1.8,offset:dir*x,turn:dir*Math.PI/2,speed:56/7.5}));
}
const JUNCTIONS=[{id:'west',s:360,offset:0},{id:'east',s:760,offset:12}],OVERPASS={id:'overpass',s:560,height:6.4,halfSpan:110,flat:18};
function overpassHeight(x){const a=Math.abs(x),o=OVERPASS,t=clamp((o.halfSpan-a)/(o.halfSpan-o.flat),0,1);return o.height*t*t*(3-2*t)}
function overpassCars(e,clock){const o=OVERPASS;return [1,-1].map((dir,i)=>{const x=dir*(-o.halfSpan+((clock*9+i*74)%(2*o.halfSpan)));return {id:e.id+'-'+dir,kind:'crosscar',s:e.s-dir*1.8,offset:x,turn:dir*Math.PI/2,speed:9,lift:overpassHeight(x),gradeSeparated:true}})}
const ROUND={cx:-22,cz:200,r:22,entry:200,exit:200+11*Math.PI,side:40,tail:32};
function roundPath(){
 const p=[];for(let z=0;z<=200;z+=4)p.push([0,z]);
 for(let i=1;i<=24;i++){const a=i*Math.PI/48;p.push([ROUND.cx+ROUND.r*Math.cos(a),ROUND.cz+ROUND.r*Math.sin(a)])}
 for(let x=-26;x>=-222;x-=4)p.push([x,222]);return p;
}
function roundPose(distance){
 const r=ROUND.r+1.8,arc=Math.PI*r,d=distance-ROUND.side;
 if(d<0)return {x:ROUND.cx+d,z:ROUND.cz-r,yaw:Math.PI/2};
 if(d<=arc){const a=-Math.PI/2+d/r;return {x:ROUND.cx+r*Math.cos(a),z:ROUND.cz+r*Math.sin(a),yaw:-a}}
 return {x:ROUND.cx-(d-arc),z:ROUND.cz+r,yaw:-Math.PI/2};
}
function roundStep(e,dt,occupants){
 e.age+=dt;
 if(e.phase==="open"&&e.age>=8){e.phase="warning";e.age=0}
 if(e.phase==="warning"&&e.age>=2&&!occupants.some(p=>p.s+(p.l||4)/2>e.s-6&&p.s-(p.l||4)/2<e.exit+ROUND.tail+5)){e.phase="closed";e.age=0;e.travel=0}
 if(e.phase==="closed"){e.travel+=6*dt;if(e.travel>=ROUND.side+Math.PI*(ROUND.r+1.8)+ROUND.tail){e.completed++;e.phase="open";e.age=0;e.travel=0}}
}
function create(length,training,urban){
 const events=[],seen=new Set();let clock=0;
 function add(kind,s,id){if(seen.has(id)||s<35||s>length-35||events.some(e=>e.kind===kind&&Math.abs(e.s-s)<20))return;seen.add(id);events.push({id,kind,s,phase:"open",age:0,wait:5+events.length*6,source:training?"Circuito didático":"OSM · posição aproximada; operação simulada"})}
 if(training){add("rail",Math.min(125,length*.15),"training-rail");add("walk",Math.min(255,length*.3),"training-walk")}
 function addJunction(s,id,signalOffset=0){if(seen.has(id)||s<40||s>length-40)return;seen.add(id);events.push({id,kind:"junction",s,signalOffset,phase:"open",age:0,crossAge:null,served:false,completed:0,source:"Cruzamento didático · semáforo coordenado"})}
 function addOverpass(s=OVERPASS.s){if(seen.has(OVERPASS.id)||s<40||s>length-40)return;seen.add(OVERPASS.id);events.push({id:OVERPASS.id,kind:'overpass',s,phase:'open',source:'Travessia em desnível · fluxos independentes'})}
 function addRoundabout(s=ROUND.entry,exit=ROUND.exit){if(seen.has("roundabout")||s<40||exit+ROUND.tail>length-10)return;seen.add("roundabout");events.push({id:"roundabout",kind:"roundabout",s,exit,phase:"open",age:0,travel:0,completed:0,source:"Rotatória didática · preferência à circulação secundária"})}
 const busStops=urban?[Math.min(85,length*.08),length*.35,length*.65].filter(s=>s>25&&s<length-30):[];
 const metroAt=training?Math.min(390,length*.48):null;
 function step(dt,occupants){clock+=dt;for(const e of events){if(e.kind==="overpass")continue;if(e.kind==="roundabout"){roundStep(e,dt,occupants);continue}if(e.kind==="junction"){junctionStep(e,clock,dt,occupants);continue}e.age+=dt;const occupied=occupants.some(p=>Math.abs(p.s-e.s)<(p.l||4)/2+5);
 if(e.phase==="open"&&e.age>=e.wait){e.phase="warning";e.age=0}
 else if(e.phase==="warning"&&e.age>=4&&!occupied){e.phase="closed";e.age=0}
 else if(e.phase==="closed"&&e.age>=(e.kind==="rail"?15:8)){e.phase="opening";e.age=0}
 else if(e.phase==="opening"&&e.age>=2){e.phase="open";e.age=0;e.wait=18}
 }}
 function barriers(){return events.filter(e=>e.phase==="closed"||e.phase==="opening"||e.phase==="warning").flatMap(e=>(e.kind==="roundabout"?[1]:[1,-1]).map(dir=>({s:e.s-dir*6,dir,kind:e.kind,phase:e.phase})))}
 function stopPlayer(previous,next,vehicleLength){for(const e of events){if(e.phase==="open")continue;const margin=vehicleLength/2+6,lo=e.s-margin,hi=e.s+margin;if(previous<=lo&&next>lo)return lo;if(e.kind!=="roundabout"&&previous>=hi&&next<hi)return hi}return null}
 function snapshot(){let a=[];for(const e of events){const flash=Math.floor(clock*4)%2===0;if(e.kind==="roundabout"){a.push({id:e.id+"-secondary",kind:"crosscar",s:e.s,offset:0,world:roundPose(e.travel),speed:e.phase==="closed"?6:0});continue}if(e.kind==="junction"){a.push(...junctionCars(e));continue}if(e.kind==='overpass'){a.push(...overpassCars(e,clock));continue}if(e.kind==="rail"){a.push({id:e.id+"-track",kind:"railbed",s:e.s,offset:0});for(const side of [-1,1]){a.push({id:e.id+"-post"+side,kind:"gate",s:e.s-side*6,offset:side*3.9,flash:e.phase!=="open"&&flash});a.push({id:e.id+"-arm"+side,kind:"barrier",s:e.s-side*4,offset:side*3.9,turn:side===1?Math.PI:0,roll:e.phase==="open"?Math.PI/2:e.phase==="warning"?Math.max(0,Math.PI/2*(1-e.age/4)):e.phase==="opening"?Math.PI/2*clamp(e.age/2,0,1):0,lift:1.15})}
 if(e.phase==="closed"){const x=-65+e.age*13;for(let i=0;i<4;i++)a.push({id:e.id+"-train"+i,kind:"train",s:e.s,offset:x-i*15.2,turn:Math.PI/2})}}
 else {a.push({id:e.id+"-zebra",kind:"zebra",s:e.s,offset:0});if(e.phase==="closed")for(let i=0;i<3;i++)a.push({id:e.id+"-ped"+i,kind:"pedestrian",s:e.s+(i-1)*.6,offset:clamp(-5.5+e.age*1.5-i*.55,-5.5,5.5),turn:Math.PI/2})}}
 for(let i=0;i<busStops.length;i++)a.push({id:"busstop"+i,kind:"busstop",s:busStops[i],offset:6});
 if(metroAt!==null){for(let i=-2;i<=2;i++)a.push({id:"metrodeck"+i,kind:"metrodeck",s:metroAt+i*26,offset:13,lift:5.6});let s=metroAt-50+(clock*10)%100;for(let i=0;i<3;i++)a.push({id:"metro"+i,kind:"metro",s:clamp(s-i*15.2,0,length),offset:13,lift:6.0})}
 return a}
 return {events,busStops,step,barriers,stopPlayer,snapshot,add,addJunction,addOverpass,addRoundabout,near(s){return events.filter(e=>Math.abs(e.s-s)<110).sort((a,b)=>Math.abs(a.s-s)-Math.abs(b.s-s))[0]||null},get clock(){return clock}}
}
const api={parts:P,create,JUNCTIONS,OVERPASS,overpassHeight,overpassCars,ROUND,roundPath,roundPose};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.RotaTransit=api;Object.assign(root.RotaLife.parts,P)}
})(typeof window!=="undefined"?window:globalThis);