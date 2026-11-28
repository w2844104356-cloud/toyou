import {ORBIT,mod,orbitStride,orbitStop,nearestOrbitOrdinal} from './orbit.js?v=20261023-depth1';
// Exact critically damped spring: stable across frame rates and continuous on retarget.
export function springStep(position,velocity,target,dt,omega=6){
  const d=position-target,c=velocity+omega*d,e=Math.exp(-omega*dt);
  return [target+(d+c*dt)*e,(velocity-omega*c*dt)*e];
}
export const easeFlow=t=>{t=Math.max(0,Math.min(1,t));return t*t*t*(t*(t*6-15)+10);};

export function photoStop(slot,ratio,aspect=1.8){
  const height=(slot.width-14)/ratio+21;
  // Fit the actual print, including portrait images, with neighboring context.
  const depth=Math.max(660,height/(.445*.92),slot.width/(.445*aspect*.8));
  return [slot.x-depth*.445*aspect*.12,slot.y,slot.z+depth];
}

export function timelineOverview(slots,aspect=1.8,fov=48){
  if(!slots.length)return [0,0,1650];
  const left=Math.min(...slots.map(slot=>slot.x-slot.width/2));
  const right=Math.max(...slots.map(slot=>slot.x+slot.width/2));
  const top=Math.max(...slots.map(slot=>slot.y+slot.height/2));
  const bottom=Math.min(...slots.map(slot=>slot.y-slot.height/2));
  const columns=aspect<.8?3:6;
  const width=Math.min(right-left,245+(columns-1)*440);
  const halfHeight=Math.tan(fov*Math.PI/360);
  const depth=Math.max(1700,width/(2*halfHeight*aspect*.82),(top-bottom)/(2*halfHeight*.76));
  return [(left+right)/2,(top+bottom)/2,Math.max(...slots.map(slot=>slot.z))+Math.min(depth,4200)];
}

// Frame the actual prints (not a uniform CSS scale). Ignore extreme panoramas
// when choosing the common distance; preserve every original aspect ratio.
export function orbitCruiseDistance(photos,aspect=1.8){
  const heights=photos.filter(p=>p.display!==false).map(p=>251/Math.max(.15,p.ratio||1)+21).sort((a,b)=>a-b);
  const height=heights[Math.floor((heights.length-1)*.8)]||260;
  const depth=Math.max(height/(2*Math.tan(24*Math.PI/180)*.28),290/(2*Math.tan(24*Math.PI/180)*aspect*.19));
  return Math.max(1100,Math.min(1900,ORBIT.centerZ+ORBIT.radius+depth));
}

