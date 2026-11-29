const assert=require('node:assert/strict'),L=require('./life.js');
const a=L.create(1200,540,50,true);
assert(a.events.some(e=>e.kind==='fuel'));assert(a.events.some(e=>e.kind==='policepost'));assert(a.actors.some(e=>e.kind==='cyclist'));assert(a.actors.some(e=>e.kind==='scooter'));assert(a.actors.some(e=>e.kind==='pedestrian'));
let radar=a.events.find(e=>e.kind==='radar');let r=a.step(.1,radar.s-1,radar.s+1,75,()=>50);assert.equal(r.notices[0].over,true);assert.equal(a.step(.1,radar.s-1,radar.s+1,75,()=>50).notices.length,0);
const b=L.create(1200,540,50,false);assert.equal(b.actors.length,0);assert.equal(b.step(.1,239,241,45,()=>50).notices[0].over,false);
for(const kind of ['radar','fuel','policepost','police','ambulance','cyclist','scooter','pedestrian'])assert(L.parts[kind].every(p=>p.slice(1,7).every(Number.isFinite)));
for(let i=0;i<6000;i++)a.step(.05,0,0,0,()=>50);assert(a.actors.every(o=>o.s>=0&&o.s<=1200));
console.log('PASS: life actors, bounds, radar detection and duplicate prevention');