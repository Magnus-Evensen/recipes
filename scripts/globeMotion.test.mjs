import test from 'node:test';
import assert from 'node:assert/strict';
import { easeGlobeCamera } from '../src/lib/globeMotion.mjs';
const camera=(longitude,latitude=0,zoom=1)=>({rotation:[longitude,latitude],zoom});
test('drag motion follows its target gradually and then stops exactly',()=>{
 const target=camera(70,-30,2);let current=easeGlobeCamera(camera(0),target,16);
 assert.ok(current.rotation[0]>0&&current.rotation[0]<70);
 for(let i=0;i<80;i++)current=easeGlobeCamera(current,target,16);
 assert.deepEqual(current,target);
 assert.deepEqual(easeGlobeCamera(current,target,16),target);
});
test('smoothing takes the short path across the longitude seam',()=>{
 const result=easeGlobeCamera(camera(179),camera(-179),16);
 assert.ok(result.rotation[0]>179||result.rotation[0]<-179);
});
test('smoothing has the same feel at different frame rates',()=>{
 const a=easeGlobeCamera(camera(0),camera(80),32);
 const b=easeGlobeCamera(easeGlobeCamera(camera(0),camera(80),16),camera(80),16);
 assert.ok(Math.abs(a.rotation[0]-b.rotation[0])<1e-10);
});

test('country focus puts a mid-latitude place at the globe center and preserves zoom',async()=>{
 const {globeCameraForLocation}=await import('../src/lib/globeMotion.mjs');
 const {geoOrthographic}=await import('d3-geo');
 const target=globeCameraForLocation([12.5,42.5],camera(100,-10,1.7));
 assert.equal(target.zoom,1.7);
 const point=geoOrthographic().translate([0,0]).scale(100).rotate([...target.rotation,0])([12.5,42.5]);
 assert.ok(Math.abs(point[0])<1e-8&&Math.abs(point[1])<1e-8);
});
test('polar places center horizontally while using the same tilt bounds as manual movement',async()=>{
 const {globeCameraForLocation,globeTarget}=await import('../src/lib/globeMotion.mjs');
 const {geoOrthographic}=await import('d3-geo');
 for(const latitude of [72,-72]){
  const target=globeCameraForLocation([23,latitude],camera(-15,-20));
  assert.equal(target.rotation[0],-23);
  assert.equal(target.rotation[1],latitude>0?-45:45);
  assert.deepEqual(target,globeTarget([-23,-latitude],1));
  const point=geoOrthographic().translate([0,0]).scale(100).rotate([...target.rotation,0])([23,latitude]);
  assert.ok(Math.abs(point[0])<1e-8);
  assert.ok(latitude>0?point[1]<0:point[1]>0);
 }
});
test('country focus crosses the date line by the short path',async()=>{
 const {globeCameraForLocation}=await import('../src/lib/globeMotion.mjs');
 const current=camera(179),target=globeCameraForLocation([179,0],current);
 const next=easeGlobeCamera(current,target,16);
 assert.ok(next.rotation[0]>179||next.rotation[0]<-179);
});
test('an unavailable geographic center leaves the camera unchanged',async()=>{
 const {globeCameraForLocation}=await import('../src/lib/globeMotion.mjs');
 const current=camera(25,-30,2);
 assert.equal(globeCameraForLocation([NaN,NaN],current),current);
});

test('a globe spin makes two full turns before reaching its exact destination',async()=>{
 const {spinGlobeCamera}=await import('../src/lib/globeMotion.mjs');
 const from=camera(170,-20,1.5),target=camera(-100,-45,1.5);
 let previous=from.rotation[0],travel=0;
 for(let i=1;i<=300;i++){
  const next=spinGlobeCamera(from,target,i/300);
  const delta=((next.rotation[0]-previous+540)%360)-180;
  assert.ok(delta>=-1e-8,'Spin never reverses across the date line');
  travel+=delta;previous=next.rotation[0];
  assert.ok(next.rotation[1]>=-45&&next.rotation[1]<=45);
  assert.equal(next.zoom,1.5);
 }
 assert.ok(travel>=720&&travel<1080);
 assert.deepEqual(spinGlobeCamera(from,target,0),from);
 assert.deepEqual(spinGlobeCamera(from,target,1),target);
});
test('spinning accelerates gently and slows to a near stop before landing',async()=>{
 const {spinGlobeCamera}=await import('../src/lib/globeMotion.mjs');
 const from=camera(0),target=camera(60,40);
 const step=t=>{
  const a=spinGlobeCamera(from,target,t).rotation[0];
  const b=spinGlobeCamera(from,target,t+.01).rotation[0];
  return ((b-a+540)%360)-180;
 };
 assert.ok(step(0)<step(.1));assert.ok(step(.1)<step(.5));
 assert.ok(step(.98)<step(.9));assert.ok(step(.98)<.2);
});
