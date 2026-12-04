// All particles share one immutable data texture. JavaScript sends only the pose and animation progress.
const cakeParticleVertex = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D data;
uniform vec4 viewport; // CSS width, backing height, surface top, pixel density
uniform vec4 digit;    // center, digit index (0–4), fraction
uniform vec4 cake;     // center, scale, morph progress
uniform vec3 pose;     // cosine, sine, elapsed seconds
uniform int stride;
uniform int layer;     // -1 for trails, 0–5 for particle colors
uniform bool forming;

out vec2 edge;
flat out float roundDot;
flat out float radius;

const float PI = 3.14159265359;
const vec2 corners[4] = vec2[4](vec2(-1,-1), vec2(1,-1), vec2(-1,1), vec2(1,1));

vec4 field(int index, int column) {
  return texelFetch(data, ivec2((index % 128) * 6 + column, index / 128), 0);
}

vec2 glyph(int index, int number) {
  vec4 pair = field(index, 3 + number / 2);
  return number % 2 == 0 ? pair.xy : pair.zw;
}

void main() {
  int index = gl_InstanceID * (layer < 0 ? (stride == 3 ? 42 : 14) : stride);
  vec4 point = field(index, 0);
  vec4 path = field(index, 1);
  vec2 colors = field(index, 2).xy;
  float spread = min(viewport.x, digit.y / .492);
  int number = int(digit.z);
  vec2 target = digit.xy + glyph(index, number) * (spread * .00245);
  vec2 from = number < 4
    ? digit.xy + glyph(index, number + 1) * (spread * .00245)
    : target + vec2(.14, .12) * path.xy * spread;
  float move = smoothstep(path.z, 1.0, digit.w);
  float arc = sin(PI * move) * spread * .032;
  vec2 center = mix(from, target, move) + path.xy * arc;
  float size = (index % 13 == 0 ? 2.38 : 1.32) * (stride == 2 ? 1.16 : 1.0);
  int shade = int(colors.y);
  float tail = .19;
  bool hasTrail = arc > 1.0;

  if (forming) {
    from = center;
    float rx = point.x * pose.x + point.z * pose.y;
    float rz = -point.x * pose.y + point.z * pose.x;
    vec2 goal = cake.xy + vec2(rx, point.y + rz * .251) * cake.z;
    float t = smoothstep(path.z * .6, 1.0, cake.w);
    arc = sin(PI * t);
    center = mix(from, goal, t) + arc * vec2(path.x * .15, path.y * .15 - .065) * spread;
    float twinkle = index % 7 == 0 ? .77 + .23 * sin(pose.z * (2.1 + float(index % 5) * .3) + point.x) : 1.0;
    size = mix(size, max(.68, point.w * min(cake.z, 1.75) * twinkle), t);
    if (cake.w >= path.w) shade = rz < -5.0 && point.y > -79.0 ? min(int(colors.x), 2) : int(colors.x);
    hasTrail = cake.w < 1.0 && arc > .07;
    tail = .13;
  }

  bool trail = layer < 0;
  vec2 corner = corners[gl_VertexID];
  edge = vec2(0);
  radius = size * .5;
  roundDot = layer > 2 && radius > .85 ? 1.0 : 0.0;
  if (trail && hasTrail) {
    vec2 delta = (from - center) * tail;
    vec2 normal = vec2(-delta.y, delta.x) / max(length(delta), .001);
    center += delta * (corner.x * .5 + .5) + normal * corner.y * (.375 + .5 / viewport.w);
    edge.x = corner.y * (.375 + .5 / viewport.w);
  } else if (!trail && shade == layer) {
    edge = corner * (radius + .6 / viewport.w);
    center += edge;
  } else {
    gl_Position = vec4(2,2,0,1);
    return;
  }

  vec2 clip = vec2(center.x, center.y - viewport.z) / viewport.xy;
  gl_Position = vec4(clip.x * 2.0 - 1.0, 1.0 - clip.y * 2.0, 0, 1);
}`;
const cakeParticleFragment = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 ink;
uniform int layer;
uniform vec4 viewport;
in vec2 edge;
flat in float roundDot;
flat in float radius;
out vec4 color;
void main() {
  float distance = layer < 0 ? abs(edge.x) - .375
    : roundDot > .5 ? length(edge) - radius : max(abs(edge.x), abs(edge.y)) - radius;
  float coverage = clamp(.5 - distance * viewport.w, 0.0, 1.0);
  if (coverage <= .01) discard;
  float alpha = ink.a * coverage;
  color = vec4(ink.rgb * alpha, alpha);
}`;

