/* Educational service operations; real OSM points are informational only. */
(function(root){
"use strict";
const parts={
 toll:[["box",2.1,2.7,2.6,0,1.35,0,"#d4d9d4"],["box",2.25,.25,2.85,0,2.77,0,"#246d85"],["box",1.4,.85,.05,0,1.85,-1.32,"#36535e"],["box",.70,1.4,.05,0,.75,-1.34,"#526970"],["box",.18,1.1,.18,-1.25,.55,0,"#e5b948"]],
 weigh:[["box",3.2,.08,12,0,.04,0,"#7a8587"],["box",.14,.14,12,-1.55,.11,0,"#e2c761"],["box",.14,.14,12,1.55,.11,0,"#e2c761"],["box",.16,2.5,.16,2.1,1.25,-3,"#849395"],["box",.85,.45,.22,2.1,2.45,-3,"#29444c"]],
 hospital:[["box",5,3.2,4.5,0,1.6,0,"#d8d9d1"],["box",5.1,.25,4.7,0,3.26,0,"#527b83"],["box",.28,1.15,.04,0,2.45,-2.28,"#cf4a43"],["box",1.15,.28,.04,0,2.45,-2.29,"#cf4a43"],["box",1.2,1.9,.06,0,.95,-2.3,"#3d525c"]]
};
function create(length,training){
 const events=[],seen=new Set(),completed=new Set();
 function add(e){if(!e||seen.has(e.id)||!Number.isFinite(e.s)||e.s<10||e.s>length-10)return;seen.add(e.id);events.push({...e})}
 if(training){add({id:"training-toll",kind:"toll",s:length*.58,offset:5.5,source:"Circuito didático",simulated:true,fee:8});add({id:"training-weigh",kind:"weigh",s:length*.85,offset:1.8,source:"Circuito didático",simulated:true})}
 function nearby(s,distance=160){return events.filter(e=>!completed.has(e.id)&&Math.abs(e.s-s)<=distance).sort((a,b)=>Math.abs(a.s-s)-Math.abs(b.s-s))[0]||null}
 function interact(s,speed,vehicle,cargo){const e=nearby(s,12);if(!e||!e.simulated)return null;if(speed>1)return {ok:false,message:"Imobilize o veículo para atendimento."};if(e.kind==="toll"){completed.add(e.id);return {ok:true,amount:e.fee,message:"Pedágio didático pago · R$ "+e.fee}}if(e.kind==="weigh"){const kg=vehicle.m+(cargo?(vehicle.l>7?3500:vehicle.l>5?450:80):0);completed.add(e.id);return {ok:true,amount:0,message:"Pesagem simulada · "+Math.round(kg)+" kg (estimativa)"}}return null}
 return {events,add,nearby,interact,snapshot(){return events.filter(e=>e.simulated).map(e=>({...e,done:completed.has(e.id)}))},get completed(){return [...completed]}}
}
const api={create,parts};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.RotaServices=api;Object.assign(root.RotaLife.parts,parts)}
})(typeof window!=="undefined"?window:globalThis);