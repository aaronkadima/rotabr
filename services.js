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
const TOLL={s:750,approach:100,lanes:[-5.4,-1.8,1.8,5.4]};
function tollFee(v){return v.w<=1?4:v.l>7||v.m>=5000?24:v.l>5?12:8}
function tollLane(offset,dir=1){return dir*(Math.abs(offset)>=3.6?5.4:1.8)}
function tollMode(lane){return Math.abs(lane)>3?'manual':'electronic'}
function createToll(config=TOLL){const plaza={...TOLL,...config};const records=new Map(),gates=new Map(plaza.lanes.map(l=>[l,0]));let total=0,receipts=0,queues=[];const record=(id)=>{if(!records.has(id))records.set(id,{paid:false,dwell:0,lane:null});return records.get(id)};
 function boundary(c){return plaza.s-c.dir*(c.l/2+1)}
 function near(c){return (plaza.s-c.s)*c.dir>=0&&(plaza.s-c.s)*c.dir<=plaza.approach}
 function lane(c){const r=record(c.id);if(r.lane!==null)return r.lane;const l=tollLane(c.offset??c.lane,c.dir);if(near(c)&&Math.abs(c.s-plaza.s)<=30)r.lane=l;return l}
 function reset(id){records.delete(id)}
 function charge(c,v){const r=record(c.id);if(r.paid)return null;r.paid=true;r.lane=lane(c);const amount=tollFee(v);total+=amount;receipts++;return {ok:true,amount,message:'Pedágio '+(tollMode(r.lane)==='manual'?'manual':'eletrônico')+' pago · R$ '+amount}}
 function manual(c,v){if(!near(c)||Math.abs(c.s-boundary(c))>2.2)return null;const r=record(c.id);if(r.paid)return null;if(tollMode(lane(c))!=='manual')return {ok:false,message:'Faixa eletrônica · avance lentamente até a cancela.'};if(Math.abs(c.speed)>.28)return {ok:false,message:'Pare para pagar o pedágio manual.'};return charge(c,v)}
 function step(dt,cars,player,vehicle){let receipt=null;const actors=[...cars.filter(c=>!c.waiting),...(player?[player]:[])];for(const c of cars)if(c.waiting)reset(c.id);for(const c of actors){if(!near(c)&&((plaza.s-c.s)*c.dir)>plaza.approach){const r=records.get(c.id);if(r&&!r.paid)reset(c.id)}if(near(c))lane(c)}queues=plaza.lanes.map(l=>({lane:l,mode:tollMode(l),count:actors.filter(c=>near(c)&&lane(c)===l&&!record(c.id).paid&&Math.abs(c.speed)<3).length}));for(const l of plaza.lanes){const candidates=actors.filter(c=>near(c)&&lane(c)===l).sort((a,b)=>Math.abs(plaza.s-a.s)-Math.abs(plaza.s-b.s));const front=candidates[0];if(front){const r=record(front.id),dist=Math.abs(front.s-boundary(front)),electronic=tollMode(l)==='electronic';if(!r.paid&&dist<=2.2&&Math.abs(front.speed)<=(electronic?8.33:.28)){r.dwell+=dt;if(front.id==='player'){if(electronic&&r.dwell>=.5)receipt=charge(front,vehicle)}else if(r.dwell>=(electronic?.7:3))r.paid=true}else if(!r.paid)r.dwell=0}const open=actors.some(c=>record(c.id).paid&&lane(c)===l&&Math.abs(c.s-plaza.s)<c.l/2+5);const v=gates.get(l);gates.set(l,Math.max(0,Math.min(1,v+(open?1:-1)*dt*2)))}return receipt}
 function barriers(cars){return cars.filter(c=>!c.waiting&&near(c)&&(!record(c.id).paid||gates.get(lane(c))<.9)).map(c=>({s:plaza.s,dir:c.dir,carId:c.id,kind:'toll'}))}
 function constrain(c,next){const r=record(c.id);if(!near(c))return next;if(r.lane!==null)next.offset=Math.max(r.lane-.6,Math.min(r.lane+.6,next.offset));const stop=boundary(c);if((next.s-stop)*c.dir>0&&(c.s-stop)*c.dir<=0&&(!r.paid||gates.get(lane(c))<.9)){next.s=stop;next.speed=0}return next}
 function snapshot(){return {s:plaza.s,total,receipts,playerPaid:!!records.get('player')?.paid,lanes:queues.map(q=>({...q,gate:gates.get(q.lane)}))}}
 return {step,manual,barriers,constrain,snapshot,reset}}
function stationTariff(key,electric=false){let hash=0;for(const ch of String(key||"training"))hash=(hash*31+ch.charCodeAt(0))>>>0;return Math.round((electric?.8:2)*(.90+(hash%21)/100)*100)/100}
function refill(level,target,tariff,balance){if(![level,target,tariff,balance].every(Number.isFinite)||level<0||level>100||target<0||target>100||tariff<=0||target<=level)return {ok:false,message:"Selecione uma recarga acima do nível atual."};const amount=Math.ceil((target-level)*tariff*100)/100;if(balance<amount)return {ok:false,message:"Saldo insuficiente para abastecer."};return {ok:true,amount,level:target,message:"Energia reposta (simulação)"}}
const api={stationTariff,refill,create,parts,TOLL,tollFee,tollLane,tollMode,createToll};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.RotaServices=api;Object.assign(root.RotaLife.parts,parts)}
})(typeof window!=="undefined"?window:globalThis);