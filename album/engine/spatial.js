export const SETTINGS=Object.freeze({chunkSize:1200,slotsPerChunk:3,scatterDensity:.28,far:5600,fadeStart:3200,nearFade:180,maxChunks:192,residentChunks:256,releaseGraceMs:1800,maxVisible:42,uniqueRadius:3000,textureLimit:128,textureSize:512});
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function hash(x,y,z,s=0){let n=Math.imul(x|0,73856093)^Math.imul(y|0,19349663)^Math.imul(z|0,83492791)^Math.imul(s+1,2654435761);n=Math.imul(n^(n>>>16),2246822507);n=Math.imul(n^(n>>>13),3266489909);return (n^(n>>>16))>>>0;}
export function printWidth(tier,r){return tier<.2?110+r*60:tier<.8?220+r*120:390+r*130;}
const proposalCache=new Map();
function proposals(x,y,z){
  const cacheKey=`${x}:${y}:${z}`;
  if(proposalCache.has(cacheKey))return proposalCache.get(cacheKey);
  const r=s=>hash(x,y,z,s)/4294967296,n=2+hash(x,y,z,300)%2;
  const clusterX=.2+r(301)*.6,clusterY=.2+r(302)*.6;
  const result=Array.from({length:n},(_,i)=>{
    const localX=.06+.88*r(10+i*9),localY=.06+.88*r(11+i*9),clustered=r(12+i*9)<.35;
    return {key:`${x}:${y}:${z}:${i}`,index:i,priority:hash(x,y,z,700+i),
      x:(x+(clustered?localX*.7+clusterX*.3:localX))*1200,
      y:(y+(clustered?localY*.7+clusterY*.3:localY))*1200,
      // Jittered depth strata cover the actual block volume, never a thin Z layer.
      z:(z+.04+.92*(i+.03+.94*r(13+i*9))/n)*1200,
      // Size tiers belong to the seeded world, not to camera distance or frame state.
      // Real perspective supplies the depth scaling; a few large prints anchor it.
      tilt:(r(14+i*9)-.5)*.2,width:printWidth(r(16+i*9),r(15+i*9))};
  });
  proposalCache.set(cacheKey,result);while(proposalCache.size>768)proposalCache.delete(proposalCache.keys().next().value);
  return result;
}
export function chunkSlots(x,y,z,count){
  if(!count)return [];
  const own=proposals(x,y,z),neighbors=[];
  for(let dz=-1;dz<=1;dz++)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)neighbors.push(...proposals(x+dx,y+dy,z+dz));
  // Deterministic hard-core thinning also checks neighboring chunks, so boundaries
  // do not have pairs packed tightly together. No camera or texture state is used.
  return own.filter(a=>hash(x,y,z,950+a.index)/4294967296<SETTINGS.scatterDensity).filter(a=>!neighbors.some(b=>b.key!==a.key&&(b.priority<a.priority||(b.priority===a.priority&&b.key<a.key))&&((a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2)<320**2))
    .map(a=>({...a,photo:hash(x,y,z,80+a.index)%count}));
}
export function finiteSlot(mode,i,total){
  if(mode==='orbit'){const ring=Math.floor(i/16),n=Math.min(16,total-ring*16),a=(i%16)/n*Math.PI*2;return {x:Math.sin(a)*(1350+ring*95),y:(ring-(Math.ceil(total/16)-1)/2)*410,z:Math.cos(a)*950-700,tilt:-Math.sin(a)*.06,width:245};}
  const cols=Math.ceil(total/3),col=Math.floor(i/3);return {x:(col-(cols-1)/2)*440,y:(1-i%3)*410,z:-700+Math.sin(col*.25)*160,tilt:0,width:245};
}
export function dampFactor(rate,dt){return 1-Math.exp(-rate*dt);}
export function normalizeWheel(delta,mode,height){return clamp(delta*(mode===1?16:mode===2?height:1),-180,180);}

