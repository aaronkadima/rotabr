/* Fictional maritime training: road approaches, ferry boarding, crossing and disembarking. */
(function(root){
"use strict";
const A=400,B=620,STOP=392,EXIT=630,FROM=414,TO=606;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t;
const parts={
 ferry:[["box",11.5,1.25,32,0,-.70,0,"#32616e"],["box",11.8,.22,32.5,0,-.10,0,"#828e8d"],["box",2.8,3,7,3.8,1.5,1,"#e8e6d9"],["box",2.85,.7,7.04,3.8,2.5,1,"#3b596a"],["box",3.1,.18,7.3,3.8,3.1,1,"#e0e2db"],["box",.20,.95,31,-5.7,.5,0,"#e5bd52"],["box",.20,.95,31,5.7,.5,0,"#e5bd52"],["box",7.4,.13,4,0,-.02,-17,"#969c96"],["box",7.4,.13,4,0,-.02,17,"#969c96"],["box",.12,2,.12,3.8,4,1,"#cbd0c8"],["sphere",.25,.25,.25,3.8,5,1,"#ffcf62","flash"]],
 pier:[["box",18,.6,12,0,-.32,0,"#91948b"],...[-8,8].flatMap(x=>[-4,4].map(z=>["box",.65,4,.65,x,-2,z,"#686e69"]))],
 container:[["box",2.44,2.59,6.06,0,1.295,0,"#a65a42"],...Array.from({length:13},(_,i)=>["box",.06,2.44,.08,-1.24,1.3,-2.8+i*.46,"#794b3d"]),...Array.from({length:13},(_,i)=>["box",.06,2.44,.08,1.24,1.3,-2.8+i*.46,"#794b3d"])],
 portcrane:[["box",.65,15,.65,-5,7.5,0,"#bd9750"],["box",.65,15,.65,5,7.5,0,"#bd9750"],["box",12,.75,.9,0,15,0,"#c9a65c"],["box",.10,6,.10,0,11.7,0,"#48504f"],["box",2.5,.20,.8,0,8.6,0,"#626969"]],
 terminal:[["box",8,3.2,6,0,1.6,0,"#d2d7cd"],["box",8.5,.25,6.5,0,3.3,0,"#426e79"],["box",4,1.0,.08,0,2,3.03,"#395761"],["box",1.1,2,.08,2.8,1,3.04,"#627d85"]]
};
function create(){
 let phase="waiting",age=0,boardS=STOP,boardOffset=1.8;
 function interact(s,speed,cargo,offset=1.8){if(phase!=="waiting"||Math.abs(s-STOP)>12)return null;if(speed>1)return {ok:false,message:"Pare na área de embarque."};if(!cargo)return {ok:false,message:"Colete a encomenda antes de embarcar."};boardS=clamp(s,STOP-12,STOP);boardOffset=clamp(offset,-2.5,2.5);phase="boarding";age=0;return {ok:true,message:"Embarque iniciado · veículo transportado pela balsa."}}
 function step(dt){if(!["boarding","sailing","disembarking"].includes(phase))return;age+=dt;for(let i=0;i<3;i++){const duration=phase==="boarding"?4:phase==="sailing"?30:phase==="disembarking"?4:Infinity;if(age<duration)break;age-=duration;phase=phase==="boarding"?"sailing":phase==="sailing"?"disembarking":"done"}}
 function pose(){const f=clamp(age/(phase==="sailing"?30:4),0,1);if(phase==="boarding")return {s:lerp(boardS,FROM,f),offset:lerp(boardOffset,0,f),boatS:FROM,progress:0};if(phase==="sailing")return {s:lerp(FROM,TO,f),offset:0,boatS:lerp(FROM,TO,f),progress:f};if(phase==="disembarking")return {s:lerp(TO,EXIT,f),offset:lerp(0,1.8,f),boatS:TO,progress:1};return {s:phase==="done"?EXIT:STOP,offset:1.8,boatS:phase==="done"?TO:FROM,progress:phase==="done"?1:0}}
 function constrain(prev,next){if(phase==="waiting"&&next>STOP&&prev<=STOP)return STOP;if(phase==="done"&&next<EXIT&&prev>=EXIT)return EXIT;return null}
 function snapshot(){return {phase,age,...pose(),remaining:phase==="boarding"?Math.max(0,38-age):phase==="sailing"?Math.max(0,34-age):phase==="disembarking"?Math.max(0,4-age):phase==="waiting"?38:0,moving:["boarding","sailing","disembarking"].includes(phase)}}
 function objects(){const p=pose();return [{id:"ferry-vessel",kind:"ferry",s:p.boatS,offset:0},{id:"pier-a",kind:"pier",s:A-6,offset:0},{id:"pier-b",kind:"pier",s:B+6,offset:0},...[[310,12],[345,-14],[660,14],[705,-14]].map(([s,offset],i)=>({id:"terminal"+i,kind:"terminal",s,offset})),...Array.from({length:12},(_,i)=>({id:"container"+i,kind:"container",s:300+(i%6)*8+(i>=6?380:0),offset:i%2?19:-19})),{id:"crane-a",kind:"portcrane",s:370,offset:24},{id:"crane-b",kind:"portcrane",s:650,offset:-24}]}
 return {interact,step,pose,constrain,snapshot,objects}
}
function onLand(s){return s<=A||s>=B}
function waterKind(t={}){if(t.natural==='water'||t.waterway==='riverbank'||t.landuse==='reservoir')return 'area';if(['river','stream','canal'].includes(t.waterway))return 'line';if(t.natural==='coastline')return 'coast';return null}
function waterWidth(t={}){const w=typeof t.width==='string'&&/^\s*\d+(?:\.\d+)?\s*m?\s*$/.test(t.width)?parseFloat(t.width):NaN;return {width:clamp(w>0?w:t.waterway==='river'?15:t.waterway==='canal'?8:2,1,100),source:w>0?'OSM':'estimada'}}
function waterTriangles(points){if(!Array.isArray(points)||points.length<3||points.length>180||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)))return [];const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a.x*b.z-b.x*a.z}if(Math.abs(area)<1e-6)return [];const ids=points.map((_,i)=>i);if(area<0)ids.reverse();let tri=[];while(ids.length>3){let found=false;for(let i=0;i<ids.length;i++){const a=ids[(i+ids.length-1)%ids.length],b=ids[i],c=ids[(i+1)%ids.length];if(cross(points[a],points[b],points[c])<=1e-8)continue;if(ids.some(j=>j!==a&&j!==b&&j!==c&&cross(points[a],points[b],points[j])>=-1e-8&&cross(points[b],points[c],points[j])>=-1e-8&&cross(points[c],points[a],points[j])>=-1e-8))continue;tri.push(a,c,b);ids.splice(i,1);found=true;break}if(!found)return []}tri.push(ids[0],ids[2],ids[1]);return tri}
// Bounded decorative highlights wholly inside the estimated water surface.
function waterHighlights(points,kind,width=0,low=false){
 if(!Array.isArray(points)||points.length<2||points.length>180||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)))return [];
 const max=low?8:16,out=[],push=(x,z,yaw,length)=>{if(out.length<max)out.push({x,z,yaw,length,phase:out.length*1.73})};
 if(kind==="line"){if(!Number.isFinite(width)||width<3)return out;for(let i=1;i<points.length&&out.length<max;i++){const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);if(L<6)continue;const n=Math.min(4,Math.floor(L/6));for(let k=0;k<n;k++){const t=(k+.5)/n;push(a.x+dx*t,a.z+dz*t,Math.atan2(dx,dz),Math.min(7,L/n*.7,width*.7))}}return out}
 if(kind!=="area"||points.length<3||!waterTriangles(points).length)return [];
 const xs=points.map(p=>p.x),zs=points.map(p=>p.z),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs),size=Math.min(x1-x0,z1-z0);
 if(size<5)return out;const n=low?4:6,L=Math.min(7,size/8),inside=(x,z)=>{let hit=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a.z>z)!==(b.z>z)&&x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x)hit=!hit}return hit};
 for(let j=0;j<n&&out.length<max;j++)for(let i=0;i<n&&out.length<max;i++){const x=x0+(i+.5)*(x1-x0)/n,z=z0+(j+.5)*(z1-z0)/n;if([-.5,0,.5].every(k=>inside(x+k*L,z-.2)&&inside(x+k*L,z+.2)))push(x,z,Math.PI/2,L)}
 return out
}
function highlightFrame(t,wind,day,cloud,phase){
 const a=waterVisual(t,wind,day,cloud),s=Math.sin(a.phase+phase),r=Math.sin(t*.73+phase*1.91),sun=clamp(day,0,1)*(1-.55*clamp(cloud,0,1));return {scale:.76+.16*s+.06*r,opacity:.08+.26*sun+.09*(s+1)/2+.035*(r+1)/2,offset:.025+a.amplitude*(s+1)/2}
}
function waterVisual(t,wind=0,daylight=1,cloud=0){const strength=clamp(wind/45,0,1),day=clamp(daylight,0,1),c=clamp(cloud,0,1);return {r:.10+day*.14,g:.22+day*.21,b:.27+day*.24,roughness:.16+.35*strength+.10*c,phase:t*(.4+strength*.9),amplitude:.02+.05*strength}}
function portalBlend(s,start,end){if(![s,start,end].every(Number.isFinite)||end<=start||s<=start||s>=end)return 0;const x=clamp(Math.min(s-start,end-s)/Math.min(12,(end-start)/2),0,1);return x*x*(3-2*x)}
const api={portalBlend,waterHighlights,highlightFrame,A,B,STOP,EXIT,parts,create,onLand,waterKind,waterWidth,waterTriangles,waterVisual};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.RotaMarine=api;Object.assign(root.RotaLife.parts,parts)}
})(typeof window!=="undefined"?window:globalThis);