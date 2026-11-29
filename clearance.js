/* Metric visibility clearance around the simulated road. */
(function(root){
"use strict";
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
function distance(p,a,b){const d=[b[0]-a[0],b[1]-a[1]],v=[p[0]-a[0],p[1]-a[1]],t=Math.max(0,Math.min(1,dot(v,d)/(dot(d,d)||1)));return Math.hypot(v[0]-t*d[0],v[1]-t*d[1])}
function intersects(a,b,c,d){const eps=1e-8;if(Math.max(a[0],b[0])+eps<Math.min(c[0],d[0])||Math.max(c[0],d[0])+eps<Math.min(a[0],b[0])||Math.max(a[1],b[1])+eps<Math.min(c[1],d[1])||Math.max(c[1],d[1])+eps<Math.min(a[1],b[1]))return false;return cross(a,b,c)*cross(a,b,d)<=eps&&cross(c,d,a)*cross(c,d,b)<=eps}
function segmentDistance(a,b,c,d){return intersects(a,b,c,d)?0:Math.min(distance(a,c,d),distance(b,c,d),distance(c,a,b),distance(d,a,b))}
function inside(p,ring){let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){let a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit}
function threatens(ring,path,radius){if(ring.length<3||path.length<2)return false;const minX=Math.min(...path.map(p=>p[0]))-radius,maxX=Math.max(...path.map(p=>p[0]))+radius,minY=Math.min(...path.map(p=>p[1]))-radius,maxY=Math.max(...path.map(p=>p[1]))+radius;if(ring.every(p=>p[0]<minX)||ring.every(p=>p[0]>maxX)||ring.every(p=>p[1]<minY)||ring.every(p=>p[1]>maxY))return false;
for(let i=1;i<path.length;i++){let a=path[i-1],b=path[i];if(inside(a,ring)||inside(b,ring))return true;for(let j=0;j<ring.length;j++)if(segmentDistance(a,b,ring[j],ring[(j+1)%ring.length])<=radius)return true}return false}
function protect(features,origin,paths,radius=5.5){const k=111320*Math.cos(origin[1]*Math.PI/180),xy=p=>[(p[0]-origin[0])*k,(p[1]-origin[1])*111132],local=paths.filter(p=>p.length>=2).map(p=>p.map(xy));let safe=[],removed=0,seen=new Set();
for(const f of features){const g=f.geometry;if(!g||!["Polygon","MultiPolygon"].includes(g.type))continue;const polygons=g.type==="Polygon"?[g.coordinates]:g.coordinates;for(const polygon of polygons){if(!polygon[0]||polygon[0].length<4)continue;const ring=polygon[0].map(xy);if(ring.some(p=>!p.every(Number.isFinite)))continue;const key=JSON.stringify(polygon[0]);if(seen.has(key))continue;seen.add(key);
 if(local.some(p=>threatens(ring,p,radius))){removed++;continue}const p=f.properties||{},h=Number(p.render_height??p.height??p.levels*3.2),b=Number(p.render_min_height??p.min_height??0),height=Number.isFinite(h)&&h>0?Math.min(h,350):8,base=Number.isFinite(b)?Math.max(0,Math.min(b,height)):0;
 safe.push({type:"Feature",geometry:{type:"Polygon",coordinates:polygon},properties:{height,base}})}}
return {data:{type:"FeatureCollection",features:safe},removed}}
const api={protect,threatens,segmentDistance};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaClearance=api;
})(typeof window!=="undefined"?window:globalThis);