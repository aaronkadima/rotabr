const assert=require('node:assert/strict'),R=require('./rules.js'),Road=require('./road.js');
assert.equal(R.kmh('80'),80);assert.equal(R.kmh('80 km/h'),80);assert.equal(R.kmh('80 mph'),null);assert.equal(R.kmh('signals'),null);
assert.equal(R.bank(.1),-.05);assert.equal(R.bank(-.1),.05);assert.equal(R.bank(0),0);
assert.equal(R.signalPhase(0),'green');assert.equal(R.signalPhase(19),'amber');assert.equal(R.signalPhase(25),'red');
const ev=R.trainingEvents(1000);assert.equal(R.speedAt(ev,200,50).value,30);assert.equal(R.speedAt(ev,850,50).value,50);
assert.equal(R.speedAt([{kind:'speed',dir:1,s:10,end:30,value:60,source:'OSM'}],31,50).value,50);
let state={};assert.equal(R.advanceRules(ev,state,319,321,10,.1,0)[0].ok,false);
state={};for(let i=0;i<10;i++)R.advanceRules(ev,state,315,315,0,.1,0);assert.equal(R.advanceRules(ev,state,319,321,1,.1,0)[0].ok,true);
assert.equal(R.advanceRules(ev,{},539,541,6,.1,20)[0].ok,false);
assert.equal(R.advanceRules(ev,{},539,541,6,.1,0)[0].ok,true);
assert.equal(R.maneuver({maneuver:{type:'roundabout',exit:3}}),'Rotatória · saída 3');
let cars=[{id:1,s:85,lane:1.8,dir:1,l:4,w:1.8,speed:15,cruise:15,waiting:false}];for(let i=0;i<150;i++)cars=Road.trafficPlan(cars,null,600,.04,()=>0,1,[{s:100,dir:1}]);assert(cars[0].s<=97.01);assert(cars[0].speed<.1);const old=cars[0].s;for(let i=0;i<100;i++)cars=Road.trafficPlan(cars,null,600,.04,()=>0,1,[]);assert(cars[0].s>old+5);
console.log('PASS: signed banking, scoped speed limits, signal phases, stop and red rules, traffic stops/resumes, navigation');
{const C=require('./context.js'),way=(id,nodes,coords,tags={})=>({type:'way',id,nodes,geometry:coords.map(([lat,lon])=>({lat,lon})),tags:{highway:'secondary',...tags}}),a=way(1,[1,2],[[0,0],[1,0]]),b=way(2,[2,3],[[1,0],[1,20]]),c=way(3,[3,4],[[1,20],[2,30]]),d=way(4,[8,9],[[1,22],[2,40]]),e=way(5,[3,5],[[1,20],[3,40]],{bridge:'yes'}),p=q=>({d:Math.abs(q.lon)});assert.deepEqual(C.connectedWays([a,c,b,d,e],p).map(x=>x.id),[2,3]);assert.equal(C.connectedWays([a,c,b],p,1).length,1);console.log('PASS: connected secondary ways propagate through shared nodes, exclude disconnected and grade separated roads')}
