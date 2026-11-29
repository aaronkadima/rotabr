const assert=require('node:assert/strict'),T=require('./transit.js'),R=require('./road.js');
const sim=T.create(1200,true,true),rail=sim.events.find(e=>e.kind==='rail');assert(rail);assert(sim.snapshot().some(e=>e.kind==='metro'));assert(sim.snapshot().some(e=>e.kind==='busstop'));
sim.step(6,[]);assert.equal(rail.phase,'warning');sim.step(5,[{s:rail.s,l:4}]);assert.equal(rail.phase,'warning');
sim.step(.1,[]);assert.equal(rail.phase,'closed');assert(sim.snapshot().some(e=>e.kind==='train'));assert.equal(sim.stopPlayer(rail.s-10,rail.s,4),rail.s-8);assert.equal(sim.stopPlayer(rail.s+10,rail.s,4),rail.s+8);
assert(sim.barriers().filter(x=>x.kind==='rail').length===2);sim.step(16,[]);assert.equal(rail.phase,'opening');sim.step(2.1,[]);assert.equal(rail.phase,'open');assert.equal(sim.stopPlayer(rail.s-10,rail.s,4),null);
const real=T.create(2000,false,true);assert.equal(real.events.length,0);real.add('rail',300,'osm:1');real.add('rail',305,'osm:2');assert.equal(real.events.length,1);
const cars=[{id:1,s:40,lane:1.8,dir:1,l:4,w:1.8,speed:10,cruise:10,waiting:false},{id:2,s:70,lane:1.8,dir:1,l:4,w:1.8,speed:10,cruise:10,waiting:false}];const u=R.trafficPlan(cars,null,500,.1,()=>0,1,[{s:72,dir:1,carId:1}]);assert(u.find(c=>c.id===2).s>70);
console.log('PASS: crossing occupancy, gates, bidirectional safety, metro and bus stop isolation');