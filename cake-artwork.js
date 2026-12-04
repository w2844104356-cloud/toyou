const cakeArtVertex = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 viewport;
uniform vec4 transform; // center, scale, global opacity
uniform vec4 item;
uniform int kind; // 0: prepainted artwork, 1: icing, 2: orbit dust
uniform float time;
uniform sampler2D image;
out vec2 uv;
out vec2 icing;
out vec4 dustColor;
const vec2 corners[4] = vec2[4](vec2(0,0), vec2(1,0), vec2(0,1), vec2(1,1));
const float PI = 3.14159265359;

void main() {
  vec2 point;
  if (kind == 1) {
    float theta = float(gl_VertexID / 2) * PI / 88.0;
    float sine = max(0.0, sin(theta));
    float tip = 7.0 + 16.0 * pow(max(0.0, .5 + .5 * cos((theta - item.w) * item.z)), 2.2);
    float upper = item.y - sine * item.x * .251;
    float lower = item.y + sine * item.x * .251 + tip * pow(sine, .45);
    bool bottom = gl_VertexID % 2 == 1;
    point = vec2(item.x * cos(theta), bottom ? lower : upper);
    icing = vec2((point.y - item.y + 10.0) / (item.x * .251 + 32.0), bottom ? 0.0 : lower - upper);
  } else {
    uv = corners[gl_VertexID];
    if (kind == 2) {
      vec4 mote = texelFetch(image, ivec2(gl_InstanceID, 0), 0);
      vec4 look = texelFetch(image, ivec2(gl_InstanceID, 1), 0);
      float angle = mote.x + time * mote.w;
      float opacity = .22 + .63 * (.5 + .5 * sin(time * 2.0 + mote.x * 3.0));
      vec2 origin = vec2(cos(angle) * mote.y, mote.z + sin(angle) * 25.0 + sin(time * .57 + mote.x) * 9.0);
      float extra = look.x > 2.6 && opacity > .63 ? 3.0 : 0.0;
      point = origin - extra + uv * (look.x + 2.0 * extra);
      icing = vec2(look.x, extra);
      dustColor = vec4(look.yzw, opacity);
    } else point = item.xy + uv * item.zw;
  }
  vec2 screen = transform.xy + point * transform.z;
  vec2 clip = vec2(screen.x, screen.y - viewport.z) / viewport.xy;
  gl_Position = vec4(clip.x * 2.0 - 1.0, 1.0 - clip.y * 2.0, 0, 1);
}`;

const cakeArtFragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D image;
uniform vec4 transform;
uniform int kind;
in vec2 uv;
in vec2 icing;
in vec4 dustColor;
out vec4 color;
void main() {
  if (kind == 0) {
    color = texture(image, uv) * transform.w;
  } else if (kind == 1) {
    vec4 cream = vec4(.945, .906, .973, .722);
    vec4 lilac = vec4(.859, .792, .929, .690);
    vec4 plum = vec4(.604, .490, .714, .616);
    float t = clamp(icing.x, 0.0, 1.0);
    vec4 ink = t < .49 ? mix(cream, lilac, t / .49) : mix(lilac, plum, (t - .49) / .51);
    ink = mix(ink, vec4(.969, .898, .773, .631), 1.0 - smoothstep(.15, .9, icing.y));
    float alpha = ink.a * transform.w;
    color = vec4(ink.rgb * alpha, alpha);
  } else {
    float arm = icing.y;
    vec2 pos = uv * (icing.x + arm * 2.0) - arm;
    bool inside = all(greaterThanEqual(pos, vec2(0))) && all(lessThanEqual(pos, vec2(icing.x)));
    vec2 crosshair = abs(pos - icing.x * .5);
    float alpha = inside ? dustColor.a : arm > 0.0 && min(crosshair.x, crosshair.y) <= .3 ? dustColor.a * .55 : 0.0;
    alpha *= transform.w;
    color = vec4(dustColor.rgb * alpha, alpha);
  }
}`;

function linkCakeProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const error = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(error);
  }
  return program;
}

