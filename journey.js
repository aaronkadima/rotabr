/* Long-distance itinerary from a single validated OSRM geometry, divided into bounded stages. */
(function(root){
"use strict";
const meters=(a,b)=>Math.hypot((a[0]-b[0])*111132,(a[1]-b[1])*111320*Math.cos((a[0]+b[0])*Math.PI/360));
const MAX=1500000,TARGET=45000;
function split(data,a,b,R){
 const r=data?.routes?.[0];if(!r||!Number.isFinite(r.distance)||r.distance<200||r.distance>MAX||!Array.isArray(r.geometry?.coordinates)||r.geometry.coordinates.length>180000)throw Error("Rota indisponível ou acima de 1.500 km.");
 if((r.legs||[]).some(l=>(l.steps||[]).some(s=>s.mode==="ferry")))throw Error("O percurso contém travessia de balsa. Selecione outro itinerário rodoviário.");
 const coords=r.geometry.coordinates.map(p=>[p[1],p[0]]);if(coords.length<2||coords.some(p=>!p.every(Number.isFinite)||p[0]<-34||p[0]>6||p[1]<-74||p[1]>-28))throw Error("Geometria fora da faixa brasileira.");
 if(meters(coords[0],a)>800||meters(coords.at(-1),b)>800)throw Error("Extremidades incompatíveis.");
 let total=0,stages=[],start=0,len=0;const cumulative=[0];for(let i=1;i<coords.length;i++){const d=meters(coords[i-1],coords[i]);if(d>6000)throw Error("Geometria descontínua.");cumulative.push(cumulative.at(-1)+d)}total=cumulative.at(-1);
 function add(end,d){const points=coords.slice(start,end+1),c={a:points[0],b:points.at(-1)},route={engine:"OSRM",distance:d,coords:points,steps:[],obtainedAt:new Date().toISOString()};R.validate(route,c);stages.push({a:c.a,b:c.b,distance:d,route});start=end;len=0}
 for(let i=1;i<coords.length;i++){const d=meters(coords[i-1],coords[i]);if(d>6000)throw Error("Geometria descontínua.");len+=d;if(len>=TARGET&&i<coords.length-1&&total-cumulative[i]>=200)add(i,len)}
 if(len<200&&stages.length){const prev=stages.pop();start-=prev.route.coords.length-1;len+=prev.distance}
 add(coords.length-1,len);
 if(total>MAX||Math.abs(total-r.distance)>Math.max(500,r.distance*.16))throw Error("Distância rodoviária inconsistente.");
 return {distance:total,stages};
}
async function retrieve(a,b,R,request,progress=()=>{}){if(meters(a,b)>MAX)throw Error("Origem e destino acima do limite de 1.500 km.");const p=[a,b].map(x=>[x[1],x[0]].join(",")).join(";"),suffix="/route/v1/driving/"+p+"?overview=full&geometries=geojson&steps=true&alternatives=false";let errors=[];for(const host of ["https://routing.openstreetmap.de/routed-car","https://router.project-osrm.org"]){progress(host);try{return split(await request(host+suffix),a,b,R)}catch(e){errors.push(e.message)}}throw Error(errors.join(" | "))}
function create(){let plan=null,index=-1,arrived=false;return {set(p,name){plan={...p,name};index=-1;arrived=false},clear(){plan=null;index=-1;arrived=false},stage(i){return plan?.stages[i]||null},start(i){if(!plan||!plan.stages[i]||!(i===0&&index===-1||i===index||i===index+1&&arrived))return false;index=i;arrived=false;return true},arrive(){if(index<0||arrived)return false;arrived=true;return true},snapshot(){return plan?{name:plan.name,index,arrived,count:plan.stages.length,distance:plan.distance,complete:arrived&&index===plan.stages.length-1,stages:plan.stages.map(s=>({a:s.a,b:s.b,distance:s.distance}))}:null}}}
const api={split,retrieve,create,meters};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaJourney=api;
})(typeof window!=="undefined"?window:globalThis);