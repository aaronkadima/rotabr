/* Unified display and independent multi-pointer driving controls. */
(function(root){
"use strict";
function touchController(keys,onState=()=>{}){
 const pointers=new Map();
 function sync(){onState([...pointers.values()]);}
 return {down(id,key){const prev=pointers.get(id);if(prev===key)return;if(prev!==undefined){pointers.delete(id);if(![...pointers.values()].includes(prev))keys.delete(prev)}pointers.set(id,key);keys.add(key);sync()},up(id){if(!pointers.has(id))return;const key=pointers.get(id);pointers.delete(id);if(![...pointers.values()].includes(key))keys.delete(key);sync()},clear(){for(const key of pointers.values())keys.delete(key);pointers.clear();sync()},snapshot(){return [...pointers.entries()]}}
}
function mount(opts){
 const $=id=>document.getElementById(id),buttons=[...document.querySelectorAll("#touch [data-key]")],touch=touchController(opts.keys,held=>buttons.forEach(b=>b.classList.toggle("held",held.includes(b.dataset.key))));
 const mobile=matchMedia("(pointer:coarse)").matches||innerWidth<760;let quality="auto";
 function economy(){return quality==="economy"||(quality==="auto"&&mobile)}
 function applyQuality(){const low=economy();$("qualityMode").textContent="Qualidade: "+(quality==="auto"?"automática ("+(low?"leve":"completa")+")":low?"leve":"completa");opts.quality(low)}
 $("qualityMode").onclick=()=>{quality=quality==="auto"?"economy":quality==="economy"?"full":"auto";applyQuality()};
 function clear(){touch.clear();opts.keys.clear()}
 for(const b of buttons){
 b.addEventListener("pointerdown",e=>{e.preventDefault();e.stopPropagation();if(e.pointerType==="mouse"&&e.button!==0)return;try{b.setPointerCapture(e.pointerId)}catch{}touch.down(e.pointerId,b.dataset.key);opts.focus()});
 for(const event of ["pointerup","pointercancel","lostpointercapture"])b.addEventListener(event,e=>touch.up(e.pointerId));
 b.addEventListener("contextmenu",e=>e.preventDefault());
 }
 window.addEventListener("pointerup",e=>touch.up(e.pointerId));window.addEventListener("pointercancel",e=>touch.up(e.pointerId));window.addEventListener("blur",clear);document.addEventListener("visibilitychange",()=>{if(document.hidden)clear()});
 const dialogs=["settingsDialog","missionDialog","careerDialog","fleetDialog","companyDialog","mobilityDialog","routeAlternativesDialog","staffDialog","economyDialog","stationDialog"];
 function open(id){clear();if(!$(id).open)$(id).showModal()}
 function close(id){if($(id).open){clear();$(id).close();opts.focus()}}
 for(const id of dialogs){$(id).addEventListener("cancel",()=>clear());$(id).addEventListener("close",()=>{if(!opts.keys.size)opts.focus()})}
 $("settingsOpen").onclick=()=>open("settingsDialog");$("settingsClose").onclick=()=>close("settingsDialog");$("missionOpen").onclick=()=>open("missionDialog");$("missionClose").onclick=()=>close("missionDialog");
 $("dashBelt").onclick=$("touchBelt").onclick=()=>{opts.action("c");opts.focus()};
 $("brakeAssist").onclick=()=>opts.action("t");
 $("recoverCar").onclick=()=>{close("settingsDialog");opts.action("r")};
 function update(){const copy=(id,from)=>{$(id).textContent=$(from).textContent};copy("dashRoad","roadName");copy("dashManeuver","maneuver");copy("dashDistance","remaining");copy("dashProtection","belt");copy("dashSignal","signal");copy("dashMission","missionTitle");copy("dashInstruction","instruction");copy("dashPerf","perfStatus");$("dashBelt").textContent=$("belt").textContent.includes("Capacete")?"Capacete":"Cinto";$("brakeAssist").textContent="Frenagem assistida: "+($("autoBrake").checked?"on":"off");const w=$("weather").textContent,temperature=w.match(/-?\d+(?:[.,]\d+)?\s*°C/),time=w.match(/\b\d{2}:\d{2}\b/);$("dashTemp").textContent=temperature?.[0]||"— °C";$("dashTime").textContent=time?.[0]||"—:—";$("dashWeather").textContent=w.split(" · ")[1]||"Clima indisponível";document.body.classList.toggle("driving",opts.active());document.body.classList.toggle("economy",economy())}
 applyQuality();update();
 return {clear,update,closeSettings:()=>close("settingsDialog"),blocked:()=>dialogs.some(id=>$(id).open),economy,snapshot:()=>({mobile,quality,economy:economy(),pointers:touch.snapshot(),settings:$("settingsDialog").open})}
}
const api={touchController,mount};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaMobileUI=api;
})(typeof window!=="undefined"?window:globalThis);