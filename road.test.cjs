const R=require('./road.js');const assert=require('node:assert/strict');
const pts=R.smooth([{x:0,z:0},{x:0,z:100},{x:100,z:100},{x:100,z:200}]);
assert.equal(pts[0].z,0);assert.equal(pts.at(-1).z,200);assert(pts.every((p,i)=>!i||p.s>pts[i-1].s));assert(pts.every((p,i)=>!i||Math.abs(R.wrapAngle(Math.atan2(p.tx,p.tz)-Math.atan2(pts[i-1].tx,pts[i-1].tz)))<.25));
let cars=Array.from({length:16},(_,i)=>({id:i,s:35+i*32,lane:i%2===0?1.8:-1.8,dir:i%2===0?1:-1,l:4+i%3,w:1.8,speed:10+i%5,cruise:14+i%5,waiting:false})),minGap=Infinity;
for(let i=0;i<3600;i++){cars=R.trafficPlan(cars,{s:300,offset:1.8,l:4.1,w:1.78},650,1/30,()=>.002);for(let d of [-1,1]){let a=cars.filter(c=>c.dir===d&&!c.waiting).sort((a,b)=>a.s-b.s);for(let j=1;j<a.length;j++){let g=a[j].s-a[j-1].s-(a[j].l+a[j-1].l)/2;minGap=Math.min(minGap,g);assert(g>=2.49)}}}
let state={s:5,offset:1.8,speed:0};for(let i=0;i<1200;i++){state=R.guidedMove(state,{accel:3,steer:i%400<200?1:-1,grip:1,brake:false},1/30,{curvature:()=>.02,length:1200},{max:40,w:2.55});assert(Math.abs(state.offset)+2.55/2<=3.6)}
assert(state.s>100);console.log('PASS: curved geometry, 120s traffic simulation, min gap '+minGap.toFixed(2)+' m, lane boundaries');
const vehicle={max:40,w:1.8},geom={curvature:()=>.12,length:2000},initial={s:100,offset:1.8,speed:25},control={accel:0,steer:0,grip:1,brake:false};
const manual=R.guidedMove(initial,control,.05,geom,vehicle),assist=R.guidedMove(initial,{...control,autoBrake:true},.05,geom,vehicle);
assert.equal(manual.speed,25);assert(manual.s>100);assert(assist.speed<25);assert(R.guidedMove(initial,{...control,accel:-8,brake:true},.05,geom,vehicle).speed<25);
console.log('PASS: manual speed retained on tight curves; optional braking and pedal response');

const baseCar={id:100,s:20,lane:1.8,dir:1,l:4,w:1.8,speed:12,cruise:14,waiting:false},stopEvent={id:'stop-a',s:80,dir:1,kind:'stop'};
let stoppedCar=baseCar,wait=0,crossed=false;
for(let i=0;i<1800;i++){stoppedCar=R.trafficPlan([stoppedCar],null,500,1/30,()=>0,1,[],[stopEvent])[0];if(stoppedCar.s<80&&stoppedCar.s>75&&stoppedCar.speed<=.25)wait+=1/30;if(stoppedCar.s>=80){assert(wait>=.99);crossed=true;break}}
assert(crossed,'car must stop, dwell and resume');
const far={...baseCar,s:10},close={...baseCar,s:65};
assert(Number.isFinite(R.trafficControl(far,[{...stopEvent,kind:'signal',phase:'amber'}],.1).cap));
assert.equal(R.trafficControl(close,[{...stopEvent,kind:'signal',phase:'amber'}],.1).cap,Infinity);
assert(Number.isFinite(R.trafficControl(close,[{...stopEvent,kind:'signal',phase:'red'}],.1).cap));
assert.equal(R.trafficControl(close,[{...stopEvent,kind:'signal',phase:'green'}],.1).cap,Infinity);
const yieldCar={...baseCar,s:77};assert.equal(R.trafficControl(yieldCar,[{...stopEvent,kind:'yield'}],.1).target,4.5);
assert(R.trafficControl(close,[{...stopEvent,kind:'speed',value:20}],.1).target<close.cruise);
assert.equal(R.trafficControl(close,[{...stopEvent,dir:-1}],.1).cap,Infinity);
let queue=[{...baseCar,s:50},{...baseCar,id:101,s:30}];for(let i=0;i<1800;i++){queue=R.trafficPlan(queue,null,500,1/30,()=>0,1,[],[{...stopEvent,kind:'signal',phase:'red'}]);assert(queue.every(c=>c.s<=77.001));assert(Math.abs(queue[0].s-queue[1].s)>=6.49)}
console.log('PASS: mandatory stop dwell and restart, amber braking decision, red queue, yield and speed anticipation');

