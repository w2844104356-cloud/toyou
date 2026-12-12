const limit = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const blend = (from, to, amount) => from + (to - from) * amount;
const smooth = t => { const x = limit(t); return x * x * (3 - 2 * x); };

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function canvasDensity(width, height) {
  return Math.min(devicePixelRatio || 1, 3, Math.sqrt(8000000 / Math.max(1, width * height)));
}

function resizeCanvas(canvas, ctx, width, height, dpr = canvasDensity(width, height)) {
  const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function paintStars(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  resizeCanvas(canvas, ctx, width, height);
  ctx.clearRect(0, 0, width, height);
  const random = seeded(1482);
  const count = width < 660 ? 79 : 157;
  for (let i = 0; i < count; i++) {
    const x = random() * width, y = random() * height;
    const size = .55 + random() ** 3 * 1.75;
    ctx.globalAlpha = .18 + random() * .64;
    ctx.fillStyle = i % 5 === 0 ? '#f4dbaf' : '#e0cdfc';
    ctx.fillRect(x, y, size, size);
  }
  ctx.globalAlpha = 1;
}

const cakeTiers = [
  { r: 137, top: 39, bottom: 103, scallops: 13 },
  { r: 102, top: -25, bottom: 38, scallops: 11 },
  { r: 69, top: -79, bottom: -26, scallops: 9 }
];
const cakeColors = ['#8d6fb1', '#c2d7ed', '#b395cd', '#e8c899', '#e4d2ef', '#fcf3e9'];
const cakeTilt = .251;
const digitTravelDuration = 570;
const digitHoldDuration = 630;
const digitBeatDuration = digitTravelDuration + digitHoldDuration;
const countdownDuration = 5 * digitBeatDuration;
const cakeTravelDuration = 1810;
const candleOutAt = 1070;
const wishMeteorAt = 1040;
const wishFlightDuration = 1180;
const wishDuration = wishMeteorAt + wishFlightDuration;
const relightDuration = 690;
const cakeScale = (width, height) => Math.min(width / 365, height / 340);

function icingDepth(angle, scallops) {
  return 7 + 16 * (.5 + .5 * Math.cos(angle * scallops)) ** 2.2;
}

function cakePoints() {
  const random = seeded(4513);
  const points = [];
  const add = (angle, radius, y, color, size = 1) => points.push({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, y, color, size });
  for (const [index, { r, top, bottom, scallops }] of cakeTiers.entries()) {
    const rim = 124 - index * 14;
    for (let i = 0; i < rim; i++) {
      const angle = i / rim * Math.PI * 2;
      add(angle, r + .5, top, i % 6 === 0 ? 5 : 3, i % 6 === 0 ? 1.65 : .83);
      add(angle, r + 1, top + icingDepth(angle, scallops), i % 4 ? 2 : 4, .7 + random() * .74);
      add(angle, r - .3, bottom - 4, i % 5 ? 1 : 4, .66 + random() * .57);
      if (i % 2 === 0) add(angle, r + .5, bottom - 10, 2, .78);
    }
    const density = 235 - index * 25;
    for (let i = 0; i < density; i++) {
      const angle = random() * Math.PI * 2;
      add(angle, r - random() ** 2 * 12, blend(top + 3, bottom - 7, random()), random() > .65 ? 3 : 0, .39 + random() * 1.04);
    }
    for (let i = 0; i < 94; i++) {
      add(random() * Math.PI * 2, Math.sqrt(random()) * (r - 6), top - random() * 2, i % 5 === 0 ? 5 : 2, .46 + random() * .99);
    }
    for (let i = 0; i < scallops; i++) {
      const angle = (i + .5) * Math.PI * 2 / scallops;
      add(angle, r - 4, top - 4, i % 3 === 0 ? 5 : 4, 2.1 + random());
      add(angle, r - 6, top - 6, 3, 1.18);
    }
  }
  for (let i = 0; i < 244; i++) {
    add(i / 244 * Math.PI * 2, 149 + i % 3 * 3.2, 112 + i % 3 * 3.2, i % 6 === 0 ? 5 : 2, .6 + random() * .86);
  }
  for (let i = 0; i < 114; i++) {
    const y = -145 + random() * 66;
    add(random() * Math.PI * 2, 2 + random() * 3.8, y, i % 5 ? 4 : 5, .65 + random() * .85);
  }
  return points.sort((a, b) => a.y - b.y || a.x - b.x);
}

function makeCakeGlow(width, height, pixelScale, innerRadius, stops) {
  const image = document.createElement('canvas');
  image.width = Math.max(1, Math.ceil(width * pixelScale));
  image.height = Math.max(1, Math.ceil(height * pixelScale));
  const ctx = image.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.scale(image.width / 2, image.height / 2);
  const light = ctx.createRadialGradient(1, 1, innerRadius, 1, 1, 1);
  for (const [offset, color] of stops) light.addColorStop(offset, color);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 2, 2);
  return image;
}

function sampleDigit(number) {
  const sample = document.createElement('canvas');
  sample.width = 180;
  sample.height = 220;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  const locations = [];
  if (ctx) {
    ctx.font = '200px Georgia';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), 90, 111);
    const { data } = ctx.getImageData(0, 0, 180, 220);
    for (let y = 6; y < 215; y += 2) {
      for (let x = 5; x < 175; x += 2) {
        if (data[(y * 180 + x) * 4 + 3] > 150) locations.push([x - 90, y - 109]);
      }
    }
  }
  return locations;
}

function outlineDigit(number) {
  const segments = ['bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg'];
  const positions = { a: [-33,-68,33,-68], b: [33,-65,33,-3], c: [33,3,33,65],
    d: [-33,68,33,68], e: [-33,3,-33,65], f: [-33,-65,-33,-3], g: [-33,0,33,0] };
  const locations = [];
  for (const letter of segments[number - 1]) {
    const [x0,y0,x1,y1] = positions[letter];
    const horizontal = y0 === y1;
    for (let j = 0; j <= 32; j++) {
      for (let edge = -8; edge <= 8; edge += 2) {
        locations.push([blend(x0,x1,j/32) + (horizontal ? 0 : edge),
          blend(y0,y1,j/32) + (horizontal ? edge : 0)]);
      }
    }
  }
  return locations;
}

class CakeShow {
  constructor(canvas, stage) {
    this.canvas = canvas;
    const debug = new URLSearchParams(location.search);
    const forceCanvas = debug.get('cake-debug') === '1' && debug.get('cake-renderer') === '2d';
    this.forceCanvas = forceCanvas;
    this.ctx = canvas.getContext('2d', { willReadFrequently: forceCanvas });
    this.cakeInk = null;
    this.preparedSurface = false;
    this.stage = stage;
    this.number = document.querySelector('#intro-number');
    this.intro = document.getElementById('intro');
    this.diagnostics = [];
    this.progressBar = document.querySelector('#intro-progress');
    this.points = cakePoints();
    this.count = this.points.length;
    this.colorPasses = cakeColors.map(() => new Float32Array(this.count * 3));
    this.colorLengths = new Uint32Array(cakeColors.length);
    // Sample the fixed icing outline once; only the rotation changes each frame.
    this.icingOutlines = cakeTiers.map(({ r, top, scallops }) =>
      Array.from({ length: 89 }, (_, i) => {
        const t = i / 88 * Math.PI;
        const sine = Math.sin(t);
        return { x: r * Math.cos(t), y: top + sine * r * cakeTilt,
          taper: sine ** .45, cosWave: Math.cos(t * scallops), sinWave: Math.sin(t * scallops) };
      })
    );
    this.particleX = new Float32Array(this.count);
    this.particleY = new Float32Array(this.count);
    const random = seeded(27348);
    this.paths = this.points.map((_, index) => ({
      x: random() * 2 - 1,
      y: random() * 2 - 1,
      delay: random() * .25,
      changeColor: .37 + random() * .35,
      color: index % 13 === 0 ? 5 : index % 4 === 0 ? 1 : index % 3 === 0 ? 3 : 4
    }));
    for (const [index, path] of this.paths.entries()) {
      path.morphDelay = path.delay * .6;
      path.morphArcY = path.y * .15 - .065;
      path.flickerRate = index % 7 === 0 ? 2.1 + index % 5 * .3 : 0;
    }
    this.dust = Array.from({ length: 108 }, (_, index) => ({
      angle: random() * Math.PI * 2, radius: 148 + random() * 36,
      height: (random() - .58) * 168, speed: .08 + random() * .16,
      size: .45 + random() ** 2 * 2.5, color: index % 7 === 0 ? 5 : index % 4 === 0 ? 1 : 3
    }));
    this.digitGroups = cakeColors.map((_, color) => ({ color, indices: [] }));
    this.paths.forEach((path, i) => this.digitGroups[path.color].indices.push(i));
    this.digitGroups = this.digitGroups.filter(group => group.indices.length);
    this.digits = new Map();
    this.slowFrames = 0;
    this.openingFrameAt = null;
    this.openingDensityCap = 3;
    this.mode = 'cake';
    this.frame = 0;
    this.visible = true;
    this.wishStartedAt = null;
    this.relitAt = null;
    this.yaw = this.yawTarget = 0;
    this.nextFrame = now => {
      try { this.renderFrame(now); }
      catch (error) { this.failOpeningVisual(error); }
    };
    this.resize();
  }

