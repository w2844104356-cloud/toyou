// The loading window and release window are deliberately independent.
export class ChunkLifetime {
  constructor(limit=256,graceMs=1800){this.limit=limit;this.graceMs=graceMs;this.records=new Map();}
  clear(){this.records.clear();}
  update(desired,now,isProtected){
    const wanted=new Set(desired.map(c=>c.key)),added=[],removed=[];
    const remove=key=>{this.records.delete(key);removed.push(key);};
    for(const [key,r] of this.records){
      if(wanted.has(key))r.lastWanted=now;
      else if(now-r.lastWanted>this.graceMs&&!isProtected(key))remove(key);
    }
    for(const chunk of desired){
      if(this.records.has(chunk.key))continue;
      if(this.records.size>=this.limit){
        const victim=[...this.records].filter(([key])=>!wanted.has(key)&&!isProtected(key)).sort((a,b)=>a[1].lastWanted-b[1].lastWanted)[0];
        if(victim)remove(victim[0]);else continue;
      }
      this.records.set(chunk.key,{...chunk,lastWanted:now});added.push(chunk);
    }
    return {added,removed};
  }
}
