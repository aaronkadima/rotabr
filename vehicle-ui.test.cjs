const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),U=require('./vehicle-ui.js');
const ctx={window:{RotaVehicleUI:U}};vm.runInNewContext(fs.readFileSync(__dirname+'/cockpit.js','utf8'),ctx);
const seen=new Set();
for(const key of Object.keys(U.profiles)){const nodes=new Map(),host={innerHTML:'',querySelector(q){if(!nodes.has(q))nodes.set(q,{attrs:{},textContent:'',innerHTML:'',setAttribute(k,v){this.attrs[k]=String(v)}});return nodes.get(q)}};
const c=ctx.window.RotaCockpit.mount(host,key);assert.equal(c.profile,key);assert(host.innerHTML.includes('data-vehicle="'+key+'"'));assert(!seen.has(host.innerHTML));seen.add(host.innerHTML);
for(const id of ['cockpitWheel','cockpitSpeed','cpSpeedNeedle','cpRpmNeedle','cpFuel','cpBelt','cpWipers','cpRearView','cpLeftView','cpRightView'])assert.equal((host.innerHTML.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
c.update({speed:60,energy:70,belt:true,offset:1.8,s:100,wet:.8,steer:1,throttle:true,traffic:[]},.1);
assert.equal(nodes.get('#cockpitSpeed').textContent,60);assert.equal(nodes.get('#cpWipers').attrs.opacity,key==='moto'?'0':'1');assert.equal(nodes.get('#cpBelt').textContent,key==='moto'?'CAPACETE OK':'CINTO OK');assert.equal(c.cycleWiper(),key==='moto'?'off':'on');}
assert(U.profile('truck').eye>U.profile('van').eye);assert(U.profile('van').eye>U.profile('hatch').eye);assert.equal(U.profile('moto').shift,0);console.log('PASS: five distinct cockpit layouts, instruments, helmet/wipers and driver eye profiles');