  resize() {
    const oldWidth = this.width, oldHeight = this.height;
    const oldPixelWidth = this.canvas.width, oldPixelHeight = this.canvas.height;
    const oldSurfaceTop = this.surfaceTop;
    this.width = document.documentElement.clientWidth;
    this.height = document.documentElement.clientHeight;
    const stageWidth = this.stage.clientWidth, stageHeight = this.stage.clientHeight;
    if (stageWidth && stageHeight) {
      this.stage.style.setProperty('--candle-hit-top', `${stageHeight * .533 - 163 * cakeScale(stageWidth, stageHeight)}px`);
    }
    if (this.mode === 'morph' && this.startX && oldWidth && oldHeight) {
      for (let i = 0; i < this.count; i++) {
        this.startX[i] *= this.width / oldWidth;
        this.startY[i] *= this.height / oldHeight;
      }
    }
    if (this.mode !== 'morph') this.stride = this.width < 680 ? (this.constrainedParticles ? 3 : 2) : 1;
    if (this.ctx) this.resizeSurface();
    this.particleRenderer?.resize(this);
    if (this.canvas.width !== oldPixelWidth || this.canvas.height !== oldPixelHeight || oldSurfaceTop !== this.surfaceTop) {
      this.cakeInk = null;
      this.preparedSurface = false;
    }
    if (this.ctx && stageWidth && stageHeight) {
      const pixelScale = cakeScale(stageWidth, stageHeight) * this.ctx.getTransform().a;
      if (pixelScale !== this.glowScale) {
        this.glowScale = pixelScale;
        this.baseGlow = makeCakeGlow(320, 320 * .36, pixelScale, 5 / 160, [
          [0, '#ae8bd27a'], [.48, '#8d69ab49'], [1, '#79568f00']
        ]);
        this.flameGlow = makeCakeGlow(96, 96, pixelScale, 0, [
          [0, '#ecd0a1cb'], [.34, '#e5c0816a'], [1, '#e2b86f00']
        ]);
      }
    }
    if (this.mode === 'countdown') {
      this.paintedNumber = false;
      this.digitFrame = -1;
    }
    this.wake();
  }

  resizeSurface() {
    const { canvas, ctx, width, height } = this;
    const density = Math.min(canvasDensity(width, height), width <= 640 ? this.openingDensityCap : 3);
    this.surfaceTop = null;
    let surfaceHeight = height;
    if (width <= 640) {
      // The mobile artwork occupies a strip of the first section. Keep its
      // original pixel density while avoiding a full-screen texture upload.
      const stage = this.stage.getBoundingClientRect();
      const center = stage.top + window.scrollY + stage.height * .533;
      const scale = cakeScale(stage.width, stage.height);
      const digitsY = height * .492;
      const digitsExtent = Math.min(width, height) * .5 + 8;
      const top = Math.max(0, Math.floor(Math.min(digitsY - digitsExtent, center - 300 * scale - 32)));
      const bottom = Math.ceil(Math.max(digitsY + digitsExtent, center + 200 * scale + 32));
      if (bottom > top && bottom - top < height) {
        this.surfaceTop = top;
        surfaceHeight = bottom - top;
      }
    }
    canvas.style.position = this.surfaceTop === null ? '' : 'absolute';
    canvas.style.top = this.surfaceTop === null ? '' : `${this.surfaceTop}px`;
    canvas.style.bottom = this.surfaceTop === null ? '' : 'auto';
    canvas.style.height = this.surfaceTop === null ? '' : `${surfaceHeight}px`;
    resizeCanvas(canvas, ctx, width, surfaceHeight, density);
    if (this.surfaceTop !== null) ctx.translate(0, -this.surfaceTop);
  }

  digit(number) {
    if (this.digits.has(number)) return this.digits.get(number);
    let locations;
    try { locations = sampleDigit(number); }
    catch (error) { this.record('glyph-read-failed', error); }
    if (!locations?.length) {
      locations = outlineDigit(number);
      this.record('glyph-outline', number);
    }
    const random = seeded(number * 279);
    // Store glyph coordinates once. Viewport changes only affect the projection.
    const position = new Float32Array(this.count * 2);
    for (let i = 0; i < this.count; i++) {
      const [x, y] = locations[Math.floor(i * locations.length / this.count)];
      position[i * 2] = x + random() * 1.6;
      position[i * 2 + 1] = y + random() * 1.6;
    }
    this.digits.set(number, position);
    return position;
  }

  initParticles() {
    if (!this.ctx || this.particleRenderer || this.forceCanvas ||
        typeof CakeParticleRenderer === 'undefined' || typeof CakeArtwork === 'undefined') return;
    this.constrainedParticles = this.width < 680 && navigator.deviceMemory > 0 &&
      navigator.deviceMemory <= 2 && navigator.hardwareConcurrency <= 4;
    this.stride = this.width < 680 ? (this.constrainedParticles ? 3 : 2) : 1;
    this.particleRenderer = new CakeParticleRenderer(this);
  }

  record(event, detail) {
    if (this.diagnostics.length === 60) this.diagnostics.shift();
    this.diagnostics.push({ event, ms: Math.round(performance.now()), ...(detail != null ? { detail: String(detail) } : {}) });
  }

  setOpeningBackend(backend) {
    if (this.intro.dataset.particles !== backend) {
      this.intro.dataset.particles = backend;
      this.record('countdown-backend', backend);
    }
    this.intro.classList.toggle('particles-painted', backend !== 'svg');
  }

  drawGpu(...args) {
    try { return this.particleRenderer?.draw(this, ...args) || false; }
    catch (error) {
      this.record('webgl-draw-failed', error);
      this.particleRenderer.disable();
      return false;
    }
  }

  startIntro(onTravel, onReveal) {
    this.resetWish();
    this.yaw = this.yawTarget = 0;
    this.mode = 'countdown';
    this.cakeInk = null;
    this.onTravel = onTravel;
    this.onReveal = onReveal;
    this.visualFailed = false;
    this.particlePrimed = false;
    this.openingFrameAt = null;
    this.slowFrames = 0;
    if (this.ctx) this.ctx.clearRect(0, 0, this.width, this.height);
    this.displayed = 5;
    this.digitFrame = -1;
    this.stride = this.width < 680 ? (this.constrainedParticles ? 3 : 2) : 1;
    this.paintedNumber = false;
    this.wake();
  }

  failOpeningVisual(error) {
    this.frame = 0;
    this.visualFailed = true;
    this.particleRenderer?.disable();
    this.canvas.hidden = true;
    this.setOpeningBackend('svg');
    this.record('canvas-failed', error);
    console.warn('Birthday particles unavailable', error);
    if (this.mode !== 'countdown') {
      this.mode = 'cake';
      birthdayOpening.release(true);
    }
  }

