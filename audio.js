/* Original procedural Web Audio; stereo proximity, not HRTF or recorded vehicle sounds. */
(function(root){
"use strict";
const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:a));
function spatial(x,z,yaw){
 x=Number.isFinite(x)?x:0;z=Number.isFinite(z)?z:0;yaw=Number.isFinite(yaw)?yaw:0;
 const distance=Math.hypot(x,z),right=x*Math.cos(yaw)-z*Math.sin(yaw);
 return {distance,pan:clamp(right/Math.max(5,distance),-1,1),gain:distance>=100?0:Math.pow(1-distance/100,2)};
}
function levels(s={}){
 const speed=clamp(Math.abs(s.speed),0,70),rpm=clamp(s.rpm,0,10000),wet=clamp(s.wet,0,1),rain=clamp(s.rain,0,1),wind=clamp(s.wind,0,100),cabin=s.cabin?.8:1;
 return {engineHz:s.electric?55+speed*2.6:35+rpm*.028,engine:.09*cabin,road:Math.min(.08,speed*.0025)*(1+wet*.3)*cabin,wind:Math.min(.06,speed*.001+wind*.0002)*cabin,rain:rain*.07*cabin};
}
function voices(cars,yaw){return (Array.isArray(cars)?cars:[]).map(c=>({...spatial(c.x,c.z,yaw),speed:clamp(Math.abs(c.speed),0,70)})).filter(c=>c.gain>0).sort((a,b)=>a.distance-b.distance).slice(0,3).map(c=>({...c,hz:35+c.speed*3,volume:.025*c.gain}));}
function create(ctx,{diagnostics=false}={}){
 const master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);let audible=false,volume=.7;
 const analyser=diagnostics&&ctx.createAnalyser?ctx.createAnalyser():null;
 if(analyser){analyser.fftSize=1024;master.connect(analyser)}
 const samples=analyser?new Float32Array(analyser.fftSize):null;
 const param=(p,v,t=.12)=>p.setTargetAtTime(v,ctx.currentTime,t);
 const oscillator=(type,stereo=false)=>{const o=ctx.createOscillator(),g=ctx.createGain(),p=stereo?ctx.createStereoPanner?.():null;o.type=type;g.gain.value=0;o.connect(g);if(p){g.connect(p);p.connect(master)}else g.connect(master);o.start();return {o,g,p}};
 const engine=oscillator("triangle"),traffic=Array.from({length:3},()=>oscillator("triangle",true));
 const buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),data=buffer.getChannelData(0);let seed=123456;for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1}
 const noise=(type,hz)=>{const o=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();o.buffer=buffer;o.loop=true;f.type=type;f.frequency.value=hz;g.gain.value=0;o.connect(f);f.connect(g);g.connect(master);o.start();return {g,f}};
 const road=noise("lowpass",460),wind=noise("bandpass",950),rain=noise("highpass",1800);
 function enabled(v){v=!!v;if(v===audible)return;audible=v;param(master.gain,v?volume:0,.045)}
 function setVolume(v){volume=clamp(v,0,1);param(master.gain,audible?volume:0,.045);return volume}
 function update(s){const l=levels(s);param(engine.o.frequency,l.engineHz);param(engine.g.gain,l.engine);param(road.g.gain,l.road);param(wind.g.gain,l.wind);param(rain.g.gain,l.rain);const a=voices(s.cars,s.yaw);for(let i=0;i<traffic.length;i++){const n=traffic[i],v=a[i];param(n.g.gain,v?.volume||0);if(v){param(n.o.frequency,v.hz);if(n.p)param(n.p.pan,v.pan)}}}
 function snapshot(){let rms=null;if(analyser&&samples){analyser.getFloatTimeDomainData(samples);let sum=0;for(const x of samples)sum+=x*x;rms=Math.sqrt(sum/samples.length)}return {context:ctx.state||"unknown",enabled:audible,volume,rms}}
 return {enabled,update,setVolume,snapshot};
}
const api={spatial,levels,voices,create};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.RotaAudio=api;
})(typeof window!=="undefined"?window:globalThis);
