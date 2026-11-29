/* Local vehicle ownership and preventive maintenance. All prices and wear rates are fictional. */
(function(root){
"use strict";
const catalog={hatch:{price:0,service:120,interval:100},moto:{price:1200,service:70,interval:80},pickup:{price:2800,service:230,interval:150},van:{price:3500,service:180,interval:150},truck:{price:6500,service:420,interval:200}};
const finite=(n,max=1e9)=>Number.isFinite(n)?Math.max(0,Math.min(max,n)):0;
function create(wallet,save=()=>{}){
 const raw=wallet.fleet&&typeof wallet.fleet==="object"?wallet.fleet:{},owned={};
 for(const k of Object.keys(catalog)){const r=raw[k];if(k==="hatch"||r?.owned===true){const km=finite(r?.km),wear=finite(r?.wear,100);owned[k]={owned:true,km,wear,services:Math.floor(finite(r?.services)),spent:finite(r?.spent)}}}
 wallet.fleet=owned;
 function buy(k){const c=catalog[k];if(!c)return {ok:false,message:"Veículo inválido."};if(owned[k])return {ok:false,message:"Veículo já adquirido."};if(!Number.isFinite(wallet.money)||wallet.money<c.price)return {ok:false,message:"Saldo insuficiente. O empréstimo didático continua disponível."};wallet.money-=c.price;owned[k]={owned:true,km:0,wear:0,services:0,spent:c.price};save();return {ok:true,amount:c.price,message:"Veículo adquirido."}}
 function drive(k,meters,{wet=0,off=false,brake=false}={}){const r=owned[k],c=catalog[k];if(!r||!c||!Number.isFinite(meters)||meters<=0||meters>200)return;r.km+=meters/1000;r.wear=Math.min(100,r.wear+meters/1000/c.interval*100*(1+.4*finite(wet,1)+(off?.8:0)+(brake?.15:0)))}
 function quote(k){const r=owned[k],c=catalog[k];return !r||!c||r.wear<.1?0:Math.max(1,Math.ceil(c.service*r.wear/100))}
 function maintain(k){if(wallet.staff?.jobs?.some(j=>j.vehicle===k))return {ok:false,message:"Veículo em operação autônoma."};const r=owned[k],amount=quote(k);if(!r||!amount)return {ok:false,message:"Nenhuma manutenção necessária."};if(!Number.isFinite(wallet.money)||wallet.money<amount)return {ok:false,message:"Saldo insuficiente."};wallet.money-=amount;r.wear=0;r.services++;r.spent+=amount;save();return {ok:true,amount,message:"Manutenção concluída."}}
 function snapshot(){return Object.fromEntries(Object.entries(catalog).map(([k,c])=>[k,{...c,owned:!!owned[k],km:owned[k]?.km||0,condition:100-(owned[k]?.wear||0),services:owned[k]?.services||0,spent:owned[k]?.spent||0,quote:quote(k)}]))}
 return {buy,drive,maintain,snapshot,flush:save,owns:k=>!!owned[k]}
}
function mount(fleet,opts){const $=id=>document.getElementById(id),dialog=$("fleetDialog"),money=n=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0}),el=(tag,t)=>{const n=document.createElement(tag);n.textContent=t;return n};
 function render(){const rows=$("fleetList");rows.replaceChildren();$("fleetBalance").textContent=money(opts.balance());$("fleetHint").textContent=opts.active()?"Encerre a operação para adquirir veículos ou realizar manutenção.":"Aquisição opcional: os cinco veículos continuam disponíveis por empréstimo.";for(const [k,v] of Object.entries(fleet.snapshot())){const card=el("section","");card.className="fleet-card";card.append(el("h3",opts.names[k]),el("small",v.owned?(opts.reserved?.(k)?"Em operação · ":"Próprio · ")+v.km.toFixed(2)+" km":"Empréstimo didático disponível"));if(v.owned){const p=document.createElement("progress");p.max=100;p.value=v.condition;card.append(p,el("small","Condição estimada "+v.condition.toFixed(1)+"% · "+v.services+" manutenção(ões)"),el("small","Investimento acumulado "+money(v.spent)))}else card.append(el("small","Aquisição "+money(v.price)));const b=el("button",v.owned?"Manutenção · "+money(v.quote):"Adquirir · "+money(v.price));b.type="button";b.dataset.fleet=k;b.disabled=opts.active()||opts.reserved?.(k)||(v.owned?v.quote===0:opts.balance()<v.price);b.onclick=()=>{if(opts.active())return;const result=v.owned?fleet.maintain(k):fleet.buy(k);$("fleetStatus").textContent=result.message;render()};card.append(b);rows.append(card)}}
 function open(){opts.clear();render();if(!dialog.open)dialog.showModal()}
 $("fleetOpen").onclick=$("fleetGarage").onclick=open;$("fleetClose").onclick=()=>{opts.clear();dialog.close();opts.focus()};return {render,open}
}
const api={catalog,create,mount};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaFleet=api;
})(typeof window!=="undefined"?window:globalThis);