const multilane=[{...baseCar,id:201,s:100,lane:1.8,speed:0,cruise:0},{...baseCar,id:202,s:94,lane:5.4,speed:12,cruise:14}];
const separate=R.trafficPlan(multilane,null,500,.1,()=>0);assert(separate.find(c=>c.id===202).s>95);assert(separate.find(c=>c.id===201).s===100);
let wide={s:30,offset:1.8,speed:15};for(let i=0;i<300;i++)wide=R.guidedMove(wide,{accel:0,steer:1,grip:1,brake:false},1/30,{length:1000,curvature:()=>0,halfWidth:7.2},{max:40,w:1.8});assert(wide.offset>5.4&&wide.offset+.9<=7.2);
console.log('PASS: independent parallel lanes and four-lane steering envelope');

const slowWide={...baseCar,id:301,s:155,lane:5.4,speed:7,cruise:7},fastWide={...baseCar,id:302,s:120,lane:5.4,speed:14,cruise:22};
const options={laneChanges:true};
const change=R.laneChangePlan([slowWide,fastWide],null,1000,.1,()=>0).find(c=>c.id===302);
assert.equal(change.signal,'←');assert.equal(change.maneuver.target,1.8);
for(const obstacle of [{...baseCar,id:303,s:112,lane:1.8,speed:23,cruise:23},{...baseCar,id:303,s:137,lane:1.8,speed:7,cruise:7}])assert.equal(R.laneChangePlan([slowWide,fastWide,obstacle],null,1000,.1,()=>0).find(c=>c.id===302).maneuver,null);
assert.equal(R.laneChangePlan([slowWide,fastWide],{s:120,offset:1.8,w:1.8,l:4,speed:10},1000,.1,()=>0).find(c=>c.id===302).maneuver,null);
assert.equal(R.laneChangePlan([slowWide,fastWide],null,1000,.1,()=>.02).find(c=>c.id===302).maneuver,null);
let sim=[slowWide,fastWide],passed=false,returned=false,indicated=false,intermediate=false;
for(let i=0;i<1800;i++){sim=R.trafficPlan(sim,null,1000,1/30,()=>0,1,[],[],options);const c=sim.find(c=>c.id===302),o=sim.find(c=>c.id===301);if(c.signal==='←')indicated=true;if(c.offset>1.8+.01&&c.offset<5.4-.01)intermediate=true;if(c.passes>0&&c.s>o.s+(c.l+o.l)/2)passed=true;if(passed&&c.lane===5.4&&!c.maneuver){returned=true;break}if(!c.waiting&&!o.waiting&&Math.abs(c.offset-o.offset)<(c.w+o.w)/2)assert(Math.abs(c.s-o.s)>=(c.l+o.l)/2-.001)}
assert(indicated&&intermediate&&passed&&returned,'indicated smooth pass and safe return');
console.log('PASS: blocked target, curve restriction, smooth signalled pass and return');

