import {Vector3} from '../vendor/three.module.js';
import {clamp,dampFactor,normalizeWheel} from './spatial.js?v=20261019-library2';
import {springStep} from './flow.js?v=20261023-depth1';
import {ORBIT} from './orbit.js?v=20261023-depth1';
export class MouseCamera {
  constructor(canvas,camera,onPick,hitTest){
    this.canvas=canvas;this.camera=camera;this.onPick=onPick;this.base=new Vector3(0,0,1650);this.velocity=new Vector3();this.parallax=new Vector3();this.pointer={x:0,y:0};this.gesture=null;this.touches=new Map();this.paused=false;this.saved=null;this.travel=0;this.abort=new AbortController();
    this.hitTest=hitTest;
    const on=(target,type,fn,options={})=>target.addEventListener(type,fn,{...options,signal:this.abort.signal});
    on(canvas,'pointerdown',e=>this.down(e));on(canvas,'pointermove',e=>this.move(e));on(canvas,'pointerup',e=>this.up(e));
    for (const type of ['pointercancel', 'lostpointercapture']) on(canvas, type, e => {
      if (this.touches.has(e.pointerId) || this.gesture?.id === e.pointerId) this.cancel();
    });
    on(window,'blur',()=>this.cancel());
    on(canvas,'pointerleave',()=>{this.pointer={x:0,y:0};});
    on(canvas,'wheel',e=>{e.preventDefault();if(this.paused)return;this.takeOver();const d=normalizeWheel(e.deltaY,e.deltaMode,canvas.clientHeight);this.velocity.z=clamp(this.velocity.z+d*8,-1800,1800);},{passive:false});this.reset();
  }
  startDrag(e, drag = false) {
    this.gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, time: performance.now(), drag };
    this.velocity.set(0, 0, 0);
    this.pointer = { x: 0, y: 0 };
  }
  touchSpan() {
    const pair = this.touches.values();
    const first = pair.next().value, second = pair.next().value;
    return Math.max(12, Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY));
  }
  down(e) {
    if (e.button !== 0 || this.paused || this.gesture && (e.pointerType !== 'touch' || !this.touches.size)) return;
    if (e.pointerType !== 'mouse' && e.pointerType !== 'touch') return;
    this.canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') this.touches.set(e.pointerId, e);
    if (this.touches.size < 2) {
      this.startDrag(e);
      if (e.pointerType === 'touch') this.gesture.hit = this.hitTest?.(e.clientX, e.clientY);
      return;
    }
    if (!this.gesture.pinch) {
      this.takeOver();
      this.velocity.set(0, 0, 0);
      this.canvas.classList.add('dragging');
    }
    this.gesture = { pinch: true, span: this.touchSpan() };
  }
  move(e){
    if (this.paused) return;
    const g = this.gesture;
    if (e.pointerType === 'touch') {
      if (!this.touches.has(e.pointerId)) return;
      this.touches.set(e.pointerId, e);
      if (g.pinch) {
        const span = this.touchSpan();
        const depth = this.base.z - 1500 * Math.log(span / g.span);
        this.base.z = this.mode === 'orbit' ? clamp(depth, ORBIT.minZ, ORBIT.maxZ) : depth;
        g.span = span;
        return;
      }
    } else if (e.pointerType !== 'mouse') return;
    if(!g){const r=this.canvas.getBoundingClientRect();this.pointer.x=clamp((e.clientX-r.left)/r.width*2-1,-1,1);this.pointer.y=clamp((e.clientY-r.top)/r.height*2-1,-1,1);return;}
    if(g.id!==e.pointerId)return;
    if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>6){if(!g.drag)this.takeOver();g.drag=true;this.canvas.classList.add('dragging');}
    if(g.drag){const now=performance.now(),dt=clamp((now-g.time)/1000,.008,.08),units=2*Math.tan(this.camera.fov*Math.PI/360)*1250/this.canvas.clientHeight;
      const dx=-(e.clientX-g.lastX)*units,dy=(e.clientY-g.lastY)*units;this.base.x+=dx;this.base.y+=dy;
      this.velocity.x=this.velocity.x*.45+clamp(dx/dt,-2200,2200)*.55;this.velocity.y=this.velocity.y*.45+clamp(dy/dt,-2200,2200)*.55;
    }g.lastX=e.clientX;g.lastY=e.clientY;g.time=performance.now();
  }
  up(e) {
    const g = this.gesture;
    if (e.pointerType === 'touch' && !this.touches.delete(e.pointerId)) return;
    if (g?.pinch && e.pointerType === 'touch') {
      if (this.touches.size >= 2) g.span = this.touchSpan();
      else if (this.touches.size === 1) {
        // Continue from the remaining finger without turning the release into a tap.
        this.startDrag(this.touches.values().next().value, true);
      }
    } else if (g?.id === e.pointerId) {
      this.gesture = null;
      this.canvas.classList.remove('dragging');
      if (performance.now() - g.time > 110) this.velocity.x = this.velocity.y = 0;
      if (!g.drag && Math.hypot(e.clientX - g.x, e.clientY - g.y) <= 6) this.onPick(e.clientX, e.clientY, g.hit);
    }
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
  }
  cancel() {
    const captured = new Set(this.touches.keys());
    if (this.gesture?.id != null) captured.add(this.gesture.id);
    this.gesture = null;
    this.touches.clear();
    this.canvas.classList.remove('dragging');
    this.pointer = { x: 0, y: 0 };
    this.velocity.set(0, 0, 0);
    for (const id of captured) if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
  }
  takeOver(){if(this.flight||this.cruise)this.velocity.set(0,0,0);this.flight=null;this.cruise=null;this.onManual?.();}
  flyTo(target){
    if(this.reducedMotion){this.base.fromArray(target);this.velocity.set(0,0,0);this.flight=null;return;}
    this.flight=new Vector3().fromArray(target);this.pointer={x:0,y:0};
  }
  update(dt){if(this.paused)return;
    if(this.flight&&!this.gesture){for(const axis of ['x','y','z'])[this.base[axis],this.velocity[axis]]=springStep(this.base[axis],this.velocity[axis],this.flight[axis],dt);
      if(this.base.distanceToSquared(this.flight)<.16&&this.velocity.lengthSq()<1){this.base.copy(this.flight);this.flight=null;this.velocity.set(0,0,0);}
    }else if(this.cruise&&!this.gesture){
      // Exact exponential velocity integration: no jump on start, reversal or
      // speed change, and no frame-rate-dependent cruise speed.
      const decay=Math.exp(-2.4*dt);
      for(const axis of ['x','y','z']){const target=this.cruise[axis];this.base[axis]+=target*dt+(this.velocity[axis]-target)*(1-decay)/2.4;this.velocity[axis]=target+(this.velocity[axis]-target)*decay;}
      this.travel+=Math.abs(this.velocity.z*dt);
    }else{if(!this.gesture){this.base.x+=this.velocity.x*dt;this.base.y+=this.velocity.y*dt;}
      const bound=this.mode==='orbit'?clamp(this.base.z,ORBIT.minZ,ORBIT.maxZ):this.base.z;
      if(bound!==this.base.z)[this.base.z,this.velocity.z]=springStep(this.base.z,this.velocity.z,bound,dt,14);else this.base.z+=this.velocity.z*dt;
      this.travel+=Math.abs(this.velocity.z*dt);this.velocity.multiplyScalar(Math.exp(-5.5*dt));if(this.velocity.lengthSq()<.01)this.velocity.set(0,0,0);}
    // Soft dolly ends prevent crossing the cylindrical surface or reducing it
    // to a dot. Angular travel and height have no ends; wheel remains perspective.
    const a=dampFactor(5,dt),x=this.gesture||this.reducedMotion?0:this.pointer.x*32,y=this.gesture||this.reducedMotion?0:-this.pointer.y*24;this.parallax.x+=(x-this.parallax.x)*a;this.parallax.y+=(y-this.parallax.y)*a;this.camera.position.copy(this.base).add(this.parallax);this.camera.updateMatrixWorld();}
  impulse(direction){if(!this.paused){this.takeOver();this.velocity.z=clamp(this.velocity.z+direction*850,-1800,1800);}}
  reset(){this.cruise=null;this.flight=null;this.cancel();this.base.set(0,0,1650);this.parallax.set(0,0,0);this.travel=0;this.camera.position.copy(this.base);this.camera.updateMatrixWorld();}
  pause(){if(this.paused)return;this.saved={base:this.base.clone(),velocity:this.velocity.clone(),parallax:this.parallax.clone(),pointer:{...this.pointer},travel:this.travel};this.cancel();this.paused=true;}
  resume(){if(!this.paused)return;const s=this.saved;this.base.copy(s.base);this.velocity.copy(s.velocity);this.parallax.copy(s.parallax);this.pointer={...s.pointer};this.travel=s.travel;this.camera.position.copy(this.base).add(this.parallax);this.camera.updateMatrixWorld();this.paused=false;this.saved=null;}
  dispose(){this.cancel();this.abort.abort();}
}
