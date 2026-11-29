/* ROTA BR 0.10 — simulated public services and vulnerable road users. No live enforcement data. */
(function(root){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const parts={
 radar:[["box",.12,3,.12,0,1.5,0,"#929b9d"],["box",.5,.35,.32,0,2.9,0,"#d4b547"],["box",.22,.15,.06,0,2.9,-.19,"#263238"]],
 fuel:[["box",10,.28,7,0,3.7,0,"#e3ded3"],["box",10,.22,.18,0,3.54,-3.5,"#27856b"],...[-3,3].flatMap(x=>[["box",.24,3.55,.24,x,1.78,0,"#a2a7a5"],["box",.75,1.45,.65,x, .73,-1.4,"#e5e8e4"],["box",.48,.28,.04,x,1.1,-1.74,"#263c40"]])],
 policepost:[["box",3.4,2.7,3.1,0,1.35,0,"#deded5"],["box",3.6,.18,3.4,0,2.78,0,"#304764"],["box",3.3,.52,.06,0,2.1,-1.57,"#344f73"],["box",.8,1.9,.08,-.9,.95,-1.57,"#25363e"],["box",1.15,.85,.08,.65,1.55,-1.57,"#617f8c"]],
 police:[["box",1.82,.76,4.4,0,.68,0,"#e7e9e7"],["box",1.55,.58,2.35,0,1.30,-.15,"#304454"],["box",1.65,.13,2.2,0,1.64,-.15,"#e6e7e5"],["box",1.85,.20,4.3,0,.70,0,"#395c8d"],["box",.9,.13,.26,0,1.79,0,"#343d46"],["box",.42,.14,.28,-.24,1.86,0,"#f44b42","flash"],["box",.42,.14,.28,.24,1.86,0,"#428dff","flash"]],
 ambulance:[["box",2.05,1.6,5.1,0,1.15,0,"#f3f2e9"],["box",1.82,.65,.08,0,1.55,2.58,"#314955"],["box",2.08,.24,5.13,0,.98,0,"#d64139"],["box",.16,.66,.06,0,1.75,-2.58,"#c13d36"],["box",.66,.16,.06,0,1.75,-2.59,"#c13d36"],["box",1.3,.18,.3,0,2.15,1.8,"#f33d35","flash"]],
 cyclist:[["wheel",.65,.09,.65,0,.33,-.61,"#252b2e"],["wheel",.65,.09,.65,0,.33,.61,"#252b2e"],["box",.07,.08,1.16,0,.55,0,"#e2b444"],["box",.08,.6,.08,0,.65,.5,"#aeb6b8"],["box",.50,.07,.08,0,.98,.5,"#313b3c"],["box",.25,.52,.24,0,1.04,-.14,"#3889a8"],["sphere",.24,.25,.24,0,1.43,-.05,"#e6bc82"]],
 scooter:[["wheel",.24,.08,.24,0,.13,-.43,"#252a2e"],["wheel",.24,.08,.24,0,.13,.43,"#252a2e"],["box",.23,.08,.90,0,.23,0,"#477d78"],["box",.06,.94,.06,0,.72,.40,"#6b7779"],["box",.44,.055,.07,0,1.19,.40,"#263236"],["box",.25,.55,.21,0,1.27,-.12,"#ae6c4c"],["box",.19,.52,.17,0,.76,-.12,"#384754"],["sphere",.23,.25,.24,0,1.68,-.1,"#cfa67e"]],
 pedestrian:[["box",.27,.49,.20,0,1.13,0,"#678db1"],["box",.13,.66,.16,-.09,.49,0,"#38464e"],["box",.13,.66,.16,.09,.49,0,"#38464e"],["sphere",.24,.26,.23,0,1.55,0,"#c7a07b"]]
};
for(const type of ["police","ambulance"])for(const x of [-.76,.76])for(const z of [-1.55,1.55])parts[type].push(["wheel",.66,.25,.66,x,.33,z,"#272b30"]);
function create(length,station,limit,urban){let actors=[],events=[],last=new Set(),clock=0;
 const at=f=>clamp(length*f,30,length-25);
 for(const [i,f] of [.20,.68].entries())events.push({id:"radar"+i,kind:"radar",s:at(f),limit,offset:4.9});
 events.push({id:"service",kind:"fuel",s:station,offset:10},{id:"policepost",kind:"policepost",s:at(.38),offset:8},{id:"police",kind:"police",s:at(.38)+8,offset:5.2});
 for(const [kind,f,offset,speed] of [["ambulance",.08,-1.8,13],["cyclist",.12,4.05,3.5],["cyclist",.54,4.05,4.5],["scooter",.18,-4.25,3],["pedestrian",.10,5.3,1.15],["pedestrian",.24,-5.3,1.25]]){if(!urban&&["cyclist","scooter","pedestrian"].includes(kind))continue;actors.push({id:kind+actors.length,kind,s:at(f),offset,speed,dir:kind==="ambulance"||offset<0?-1:1})}
 // All roadside objects and actors are explicitly simulated, not OSM observations.
 return {events,actors,step(dt,previous,current,speedKmh,limitAt){clock+=dt;const notices=[];for(const a of actors){a.s+=a.dir*a.speed*dt;if(a.s<15)a.s=length-15;if(a.s>length-15)a.s=15}
 for(const e of events){if(e.kind==="radar"&&previous<e.s&&current>=e.s&&!last.has(e.id)){last.add(e.id);const limit=limitAt(e.s);notices.push({kind:"radar",over:speedKmh>limit+7,limit,amount:130})}}
 const emergency=actors.find(a=>a.kind==="ambulance"&&Math.abs(a.s-current)<80),vulnerable=actors.find(a=>["cyclist","scooter","pedestrian"].includes(a.kind)&&Math.abs(a.s-current)<30);
 const next=events.filter(e=>e.s>=current&&e.s-current<180).sort((a,b)=>a.s-b.s)[0];
 return {clock,notices,emergency:!!emergency,vulnerable:vulnerable?.kind||null,next}},snapshot(){return [...events,...actors].map(a=>({...a,flash:Math.floor(clock*4)%2===0}))}}
}
const api={parts,create};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaLife=api;
})(typeof window!=="undefined"?window:globalThis);