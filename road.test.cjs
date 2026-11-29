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