export class MemoryTour {
  constructor(world,controls){this.world=world;this.controls=controls;this.index=0;this.playing=false;this.dwell=0;this.focused=false;this.holdSeconds=4.5;this.elapsed=0;this.speed=1;this.direction=1;this.orbitRotation=1;this.orbitVertical=3;this.scatterDepthSpeed=1;this.scatterDepthDirection=1;}
  setScatterDepth(speed,direction){
    if(Number.isFinite(speed))this.scatterDepthSpeed=Math.max(0,Math.min(5,speed));
    if(direction===1||direction===-1)this.scatterDepthDirection=direction;
  }
  setOrbitSpeeds(rotation,vertical){
    if(Number.isFinite(rotation))this.orbitRotation=Math.max(0,Math.min(3,rotation));
    if(Number.isFinite(vertical))this.orbitVertical=Math.max(0,Math.min(12,vertical));
  }
  entries(){return this.world.photos.map((p,i)=>({p,i})).filter(({p})=>p.display!==false);}
  reset(){this.interrupt();this.index=0;this.elapsed=0;this.orbitOrdinal=null;this.orbitOffset=0;}
  interrupt(){this.playing=false;this.focused=false;this.dwell=0;this.controls.cruise=null;this.needsFraming=false;this.framingFlight=null;}
  focus(index,ordinal){
    const entries=this.entries();if(!entries.length||this.world.mode==='scatter')return;
    this.index=Math.max(0,Math.min(entries.length-1,index));this.focused=true;this.dwell=0;
    const entry=entries[this.index];let target;
    if(this.world.mode==='orbit'){
      const count=this.world.photos.length;
      if(ordinal===undefined){ordinal=entry.i*orbitStride(count);const stop=orbitStop(ordinal,count,entry.p.ratio,this.world.camera.aspect);this.orbitOffset=Math.round(((this.controls.base?.x||0)-stop[0])/(Math.PI*2*ORBIT.radius))*Math.PI*2*ORBIT.radius;}
      this.orbitOrdinal=ordinal;target=orbitStop(ordinal,count,entry.p.ratio,this.world.camera.aspect);target[0]+=this.orbitOffset||0;
    }else target=photoStop(this.world.photoSlot(entry.i),entry.p.ratio,this.world.camera.aspect);
    this.world.focusId=entry.p.id;this.world.prepareOrbitFlight?.(target);this.world.alignTransition?.(target);this.controls.flyTo(target);
  }
  step(direction){const entries=this.entries(),n=entries.length;if(!n)return;
    this.controls.cruise=null;if(this.world.mode!=='timeline')this.playing=false;
    if(this.world.mode==='orbit'){
      const count=this.world.photos.length,stride=orbitStride(count),view=this.controls.base||{x:0,y:0,z:1650};
      let ordinal=this.focused&&Number.isFinite(this.orbitOrdinal)?this.orbitOrdinal:nearestOrbitOrdinal(view,count);
      const continuing=this.focused&&Number.isFinite(this.orbitOrdinal);
      const photoIndex=n=>this.world.orbitPhotoIndex?.(n)??mod(Math.round(n/stride),count);
      do{ordinal+=direction*stride;}while(!entries.some(e=>e.i===photoIndex(ordinal)));
      const index=entries.findIndex(e=>e.i===photoIndex(ordinal));
      if(!continuing){const target=orbitStop(ordinal,count,entries[index].p.ratio,this.world.camera.aspect);this.orbitOffset=Math.round((view.x-target[0])/(Math.PI*2*ORBIT.radius))*Math.PI*2*ORBIT.radius;}
      this.focus(index,ordinal);return;
    }
    const index=this.focused?this.index+direction:direction<0?n-1:0;this.focus(Math.max(0,Math.min(n-1,index)));}
  toggle(){
    if(this.playing){this.playing=false;this.controls.cruise=null;if(this.framingFlight&&this.controls.flight===this.framingFlight)this.controls.flight=null;this.framingFlight=null;return;}
    if(!this.entries().length)return;
    if(this.world.mode!=='timeline'){
      this.focused=false;this.world.focusId=null;
      // First finish any layout flight, then gently adopt the readable distance.
      if(this.world.mode==='orbit')this.needsFraming=true;
    }else if(this.index===this.entries().length-1)this.focus(0);else if(!this.focused)this.focus(this.index);
    this.playing=true;this.dwell=0;
  }
  update(dt){
    if(!this.playing||this.controls.paused||this.controls.gesture||this.controls.flight||this.world.transition<1)return;
    if(this.world.mode!=='timeline'){
      if(!this.entries().length){this.reset();return;}
      if(this.world.mode==='orbit'&&this.needsFraming){this.needsFraming=false;const p=this.controls.base;this.controls.flyTo([p.x,p.y,orbitCruiseDistance(this.world.photos,this.world.camera.aspect)]);this.framingFlight=this.controls.flight;return;}
      this.framingFlight=null;
      const speed=(this.world.mode==='orbit'?1:this.speed)*(this.controls.reducedMotion?.5:1);this.elapsed+=dt*speed;
      this.controls.cruise=this.world.mode==='orbit'
        // Independent axis targets share the camera's continuous velocity damping.
        ?{x:this.direction*ORBIT.radius*Math.PI*2/60*speed*this.orbitRotation,y:this.direction*ORBIT.pitch/60*speed*this.orbitVertical,z:0}
        :{x:(45+28*Math.sin(this.elapsed/13))*this.direction*speed,y:16*Math.cos(this.elapsed/17)*speed,z:-95*this.scatterDepthDirection*this.scatterDepthSpeed*(this.controls.reducedMotion?.5:1)};
      return;
    }
    const entry=this.entries()[this.index];if(!entry){this.reset();return;}
    // Read time starts after both camera arrival and the original thumbnail is ready.
    if(!this.world.cache.get(entry.p.id)&&!this.world.cache.failed.has(entry.p.id))return;
    this.dwell+=dt;if(this.dwell<this.holdSeconds)return;
    if(this.world.mode==='timeline'&&this.index>=this.entries().length-1){this.playing=false;this.dwell=0;return;}
    this.step(1);
  }
  state(){const entries=this.entries();return {index:this.index,total:entries.length,playing:this.playing,elapsed:this.elapsed,speed:this.speed,direction:this.direction,cruise:this.controls.cruise||null,focused:this.focused,orbitOrdinal:this.orbitOrdinal??null,cycle:this.world.mode==='orbit'&&this.orbitOrdinal!=null?Math.floor(this.orbitOrdinal/(Math.max(1,this.world.photos.length)*orbitStride(this.world.photos.length)))+1:null,progress:this.playing?Math.min(1,this.dwell/this.holdSeconds):0,title:entries[this.index]?.p.title||''};}
}
