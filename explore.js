/* Free exploration across validated road segments, no synthetic geometry or delivery rewards. */
(function(root){
"use strict";
function create(){let trip=null,serial=0;
 return {begin(meta,carry=false){if(!carry||!trip)trip={id:++serial,segments:0,distance:0,vehicle:meta.vehicle,visited:[],arrived:false};trip.segments++;trip.arrived=false;trip.visited.push({name:String(meta.name).slice(0,150),a:meta.a.slice(),b:meta.b.slice()});trip.visited=trip.visited.slice(-20);return this.snapshot()},drive(m){if(trip&&Number.isFinite(m)&&m>=0&&m<=200)trip.distance+=m},arrive(){if(!trip||trip.arrived)return false;trip.arrived=true;return true},end(){trip=null},snapshot(){return trip?{...trip,visited:trip.visited.map(x=>({...x,a:x.a.slice(),b:x.b.slice()}))}:null}}
}
function continuation(current,chosen,vehicle,meters){return !!current&&chosen.custom&&chosen.b&&current.vehicle===vehicle&&meters(current.a,chosen.a)<=5}
async function preflight(c,R,C,request,storage,progress=()=>{}){const key=C.cacheKey(c);let result;try{result=JSON.parse(storage?.getItem(key)||"null");R.validate(result,c)}catch{result=null}if(!result)result=await R.retrieve(c,request,progress);R.validate(result,c);if(C.meters(result.coords[0],c.a)>100)throw Error("A origem roteada ficou a mais de 100 m do veículo. Escolha uma via próxima.");try{storage?.setItem(key,JSON.stringify(result))}catch{}return result}
const api={create,continuation,preflight};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaExplore=api;
})(typeof window!=="undefined"?window:globalThis);