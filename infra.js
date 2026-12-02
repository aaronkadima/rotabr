/* ROTA BR 0.6 — OSM corridor scenery, bounded streaming and provenance. */
(function(){
"use strict";
window.RotaInfra={create(ctx){
const {B,scene,sample,nearest,toWorld,toGeo,mat,box,shadow,getPlayer,source,status}=ctx;
let disposed=false,pending=false,elapsed=0,last=null,controller=null,meshes=[],seen=new Set(),chunks=new Map(),records=new Map(),places=new Map(),buildings=new Map(),waters=new Map(),tunnels=new Map(),bridges=new Map(),crossings=new Map(),warehouses=new Map(),terminalModels=new Map(),streetLamps=new Map(),guardrails=new Map();const economy=!!ctx.economy;
const real=source.startsWith("Geometria"),v=(x=0,y=0,z=0)=>new B.Vector3(x,y,z);
const palette=["#a6a395","#bdb4a1","#929b9e","#c0b7aa","#8e9b91"];
const finite=(n,d)=>Number.isFinite(n)?n:d,tagNum=(s,d)=>finite(parseFloat(s),d);
function add(m,bucket){bucket.push(m);m.receiveShadows=true;return m}
function cube(name,w,h,l,p,material,bucket,yaw=0){let m=box(name,w,h,l,p,material);m.rotation.y=yaw;return add(m,bucket)}
function ground(p){return sample(nearest(p).s).p.y}
function warehouseFace(e,center,yaw,w,d,h,body,bucket){
 const parts=window.RotaAtlas.warehouseParts(w,d,h,economy,body);if(!parts.length)return false;
 const c=Math.cos(yaw),s=Math.sin(yaw),pos=(x,z)=>center.add(v(x*c+z*s,0,-x*s+z*c));
 // No schematic element may occupy the primary road corridor.
 for(const p of parts)for(const x of [-p.w/2,p.w/2,0])for(const z of [-p.l/2,p.l/2,0])if(nearest(pos(p.x+x,p.z+z)).d<6)return false;
 for(const p of parts){const at=pos(p.x,p.z);at.y+=p.y;cube("OSM warehouse "+p.kind,p.w,p.h,p.l,at,mat("warehouse "+p.color,p.color,.04,.84),bucket,yaw)}
 const [lat,lon]=toGeo(center);warehouses.set(e.type+":"+e.id,{id:"warehouse:"+e.type+":"+e.id,lat,lon,yaw,w,d,h,body,station:nearest(center).s,source:body?"OSM · volume esquemático":"OSM · fachada estimada"});return true
}
function polygon(e,bucket){
 const geo=e.geometry;if(!geo||geo.length<4||geo.length>200||geo[0].lat!==geo.at(-1).lat||geo[0].lon!==geo.at(-1).lon)return;
 const pts=geo.slice(0,-1).map(q=>toWorld(q.lat,q.lon));
 if(pts.length<3||pts.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)))return;
 // Avoid buildings intersecting the simulated road.
 if(pts.some(p=>nearest(p).d<6))return;
 let cx=pts.reduce((s,p)=>s+p.x,0)/pts.length,cz=pts.reduce((s,p)=>s+p.z,0)/pts.length,center=v(cx,0,cz);
 if(nearest(center).d<9||nearest(center).d>450)return;
 const volume=window.RotaAtlas.buildingVolume(e.tags),height=volume.top-volume.base;
 const base=ground(center)-.2+volume.base,wall=mat("osm facade "+volume.kind,volume.color),roof=mat("osm roof","#555c59");
 // Reject footprints that cross the driving corridor even when no corner lies on it.
 for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],L=Math.hypot(b.x-a.x,b.z-a.z);for(let j=1,n=Math.min(32,Math.ceil(L/4));j<n;j++){const f=j/n;if(nearest(v(a.x+(b.x-a.x)*f,0,a.z+(b.z-a.z)*f)).d<5)return}}

 // Extruded footprint, including concave roof triangulation via ear clipping.
 let area=0;for(let i=0;i<pts.length;i++){let a=pts[i],b=pts[(i+1)%pts.length];area+=a.x*b.z-b.x*a.z}if(area<0)pts.reverse();
 const positions=[],indices=[],normals=[];for(const p of pts)positions.push(p.x,base,p.z,p.x,base+height,p.z);
 for(let i=0;i<pts.length;i++){let j=(i+1)%pts.length;indices.push(i*2,j*2,i*2+1,j*2,j*2+1,i*2+1)}
 const vd=new B.VertexData();vd.positions=positions;vd.indices=indices;B.VertexData.ComputeNormals(positions,indices,normals);vd.normals=normals;
 let m=new B.Mesh("OSM building "+e.id,scene);vd.applyToMesh(m);m.material=wall;wall.backFaceCulling=false;add(m,bucket);
 // Ear clipping in x/z plane, bounded to avoid malformed polygons.
 const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x),inside=(p,a,b,c)=>cross(a,b,p)>=-1e-8&&cross(b,c,p)>=-1e-8&&cross(c,a,p)>=-1e-8;
 let remaining=pts.map((_,i)=>i),tri=[],guard=0;
 while(remaining.length>3&&guard++<pts.length*pts.length){let clipped=false;for(let j=0;j<remaining.length;j++){let a=remaining[(j+remaining.length-1)%remaining.length],b=remaining[j],c=remaining[(j+1)%remaining.length];if(cross(pts[a],pts[b],pts[c])<=1e-8)continue;if(remaining.some(i=>i!==a&&i!==b&&i!==c&&inside(pts[i],pts[a],pts[b],pts[c])))continue;tri.push(a,c,b);remaining.splice(j,1);clipped=true;break}if(!clipped)break}
 if(remaining.length===3)tri.push(remaining[0],remaining[2],remaining[1]);
 if(tri.length){let rp=pts.flatMap(p=>[p.x,base+height+.02,p.z]),rn=[];B.VertexData.ComputeNormals(rp,tri,rn);let data=new B.VertexData();data.positions=rp;data.indices=tri;data.normals=rn;let rm=new B.Mesh("OSM roof "+e.id,scene);data.applyToMesh(rm);rm.material=roof;roof.backFaceCulling=false;add(rm,bucket)}
 buildings.set("way:"+e.id,{kind:volume.kind,source:volume.source});
 if(window.RotaAtlas.classify(e.tags)==="warehouse"&&volume.base<.3){let face=null;for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);if(L<6)continue;const mid=a.add(b).scale(.5),distance=nearest(mid).d;if(distance<10)continue;const score=L/(1+distance/40);if(!face||score>face.score)face={mid,yaw:Math.atan2(dz,-dx),w:Math.min(60,L),score}}if(face){face.mid.y=base;warehouseFace(e,face.mid,face.yaw,face.w,12,height,false,bucket)}}
}
function segment(a,b,width,height,material,bucket,name,offset=0){const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz);if(l<.5||l>3000)return;let p=v((a.x+b.x)/2,(a.y+b.y)/2+offset,(a.z+b.z)/2);let m=cube(name,width,height,l,p,material,bucket,Math.atan2(dx,dz));m.rotation.x=-Math.atan2(b.y-a.y,l);return m}
function mappedTunnel(e,pts,bucket){
 const R=window.RotaRoad,t=e.tags||{};if(!t.highway||t.railway||!t.tunnel||["no","building_passage","culvert"].includes(t.tunnel))return false;
 const ranges=R.tunnelRanges(pts,p=>nearest(v(p.x,0,p.z)),s=>sample(s).d);if(!ranges.length)return false;
 const half=Math.max(4.6,Math.min(12,tagNum(t.width,Math.max(2,tagNum(t.lanes,2))*3.6)/2+.8)),clearance=Math.max(4.8,Math.min(6.5,tagNum(t.maxheight,5.5))),wall=mat("mapped tunnel lining","#82888a",.03,.86),concrete=mat("mapped tunnel concrete","#b1b1a8",.02,.85),lamp=mat("mapped tunnel luminaires","#fff0d2",0,.6);
 lamp.emissiveColor=new B.Color3(1,.82,.55);const edge=(s,x)=>{const q=sample(s);return q.p.add(q.n.scale(x))};
 // End frames mark the modeled enclosure, not surveyed portal dimensions.
 for(const range of ranges)for(const s of [range.start,range.end]){const q=sample(s);for(const side of [-1,1])cube("OSM tunnel end frame",.75,clearance+.45,.65,edge(s,side*half).add(v(0,(clearance+.45)/2,0)),concrete,bucket,q.yaw);cube("OSM tunnel end lintel",2*half+.75,.45,.65,q.p.add(v(0,clearance+.225,0)),concrete,bucket,q.yaw)}
 for(const range of ranges){for(const q of R.tunnelSections(range.start,range.end,economy)){const a=edge(q.start,0),b=edge(q.end,0);for(const side of [-1,1]){segment(edge(q.start,side*half),edge(q.end,side*half),.45,clearance,wall,bucket,"OSM tunnel sidewall",clearance/2);segment(edge(q.start,side*(half-.35)),edge(q.end,side*(half-.35)),.55,.14,concrete,bucket,"OSM tunnel walkway",.07)}segment(a,b,2*half+.45,.45,wall,bucket,"OSM tunnel ceiling",clearance+.225);if(q.lamp)for(const side of [-1,1]){const s=(q.start+q.end)/2,p=edge(s,side*half*.55);cube("OSM tunnel luminaire",.55,.10,1.7,p.add(v(0,clearance-.12,0)),lamp,bucket,sample(s).yaw)}}}
 tunnels.set(e.type+":"+e.id,ranges.map(r=>({...r,clearance,halfWidth:half,source:"OSM · seção estimada"})));return true;
}
function mappedBridge(e,pts,bucket){
 const R=window.RotaRoad,t=e.tags||{};if(!t.highway||t.railway||!t.bridge||t.bridge==="no"||["footway","pedestrian","cycleway","path","steps"].includes(t.highway))return false;
 const ranges=R.tunnelRanges(pts,p=>nearest(v(p.x,0,p.z)),s=>sample(s).d);if(!ranges.length)return false;
 const width=Math.max(7.8,Math.min(24,tagNum(t.width,Math.max(2,tagNum(t.lanes,2))*3.6+1))),concrete=mat("mapped bridge deck","#939a98",.02,.86),metal=mat("mapped bridge parapet","#a3a9a7",.4,.55),girder=mat("mapped bridge girder","#7f8582",.05,.84),mats={deck:concrete,parapet:metal,girder};
 for(const r of ranges)for(const q of R.tunnelSections(r.start,r.end,economy)){for(const part of R.bridgeParts(width,q.end-q.start)){const edge=s=>{const t=sample(s);return t.p.add(t.n.scale(part.x))};segment(edge(q.start),edge(q.end),part.w,part.h,mats[part.kind],bucket,"OSM bridge "+part.kind,part.y)}}
 // The road elevation is retained. No invented surveyed clearance or foundation level.
 bridges.set(e.type+":"+e.id,ranges.map(r=>({...r,width,source:"OSM · seção estimada"})));return true
}
function mappedCrossing(e,pts,bucket){
 const R=window.RotaRoad,t=e.tags||{};if(!t.highway||t.railway||!t.bridge||t.bridge==="no"||["footway","pedestrian","cycleway","path","steps"].includes(t.highway))return false;
 const plan=R.crossingBridge(pts,p=>nearest(v(p.x,0,p.z)),s=>sample(s).d,economy);if(!plan.length)return false;
 const width=Math.max(7.8,Math.min(24,tagNum(t.width,Math.max(2,tagNum(t.lanes,2))*3.6+1))),mats={deck:mat("mapped bridge deck","#939a98",.02,.86),parapet:mat("mapped bridge parapet","#a3a9a7",.4,.55),girder:mat("mapped bridge girder","#7f8582",.05,.84)},pier=mat("crossing pier","#a9ada7",.02,.9),records=[];
 for(const [i,q] of plan.entries()){const a=v(q.a.x,0,q.a.z),b=v(q.b.x,0,q.b.z),mid=a.add(b).scale(.5),n=v((b.z-a.z)/q.length,0,-(b.x-a.x)/q.length);a.y=ground(a)+q.lift;b.y=ground(b)+q.lift;
 for(const p of R.bridgeParts(width,q.length))segment(a.add(n.scale(p.x)),b.add(n.scale(p.x)),p.w,p.h,mats[p.kind],bucket,"OSM transverse "+p.kind,p.y);
 const h=q.lift-.46;if(q.support)cube("OSM transverse pier",1.2,h,1.2,v(mid.x,(a.y+b.y)/2-.46-h/2,mid.z),pier,bucket,Math.atan2(b.x-a.x,b.z-a.z));
 const [aLat,aLon]=toGeo(a),[bLat,bLon]=toGeo(b);records.push({id:"cross:"+e.type+":"+e.id+":"+i,a:{lat:aLat,lon:aLon},b:{lat:bLat,lon:bLon},width,length:q.length,lift:q.lift,s:q.s,support:q.support,source:"OSM · passagem esquemática"});
 }
 crossings.set(e.type+":"+e.id,records);return true
}
function linear(e,bucket){const t=e.tags||{},pts=(e.geometry||[]).map(q=>toWorld(q.lat,q.lon));if(pts.length<2)return;
 const enclosed=mappedTunnel(e,pts,bucket),bridged=!enclosed&&mappedBridge(e,pts,bucket),crossed=!enclosed&&!bridged&&mappedCrossing(e,pts,bucket);
 const concrete=mat("OSM concrete","#939a98"),metal=mat("OSM rail","#737a7a",.6,.42),dark=mat("OSM tunnel","#353a3b"),ballast=mat("OSM ballast","#68635d");
 for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],mid=a.add(b).scale(.5),p=nearest(mid);if(p.d>350)continue;a.y=ground(a);b.y=ground(b);const d=Math.hypot(b.x-a.x,b.z-a.z);if(d<.5)continue;const n=v((b.z-a.z)/d,0,-(b.x-a.x)/d);
 if(t.railway&&!t.tunnel){if(p.d<5)continue;segment(a,b,3.2,.16,ballast,bucket,"rail bed",.08);for(let side of [-1,1])segment(a.add(n.scale(side*.72)),b.add(n.scale(side*.72)),.08,.12,metal,bucket,"rail",.22)}
 if(!bridged&&!crossed&&t.bridge&&t.bridge!=="no"){const foot=["footway","pedestrian","cycleway","path"].includes(t.highway),pa=nearest(a),pb=nearest(b),heading=sample(p.s).d,aligned=Math.abs(((b.x-a.x)*heading.x+(b.z-a.z)*heading.z)/d)>.82&&Math.abs(pa.s-pb.s)>d*.55,onRoute=p.d<5&&pa.d<7&&pb.d<7&&aligned&&!foot&&!t.railway,w=Math.max(1.5,Math.min(24,foot?tagNum(t.width,2.4):tagNum(t.width,t.railway?4:Math.max(3,tagNum(t.lanes,2)*3.2)))),lift=onRoute?0:5.5;
  if(!onRoute){a.y+=lift;b.y+=lift;segment(a,b,w,.42,concrete,bucket,"bridge deck",-.22)}
  for(let side of [-1,1])segment(a.add(n.scale(side*w*.5)),b.add(n.scale(side*w*.5)),.16,.8,metal,bucket,"bridge parapet",.43);
  if(!onRoute&&d>8&&p.d>=9){let h=lift-.35;cube("bridge pier",.9,h,.9,v(mid.x,ground(mid)+h/2,mid.z),concrete,bucket)}
 }
 if(!enclosed&&t.tunnel&&t.tunnel!=="no"&&p.d<10&&!t.railway){if(i===1||i===pts.length-1){const end=i===1?a:b;for(let side of [-1,1])cube("tunnel portal wall",1,5,1.5,end.add(n.scale(side*4.4)).add(v(0,2.5,0)),concrete,bucket,Math.atan2(b.x-a.x,b.z-a.z));cube("tunnel lintel",9.8,1,1.5,end.add(v(0,5.5,0)),dark,bucket,Math.atan2(b.x-a.x,b.z-a.z))}}
 }
}
let waterPhase=0;
function water(e,bucket){const M=window.RotaMarine,t=e.tags||{},kind=M.waterKind(t),g=e.geometry||[];if(!kind||g.length<2||g.length>181||g.some(p=>!Number.isFinite(p.lat)||!Number.isFinite(p.lon)))return;const points=g.map(p=>toWorld(p.lat,p.lon));if(!points.some(p=>nearest(p).d<400))return;const material=mat("mapped water","#367e96",.25,.20);let rendered=false,level=null,width=0;
 if(kind==="area"){if(g[0].lat!==g.at(-1).lat||g[0].lon!==g.at(-1).lon)return;points.pop();const idx=M.waterTriangles(points);if(!idx.length)return;const y=Math.min(...points.map(ground))-.55;level=y;const pos=points.flatMap(p=>[p.x,y,p.z]),norm=[];B.VertexData.ComputeNormals(pos,idx,norm);const vd=new B.VertexData();vd.positions=pos;vd.indices=idx;vd.normals=norm;const mesh=new B.Mesh("OSM water "+e.id,scene);vd.applyToMesh(mesh);mesh.material=material;material.backFaceCulling=false;add(mesh,bucket);rendered=true}
 else if(kind==="line"){const w=M.waterWidth(t);width=w.width;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];a.y=ground(a)-.55;b.y=ground(b)-.55;const m=segment(a,b,w.width,.04,material,bucket,"OSM waterway");if(m)rendered=true}}
 const highlights=[];if(rendered){const light=mat("mapped water highlights","#9dc7d0",.05,.42);for(const [index,h] of M.waterHighlights(points,kind,width,economy).entries()){const p=v(h.x,0,h.z),q=nearest(p),half=h.length/2;if(q.d<9||nearest(v(h.x+Math.sin(h.yaw)*half,0,h.z+Math.cos(h.yaw)*half)).d<9||nearest(v(h.x-Math.sin(h.yaw)*half,0,h.z-Math.cos(h.yaw)*half)).d<9)continue;
 const y=(level??(ground(p)-.53))+.035,[lat,lon]=toGeo(p),mesh=cube("OSM animated water highlight",.13,.018,h.length,v(h.x,y,h.z),light,bucket,h.yaw);highlights.push({mesh,y,model:{id:"water:"+e.type+":"+e.id+":"+index,lat,lon,station:q.s,length:h.length,yaw:h.yaw,phase:h.phase}})}}
 waters.set(e.type+":"+e.id,{kind,name:t.name||"",rendered,highlights,source:"OSM · superfície esquemática"});
}
function terminalExhibit(e,p,q,kind,bucket){
 const parts=window.RotaAtlas.terminalParts(kind,economy);if(!parts.length||q.d<25||q.d>350)return false;
 const road=sample(q.s).p,yaw=Math.atan2(road.x-p.x,road.z-p.z),c=Math.cos(yaw),s=Math.sin(yaw),pos=(x,z)=>p.add(v(x*c+z*s,0,-x*s+z*c));
 for(const a of parts)for(const x of [-a.w/2,0,a.w/2])for(const z of [-a.l/2,0,a.l/2])if(nearest(pos(a.x+x,a.z+z)).d<9)return false;
 for(const a of parts){const at=pos(a.x,a.z);at.y+=a.y;cube("OSM terminal illustrative "+a.kind,a.w,a.h,a.l,at,mat("terminal "+a.color,a.color,.04,.84),bucket,yaw)}
 const [lat,lon]=toGeo(p);terminalModels.set(e.type+":"+e.id,{id:"terminal:"+e.type+":"+e.id,lat,lon,yaw,kind,station:q.s,source:"OSM · posição; equipamento ilustrativo"});return true
}
function terminal(e,bucket){const t=e.tags||{},kind=window.RotaAtlas.classify(t);if(!window.RotaAtlas.terminalMode(kind))return false;const geom=e.geometry||[];
 if(kind==="runway"&&geom.length>=2&&geom.every(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon))){const pts=geom.map(p=>toWorld(p.lat,p.lon)),asphalt=mat("airport runway","#555b60",0,.95);for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],mid=a.add(b).scale(.5),L=Math.hypot(b.x-a.x,b.z-a.z);if(nearest(mid).d>450||L>3000||L<10)continue;const width=Math.max(12,Math.min(60,tagNum(t.width,30)));let clear=true;for(let j=0,n=Math.max(1,Math.ceil(L/12));j<=n;j++){const f=j/n;if(nearest(v(a.x+(b.x-a.x)*f,0,a.z+(b.z-a.z)*f)).d<width/2+12){clear=false;break}}if(!clear)continue;a.y=ground(a)-.10;b.y=ground(b)-.10;segment(a,b,width,.06,asphalt,bucket,"OSM runway");segment(a,b,.15,.07,mat("airport runway stripe","#deded5"),bucket,"OSM runway centre",.04)}return true}
 // Compact illustrated exhibit at the reference point, not a reconstruction of the site.
 const lat=e.lat??e.center?.lat,lon=e.lon??e.center?.lon;if(!Number.isFinite(lat)||!Number.isFinite(lon))return true;const p=toWorld(lat,lon),q=nearest(p);if(q.d<12||q.d>450)return true;p.y=ground(p);if(terminalExhibit(e,p,q,kind,bucket))return true;const mode=window.RotaAtlas.terminalMode(kind),color=mode==="air"?"#72a9ca":mode==="rail"?"#d5ad59":"#4caa9b",post=mat("transport reference pole","#959fa1");cube("OSM terminal reference pole",.12,2.6,.12,p.add(v(0,1.3,0)),post,bucket);cube("OSM "+mode+" reference marker",.85,.7,.15,p.add(v(0,2.6,0)),mat("transport reference "+mode,color),bucket);return true
}
function mappedGuardrail(e,bucket,remaining){
 const geom=e.geometry;if(e.type!=="way"||e.tags?.barrier!=="guard_rail"||!Array.isArray(geom)||geom.length<2||geom.length>180||geom.some(p=>!Number.isFinite(p.lat)||!Number.isFinite(p.lon)))return 0;
 const pts=geom.map(p=>toWorld(p.lat,p.lon)),pieces=[];const id=e.type+":"+e.id,limit=Math.min(24,remaining);
 for(let j=1;j<pts.length&&pieces.length<limit;j++){const a=pts[j-1],b=pts[j],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);if(!Number.isFinite(L)||L<.5||L>1500)continue;
 const n=Math.ceil(L/12);for(let k=0;k<n&&pieces.length<limit;k++){const p=a.add(b.subtract(a).scale(k/n)),q=a.add(b.subtract(a).scale((k+1)/n)),len=L/n;let safe=true;for(let h=0;h<=Math.ceil(len/2);h++){const f=h/Math.ceil(len/2),x=p.add(q.subtract(p).scale(f)),r=nearest(x);if(r.d<5||r.d>40){safe=false;break}}if(!safe)continue;
 const mid=p.add(q).scale(.5);p.y=ground(p);q.y=ground(q);const yaw=Math.atan2(dx,dz);mid.y=(p.y+q.y)/2;
 const parts=window.RotaVisuals.guardrailParts(len,economy),sl=Math.sin(yaw),cl=Math.cos(yaw);
 for(const part of parts){const at=mid.add(v(part.x*cl+part.z*sl,part.y+(q.y-p.y)*part.z/len,-part.x*sl+part.z*cl)),mesh=cube("OSM guardrail "+part.kind,part.w,part.h,part.l,at,mat("guardrail "+part.kind,part.color,.45,.58),bucket,yaw);if(part.kind!=="post")mesh.rotation.x=-Math.atan2(q.y-p.y,len)}
 const [aLat,aLon]=toGeo(p),[bLat,bLon]=toGeo(q);pieces.push({id:"guard:"+id+":"+j+":"+k,a:{lat:aLat,lon:aLon},b:{lat:bLat,lon:bLon},length:len,station:nearest(mid).s,source:"OSM · defensa cadastrada; perfil estimado"});
 }}
 if(pieces.length)guardrails.set(id,pieces);return pieces.length;
}
function mappedStreetLamp(e,bucket){const t=e.tags||{};if(t.highway!=='street_lamp'||!Number.isFinite(e.lat)||!Number.isFinite(e.lon))return;const p=toWorld(e.lat,e.lon),q=nearest(p);if(q.d<5.5||q.d>45)return;p.y=ground(p);const h=Math.max(3,Math.min(15,tagNum(t.height,6))),road=sample(q.s).p,yaw=Math.atan2(road.x-p.x,road.z-p.z),arm=Math.min(1.1,Math.max(0,q.d-5.5)),parts=window.RotaVisuals.streetLampParts(h,arm),c=Math.cos(yaw),s=Math.sin(yaw);for(const a of parts){const at=p.add(v(a.x*c+a.z*s,a.y,-a.x*s+a.z*c)),material=mat('mapped streetlamp '+a.kind,a.color,.05,.8);cube('OSM streetlamp '+a.kind,a.w,a.h,a.l,at,material,bucket,yaw)}const [lat,lon]=toGeo(p);streetLamps.set(e.type+':'+e.id,{id:'lamp:'+e.type+':'+e.id,lat,lon,yaw,h,arm,station:q.s,x:p.x,y:p.y,z:p.z,source:'OSM · poste; dimensões estimadas'})}
function point(e,bucket){let t=e.tags||{},p=toWorld(e.lat??e.center?.lat,e.lon??e.center?.lon),q=nearest(p);if(q.d<6||q.d>350)return;p.y=ground(p);
 const white=mat("service canopy","#dbded7"),blue=mat("service accent","#427a99"),concrete=mat("OSM concrete","#939a98");
 if(t.amenity==="fuel"||t.amenity==="charging_station"){cube("service canopy",9,.35,6,p.add(v(0,3.6,0)),white,bucket);for(let x of [-3,3]){cube("canopy column",.25,3.5,.25,p.add(v(x,1.75,0)),concrete,bucket);cube("pump",.65,1.35,.6,p.add(v(x,.68,1.3)),blue,bucket)}}
 else if(window.RotaAtlas.classify(t)==="warehouse"){if(q.d>18){const road=sample(q.s).p,yaw=Math.atan2(road.x-p.x,road.z-p.z),h=Math.min(15,Math.max(4,window.RotaAtlas.buildingVolume({...t,building:"warehouse"}).top));warehouseFace(e,p.add(v(Math.sin(yaw)*6,0,Math.cos(yaw)*6)),yaw,18,12,h,true,bucket)}}else if(["car","car_repair","tyres"].includes(t.shop)){cube("OSM schematic commercial building",7,3.2,5,p.add(v(0,1.6,0)),white,bucket);cube("OSM schematic shop sign",3,.5,.12,p.add(v(0,2.8,2.6)),blue,bucket)}else if(t.barrier==="toll_booth"){cube("toll booth",2.2,2.6,2.4,p.add(v(0,1.3,0)),white,bucket)}
}
function clean(){for(const b of chunks.values())for(const m of b.meshes)m.dispose();chunks.clear();seen.clear();records.clear();places.clear();buildings.clear();waters.clear();tunnels.clear();bridges.clear();crossings.clear();warehouses.clear();terminalModels.clear();streetLamps.clear();guardrails.clear();meshes=[]}
async function refresh(force=false){
 if(disposed||pending||!real){if(!real)status("Infraestrutura: cenário didático offline");return}let car=getPlayer();if(!car)return;let p=car.root.position;if(!force&&last&&B.Vector3.Distance(last,p)<650)return;
 pending=true;const requestPosition=p.clone();let [lat,lon]=toGeo(requestPosition),key=Math.round(lat*1000)+":"+Math.round(lon*1000),q=(()=>{const a="(around:550,"+lat+","+lon+")",b="(around:1500,"+lat+","+lon+")";return '[out:json][timeout:8];(way'+a+'[bridge];way'+a+'[tunnel];way'+a+'[railway];node'+a+'[amenity~"^(fuel|charging_station)$"];node'+a+'[barrier=toll_booth];);out geom 65;(nwr'+b+'[aeroway~"^(aerodrome|terminal|hangar)$"];nwr'+b+'[railway~"^(station|halt|freight_terminal|yard)$"];nwr'+b+'[landuse=port];nwr'+b+'[harbour=yes];nwr'+b+'[amenity=ferry_terminal];);out tags center 30;way'+b+'[aeroway=runway];out geom 8;(nwr'+a+'[shop~"^(car|car_repair|tyres)$"];way'+a+'[amenity~"^(fuel|charging_station)$"];nwr'+a+'[building=warehouse];nwr'+a+'[industrial~"^(warehouse|logistics)$"];);out tags center 18;(way'+a+'[natural=water];way'+a+'[waterway~"^(river|stream|canal|riverbank)$"];way'+a+'[landuse=reservoir];way'+a+'[natural=coastline];);out geom 20;node'+b+'[place~"^(suburb|neighbourhood|quarter|city_district|town|city|village)$"][name];out body 15;node'+a+'[highway=street_lamp];out body 30;way'+a+'[barrier=guard_rail];out geom 12;way'+a+'[building];out geom '+(economy?50:100)+';'})();
 status("Infraestrutura: consultando OSM…");controller=new AbortController();let timer=setTimeout(()=>controller.abort(),10000);
 try{let res=await fetch("https://overpass-api.de/api/interpreter",{method:"POST",body:new URLSearchParams({data:q}),signal:controller.signal});if(!res.ok)throw Error("HTTP "+res.status);let data=await res.json();if(disposed)return;if(!Array.isArray(data.elements)||data.remark)throw Error("Consulta incompleta");if(chunks.has(key)){const old=chunks.get(key);for(const m of old.meshes)m.dispose();for(const id of old.ids){seen.delete(id);records.delete(id);places.delete(id);buildings.delete(id);waters.delete(id);tunnels.delete(id);bridges.delete(id);crossings.delete(id);warehouses.delete(id);terminalModels.delete(id);streetLamps.delete(id);guardrails.delete(id)}chunks.delete(key)}let bucket=[],ids=[],guardCount=0;const inventory=window.RotaAtlas?.corridorRecords(data.elements,[lat,lon])||[];
 const unique=new Map();for(const e of (data.elements||[]).slice(0,400)){const id=e.type+':'+e.id,old=unique.get(id);if(!old||(e.geometry?.length||0)>(old.geometry?.length||0))unique.set(id,e)}
 for(const e of [...unique.values()].slice(0,220)){let id=e.type+":"+e.id;if(seen.has(id))continue;try{const t=e.tags||{};if(t.barrier==='guard_rail'&&e.type==='way')guardCount+=mappedGuardrail(e,bucket,Math.max(0,(economy?36:60)-guardCount));else if(t.highway==='street_lamp'&&e.type==='node')mappedStreetLamp(e,bucket);else if(terminal(e,bucket)){}else if(t.building&&e.geometry?.length>=4&&window.RotaAtlas.classify(t)==="warehouse")polygon(e,bucket);else if(["dealer","workshop","fuel","charging","warehouse"].includes(window.RotaAtlas.classify(t))&&Number.isFinite(e.lat??e.center?.lat)&&Number.isFinite(e.lon??e.center?.lon)){point(e,bucket)}else if(e.type==="node"){const place=window.RotaAtlas.urbanPlace(e);if(place)places.set(id,place);else point(e,bucket)}else if(window.RotaMarine.waterKind(t))water(e,bucket);else if(t.building)polygon(e,bucket);else linear(e,bucket);seen.add(id);ids.push(id)}catch(err){console.warn("OSM geometry skipped",id,err.message)}}
 for(const item of inventory)if(ids.includes(item.id))records.set(item.id,item);chunks.set(key,{meshes:bucket,ids});while(chunks.size>3){const old=chunks.keys().next().value,b=chunks.get(old);for(const m of b.meshes)m.dispose();for(const id of b.ids){seen.delete(id);records.delete(id);places.delete(id);buildings.delete(id);waters.delete(id);tunnels.delete(id);bridges.delete(id);crossings.delete(id);warehouses.delete(id);terminalModels.delete(id);streetLamps.delete(id);guardrails.delete(id)}chunks.delete(old)}
 last=requestPosition;status("OSM: "+records.size+" registros de infraestrutura · "+buildings.size+" edifícios renderizados");
 }catch(e){if(!disposed)status("Infraestrutura OSM indisponível · cenário básico ativo")}finally{clearTimeout(timer);pending=false}
}
return {refresh,guardrailsNear(s){return [...guardrails.values()].flat().filter(q=>Math.abs(q.station-s)<=180).sort((a,b)=>Math.abs(a.station-s)-Math.abs(b.station-s)).slice(0,economy?24:48)},streetLampsNear(s){return [...streetLamps.values()].filter(q=>Math.abs(q.station-s)<=220).sort((a,b)=>Math.abs(a.station-s)-Math.abs(b.station-s)).slice(0,economy?12:24)},waterHighlightsNear(s){return [...waters.values()].flatMap(w=>w.highlights||[]).map(h=>h.model).filter(h=>Math.abs(h.station-s)<=300).sort((a,b)=>Math.abs(a.station-s)-Math.abs(b.station-s)).slice(0,economy?32:64)},animateWater(t,wind,day,cloud){waterPhase=t;for(const w of waters.values())for(const h of w.highlights||[]){const a=window.RotaMarine.highlightFrame(t,wind,day,cloud,h.model.phase);h.mesh.position.y=h.y+a.offset;h.mesh.scaling.z=a.scale;h.mesh.visibility=a.opacity}},terminalsNear(s){return [...terminalModels.values()].filter(q=>Math.abs(q.station-s)<=300).sort((a,b)=>Math.abs(a.station-s)-Math.abs(b.station-s)).slice(0,10)},warehousesNear(s){return [...warehouses.values()].filter(q=>Math.abs(q.station-s)<=300).sort((a,b)=>Math.abs(a.station-s)-Math.abs(b.station-s)).slice(0,18)},crossingsNear(s){return [...crossings.values()].flat().filter(q=>q.s>=s-180&&q.s<=s+220).slice(0,60)},bridgesNear(s){return [...bridges.entries()].flatMap(([id,ranges])=>ranges.filter(r=>r.end>=s-180&&r.start<=s+220).map(r=>({...r,id:id+':'+r.start.toFixed(2)})))},tunnelsNear(s){return [...tunnels.entries()].flatMap(([id,ranges])=>ranges.filter(r=>r.end>=s-180&&r.start<=s+220).map(r=>({...r,id:id+':'+r.start.toFixed(2)})))},tunnelAt(s){return [...tunnels.values()].flat().find(r=>s>=r.start&&s<=r.end)||null},inventory(){const car=getPlayer();if(!car)return [];const [lat,lon]=toGeo(car.root.position);return [...records.values()].map(r=>({...r,distance:Math.hypot((r.lat-lat)*111132,(r.lon-lon)*111320*Math.cos((r.lat+lat)*Math.PI/360))})).sort((a,b)=>a.distance-b.distance)},urban(){const car=getPlayer();if(!car)return null;const [lat,lon]=toGeo(car.root.position),near=[...places.values()].map(p=>({...p,distance:Math.hypot((p.lat-lat)*111132,(p.lon-lon)*111320*Math.cos((p.lat+lat)*Math.PI/360))})).sort((a,b)=>a.distance-b.distance)[0]||null,types={},heightSources={};for(const b of buildings.values()){types[b.kind]=(types[b.kind]||0)+1;heightSources[b.source]=(heightSources[b.source]||0)+1}return {model:"urban-v1",near,buildings:buildings.size,types,heightSources,economy}},terminals(){const car=getPlayer();if(!car)return [];const [lat,lon]=toGeo(car.root.position);return window.RotaAtlas.terminalRecords([...records.values()]).map(r=>({...r,distance:Math.hypot((r.lat-lat)*111132,(r.lon-lon)*111320*Math.cos((r.lat+lat)*Math.PI/360))})).sort((a,b)=>a.distance-b.distance)},hydrology(){const types={};let rendered=0;for(const w of waters.values()){types[w.kind]=(types[w.kind]||0)+1;if(w.rendered)rendered++}return {records:waters.size,rendered,highlights:[...waters.values()].reduce((n,w)=>n+(w.highlights?.length||0),0),phase:waterPhase,types}},snapshot(){return {model:"infra-v1",mappedTunnels:[...tunnels.values()].flat(),mappedBridges:[...bridges.values()].flat(),mappedCrossings:[...crossings.values()].flat(),warehouseModels:[...warehouses.values()],terminalModels:[...terminalModels.values()],streetLamps:[...streetLamps.values()],guardrails:[...guardrails.values()].flat(),records:records.size,zones:chunks.size,meshes:[...chunks.values()].reduce((n,b)=>n+b.meshes.length,0),pending}},tick(dt){elapsed+=dt;if(elapsed>12){elapsed=0;refresh()}},dispose(){disposed=true;controller?.abort();clean()}}
}};
})();