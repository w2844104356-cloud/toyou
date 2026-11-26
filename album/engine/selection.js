// Keep admitted slots until they leave an expanded view. Projected overlap and
// changing nearest-first ranks must never evict a photo that is still in view.
export class StableSelection {
  constructor(limit,uniqueRadius){this.limit=limit;this.uniqueRadius=uniqueRadius;this.keys=new Set();this.changes=0;}
  clear(){this.keys.clear();this.changes=0;}
  select(candidates){
    const byKey=new Map(candidates.map(item=>[item.key,item])),next=[],keys=new Set(),nearSources=new Set();
    const admit=(item,retained=false)=>{
      if(next.length>=this.limit)return;
      if(!retained&&item.ready===false)return;
      const near=item.distance<this.uniqueRadius;
      // Deduplication is an admission rule, never a reason to evict a visible slot.
      if(!retained&&near&&nearSources.has(item.photo.id))return;
      if(near)nearSources.add(item.photo.id);
      next.push(item);keys.add(item.key);
    };
    for(const key of this.keys){const item=byKey.get(key);if(item?.keepInView)admit(item,true);}
    const band=item=>item.depth===undefined?1:item.depth<1400?0:item.depth<3100?1:2;
    const quotas=[Math.round(this.limit*.24),Math.round(this.limit*.43),this.limit-Math.round(this.limit*.24)-Math.round(this.limit*.43)];
    const counts=[0,0,0];for(const item of next)counts[band(item)]++;
    for(let b=0;b<3;b++)for(const item of candidates){
      if(counts[b]>=quotas[b])break;
      if(item.inView&&!keys.has(item.key)&&band(item)===b){const n=next.length;admit(item);if(next.length>n)counts[b]++;}
    }
    // Do not fill all near slots while valid far candidates are merely still decoding.
    const usableBands=new Set(candidates.filter(i=>i.inView).map(band));
    if(usableBands.size<3)for(const item of candidates)if(item.inView&&!keys.has(item.key))admit(item);
    for(const key of this.keys)if(!keys.has(key))this.changes++;
    for(const key of keys)if(!this.keys.has(key))this.changes++;
    this.keys=keys;return next;
  }
}

// Scatter density belongs to the seeded world, never to a camera-dependent seat queue.
// Every prepared photo can render. Another photo leaving must not reveal a waiting
// photo in the middle of the screen, and source dedup must not be view-dependent.
export class ContinuousSelection {
  constructor(){this.keys=new Set();this.changes=0;}
  clear(){this.keys.clear();this.changes=0;}
  select(candidates){
    const next=candidates.filter(i=>i.keepInView&&i.ready!==false),keys=new Set(next.map(i=>i.key));
    for(const k of this.keys)if(!keys.has(k))this.changes++;
    for(const k of keys)if(!this.keys.has(k))this.changes++;
    this.keys=keys;return next;
  }
}
