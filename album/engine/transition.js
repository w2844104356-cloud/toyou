// Interpolate the projected position/size, with logarithmic depth travel.
// World-space lerp alone accelerates sharply on screen when depth ratios are large.
function projectedPath(a,b,edge,t){
  const limit=v=>Math.max(-edge,Math.min(edge,v)),first=limit(a),last=limit(b),enter=first!==a ? .2 : 0,exit=last!==b ? .8 : 1;
  if(t<enter)return a+(first-a)*t/enter;
  if(t>exit)return last+(b-last)*(t-exit)/(1-exit);
  return first+(last-first)*(t-enter)/(exit-enter);
}
export function morphFrame(start,end,fromCamera,toCamera,camera,t,startWidth,startHeight,width,height,framing){
  const fromDepth=fromCamera.z-start.z,toDepth=toCamera.z-end.z;
  if(fromDepth<=70||toDepth<=70)return null;
  const mix=(a,b)=>a+(b-a)*t,depth=Math.exp(mix(Math.log(fromDepth),Math.log(toDepth)));
  // Finish very long translations outside the view. Otherwise a photo destined
  // for a distant timeline column can shoot across the screen in a single frame.
  const radius=Math.max(startWidth/fromDepth,startHeight/fromDepth,width/toDepth,height/toDepth)*.55+.2;
  const path=(a,b,edge)=>framing?projectedPath(a,b,edge+radius,t):mix(a,b);
  return {x:camera.x+path((start.x-fromCamera.x)/fromDepth,(end.x-toCamera.x)/toDepth,framing?.x)*depth,
    y:camera.y+path((start.y-fromCamera.y)/fromDepth,(end.y-toCamera.y)/toDepth,framing?.y)*depth,z:camera.z-depth,
    width:mix(startWidth/fromDepth,width/toDepth)*depth,height:mix(startHeight/fromDepth,height/toDepth)*depth};
}
