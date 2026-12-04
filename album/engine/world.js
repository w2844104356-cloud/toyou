import * as THREE from '../vendor/three.module.js';
import {SETTINGS as S,chunkSlots,finiteSlot,clamp,dampFactor} from './spatial.js?v=20261019-library2';
import {TextureCache} from './textures.js?v=20261203-p0';
import {ContinuousSelection} from './selection.js?v=20261019-library2';
import {ChunkLifetime} from './chunks.js?v=20261019-library2';
import {easeFlow} from './flow.js?v=20261023-depth1';
import {ORBIT,orbitSlots,orbitSlot,orbitPosition,orbitRange} from './orbit.js?v=20261023-depth1';
import {morphFrame} from './transition.js?v=20261023-depth1';

const vertex=`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const fragment=`uniform sampler2D picture;uniform float alpha;uniform float unavailable;uniform vec4 imageRect;varying vec2 vUv;
void main(){vec2 p=(vUv-imageRect.xy)/imageRect.zw;vec3 c=vec3(.995,.991,.968);
vec2 aa=max(fwidth(p),vec2(.00001));
vec2 inside=smoothstep(-aa,aa,p)*(1.-smoothstep(vec2(1.)-aa,vec2(1.)+aa,p));
c=mix(c,texture2D(picture,clamp(p,vec2(0.),vec2(1.))).rgb,inside.x*inside.y);
c=mix(c,mix(vec3(dot(c,vec3(.299,.587,.114))),vec3(.92,.93,.89),.25),unavailable*.8);
gl_FragColor=vec4(c,alpha);
#include <colorspace_fragment>
}`;

export class SpatialWorld {
  constructor(host,{touchScreen=false,trace=()=>{}}={}){
    this.host=host;this.auditVisibility=!touchScreen;
    this.trace=trace;
    const canvas=document.createElement('canvas');
    const contextStart=performance.now();
    canvas.getContext=(kind, attributes)=>{
      const start=performance.now();
      const context=HTMLCanvasElement.prototype.getContext.call(canvas,kind,attributes);
      trace('T6',{kind,available:!!context,durationMs:performance.now()-start});
      return context;
    };
    try { this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'default'}); }
    finally { delete canvas.getContext; }
    trace('T5',{durationMs:performance.now()-contextStart});
    this.gl=this.renderer.getContext();
    this.renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
      const details=[gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)].filter(Boolean);
      this.shaderError=new Error(details.join(' | ') || 'Card shader compilation or linking failed');
    };
    this.renderer.setClearColor(0xf5f4ef,0);this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.canvas=this.renderer.domElement;this.canvas.className='space-canvas';this.canvas.setAttribute('aria-label','照片空间，鼠标拖动平移，滚轮前进后退，点击照片查看');host.replaceChildren(this.canvas);
    this.camera=new THREE.PerspectiveCamera(48,1,40,6100);this.camera.position.set(0,0,1650);
    this.scene=new THREE.Scene();
    const geometryStart=performance.now();
    this.geometry=new THREE.PlaneGeometry(1,1);
    trace('T7',{durationMs:performance.now()-geometryStart});
    this.cache=new TextureCache(S.textureLimit,Math.min(16,this.renderer.capabilities.getMaxAnisotropy()),texture=>{
      const start=this.firstTextureUploaded?null:performance.now();
      this.renderer.initTexture(texture);
      if (!this.firstTextureUploaded) {
        const error=this.gl.getError();
        if (error !== this.gl.NO_ERROR) throw new Error('First card texture upload failed (GL ' + error + ')');
        this.firstTextureUploaded=true;
        trace('T10',{durationMs:performance.now()-start,width:texture.image.width,height:texture.image.height});
      }
    },trace);
    this.items=new Map();this.chunks=new Map();this.chunkLife=new ChunkLifetime(S.residentChunks,S.releaseGraceMs);this.layoutCache=new Map();this.photos=[];this.mode='scatter';this.frustum=new THREE.Frustum();this.matrix=new THREE.Matrix4();this.sphere=new THREE.Sphere();this.vector=new THREE.Vector3();this.ray=new THREE.Raycaster();this.pointer=new THREE.Vector2();
    this.lastStream=0;this.lastCell='';this.streamMs=0;this.streamMaxMs=0;this.streams=0;this.visible=[];this.selection=new ContinuousSelection();this.transition=1;this.origin=new THREE.Vector3();this.rebases=0;this.lastStreamPosition=new THREE.Vector3();this.createdChunks=0;this.releasedChunks=0;this.unexpectedDrops=0;this.lastVisible=new Map();this.coldCenterFrames=0;this.interiorAdmissions=0;this.textureDropouts=0;this.previousCandidates=new Set();this.frame=0;this.lastDrawn=new Map();this.visibilityEvents=[];this.visibilityFaultFrames=0;
    this.outgoing=[];this.focusId=null;this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(host);this.resize();
    this.onContextLost=()=>{
      this.contextLost=true;
      host.dispatchEvent(new CustomEvent('engineerror',{detail:'WebGL context lost'}));
    };
    this.canvas.addEventListener('webglcontextlost',this.onContextLost);
  }
  resize(){
    const w=this.host.clientWidth,h=this.host.clientHeight;
    const pixelRatio = Math.min(devicePixelRatio || 1, 3, Math.sqrt(8000000 / Math.max(1, w * h)));
    if(!w||!h||(w===this.width&&h===this.height&&pixelRatio===this.renderer.getPixelRatio()))return;
    this.width=w;this.height=h;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w,h,false);this.lastCell='';
  }
  setPhotos(photos,bindings=[]){this.clearItems();this.cache.clear();this.layoutCache.clear();this.slotBindings=new Map(bindings);this.bindingRevision=0;this.catalogUpdates=0;this.photos=photos;if(!photos.length)this.renderer.render(this.scene,this.camera);this.lastCell='';this.lastStream=0;this.transition=0;if(this.mode==='orbit')this.streamOrbit(0);else if(this.mode==='timeline')this.photos.forEach((p,i)=>{const slot=this.photoSlot(i);this.makeItem(slot,slot.key);});}
  syncPhotos(incoming){
    const old=new Map(this.photos.map(p=>[p.id,p]));
    this.photos=incoming.map(p=>{const existing=old.get(p.id);if(!existing)return p;if(existing.revision!==p.revision)this.cache.invalidate(p.id);Object.assign(existing,p);return existing;});
    const indexes=new Map(this.photos.map((p,i)=>[p.id,i]));
    for(const item of this.items.values()){
      const i=indexes.get(item.photo.id);if(i===undefined){item.wanted=false;continue;}
      item.photo=this.photos[i];item.slot.photo=i;item.mesh.userData.photo=i;
      const height=(item.slot.width-14)/item.photo.ratio,cardHeight=height+21;
      item.mesh.scale.y=cardHeight;item.mesh.material.uniforms.imageRect.value.set(7/item.slot.width,14/cardHeight,(item.slot.width-14)/item.slot.width,height/cardHeight);
    }
    if(this.mode==='timeline')this.photos.forEach((p,i)=>{if(!old.has(p.id)){const slot=this.photoSlot(i);this.makeItem(slot,slot.key);}});
    this.lastCell='';this.catalogUpdates++;
  }
  bindSlot(slot){
    const id=this.items.get(slot.key)?.photo.id||this.slotBindings.get(slot.key),index=id?this.photos.findIndex(p=>p.id===id):-1;
    if(index>=0)slot={...slot,photo:index};
    const nextId=this.photos[slot.photo].id;if(this.slotBindings.get(slot.key)!==nextId)this.bindingRevision++;
    this.slotBindings.delete(slot.key);this.slotBindings.set(slot.key,nextId);
    while(this.slotBindings.size>8192)this.slotBindings.delete(this.slotBindings.keys().next().value);
    return slot;
  }
  clearItems(){this.transitionSources=null;for(const item of [...this.items.values(),...this.outgoing]){this.scene.remove(item.mesh);item.mesh.material.dispose();}this.outgoing=[];this.items.clear();this.chunks.clear();this.chunkLife.clear();this.selection.clear();this.lastVisible.clear();this.lastDrawn.clear();this.visibilityEvents.length=0;this.visibilityFaultFrames=0;this.previousCandidates.clear();this.interiorAdmissions=0;this.coldCenterFrames=0;this.textureDropouts=0;this.morphCameraStart=null;this.morphCameraTarget=null;this.orbitWindow='';}
  makeItem(slot,key){
    // Scatter is streamed, but its first destination still participates in the
    // same identity-preserving morph as the two structured layouts.
    const projected=this.transitionSources?new THREE.Vector3(slot.x,slot.y,slot.z).project(this.streamCamera||this.camera):null;
    const canReuse=projected&&this.morphCameraTarget&&Math.abs(projected.x)<1.15&&Math.abs(projected.y)<1.15&&this.morphCameraTarget.z-slot.z>250;
    const prior=canReuse?this.transitionSources.get(this.photos[slot.photo].id)?.shift():null;
    if(prior){
      this.outgoing=this.outgoing.filter(item=>item!==prior);
      prior.start=prior.mesh.position.clone();prior.startWidth=prior.mesh.scale.x;prior.startHeight=prior.mesh.scale.y;prior.startTilt=prior.mesh.rotation.z;prior.entering=prior.opacity<=.012;
      prior.key=key;prior.slot=slot;prior.photo=this.photos[slot.photo];prior.wanted=true;prior.mesh.userData.photo=slot.photo;this.items.set(key,prior);return prior;
    }
    const photo=this.photos[slot.photo],height=(slot.width-14)/photo.ratio,cardHeight=height+21;
    const materialStart=this.firstMaterial?null:performance.now();
    const material=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms:{picture:{value:null},alpha:{value:0},unavailable:{value:0},imageRect:{value:new THREE.Vector4(7/slot.width,14/cardHeight,(slot.width-14)/slot.width,height/cardHeight)}},transparent:true,depthWrite:false,side:THREE.DoubleSide});
    if(materialStart!==null){
      this.firstMaterial=true;
      this.trace('T8',{durationMs:performance.now()-materialStart});
    }
    const mesh=new THREE.Mesh(this.geometry,material);
    mesh.scale.set(slot.width,cardHeight,1);mesh.position.set(slot.x,slot.y,slot.z).sub(this.origin);mesh.rotation.z=slot.tilt;mesh.userData.photo=slot.photo;mesh.visible=false;this.scene.add(mesh);
    const item={key,mesh,slot,photo,token:mesh.id,opacity:0,wanted:true,depth:0,distance:0};mesh.onAfterRender=()=>{item.drawnFrame=this.frame;};this.items.set(key,item);
    if(this.morphCameraStart&&this.morphCameraTarget){item.start=mesh.position.clone().sub(this.morphCameraTarget).add(this.morphCameraStart);mesh.position.copy(item.start);item.startWidth=mesh.scale.x;item.startHeight=mesh.scale.y;item.startTilt=mesh.rotation.z;}
    return item;
  }
  photoSlot(i){const p=this.photos[i];return {...(p.placements?.[this.mode]||finiteSlot(this.mode,i,this.photos.length)),photo:i,key:`finite:${i}`};}
  orbitPhotoIndex(ordinal){const key=`orbit:${ordinal}`,id=this.items.get(key)?.photo.id||this.slotBindings?.get(key),index=id?this.photos.findIndex(p=>p.id===id):-1;return index>=0?index:orbitSlot(ordinal,this.photos.length).photo;}
  prepareOrbitFlight(target){
    if(this.mode!=='orbit'||this.morphCameraStart||this.reducedMotion)return;
    const view=this.viewBase||this.camera.position;
    if(Math.abs(view.y-target[1])<ORBIT.pitch*3)return;
    // Long-distance home/reset gets the same screen-space continuity as a layout
    // transition; normal neighboring stops keep real rotation and perspective.
    this.morphCameraStart=view.clone();this.transition=0;
    for(const item of this.items.values()){item.start=item.mesh.position.clone();item.startWidth=item.mesh.scale.x;item.startHeight=item.mesh.scale.y;item.startTilt=item.mesh.rotation.z;}
  }
  alignTransition(target){
    if(!this.morphCameraStart)return;
    if(this.morphCameraTarget){this.releaseTransition();this.morphCameraStart=(this.viewBase||this.camera.position).clone();}
    this.morphCameraTarget=new THREE.Vector3().fromArray(target);
    if(this.mode==='orbit')this.streamOrbit(performance.now());
    else if(this.mode==='scatter'){this.lastCell='';this.stream(performance.now());this.transitionSources=null;}
    // New, invisible entries start in the destination framing, not thousands of
    // units outside the old view. Visible representatives retain their exact pose.
    for(const item of this.items.values())if(item.entering){item.start.set(item.slot.x,item.slot.y,item.slot.z).sub(this.morphCameraTarget).add(this.morphCameraStart);item.mesh.position.copy(item.start);item.entering=false;}
  }
  releaseTransition(){
    if(!this.morphCameraStart)return;this.morphCameraStart=null;this.morphCameraTarget=null;this.transitionSources=null;this.lastCell='';this.transition=0;
    for(const item of this.items.values()){item.start=item.mesh.position.clone();item.startWidth=item.mesh.scale.x;item.startHeight=item.mesh.scale.y;item.startTilt=item.mesh.rotation.z;}
  }
  settleTransition(){
    this.morphCameraStart=null;this.morphCameraTarget=null;this.transition=1;
    this.transitionSources=null;this.lastCell='';
    if(this.mode==='orbit')this.streamOrbit(performance.now());
    for(const item of this.items.values())if(item.start){item.mesh.position.set(item.slot.x,item.slot.y,item.slot.z);item.mesh.scale.set(item.slot.width,(item.slot.width-14)/item.photo.ratio+21,1);item.mesh.rotation.z=item.slot.tilt;item.start=null;}
  }
  setMode(mode,destination){
    if(mode===this.mode)return;
    const preserveOrbitCards = this.mode==='orbit'&&mode==='timeline';
    const old=[...this.items.values(),...this.outgoing],representatives=new Map();
    // Choose the visible print nearest the screen center for orbit-to-timeline travel.
    const isVisible=item=>item.drawnFrame===this.frame&&item.opacity>.012;
    const strength=item=>(isVisible(item)?2:0)+item.opacity;
    const centerDistance=item=>{
      const projected=this.vector.copy(item.mesh.position).project(this.camera);
      return (projected.x*this.camera.aspect)**2+projected.y**2;
    };
    for(const item of old){
      const prior=representatives.get(item.photo.id);
      const compareCenters=preserveOrbitCards&&prior&&isVisible(item)&&isVisible(prior);
      if(!prior||(compareCenters?centerDistance(item)<centerDistance(prior):strength(item)>strength(prior)))representatives.set(item.photo.id,item);
    }
    this.mode=mode;this.chunks.clear();this.chunkLife.clear();this.lastCell='';this.lastStream=0;this.orbitWindow='';this.transition=this.reducedMotion?1:0;this.focusId=null;
    this.canvas?.setAttribute('aria-label',mode==='orbit'?'锥形照片空间，左右拖动环绕，上下拖动延伸，滚轮靠近退远，点击照片查看':'照片空间，鼠标拖动平移，滚轮前进后退，点击照片查看');
    this.items=new Map();this.outgoing=[];this.transitionSources=null;this.selection=new ContinuousSelection();this.lastVisible.clear();this.lastDrawn.clear();this.previousCandidates.clear();this.morphCameraStart=(this.viewBase||this.camera?.position||new THREE.Vector3()).clone();this.morphCameraTarget=null;
    const reused=new Set();
    const destinationView=new THREE.Vector3().fromArray(destination||[0,0,1650]);
    const slots=mode==='orbit'?orbitSlots(destinationView,this.photos.length,this.camera?.fov):mode==='timeline'?this.photos.map((p,i)=>this.photoSlot(i)):[];
    // Give the nearest instance first choice of the existing visible mesh.
    if(mode==='orbit')slots.sort((a,b)=>Math.abs(a.y-destinationView.y)-Math.abs(b.y-destinationView.y));
    slots.forEach(original=>{
      const slot=mode==='orbit'&&this.slotBindings?this.bindSlot(original):original;
      const i=slot.photo,p=this.photos[i],prior=representatives.get(p.id),item=prior&&!reused.has(prior)?prior:this.makeItem(slot,slot.key);
      reused.add(item);item.start=item.mesh.position.clone();item.startWidth=item.mesh.scale.x;item.startHeight=item.mesh.scale.y;item.startTilt=item.mesh.rotation.z;item.entering=item.opacity<=.012;item.startOpacity=preserveOrbitCards?item.opacity:undefined;
      item.slot=slot;item.key=slot.key;item.photo=p;item.wanted=true;item.mesh.userData.photo=i;this.items.set(slot.key,item);
    });
    for(const item of old)if(!reused.has(item)){
      if(item.opacity>.012){
        item.exitOpacity=item.opacity;item.exitTime=0;item.exitPosition=item.mesh.position.clone();item.exitCamera=(this.viewBase||this.camera?.position||new THREE.Vector3()).clone();
        this.outgoing.push(item);
      }
      else{this.scene.remove(item.mesh);item.mesh.material.dispose();}
    }
    // Rapid repeated switching cannot accumulate unlimited temporary meshes.
    this.outgoing.sort((a,b)=>b.opacity-a.opacity);for(const item of this.outgoing.splice(256)){this.scene.remove(item.mesh);item.mesh.material.dispose();}
    if(mode==='scatter'){
      this.transitionSources=new Map();
      for(const item of this.outgoing){if(!this.transitionSources.has(item.photo.id))this.transitionSources.set(item.photo.id,[]);this.transitionSources.get(item.photo.id).push(item);}
    }
  }
  streamOrbit(now){
    if(!this.photos.length)return;
    const begin=performance.now(),view=this.morphCameraTarget||this.viewBase||this.camera.position;
    const range=orbitRange(view,this.camera?.fov),window=`${range.first}:${range.last}:${this.photos.length}`;
    if(window!==this.orbitWindow){
      for(const slot of orbitSlots(view,this.photos.length,this.camera?.fov)){
        // Reuse retained instances on a reversal, including partially faded ones.
        let item=this.items.get(slot.key);
        if(!item)item=this.makeItem(this.bindSlot(slot),slot.key);
        item.wanted=true;item.retireAt=null;
      }
      this.orbitWindow=window;this.streams++;
    }
    const layers=new Set();
    for(const item of this.items.values()){
      if(item.slot.ordinal===undefined)continue;
      const outside=Math.abs(item.slot.y-view.y)>range.halfHeight+ORBIT.releaseMargin+ORBIT.pitch;
      if(!outside){item.wanted=true;item.retireAt=null;}
      else{item.retireAt??=now;if(now-item.retireAt>900)item.wanted=false;}
      Object.assign(item.slot,orbitPosition(item.slot,view));
      if(!item.start)item.mesh.position.set(item.slot.x,item.slot.y,item.slot.z);
      if(item.wanted)layers.add(item.slot.layer);
    }
    // No unload/reset at a full horizontal revolution.
    this.orbitLayers=layers.size;this.streamMs=performance.now()-begin;this.streamMaxMs=Math.max(this.streamMaxMs,this.streamMs);
  }
  stream(now){
    // Prepare the destination before the moving camera arrives. Streaming along
    // the camera's in-between path would swap chunks throughout the morph.
    let streamCamera=this.camera;
    if(this.morphCameraTarget){this.streamCamera??=this.camera.clone();this.streamCamera.copy(this.camera);this.streamCamera.position.copy(this.morphCameraTarget);this.streamCamera.updateMatrixWorld();streamCamera=this.streamCamera;}
    const p=streamCamera.position,size=S.chunkSize,cx=Math.floor(p.x/size),cy=Math.floor(p.y/size),cz=Math.floor(p.z/size),cell=`${cx}:${cy}:${cz}`;
    const moved=p.distanceTo(this.lastStreamPosition),elapsed=now-this.lastStream;
    if(this.lastCell===cell&&moved<140&&elapsed<600)return;
    if(this.lastCell===cell&&elapsed<70)return;
    const begin=performance.now();
    const prediction=this.morphCameraTarget?p.clone():p.clone().sub(this.lastStreamPosition).multiplyScalar(300/Math.max(elapsed,16)).clampLength(0,900).add(p);
    this.lastStream=now;this.lastCell=cell;this.lastStreamPosition.copy(p);
    const halfWidth=Math.min(5200,S.far*Math.tan(this.camera.fov*Math.PI/360)*this.camera.aspect+size);
    const rx=Math.ceil(halfWidth/size),ry=Math.ceil((S.far*Math.tan(this.camera.fov*Math.PI/360)+size)/size),candidates=[];
    this.matrix.multiplyMatrices(streamCamera.projectionMatrix,streamCamera.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.matrix);
    for(let z=cz+1;z>=cz-Math.ceil(S.far/size)-1;z--)for(let y=cy-ry;y<=cy+ry;y++)for(let x=cx-rx;x<=cx+rx;x++){
      const center=this.vector.set((x+.5)*size,(y+.5)*size,(z+.5)*size);this.sphere.center.copy(center);this.sphere.radius=size*1.3;
      if(this.frustum.intersectsSphere(this.sphere))candidates.push({x,y,z,key:`${x}:${y}:${z}`,d:Math.min(center.distanceToSquared(p),center.distanceToSquared(prediction))});
    }
    candidates.sort((a,b)=>a.d-b.d);
    const protectedChunk=key=>{
      for(const itemKey of this.chunks.get(key)||[]){const item=this.items.get(itemKey);if(!item)continue;
        if(!this.selection.keys.has(itemKey)&&item.opacity<.02)continue;
        this.sphere.center.copy(item.mesh.position);this.sphere.radius=Math.hypot(item.mesh.scale.x,item.mesh.scale.y)*.5+300;
        if(p.z-item.mesh.position.z>35&&p.z-item.mesh.position.z<S.far+600&&this.frustum.intersectsSphere(this.sphere))return true;
      }return false;
    };
    const changes=this.chunkLife.update(candidates.slice(0,S.maxChunks),now,protectedChunk);
    for(const key of changes.removed){for(const itemKey of this.chunks.get(key)||[]){const item=this.items.get(itemKey);if(item)item.wanted=false;}this.chunks.delete(key);this.releasedChunks++;}
    for(const chunk of changes.added){
      let slots=this.layoutCache.get(chunk.key);
      if(!slots){slots=chunkSlots(chunk.x,chunk.y,chunk.z,this.photos.length);this.layoutCache.set(chunk.key,slots);}
      else{this.layoutCache.delete(chunk.key);this.layoutCache.set(chunk.key,slots);}
      while(this.layoutCache.size>384)this.layoutCache.delete(this.layoutCache.keys().next().value);
      const keys=[];for(const original of slots){const slot=this.bindSlot(original),item=this.items.get(slot.key)||this.makeItem(slot,slot.key);item.chunk=chunk.key;item.wanted=true;keys.push(slot.key);}
      this.chunks.set(chunk.key,keys);this.createdChunks++;
    }
    this.photos.forEach((photo,i)=>{const p=photo.placements?.scatter;if(!p)return;const chunk=`${Math.floor(p.x/size)}:${Math.floor(p.y/size)}:${Math.floor(p.z/size)}`,keys=this.chunks.get(chunk);if(!keys)return;const key=`added:${photo.id}`;if(!keys.includes(key))keys.push(key);const item=this.items.get(key)||this.makeItem({...p,key,photo:i},key);item.wanted=true;item.chunk=chunk;});
    this.streamMs=performance.now()-begin;this.streamMaxMs=Math.max(this.streamMaxMs,this.streamMs);this.streams++;
  }
  update(dt,now){
    if(!this.photos.length||this.contextLost)return;
    this.frame++;this.transition=Math.min(1,this.transition+dt/1.2);
    if(this.mode==='scatter')this.stream(now);
    else if(this.mode==='orbit')this.streamOrbit(now);
    const camera=this.camera.position;this.matrix.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.matrix);
    const t=easeFlow(this.transition),view=this.viewBase||camera,compensate=this.morphCameraTarget&&this.morphCameraStart;
    const halfHeight=Math.tan(this.camera.fov*Math.PI/360),framing={x:halfHeight*this.camera.aspect,y:halfHeight};
    const correction=compensate?view.clone().sub(new THREE.Vector3().lerpVectors(this.morphCameraStart,this.morphCameraTarget,t)):null;
    const morphDone=t===1&&(!compensate||view.distanceToSquared(this.morphCameraTarget)<.04);
    const candidates=[];
    for(const item of this.items.values()){
      if(item.start){
        const w=item.slot.width,h=(w-14)/item.photo.ratio+21,frame=compensate?morphFrame(item.start,item.slot,this.morphCameraStart,this.morphCameraTarget,view,t,item.startWidth,item.startHeight,w,h,framing):null;
        if(frame){item.mesh.position.set(frame.x,frame.y,frame.z);item.mesh.scale.set(frame.width,frame.height,1);}
        else{item.mesh.position.lerpVectors(item.start,this.vector.set(item.slot.x,item.slot.y,item.slot.z),t);if(correction)item.mesh.position.add(correction);item.mesh.scale.set(item.startWidth+(w-item.startWidth)*t,item.startHeight+(h-item.startHeight)*t,1);}
        item.mesh.rotation.z=item.startTilt+(item.slot.tilt-item.startTilt)*t;item.mesh.material.uniforms.imageRect.value.set(7/w,14/h,(w-14)/w,(h-21)/h);if(morphDone){item.start=null;item.startOpacity=undefined;}
      }
      item.depth=camera.z-item.mesh.position.z;item.distance=item.mesh.position.distanceTo(camera);
      this.sphere.center.copy(item.mesh.position);this.sphere.radius=Math.hypot(item.mesh.scale.x,item.mesh.scale.y)*.5;
      item.inView=item.wanted&&item.photo.display!==false&&item.depth>70&&item.depth<S.far&&this.frustum.intersectsSphere(this.sphere);
      this.sphere.radius+=300;
      item.keepInView=item.wanted&&item.photo.display!==false&&item.depth>40&&item.depth<S.far+500&&this.frustum.intersectsSphere(this.sphere);
      if(item.inView||item.keepInView)candidates.push(item);
    }
    if(morphDone){this.morphCameraStart=null;this.morphCameraTarget=null;this.transitionSources=null;}
    candidates.sort((a,b)=>a.distance-b.distance);
    const needed=new Map();
    const addPhoto=item=>{if(item&&needed.size<S.textureLimit&&!needed.has(item.photo.id))needed.set(item.photo.id,item.photo);};
    // Pin every texture still used by an opaque/fading instance BEFORE asking
    // for new ones. Hidden outgoing identities must not displace live morphs.
    for(const item of [...this.items.values(),...this.outgoing])if(item.opacity>.012&&this.cache.get(item.photo.id))addPhoto(item);
    const focus=this.photos.find(p=>p.id===this.focusId);if(focus&&needed.size<S.textureLimit)needed.set(focus.id,focus);
    for(const item of this.outgoing)if(this.cache.get(item.photo.id))addPhoto(item);
    for(const key of this.selection.keys)addPhoto(this.items.get(key));
    for(const item of this.items.values())if(item.opacity>.012)addPhoto(item);
    // Warm the next view before admission, alternating real depth bands.
    const bands=[[],[],[]];for(const item of candidates)bands[item.depth<1400?0:item.depth<3100?1:2].push(item);
    for(let i=0;i<Math.max(...bands.map(b=>b.length));i++)for(const b of [1,0,2])addPhoto(bands[b][i]);
    // Prewarm the hidden side and neighboring layers only after protecting every
    // visible/fading texture. Full turns then have no geometry or decode seam.
    if(this.mode==='orbit')for(const item of [...this.items.values()].filter(i=>i.wanted).sort((a,b)=>Math.abs(a.slot.y-view.y)-Math.abs(b.slot.y-view.y)))addPhoto(item);
    this.cache.request([...needed.values()]);
    for(const item of candidates)item.ready=!!this.cache.get(item.photo.id);
    // Record both sides of the lifecycle: old metrics missed delayed center admissions.
    let coldCenter=false;
    for(const item of candidates){
      this.vector.copy(item.mesh.position).project(this.camera);
      item.interior=Math.abs(this.vector.x)<.8&&Math.abs(this.vector.y)<.8&&item.depth>450&&item.depth<3100;
      if(item.interior&&!item.ready)coldCenter=true;
    }
    if(coldCenter)this.coldCenterFrames++;
    const oldKeys=new Set(this.selection.keys);
    const accepted=this.selection.select(candidates),visibleKeys=new Set(accepted.map(i=>i.key));this.visible=[];
    for(const item of accepted)if(item.interior&&!oldKeys.has(item.key)&&this.previousCandidates.has(item.key))this.interiorAdmissions++;
    this.previousCandidates=new Set(candidates.map(i=>i.key));
    const opacityStep = dampFactor(9,dt);
    for(const [key,item] of this.items){
      const texture=this.cache.get(item.photo.id);if(item.opacity>.15&&!texture)this.textureDropouts++;let opacity=0;
      if(visibleKeys.has(key)&&texture){const far=1-clamp((item.depth-S.fadeStart)/(S.far-S.fadeStart),0,1),near=clamp((item.depth-70)/S.nearFade,0,1);opacity=far*far*near;
      }
      const moving=item.start&&item.startOpacity!==undefined;
      item.opacity=texture?(moving?item.startOpacity+(opacity-item.startOpacity)*t:item.opacity+(opacity-item.opacity)*opacityStep):0;
      const material=item.mesh.material;material.uniforms.unavailable.value=item.photo.missing||item.photo.readError?1:0;material.uniforms.alpha.value=item.opacity;material.uniforms.picture.value=texture||null;
      item.mesh.visible=!!texture&&item.opacity>.012;
      if(item.mesh.visible&&visibleKeys.has(key))this.visible.push(item);
      if(!item.wanted&&item.opacity<.015){this.scene.remove(item.mesh);material.dispose();this.items.delete(key);}
    }
    for(const [key] of this.lastVisible){const item=this.items.get(key);if(item?.inView&&item.depth>450&&item.depth<3100&&!visibleKeys.has(key))this.unexpectedDrops++;}
    this.lastVisible=new Map(accepted.filter(i=>i.opacity>.15).map(i=>[i.key,true]));
    this.outgoing=this.outgoing.filter(item=>{
      if(item.exitPosition)item.mesh.position.copy(item.exitPosition).add(view).sub(item.exitCamera);
      item.exitTime+=dt;
      item.opacity=item.exitOpacity*(1-easeFlow(item.exitTime/(this.reducedMotion ? .18 : 1.2)));
      item.mesh.material.uniforms.alpha.value=item.opacity;
      const texture=this.cache.get(item.photo.id);if(texture)item.mesh.material.uniforms.picture.value=texture;
      if(item.opacity<=.005){this.scene.remove(item.mesh);item.mesh.material.dispose();return false;}return true;
    });
    const renderStart=!this.firstProgram&&this.visible.length?performance.now():null;
    this.renderer.render(this.scene,this.camera);
    if (this.shaderError) throw this.shaderError;
    if(renderStart!==null&&this.renderer.info.programs.length){
      this.firstProgram=true;
      this.trace('T9',{programs:this.renderer.info.programs.length,
        firstDrawWithLinkMs:performance.now()-renderStart});
    }
    if(!this.auditVisibility)return;
    // Audit the actual draw lifecycle, independent of wanted/inView flags. The old
    // counter could never see an item removed from those very sets by mistake.
    for(const [key,prior] of this.lastDrawn){
      if(this.items.get(key)?.photo.display===false)continue;
      const current=this.items.get(key),position=this.mode==='orbit'&&current?current.mesh.position:prior.position;
      this.vector.copy(position).project(this.camera);
      const depth=camera.z-position.z;
      if(Math.abs(this.vector.x)>.8||Math.abs(this.vector.y)>.8||depth<450||depth>3100)continue;
      const item=this.items.get(key);
      let reason=!item?'removed':!item.wanted?'released-visible':!this.cache.get(item.photo.id)?'texture-missing':!visibleKeys.has(key)?'deselected':item.drawnFrame!==this.frame?'not-drawn':item.opacity<prior.opacity-.02?'opacity-fell':null;
      if(reason){this.visibilityFaultFrames++;this.visibilityEvents.push({frame:this.frame,key,reason,depth:Math.round(depth),x:+this.vector.x.toFixed(3),y:+this.vector.y.toFixed(3)});if(this.visibilityEvents.length>40)this.visibilityEvents.shift();}
    }
    this.lastDrawn=new Map([...this.items.values()].filter(i=>i.drawnFrame===this.frame&&i.opacity>.15).map(i=>[i.key,{position:i.mesh.position.clone(),opacity:i.opacity}]));
  }
  pickIndex(x,y){
    const rect=this.canvas.getBoundingClientRect();
    this.pointer.set((x-rect.left)/rect.width*2-1,-((y-rect.top)/rect.height)*2+1);
    this.ray.setFromCamera(this.pointer,this.camera);
    const hits=this.ray.intersectObjects(this.visible.filter(i=>i.opacity>.15&&i.drawnFrame===this.frame).map(i=>i.mesh));
    return hits[0]?.object.userData.photo;
  }
  frameSummary(){
    let planned=0, drawn=0;
    for(const item of this.items.values()){
      if (!item.wanted || !item.inView || item.depth<=90 || item.depth>=4900) continue;
      this.vector.copy(item.mesh.position).project(this.camera);
      if (Math.abs(this.vector.x)>.98 || Math.abs(this.vector.y)>.98) continue;
      planned++;
      if (item.drawnFrame===this.frame && this.cache.get(item.photo.id)) drawn++;
    }
    return {planned,drawn,frames:this.frame,drawCalls:this.renderer.info.render.calls,
      textures:this.cache.entries.size,gpuTextures:this.renderer.info.memory.textures,
      textureFailures:this.cache.failures,lastTextureError:this.cache.lastError,
      refinements:this.cache.refinements,refinementFailures:this.cache.refinementFailures,
      textureMiB:this.cache.bytes/1048576,buffer:[this.canvas.width,this.canvas.height],dpr:this.renderer.getPixelRatio()};
  }
  catalogDiagnostics(){return {catalogUpdates:this.catalogUpdates||0,slotBindings:this.slotBindings?.size||0,bindingRevision:this.bindingRevision||0,instances:[...this.items.values()].filter(i=>i.mesh.visible).map(i=>({key:i.key,id:i.photo.id,token:i.token,position:[i.slot.x,i.slot.y,i.slot.z]}))};}
  diagnostics(){return {engineVersion:'20261019-library2',visibilityFaultFrames:this.visibilityFaultFrames,visibilityEvents:[...this.visibilityEvents],mode:this.mode,photos:this.photos.length,sourceIdentities:new Set(this.photos.map(p=>p.id)).size,chunks:this.chunks.size,meshCount:this.items.size,visible:this.visible.length,selectionChanges:this.selection.changes,unexpectedDrops:this.unexpectedDrops,interiorAdmissions:this.interiorAdmissions,coldCenterFrames:this.coldCenterFrames,textureDropouts:this.textureDropouts,createdChunks:this.createdChunks,releasedChunks:this.releasedChunks,textureLoads:this.cache.loads,failedIdentities:this.cache.failed.size,depthBands:[this.visible.filter(i=>i.depth<1400).length,this.visible.filter(i=>i.depth>=1400&&i.depth<3100).length,this.visible.filter(i=>i.depth>=3100).length],visibleDepthRange:this.visible.length?[Math.round(Math.min(...this.visible.map(i=>i.depth))),Math.round(Math.max(...this.visible.map(i=>i.depth)))]:[],selectedSlots:[...this.selection.keys],layoutCache:this.layoutCache.size,streamMs:+this.streamMs.toFixed(2),streamMaxMs:+this.streamMaxMs.toFixed(2),streams:this.streams,textures:this.cache.entries.size,gpuTextures:this.renderer.info.memory.textures,estimatedTextureMiB:+(this.cache.bytes/1048576).toFixed(2),textureLimit:S.textureLimit,pendingTextures:this.cache.pending.size,disposedTextures:this.cache.disposed,textureFailures:this.cache.failures,geometries:this.renderer.info.memory.geometries,drawCalls:this.renderer.info.render.calls,camera:this.camera.position.toArray().map(n=>+n.toFixed(3)),nearMidDuplicates:this.visible.filter(i=>i.distance<S.uniqueRadius).length-new Set(this.visible.filter(i=>i.distance<S.uniqueRadius).map(i=>i.photo.id)).size};}
  dispose(){
    this.canvas.removeEventListener('webglcontextlost',this.onContextLost);
    this.observer.disconnect();this.clearItems();this.cache.clear();this.geometry.dispose();
    this.renderer.dispose();
    if (!this.gl.isContextLost()) this.renderer.forceContextLoss();
  }
}
