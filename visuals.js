/* Original procedural material library, shared by both renderers. */
(function(root){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function random(seed){let v=seed>>>0;return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296}}
const GROUND_PALETTES={amazon:[65,96,57],cerrado:[145,139,79],caatinga:[163,148,109],atlantic:[87,119,71],pantanal:[119,143,91],pampa:[140,151,91]};
function pixels(kind,variant="natural",size=256){
 const rng=random(435+kind.length*71),data=new Uint8ClampedArray(size*size*4),night=variant==="night";
 const base=kind==="asphalt"?(night?[48,52,62]:[83,86,87]):kind==="roadedge"?(night?[43,46,49]:[103,102,96]):kind==="grass"?((Object.hasOwn(GROUND_PALETTES,variant)?GROUND_PALETTES[variant]:null)||(night?[40,56,45]:variant==="urban"?[133,151,104]:[94,121,69])):kind==="woodland"?(night?[31,49,39]:variant==="urban"?[88,117,76]:[65,100,57]):kind==="concrete"?[163,159,149]:kind==="bark"?[103,79,58]:kind==="leaf"?[53,95,48]:variant==="urban"?[185,179,165]:night?[78,84,99]:[177,169,148];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 let n=(rng()-.5)*(kind==="asphalt"?36:kind==="grass"?49:kind==="leaf"?50:22),r=base[0]+n,g=base[1]+n,b=base[2]+n;
 const u=2*Math.PI*x/size,v=2*Math.PI*y/size;
 if(kind==="asphalt"){const coarse=6*Math.sin(4*u)*Math.sin(6*v)+4*Math.sin(11*u+7*v)+3*Math.cos(19*u-13*v);r+=coarse;g+=coarse;b+=coarse;const grain=rng();if(grain<.035)r+=27,g+=27,b+=27;else if(grain>.975)r-=20,g-=20,b-=20}
 if(kind==="grass"){const patch=10*Math.sin(3*u+2*v)*Math.cos(5*v)+5*Math.sin(13*u-9*v),soil=Math.max(0,Math.sin(2*u+v)*Math.cos(u-3*v)-.44)*22;r+=patch*.85+soil;g+=patch-soil*.35;b+=patch*.55+soil*.20}
 if(kind==="woodland"){const mass=14*Math.sin(3*u+v)*Math.cos(2*v-u)+9*Math.cos(7*u-5*v)+5*Math.sin(13*u+11*v),shadow=Math.max(0,Math.sin(5*u+2*v)*Math.sin(4*v-u)-.32)*16;r+=mass*.72-shadow;g+=mass-shadow;b+=mass*.55-shadow*.72}
 if(kind==="roadedge"){const grain=8*Math.sin(7*u+3*v)+5*Math.cos(17*u-11*v),patch=7*Math.sin(2*u-3*v)*Math.cos(3*v);r+=grain+patch;g+=grain+patch*.8;b+=grain+patch*.55}
 if(kind==="concrete"){const mottling=5*Math.sin(3*u-4*v)+4*Math.cos(11*u+7*v);r+=mottling;g+=mottling;b+=mottling;}
 if(kind==="bark"){let stripe=Math.sin(x*Math.PI*36/size+Math.sin(y*Math.PI*4/size)*1.3)*18;r+=stripe;g+=stripe*.7;b+=stripe*.5}
 if(kind==="facade"){let u=x/size*4%1,v=y/size*4%1;if(v<.045){r-=17;g-=17;b-=17}if(u>.18&&u<.82&&v>.16&&v<.76){const border=u<.23||u>.77||v<.22||v>.69;if(border){r-=30;g-=30;b-=30}else if(night&&((Math.floor(x*4/size)+Math.floor(y*4/size)*3)%7===0)){r=174+n;g=146+n;b=86+n}else{r=72+n;g=96+n;b=106+n;if(night)r*=.55,g*=.55,b*=.65}if(Math.abs(u-.5)<.018){r+=35;g+=35;b+=35}}}
 const i=(y*size+x)*4;data[i]=clamp(r,0,255);data[i+1]=clamp(g,0,255);data[i+2]=clamp(b,0,255);data[i+3]=255
 }return {width:size,height:size,data}
}
function normalMap(img,strength=1.5){let {width:w,height:h,data}=img,out=new Uint8ClampedArray(data.length),at=(x,y)=>data[(((y+h)%h)*w+(x+w)%w)*4]/255;for(let y=0;y<h;y++)for(let x=0;x<w;x++){let dx=(at(x-1,y)-at(x+1,y))*strength,dy=(at(x,y-1)-at(x,y+1))*strength,l=Math.hypot(dx,dy,1),i=(y*w+x)*4;out[i]=127.5*(dx/l+1);out[i+1]=127.5*(dy/l+1);out[i+2]=127.5*(1/l+1);out[i+3]=255}return {width:w,height:h,data:out}}
function canvas(img){let c=document.createElement("canvas");c.width=img.width;c.height=img.height;c.getContext("2d").putImageData(new ImageData(img.data,img.width,img.height),0,0);return c}
function babylon(B,scene,material,kind,u=1,v=1,variant="natural"){const img=pixels(kind,variant),tx=(name,source)=>{let t=new B.DynamicTexture(name,{width:source.width,height:source.height},scene,true);t.getContext().putImageData(new ImageData(source.data,source.width,source.height),0,0);t.update(false);t.wrapU=t.wrapV=B.Texture.WRAP_ADDRESSMODE;t.uScale=u;t.vScale=v;return t};material.albedoColor=B.Color3.White();material.albedoTexture=tx(kind+" albedo",img);material.bumpTexture=tx(kind+" normal",normalMap(img,kind==="asphalt"?2.8:1.4));material.bumpTexture.level=kind==="asphalt"?.65:.35;return material}
function treeParts(seed=1,h=6){const r=random(seed),parts=[{shape:"trunk",x:0,y:h*.32,z:0,w:h*.055,h:h*.64,l:h*.055,color:"#795d43"}];for(let i=0;i<5;i++){let a=i*Math.PI*2/5+r()*.6,d=i===0?0:h*.14;parts.push({shape:"crown",x:Math.cos(a)*d,y:h*(.70+r()*.15),z:Math.sin(a)*d,w:h*(.38+r()*.10),h:h*(.38+r()*.17),l:h*(.38+r()*.10),color:["#426e3e","#557b43","#355e39","#60864b","#487343"][i]})}return parts}
/* Artistic vegetation presets, not a geographic biome boundary dataset. */
const BIOMES={amazon:{name:'Amazônia',ground:'#526d46',colors:['#265b36','#397243','#48834a'],min:8,max:17,density:.95,spread:.48,crown:.48,trunk:.68},cerrado:{name:'Cerrado',ground:'#a29a58',colors:['#66783c','#84954c','#586c3a'],min:3,max:8,density:.68,spread:.75,crown:.32,trunk:.52},caatinga:{name:'Caatinga',ground:'#b4a17a',colors:['#83905a','#9b9b68','#627344'],min:2,max:5,density:.38,spread:.66,crown:.25,trunk:.58},atlantic:{name:'Mata Atlântica',ground:'#60794a',colors:['#315e3b','#477d46','#659253'],min:5,max:13,density:.88,spread:.52,crown:.49,trunk:.64},pantanal:{name:'Pantanal',ground:'#829b72',colors:['#527e44','#6e9453','#3f7045'],min:4,max:10,density:.55,spread:.67,crown:.38,trunk:.63},pampa:{name:'Pampa',ground:'#a0a868',colors:['#677f42','#8da45f','#557747'],min:3,max:7,density:.18,spread:.62,crown:.39,trunk:.58}};
function biomePreset(key,override='auto'){if(Object.prototype.hasOwnProperty.call(BIOMES,override))return {key:override,...BIOMES[override],source:'seleção manual · artística'};const mapping={belem:'amazon',brasilia:'cerrado',bh:'atlantic',recife:'atlantic',curitiba:'atlantic',rio:'atlantic',serra:'atlantic',porto:'atlantic'},id=mapping[key]||'atlantic';return {key:id,...BIOMES[id],source:mapping[key]?'perfil regional aproximado':'perfil visual genérico · não classificado'}}
function treeForm(seed,biome='atlantic',hint=''){
 if(hint==='palm'||hint==='conifer')return hint;
 const r=random(seed^0x21fba7)(),forms={amazon:['tall','tall','broad','palm'],atlantic:['tall','broad','broad','palm'],cerrado:['broad','open','open','broad'],caatinga:['open','open','broad','open'],pantanal:['broad','palm','open','broad'],pampa:['broad','open','broad','conifer']},p=forms[biome]||forms.atlantic;
 return p[Math.floor(r*p.length)]
}
function regionalTree(seed,h,biome='atlantic',economy=false,hint=''){
 const p=BIOMES[biome]||BIOMES.atlantic,r=random(seed),height=clamp(Number(h)||p.min,2,24),form=treeForm(seed,biome,hint),parts=[],add=(shape,x,y,z,w,H,l,color,rx=0,ry=0,rz=0,sway=0)=>parts.push({shape,x,y,z,w,h:H,l,color,rx,ry,rz,sway,form});
 const bark='#795d43',col=i=>p.colors[i%p.colors.length],trunkH=height*(form==='palm'?.83:form==='conifer'?.84:p.trunk),width=height*(form==='palm'?.035:.055);
 add('trunk',0,trunkH/2,0,width,trunkH,width,bark);
 if(form==='palm'){const n=economy?5:9;for(let i=0;i<n;i++){const a=i*Math.PI*2/n+r()*.14,d=height*.145;add('frond',Math.sin(a)*d,height*.85+(r()-.5)*height*.04,Math.cos(a)*d,height*.095,height*.045,height*.34,col(i),-.15-r()*.20,a,0,1)}return parts}
 if(form==='conifer'){const n=economy?2:4;for(let i=0;i<n;i++){const t=i/(n-1),w=height*(.43-.22*t);add('cone',0,height*(.53+.35*t),0,w,height*.34,w,col(i),0,r(),0,.5)}return parts}
 const n=economy?2:form==='open'?5:6,spread=height*p.spread*(form==='broad'?1.22:form==='tall'?.78:1.0),crown=height*p.crown*(form==='tall'?1.06:form==='open'?.65:.83);
 for(let i=0;i<n;i++){const a=i*Math.PI*2/n+r()*.35,d=i===0?0:spread*(.30+r()*.15),x=Math.cos(a)*d,z=Math.sin(a)*d,y=height*(p.trunk+.08+r()*.13)+(form==='tall'&&i===0?height*.05:0);
 if(!economy&&i>0){const bottom=height*.36,dy=y-bottom,L=Math.hypot(x,dy,z);add('branch',x/2,(y+bottom)/2,z/2,width*.55,L,width*.55,bark,Math.atan2(z,dy),0,-Math.atan2(x,Math.hypot(dy,z)),.1)}
 add('crown',x,y,z,spread*(.70+r()*.22),crown*(.86+r()*.23),spread*(.68+r()*.25),col(i),0,a,0,.65+r()*.35)}
 return parts
}
function foliageMotion(t,wind=0,seed=0){const w=clamp(Number.isFinite(wind)?wind:0,0,80)/80,time=Number.isFinite(t)?t:0,p=(seed%101)*.17,a=.009+.065*w;return {x:Math.sin(time*(.72+w*.8)+p)*a,z:Math.sin(time*(.48+w*.6)+p*1.7)*a*.65}}
/* Continuous artistic lighting; independent of weather/vehicle physics. */
// Shared pole geometry and smooth twilight intensity; dimensions are illustrative.
// Illustrative galvanized rail profile, not a certified roadside safety design.
function guardrailParts(length,low=false){
 if(!Number.isFinite(length)||length<.5||length>12.01)return [];
 const parts=[{kind:"beam",x:0,y:.65,z:0,w:.13,h:.30,l:length,color:"#a4aeb0"}];
 if(!low)for(const y of [.56,.74])parts.push({kind:"rib",x:0,y,z:0,w:.18,h:.055,l:length,color:"#bcc3c2"});
 const n=Math.max(1,Math.ceil(length/(low?4:2)));
 for(let j=0;j<n;j++)parts.push({kind:"post",x:0,y:.35,z:-length/2+(j+.5)*length/n,w:.10,h:.70,l:.10,color:"#828d91"});
 return parts;
}
function streetLampParts(h=6,arm=1.1){
 if(!Number.isFinite(h)||h<3||h>15||!Number.isFinite(arm)||arm<0||arm>2)return [];
 return [{kind:"pole",x:0,y:h/2,z:0,w:.15,h:h,l:.15,color:"#858e91"},{kind:"arm",x:0,y:h-.15,z:arm/2,w:.13,h:.13,l:Math.max(.13,arm),color:"#858e91"},{kind:"head",x:0,y:h-.20,z:arm,w:.46,h:.16,l:.62,color:"#e6d3a0"}]
}
function streetLampLevel(day,cloud=0){const d=clamp(Number.isFinite(day)?day:1,0,1),c=clamp(Number.isFinite(cloud)?cloud:0,0,1),t=clamp((.48+.10*c-d)/.42,0,1);return t*t*(3-2*t)}
// Approximate pavement effects for a vector-map renderer, not ray-traced shadows.
function headlightFootprint(v,wet=0,visibility=5000,low=false){
 if(!v||![v.w,v.l,v.h].every(Number.isFinite)||v.w<=0||v.l<=0||v.h<=0)return null;
 const range=clamp((Number.isFinite(visibility)?visibility:5000)/40,12,32),width=clamp(v.w*2.8,3.2,6.2);
 return {range:low?Math.min(24,range):range,width,origin:v.l*.5+.2,height:clamp(v.h*.4,.45,1.25),opacity:.33+.12*clamp(Number.isFinite(wet)?wet:0,0,1)}
}
function vehicleShadow(v,solar,cloud=0){
 if(!v||![v.w,v.l,v.h].every(Number.isFinite)||v.w<=0||v.l<=0||v.h<=0)return null;
 const day=clamp(solar?.daylight??0,0,1),c=clamp(Number.isFinite(cloud)?cloud:0,0,1),up=Math.max(.2,solar?.up??1),dx=-(solar?.east??0)/up*v.h*.4,dz=-(solar?.north??0)/up*v.h*.4,m=Math.max(1,Math.hypot(dx,dz)/3);
 return {x:dx/m,z:dz/m,width:v.w*1.12,length:v.l*1.12,opacity:.12+.22*day*(1-c*.65)}
}
function atmosphere(daylight,altitude,cloudiness){
 const safe=(v,f)=>Number.isFinite(v)?v:f,day=clamp(safe(daylight,0),0,1),cloud=clamp(safe(cloudiness,0),0,1),alt=clamp(safe(altitude,-90),-90,90);
 const twilight=clamp(1-Math.abs(alt-2)/14,0,1)*(1-cloud);
 const mix=(a,b,t)=>a+(b-a)*t,sky=[mix(.045,.53,day),mix(.065,.71,day),mix(.11,.84,day)];
 const overcast=[.46,.51,.55],cloudMix=cloud*day*.72;
 for(let i=0;i<3;i++)sky[i]=clamp(mix(sky[i],overcast[i],cloudMix)+[.22,.075,-.045][i]*twilight,0,1);
 return {sky,sun:[1,1-.22*twilight,1-.43*twilight],sunIntensity:.06+day*(1.84-cloud*.9),ambientIntensity:.22+day*.58,twilight};
}
/* Artistic PBR parameters, not measured surface properties. */
function paintFinish(key){
 const profiles={hatch:[.46,.24,.85,.17],van:[.32,.36,.65,.25],pickup:[.42,.31,.72,.22],moto:[.55,.22,.9,.15],truck:[.28,.4,.55,.3]};
 const [metalness,roughness,clearcoat,clearcoatRoughness]=Object.hasOwn(profiles,key)?profiles[key]:profiles.hatch;
 return {metalness,roughness,clearcoat,clearcoatRoughness};
}
function roadFinish(wetness){
 const wet=clamp(Number.isFinite(wetness)?wetness:0,0,1);
 return {roughness:.92-.62*wet,albedo:1-.24*wet,normalLevel:.65-.22*wet};
}
function wetRoadLevel(wetness){return Math.round(clamp(Number.isFinite(wetness)?wetness:0,0,1)*2)}
function roadPattern(theme="natural",level=0,size=256){
 const img=pixels("asphalt",theme,size),factor=roadFinish(clamp(Number.isFinite(level)?level:0,0,2)/2).albedo;
 if(factor!==1)for(let i=0;i<img.data.length;i+=4)for(let k=0;k<3;k++)img.data[i+k]=Math.round(img.data[i+k]*factor);
 return img;
}
const api={guardrailParts,treeForm,foliageMotion,headlightFootprint,vehicleShadow,streetLampParts,streetLampLevel,pixels,normalMap,canvas,babylon,treeParts,BIOMES,biomePreset,regionalTree,atmosphere,paintFinish,roadFinish,wetRoadLevel,roadPattern};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaVisuals=api;
})(typeof window!=="undefined"?window:globalThis);