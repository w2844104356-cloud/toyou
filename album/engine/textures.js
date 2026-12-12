import {Texture,SRGBColorSpace,LinearFilter,LinearMipmapLinearFilter} from '../vendor/three.module.js';
export class TextureCache {
  constructor(limit=72,anisotropy=1,prepare=()=>{},trace=()=>{}){this.uploadTurn=Promise.resolve();this.uploadWaiters=new Set();this.uploadSuspended=false;this.prepare=prepare;this.trace=trace;this.limit=limit;this.anisotropy=anisotropy;this.entries=new Map();this.pending=new Set();this.failed=new Set();this.needed=new Map();this.generation=0;this.decoding=0;this.failures=0;this.disposed=0;this.loads=0;this.hits=0;this.refined=new Set();this.refinements=0;this.refinementFailures=0;}
  request(photos){
    this.needed=new Map(photos.filter(p=>!this.failed.has(p.id)).slice(0,this.limit).map(p=>[p.id,p]));
    for(const [id,e] of [...this.entries])if(this.needed.has(id)){this.entries.delete(id);this.entries.set(id,e);}
    this.pump();
  }
  get(id){return this.entries.get(id)?.texture;}
  invalidate(id){this.versions||=new Map();this.versions.set(id,(this.versions.get(id)||0)+1);const entry=this.entries.get(id);if(entry)entry.stale=true;this.failed.delete(id);}
  evictOne(){for(const [id,e] of this.entries)if(!this.needed.has(id)){this.release(e);this.entries.delete(id);return true;}return false;}
  release(e){
    e.texture.dispose();
    const image = e.texture.image;
    if (image instanceof HTMLCanvasElement) image.width = image.height = 1;
    image?.close?.();
    this.disposed++;
  }
  setSuspended(value) {
    if (this.uploadSuspended === value) return;
    this.uploadSuspended = value;
    if (!value) {
      const waiting = [...this.uploadWaiters];
      this.uploadWaiters.clear();
      waiting.forEach(resume => resume());
      this.pump();
    }
  }
  uploadFrame() {
    return new Promise(resolve => {
      const check = () => {
        if (this.uploadSuspended) { this.uploadWaiters.add(check); return; }
        const upload = () => { if (this.uploadSuspended) check(); else resolve(); };
        if (document.hidden) setTimeout(upload, 16);
        else requestAnimationFrame(upload);
      };
      check();
    });
  }
  nextUpload(generation) {
    this.uploadTurn = this.uploadTurn.then(() => {
      if (generation === this.generation) return this.uploadFrame();
    });
    return this.uploadTurn;
  }
  setTexture(id, texture, previous) {
    this.prepare(texture);
    this.entries.set(id, {
      texture,
      bytes: Math.ceil(texture.image.width * texture.image.height * 4 * 4 / 3)
    });
    if (previous) this.release(previous);
  }
  enableRefinement() {
    this.refinementEnabled = true;
    this.pump();
  }
  refine() {
    if (!this.refinementEnabled || this.refinementDeferred || this.refining || this.decoding || this.uploadSuspended) return;
    const photo = [...this.needed.values()].find(photo =>
      photo.loadCover && this.entries.has(photo.id) && !this.refined.has(photo.id));
    if (!photo) return;
    const id = photo.id;
    const previous = this.entries.get(id);
    const generation = this.generation;
    this.refining = true;
    this.refined.add(id);
    const start = performance.now();
    this.loadCover(photo).then(async image => {
      if (!image || this.generation !== generation || this.entries.get(id) !== previous) return;
      if (!this.firstHighResolution) {
        this.firstHighResolution = true;
        this.trace('T4-HD', { card: id, source: 'original WebP', durationMs: performance.now() - start });
      }
      await this.nextUpload(generation);
      if (this.generation !== generation || this.entries.get(id) !== previous) return;
      const texture = this.makeTexture(image);
      try { this.setTexture(id, texture, previous); }
      catch (error) { this.release({ texture }); throw error; }
      this.refinements++;
    }).catch(() => { if (this.generation === generation) this.refinementFailures++; }).finally(() => {
      if (this.generation !== generation) return;
      this.refining = false;
      this.pump();
    });
  }
  pump(){
    if (this.uploadSuspended) return;
    // The GPU queue can upload just one texture per frame. Paint the closest
    // first cover before asking slower devices to generate the other covers.
    const decodingLimit = this.entries.size ? 3 : 1;
    for(const [id,photo] of this.needed){
      if(this.decoding>=decodingLimit)break;if(this.entries.has(id)&&!this.entries.get(id).stale||this.pending.has(id)||this.failed.has(id))continue;
      this.pending.add(id);this.decoding++;this.loads++;const generation=this.generation,version=this.versions?.get(id)||0;
      this.load(photo).then(async texture=>{
        // Decoders can finish together. Give each GPU upload its own frame
        // while keeping the existing decode concurrency and cache priorities.
        await this.nextUpload(generation);
        if(generation!==this.generation||version!==(this.versions?.get(id)||0)){this.release({texture});return;}
        // Keep successful warm loads even if a rapid reversal changed their priority.
        if(this.entries.size>=this.limit&&this.needed.has(id))this.evictOne();
        if(this.entries.has(id)||this.entries.size<this.limit){try{this.setTexture(id,texture,this.entries.get(id));}catch(error){this.release({texture});throw error;}}
        else this.release({texture});
      }).catch(error=>{if(generation===this.generation&&version===(this.versions?.get(id)||0)){this.failures++;this.lastError=String(error);this.failed.add(id);this.needed.delete(id);this.trace('texture-failure',{card:id,error:this.lastError});}}).finally(()=>{
        if(generation===this.generation){this.pending.delete(id);this.decoding--;this.pump();}
      });
    }
    this.refine();
  }
  async load(photo){
    const start = performance.now();
    const image = photo.paintCover ? photo.paintCover() : await this.readImage(photo.thumb);
    if (!this.firstCover) {
      this.firstCover = true;
      this.trace('T4', { card: photo.id, source: photo.paintCover ? 'Canvas 2D' : 'image', durationMs: performance.now() - start });
    }
    return this.makeTexture(image);
  }
  makeTexture(image) {
    // TexImageSource honors UNPACK_FLIP_Y_WEBGL. ImageBitmap ignores this
    // unpack flag and requires browser-specific decode options.
    const texture=new Texture(image);texture.colorSpace=SRGBColorSpace;texture.minFilter=LinearMipmapLinearFilter;texture.magFilter=LinearFilter;texture.generateMipmaps=true;texture.anisotropy=this.anisotropy;texture.needsUpdate=true;return texture;
  }
  async loadCover(photo) {
    const blob = await photo.loadCover();
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    try { return await this.readImage(url); }
    finally { URL.revokeObjectURL(url); }
  }
  readImage(url) {
    return new Promise((resolve,reject) => {
      const image = new Image();
      const finish = error => {
        clearTimeout(timer);
        image.onload = image.onerror = null;
        if (error) { image.removeAttribute('src'); reject(error); }
        else resolve(image);
      };
      const timer = setTimeout(() => finish(new Error('Card image decoding timed out')), 2200);
      image.onload = () => finish();
      image.onerror = () => finish(new Error('Card image could not be decoded'));
      image.src = url;
    });
  }
  clear(){this.generation++;this.needed.clear();this.refining=false;this.refined.clear();this.setSuspended(false);this.pending.clear();this.failed.clear();this.decoding=0;for(const e of this.entries.values())this.release(e);this.entries.clear();}
  get bytes(){let bytes=0;for(const e of this.entries.values())bytes+=e.bytes;return bytes;}
}