const rampOptions={laneChanges:true,ramps:true},entry={...baseCar,id:401,s:200,lane:9,offset:9,rampRole:'entry',speed:12,cruise:22},exit={...baseCar,id:402,s:850,lane:5.4,offset:5.4,rampRole:'exit',speed:16,cruise:22};assert.equal(R.laneChangePlan([entry],null,1600,.1,()=>0,1,true)[0].maneuver.target,5.4);assert.equal(R.laneChangePlan([entry,{...baseCar,id:403,s:194,lane:5.4,speed:25}],null,1600,.1,()=>0,1,true)[0].maneuver,null);assert.equal(R.laneChangePlan([exit],null,1600,.1,()=>0,1,true)[0].maneuver.target,9);let merged=entry,exiting=exit;for(let i=0;i<150;i++){merged=R.trafficPlan([merged],null,1600,1/30,()=>0,1,[],[],rampOptions)[0];exiting=R.trafficPlan([exiting],null,1600,1/30,()=>0,1,[],[],rampOptions)[0]}assert.equal(merged.lane,5.4);assert.equal(exiting.lane,9);for(let i=0;i<1500;i++){exiting=R.trafficPlan([exiting],null,1600,1/30,()=>0,1,[],[],rampOptions)[0];if(exiting.waiting)break}assert(exiting.waiting);let held={...entry,s:454,speed:12};for(let i=0;i<30;i++)held=R.trafficPlan([held],{s:455,offset:5.4,w:1.8,l:4,speed:0},1600,1/30,()=>0,1,[],[],rampOptions)[0];assert(held.s<=455.001);console.log('PASS: auxiliary entry gap, smooth merge, exit and end-of-lane stop');

const rg={length:1600,curvature:()=>0,halfWidth:7.2,ramps:true},rv={w:1.8,max:35},rc={accel:0,steer:1,grip:1,brake:false,autoBrake:false};let rp={s:810,offset:5.4,speed:10};for(let i=0;i<300;i++)rp=R.guidedMove(rp,rc,1/30,rg,rv);assert(rp.offset>8&&rp.offset<=10.8-rv.w/2);for(let i=0;i<1100&&!rp.branch;i++)rp=R.guidedMove(rp,{...rc,steer:0},1/30,rg,rv);assert(rp.branch&&rp.s>=1150);for(let i=0;i<1200;i++)rp=R.guidedMove(rp,{...rc,steer:0},1/30,rg,rv);assert.equal(rp.s,1450);assert.equal(rp.speed,0);assert(Math.abs(rp.offset-R.branchCenter(rp.s))<1);let main=R.guidedMove({s:1149.9,offset:5.4,speed:10},{...rc,steer:0},.1,rg,rv);assert(!main.branch&&main.s>1150);let hold=R.guidedMove({s:479.9,offset:9,speed:10},{...rc,steer:0},.1,rg,rv);assert(hold.s<480&&hold.speed===0);assert(R.branchCenter(1350)===33);console.log('PASS: drivable ramp, branch commitment, terminal stop and main route retained');

assert.deepEqual(R.networkPlans({s:100}).map(p=>p.id),['A','B','main']);assert.deepEqual(R.networkPlan({s:100},'B').path,['here','forkA','forkB','B']);assert(R.networkPlan({s:100},'A').distance>1332);assert.equal(R.networkPlan({s:1200},'A').id,'B');assert.equal(R.networkPlan({s:1700,branch:true,branchId:'B'},'main').id,'B');let second=R.guidedMove({s:1649.9,offset:9,speed:10},{...rc,steer:0},.1,{...rg,length:2200},rv);assert(second.branch&&second.branchId==='B');for(let i=0;i<1200;i++)second=R.guidedMove(second,{...rc,steer:0},1/30,{...rg,length:2200},rv);assert.equal(second.s,1950);assert.equal(second.speed,0);assert.deepEqual(R.shortestPath([{from:'x',to:'z',weight:8},{from:'x',to:'y',weight:2},{from:'y',to:'z',weight:3}],'x','z'),{distance:5,path:['x','y','z']});assert.equal(R.shortestPath([],'x','z'),null);console.log('PASS: graph shortest paths, missed exit recalculation, second drivable branch');

{
const conn={reconnect:true,mainSpeed:4,branchSpeed:14};const detour=R.networkPlan({s:1600},'main',conn);assert(detour.viaReturn&&detour.distance>582);assert(!R.networkPlan({s:1600},'main',{...conn,mainSpeed:22}).viaReturn);assert(R.connectedPlans({s:2000,branch:true,branchId:'B'},conn).every(x=>x.id==='main'));assert.equal(R.branchCenter(2100,'B'),9);let rejoin={s:2099.9,offset:9,speed:10,branch:true,branchId:'B'};for(let i=0;i<200&&rejoin.branch;i++)rejoin=R.guidedMove(rejoin,{...rc,steer:-1},1/30,{...rg,length:2200,reconnect:true},rv);assert(!rejoin.branch&&rejoin.offset<=7.2-rv.w/2);let wait={s:2159.9,offset:9,speed:10,branch:true,branchId:'B'};wait=R.guidedMove(wait,{...rc,steer:0},.1,{...rg,length:2200,reconnect:true},rv);assert(wait.branch&&wait.speed===0);console.log('PASS: weighted bypass, branch return and guided merge boundary');
}