  scheduleParticleWarmup() {
    if (birthdayOpening.elapsed() > 3000 || this.particlePrimed || this.particleRenderer || this.forceCanvas ||
        typeof CakeParticleRenderer === 'undefined' || typeof CakeArtwork === 'undefined' ||
        typeof requestIdleCallback !== 'function') return;
    this.particlePrimed = true;
    requestIdleCallback(deadline => {
      if (this.mode !== 'countdown' || document.hidden || !birthdayOpening.active ||
          birthdayOpening.elapsed() > 3000 || deadline.timeRemaining() < 8) {
        this.particlePrimed = false;
        return;
      }
      try { this.initParticles(); }
      catch (error) { this.record('webgl-warmup-failed', error); }
      // Keep the previously painted digit until the next normal animation tick.
      if (this.particleRenderer?.ready) this.paintedNumber = false;
    });
  }

  reveal(now = performance.now()) {
    if (this.mode !== 'countdown') return;
    if (!this.ctx || this.visualFailed) {
      this.mode = 'cake';
      birthdayOpening.release(true);
      return;
    }
    if (!this.paintedNumber) this.drawNumber(0);
    this.morphDigit = this.displayed;
    this.morphFraction = this.digitFrame;
    this.startX = this.particleRenderer?.ready ? null : this.particleX;
    this.startY = this.particleRenderer?.ready ? null : this.particleY;
    this.mode = 'morph';
    this.morphStartedAt = now;
    this.formationPainted = false;
    this.progressBar.style.transform = 'scaleX(1)';
    this.onTravel();
    this.wake();
  }

  wish(onComplete) {
    if (this.wishStartedAt !== null || this.pendingWish) return false;
    const now = performance.now();
    // If a wish was requested during the opening, start it at the first full cake frame.
    if (this.mode === 'morph') this.pendingWish = onComplete;
    else this.startWish(now, onComplete);
    this.wake();
    return true;
  }

  startWish(now, onComplete) {
    this.wishStartedAt = now;
    this.wishTimer = setTimeout(() => {
      this.wishTimer = null;
      onComplete();
    }, wishDuration);
  }

  relight(onComplete) {
    if (this.wishTimer || this.wishStartedAt === null) return false;
    this.wishStartedAt = null;
    this.relitAt = performance.now();
    this.wishTimer = setTimeout(() => {
      this.wishTimer = null;
      onComplete();
    }, relightDuration);
    this.wake();
    return true;
  }

  resetWish() {
    clearTimeout(this.wishTimer);
    this.pendingWish = null;
    this.wishTimer = this.wishStartedAt = this.relitAt = null;
  }

  rotateBy(distance) {
    this.yawTarget += distance * .012;
  }

  wake() {
    if (this.frame || document.hidden || this.visualFailed) return;
    const needsIntro = this.mode !== 'cake';
    if (needsIntro || (this.visible && !this.pageTurning)) this.frame = requestAnimationFrame(this.nextFrame);
  }

  renderFrame(now) {
    this.frame = 0;
    if (!this.visible && this.mode === 'cake') {
      this.ctx?.clearRect(0, 0, this.width, this.height);
      this.particleRenderer?.clear();
      return;
    }

    if (this.mode === 'countdown') {
      if (!birthdayOpening.active) return;
      const elapsed = birthdayOpening.elapsed();
      if (elapsed >= countdownDuration) {
        birthdayOpening.finish();
        return;
      }
      this.displayed = Math.max(1, 5 - Math.floor(elapsed / digitBeatDuration));
      const fraction = limit((elapsed % digitBeatDuration) / digitTravelDuration);
      this.adaptOpeningSurface(now, fraction);
      if (this.digitFrame !== fraction || this.paintedDigit !== this.displayed || !this.paintedNumber) {
        this.drawNumber(fraction);
      }
      if (fraction === 1) this.scheduleParticleWarmup();
    }
    if (this.mode !== 'countdown') {
      const progress = this.mode === 'morph' ? limit((now - this.morphStartedAt) / cakeTravelDuration) : 1;
      const painted = this.drawCake(now, progress);
      if (this.mode === 'morph' && painted) birthdayOpening.noteFrame();
      if (this.mode === 'morph' && progress === 1) {
        this.mode = 'cake';
        this.startX = this.startY = null;
        // Present the final particle frame before the browser first paints
        // the title and controls. Their entrance must not interrupt the morph.
        const reveal = this.onReveal;
        this.onReveal = null;
        requestAnimationFrame(() => {
          if (this.mode === 'cake') reveal();
        });
        if (this.pendingWish) {
          this.startWish(performance.now(), this.pendingWish);
          this.pendingWish = null;
        }
      }
    }

    if (this.mode !== 'cake' || this.visible) this.wake();
  }

  drawNumber(fraction) {
    this.digitFrame = fraction;
    this.paintedDigit = this.displayed;
    if (!this.ctx || !this.width || !this.height) {
      this.setOpeningBackend('svg');
      return;
    }
    if (this.drawGpu(this.displayed, fraction)) {
      if (this.cakeInk) {
        const {x, y, width, height} = this.cakeInk;
        this.ctx.clearRect(x, y, width, height);
        this.cakeInk = null;
      }
      this.setOpeningBackend('webgl2');
    } else {
      this.paintNumber(fraction);
      this.setOpeningBackend('canvas2d');
    }
    this.paintedNumber = true;
  }

  adaptOpeningSurface(now, fraction) {
    if (this.width > 640 || this.height <= 0 || this.openingDensityCap <= 2 ||
        devicePixelRatio <= 2 || this.particleRenderer?.ready || !this.ctx) return;
    const previous = this.openingFrameAt;
    this.openingFrameAt = now;
    if (previous !== null) {
      const gap = now - previous;
      this.slowFrames = gap >= 56 && gap <= 500 ? this.slowFrames + 1 : 0;
    }
    if (fraction !== 1 || this.slowFrames < 7) return;
    // Only resize during a held digit, then paint that digit in this same
    // callback. Geometry, particle count and the animation clock stay in CSS pixels.
    this.openingDensityCap = 2;
    this.resize();
    this.record('opening-canvas-density', this.ctx.getTransform().a);
  }

