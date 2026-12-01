/* Shared rounded vehicle geometry for the two WebGL renderers. Metres, +Z forward.
   Original procedural meshes; not manufacturer CAD or scanned assets. */
(function(root){
"use strict";
const mix=(a,b,t)=>a+(b-a)*t;
const corners=[[-.82,0],[.82,0],[1,.22],[1,.72],[.76,1],[-.76,1],[-1,.72],[-1,.22]];
function roundedRing(samples){const out=[];for(let i=0;i<corners.length;i++){const p=corners[(i+7)%8],c=corners[i],n=corners[(i+1)%8],a=[mix(c[0],p[0],.24),mix(c[1],p[1],.24)],b=[mix(c[0],n[0],.24),mix(c[1],n[1],.24)];for(let j=0;j<samples;j++){const t=j/(samples-1),u=1-t;out.push([u*u*a[0]+2*u*t*c[0]+t*t*b[0],u*u*a[1]+2*u*t*c[1]+t*t*b[1]])}}return out}
function shell(sections,low=false){
 const sorted=sections.slice().sort((a,b)=>a[0]-b[0]),ring=roundedRing(low?2:6),N=ring.length,rows=[],positions=[],indices=[],uvs=[];
 for(let j=0;j<sorted.length-1;j++){const a=sorted[j],b=sorted[j+1],steps=low?1:5;for(let i=0;i<steps;i++){let t=i/steps;rows.push(a.map((x,k)=>{if(low||k===0)return mix(x,b[k],t);const prev=sorted[j-1],next=sorted[j+2],dz=b[0]-a[0],slope=(b[k]-x)/dz,blend=(m,n)=>m*n<=0?0:2*m*n/(m+n),m=prev?blend((x-prev[k])/(a[0]-prev[0]),slope):slope,n=next?blend(slope,(next[k]-b[k])/(next[0]-b[0])):slope;const q=(2*t*t*t-3*t*t+1)*x+(t*t*t-2*t*t+t)*dz*m+(-2*t*t*t+3*t*t)*b[k]+(t*t*t-t*t)*dz*n;return Math.max(Math.min(x,b[k]),Math.min(Math.max(x,b[k]),q))}))}}rows.push(sorted.at(-1));
 for(let j=0;j<rows.length;j++){const [z,w,lo,hi]=rows[j];for(let i=0;i<N;i++){const [x,y]=ring[i];positions.push(x*w/2,mix(lo,hi,y),z);uvs.push(i/N,j/(rows.length-1));if(j){const k=j*N+i,n=j*N+(i+1)%N;indices.push(k-N,n-N,k,n-N,n,k)}}}
 for(const [j,sign] of [[0,-1],[rows.length-1,1]]){const [z,w,lo,hi]=rows[j],center=positions.length/3;positions.push(0,(lo+hi)/2,z);uvs.push(.5,.5);for(let i=0;i<N;i++){const k=j*N+i,n=j*N+(i+1)%N;if(sign<0)indices.push(center,n,k);else indices.push(center,k,n)}}
 return {positions,indices,uvs}
}
function tire(r,width,low=false){const N=low?16:72,profile=low?[[-.50,.72],[-.50,.84],[-.44,.94],[-.32,.99],[-.17,1],[.17,1],[.32,.99],[.44,.94],[.50,.84],[.50,.72]]:[[-.50,.72],[-.50,.84],[-.44,.94],[-.32,.99],[-.23,1],[-.19,1],[-.16,.986],[-.13,1],[-.035,1],[0,.988],[.035,1],[.13,1],[.16,.986],[.19,1],[.23,1],[.32,.99],[.44,.94],[.50,.84],[.50,.72]],positions=[],indices=[],uvs=[];
 for(let j=0;j<profile.length;j++){const [x,f]=profile[j];for(let i=0;i<=N;i++){const a=i*2*Math.PI/N,block=low||Math.abs(x)>.32?0:.006*Math.pow(Math.sin(12*a),2),rr=r*(f-block);positions.push(x*width,rr*Math.cos(a),rr*Math.sin(a));uvs.push(i/N,j/(profile.length-1));if(j&&i){let k=j*(N+1)+i,p=k-N-1;indices.push(p-1,p,k-1,p,k,k-1)}}}return {positions,indices,uvs}
}
function rimStyle(key){return key==="truck"?"heavy":key==="moto"?"sport":key==="van"?"utility":"alloy"}
/* Open wheel rim, shared by both renderers; +X is the wheel axis. */
function rimBand(r,width){
 const N=48,positions=[],indices=[],uvs=[],x=width/2+.004,profile=[[-x,.725],[x,.725],[x,.56],[-x,.56],[-x,.725]];
 for(let j=0;j<profile.length;j++){const [ax,f]=profile[j];for(let i=0;i<=N;i++){const a=i*2*Math.PI/N;positions.push(ax,r*f*Math.cos(a),r*f*Math.sin(a));uvs.push(i/N,j/4);if(j&&i){const k=j*(N+1)+i,p=k-N-1;indices.push(p-1,p,k-1,p,k,k-1)}}}
 return {positions,indices,uvs};
}
function rimSpokes(r,width,key){
 const count=key==="truck"?8:key==="moto"||key==="van"||key==="pickup"?6:5,thickness=key==="truck"?.15:key==="moto"?.075:.105;
 return Array.from({length:count},(_,i)=>{const a=i*2*Math.PI/count;return {w:width+.014,h:r*thickness,l:r*.55,y:Math.sin(a)*r*.37,z:Math.cos(a)*r*.37,angle:-a}});
}
function detailParts(v,key,low=false){const {w,l,h}=v;if(key==="moto")return [{name:"front fork L",w:.045,h:h*.37,l:.06,x:-.12,y:h*.43,z:l*.28,material:"alloy"},{name:"front fork R",w:.045,h:h*.37,l:.06,x:.12,y:h*.43,z:l*.28,material:"alloy"},{name:"tail rack",w:w*.55,h:.035,l:.5,x:0,y:h*.62,z:-l*.25,material:"trim"}];const out=[];for(const side of [-1,1]){out.push({name:"side sill trim",w:.028,h:h*.043,l:l*.56,x:side*w*.49,y:h*.22,z:0,material:"trim"},{name:"side marker",w:.024,h:.045,l:.12,x:side*w*.499,y:h*.43,z:l*.32,material:"alloy"},{name:"bumper reflector",w:w*.1,h:.035,l:.025,x:side*w*.34,y:h*.27,z:-l*.505,material:"tail"});if(!low)for(const z of [-l*.14,l*.10])out.push({name:"door seam",w:.014,h:h*.19,l:.015,x:side*w*.499,y:h*.35,z,material:"trim"})}
 if(key==="truck"&&!low)for(let i=0;i<8;i++)out.push({name:"cargo rib",w:.028,h:h*.55,l:.045,x:w*.482,y:h*.65,z:-l*.46+i*l*.071,material:"trim"},{name:"cargo rib",w:.028,h:h*.55,l:.045,x:-w*.482,y:h*.65,z:-l*.46+i*l*.071,material:"trim"});return out}
function babylon(B,scene,data,name,parent,material){const vd=new B.VertexData(),normals=[],indices=data.indices.slice();for(let i=0;i<indices.length;i+=3){const t=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=t}B.VertexData.ComputeNormals(data.positions,indices,normals);vd.positions=data.positions;vd.indices=indices;vd.normals=normals;vd.uvs=data.uvs;const mesh=new B.Mesh(name,scene);vd.applyToMesh(mesh);mesh.parent=parent;mesh.material=material;return mesh}
function three(T,data,material){const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(data.positions,3));geo.setAttribute("uv",new T.Float32BufferAttribute(data.uvs,2));geo.setIndex(data.indices);geo.computeVertexNormals();return new T.Mesh(geo,material)}
/* Animation follows simulation time and signed wheel travel, not route coordinates. */
function wheelPhase(previous,speed,dt,radius){
 const tau=2*Math.PI,old=Number.isFinite(previous)?previous:0;
 if(!Number.isFinite(speed)||!Number.isFinite(dt)||dt<0||!Number.isFinite(radius)||radius<=0)return ((old%tau)+tau)%tau;
 return (((old+speed*dt/radius)%tau)+tau)%tau;
}
function turnLamp(turn,side,clock){
 return (side===0?turn==="←":side===1?turn==="→":false)&&Number.isFinite(clock)&&clock>=0&&Math.floor(clock*2)%2===0;
}
/* Bounded visual pose; the physics solver remains authoritative. */
function suspensionPose(body,wheels){
 const bounded=(n,limit)=>Number.isFinite(n)?Math.max(-limit,Math.min(limit,n)):0;
 return {heave:bounded(body?.heave,.24),pitch:bounded(body?.pitch,.35),roll:bounded(body?.roll,.9),wheels:Array.isArray(wheels)?wheels.slice(0,4).map(w=>bounded(w,.24)):[]};
}
const api={shell,tire,rimBand,rimSpokes,detailParts,rimStyle,babylon,three,wheelPhase,turnLamp,suspensionPose};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaModels=api;
})(typeof window!=="undefined"?window:globalThis);