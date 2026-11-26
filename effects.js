const limit = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const blend = (from, to, amount) => from + (to - from) * amount;
const smooth = t => { const x = limit(t); return x * x * (3 - 2 * x); };
const touchCanvas = matchMedia('(pointer: coarse)').matches;

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function resizeCanvas(canvas, ctx, width, height) {
  const dpr = Math.min(devicePixelRatio || 1, touchCanvas ? 1.25 : 1.65);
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
    ctx.fillStyle = i % 5 === 0 ? '#ffd6a4' : '#e0cdfc';
    ctx.fillRect(x, y, size, size);
  }
  ctx.globalAlpha = 1;
}

const cakeTiers = [
  { r: 126, top: 43, bottom: 101 },
  { r: 94, top: -24, bottom: 42 },
  { r: 65, top: -78, bottom: -25 }
];
const cakeColors = ['#8056be', '#a17ce8', '#c7a1ff', '#f2c2ff', '#ffe4bd', '#fff1d9'];
const countdownDuration = 5000;
const digitTravelDuration = 510;
const cakeTravelDuration = 1550;
const candleOutAt = 940;
const wishMeteorAt = 1190;
const wishDuration = wishMeteorAt + 830;

function cakePoints(count) {
  const random = seeded(4513);
  const points = [];
  const add = (angle, radius, y, color, size = 1) => points.push({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, y, color, size });
  for (const [index, tier] of cakeTiers.entries()) {
    const { r, top, bottom } = tier;
    for (let line = 0; line < 4; line++) {
      for (let i = 0; i < 61; i++) {
        const angle = (i / 61 + line * .005) * Math.PI * 2;
        const y = blend(top, bottom, line / 3) + (line === 1 ? 6 * Math.cos(10 * angle) : 0);
        add(angle, r + (line === 1 ? 2 : 0), y, line === 1 ? 4 : line === 0 ? 3 : 1, line === 1 ? 1.65 : 1.12);
      }
    }
    const density = index === 0 ? 180 : 128;
    for (let i = 0; i < density; i++) {
      add(random() * Math.PI * 2, r - random() * 6, blend(top, bottom, random()), random() > .65 ? 3 : 1, .55 + random() * .85);
    }
    for (let i = 0; i < 42; i++) {
      add(random() * Math.PI * 2, Math.sqrt(random()) * r, top, i % 3 === 0 ? 4 : 2, .6 + random() * 1.1);
    }
  }
  for (let i = 0; i < 156; i++) {
    add(i / 156 * Math.PI * 2, 145 + (i % 3) * 1.4, 107, i % 5 === 0 ? 4 : 2, .8 + random() * .85);
  }
  while (points.length < count) {
    const y = -143 + random() * 64;
    add(random() * Math.PI * 2, 1.8 + random() * 3, y, y % 8 > -3 ? 5 : 3, 1.3);
  }
  return points.slice(0, count).sort((a, b) => a.y - b.y || a.x - b.x);
}

