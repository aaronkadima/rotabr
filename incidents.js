/* Simulated temporary road incidents; never claims live highway observations. */
(function(root){
"use strict";
const definitions=[
 {kind:"works",name:"Obras na pista",fraction:.24,duration:65,limit:30,block:true},
 {kind:"breakdown",name:"Veículo avariado",fraction:.48,duration:50,limit:40,block:true},
 {kind:"debris",name:"Objeto na pista",fraction:.71,duration:35,limit:25,block:true}];
const parts={
 incidentSign:[["box",.1,1.65,.1,0,.825,0,"#8e9797"],["box",.85,.85,.09,0,1.75,0,"#e9a442"],["box",.11,.48,.025,0,1.79,-.06,"#302b24"],["box",.11,.11,.025,0,1.43,-.06,"#302b24"]],
 incidentCone:[["box",.46,.07,.46,0,.035,0,"#3b4245"],["box",.27,.19,.27,0,.16,0,"#f07832"],["box",.2,.12,.2,0,.315,0,"#f5f3e9"],["box",.12,.21,.12,0,.48,0,"#f07832"]],
 incidentBarrier:[["box",2.8,.16,.32,0,.65,0,"#eea445"],["box",2.8,.14,.32,0,1.05,0,"#f1d8a0"],...[-1.1,1.1].map(x=>["box",.18,1.17,.4,x,.585,0,"#555c60"]),...[-.85,0,.85].map(x=>["box",.34,.14,.035,x,1.05,-.18,"#d85f36"]),["box",.22,.17,.22,0,1.26,0,"#ffb43d","flash"]],
 incidentCar:[["box",1.78,.72,4.1,0,.66,0,"#b0b9bf"],["box",1.48,.64,2.1,0,1.24,-.18,"#415c6c"],["box",1.5,.12,2,0,1.6,-.18,"#b0b9bf"],...[-.68,.68].flatMap(x=>[["wheel",.62,.23,.62,x,.31,-1.32,"#25292c"],["wheel",.62,.23,.62,x,.31,1.32,"#25292c"],["box",.28,.12,.05,x,.78,-2.08,"#e69b35","flash"]])],
 incidentDebris:[["box",.95,.45,.8,0,.23,0,"#77604d"],["box",.55,.25,.7,.35,.15,.42,"#a08a70"],["box",.45,.18,.5,-.35,.10,-.34,"#51514b"]]};
function create(length,{enabled=true}={}){
 let clock=0;const events=enabled&&length>=500?definitions.map((d,i)=>({...d,id:"incident-"+i,s:Math.round(length*d.fraction),state:"pending",started:null,cleared:null})):[];let notices=[];
 function step(dt,player,traffic=[]){if(!Number.isFinite(dt)||dt<=0)return;clock+=dt;notices=[];for(const e of events){if(e.state==="pending"&&player.s>e.s+15){e.state="skipped";continue}if(e.state==="pending"&&e.s-player.s>=45&&e.s-player.s<=260&&!traffic.some(c=>!c.waiting&&Math.abs(c.s-e.s)<18&&c.dir===1)){e.state="active";e.started=clock;notices.push({...e})}if(e.state==="active"&&clock-e.started>=e.duration){e.state="cleared";e.cleared=clock;notices.push({...e})}}return notices.slice()}
 function active(){return events.filter(e=>e.state==="active")}
 function nearby(s){return active().filter(e=>e.s>=s-12&&e.s-s<=400).sort((a,b)=>a.s-b.s)[0]||null}
 function barriers(){return active().filter(e=>e.block).map(e=>({s:e.s-3,dir:1,incident:true}))}
 function objects(){return active().flatMap(e=>{const at=(kind,s,offset)=>({id:e.id+"-"+kind+"-"+s,kind,s,offset,dir:1,flash:Math.floor(clock*4)%2===0});return [at("incidentSign",e.s-45,4.35),...Array.from({length:5},(_,i)=>at("incidentCone",e.s-20+i*4,.35+i*.3)),at(e.kind==="works"?"incidentBarrier":e.kind==="breakdown"?"incidentCar":"incidentDebris",e.s,1.8)]})}
 function obstacle(s,offset,w,l){return active().find(e=>Math.abs(e.s-s)<(l+ (e.kind==="breakdown"?4.1:1.0))/2+.3&&Math.abs(offset-1.8)<(w+(e.kind==="works"?2.8:e.kind==="breakdown"?1.78:1.3))/2)||null}
 return {step,nearby,barriers,objects,obstacle,snapshot:()=>({clock,events:events.map(e=>({...e,remaining:e.state==="active"?Math.max(0,e.duration-(clock-e.started)):0})),notices:notices.slice()})}
}
const api={create,parts,definitions};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaIncidents=api;
})(typeof window!=="undefined"?window:globalThis);