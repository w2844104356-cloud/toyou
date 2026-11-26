// An endless, gently tapered helix. Ordinals belong to space, never to the current camera.
// x in the saved view is unwrapped arc length; y is height; z is dolly distance.
export const ORBIT={radius:1280,centerZ:-1500,pitch:620,perTurn:12,minZ:900,maxZ:2400,margin:850,releaseMargin:1450,taper:.16,radiusRange:820};
export const mod=(n,d)=>((n%d)+d)%d;
export const orbitStride=count=>Math.max(1,Math.ceil(24/Math.max(1,count)));
function random(n,salt){let h=Math.imul(n|0,0x45d9f3b)^salt;h=Math.imul(h^(h>>>16),0x45d9f3b);return ((h^(h>>>16))>>>0)/4294967296;}
export function orbitSlot(ordinal,count){
  const stride=orbitStride(count),layer=Math.floor(ordinal/ORBIT.perTurn);
  return {key:`orbit:${ordinal}`,ordinal,layer,photo:mod(Math.round(ordinal/stride),count),
    angle:ordinal*Math.PI*2/ORBIT.perTurn+(random(ordinal,9277)-.5)*.07,
    radius:ORBIT.radius+(random(ordinal,891)-.5)*110,
    x:0,y:ordinal*ORBIT.pitch/ORBIT.perTurn+(random(ordinal,37)-.5)*48,z:0,
    width:235+random(ordinal,817)*55,tilt:(random(ordinal,293)-.5)*.09};
}
export function orbitPosition(slot,view){
  const a=slot.angle-view.x/ORBIT.radius;
  // The conical display segment travels with vertical browsing. A smooth bounded
  // taper avoids both a dead-end apex and an ever-growing base. Returning to the
  // same view reproduces the same geometry, with no wrap/reset of visible items.
  const radius=slot.radius-ORBIT.radiusRange*Math.tanh((slot.y-view.y)*ORBIT.taper/ORBIT.radiusRange);
  return {x:view.x+Math.sin(a)*radius,y:slot.y,z:ORBIT.centerZ+Math.cos(a)*radius};
}
export function orbitRange(view,fov=48){
  // Covers the deepest visible surface, plus more than a full layer ahead.
  const halfHeight=Math.max(0,view.z-ORBIT.centerZ+ORBIT.radius+ORBIT.radiusRange+55)*Math.tan(fov*Math.PI/360);
  return {first:Math.floor((view.y-halfHeight-ORBIT.margin)/ORBIT.pitch),last:Math.ceil((view.y+halfHeight+ORBIT.margin)/ORBIT.pitch),halfHeight};
}
export function orbitSlots(view,count,fov=48){
  if(!count)return [];const {first,last}=orbitRange(view,fov),slots=[],stride=orbitStride(count);
  for(let n=Math.ceil(first*ORBIT.perTurn/stride)*stride;n<(last+1)*ORBIT.perTurn;n+=stride){const slot=orbitSlot(n,count);slots.push({...slot,...orbitPosition(slot,view)});}
  return slots;
}
export function orbitStop(ordinal,count,ratio,aspect=1.8){
  const slot=orbitSlot(ordinal,count),height=(slot.width-14)/ratio+21;
  const depth=Math.max(780,height/(.445*.92),slot.width/(.445*aspect*.8));
  return [slot.angle*ORBIT.radius,slot.y,Math.max(ORBIT.minZ,Math.min(ORBIT.maxZ,ORBIT.centerZ+slot.radius+depth))];
}
export function nearestOrbitOrdinal(view,count){
  const stride=orbitStride(count),center=Math.round(view.y/ORBIT.pitch*ORBIT.perTurn/stride)*stride;
  let best=center,score=Infinity;
  for(let n=center-ORBIT.perTurn*stride;n<=center+ORBIT.perTurn*stride;n+=stride){
    const s=orbitSlot(n,count),a=mod(s.angle-view.x/ORBIT.radius+Math.PI,2*Math.PI)-Math.PI;
    const d=((s.y-view.y)/400)**2+(a*ORBIT.radius/700)**2;
    if(d<score){score=d;best=n;}
  }return best;
}