{
const net={laneChanges:true,ramps:true,network:{reconnect:true,mainSpeed:18,branchSpeed:14}};let actor={...baseCar,id:404,s:1760,lane:33,offset:R.branchCenter(1760,'B'),branchId:'B',routeChoice:'B',speed:10,cruise:14};let joined=false;for(let i=0;i<1800;i++){actor=R.trafficPlan([actor],null,2200,1/30,()=>0,1,[],[],net)[0];if(actor.returnCount){joined=true;break}}assert(joined&&actor.lane===5.4&&!actor.branchId);const blocker={...baseCar,id:405,s:2100,lane:9,offset:9,speed:0};const atJoin={...actor,id:406,s:2100,lane:33,offset:9,branchId:'B',routeChoice:'B'};assert.equal(R.prepareNetworkTraffic([atJoin,blocker],null,net.network)[0].lane,33);assert.equal(R.prepareNetworkTraffic([atJoin],null,net.network)[0].lane,9);const standOff={...atJoin,s:R.RETURN.join-1.02};const transferred=R.prepareNetworkTraffic([standOff],null,net.network)[0];assert.equal(transferred.lane,9);assert.equal(transferred.s,standOff.s);const stats=R.networkMetrics([{...actor,s:1800,speed:2},{...atJoin,speed:8}]);assert.equal(stats.find(s=>s.id==='main').queued,1);assert.equal(stats.find(s=>s.id==='B').speed,8);console.log('PASS: autonomous bypass, reserved merge, segment speed and queue monitoring');
}

{
const opts={reconnect:true,approachSpeed:4,mainSpeed:22,branchASpeed:14,branchSpeed:14};const via=R.networkPlan({s:1100},'main',opts);assert.deepEqual(via.returns,['A']);const after=R.networkPlan({s:1460,branch:true,branchId:'A'},'B',opts);assert(after.returns.includes('A')&&after.id==='B');assert.equal(R.branchCenter(R.RETURN_A.join,'A'),9);let car={s:R.RETURN_A.join,offset:9,speed:10,branch:true,branchId:'A'};for(let i=0;i<200&&car.branch;i++)car=R.guidedMove(car,{...rc,steer:-1},1/30,{...rg,length:2200,reconnect:true},rv);assert(!car.branch&&car.s<R.RETURN_A.end);assert.equal(R.congestionLevel({count:2,speed:3,queued:2}),'heavy');assert.equal(R.congestionLevel({count:0,speed:18}),'empty');assert.equal(R.congestionLevel({count:1,speed:14}),'free');console.log('PASS: connected A return, downstream destinations and congestion classification');
}

{
const net={laneChanges:true,ramps:true,network:{reconnect:true,mainSpeed:18,approachSpeed:18,branchASpeed:14,branchSpeed:14}};let actor={...baseCar,id:606,s:1270,lane:33,offset:R.branchCenter(1270,'A'),branchId:'A',routeChoice:'A',speed:10,cruise:14};for(let i=0;i<1800&&!actor.returnCount;i++)actor=R.trafficPlan([actor],null,2200,1/30,()=>0,1,[],[],net)[0];assert(actor.returnCount===1&&actor.lane===5.4&&!actor.branchId);const q=[{...baseCar,id:8,s:1539,lane:33,branchId:'A',speed:0},{...baseCar,id:10,s:1530,lane:33,branchId:'A',speed:1}];const queues=R.mergeQueues(q);assert.equal(queues.find(x=>x.id==='A').stopped,2);assert.equal(R.variableMessages(R.networkMetrics(q),queues)[0].level,'warning');assert.equal(R.variableMessages(R.networkMetrics([]),R.mergeQueues([]))[1].level,'normal');console.log('PASS: A autonomous merge, queue detection and variable message states');
}

