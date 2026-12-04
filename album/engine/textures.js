import {Texture,SRGBColorSpace,LinearFilter,LinearMipmapLinearFilter} from '../vendor/three.module.js';
export class TextureCache {
  constructor(limit=72,anisotropy=1,prepare=()=>{}){this.uploadTurn=Promise.resolve();this.uploadWaiters=new Set();this.uploadSuspended=false;this.prepare=prepare;this.limit=limit;this.anisotropy=anisotropy;this.entries=new Map();this.pending=new Set();this.failed=new Set();this.needed=new Map();this.generation=0;this.decoding=0;this.failures=0;this.disposed=0;this.loads=0;this.hits=0;}
  request(photos){
    this.needed=new Map(photos.filter(p=>!this.failed.has(p.id)).slice(0,this.limit).map(p=>[p.id,p]));
    for(const [id,e] of [...this.entries])if(this.needed.has(id)){this.entries.delete(id);this.entries.set(id,e);}
    this.pump();
  }
  get(id){return this.entries.get(id)?.texture;}
  invalidate(id){this.versions||=new Map();this.versions.set(id,(this.versions.get(id)||0)+1);const entry=this.entries.get(id);if(entry)entry.stale=true;this.failed.delete(id);}
  evictOne(){for(const [id,e] of this.entries)if(!this.needed.has(id)){this.release(e);this.entries.delete(id);return true;}return false;}
  release(e){e.texture.dispose();e.texture.image?.close?.();this.disposed++;}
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
  pump(){
    if (this.uploadSuspended) return;
    for(const [id,photo] of this.needed){
      if(this.decoding>=3)break;if(this.entries.has(id)&&!this.entries.get(id).stale||this.pending.has(id)||this.failed.has(id))continue;
      this.pending.add(id);this.decoding++;this.loads++;const generation=this.generation,version=this.versions?.get(id)||0;
      this.load(photo).then(async texture=>{
        // Decoders can finish together. Give each GPU upload its own frame
        // while keeping the existing decode concurrency and cache priorities.
        const turn = this.uploadTurn.then(() => this.uploadFrame());
        this.uploadTurn = turn;
        await turn;
        if(generation!==this.generation||version!==(this.versions?.get(id)||0)){this.release({texture});return;}
        // Keep successful warm loads even if a rapid reversal changed their priority.
        if(this.entries.size>=this.limit&&this.needed.has(id))this.evictOne();
        if(this.entries.has(id)||this.entries.size<this.limit){try{this.prepare(texture);}catch(error){this.release({texture});throw error;}const previous=this.entries.get(id);this.entries.set(id,{texture,bytes:Math.ceil(texture.image.width*texture.image.height*4*4/3)});if(previous)this.release(previous);}
        else this.release({texture});
      }).catch(()=>{if(generation===this.generation&&version===(this.versions?.get(id)||0)){this.failures++;this.failed.add(id);this.needed.delete(id);}}).finally(()=>{
        if(generation===this.generation){this.pending.delete(id);this.decoding--;this.pump();}
      });
    }
  }
  async load(photo){
    let bitmap;
    if(photo.getThumbnail){bitmap=await createImageBitmap(await photo.getThumbnail(),{imageOrientation:'flipY'});}
    else{const image=new Image();try{image.src=photo.thumb;await image.decode();bitmap=await createImageBitmap(image,{imageOrientation:'flipY'});}finally{image.src='';}}
    const texture=new Texture(bitmap);texture.colorSpace=SRGBColorSpace;texture.minFilter=LinearMipmapLinearFilter;texture.magFilter=LinearFilter;texture.generateMipmaps=true;texture.anisotropy=this.anisotropy;texture.needsUpdate=true;return texture;
  }
  clear(){this.generation++;this.needed.clear();this.setSuspended(false);this.pending.clear();this.failed.clear();this.decoding=0;for(const e of this.entries.values())this.release(e);this.entries.clear();}
  get bytes(){let bytes=0;for(const e of this.entries.values())bytes+=e.bytes;return bytes;}
}
