/* ROTA BR 0.8 — OSM road context; visual intersections and advisory controls. */
(function(root){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function matchSegment(a,b,nearest,sample){
 const p=nearest(a),q=nearest(b),m=nearest(a.add(b).scale(.5)),dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);
 if(L<2||p.d>7||q.d>7||m.d>5||Math.abs(q.s-p.s)<L*.55||Math.abs(q.s-p.s)>L*1.6)return null;
 const t=sample(m.s),dot=(dx*t.d.x+dz*t.d.z)/L;if(Math.abs(dot)<.82)return null;
 return {from:Math.min(p.s,q.s),to:Math.max(p.s,q.s),forward:dot>0}
}
function create(ctx){
 const {B,scene,nearest,sample,toWorld,toGeo,mat,box,getPlayer,bankHeight,status,addEvents,setMeta}=ctx;
 let disposed=false,loading=false,last=null,timer=0,abort=null,meshes=[],ids=new Set(),metadata=[],zones=[],generation=0;
 const V=(x=0,y=0,z=0)=>new B.Vector3(x,y,z);
 const R=root.RotaRules;
 function segmentGeometry(a,b,width,meshList){
  const dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);if(L<1||L>300)return;
  const n=V(dz/L,0,-dx/L),pos=[],idx=[0,2,1,1,2,3],norm=[];
  for(const p of [a,b])for(const side of [-1,1]){const x=p.add(n.scale(width/2*side)),q=nearest(x);x.y=sample(q.s).p.y+bankHeight(q.s,q.offset)-.014;pos.push(x.x,x.y,x.z)}
  B.VertexData.ComputeNormals(pos,idx,norm);const vd=new B.VertexData();vd.positions=pos;vd.indices=idx;vd.normals=norm;
  const mesh=new B.Mesh("OSM connecting road",scene);vd.applyToMesh(mesh);mesh.material=mat("connecting asphalt","#353a3d",0,.94);mesh.material.backFaceCulling=false;mesh.receiveShadows=true;meshList.push(mesh);
 }
 function process(data,center){
  const events=[],group=[],newMeta=[];let rendered=0,signs=0;
  for(const e of (data.elements||[]).slice(0,220)){const t=e.tags||{},id=e.type+":"+e.id;if(ids.has(id))continue;
   if(e.type==="node"){
    const p=nearest(toWorld(e.lat,e.lon)),kind=t.railway==="level_crossing"?"railcrossing":({traffic_signals:"signal",stop:"stop",give_way:"yield",crossing:"crossing"})[t.highway];
    if(t.natural==="tree"&&p.d>=7&&p.d<160)events.push({id:"osm-tree:"+id,kind:"mappedtree",s:p.s,lat:e.lat,lon:e.lon,height:Math.max(3,Math.min(22,parseFloat(t.height)||6)),source:"OSM"});const serviceKind=t.barrier==="toll_booth"?"toll":t.amenity==="fuel"?"fuel":t.amenity==="charging_station"?"charging":t.amenity==="hospital"?"hospital":t.amenity==="police"?"policepost":t.amenity==="weighbridge"?"weigh":null;if(serviceKind&&p.d<=100)events.push({id:"osm-service:"+id,kind:"service:"+serviceKind,s:p.s,offset:p.offset,source:"OSM",name:t.name||""});if(kind&&p.d<=4){events.push({id:"osm:"+id,kind,s:p.s,dir:1,enforce:false,source:"OSM · posição aproximada"+(kind==="signal"?" / ciclo simulado":"")});signs++}ids.add(id);continue
   }
   if(!t.highway||!e.geometry||e.geometry.length<2)continue;
   const pts=e.geometry.map(p=>toWorld(p.lat,p.lon));let matched=[],crosses=false;
   for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],mid=a.add(b).scale(.5),p=nearest(a),q=nearest(b),m=nearest(mid),match=matchSegment(a,b,nearest,sample);
    if(match){matched.push(match);continue}
    if(t.bridge&&t.bridge!=="no"||t.tunnel&&t.tunnel!=="no"||Number(t.layer||0)!==0)continue;
    if(Math.min(p.d,q.d,m.d)<8&&Math.max(p.d,q.d)>10&&B.Vector3.Distance(mid,center)<450)crosses=true;
   }
   if(matched.length){const groups=[];for(const m of matched){let prev=groups.at(-1);if(prev&&prev.forward===m.forward&&m.from<=prev.to+8&&m.to>=prev.from-8){prev.from=Math.min(prev.from,m.from);prev.to=Math.max(prev.to,m.to)}else groups.push({...m})}
    for(let j=0;j<groups.length;j++){let m=groups[j],direction=m.forward?"forward":"backward",reverse=m.forward?"backward":"forward",speed=R.kmh(t["maxspeed:"+direction]||t.maxspeed),opp=R.kmh(t["maxspeed:"+reverse]||t.maxspeed);
     if(speed!==null&&m.to-m.from>=5)events.push({id:"speed:"+id+":"+j,kind:"speed",dir:1,s:m.from,end:m.to,value:speed,source:"OSM · limite cadastrado",enforce:false});
     if(opp!==null&&m.to-m.from>=5)events.push({id:"reverse:"+id+":"+j,kind:"speed",dir:-1,s:m.to,end:m.from,value:opp,source:"OSM · limite cadastrado",enforce:false});
     newMeta.push({from:m.from,to:m.to,name:t.name||t.ref||"",lanes:t.lanes||"",oneway:t.oneway||"",highway:t.highway});
    }
   }
   if(crosses&&rendered<36){const width=clamp(parseFloat(t.width)||((parseFloat(t.lanes)||2)*3.1),3,11);
    for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],mid=a.add(b).scale(.5);if(B.Vector3.Distance(mid,center)>450||nearest(mid).d>180)continue;segmentGeometry(a,b,width,group)}
    rendered++;
   }
   ids.add(id);
  }
  metadata.push(...newMeta);if(metadata.length>800)metadata=metadata.slice(-800);setMeta(metadata);addEvents(events);
  zones.push(group);while(zones.length>3)for(const mesh of zones.shift())mesh.dispose();
  status("OSM: "+rendered+" conexões visuais · "+signs+" sinais · "+newMeta.length+" trechos");
 }
 async function refresh(){if(disposed||loading)return;const car=getPlayer();if(!car)return;const p=car.root.position;if(last&&B.Vector3.Distance(last,p)<450)return;last=p.clone();loading=true;const token=++generation;
  const [lat,lon]=toGeo(p),at=lat.toFixed(5)+","+lon.toFixed(5);
  const q='[out:json][timeout:8];(node(around:180,'+at+')[natural=tree];node(around:450,'+at+')[barrier=toll_booth];node(around:450,'+at+')[amenity~"^(fuel|charging_station|hospital|police|weighbridge)$"];node(around:450,'+at+')[railway=level_crossing];node(around:450,'+at+')[highway~"^(traffic_signals|stop|give_way|crossing)$"];way(around:450,'+at+')[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"];);out geom 220;';
  abort=new AbortController();const tm=setTimeout(()=>abort.abort(),9500);status("OSM: consultando cruzamentos e sinalização…");
  try{const res=await fetch("https://overpass-api.de/api/interpreter",{method:"POST",body:new URLSearchParams({data:q}),signal:abort.signal});if(!res.ok)throw Error("HTTP "+res.status);const data=await res.json();if(!disposed&&token===generation)process(data,p)}catch(e){if(!disposed)status("OSM: contexto indisponível · regras didáticas")}finally{clearTimeout(tm);loading=false}
 }
 return {tick(dt){timer+=dt;if(timer>=15){timer=0;refresh()}},dispose(){disposed=true;abort?.abort();for(const g of zones)for(const m of g)m.dispose();zones=[]}}
}
const api={matchSegment,create};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaContext=api;
})(typeof window!=="undefined"?window:globalThis);