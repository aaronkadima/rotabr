const assert=require('node:assert/strict'),M=require('./mirrors.js'),S=require('./services.js');
const player={x:1.8,z:100,yaw:0,w:1.8},road=Array.from({length:45},(_,i)=>({x:0,z:i*2.5,nx:1,nz:0}));
const cars=[{id:1,x:-1.8,z:94,yaw:0,w:1.8,l:4,h:1.5,color:'#bbbbbb'},{id:2,x:1.8,z:60,yaw:0,w:1.8,l:4,h:1.5},{id:3,x:1.8,z:120,yaw:0,w:1.8,l:4,h:1.5}];
const center=M.view(player,road,cars),left=M.view(player,road,cars,'left'),right=M.view(player,road,cars,'right');
assert.equal(center.cars.length,2);assert.equal(center.nearest,6);assert(left.blind);assert(!right.blind);assert(center.lines.every(x=>x.length>1));assert(M.markup(center).includes('polyline'));
const far=center.cars.find(x=>x.id===2),near=center.cars.find(x=>x.id===1);assert(near.w>far.w);assert(!center.cars.some(c=>c.id===3));
const turn=M.view({x:0,z:0,yaw:Math.PI/2,w:1.8},[],[{id:1,x:-10,z:0,yaw:Math.PI/2,w:1.8,l:4,h:1.5}]);assert.equal(turn.nearest,10);
const s=S.create(1200,true),t=s.events.find(e=>e.kind==='toll'),w=s.events.find(e=>e.kind==='weigh');
assert.equal(s.interact(t.s,15,{m:1200,l:4},false).ok,false);assert.equal(s.interact(t.s,0,{m:1200,l:4},false).amount,8);assert.equal(s.interact(t.s,0,{m:1200,l:4},false),null);assert(s.interact(w.s,0,{m:11000,l:9},true).message.includes('14500'));
const real=S.create(1200,false);real.add({id:'osm1',kind:'toll',s:100,simulated:false});assert.equal(real.interact(100,0,{m:1200,l:4},false),null);assert.equal(real.snapshot().length,0);console.log('PASS: metric mirror projection, blind zones, toll and weigh interactions');

{
const t=S.createToll(),v={w:1.8,l:4,m:1200},p={id:'player',s:747,offset:5.4,dir:1,l:4,w:1.8,speed:0};assert.equal(S.tollFee(v),8);assert.equal(S.tollFee({w:.8,l:2,m:200}),4);assert.equal(S.tollFee({w:2.5,l:9,m:10000}),24);assert.equal(t.constrain(p,{s:750,offset:5.4,speed:8}).s,747);assert.equal(t.manual(p,v).amount,8);assert.equal(t.manual(p,v),null);for(let i=0;i<12;i++)t.step(.1,[],p,v);assert.equal(t.constrain(p,{s:750,offset:5.4,speed:3}).s,750);assert.equal(t.snapshot().total,8);const u=S.createToll(),a={...p,offset:1.8};let receipt=null;for(let i=0;i<15;i++)receipt=u.step(.1,[],a,v)||receipt;assert.equal(receipt.amount,8);assert.equal(u.snapshot().receipts,1);const car={id:5,s:753,lane:-5.4,offset:-5.4,dir:-1,l:4,w:1.8,speed:0};assert.equal(u.barriers([car]).length,1);for(let i=0;i<40;i++)u.step(.1,[car],null,v);assert.equal(u.barriers([car]).length,0);assert.equal(u.snapshot().total,8);console.log('PASS: manual/electronic tolls, distinct lanes, controlled gates and single virtual charge');
}

{const t=S.createToll({s:100,approach:70}),v={w:1.8,l:4,m:1200},p={id:'player',s:97,offset:5.4,dir:1,l:4,w:1.8,speed:0};assert.equal(t.manual(p,v).amount,8);assert.equal(t.snapshot().s,100);assert.equal(t.manual(p,v),null)}
