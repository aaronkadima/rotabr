/* Metric rearward projection for cockpit mirrors. This is a live schematic, not an optical reflection. */
(function(root){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function view(player,road,traffic,kind="center"){
 const yaw=player.yaw||0,dx=Math.sin(yaw),dz=Math.cos(yaw),rightX=dz,rightZ=-dx;
 const shift=kind==="left"?-1:kind==="right"?1:0,eyeX=player.x+rightX*shift*.95,eyeZ=player.z+rightZ*shift*.95;
 const f=kind==="center"?83:69,axis=kind==="center"?100:100;
 function project(p){const x=p.x-eyeX,z=p.z-eyeZ,depth=-(x*dx+z*dz),lat=x*rightX+z*rightZ;if(depth<1.2||depth>105)return null;return {x:axis+lat*f/depth-shift*16,y:26+1.35*f/depth,depth}}
 const offsets=player.roadHalfWidth===7.2?[-7.2,-3.6,0,3.6,7.2]:[-3.6,0,3.6];const lines=offsets.map(offset=>road.map(n=>project({x:n.x+n.nx*offset,z:n.z+n.nz*offset})).filter(Boolean));
 const cars=traffic.filter(c=>!c.waiting).map(c=>{const p=project(c);return p?{...p,id:c.id,w:clamp(c.w*f/p.depth,2,50),h:clamp(c.h*f/p.depth,2,45),color:c.color||"#a9b6b7",front:Math.cos((c.yaw||0)-yaw)>.3}:null}).filter(c=>c&&c.x>-40&&c.x<240).sort((a,b)=>b.depth-a.depth);
 const nearby=traffic.filter(c=>!c.waiting).map(c=>{const x=c.x-player.x,z=c.z-player.z;return {id:c.id,long:x*dx+z*dz,lat:x*rightX+z*rightZ,l:c.l||4,w:c.w||1.8}});
 const blind=nearby.some(c=>c.long>=-12-c.l/2&&c.long<=3+c.l/2&&Math.abs(c.lat)>Math.max(.5,(player.w||1.8)/2-c.w/2)&&Math.abs(c.lat)<5&& (shift===0||Math.sign(c.lat)===shift));
 return {lines,offsets,cars,blind,nearest:cars.length?Math.round(Math.min(...cars.map(c=>c.depth))):null}
}
function markup(v,night=false){
 const fmt=n=>Number(n).toFixed(1),poly=points=>points.map(p=>fmt(p.x)+","+fmt(p.y)).join(" ");
 let out='<rect width="200" height="60" fill="'+(night?"#182c3b":"#83b4cb")+'"/><rect y="26" width="200" height="34" fill="'+(night?"#253b36":"#657e60")+'"/>';
 const a=v.lines[0],b=v.lines[v.lines.length-1];if(a.length>1&&b.length>1)out+='<polygon points="'+poly([...a,...b.slice().reverse()])+'" fill="#454f55"/>';
 for(let i=0;i<v.lines.length;i++){const l=v.lines[i];if(l.length>1)out+='<polyline points="'+poly(l)+'" fill="none" stroke="'+(i===Math.floor(v.lines.length/2)?"#d9bd65":"#e7ece7")+'" stroke-width="1" '+(i>0&&i<v.lines.length-1?'stroke-dasharray="3 3"':'')+'/>'}
 for(const c of v.cars){const x=c.x-c.w/2,y=c.y-c.h;const color=/^#[0-9a-f]{6}$/i.test(c.color)?c.color:"#a9b6b7";out+='<g transform="translate('+fmt(x)+' '+fmt(y)+')"><rect width="'+fmt(c.w)+'" height="'+fmt(c.h)+'" rx="1" fill="'+color+'" stroke="#243038" stroke-width=".5"/><rect x="'+fmt(c.w*.12)+'" y="'+fmt(c.h*.1)+'" width="'+fmt(c.w*.76)+'" height="'+fmt(c.h*.34)+'" fill="#263e4c"/><path d="M'+fmt(c.w*.12)+' '+fmt(c.h*.8)+'h'+fmt(c.w*.2)+' M'+fmt(c.w*.68)+' '+fmt(c.h*.8)+'h'+fmt(c.w*.2)+'" stroke="'+(c.front?"#fff1bc":"#e9534a")+'" stroke-width="1.2"/></g>'}
 return out;
}
const api={view,markup};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaMirrors=api;
})(typeof window!=="undefined"?window:globalThis);