class CakeShow {
  constructor(canvas, stage) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.stage = stage;
    this.number = document.querySelector('#intro-number');
    this.points = cakePoints(1560);
    this.count = this.points.length;
    this.colorPasses = cakeColors.map(() => []);
    this.particleX = new Float32Array(this.count);
    this.particleY = new Float32Array(this.count);
    const random = seeded(27348);
    this.paths = this.points.map((_, index) => ({
      x: random() * 2 - 1,
      y: random() * 2 - 1,
      delay: random() * .25,
      changeColor: .37 + random() * .35,
      color: index % 11 === 0 ? 4 : index % 4 === 0 ? 2 : 3
    }));
    this.digits = new Map();
    this.mode = 'cake';
    this.frame = 0;
    this.visible = true;
    this.wishStartedAt = null;
    this.nextFrame = this.nextFrame.bind(this);
    this.resize();
  }

  resize() {
    const oldWidth = this.width, oldHeight = this.height;
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    if (this.mode === 'morph' && oldWidth && oldHeight) {
      for (let i = 0; i < this.count; i++) {
        this.startX[i] *= this.width / oldWidth;
        this.startY[i] *= this.height / oldHeight;
      }
    }
    if (this.mode !== 'morph') this.stride = this.width < 680 ? 2 : 1;
    if (this.ctx) resizeCanvas(this.canvas, this.ctx, this.width, this.height);
    this.digits.clear();
    if (this.mode === 'countdown') {
      this.paintedNumber = false;
      this.digitFrame = -1;
    }
    this.wake();
  }

  digit(number) {
    if (this.digits.has(number)) return this.digits.get(number);
    const sample = document.createElement('canvas');
    sample.width = 180;
    sample.height = 220;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    ctx.font = '200px Georgia';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), 90, 111);
    const { data } = ctx.getImageData(0, 0, 180, 220);
    const locations = [];
    const size = Math.min(this.width, this.height) * .00245;
    for (let y = 6; y < 215; y += 2) {
      for (let x = 5; x < 175; x += 2) {
        if (data[(y * 180 + x) * 4 + 3] > 150) locations.push([x - 90, y - 109]);
      }
    }
    const random = seeded(number * 279);
    const position = Array.from({ length: this.count }, (_, i) => {
      const [x, y] = locations[Math.min(locations.length - 1, Math.floor(i * locations.length / this.count))] || [0, 0];
      return [this.width * .5 + (x + random() * 1.6) * size, this.height * .492 + (y + random() * 1.6) * size];
    });
    this.digits.set(number, position);
    return position;
  }

  startIntro(onTravel, onReveal) {
    this.mode = 'countdown';
    this.onTravel = onTravel;
    this.onReveal = onReveal;
    this.started = performance.now();
    this.displayed = 5;
    this.digitFrame = -1;
    this.stride = this.width < 680 ? 2 : 1;
    this.paintedNumber = false;
    this.number.textContent = '5';
    this.drawNumber(0);
    this.wake();
  }

  reveal(now = performance.now()) {
    if (this.mode !== 'countdown') return;
    if (this.ctx && !this.paintedNumber) this.drawNumber(0);
    this.startX = this.particleX.slice();
    this.startY = this.particleY.slice();
    this.mode = 'morph';
    this.opened = now;
    this.onTravel();
    this.wake();
  }

  wish(onComplete) {
    if (this.wishStartedAt !== null) return false;
    const now = performance.now();
    // The wish button arrives during the opening transition. Give the candle time to form first.
    this.wishStartedAt = this.mode === 'morph' ? Math.max(now, this.opened + cakeTravelDuration) : now;
    setTimeout(onComplete, this.wishStartedAt - now + wishDuration);
    this.wake();
    return true;
  }

  wake() {
    if (this.frame || document.hidden) return;
    const needsIntro = this.mode !== 'cake';
    if (this.visible || needsIntro) this.frame = requestAnimationFrame(this.nextFrame);
  }

  nextFrame(now) {
    this.frame = 0;
    if (!this.visible && this.mode === 'cake') {
      this.ctx?.clearRect(0, 0, this.width, this.height);
      return;
    }

    if (this.mode === 'countdown') {
      const elapsed = Math.max(0, now - this.started);
      this.displayed = Math.max(1, 5 - Math.floor(elapsed / 1000));
      const digitLabel = String(this.displayed);
      if (this.number.textContent !== digitLabel) this.number.textContent = digitLabel;
      const fraction = elapsed >= countdownDuration ? 1 : limit((elapsed % 1000) / digitTravelDuration);
      if (this.digitFrame !== fraction || this.paintedDigit !== this.displayed || !this.paintedNumber) this.drawNumber(fraction);
      if (this.ctx && fraction === 1 && this.displayed > 1 && !this.digits.has(this.displayed - 1)) this.digit(this.displayed - 1);
      if (elapsed >= countdownDuration) this.reveal(now);
    }
    if (this.mode !== 'countdown') {
      const progress = this.mode === 'morph' ? limit((now - this.opened) / cakeTravelDuration) : 1;
      this.drawCake(now, progress);
      if (this.mode === 'morph' && progress >= .62 && this.onReveal) {
        const reveal = this.onReveal;
        this.onReveal = null;
        reveal();
      }
      if (progress === 1) {
        this.mode = 'cake';
        this.startX = this.startY = null;
      }
    }

    if (this.mode !== 'cake' || this.visible) this.wake();
  }

  drawNumber(fraction) {
    this.digitFrame = fraction;
    this.paintedDigit = this.displayed;
    this.paintedNumber = true;
    if (!this.ctx) return;
    const ctx = this.ctx;
    const digit = this.displayed;
    const target = this.digit(digit);
    const previous = digit < 5 ? this.digit(digit + 1) : null;
    const spread = Math.min(this.width, this.height);
    const passes = this.colorPasses;
    for (const group of passes) group.length = 0;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.beginPath();
    for (let i = 0; i < this.count; i += this.stride) {
      const path = this.paths[i];
      const [x, y] = target[i];
      const x0 = previous ? previous[i][0] : x + path.x * spread * .14;
      const y0 = previous ? previous[i][1] : y + path.y * spread * .12;
      const amount = smooth((fraction - path.delay) / (1 - path.delay));
      const arc = Math.sin(Math.PI * amount) * spread * .085;
      const px = blend(x0, x, amount) + path.x * arc;
      const py = blend(y0, y, amount) + path.y * arc;
      this.particleX[i] = px;
      this.particleY[i] = py;
      const size = this.digitSize(i);
      passes[path.color].push(px, py, size);
      if (i % 14 === 0 && arc > 1) {
        ctx.moveTo(px + (x0 - px) * .19, py + (y0 - py) * .19);
        ctx.lineTo(px, py);
      }
    }
    this.paintTrails();
    this.paintDots();
  }

  digitSize(index) { return (index % 11 === 0 ? 2.25 : 1.45) * (this.stride === 2 ? 1.17 : 1); }

  drawCake(now, progress) {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.width, this.height);
    const bounds = this.stage.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= this.height) return;
    const cx = bounds.left + bounds.width * .5;
    const cy = bounds.top + bounds.height * .55;
    const scale = Math.min(bounds.width / 342, bounds.height / 330);
    const phase = now / 1000;
    const glow = smooth((progress - .60) / .40);
    const angle = phase * .145;
    const bob = Math.sin(phase * 1.15) * 3 * scale;
    const yCenter = cy + bob;
    const inTransit = progress < 1;

    if (glow > 0) {
      ctx.save();
      ctx.translate(cx, yCenter);
      ctx.scale(scale, scale);
      this.drawWire(glow, phase);
      ctx.restore();
    }

    const cos = Math.cos(angle), sin = Math.sin(angle);
    const spread = Math.min(this.width, this.height);
    const passes = this.colorPasses;
    for (const group of passes) group.length = 0;
    ctx.beginPath();
    for (let i = 0; i < this.count; i += this.stride) {
      const p = this.points[i];
      const rx = p.x * cos + p.z * sin, rz = -p.x * sin + p.z * cos;
      const goalX = cx + rx * scale, goalY = yCenter + (p.y + rz * .267) * scale;
      let shade = rz < 0 && p.y > -77 ? Math.min(p.color, 2) : p.color;
      let x = goalX, y = goalY, size = Math.max(1.05, p.size * Math.min(scale, 1.75));
      if (inTransit) {
        const path = this.paths[i];
        const mix = smooth((progress - path.delay * .6) / (1 - path.delay * .6));
        const arc = Math.sin(Math.PI * mix);
        const fromX = this.startX[i], fromY = this.startY[i];
        x = blend(fromX, goalX, mix) + arc * path.x * spread * .15;
        y = blend(fromY, goalY, mix) + arc * (path.y * .15 - .065) * spread;
        size = blend(this.digitSize(i), size, mix);
        if (progress < path.changeColor) shade = path.color;
        if (i % 14 === 0 && arc > .07) {
          ctx.moveTo(x + (fromX - x) * .13, y + (fromY - y) * .13);
          ctx.lineTo(x, y);
        }
      }
      passes[shade].push(x, y, size);
    }
    if (inTransit) this.paintTrails();
    this.paintDots();
    const wickY = yCenter - 148 * scale;
    const wishElapsed = this.wishStartedAt === null ? -1 : now - this.wishStartedAt;
    this.drawWishWind(cx, wickY, scale, wishElapsed);
    this.drawFlame(cx, wickY, scale, smooth((progress - .79) / .21), phase, wishElapsed);
    this.drawWickSmoke(cx, wickY, scale, wishElapsed);
    this.drawWishMeteor(wishElapsed);
  }

  paintTrails() {
    const ctx = this.ctx;
    ctx.globalAlpha = .29;
    ctx.strokeStyle = '#e5b5ff';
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
      for (let i = 0; i < points.length; i += 3) ctx.rect(points[i], points[i + 1], points[i + 2], points[i + 2]);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawWire(glow, phase) {
    const ctx = this.ctx;
    ctx.globalAlpha = glow;
    const bottomGlow = ctx.createRadialGradient(0, 108, 3, 0, 108, 143);
    bottomGlow.addColorStop(0, '#b273f764');
    bottomGlow.addColorStop(.54, '#9c69e83b');
    bottomGlow.addColorStop(1, '#3b155d00');
    ctx.save();
    ctx.translate(0, 118);
    ctx.scale(1, .36);
    ctx.translate(0, -108);
    ctx.fillStyle = bottomGlow;
    ctx.fillRect(-154, -38, 308, 294);
    ctx.restore();

    const ellipse = (r, y) => ctx.ellipse(0, y, r, r * .267, 0, 0, Math.PI * 2);
    for (const { r, top, bottom } of cakeTiers) {
      const body = ctx.createLinearGradient(-r, 0, r, 0);
      body.addColorStop(0, '#8e43f018');
      body.addColorStop(.34, '#ac72ff57');
      body.addColorStop(.66, '#de93ff39');
      body.addColorStop(1, '#c77dca13');
      ctx.beginPath();
      ctx.moveTo(-r, top);
      ctx.lineTo(-r, bottom);
      ctx.ellipse(0, bottom, r, r * .267, 0, Math.PI, 0, true);
      ctx.lineTo(r, top);
      ctx.ellipse(0, top, r, r * .267, 0, 0, Math.PI, true);
      ctx.closePath();
      ctx.fillStyle = body;
      ctx.fill();
      ctx.fillStyle = '#b284ef2e';
      ctx.strokeStyle = '#dcc0ff8a';
      ctx.lineWidth = .75;
      ctx.beginPath();
      ellipse(r, top);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#d190fa58';
      ctx.beginPath();
      ellipse(r, bottom);
      ctx.stroke();
      for (const near of [false, true]) {
        ctx.beginPath();
        for (let line = 0; line < 11; line++) {
          const a = phase * .145 + line * Math.PI * 2 / 11;
          const offset = Math.sin(a) * r * .267;
          if ((offset > 0) !== near) continue;
          const px = Math.cos(a) * r;
          ctx.moveTo(px, top + offset);
          ctx.lineTo(px, bottom + offset);
        }
        ctx.strokeStyle = near ? '#e1aaff39' : '#e1aaff12';
        ctx.stroke();
      }
    }
    for (const r of [144, 150, 156]) {
      ctx.strokeStyle = r === 150 ? '#e9b7fb93' : '#d67efa55';
      ctx.beginPath();
      ellipse(r, 111);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawWishWind(x, y, scale, elapsed) {
    if (elapsed < 0 || elapsed >= 1060) return;
    const ctx = this.ctx;
    const span = Math.min(this.width * .90, 350 * scale);
    for (let i = 0; i < 3; i++) {
      const age = (elapsed - i * 115) / 820;
      if (age <= 0 || age >= 1) continue;
      const head = x + span * blend(-.66, .85, smooth(age));
      const tail = head - span * (.30 + i * .035);
      const line = y + (9 + i * 26) * scale;
      const wave = (6 + i * 3) * scale;
      const ribbon = ctx.createLinearGradient(tail, line, head, line);
      ribbon.addColorStop(0, '#c4afff00');
      ribbon.addColorStop(.69, i === 0 ? '#dcccffdf' : '#d8b6ffd6');
      ribbon.addColorStop(1, '#f4e1ff16');
      ctx.globalAlpha = Math.sin(Math.PI * age) * (.78 - i * .14);
      ctx.strokeStyle = ribbon;
      ctx.lineWidth = Math.max(1, 1.25 * scale);
      ctx.beginPath();
      ctx.moveTo(tail, line + wave);
      ctx.bezierCurveTo(blend(tail, head, .37), line - wave, blend(tail, head, .76), line + wave * .55, head, line - wave * .44);
      ctx.stroke();
      ctx.fillStyle = '#f0dcff';
      for (let speck = 0; speck < 8; speck++) {
        const along = (speck + 1) / 9;
        const px = blend(tail, head, along);
        const py = line + Math.sin(along * 11 + age * 4 + i) * wave;
        ctx.fillRect(px, py, speck % 3 === 0 ? 1.7 : 1.1, speck % 3 === 0 ? 1.7 : 1.1);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawFlame(x, y, scale, glow, phase, elapsed) {
    const fade = smooth((elapsed - 555) / (candleOutAt - 555));
    const strength = 1 - fade;
    if (glow <= 0 || strength <= 0) return;
    const ctx = this.ctx, r = 15 * scale;
    const gust = smooth((elapsed - 245) / 185);
    const bend = r * gust * (1.25 + .27 * Math.sin((elapsed - 245) * .024)) * (1 - fade * .40);
    const flicker = 1 + Math.sin(phase * 12) * (.09 + gust * .11);
    const height = r * flicker * (1 - fade * .76);
    const width = r * (1 - fade * .68);
    const lightX = x + bend * .64;
    const lightY = y - height;
    const reach = r * (1.7 + 1.5 * strength);
    ctx.globalAlpha = strength * glow;
    const light = ctx.createRadialGradient(lightX, lightY, 0, lightX, lightY, reach);
    light.addColorStop(0, '#ffce8ecb');
    light.addColorStop(.34, '#fc9c936e');
    light.addColorStop(1, '#f8a8c200');
    ctx.fillStyle = light;
    ctx.fillRect(lightX - reach, lightY - reach, reach * 2, reach * 2);
    const flame = ctx.createLinearGradient(x, y, x + bend, y - height * 1.7);
    flame.addColorStop(0, '#ffaa65');
    flame.addColorStop(.55, '#fff0b7');
    flame.addColorStop(1, '#fff8d4');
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
    ctx.strokeStyle = '#e5d5ff';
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

  drawWishMeteor(elapsed) {
    const progress = limit((elapsed - wishMeteorAt) / 830);
    if (progress === 0 || progress === 1) return;
    const ctx = this.ctx;
    const x = this.width * blend(.22, .95, progress);
    const y = this.height * blend(.18, .56, progress);
    const glow = Math.sin(progress * Math.PI);
    ctx.globalAlpha = glow;
    const tail = ctx.createLinearGradient(x - 113, y - 57, x, y);
    tail.addColorStop(0, '#f7c6ff00');
    tail.addColorStop(1, '#ffe3aa');
    ctx.strokeStyle = tail;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - 113, y - 57);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

class NightCity {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.lit = new Set();
    this.allLit = false;
    this.progress = 0;
    this.buildings = [];
    this.frame = 0;
    this.layers = Array.from({ length: 3 }, () => document.createElement('canvas'));
    this.moon = document.createElement('canvas');
    this.skyStars = document.createElement('canvas');
    this.render = this.render.bind(this);
  }

  resize() {
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    const random = seeded(18507);
    this.rows = Array.from({ length: 3 }, (_, layer) => {
      const list = [];
      const buildingWidth = layer === 2 ? 73 : 46;
      const count = Math.max(6, Math.round(this.width / buildingWidth));
      const grid = this.width / count;
      for (let i = -1; i <= count; i++) {
        const width = grid * (.78 + random() * .24);
        const height = this.height * (.07 + random() * .15) * (layer === 2 ? 1.06 : .76);
        const columns = Math.max(2, Math.min(4, Math.floor(width / 17)));
        const floors = Math.max(2, Math.min(7, Math.floor(height / 18)));
        list.push({ x: i * grid + layer * 6, width, height, columns, floors, roof: Math.floor(random() * 4), hue: random(), key: i, windowSeed: random() });
      }
      return list;
    });
    this.buildings = this.rows[2];
    if (this.allLit) this.buildings.forEach(item => this.lit.add(item.key));
    if (this.ctx) {
      resizeCanvas(this.canvas, this.ctx, this.width, this.height);
      this.rowHeight = Math.ceil(this.height * .30 + 30);
      this.paintSky();
      this.layers.forEach((_, index) => this.paintRow(index));
      this.foregroundDirty = false;
    }
    this.draw(this.progress);
  }

  paintRow(index) {
    if (!this.ctx || !this.width || !this.height) return;
    const layer = this.layers[index];
    const ctx = layer.getContext('2d');
    resizeCanvas(layer, ctx, this.width, this.rowHeight);
    ctx.clearRect(0, 0, this.width, this.rowHeight);
    for (const building of this.rows[index]) this.drawBuilding(ctx, building, this.rowHeight - 3, index);
  }

  base(layer) { return this.height * (1 + this.progress * .11 - (2 - layer) * .073); }

  paintSky() {
    const w = this.width, h = this.height;
    if (!w || !h) return;
    const moonR = Math.min(w * .072, h * .1, 68);
    this.moonSize = Math.ceil(moonR * 8);
    const center = this.moonSize / 2;
    const ctx = this.moon.getContext('2d');
    resizeCanvas(this.moon, ctx, this.moonSize, this.moonSize);
    ctx.clearRect(0, 0, this.moonSize, this.moonSize);
    const light = ctx.createRadialGradient(center, center, moonR * .4, center, center, moonR * 3.6);
    light.addColorStop(0, '#ffcaa28c');
    light.addColorStop(.3, '#e9a7b450');
    light.addColorStop(1, '#e9a7b400');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, this.moonSize, this.moonSize);
    const moon = ctx.createLinearGradient(center, center - moonR, center, center + moonR);
    moon.addColorStop(0, '#ffecc3');
    moon.addColorStop(1, '#e8af9e');
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(center, center, moonR, 0, Math.PI * 2);
    ctx.fill();

    this.starsHeight = Math.ceil(h * .72 + 2);
    const stars = this.skyStars.getContext('2d');
    resizeCanvas(this.skyStars, stars, w, this.starsHeight);
    stars.clearRect(0, 0, w, this.starsHeight);
    stars.fillStyle = '#ffe1b8';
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
    if (this.ctx && !this.frame) this.frame = requestAnimationFrame(this.render);
  }

  render() {
    this.frame = 0;
    const ctx = this.ctx, w = this.width, h = this.height;
    if (!w || !h) return;
    if (this.foregroundDirty) {
      this.paintRow(2);
      this.foregroundDirty = false;
    }
    ctx.clearRect(0, 0, w, h);
    const moonX = w * .77 - this.moonSize / 2;
    const moonY = h * (.37 + this.progress * .29) - this.moonSize / 2;
    ctx.drawImage(this.moon, moonX, moonY, this.moonSize, this.moonSize);
    ctx.drawImage(this.skyStars, 0, this.progress * 24, w, this.starsHeight);
    this.layers.forEach((layer, index) => ctx.drawImage(layer, 0, this.base(index) - this.rowHeight + 3, w, this.rowHeight));
  }

  drawBuilding(ctx, building, bottom, layer) {
    const { x, width, height, roof, hue, columns, floors } = building;
    const top = bottom - height;
    const end = x + width;
    const ridge = top - Math.min(width * .24, 21);
    const isLit = layer === 2 && this.lit.has(building.key);
    ctx.fillStyle = layer === 0 ? '#342944' : layer === 1 ? '#272039' : hue > .5 ? '#21182f' : '#1c182d';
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
    ctx.strokeStyle = layer === 2 ? '#b8839a27' : '#c2949e15';
    ctx.stroke();

    const windowW = Math.min(10, width / (columns * 2.05));
    const windowH = Math.min(12, height / (floors * 1.9));
    for (let floor = 0; floor < floors; floor++) {
      for (let col = 0; col < columns; col++) {
        const wx = x + (col + .5) * width / columns - windowW / 2;
        const wy = top + (floor + .7) * height / (floors + .5);
        const warm = (floor * 7 + col * 3 + Math.floor(building.windowSeed * 50)) % 5;
        ctx.fillStyle = isLit ? (warm < 2 ? '#fff2bc' : '#ffc982') : warm === 0 ? '#e5a67470' : '#9d78933a';
        if (isLit) {
          ctx.shadowBlur = 9;
          ctx.shadowColor = '#ffb562b3';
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
  ['#ffd07e', '#ffe8b1', '#fff6dc'],
  ['#e4b9ff', '#baa3ff', '#f7eaff'],
  ['#e8bc6c', '#ffd196', '#fff1c9'],
  ['#8ae1de', '#b4eaff', '#fff1be'],
  ['#fdb5cf', '#e58cca', '#ffe2b6']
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
    if (!this.ctx) { this.onFinish(); return; }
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
    tail.addColorStop(1, '#ffc29e00');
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
      glow.addColorStop(1, '#ffe7a900');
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
    if (elapsed >= this.duration) { this.finish(); return; }
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.globalCompositeOperation = 'lighter';
    for (const burst of this.bursts) {
      const t = elapsed - burst.delay;
      if (t < 0 || t >= burst.rise + burst.profile.life) continue;
      const x = burst.x * this.width, y = burst.y * this.height;
      if (t < burst.rise) this.drawRocket(burst, t / burst.rise, x, y);
      else this.drawBurst(burst, (t - burst.rise) / burst.profile.life, x, y);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.frame = requestAnimationFrame(this.run);
  }

  finish() {
    if (!this.busy) return;
    this.busy = false;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.bursts = [];
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.onFinish();
  }
}