  paintNumber(fraction, paint = true) {
    const ctx = this.ctx;
    const digit = this.displayed;
    const target = this.digit(digit);
    const previous = digit < 5 ? this.digit(digit + 1) : null;
    const spread = Math.min(this.width, this.height);
    const scale = spread * .00245;
    const cx = this.width * .5, cy = this.height * .492;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    if (paint) {
      const ink = this.cakeInk;
      if (ink) ctx.clearRect(ink.x, ink.y, ink.width, ink.height);
      ctx.beginPath();
    }
    for (let i = 0; i < this.count; i += this.stride) {
      const path = this.paths[i];
      const offset = i * 2;
      const x = cx + target[offset] * scale;
      const y = cy + target[offset + 1] * scale;
      const x0 = previous ? cx + previous[offset] * scale : x + path.x * spread * .14;
      const y0 = previous ? cy + previous[offset + 1] * scale : y + path.y * spread * .12;
      const amount = smooth((fraction - path.delay) / (1 - path.delay));
      const arc = Math.sin(Math.PI * amount) * spread * .032;
      const px = blend(x0, x, amount) + path.x * arc;
      const py = blend(y0, y, amount) + path.y * arc;
      this.particleX[i] = px;
      this.particleY[i] = py;
      if (paint) {
        left = Math.min(left, px);
        right = Math.max(right, px);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
        if (i % 14 === 0 && arc > 1) {
          const tailX = px + (x0 - px) * .19, tailY = py + (y0 - py) * .19;
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(px, py);
          left = Math.min(left, tailX);
          right = Math.max(right, tailX);
          top = Math.min(top, tailY);
          bottom = Math.max(bottom, tailY);
        }
      }
    }
    if (!paint) return;
    this.cakeInk = this.fitCakeInk(left, right, top, bottom);
    this.paintTrails();
    for (const group of this.digitGroups) {
      ctx.fillStyle = cakeColors[group.color];
      ctx.globalAlpha = .58 + group.color * .072;
      ctx.beginPath();
      for (const i of group.indices) {
        if (i % this.stride) continue;
        const x = this.particleX[i], y = this.particleY[i];
        const size = this.digitSize(i), radius = size * .5;
        if (group.color > 2 && radius > .85) {
          ctx.moveTo(x + radius, y);
          ctx.arc(x, y, radius, 0, Math.PI * 2);
        } else ctx.rect(x - radius, y - radius, size, size);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  digitSize(index) { return (index % 13 === 0 ? 2.38 : 1.32) * (this.stride === 2 ? 1.16 : 1); }

  drawCake(now, progress) {
    const ctx = this.ctx;
    if (!ctx) return;
    // Clear last frame's ink even if scrolling moved the stage since then.
    const ink = this.cakeInk;
    if (ink) ctx.clearRect(ink.x, ink.y, ink.width, ink.height);
    else if (!this.particleRenderer?.ready || this.wishStartedAt !== null || this.relitAt !== null) {
      ctx.clearRect(0, 0, this.width, this.height);
    }
    const bounds = this.stage.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= this.height) {
      this.particleRenderer?.clear();
      return;
    }
    const cx = bounds.left + bounds.width * .5;
    const scrollOffset = this.surfaceTop === null ? 0 : window.scrollY;
    const cy = bounds.top + scrollOffset + bounds.height * .533;
    const scale = cakeScale(bounds.width, bounds.height);
    const phase = now / 1000;
    const glow = smooth((progress - .44) / .56);
    this.yaw += (this.yawTarget - this.yaw) * .24;
    const angle = phase * .185 + this.yaw;
    const bob = Math.sin(phase * 1.15) * 3 * scale;
    const yCenter = cy + bob;
    const inTransit = progress < 1;

    const wishInFlight = this.wishStartedAt !== null && now - this.wishStartedAt < wishDuration;
    // Include tiers, orbit dust, candle and relight. The moving particles and
    // their trails extend this rectangle during the morph.
    let left = cx - 190 * scale, right = cx + 190 * scale;
    let top = yCenter - 225 * scale, bottom = yCenter + 192 * scale;

    if (!this.particleRenderer?.ready && glow > 0) {
      ctx.save();
      ctx.translate(cx, yCenter);
      ctx.scale(scale, scale);
      this.drawOrbitDust(glow, phase);
      this.drawCakeTiers(glow, angle);
      ctx.restore();
    }

    const cos = Math.cos(angle), sin = Math.sin(angle);
    const wishElapsed = this.wishStartedAt === null ? -1 : now - this.wishStartedAt;
    const litProgress = this.relitAt === null ? 1 : limit((now - this.relitAt) / relightDuration);
    const flame = smooth((progress - .70) / .30) * smooth(litProgress);
    const gpu = this.drawGpu(this.morphDigit ?? this.displayed ?? 5,
      this.morphFraction ?? 1, progress, cx, yCenter, scale, cos, sin, phase, glow, angle,
      wishElapsed < 0 ? flame : 0);
    if (!gpu) {
      if (inTransit && !this.startX) {
        // Graphics context loss mid-morph: reconstruct the exact last digit on CPU.
        this.paintNumber(this.morphFraction, false);
        this.startX = this.particleX;
        this.startY = this.particleY;
      }
      this.drawCakeParticles(progress, cx, yCenter, scale, cos, sin, phase, inTransit, left, right, top, bottom);
    } else if (wishInFlight) {
      this.cakeInk = null;
    }
    if (wishInFlight) this.cakeInk = null;
    const wickY = yCenter - 148 * scale;
    this.drawWishWind(cx, wickY, scale, wishElapsed);
    if (!gpu || wishElapsed >= 0) this.drawFlame(cx, wickY, scale, flame, phase, wishElapsed);
    this.drawWickSmoke(cx, wickY, scale, wishElapsed);
    this.drawWishMeteor(cx, wickY, scale, wishElapsed, scrollOffset);
    this.drawRelight(cx, wickY, scale, litProgress);
    if (this.mode === 'morph' && progress > 0 && !this.formationPainted) {
      this.formationPainted = true;
      this.intro.dispatchEvent(new Event('cakeFormationStart'));
    }
    return true;
  }

  fitCakeInk(left, right, top, bottom) {
    const area = this.cakeInk ?? {};
    area.x = Math.floor(left) - 5;
    area.y = Math.floor(top) - 5;
    area.width = Math.ceil(right) + 5 - area.x;
    area.height = Math.ceil(bottom) + 5 - area.y;
    return area;
  }

  drawCakeParticles(progress, cx, yCenter, scale, cos, sin, phase, inTransit, left, right, top, bottom) {
    const ctx = this.ctx;
    const spread = Math.min(this.width, this.height);
    const particleScale = Math.min(scale, 1.75);
    const passes = this.colorPasses;
    this.colorLengths.fill(0);
    if (inTransit) ctx.beginPath();
    for (let i = 0; i < this.count; i += this.stride) {
      const p = this.points[i];
      const path = this.paths[i];
      const rx = p.x * cos + p.z * sin, rz = -p.x * sin + p.z * cos;
      const goalX = cx + rx * scale, goalY = yCenter + (p.y + rz * cakeTilt) * scale;
      let shade = rz < -5 && p.y > -79 ? Math.min(p.color, 2) : p.color;
      const flicker = path.flickerRate ? .77 + .23 * Math.sin(phase * path.flickerRate + p.x) : 1;
      let x = goalX, y = goalY, size = Math.max(.68, p.size * particleScale * flicker);
      if (inTransit) {
        const mix = smooth((progress - path.morphDelay) / (1 - path.morphDelay));
        const arc = Math.sin(Math.PI * mix);
        const fromX = this.startX[i], fromY = this.startY[i];
        x = blend(fromX, goalX, mix) + arc * path.x * spread * .15;
        y = blend(fromY, goalY, mix) + arc * path.morphArcY * spread;
        size = blend(this.digitSize(i), size, mix);
        if (progress < path.changeColor) shade = path.color;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        if (i % 14 === 0 && arc > .07) {
          const trailX = x + (fromX - x) * .13, trailY = y + (fromY - y) * .13;
          left = Math.min(left, trailX);
          right = Math.max(right, trailX);
          top = Math.min(top, trailY);
          bottom = Math.max(bottom, trailY);
          ctx.moveTo(trailX, trailY);
          ctx.lineTo(x, y);
        }
      }
      const offset = this.colorLengths[shade];
      const buffer = passes[shade];
      buffer[offset] = x;
      buffer[offset + 1] = y;
      buffer[offset + 2] = size;
      this.colorLengths[shade] = offset + 3;
    }
    this.cakeInk = this.fitCakeInk(left, right, top, bottom);
    if (inTransit) this.paintTrails();
    this.paintDots();
  }

  paintTrails() {
    const ctx = this.ctx;
    ctx.globalAlpha = .29;
    ctx.strokeStyle = '#f3d7a7';
    ctx.lineWidth = .75;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  paintDots() {
    const ctx = this.ctx;
    for (let j = 0; j < this.colorPasses.length; j++) {
      const points = this.colorPasses[j];
      ctx.globalAlpha = .58 + j * .072;
      ctx.fillStyle = cakeColors[j];
      ctx.beginPath();
      for (let i = 0; i < this.colorLengths[j]; i += 3) {
        const x = points[i], y = points[i + 1], radius = points[i + 2] * .5;
        if (j > 2 && radius > .85) {
          ctx.moveTo(x + radius, y);
          ctx.arc(x, y, radius, 0, Math.PI * 2);
        } else ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawOrbitDust(glow, phase) {
    const ctx = this.ctx;
    for (const mote of this.dust) {
      const angle = mote.angle + phase * mote.speed;
      const x = Math.cos(angle) * mote.radius;
      const y = mote.height + Math.sin(angle) * 25 + Math.sin(phase * .57 + mote.angle) * 9;
      const opacity = .22 + .63 * (.5 + .5 * Math.sin(phase * 2 + mote.angle * 3));
      ctx.globalAlpha = opacity * glow;
      ctx.fillStyle = cakeColors[mote.color];
      ctx.fillRect(x, y, mote.size, mote.size);
      if (mote.size > 2.6 && opacity > .63) {
        ctx.globalAlpha *= .55;
        ctx.fillRect(x - 3, y + mote.size / 2, mote.size + 6, .6);
        ctx.fillRect(x + mote.size / 2, y - 3, .6, mote.size + 6);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawCakeTiers(glow, angle) {
    this.ctx.globalAlpha = glow;
    this.drawCakePlate();
    cakeTiers.forEach((tier, index) => {
      this.drawTierBody(tier);
      this.drawTierIcing(tier, index, angle);
      this.drawTierTop(tier);
    });
    this.drawCakeCandle();
    this.ctx.globalAlpha = 1;
  }

  drawCakePlate() {
    const ctx = this.ctx;
    if (this.baseGlow) ctx.drawImage(this.baseGlow, -160, 130 - 160 * .36, 320, 320 * .36);

    for (const [radius, height, color] of [[157, 119, '#e9c99272'], [149, 122, '#d7a66167'], [162, 125, '#f4dbaf47']]) {
      ctx.beginPath();
      ctx.ellipse(0, height, radius, radius * cakeTilt, 0, 0, Math.PI * 2);
      ctx.lineWidth = .8;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }

  drawTierBody({ r, top, bottom }) {
    const ctx = this.ctx;
    const body = ctx.createLinearGradient(-r, 0, r, 0);
    body.addColorStop(0, '#7a5e913f');
    body.addColorStop(.27, '#70588470');
    body.addColorStop(.54, '#b496cc67');
    body.addColorStop(.8, '#cbb1df43');
    body.addColorStop(1, '#c0a4d72c');
    ctx.beginPath();
    ctx.moveTo(r, top);
    ctx.lineTo(r, bottom);
    ctx.ellipse(0, bottom, r, r * cakeTilt, 0, 0, Math.PI);
    ctx.lineTo(-r, top);
    ctx.ellipse(0, top, r, r * cakeTilt, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.lineWidth = .8;
    ctx.strokeStyle = '#e6c8958e';
    ctx.stroke();

  }

  drawTierIcing({ r, top, scallops }, tier, angle) {
    const ctx = this.ctx;
    ctx.lineWidth = .8;
    const icing = ctx.createLinearGradient(0, top - 10, 0, top + r * cakeTilt + 22);
    icing.addColorStop(0, '#f1e7f8b8');
    icing.addColorStop(.49, '#dbcaedb0');
    icing.addColorStop(1, '#9a7db69d');
    ctx.beginPath();
    ctx.ellipse(0, top, r, r * cakeTilt, 0, Math.PI, 0, true);
    const cosPhase = Math.cos(angle * scallops), sinPhase = Math.sin(angle * scallops);
    for (const point of this.icingOutlines[tier]) {
      const wave = point.cosWave * cosPhase + point.sinWave * sinPhase;
      const depth = 7 + 16 * Math.max(0, .5 + .5 * wave) ** 2.2;
      ctx.lineTo(point.x, point.y + depth * point.taper);
    }
    ctx.closePath();
    ctx.fillStyle = icing;
    ctx.fill();
    ctx.strokeStyle = '#f7e5c5a1';
    ctx.stroke();

  }

  drawTierTop({ r, top, bottom }) {
    const ctx = this.ctx;
    ctx.lineWidth = .8;
    const frosting = ctx.createLinearGradient(0, top - r * cakeTilt, 0, top + r * cakeTilt);
    frosting.addColorStop(0, '#65467d8f');
    frosting.addColorStop(.50, '#b496cbb3');
    frosting.addColorStop(1, '#e8d8f3df');
    ctx.beginPath();
    ctx.ellipse(0, top, r, r * cakeTilt, 0, 0, Math.PI * 2);
    ctx.fillStyle = frosting;
    ctx.fill();
    ctx.strokeStyle = '#f8e9cfd0';
    ctx.stroke();
    ctx.strokeStyle = '#e8c8907a';
    for (const offset of [7, 13]) {
      ctx.beginPath();
      ctx.ellipse(0, bottom - offset, r - .1, r * cakeTilt, 0, 0, Math.PI);
      ctx.stroke();
    }
  }

  drawCakeCandle() {
    const ctx = this.ctx;
    ctx.lineWidth = .8;
    const candle = ctx.createLinearGradient(-5, 0, 5, 0);
    candle.addColorStop(0, '#dbab68d0');
    candle.addColorStop(.45, '#f7e5c7e8');
    candle.addColorStop(1, '#faefdbc3');
    ctx.beginPath();
    ctx.moveTo(-5, -84);
    ctx.lineTo(-5, -142);
    ctx.quadraticCurveTo(0, -145, 5, -142);
    ctx.lineTo(5, -84);
    ctx.quadraticCurveTo(0, -80, -5, -84);
    ctx.fillStyle = candle;
    ctx.fill();
    ctx.strokeStyle = '#faefddc9';
    ctx.stroke();
    ctx.strokeStyle = '#9a733caa';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    for (let y = -132; y < -87; y += 10) {
      ctx.moveTo(-4.5, y + 4);
      ctx.lineTo(4.6, y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#4b3e2b';
    ctx.beginPath();
    ctx.moveTo(0, -142);
    ctx.lineTo(.7, -148);
    ctx.stroke();
  }

  drawWishWind(x, y, scale, elapsed) {
    if (elapsed < 0 || elapsed >= 1160) return;
    const ctx = this.ctx;
    const span = Math.min(this.width * .90, 350 * scale);
    for (let i = 0; i < 4; i++) {
      const age = (elapsed - i * 91) / 880;
      if (age <= 0 || age >= 1) continue;
      const head = x + span * blend(-.66, .85, smooth(age));
      const tail = head - span * (.30 + i * .035);
      const line = y + (9 + i * 26) * scale;
      const wave = (6 + i * 3) * scale;
      const ribbon = ctx.createLinearGradient(tail, line, head, line);
      ribbon.addColorStop(0, '#bfcfdf00');
      ribbon.addColorStop(.61, i % 2 ? '#a9c2dbe3' : '#f7e5c5ed');
      ribbon.addColorStop(1, '#eaf0f72c');
      ctx.globalAlpha = Math.sin(Math.PI * age) * (.88 - i * .13);
      ctx.strokeStyle = ribbon;
      ctx.lineWidth = Math.max(1, 1.25 * scale);
      ctx.beginPath();
      ctx.moveTo(tail, line + wave);
      ctx.bezierCurveTo(blend(tail, head, .37), line - wave, blend(tail, head, .76), line + wave * .55, head, line - wave * .44);
      ctx.stroke();
      ctx.fillStyle = i % 2 ? '#c0d4e8' : '#f7e4c3';
      for (let speck = 0; speck < 12; speck++) {
        const along = (speck + 1) / 13;
        const px = blend(tail, head, along);
        const py = line + Math.sin(along * 11 + age * 4 + i) * wave;
        ctx.fillRect(px, py, speck % 3 === 0 ? 1.7 : 1.1, speck % 3 === 0 ? 1.7 : 1.1);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawFlame(x, y, scale, glow, phase, elapsed) {
    const fade = smooth((elapsed - 495) / (candleOutAt - 495));
    const strength = 1 - fade;
    if (glow <= 0 || strength <= 0) return;
    const ctx = this.ctx, r = 15 * scale;
    const gust = smooth((elapsed - 245) / 185);
    const bend = r * gust * (1.48 + .31 * Math.sin((elapsed - 245) * .024)) * (1 - fade * .40);
    const flicker = 1 + Math.sin(phase * 12) * (.09 + gust * .11);
    const height = r * flicker * (1 - fade * .76);
    const width = r * (1 - fade * .68);
    const lightX = x + bend * .64;
    const lightY = y - height;
    const reach = r * (1.7 + 1.5 * strength);
    ctx.globalAlpha = strength * glow;
    if (this.flameGlow) ctx.drawImage(this.flameGlow, lightX - reach, lightY - reach, reach * 2, reach * 2);
    const flame = ctx.createLinearGradient(x, y, x + bend, y - height * 1.7);
    flame.addColorStop(0, '#e5c07f');
    flame.addColorStop(.55, '#f6e2c0');
    flame.addColorStop(1, '#faeed9');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(x, y + 1);
    ctx.bezierCurveTo(x - width * .8 + bend * .24, y - height * .30, x - width * .28 + bend * .64, y - height * 1.25, x + bend + width * .24, y - height * 1.77);
    ctx.bezierCurveTo(x + width * .16 + bend * .75, y - height * 1.02, x + width * .84 + bend * .19, y - height * .12, x, y + 1);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawWickSmoke(x, y, scale, elapsed) {
    const age = (elapsed - candleOutAt) / 790;
    if (age < 0 || age >= 1) return;
    const ctx = this.ctx;
    const length = smooth(age) * 63 * scale;
    const opacity = smooth(age * 8) * (1 - smooth((age - .52) / .48));
    ctx.strokeStyle = '#ced7e0';
    ctx.lineWidth = Math.max(1.1, 1.8 * scale);
    ctx.lineCap = 'round';
    ctx.globalAlpha = opacity * .65;
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const drift = length * t * (.63 + .36 * Math.sin(t * 7 - age * 6));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x + drift, y - length * t * .78);
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.globalAlpha = 1;
  }

  drawWishMeteor(originX, originY, scale, elapsed, scrollOffset) {
    const progress = limit((elapsed - wishMeteorAt) / wishFlightDuration);
    if (progress === 0 || progress === 1) return;
    const ctx = this.ctx;
    const range = Math.min(177 * scale, this.width - originX - 17);
    const rise = Math.min(111 * scale, originY - scrollOffset - 21);
    const position = amount => [
      originX + range * amount,
      originY - rise * Math.sin(amount * Math.PI * .67) + Math.sin(amount * Math.PI * 2) * 11 * scale
    ];
    const [x, y] = position(progress);
    const [trailX, trailY] = position(Math.max(0, progress - .31));
    const glow = smooth(progress * 18) * (1 - smooth((progress - .76) / .24));
    const tail = ctx.createLinearGradient(trailX, trailY, x, y);
    tail.addColorStop(0, '#f4d9ab00');
    tail.addColorStop(.62, '#e9c99289');
    tail.addColorStop(1, '#faedd8');
    ctx.strokeStyle = tail;
    ctx.lineWidth = Math.max(1.2, 1.5 * scale);
    ctx.globalAlpha = glow;
    ctx.beginPath();
    ctx.moveTo(trailX, trailY);
    for (let i = 1; i <= 12; i++) ctx.lineTo(...position(blend(Math.max(0, progress - .31), progress, i / 12)));
    ctx.stroke();
    const head = ctx.createRadialGradient(x, y, 0, x, y, 15 * scale);
    head.addColorStop(0, '#faefdc');
    head.addColorStop(.24, '#f5ddb3da');
    head.addColorStop(1, '#e1af6a00');
    ctx.fillStyle = head;
    ctx.fillRect(x - 15 * scale, y - 15 * scale, 30 * scale, 30 * scale);
    for (let i = 0; i < 16; i++) {
      const offset = i / 54;
      if (offset >= progress) break;
      const [px, py] = position(progress - offset);
      ctx.globalAlpha = glow * (1 - i / 17);
      ctx.fillStyle = i % 4 === 0 ? '#ccdbea' : '#f7e5c5';
      ctx.fillRect(px + Math.sin(i * 1.9) * 4 * scale, py + Math.cos(i * 2.3) * 6 * scale, i % 5 ? 1.25 : 2.2, i % 5 ? 1.25 : 2.2);
    }
    ctx.globalAlpha = 1;
  }

  drawRelight(x, y, scale, progress) {
    if (progress <= 0 || progress >= 1) return;
    const ctx = this.ctx;
    const openness = 1 - smooth(progress);
    for (let i = 0; i < 17; i++) {
      const angle = i * 2.39996 + progress * 2;
      const radius = (23 + i % 5 * 9) * openness * scale;
      const size = (i % 5 ? 1.05 : 2.35) * scale;
      ctx.fillStyle = i % 4 ? '#f4daae' : '#aec3d9';
      ctx.globalAlpha = Math.sin(progress * Math.PI) * (i % 3 ? .69 : 1);
      ctx.fillRect(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius * .76 - 8 * scale, size, size);
    }
    ctx.globalAlpha = 1;
  }
}

class NightCity {
  constructor(canvas) {
    this.canvas = canvas;
    this.ready = false;
    this.lit = new Set();
    this.allLit = false;
    this.progress = 0;
    this.buildings = [];
    this.frame = 0;
    this.layers = Array.from({ length: 3 }, () => document.createElement('canvas'));
    this.moon = document.createElement('canvas');
    this.skyStars = document.createElement('canvas');
    this.render = this.render.bind(this);
    this.canvas.append(this.moon, this.skyStars, ...this.layers);
  }

  *prepareSize() {
    this.ready = false;
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    const random = seeded(18507);
    this.rows = Array.from({ length: 3 }, (_, layer) => {
      const list = [];
      const buildingWidth = layer === 2 ? 73 : 46;
      const count = Math.max(6, Math.round(this.width / buildingWidth));
      const grid = this.width / count;
      // Jitter shared boundaries instead of shrinking every building in its slot.
      const edge = i => (i + .18 * Math.sin(i * 4.27 + layer * 2.3)) * grid + layer * 6;
      for (let i = -1; i <= count; i++) {
        const x = edge(i), width = edge(i + 1) - x + .85;
        const detail = random();
        const height = this.height * (.085 + random() * (layer === 2 ? .147 : layer === 1 ? .112 : .085));
        const columns = Math.max(2, Math.min(4, Math.floor(width / 17)));
        const floors = Math.max(2, Math.min(7, Math.floor(height / 18)));
        list.push({ x, detail, width, height, columns, floors, roof: Math.floor(random() * 4), hue: random(), key: i, windowSeed: random() });
      }
      return list;
    });
    this.buildings = this.rows[2];
    if (this.allLit) this.buildings.forEach(item => this.lit.add(item.key));
    if (!this.width || !this.height) return;
    this.rowHeight = Math.ceil(this.height * .30 + 34);
    yield;
    this.paintSky();
    for (let index = 0; index < this.layers.length; index++) {
      yield;
      this.paintRow(index);
    }
    this.foregroundDirty = false;
    this.ready = true;
    this.render();
  }

  paintRow(index) {
    if (!this.width || !this.height) return;
    const layer = this.layers[index];
    const ctx = layer.getContext('2d');
    layer.style.height = this.rowHeight / this.height * 100 + '%';
    layer.style.top = 'auto';
    layer.style.bottom = (2 - index) * 7.3 + '%';
    resizeCanvas(layer, ctx, this.width, this.rowHeight);
    ctx.clearRect(0, 0, this.width, this.rowHeight);
    for (const building of this.rows[index]) this.drawBuilding(ctx, building, this.rowHeight + 1, index);
  }

  base(layer) { return this.height * (1 + this.progress * .11 - (2 - layer) * .073); }

  paintSky() {
    const w = this.width, h = this.height;
    if (!w || !h) return;
    const moonR = Math.min(w * .072, h * .1, 68);
    this.moonSize = Math.ceil(moonR * 8);
    const center = this.moonSize / 2;
    Object.assign(this.moon.style, { width: this.moonSize + 'px', height: this.moonSize + 'px',
      left: '77%', top: '37%', marginLeft: -center + 'px', marginTop: -center + 'px' });
    const ctx = this.moon.getContext('2d');
    resizeCanvas(this.moon, ctx, this.moonSize, this.moonSize);
    ctx.clearRect(0, 0, this.moonSize, this.moonSize);
    const light = ctx.createRadialGradient(center, center, moonR * .4, center, center, moonR * 3.6);
    light.addColorStop(0, '#edd4a98c');
    light.addColorStop(.3, '#e7c4894e');
    light.addColorStop(1, '#e7c48900');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, this.moonSize, this.moonSize);
    const moon = ctx.createLinearGradient(center, center - moonR, center, center + moonR);
    moon.addColorStop(0, '#f8e7ca');
    moon.addColorStop(1, '#e5c182');
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(center, center, moonR, 0, Math.PI * 2);
    ctx.fill();

    this.starsHeight = Math.ceil(h * .72 + 2);
    this.skyStars.style.height = this.starsHeight / h * 100 + '%';
    const stars = this.skyStars.getContext('2d');
    resizeCanvas(this.skyStars, stars, w, this.starsHeight);
    stars.clearRect(0, 0, w, this.starsHeight);
    stars.fillStyle = '#f6e3c1';
    const random = seeded(34);
    for (let i = 0; i < 58; i++) {
      stars.globalAlpha = .23 + random() * .47;
      const size = i % 7 === 0 ? 2 : 1;
      stars.fillRect(random() * w, random() * h * .72, size, size);
    }
    stars.globalAlpha = 1;
  }

  draw(progress) {
    this.progress = progress;
    if (!this.ready) return;
    // Scrolling already runs inside updateScenes' RAF. Only lighting needs a paint.
    if (this.foregroundDirty && !this.frame) this.frame = requestAnimationFrame(this.render);
    this.positionLayers();
  }

  positionLayers() {
    const offset = this.progress * this.height;
    this.moon.style.transform = `translate3d(0,${offset * .29}px,0)`;
    this.skyStars.style.transform = `translate3d(0,${this.progress * 24}px,0)`;
    const shift = `translate3d(0,${offset * .11}px,0)`;
    for (const layer of this.layers) layer.style.transform = shift;
  }

  render() {
    this.frame = 0;
    if (!this.ready) return;
    if (this.foregroundDirty) {
      this.paintRow(2);
      this.foregroundDirty = false;
    }
    this.positionLayers();
  }

  drawBuilding(ctx, building, bottom, layer) {
    const { x, width, height, roof, hue, columns, floors } = building;
    const top = bottom - height;
    const end = x + width;
    const ridge = top - Math.min(width * .24, 21);
    const isLit = layer === 2 && this.lit.has(building.key);
    ctx.fillStyle = layer === 0 ? '#372943' : layer === 1 ? '#281b34' : hue > .5 ? '#1e1327' : '#21152c';
    ctx.beginPath();
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, top);
    if (roof === 1) ctx.lineTo(x + width * .52, ridge);
    if (roof === 2) { ctx.lineTo(x + width * .16, ridge); ctx.lineTo(x + width * .82, ridge); }
    if (roof === 3) { ctx.lineTo(x + width * .15, top); ctx.lineTo(x + width * .15, ridge); ctx.lineTo(x + width * .7, ridge); ctx.lineTo(x + width * .7, top); }
    ctx.lineTo(end, top);
    ctx.lineTo(end, bottom);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = layer === 2 ? '#9ba8b628' : '#abb5c01b';
    ctx.stroke();

    // Setbacks and rooftop fixtures stay within the existing silhouette palette.
    if (roof === 0 && building.detail > .36) {
      ctx.fillRect(x + width * .22, top - 6, width * .43, 7);
      if (building.detail > .72) ctx.fillRect(x + width * .53, top - 16, 1.4, 11);
    }
    const windowW = Math.min(6 + layer * 2, width / (columns * 2.05));
    const windowH = Math.min(7 + layer * 2.5, height / (floors * 1.9));
    for (let floor = 0; floor < floors; floor++) {
      for (let col = 0; col < columns; col++) {
        if (layer < 2 && (floor * 3 + col + building.key) % 7 === 0) continue;
        const wx = x + (col + .5) * width / columns - windowW / 2;
        const wy = top + (floor + .7) * height / (floors + .5);
        const warm = (floor * 7 + col * 3 + Math.floor(building.windowSeed * 50)) % 5;
        ctx.fillStyle = isLit ? (warm < 2 ? '#f7e4c4' : '#eacc97') : warm === 0 ? (layer ? '#e3bb7770' : '#e3bb7755') : (layer ? '#94a4b539' : '#94a4b522');
        if (isLit) {
          ctx.shadowBlur = 9;
          ctx.shadowColor = '#e4be7db3';
        }
        ctx.fillRect(wx, wy, windowW, windowH);
        ctx.shadowBlur = 0;
        if (isLit && warm === 1) {
          ctx.fillStyle = '#b57670';
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx + windowW * .47, wy);
          ctx.lineTo(wx + windowW * .21, wy + windowH);
          ctx.lineTo(wx, wy + windowH);
          ctx.fill();
        } else if (isLit && warm === 3) {
          ctx.fillStyle = '#b97562';
          ctx.fillRect(wx + windowW * .5, wy, 1, windowH);
        }
      }
    }
  }

  lightAt(x, y) {
    const bottom = this.base(2);
    const match = this.buildings.find(item => x >= item.x && x <= item.x + item.width && y >= bottom - item.height - 12 && y <= bottom);
    if (!match || this.lit.has(match.key)) return false;
    this.lit.add(match.key);
    this.foregroundDirty = true;
    this.draw(this.progress);
    return true;
  }

  lightAll() {
    this.allLit = true;
    this.buildings.forEach(item => this.lit.add(item.key));
    this.foregroundDirty = true;
    this.draw(this.progress);
  }
}

const fireworkPalettes = [
  ['#e9ca94', '#f6e0ba', '#fbf1e0'],
  ['#9fc1e3', '#bad4ee', '#f1f6fc'],
  ['#b695d4', '#d8c0ed', '#f5eafc'],
  ['#91b5da', '#c3daf0', '#f7e5c6'],
  ['#e6aa9a', '#edc4ba', '#fae6d5']
];

const fireworkProfiles = {
  bloom:   { count: 62, life: 1400, tail: .075, fall: .33, fade: 1.3 },
  ring:    { count: 53, life: 1550, tail: .047, fall: .23, fade: 1.15 },
  willow:  { count: 44, life: 2240, tail: .15,  fall: .95, fade: 1.2 },
  crackle: { count: 52, life: 1780, tail: .062, fall: .41, fade: 1.45 }
};

const fireworkCues = [
  [0,    .23, .36, 'bloom', 0], [135,  .74, .32, 'ring', 1],    [410,  .49, .22, 'willow', 2],
  [780,  .17, .48, 'bloom', 3], [930,  .83, .43, 'bloom', 4],   [1220, .50, .39, 'crackle', 4],
  [1530, .31, .25, 'ring', 3],  [1730, .70, .20, 'willow', 2],  [1930, .16, .35, 'bloom', 0],
  [2120, .86, .27, 'bloom', 1], [2390, .51, .26, 'ring', 1],    [2530, .30, .46, 'crackle', 0],
  [2640, .72, .44, 'crackle', 3], [3010, .44, .32, 'bloom', 4], [3320, .22, .27, 'willow', 2],
  [3490, .80, .24, 'willow', 2], [3800, .52, .19, 'bloom', 1],  [4030, .16, .47, 'ring', 3],
  [4110, .85, .45, 'ring', 4],  [4430, .24, .29, 'bloom', 0],   [4480, .76, .28, 'bloom', 1],
  [4620, .50, .32, 'crackle', 4], [4800, .36, .19, 'willow', 2], [4830, .65, .18, 'willow', 2],
  [5120, .47, .15, 'ring', 1],   [5210, .28, .42, 'crackle', 3], [5270, .72, .41, 'crackle', 0]
];

class FireworkShow {
  constructor(canvas, onFinish) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onFinish = onFinish;
    this.busy = false;
    this.frame = 0;
    this.run = this.run.bind(this);
  }

  resize() {
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    if (this.ctx) resizeCanvas(this.canvas, this.ctx, this.width, this.height);
  }

  launch() {
    if (this.busy) return;
    if (!this.ctx) { this.onFinish(true); return; }
    this.resize();
    this.started = performance.now();
    const random = seeded(Math.floor(this.started));
    const density = this.width < 660 ? .56 : 1;
    this.bursts = fireworkCues.map(([delay, x, y, style, palette]) => {
      const profile = fireworkProfiles[style];
      const colors = fireworkPalettes[palette];
      const count = Math.floor(profile.count * density);
      const phase = random() * Math.PI * 2;
      const tilt = (random() - .5) * .8;
      const cosine = Math.cos(tilt), sine = Math.sin(tilt);
      const ring = style === 'ring';
      const rays = Array.from({ length: count }, (_, index) => {
        const angle = phase + index / count * Math.PI * 2 + (ring ? 0 : random() * .15);
        const speed = ring ? .94 + random() * .08 : .38 + random() ** .55 * .67;
        const across = Math.cos(angle) * speed;
        const down = Math.sin(angle) * speed * (ring ? .72 : 1);
        return {
          x: across * cosine - down * sine,
          y: across * sine + down * cosine,
          brightness: .66 + random() * .34,
          twinkle: index % 4 === 0 ? 14 + random() * 14 : 0
        };
      });
      const crackles = style === 'crackle' ? rays.filter((_, index) => index % (density < 1 ? 6 : 9) === 0).map(ray => ({
        ray, at: .32 + random() * .25, phase: random() * Math.PI * 2
      })) : [];
      const rayGroups = colors.map((_, color) => rays.filter((_, index) => index % colors.length === color));
      return { delay, x, y, colors, profile, rayGroups, crackles, rise: 480 + random() * 165, drift: (random() - .5) * .125, size: .78 + random() * .33 };
    });
    this.duration = Math.max(...this.bursts.map(burst => burst.delay + burst.rise + burst.profile.life)) + 90;
    this.busy = true;
    this.frame = requestAnimationFrame(this.run);
  }

  drawRocket(burst, progress, x, y) {
    const ctx = this.ctx;
    const rise = 1 - (1 - progress) ** 1.36;
    const trailRise = 1 - (1 - Math.max(0, progress - .105)) ** 1.36;
    const drift = burst.drift * this.width;
    const floor = this.height * .93;
    const headX = x + drift * (1 - rise);
    const headY = blend(floor, y, rise);
    const tailX = x + drift * (1 - trailRise);
    const tailY = blend(floor, y, trailRise) + 5;
    const tail = ctx.createLinearGradient(headX, headY, tailX, tailY);
    tail.addColorStop(0, burst.colors[2]);
    tail.addColorStop(.24, burst.colors[0]);
    tail.addColorStop(1, '#f3d8aa00');
    ctx.globalAlpha = .92;
    ctx.strokeStyle = tail;
    ctx.lineWidth = this.width < 660 ? 1.9 : 2.45;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(headX, headY);
    ctx.stroke();
    ctx.fillStyle = burst.colors[2];
    ctx.fillRect(headX - 1.3, headY - 1.3, 2.6, 2.6);
  }

  drawBurst(burst, age, x, y) {
    const ctx = this.ctx;
    const { profile, rayGroups, colors, crackles } = burst;
    const radius = Math.min(this.width * .198, this.height * .255, 216, x * 1.08, (this.width - x) * 1.08, y * 1.25) * burst.size;
    const past = Math.max(0, age - profile.tail);
    const distance = radius * (1 - (1 - age) ** 2.28);
    const previous = radius * (1 - (1 - past) ** 2.28);
    const fall = age * age * radius * profile.fall;
    const oldFall = past * past * radius * profile.fall;
    const opacity = (1 - age) ** profile.fade;
    const compact = this.width < 660;

    if (age < .16) {
      const glowRadius = Math.max(1, radius * (.09 + age * 1.2));
      const glow = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
      glow.addColorStop(0, colors[2]);
      glow.addColorStop(.36, colors[0]);
      glow.addColorStop(1, '#f5ddb300');
      ctx.globalAlpha = .54 * (1 - age / .16);
      ctx.fillStyle = glow;
      ctx.fillRect(x - glowRadius, y - glowRadius, glowRadius * 2, glowRadius * 2);
    }

    ctx.lineWidth = compact ? 1.05 : 1.35;
    for (const [index, rays] of rayGroups.entries()) {
      ctx.globalAlpha = opacity * .78;
      ctx.strokeStyle = colors[index];
      ctx.beginPath();
      for (const ray of rays) {
        ctx.moveTo(x + ray.x * previous, y + ray.y * previous + oldFall);
        ctx.lineTo(x + ray.x * distance, y + ray.y * distance + fall);
      }
      ctx.stroke();
      if (age < .77) {
        ctx.fillStyle = colors[index];
        for (const ray of rays) {
          const px = x + ray.x * distance, py = y + ray.y * distance + fall;
          const twinkle = ray.twinkle ? .79 + .21 * Math.cos(age * ray.twinkle * Math.PI) : 1;
          ctx.globalAlpha = opacity * ray.brightness * twinkle;
          const dot = ray.twinkle && twinkle > .92 ? 2.2 : 1.55;
          ctx.fillRect(px - dot * .5, py - dot * .5, dot, dot);
        }
      }
    }

    for (const pocket of crackles) {
      const local = (age - pocket.at) / .25;
      if (local < 0 || local >= 1) continue;
      const reach = radius * (1 - (1 - pocket.at) ** 2.28);
      const sx = x + pocket.ray.x * reach;
      const sy = y + pocket.ray.y * reach + pocket.at ** 2 * radius * profile.fall;
      const spread = radius * .22 * (1 - (1 - local) ** 1.7);
      ctx.fillStyle = colors[2];
      ctx.globalAlpha = .88 * (1 - local);
      for (let index = 0; index < 6; index++) {
        const angle = pocket.phase + index * Math.PI / 3;
        const px = sx + Math.cos(angle) * spread, py = sy + Math.sin(angle) * spread + local * local * 12;
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }
    }
  }

  run(now) {
    this.frame = 0;
    const ctx = this.ctx;
    const elapsed = now - this.started;
    if (elapsed >= this.duration) { this.finish(true); return; }
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.globalCompositeOperation = 'lighter';
    for (const burst of this.bursts) {
      const t = elapsed - burst.delay;
      if (t < 0 || t >= burst.rise + burst.profile.life) continue;
      const x = burst.x * this.width, y = burst.y * this.height;
      if (t < burst.rise) {
        this.drawRocket(burst, t / burst.rise, x, y);
      } else {
        this.drawBurst(burst, (t - burst.rise) / burst.profile.life, x, y);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.frame = requestAnimationFrame(this.run);
  }

  finish(completed) {
    if (!this.busy) return;
    this.busy = false;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.bursts = [];
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.onFinish(completed);
  }
}

// Run the critical opening before configuration and the later scene scripts execute.
const birthdayCake = (() => {
  const byId = id => document.getElementById(id);
  const intro = byId('intro');
  const hero = byId('birthday');
  const introControls = [byId('main'), document.querySelector('.masthead'), document.querySelector('.scene-nav')];
  const cake = new CakeShow(byId('cake-canvas'), byId('cake-stage'));
  let introLayerTimer;
  let introInputLocked = false;
  const keepIntroPosition = () => {
    if (window.scrollY) window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const stopIntroScroll = event => {
    if (!event.ctrlKey && (event.touches?.length ?? 1) === 1) event.preventDefault();
  };
  const introScrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
  function setIntroInputLocked(locked) {
    if (introInputLocked === locked) return;
    introInputLocked = locked;
    if (locked) {
      window.addEventListener('wheel', stopIntroScroll, { passive: false });
      window.addEventListener('scroll', keepIntroPosition, { passive: true });
      intro.addEventListener('touchmove', stopIntroScroll, { passive: false });
      keepIntroPosition();
    } else {
      window.removeEventListener('wheel', stopIntroScroll);
      window.removeEventListener('scroll', keepIntroPosition);
      intro.removeEventListener('touchmove', stopIntroScroll);
    }
  }
  window.addEventListener('keydown', event => {
    if (introInputLocked && (introScrollKeys.has(event.key) ||
        (event.code === 'Space' && !event.target.closest('button')))) event.preventDefault();
  });
  function endIntro() {
    setIntroInputLocked(false);
    introControls.forEach(item => { item.inert = false; });
    if (intro.contains(document.activeElement)) byId('birthday-title').focus({ preventScroll: true });
    birthdayOpening.release(false);
    introLayerTimer = setTimeout(() => document.body.classList.remove('intro-layered'), 900);
  }

  function recoverIntro() {
    cake.mode = 'cake';
    cake.visualFailed = true;
    cake.canvas.hidden = true;
    cake.particleRenderer?.disable();
    endIntro();
  }

  function startIntro(restart = true) {
    clearTimeout(introLayerTimer);
    if (restart) birthdayOpening.start();
    document.body.classList.add('intro-layered');
    setIntroInputLocked(true);
    introControls.forEach(item => { item.inert = true; });
    byId('skip-intro').focus({ preventScroll: true });
    birthdayOpening.attach(() => cake.reveal(), recoverIntro);
    cake.canvas.hidden = false;
    hero.classList.toggle('hero-no-canvas', !cake.ctx);
    try { cake.startIntro(() => intro.classList.add('is-opening'), endIntro); }
    catch (error) { cake.failOpeningVisual(error); }
  }

  hero.classList.toggle('hero-no-canvas', !cake.ctx);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cake.wake(); });
  if (birthdayOpening.active) startIntro(false);
  return { show: cake, start: startIntro };
})();
