/* Unified display and independent multi-pointer driving controls. */
(function(root){
"use strict";
function touchController(keys,onState=()=>{}){
 const pointers=new Map();
 function sync(){onState([...pointers.values()]);}
 return {down(id,key){const prev=pointers.get(id);if(prev===key)return;if(prev!==undefined){pointers.delete(id);if(![...pointers.values()].includes(prev))keys.delete(prev)}pointers.set(id,key);keys.add(key);sync()},up(id){if(!pointers.has(id))return;const key=pointers.get(id);pointers.delete(id);if(![...pointers.values()].includes(key))keys.delete(key);sync()},clear(){for(const key of pointers.values())keys.delete(key);pointers.clear();sync()},snapshot(){return [...pointers.entries()]}}
}
function adaptiveResolution(apply){
 let level=1.25,slow=0,fast=0;
 return {reset(){level=1.25;slow=fast=0;apply(level)},sample(ms,enabled){
 if(!enabled||!Number.isFinite(ms)||ms<=0||ms>250){slow=fast=0;return level}
 if(ms>40){slow+=ms;fast=0}else if(ms<24){fast+=ms;slow=0}else{slow=fast=0}
 if(slow>=1200&&level<2){level=Math.min(2,level+.25);slow=fast=0;apply(level)}
 else if(fast>=4000&&level>1.25){level=Math.max(1.25,level-.25);slow=fast=0;apply(level)}
 return level
 }}
}
// Yield between bounded batches without exposing a partially initialized mission.
async function progressiveBatch(count,build,{batch=3,yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0)),valid=()=>true,progress=()=>{}}={}){
 if(!Number.isInteger(count)||count<0||!Number.isInteger(batch)||batch<1)throw new RangeError("Invalid batch");
 for(let i=0;i<count;i++){
  if(!valid())return false;
  build(i);
  if((i+1)%batch===0||i+1===count){progress(i+1,count);if(i+1<count)await yieldTask()}
 }
 return valid();
}
function mount(opts){
 const $=id=>document.getElementById(id),buttons=[...document.querySelectorAll("#touch [data-key]")],touch=touchController(opts.keys,held=>buttons.forEach(b=>b.classList.toggle("held",held.includes(b.dataset.key))));
 const isMobile=()=>matchMedia("(pointer:coarse)").matches||innerWidth<760;let mobile=isMobile(),landscape=innerWidth>innerHeight,quality="auto";const captured=new Map();
 function economy(){return quality==="economy"||(quality==="auto"&&mobile)}
 function applyQuality(){const low=economy();$("qualityMode").textContent="Qualidade: "+(quality==="auto"?"automática ("+(low?"leve":"completa")+")":low?"leve":"completa");opts.quality(low)}
 $("qualityMode").onclick=()=>{quality=quality==="auto"?"economy":quality==="economy"?"full":"auto";applyQuality()};
 function clear(){captured.clear();touch.clear();opts.keys.clear()}
 for(const b of buttons){
 b.addEventListener("pointerdown",e=>{e.preventDefault();e.stopPropagation();if(e.pointerType==="mouse"&&e.button!==0)return;try{b.setPointerCapture(e.pointerId)}catch{}captured.set(e.pointerId,b.parentElement);touch.down(e.pointerId,b.dataset.key);opts.focus()});
 b.addEventListener("pointermove",e=>{const group=captured.get(e.pointerId);if(!group)return;const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest("#touch [data-key]");if(hit&&hit.parentElement===group)touch.down(e.pointerId,hit.dataset.key)});
 for(const event of ["pointerup","pointercancel","lostpointercapture"])b.addEventListener(event,e=>{captured.delete(e.pointerId);touch.up(e.pointerId)});
 b.addEventListener("contextmenu",e=>e.preventDefault());
 }
 const release=e=>{captured.delete(e.pointerId);touch.up(e.pointerId)};window.addEventListener("pointerup",release);window.addEventListener("pointercancel",release);window.addEventListener("blur",clear);window.addEventListener("resize",()=>{const next=isMobile(),side=innerWidth>innerHeight;if(side!==landscape||next!==mobile){clear();landscape=side;if(next!==mobile){mobile=next;if(quality==="auto")applyQuality()}update()}});document.addEventListener("visibilitychange",()=>{if(document.hidden)clear()});
 const dialogs=["settingsDialog","missionDialog","careerDialog","fleetDialog","companyDialog","mobilityDialog","routeAlternativesDialog","staffDialog","economyDialog","stationDialog"];
 function open(id){clear();if(!$(id).open)$(id).showModal()}
 function close(id){if($(id).open){clear();$(id).close();opts.focus()}}
 for(const id of dialogs){$(id).addEventListener("cancel",()=>clear());$(id).addEventListener("close",()=>{if(!opts.keys.size)opts.focus()})}
 $("settingsOpen").onclick=()=>open("settingsDialog");$("settingsClose").onclick=()=>close("settingsDialog");$("missionOpen").onclick=()=>open("missionDialog");$("missionClose").onclick=()=>close("missionDialog");
 $("dashBelt").onclick=$("touchBelt").onclick=()=>{opts.action("c");opts.focus()};
 $("brakeAssist").onclick=()=>opts.action("t");
 $("recoverCar").onclick=()=>{close("settingsDialog");opts.action("r")};
 function update(){const set=(id,value)=>{const e=$(id),v=String(value);if(e.textContent!==v)e.textContent=v},copy=(id,from)=>set(id,$(from).textContent);copy("dashRoad","roadName");copy("dashManeuver","maneuver");copy("dashDistance","remaining");copy("dashProtection","belt");copy("dashSignal","signal");copy("dashMission","missionTitle");copy("dashInstruction","instruction");copy("dashPerf","perfStatus");set("dashBelt",$("belt").textContent.includes("Capacete")?"Capacete":"Cinto");set("brakeAssist","Frenagem assistida: "+($("autoBrake").checked?"on":"off"));const w=$("weather").textContent,temperature=w.match(/-?\d+(?:[.,]\d+)?\s*°C/),time=w.match(/\b\d{2}:\d{2}\b/);set("dashTemp",temperature?.[0]||"— °C");set("dashTime",time?.[0]||"—:—");set("dashWeather",w.split(" · ")[1]||"Clima indisponível");document.body.classList.toggle("driving",opts.active());document.body.classList.toggle("economy",economy())}
 applyQuality();update();
 return {clear,update,closeSettings:()=>close("settingsDialog"),blocked:()=>dialogs.some(id=>$(id).open),economy,snapshot:()=>({mobile,quality,economy:economy(),pointers:touch.snapshot(),settings:$("settingsDialog").open})}
}
const api={touchController,adaptiveResolution,progressiveBatch,mount};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaMobileUI=api;
})(typeof window!=="undefined"?window:globalThis);