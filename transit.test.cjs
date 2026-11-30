const assert=require('node:assert/strict'),T=require('./transit.js'),R=require('./road.js');
const sim=T.create(1200,true,true),rail=sim.events.find(e=>e.kind==='rail');assert(rail);assert(sim.snapshot().some(e=>e.kind==='metro'));assert(sim.snapshot().some(e=>e.kind==='busstop'));
sim.step(6,[]);assert.equal(rail.phase,'warning');sim.step(5,[{s:rail.s,l:4}]);assert.equal(rail.phase,'warning');
sim.step(.1,[]);assert.equal(rail.phase,'closed');assert(sim.snapshot().some(e=>e.kind==='train'));assert.equal(sim.stopPlayer(rail.s-10,rail.s,4),rail.s-8);assert.equal(sim.stopPlayer(rail.s+10,rail.s,4),rail.s+8);
assert(sim.barriers().filter(x=>x.kind==='rail').length===2);sim.step(16,[]);assert.equal(rail.phase,'opening');sim.step(2.1,[]);assert.equal(rail.phase,'open');assert.equal(sim.stopPlayer(rail.s-10,rail.s,4),null);
const real=T.create(2000,false,true);assert.equal(real.events.length,0);real.add('rail',300,'osm:1');real.add('rail',305,'osm:2');assert.equal(real.events.length,1);
const cars=[{id:1,s:40,lane:1.8,dir:1,l:4,w:1.8,speed:10,cruise:10,waiting:false},{id:2,s:70,lane:1.8,dir:1,l:4,w:1.8,speed:10,cruise:10,waiting:false}];const u=R.trafficPlan(cars,null,500,.1,()=>0,1,[{s:72,dir:1,carId:1}]);assert(u.find(c=>c.id===2).s>70);
console.log('PASS: crossing occupancy, gates, bidirectional safety, metro and bus stop isolation');
const j=T.create(1200,false,false);j.addJunction(600,'junction',0);const e=j.events[0];
for(let i=0;i<220;i++)j.step(.1,[{s:600,l:4}]);assert.equal(e.crossAge,null);assert.equal(e.phase,'closed');
j.step(.2,[]);assert.equal(e.crossAge,0);assert(j.snapshot().filter(o=>o.kind==='crosscar').length===2);
assert.equal(j.barriers().filter(b=>b.kind==='junction').length,2);assert.equal(j.stopPlayer(590,600,4),592);
let previous=j.snapshot().find(o=>o.kind==='crosscar').offset;j.step(1,[]);assert(j.snapshot().find(o=>o.kind==='crosscar').offset>previous);
for(let i=0;i<70;i++)j.step(.1,[]);assert.equal(e.completed,1);assert.equal(j.snapshot().filter(o=>o.kind==='crosscar').length,0);
for(let i=0;i<70;i++)j.step(.1,[]);assert.equal(e.phase,'open');assert.equal(j.barriers().length,0);
console.log('PASS: coordinated cross traffic, occupied junction guard and bidirectional closure');

const rt=T.create(500,false,false);rt.addRoundabout();const re=rt.events[0];assert.equal(re.kind,'roundabout');assert(T.roundPath().length>60);assert.equal(T.roundPath()[0][1],0);for(let i=0;i<120;i++)rt.step(.1,[{s:220,l:4}]);assert.equal(re.phase,'warning');assert.equal(rt.barriers().length,1);assert.equal(rt.stopPlayer(190,200,4),192);rt.step(.1,[{s:190,l:4}]);assert.equal(re.phase,'closed');const x=rt.snapshot()[0].world.x;rt.step(1,[]);assert(rt.snapshot()[0].world.x>x);for(let i=0;i<250;i++)rt.step(.1,[]);assert.equal(re.completed,1);assert.equal(re.phase,'open');assert.equal(rt.barriers().length,0);const pt=T.roundPose(T.ROUND.side+Math.PI*(T.ROUND.r+1.8)/2);assert(Math.abs(pt.x-1.8)<1e-6&&Math.abs(pt.z-200)<1e-6);console.log('PASS: roundabout route, occupied entry, single-direction priority and side vehicle path');

{
const j=T.create(1200,false,false);for(const x of T.JUNCTIONS)j.addJunction(x.s,x.id,x.offset);j.addOverpass();assert.equal(j.events.length,3);for(let i=0;i<130;i++)j.step(.1,[]);assert.equal(j.events[0].phase,'open');assert.equal(j.events[1].phase,'closed');assert(j.snapshot().some(o=>o.gradeSeparated));assert(j.barriers().every(b=>b.kind!=='overpass'));assert.equal(j.stopPlayer(550,570,4),null);assert.equal(T.overpassHeight(0),6.4);assert.equal(T.overpassHeight(110),0);assert(T.overpassHeight(64)>0&&T.overpassHeight(64)<6.4);for(let i=0;i<720;i++)j.step(.1,[]);assert(j.events.filter(e=>e.kind==='junction').every(e=>e.completed>0));console.log('PASS: coordinated junction offsets and grade-separated traffic independent of main road closures');
}
