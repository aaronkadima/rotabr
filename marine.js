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
 function snapshot(){return {phase,age,...pose(),moving:["boarding","sailing","disembarking"].includes(phase)}}
 function objects(){const p=pose();return [{id:"ferry-vessel",kind:"ferry",s:p.boatS,offset:0},{id:"pier-a",kind:"pier",s:A-6,offset:0},{id:"pier-b",kind:"pier",s:B+6,offset:0},...[[310,12],[345,-14],[660,14],[705,-14]].map(([s,offset],i)=>({id:"terminal"+i,kind:"terminal",s,offset})),...Array.from({length:12},(_,i)=>({id:"container"+i,kind:"container",s:300+(i%6)*8+(i>=6?380:0),offset:i%2?19:-19})),{id:"crane-a",kind:"portcrane",s:370,offset:24},{id:"crane-b",kind:"portcrane",s:650,offset:-24}]}
 return {interact,step,pose,constrain,snapshot,objects}
}
function onLand(s){return s<=A||s>=B}
const api={A,B,STOP,EXIT,parts,create,onLand};if(typeof module!=="undefined"&&module.exports)module.exports=api;else{root.RotaMarine=api;Object.assign(root.RotaLife.parts,parts)}
})(typeof window!=="undefined"?window:globalThis);