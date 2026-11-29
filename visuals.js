/* Original procedural material library, shared by both renderers. */
(function(root){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function random(seed){let v=seed>>>0;return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296}}
function pixels(kind,variant="natural",size=256){
 const rng=random(435+kind.length*71),data=new Uint8ClampedArray(size*size*4),night=variant==="night";
 const base=kind==="asphalt"?(night?[48,52,62]:[83,86,87]):kind==="grass"?(night?[40,56,45]:[94,121,69]):kind==="concrete"?[163,159,149]:kind==="bark"?[103,79,58]:kind==="leaf"?[53,95,48]:variant==="urban"?[185,179,165]:night?[78,84,99]:[177,169,148];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 let n=(rng()-.5)*(kind==="asphalt"?36:kind==="grass"?49:kind==="leaf"?50:22),r=base[0]+n,g=base[1]+n,b=base[2]+n;
 if(kind==="asphalt"){let coarse=Math.sin(x*Math.PI*8/size)*Math.sin(y*Math.PI*12/size)*6;r+=coarse;g+=coarse;b+=coarse;if(rng()<.025)r+=30,g+=30,b+=30}
 if(kind==="bark"){let stripe=Math.sin(x*Math.PI*36/size+Math.sin(y*Math.PI*4/size)*1.3)*18;r+=stripe;g+=stripe*.7;b+=stripe*.5}
 if(kind==="facade"){let u=x/size*4%1,v=y/size*4%1;if(v<.045){r-=17;g-=17;b-=17}if(u>.18&&u<.82&&v>.16&&v<.76){const border=u<.23||u>.77||v<.22||v>.69;if(border){r-=30;g-=30;b-=30}else if(night&&((Math.floor(x*4/size)+Math.floor(y*4/size)*3)%7===0)){r=174+n;g=146+n;b=86+n}else{r=72+n;g=96+n;b=106+n;if(night)r*=.55,g*=.55,b*=.65}if(Math.abs(u-.5)<.018){r+=35;g+=35;b+=35}}}
 const i=(y*size+x)*4;data[i]=clamp(r,0,255);data[i+1]=clamp(g,0,255);data[i+2]=clamp(b,0,255);data[i+3]=255
 }return {width:size,height:size,data}
}
function normalMap(img,strength=1.5){let {width:w,height:h,data}=img,out=new Uint8ClampedArray(data.length),at=(x,y)=>data[(((y+h)%h)*w+(x+w)%w)*4]/255;for(let y=0;y<h;y++)for(let x=0;x<w;x++){let dx=(at(x-1,y)-at(x+1,y))*strength,dy=(at(x,y-1)-at(x,y+1))*strength,l=Math.hypot(dx,dy,1),i=(y*w+x)*4;out[i]=127.5*(dx/l+1);out[i+1]=127.5*(dy/l+1);out[i+2]=127.5*(1/l+1);out[i+3]=255}return {width:w,height:h,data:out}}
function canvas(img){let c=document.createElement("canvas");c.width=img.width;c.height=img.height;c.getContext("2d").putImageData(new ImageData(img.data,img.width,img.height),0,0);return c}
function babylon(B,scene,material,kind,u=1,v=1){const img=pixels(kind),tx=(name,source)=>{let t=new B.DynamicTexture(name,{width:source.width,height:source.height},scene,true);t.getContext().putImageData(new ImageData(source.data,source.width,source.height),0,0);t.update(false);t.wrapU=t.wrapV=B.Texture.WRAP_ADDRESSMODE;t.uScale=u;t.vScale=v;return t};material.albedoColor=B.Color3.White();material.albedoTexture=tx(kind+" albedo",img);material.bumpTexture=tx(kind+" normal",normalMap(img,kind==="asphalt"?2.8:1.4));material.bumpTexture.level=kind==="asphalt"?.65:.35;return material}
function treeParts(seed=1,h=6){const r=random(seed),parts=[{shape:"trunk",x:0,y:h*.32,z:0,w:h*.055,h:h*.64,l:h*.055,color:"#795d43"}];for(let i=0;i<5;i++){let a=i*Math.PI*2/5+r()*.6,d=i===0?0:h*.14;parts.push({shape:"crown",x:Math.cos(a)*d,y:h*(.70+r()*.15),z:Math.sin(a)*d,w:h*(.38+r()*.10),h:h*(.38+r()*.17),l:h*(.38+r()*.10),color:["#426e3e","#557b43","#355e39","#60864b","#487343"][i]})}return parts}
const api={pixels,normalMap,canvas,babylon,treeParts};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaVisuals=api;
})(typeof window!=="undefined"?window:globalThis);