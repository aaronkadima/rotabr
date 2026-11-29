/* ROTA BR 0.9 — geographical driving renderer (MapLibre 4.x + Three r160).
   The game simulation remains authoritative; the map is its synchronized renderer. */
(function(root){
"use strict";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const RAD=Math.PI/180;
const COLORS={natural:{land:"#c6c9aa",green:"#79946d",water:"#739eae",road:"#777b7c",building:"#c3b9a7",sky:"#a6c4d6"},night:{land:"#282f34",green:"#354c40",water:"#233e50",road:"#777b87",building:"#535b66",sky:"#172635"},urban:{land:"#d6d1c5",green:"#9bac8f",water:"#80b5c8",road:"#99948d",building:"#c2b1a4",sky:"#b5cbd8"}};
function mercatorFrame(T,M,anchor,altitude){const p=M.MercatorCoordinate.fromLngLat(anchor,altitude),k=p.meterInMercatorCoordinateUnits();return {p,k,matrix:new T.Matrix4().set(k,0,0,p.x,0,0,-k,p.y,0,k,0,p.z,0,0,0,1)}}
function vehicle(T,v,color){
 const g=new T.Group(),paint=new T.MeshPhysicalMaterial({color,metalness:.42,roughness:.27,clearcoat:.85,clearcoatRoughness:.19}),glass=new T.MeshStandardMaterial({color:0x233743,metalness:.25,roughness:.2}),tire=new T.MeshStandardMaterial({color:0x15181a,roughness:.9}),rim=new T.MeshStandardMaterial({color:0x9ba1a2,metalness:.7,roughness:.3}),tail=new T.MeshStandardMaterial({color:0x992322,emissive:0x771514,emissiveIntensity:.3}),head=new T.MeshStandardMaterial({color:0xffeed0,emissive:0xffe3a7,emissiveIntensity:.12}),trim=new T.MeshStandardMaterial({color:0x30363a,roughness:.75});
 const part=(w,h,l,x,y,z,m)=>{const q=new T.Mesh(new T.BoxGeometry(w,h,l),m);q.position.set(x,y,z);g.add(q);return q};
 const loft=(sections,material)=>{sections=sections.slice().sort((a,b)=>a[0]-b[0]);const pos=[],idx=[],N=8;for(let j=0;j<sections.length;j++){const [z,w,lo,hi]=sections[j],h=hi-lo;for(const [x,y] of [[-.82,0],[.82,0],[1,.22],[1,.72],[.76,1],[-.76,1],[-1,.72],[-1,.22]])pos.push(x*w/2,lo+y*h,z);if(j)for(let i=0;i<N;i++){let k=j*N+i,n=j*N+(i+1)%N;idx.push(k-N,k,n-N,n-N,k,n)}}for(let i=1;i<N-1;i++){idx.push(0,i,i+1);let k=(sections.length-1)*N;idx.push(k,k+i+1,k+i)}const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();const mesh=new T.Mesh(geo,material);material.side=T.DoubleSide;g.add(mesh)};
 const {w,l,h}=v,moto=v.key==="moto",truck=v.key==="truck",van=v.key==="van",pick=v.key==="pickup",r=clamp(h*.22,.27,.53),wheels=[];
 if(moto){loft([[-.4,w*.3,h*.35,h*.55],[0,w*.64,h*.36,h*.72],[.44,w*.4,h*.36,h*.58]],paint);part(.18,.25,l*.66,0,h*.30,0,trim);part(.32,.11,.56,0,h*.58,-.28,trim);part(.52,.44,.51,0,h*.78,-.62,paint);part(w*.9,.04,.06,0,h*.86,.52,rim);part(.24,.14,.07,0,h*.65,l*.42,head);part(.23,.07,.05,0,h*.55,-l*.49,tail)}
 else{
 loft([[-l*.5,w*.8,h*.2,h*.44],[-l*.44,w*.96,h*.18,h*.52],[-l*.26,w,h*.17,h*.55],[l*.29,w,h*.17,h*.53],[l*.45,w*.96,h*.18,h*.46],[l*.5,w*.8,h*.22,h*.39]],paint);
 const z0=truck?l*.12:van?-l*.45:pick?-l*.13:-l*.34,z1=truck?l*.46:van?l*.40:l*.28,r0=truck?l*.16:van?-l*.41:pick?-l*.08:-l*.26,r1=truck?l*.39:van?l*.30:l*.14,roof=truck?h*.78:h;
 loft([[z0,w*.84,h*.47,h*.55],[r0,w*.82,h*.48,roof*.96],[r1,w*.81,h*.48,roof*.96],[z1,w*.83,h*.45,h*.50]],glass);
 loft([[r0,w*.80,roof*.94,roof*.97],[r0+.08,w*.83,roof*.96,roof],[r1-.08,w*.81,roof*.96,roof],[r1,w*.78,roof*.94,roof*.97]],paint);
 for(const sign of [-1,1]){part(w*.20,.10,.05,sign*w*.32,h*.40,l*.501,head);part(w*.20,.11,.05,sign*w*.32,h*.43,-l*.501,tail);part(.12,.1,.17,sign*w*.49,h*.61,l*.18,trim)}
 part(w*.45,.13,.035,0,h*.30,l*.504,trim);for(let i=0;i<4;i++)part(w*.40,.012,.04,0,h*.25+i*.029,l*.51,rim);part(.34,.13,.025,0,h*.34,-l*.514,rim);for(const side of [-1,1]){for(const z of [r0+.08,(r0+r1)*.5,r1-.08])part(.048,Math.max(.08,roof-h*.55),.08,side*w*.402,(roof+h*.55)*.5,z,paint);part(.034,.045,.15,side*w*.496,h*.49,0,rim)}part(w*.83,.09,.08,0,h*.22,-l*.49,trim);
 if(truck)part(w*.95,h*.64,l*.60,0,h*.65,-l*.18,paint);
 if(pick)part(w*.74,.06,l*.30,0,h*.48,-l*.31,trim);
 }
 for(const z of [-l*.31,l*.31])for(const side of (moto?[0]:[-1,1])){const pivot=new T.Group();pivot.position.set(side*w*.39,r,z);g.add(pivot);const spin=new T.Group();pivot.add(spin);const width=moto?.14:Math.min(.32,w*.15);for(const [radius,depth,m] of [[r,width,tire],[r*.68,width+.008,rim]]){const mesh=new T.Mesh(new T.CylinderGeometry(radius,radius,depth,20),m);mesh.rotation.z=Math.PI/2;spin.add(mesh)}for(let i=0;i<5;i++){const a=i*Math.PI*2/5,spoke=new T.Mesh(new T.BoxGeometry(width+.014,r*.11,r*.62),trim);spoke.position.set(0,Math.sin(a)*r*.33,Math.cos(a)*r*.33);spoke.rotation.x=-a;spin.add(spoke)}wheels.push({pivot,spin,front:z>0})}
 return {g,wheels,r,tail,head}
}
function treeModel(T,p){const g=new T.Group(),parts=root.RotaVisuals.treeParts([...p.id].reduce((n,c)=>n*31+c.charCodeAt(0)|0,17),p.height);for(const a of parts){const geometry=a.shape==="trunk"?new T.CylinderGeometry(.37,.5,1,9):new T.IcosahedronGeometry(.5,2),material=new T.MeshStandardMaterial({color:a.color,roughness:.95}),mesh=new T.Mesh(geometry,material);mesh.scale.set(a.w,a.h,a.l);mesh.position.set(a.x,a.y,a.z);g.add(mesh)}return {g,wheels:[]}}
function lifeModel(T,kind){const g=new T.Group(),flash=[];for(const [shape,w,h,l,x,y,z,color,tag] of root.RotaLife.parts[kind]||[]){let geo=shape==="wheel"?new T.CylinderGeometry(w/2,w/2,h,16):shape==="sphere"?new T.SphereGeometry(.5,10,8):new T.BoxGeometry(w,h,l),m=new T.MeshStandardMaterial({color,roughness:.65,emissive:tag?color:0x000000,emissiveIntensity:tag?.1:0}),o=new T.Mesh(geo,m);o.position.set(x,y,z);if(shape==="wheel")o.rotation.z=Math.PI/2;if(shape==="sphere")o.scale.set(w,h,l);g.add(o);if(tag)flash.push(m)}return {g,flash,wheels:[]}}
function create(opts){
 const M=root.maplibregl,T=root.THREE;if(!M||!T)throw Error("Renderizador geográfico indisponível");
 const host=opts.host;let elevationAvailable=false;let map,disposed=false,ready=false,shown=false,failed=false,frameCount=0,terrainOn=true,exaggeration=1,buildingsOn=true,theme="natural",last=null,elapsed=0,mapLayer=null,models=new Map(),renderer,scene,camera,firstFrame=false,timeoutId,terrainSource=false,mapErrors=0,routeVisible=false;
 let details=true,patternCount=0,weatherKey="",treeCount=0;let originalBuildings=[],protectedLayers=[],clearance={removed:0,kept:0,updates:0,mode:"initial"},clearanceElapsed=0,previousPosition=null,lastCameraPath=[];const style=opts.style||"https://tiles.openfreemap.org/styles/liberty";
 function status(s){opts.status(s)}
 function fail(msg){if(failed||disposed)return;failed=true;ready=false;status(msg);setTimeout(()=>{if(!disposed)opts.onFailure(msg)},0)}
 function lnglat(p){return [p.lon,p.lat]}
 function height(p){try{const e=terrainOn?map.queryTerrainElevation(lnglat(p)):0;if(Number.isFinite(e)){if(terrainOn)elevationAvailable=true;return e}}catch{}return 0}
 function addPatterns(){for(const theme of ["natural","urban","night"])for(const kind of ["asphalt","facade"]){const id="rotabr-"+kind+"-"+theme;if(map.hasImage(id))continue;const img=root.RotaVisuals.pixels(kind,theme);map.addImage(id,{width:img.width,height:img.height,data:new Uint8Array(img.data)},{pixelRatio:2});patternCount++}}
function applyDetails(){if(!ready)return;const road=map.getLayer("rotabr-road-surface");if(road)map.setPaintProperty(road.id,"fill-pattern",details?"rotabr-asphalt-"+theme:null);for(const l of map.getStyle().layers||[]){if(l.type==="fill-extrusion"&&(l["source-layer"]==="building"||/building/.test(l.id)))map.setPaintProperty(l.id,"fill-extrusion-pattern",details?"rotabr-facade-"+theme:null)}}
function applyWeatherLight(s){const n=theme==="night"||!!s.night,w=Math.round((s.wet||0)*4)/4,key=n+":"+w;if(key===weatherKey)return;weatherKey=key;try{map.setLight({anchor:"map",color:n?"#a7b8df":w>.25?"#e4ebf0":"#fff0d6",intensity:n?.28:.72-w*.32,position:[1.2,210,48]})}catch{}if(scene)scene.children.filter(x=>x.isLight).forEach(x=>{x.intensity=x.isHemisphereLight?(n?.55:1.6-w*.25):(n?.55:2.2-w*.95)});}
function themeApply(){if(!map||!ready)return;const C=COLORS[theme];for(const l of map.getStyle().layers||[]){const id=l.id.toLowerCase(),sl=l["source-layer"];try{
 if(l.type==="background")map.setPaintProperty(l.id,"background-color",C.land);
 else if(l.type==="fill"&&(sl==="water"||/water/.test(id)))map.setPaintProperty(l.id,"fill-color",C.water);
 else if(l.type==="fill"&&(sl==="landcover"||sl==="landuse"&&/park|grass|forest|wood|garden/.test(id)))map.setPaintProperty(l.id,"fill-color",C.green);
 else if(l.type==="fill-extrusion"&&(sl==="building"||/building/.test(id))){map.setPaintProperty(l.id,"fill-extrusion-color",C.building);map.setLayoutProperty(l.id,"visibility",buildingsOn&&(opts.preview||last?.camera===2||l.id==="rotabr-protected-buildings")&&!(l.id==="rotabr-protected-buildings"&&(opts.preview||last?.camera===2))?"visible":"none")}
 else if(l.type==="line"&&sl==="transportation"&&!/casing|rail|tunnel|ferry|path|bridge/.test(id)&&/road|motorway|trunk|primary|secondary|tertiary|street|minor|service/.test(id))map.setPaintProperty(l.id,"line-color",C.road);
 else if(l.type==="symbol"&&/poi|shop|housenumber|transit|airport/.test(id))map.setLayoutProperty(l.id,"visibility","none");
 }catch{}}
 try{map.setLight({anchor:"map",color:theme==="night"?"#a3b5df":"#fff4dc",intensity:theme==="night"?.35:.65,position:[1.2,210,48]})}catch{}
 if(scene){scene.children.filter(x=>x.isLight).forEach(x=>{x.intensity=x.isHemisphereLight?(theme==="night"?.48:1.6):(theme==="night"?.6:2.2)})}
 host.style.background=C.sky;weatherKey="";applyDetails();if(last)applyWeatherLight(last);map.triggerRepaint();
 }
 function setBuildingVisibility(mode){
 const protectedMode=!opts.preview&&mode!==2;for(const l of originalBuildings){if(map.getLayer(l.id))map.setLayoutProperty(l.id,"visibility",buildingsOn&&!protectedMode?"visible":"none")}
 if(map.getLayer("rotabr-protected-buildings"))map.setLayoutProperty("rotabr-protected-buildings","visibility",buildingsOn&&protectedMode?"visible":"none");
 clearance.mode=protectedMode?"protected":"panoramic";
}
function refreshClearance(snapshot,dt,force=false){
 if(opts.preview||!root.RotaClearance||!map.getSource("rotabr-protected-footprints"))return;
 clearanceElapsed+=dt;if(snapshot.camera===2){if(clearance.mode!=="panoramic")setBuildingVisibility(2);return}
 if(clearance.mode!=="protected"){setBuildingVisibility(snapshot.camera);force=true}
 const p=snapshot.player,origin=[p.lon,p.lat],moved=previousPosition?Math.hypot((origin[0]-previousPosition[0])*111320*Math.cos(p.lat*RAD),(origin[1]-previousPosition[1])*111132):Infinity;
 if(!force&&clearanceElapsed<.45&&moved<4)return;
 clearanceElapsed=0;previousPosition=origin;let features=[],queried=new Set();
 for(const l of originalBuildings){const key=l.source+":"+(l["source-layer"]||"");if(queried.has(key))continue;queried.add(key);try{features.push(...map.querySourceFeatures(l.source,l["source-layer"]?{sourceLayer:l["source-layer"]}:{}))}catch{}}
 const result=root.RotaClearance.protect(features,origin,[snapshot.clearancePath||[],lastCameraPath],5.5);
 map.getSource("rotabr-protected-footprints").setData(result.data);clearance={mode:"protected",removed:result.removed,kept:result.data.features.length,updates:clearance.updates+1};
}
function cameraFor(snapshot){
 const p=snapshot.player,offset=(distance)=>[p.lon+Math.sin(p.yaw)*distance/(111320*Math.cos(p.lat*RAD)),p.lat+Math.cos(p.yaw)*distance/111132];
 if(snapshot.camera===2){lastCameraPath=[];return {center:offset(0),bearing:p.yaw/RAD,pitch:50,zoom:17.6}}
 const cockpit=snapshot.camera===1,cp=root.RotaVehicleUI.profile(p.spec.key),driverShift=cockpit?cp.shift:0,side=point=>[point[0]+Math.cos(p.yaw)*driverShift/(111320*Math.cos(p.lat*RAD)),point[1]-Math.sin(p.yaw)*driverShift/111132],eye=side(offset(cockpit?cp.forward:-Math.max(7.5,p.spec.l*1.4))),target=side(offset(cockpit?cp.forward+Math.min(cp.look,cp.eye*4.5):5)),ground=height(p),eyeAltitude=ground+(cockpit?cp.eye:Math.max(4.3,p.spec.h+1.2)),targetAltitude=ground+.12;
 lastCameraPath=[eye,offset(0),target];
 try{if(typeof map.calculateCameraOptionsFromTo==="function"){const o=map.calculateCameraOptionsFromTo(eye,eyeAltitude,target,targetAltitude);if(Number.isFinite(o.zoom)&&Number.isFinite(o.pitch))return {...o,pitch:clamp(o.pitch,0,80),zoom:clamp(o.zoom,15,23.5)}}}catch{}
 return {center:target,bearing:p.yaw/RAD,zoom:cockpit?22:20.5,pitch:cockpit?76:70}
}
function makeLayer(){return {id:"rotabr-vehicles",type:"custom",renderingMode:"3d",onAdd(m,gl){
  scene=new T.Scene();camera=new T.Camera();const amb=new T.HemisphereLight(0xdce8ff,0x6f7066,1.6);scene.add(amb);const sun=new T.DirectionalLight(0xfff2d9,2.2);sun.position.set(-15,30,20);scene.add(sun);
  renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});renderer.autoClear=false;renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
 },render(gl,args){if(disposed||!shown||!last||!renderer)return;try{
  const matrix=Array.isArray(args)||ArrayBuffer.isView(args)?args:args?.defaultProjectionData?.mainMatrix||args?.modelViewProjectionMatrix;
  if(!matrix||matrix.length!==16)throw Error("Matriz de projeção inválida");
  const anchor=last.player,baseHeight=height(anchor),frame=mercatorFrame(T,M,lnglat(anchor),baseHeight),seen=new Set();
  treeCount=0;for(const p of [anchor,...last.traffic,...(last.life||[]),...(details?(last.vegetation||[]):[])]){if(p.waiting)continue;const mc=M.MercatorCoordinate.fromLngLat(lnglat(p),height(p)+.12+(p.lift||0)),dx=(mc.x-frame.p.x)/frame.k,dz=-(mc.y-frame.p.y)/frame.k;if(Math.hypot(dx,dz)>650)continue;seen.add(p.id);let obj=models.get(p.id);if(!obj){obj=p.kind==="mappedtree"?treeModel(T,p):p.kind?lifeModel(T,p.kind):vehicle(T,p.spec,p.color);models.set(p.id,obj);scene.add(obj.g)}obj.g.visible=!(p.id==="player"&&last.camera===1);if(p.kind==="mappedtree")treeCount++;obj.g.position.set(dx,(mc.z-frame.p.z)/frame.k,dz);obj.g.rotation.set(p.pitch||0,p.yaw||0,p.roll||0,"YXZ");for(const w of obj.wheels){w.spin.rotation.x=p.distance/obj.r;w.pivot.rotation.y=w.front?(p.steer||0)*.3:0}if(obj.tail)obj.tail.emissiveIntensity=p.braking?1.8:.3;if(obj.head)obj.head.emissiveIntensity=last.night?.95:.12;for(const m of obj.flash||[])m.emissiveIntensity=p.flash?1.8:.08}
  for(const [id,obj] of models)if(!seen.has(id)){obj.g.visible=false;if(String(id).startsWith("osm-tree:")){obj.g.traverse(x=>{x.geometry?.dispose();x.material?.dispose()});scene.remove(obj.g);models.delete(id)}}
  camera.projectionMatrix.copy(new T.Matrix4().fromArray(matrix).multiply(frame.matrix));camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();renderer.resetState();renderer.render(scene,camera);frameCount++;
  if(!firstFrame){firstFrame=true;clearTimeout(timeoutId);opts.onReady();status("Mapa 3D ativo · cartografia vetorial");}
 }catch(e){fail("Mapa 3D: "+e.message)}},onRemove(){for(const o of models.values())o.g.traverse(x=>{x.geometry?.dispose();if(x.material)x.material.dispose()});models.clear();renderer?.dispose();renderer=null}}}
 function load(){
  if(disposed||ready)return;try{
   addPatterns();const layers=map.getStyle().layers||[],src=Object.keys(map.getStyle().sources||{}).find(k=>map.getStyle().sources[k].type==="vector");
   if(src&&!layers.some(l=>l.type==="fill-extrusion"&&l["source-layer"]==="building"))map.addLayer({id:"rotabr-buildings",type:"fill-extrusion",source:src,"source-layer":"building",minzoom:14,paint:{"fill-extrusion-color":"#c3b9a7","fill-extrusion-height":["coalesce",["to-number",["get","render_height"],8],8],"fill-extrusion-base":["coalesce",["to-number",["get","render_min_height"],0],0],"fill-extrusion-opacity":.96}});
   originalBuildings=(map.getStyle().layers||[]).filter(l=>l.type==="fill-extrusion"&&(l["source-layer"]==="building"||/building/.test(l.id)));if(!opts.preview){const footprintSources=new Set();for(const l of originalBuildings){const key=l.source+":"+(l["source-layer"]||"");if(footprintSources.has(key))continue;footprintSources.add(key);const layer={id:"rotabr-footprints-"+footprintSources.size,type:"fill",source:l.source,paint:{"fill-color":"#a9a59a","fill-opacity":.06}};if(l["source-layer"])layer["source-layer"]=l["source-layer"];map.addLayer(layer,l.id)}map.addSource("rotabr-protected-footprints",{type:"geojson",data:{type:"FeatureCollection",features:[]}});map.addLayer({id:"rotabr-protected-buildings",type:"fill-extrusion",source:"rotabr-protected-footprints",paint:{"fill-extrusion-color":COLORS[theme].building,"fill-extrusion-height":["get","height"],"fill-extrusion-base":["get","base"],"fill-extrusion-opacity":.96}});setBuildingVisibility(last?.camera||0)}
   if(!opts.noTerrain){map.addSource("rotabr-dem",{type:"raster-dem",tiles:["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],tileSize:256,maxzoom:14,encoding:"terrarium",attribution:"Terrain: AWS Open Data / Mapzen"});terrainSource=true;if(terrainOn)map.setTerrain({source:"rotabr-dem",exaggeration})}
   if(opts.roadSurface){map.addSource("rotabr-surface",{type:"geojson",data:opts.roadSurface});map.addLayer({id:"rotabr-road-surface",type:"fill",source:"rotabr-surface",paint:{"fill-color":"#50565a","fill-opacity":.94}});map.addSource("rotabr-lanes",{type:"geojson",data:opts.laneLines});map.addLayer({id:"rotabr-road-lanes",type:"line",source:"rotabr-lanes",paint:{"line-color":["get","color"],"line-width":1.8,"line-opacity":.95}})}
   map.addSource("rotabr-route",{type:"geojson",data:opts.route.length>=2?{type:"Feature",geometry:{type:"LineString",coordinates:opts.route},properties:{}}:{type:"FeatureCollection",features:[]}});map.addLayer({id:"rotabr-route",type:"line",source:"rotabr-route",layout:{visibility:routeVisible?"visible":"none","line-cap":"round","line-join":"round"},paint:{"line-color":"#f3b858","line-width":3,"line-opacity":.7}});
   map.addSource("rotabr-mission",{type:"geojson",data:{type:"FeatureCollection",features:(opts.points||[]).map(p=>({type:"Feature",geometry:{type:"Point",coordinates:p.coordinates},properties:{color:p.color,label:p.label}}))}});map.addLayer({id:"rotabr-mission",type:"circle",source:"rotabr-mission",paint:{"circle-radius":7,"circle-color":["get","color"],"circle-stroke-width":2,"circle-stroke-color":"#ffffff","circle-opacity":.92}});if(!opts.preview){mapLayer=makeLayer();map.addLayer(mapLayer)}ready=true;themeApply();if(opts.preview){firstFrame=true;clearTimeout(timeoutId);opts.onReady();status("Exploração 3D · sem rota de condução")}map.triggerRepaint();
  }catch(e){fail("Falha na composição do mapa: "+e.message)}
 }
 map=new M.Map({container:host,style,center:opts.center||opts.route[0],zoom:opts.preview?15.5:19.6,pitch:opts.preview?55:72,bearing:0,maxPitch:80,maxZoom:24,interactive:!!opts.preview,attributionControl:true,antialias:true,fadeDuration:0,renderWorldCopies:false});
 map.on("load",load);map.on("error",e=>{mapErrors++;if(!ready&&mapErrors>=2)fail("Mapa externo indisponível · cenário local")});map.on("webglcontextlost",()=>fail("Contexto WebGL cartográfico perdido"));
 timeoutId=setTimeout(()=>{if(!firstFrame)fail("Mapa 3D demorou a carregar · cenário local")},18000);
 return {update(snapshot,dt){if(disposed||failed||opts.preview)return;last=snapshot;elapsed+=dt;if(!shown||!ready||elapsed<.05)return;elapsed=0;applyWeatherLight(snapshot);const cameraOptions=cameraFor(snapshot);refreshClearance(snapshot,.05);map.jumpTo(cameraOptions);map.triggerRepaint();if(firstFrame&&frameCount%20<2)status("Mapa 3D · "+(terrainOn?(elevationAvailable?"relevo DEM ativo":"aguardando elevação"):"relevo desligado")+" · OSM"+(clearance.mode==="protected"?" · visão protegida":""))},show(v){shown=v;if(v){map.resize();map.triggerRepaint()}},setTheme(t){if(COLORS[t]){theme=t;themeApply()}},setTerrain(v){terrainOn=v;if(ready&&terrainSource)map.setTerrain(v?{source:"rotabr-dem",exaggeration}:null)},setExaggeration(v){exaggeration=clamp(Number(v)||1,.5,1.8);if(ready&&terrainSource&&terrainOn)map.setTerrain({source:"rotabr-dem",exaggeration})},setDetails(v){details=v;applyDetails();map.triggerRepaint()},setBuildings(v){buildingsOn=v;themeApply();if(ready)setBuildingVisibility(last?.camera||0)},setRoute(v){routeVisible=v;if(ready&&map.getLayer("rotabr-route"))map.setLayoutProperty("rotabr-route","visibility",v?"visible":"none")},snapshot(){return {ready,shown,failed,preview:!!opts.preview,frameCount,details,patternCount,treeCount,clearance:{...clearance},elevationAvailable,terrainOn,exaggeration,buildingsOn,theme,routeVisible,center:map.getCenter().toArray()}},dispose(){disposed=true;clearTimeout(timeoutId);map.remove();host.replaceChildren()}};
}
root.RotaGeo={create};
})(window);