{
const L=R.LOOP.length,n=R.loopNodes();assert(Math.hypot(n[0].x-n.at(-1).x,n[0].z-n.at(-1).z)<1e-7);assert.equal(n[0].tz,n.at(-1).tz);assert.equal(R.loopPose(0,true).tz,-1);assert(Math.abs(R.loopGap(L-5,5,L)-10)<1e-8);const g={length:L,curvature:()=>0,halfWidth:3.6,loop:true};const p=R.guidedMove({s:L-.2,offset:1.8,speed:12},{...rc,steer:0},.1,g,rv);assert(p.s<2&&p.speed>0&&p.laps===1);let c={...baseCar,id:21,s:L-.2,lane:1.8,offset:1.8,speed:10,cruise:14,dir:1};let a=R.loopTraffic([c],null,L,.1,()=>0)[0];assert(a.s<2&&!a.waiting&&a.laps===1);let reverse={...c,s:.2,dir:-1,lane:-1.8,offset:-1.8};a=R.loopTraffic([reverse],null,L,.1,()=>0)[0];assert(a.s>L-2&&a.laps===1);const lead={...c,id:22,s:3,speed:0};a=R.loopTraffic([c,lead],null,L,.1,()=>0)[0];assert(a.s===c.s&&a.speed===0);assert.strictEqual(R.wrapS(L-.2,L),L-.2);assert.strictEqual(R.wrapS(L,L),0);assert.strictEqual(R.wrapS(-L,L),0);assert(Math.abs(R.wrapS(-.2,L)-(L-.2))<1e-9);assert(R.loopTargets(L,L-5).every(t=>t.distance>0&&t.distance<L));console.log('PASS: closed geometry, both traffic directions, seam following and cyclic destination distance');
}

{
const {bridge:b,tunnel:t}=R.STRUCTURES;assert.equal(R.structureHeight(b.start),0);assert.equal(R.structureHeight(b.deckStart),b.height);assert.equal(R.structureHeight(b.deckEnd),b.height);assert.equal(R.structureHeight(b.end),0);for(let s=b.start;s<b.end;s++)assert(Math.abs(R.structureHeight(s+1)-R.structureHeight(s))<.09);assert.equal(R.structureHeight(t.start),0);assert.equal(R.structureAt(t.start),'tunnel');assert.equal(R.structureAt(t.end+1),null);assert(t.clearance>4.5&&t.halfWidth>10.8);const rules=R.structureEvents();assert.equal(rules.length,4);assert(rules.filter(e=>e.value===60).every(e=>e.s===t.start-35||e.s===t.end+35));assert(R.networkPlan({s:1460,branch:true,branchId:'A'},'B',{reconnect:true}).returns.includes('A'));console.log('PASS: continuous viaduct elevation, tunnel clearance, bidirectional limits and connected accesses');
}

{const v={w:1.8,max:40},s={s:20,offset:1.8,speed:10},g={curvature:()=>0,length:200,halfWidth:7.2},c={accel:0,steer:1,grip:1,autoBrake:false,lateralVelocity:.5};const n=R.guidedMove(s,c,.1,g,v);assert(Math.abs(n.offset-1.85)<1e-9)}

{const a=R.elevationProfile([100,105,110,115],300);assert.equal(a.samples,4);assert.equal(a.datum,100);assert.equal(a.ascent,15);assert.equal(a.descent,0);assert(Math.abs(R.profileAt(a,150)-107.5)<1e-9);assert.equal(R.profileAt(a,-1),100);assert.equal(R.profileAt(a,301),115);const b=R.elevationProfile([100,100,1000,100,100],400);assert.equal(b.corrected,1);assert.equal(b.maximum,100);const c=R.elevationProfile([10,100,190,280],300);assert(c.maxGrade<=.12000001);const rev=R.elevationProfile([280,190,100,10],300);assert.deepEqual(c.heights,rev.heights.slice().reverse());assert(R.profileGraphic(a).split(' ').length===4);assert.throws(()=>R.elevationProfile([10,NaN],100));assert.throws(()=>R.elevationProfile([10,20],0));console.log('PASS: DEM profile interpolation, spike rejection, grade bounds, direction symmetry and chart coordinates')}