class CakeArtwork {
  constructor(gl, show) {
    this.gl = gl;
    this.program = linkCakeProgram(gl, cakeArtVertex, cakeArtFragment);
    const names = ['viewport', 'transform', 'item', 'kind', 'time', 'image'];
    this.uniform = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(this.program, name)]));
    const count = show.dust.length;
    const dust = new Float32Array(count * 8);
    show.dust.forEach((mote, index) => {
      const hex = cakeColors[mote.color];
      const color = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
      dust.set([mote.angle, mote.radius, mote.height, mote.speed], index * 4);
      dust.set([mote.size, ...color], (count + index) * 4);
    });
    this.dustCount = count;
    this.dust = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.dust);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, count, 2, 0, gl.RGBA, gl.FLOAT, dust);
  }

  dispose() {
    for (const sprite of this.sprites ?? []) this.gl.deleteTexture(sprite.texture);
    this.gl.deleteTexture(this.dust);
    this.gl.deleteProgram(this.program);
  }

  prepare(show, density) {
    // Round upwards so toolbar resize jitter doesn't rebuild the textures.
    const pixels = Math.max(1, Math.ceil(cakeScale(show.stage.clientWidth, show.stage.clientHeight) * density));
    if (this.pixelScale >= pixels) return;
    this.pixelScale = pixels;
    const gl = this.gl;
    for (const sprite of this.sprites ?? []) gl.deleteTexture(sprite.texture);
    this.sprites = [];
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Cake artwork requires Canvas 2D');
    const oldCtx = show.ctx;
    const sprite = (x, y, w, h, paint) => {
      canvas.width = Math.ceil(w * pixels);
      canvas.height = Math.ceil(h * pixels);
      ctx.setTransform(pixels, 0, 0, pixels, -x * pixels, -y * pixels);
      paint();
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const item = { texture, x, y, w, h };
      this.sprites.push(item);
      return item;
    };
    try {
      show.ctx = ctx;
      this.plate = sprite(-165, 69, 330, 122, () => show.drawCakePlate());
      this.tiers = cakeTiers.map(tier => {
        const {r, top, bottom} = tier;
        const x = Math.floor(-r - 2), y = Math.floor(top - r * cakeTilt - 2);
        const w = -2 * x, h = Math.ceil(bottom + r * cakeTilt + 2) - y;
        return {
          tier,
          body: sprite(x, y, w, h, () => show.drawTierBody(tier)),
          top: sprite(x, y, w, h, () => show.drawTierTop(tier))
        };
      });
      this.candle = sprite(-7, -150, 14, 71, () => show.drawCakeCandle());
      this.flame = sprite(-50, -66, 100, 100, () => show.drawFlame(0, 0, 1, 1, 0, -1));
    } finally {
      show.ctx = oldCtx;
    }
  }

  picture(sprite) {
    const gl = this.gl, u = this.uniform;
    gl.uniform1i(u.kind, 0);
    gl.uniform4f(u.item, sprite.x, sprite.y, sprite.w, sprite.h);
    gl.bindTexture(gl.TEXTURE_2D, sprite.texture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  bind(renderer, show) {
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.disable(gl.STENCIL_TEST);
    gl.uniform4f(this.uniform.viewport, show.width, renderer.canvas.height / renderer.density,
      renderer.surfaceTop, renderer.density);
  }

  draw(renderer, show, x, y, scale, alpha, angle, time) {
    const gl = this.gl, u = this.uniform;
    this.bind(renderer, show);
    gl.uniform4f(u.transform, x, y, scale, alpha);
    gl.uniform1f(u.time, time);
    gl.bindTexture(gl.TEXTURE_2D, this.dust);
    gl.uniform1i(u.kind, 2);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.dustCount);
    this.picture(this.plate);
    for (const {tier, body, top} of this.tiers) {
      this.picture(body);
      gl.uniform1i(u.kind, 1);
      gl.uniform4f(u.item, tier.r, tier.top, tier.scallops, angle);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 178);
      this.picture(top);
    }
    this.picture(this.candle);
  }

  drawFlame(renderer, show, x, y, scale, alpha, phase) {
    this.bind(renderer, show);
    const gl = this.gl, u = this.uniform, sprite = this.flame;
    gl.uniform4f(u.transform, x, y - 148 * scale, scale, alpha);
    gl.uniform1i(u.kind, 0);
    const flicker = 1 + Math.sin(phase * 12) * .09;
    gl.uniform4f(u.item, sprite.x, sprite.y * flicker, sprite.w, sprite.h * flicker);
    gl.bindTexture(gl.TEXTURE_2D, sprite.texture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