class CakeParticleRenderer {
  constructor(show) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cake-canvas cake-particle-layer';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.hidden = true;
    this.ready = false;
    this.gl = this.canvas.getContext('webgl2', {
      alpha: true, depth: false, stencil: true, antialias: false,
      premultipliedAlpha: true, failIfMajorPerformanceCaveat: true,
      powerPreference: 'default'
    });
    const gl = this.gl;
    if (!gl || !gl.getContextAttributes()?.stencil) {
      show.record('webgl-unavailable', gl ? 'Stencil buffer unavailable' : 'WebGL 2 context unavailable');
      this.disable();
      return;
    }
    this.canvas.addEventListener('webglcontextlost', () => {
      if (this.disabled) return;
      // Complete the current animation on Canvas 2D. The next page load can
      // initialize a new context without compiling programs mid-animation.
      show.record('webgl-context-lost');
      this.disable();
      show.paintedNumber = false;
      show.wake();
    });
    show.canvas.after(this.canvas);
    try { this.prepare(show); }
    catch (error) { show.record('webgl-prepare-failed', error); this.disable(); }
  }

  prepare(show) {
    const gl = this.gl;
    this.program = linkCakeProgram(gl, cakeParticleVertex, cakeParticleFragment);
    gl.useProgram(this.program);
    this.uniform = Object.fromEntries(['data','viewport','digit','cake','pose','stride','layer','forming','ink'].map(
      name => [name, gl.getUniformLocation(this.program, name)]
    ));
    const texture = gl.createTexture();
    this.data = texture;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const height = Math.ceil(show.count / 128);
    const data = new Float32Array(128 * 6 * 4 * height);
    const glyphs = [1, 2, 3, 4, 5].map(number => show.digit(number));
    for (let i = 0; i < show.count; i++) {
      const p = show.points[i], path = show.paths[i], offset = i * 24;
      data.set([p.x,p.y,p.z,p.size,path.x,path.y,path.delay,path.changeColor,p.color,path.color], offset);
      glyphs.forEach((glyph, number) => {
        data[offset + 12 + number * 2] = glyph[i * 2];
        data[offset + 13 + number * 2] = glyph[i * 2 + 1];
      });
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 768, height, 0, gl.RGBA, gl.FLOAT, data);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Unable to initialize particle texture');
    this.palette = cakeColors.map(color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255));
    gl.uniform1i(this.uniform.data, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.clearColor(0, 0, 0, 0);
    this.art = new CakeArtwork(gl, show);
    this.ready = true;
    this.resize(show);
    // Exercise the actual draw program before the countdown clock starts.
    if (!this.draw(show, 5, 1) || !this.hasDigitPixels(show)) {
      throw new Error('WebGL validation did not draw a particle digit');
    }
    this.draw(show, 5, .5, .92, show.width * .5, show.height * .492, 1, 1, 0, 0, .8, 0, .65);
    gl.flush();
    this.canvas.hidden = true;
  }

  hasDigitPixels(show) {
    const gl = this.gl;
    const width = Math.min(this.canvas.width, Math.ceil(146 * this.density));
    const height = Math.min(this.canvas.height, 24);
    const center = show.height * .492 - this.surfaceTop;
    const left = Math.floor((this.canvas.width - width) / 2);
    const bottom = Math.min(this.canvas.height - height,
      Math.max(0, Math.round(this.canvas.height - center * this.density - height / 2)));
    if (!width || !height) return false;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(left, bottom, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return false;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) return true;
    return false;
  }

  disable() {
    if (this.disabled) return;
    this.disabled = true;
    this.ready = false;
    this.canvas.hidden = true;
    this.canvas.remove();
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;
    this.art?.dispose();
    if (this.data) gl.deleteTexture(this.data);
    if (this.program) gl.deleteProgram(this.program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  resize(show) {
    if (!this.ready) return;
    const base = show.canvas, canvas = this.canvas;
    canvas.style.cssText = base.style.cssText;
    this.surfaceTop = show.surfaceTop ?? 0;
    const fullDensity = canvasDensity(show.width, show.height);
    this.density = show.stride === 3 ? Math.min(2, fullDensity) : fullDensity;
    const width = Math.round(base.width * this.density / fullDensity);
    const height = Math.round(base.height * this.density / fullDensity);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    this.gl.viewport(0, 0, canvas.width, canvas.height);
    this.gl.useProgram(this.program);
    this.gl.uniform4f(this.uniform.viewport, show.width, canvas.height / this.density, this.surfaceTop, this.density);
    try { this.art.prepare(show, this.density); }
    catch (error) { show.record('webgl-resize-failed', error); this.disable(); }
  }

  draw(show, number, fraction, progress = -1, x = 0, y = 0, scale = 1, cos = 1, sin = 0, time = 0, glow = 0, angle = 0, flame = 0) {
    if (!this.ready || this.gl.isContextLost() || !this.canvas.width || !this.canvas.height) return false;
    const gl = this.gl, u = this.uniform;
    this.canvas.hidden = false;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    if (glow > 0) this.art.draw(this, show, x, y, scale, glow, angle, time);
    gl.useProgram(this.program);
    gl.enable(gl.STENCIL_TEST);
    gl.bindTexture(gl.TEXTURE_2D, this.data);
    gl.uniform4f(u.digit, show.width * .5, show.height * .492, number - 1, fraction);
    gl.uniform4f(u.cake, x, y, scale, progress);
    gl.uniform3f(u.pose, cos, sin, time);
    gl.uniform1i(u.forming, progress >= 0 ? 1 : 0);
    gl.uniform1i(u.stride, show.stride);
    if (fraction < 1 || (progress >= 0 && progress < 1)) {
      gl.uniform1i(u.layer, -1);
      gl.uniform4f(u.ink, .953, .843, .655, .29);
      gl.stencilFunc(gl.NOTEQUAL, 1, 0xff);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.ceil(show.count / (show.stride === 3 ? 42 : 14)));
    }
    const instances = Math.ceil(show.count / show.stride);
    this.palette.forEach(([r, g, b], shade) => {
      gl.uniform1i(u.layer, shade);
      gl.uniform4f(u.ink, r, g, b, .58 + shade * .072);
      gl.stencilFunc(gl.NOTEQUAL, shade + 2, 0xff);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instances);
    });
    if (flame > 0) this.art.drawFlame(this, show, x, y, scale, flame, time);
    return true;
  }

  clear() {
    if (this.ready) this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.STENCIL_BUFFER_BIT);
  }
}
