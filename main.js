const byId = id => document.getElementById(id);
const scenes = [...document.querySelectorAll('main section.scene')];
const navLinks = [...document.querySelectorAll('.scene-nav a')];
const hero = byId('birthday');
const cakeStage = byId('cake-stage');
const cake = new CakeShow(byId('cake-canvas'), cakeStage);
const city = new NightCity(byId('city'));
const starCanvas = byId('stars');
const intro = byId('intro');
const introControls = [byId('main'), document.querySelector('.masthead'), document.querySelector('.scene-nav')];
const wishButton = byId('make-wish');
const candleButton = byId('candle-wish');
const wishStatus = byId('wish-status');
const candleHint = byId('candle-hint');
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
hero.classList.toggle('hero-no-canvas', !cake.ctx);

byId('recipient').textContent = birthdayText.name ? `${birthdayText.name}，` : '';
byId('greeting').textContent = birthdayText.greeting;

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

function playIntro(restart = true) {
  setWishState('ready');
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

byId('replay').addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'instant' });
  cake.visible = true;
  playIntro();
});

const wishCopy = {
  ready: ['许个愿', '蜡烛为你亮着。', '轻点烛火许愿', '轻点烛火，许个愿'],
  sending: ['正在送出…', '风正吹向烛火。', '愿望正在启程', '愿望正在送出'],
  sent: ['再点亮蜡烛', birthdayText.wish, '轻点重新点亮', '重新点亮蜡烛'],
  relighting: ['正在点亮…', '星光正在聚拢。', '正在点亮蜡烛', '正在点亮蜡烛']
};

function setWishState(state) {
  const [label, status, hint, candleLabel] = wishCopy[state];
  hero.dataset.wish = state;
  wishButton.lastElementChild.textContent = label;
  wishStatus.textContent = status;
  candleHint.textContent = hint;
  candleButton.setAttribute('aria-label', candleLabel);
  const busy = state === 'sending' || state === 'relighting';
  for (const button of [wishButton, candleButton]) button.setAttribute('aria-disabled', String(busy));
}

function useCandle() {
  if (hero.dataset.wish === 'ready' && cake.wish(() => setWishState('sent'))) setWishState('sending');
  else if (hero.dataset.wish === 'sent' && cake.relight(() => setWishState('ready'))) setWishState('relighting');
}

wishButton.addEventListener('click', useCandle);
candleButton.addEventListener('click', useCandle);
let cakeDrag;
cakeStage.addEventListener('pointerdown', event => {
  if (!cake.ctx || !event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
  cakeDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, rotating: false };
});
cakeStage.addEventListener('pointermove', event => {
  if (cakeDrag?.id !== event.pointerId) return;
  if (!cakeDrag.rotating) {
    const dx = Math.abs(event.clientX - cakeDrag.x), dy = Math.abs(event.clientY - cakeDrag.y);
    if (dy > 9 && dy > dx) { cakeDrag = null; return; }
    if (dx <= 7) return;
    cakeDrag.rotating = true;
    cakeStage.setPointerCapture(event.pointerId);
    cakeStage.classList.add('is-dragging');
  }
  cake.rotateBy(event.clientX - cakeDrag.lastX);
  cakeDrag.lastX = event.clientX;
});
function endCakeDrag(event) {
  if (cakeDrag?.id !== event.pointerId) return;
  cakeDrag = null;
  cakeStage.classList.remove('is-dragging');
}
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) cakeStage.addEventListener(event, endCakeDrag);
cakeStage.addEventListener('pointerleave', event => {
  if (!cakeDrag?.rotating) endCakeDrag(event);
});


const capsuleMachine = createCapsuleMachine(byId('capsules'), birthdayText.capsules);

const partyRoom = createPartyRoom(byId('gravity'));

const cityHit = byId('city-hit-area');
let lightGesture;
function lightBuilding(x, y) {
  const canvasTop = city.canvas.getBoundingClientRect().top;
  if (city.lightAt(x, y - canvasTop)) {
    byId('light-status').textContent = `已点亮 ${city.lit.size} 栋小楼`;
  }
}

cityHit.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  lightGesture = { x: event.clientX, y: event.clientY, id: event.pointerId, sweeping: false };
});
cityHit.addEventListener('pointermove', event => {
  if (!lightGesture || lightGesture.id !== event.pointerId) return;
  const dx = Math.abs(event.clientX - lightGesture.x), dy = Math.abs(event.clientY - lightGesture.y);
  if (!lightGesture.sweeping && dy > 10 && dy > dx && event.pointerType !== 'mouse') { lightGesture = null; return; }
  if (dx <= 7 && !lightGesture.sweeping) return;
  lightGesture.sweeping = true;
  if (!cityHit.hasPointerCapture(event.pointerId)) cityHit.setPointerCapture(event.pointerId);
  lightBuilding(event.clientX, event.clientY);
});
cityHit.addEventListener('pointerup', event => {
  if (lightGesture?.id !== event.pointerId) return;
  lightBuilding(event.clientX, event.clientY);
  lightGesture = null;
});
cityHit.addEventListener('pointercancel', () => { lightGesture = null; });
byId('light-all').addEventListener('click', () => {
  city.lightAll();
  byId('light-status').textContent = '整座城都亮了。';
});

const fireworksButton = byId('launch-fireworks');
const finaleScene = byId('fireworks');
const finaleLetters = byId('finale-letters');
const finaleAnnouncement = byId('finale-announcement');
const finalMessage = byId('final-message');
const fireworks = new FireworkShow(byId('firework-canvas'), completed => {
  fireworksButton.disabled = false;
  fireworksButton.lastElementChild.textContent = completed ? '再放一次' : '放烟花';
  if (!completed) return;
  finalMessage.textContent = birthdayText.finale;
  finaleLetters.hidden = false;
  finaleScene.classList.add('has-finale-letters');
  finaleAnnouncement.textContent = birthdayText.finale;
});
fireworksButton.addEventListener('click', () => {
  if (fireworks.busy) return;
  fireworksButton.disabled = true;
  fireworksButton.lastElementChild.textContent = '烟花在升空';
  finaleLetters.hidden = true;
  finaleScene.classList.remove('has-finale-letters');
  finaleAnnouncement.textContent = '';
  if (finaleScene.getBoundingClientRect().top > 2) {
    finaleScene.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  fireworks.launch();
});

const night = byId('night');
let scrollFrame = 0, resizeTimer = 0, activeScene = navLinks.findIndex(link => link.hasAttribute('aria-current')), cityProgress = 0;
let cityNeedsResize = true, cityWasVisible = false;
let album, albumVisible;
let albumAttempt = 0, albumState = 'idle', albumModule, albumDeadline, albumImportNumber = 0;
let albumInitScheduled = false;
let portalImage;
const basicCards = byId('album-basic');
const albumNotice = byId('album-loading');
const albumRetry = byId('album-retry');
const albumSection = byId('wishes');
const basicTrack = basicCards.querySelector('.album-basic-track');
const albumGesture = byId('album-gesture');
const albumLog = [];
const logAlbum = (phase, error) => {
  if (albumLog.length === 80) albumLog.shift();
  albumLog.push({ phase, ms: Math.round(performance.now()), ...(error ? { error: String(error) } : {}) });
  performance.mark('album:' + phase);
};
window.birthdayAlbumDiagnostics = () => albumLog.slice();
window.birthdayGraphicsDiagnostics = () => ({
  countdown: { backend: intro.dataset.particles, events: cake.diagnostics.slice(),
    canvas: [cake.canvas.width, cake.canvas.height], particles: Math.ceil(cake.count / cake.stride) },
  album: { state: albumState, events: window.birthdayAlbumDiagnostics(), frame: album?.diagnostics() },
  device: { dpr: devicePixelRatio, cores: navigator.hardwareConcurrency, memoryGiB: navigator.deviceMemory ?? null }
});
let sceneTransitionActive = false;
let cityIdlePending = false;
let cityPreparation;

function prepareCityStep() {
  cityPreparation ??= city.prepareSize();
  if (cityPreparation.next().done) {
    cityPreparation = null;
    cityNeedsResize = false;
  }
}

function prepareUpcomingCity() {
  const nearCity = () => (activeScene >= 1 && activeScene <= 3) || cityWasVisible;
  if (!nearCity() || !cityNeedsResize || cityIdlePending || sceneTransitionActive) return;
  cityIdlePending = true;
  const prepare = () => {
    cityIdlePending = false;
    if (!nearCity() || !cityNeedsResize || sceneTransitionActive || document.hidden) return;
    prepareCityStep();
    if (!cityNeedsResize && cityWasVisible) city.draw(cityProgress);
    prepareUpcomingCity();
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(prepare);
  else window.setTimeout(prepare, 32);
}

function setAlbumNotice(message, retry = false) {
  byId('album-status').textContent = message;
  albumNotice.hidden = !message;
  albumRetry.hidden = !retry;
}

function resetAlbumSurface() {
  albumSection.classList.remove('album-3d-ready');
  basicCards.hidden = false;
  albumGesture.textContent = '左右滑动 · 点开贺卡阅读';
}

function failAlbum(attempt, phase, error) {
  if (attempt !== albumAttempt) return;
  clearTimeout(albumDeadline);
  albumAttempt++;
  albumState = 'fallback';
  album?.dispose();
  album = null;
  resetAlbumSurface();
  logAlbum(phase, error);
  setAlbumNotice('三维空间暂不可用，贺卡可继续阅读。', true);
}

function showAlbumWhenIdle(attempt) {
  if (attempt !== albumAttempt || albumState !== 'painted' || sceneTransitionActive || !albumVisible) return;
  if (basicCards.querySelector('details[open]') || basicCards.contains(document.activeElement)) return;
  albumState = 'ready';
  albumSection.classList.add('album-3d-ready');
  album.showControls();
  basicCards.hidden = true;
  setAlbumNotice('');
  logAlbum('3d-visible');
}

function watchAlbumFrame(attempt) {
  clearTimeout(albumDeadline);
  if (albumState !== 'rendering' || !albumVisible || sceneTransitionActive || document.hidden) return;
  albumDeadline = setTimeout(() => {
    const render = album?.diagnostics();
    failAlbum(attempt, 'frame-timeout', JSON.stringify(render ?? { frames: 0 }));
  }, 4000);
}

function scheduleAlbumInit() {
  if (!albumVisible || sceneTransitionActive || albumState !== 'downloaded' || albumInitScheduled) return;
  albumInitScheduled = true;
  // Paint the usable cards first. Construction never runs on the scroll/veil callback.
  const init = () => {
    albumInitScheduled = false;
    if (!albumVisible || sceneTransitionActive || albumState !== 'downloaded' || document.hidden) return;
    const attempt = albumAttempt;
    albumState = 'rendering';
    logAlbum('webgl-start');
    try {
      album = albumModule.openAlbum(albumSection, birthdayText.cards, {
        onReady() {
          if (attempt !== albumAttempt) return;
          clearTimeout(albumDeadline);
          albumState = 'painted';
          logAlbum('first-textured-frame');
          showAlbumWhenIdle(attempt);
        },
        onFailure: (error, phase) => failAlbum(attempt, phase || 'webgl-failure', error)
      });
      album.setVisible(albumVisible);
      logAlbum('webgl-initialized');
      watchAlbumFrame(attempt);
    } catch (error) {
      failAlbum(attempt, 'webgl-failure', error);
    }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(init, { timeout: 900 });
  else requestAnimationFrame(() => requestAnimationFrame(init));
}

function startAlbumUpgrade() {
  if (albumState !== 'idle' && albumState !== 'fallback') return;
  const attempt = ++albumAttempt;
  setAlbumNotice('');
  if (albumModule) {
    albumState = 'downloaded';
    scheduleAlbumInit();
    return;
  }
  albumState = 'downloading';
  logAlbum('module-start');
  // A slow import cannot block the readable cards or consume the rendering budget.
  albumDeadline = setTimeout(() => failAlbum(attempt, 'module-timeout', '3D module did not finish loading'), 10000);
  const url = './album/runtime.js?v=20261204-1' + (albumImportNumber ? '&retry=' + albumImportNumber : '');
  albumImportNumber++;
  import(url).then(module => {
    if (attempt !== albumAttempt) return;
    clearTimeout(albumDeadline);
    albumModule = module;
    albumState = 'downloaded';
    logAlbum('module-ready');
    scheduleAlbumInit();
  }).catch(error => failAlbum(attempt, 'module-failure', error));
}

function updateAlbum(visible) {
  const wasVisible = albumVisible;
  albumVisible = visible;
  if (visible && !wasVisible) logAlbum('readable-cards');
  album?.setVisible(visible);
  if (albumState === 'rendering' && (visible !== wasVisible || !albumDeadline)) watchAlbumFrame(albumAttempt);
  if (!visible || sceneTransitionActive || document.hidden) return;
  if (!portalImage) {
    portalImage = new Image();
    portalImage.fetchPriority = 'low';
    portalImage.src = './assets/scene-portal.webp';
  }
  if (albumState === 'idle') startAlbumUpgrade();
  if (albumState === 'downloaded') scheduleAlbumInit();
  if (albumState === 'painted') showAlbumWhenIdle(albumAttempt);
}

albumRetry.addEventListener('click', startAlbumUpgrade);
basicCards.addEventListener('toggle', () => showAlbumWhenIdle(albumAttempt), true);
basicCards.addEventListener('focusout', () => queueMicrotask(() => showAlbumWhenIdle(albumAttempt)));

let basicDrag;
let ignoreBasicClick = false;
basicTrack.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  ignoreBasicClick = false;
  basicDrag = { x: event.clientX, left: basicTrack.scrollLeft };
});
basicTrack.addEventListener('pointermove', event => {
  if (!basicDrag || !event.buttons) return;
  const dx = event.clientX - basicDrag.x;
  if (Math.abs(dx) < 6 && !ignoreBasicClick) return;
  ignoreBasicClick = true;
  basicTrack.setPointerCapture(event.pointerId);
  basicTrack.scrollLeft = basicDrag.left - dx;
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  basicTrack.addEventListener(event, () => { basicDrag = null; });
}
basicTrack.addEventListener('click', event => {
  if (ignoreBasicClick && event.detail) event.preventDefault();
  ignoreBasicClick = false;
}, true);

function updateScenes() {
  scrollFrame = 0;
  const screen = document.documentElement.clientHeight;
  const positions = scenes.map(scene => scene.getBoundingClientRect());
  const marker = screen * .5;
  const current = positions.findIndex(rect => rect.top <= marker && rect.bottom > marker);
  if (current !== activeScene && current >= 0) {
    navLinks[activeScene]?.removeAttribute('aria-current');
    navLinks[current]?.setAttribute('aria-current', 'location');
    activeScene = current;
  }
  night.classList.toggle('is-finale', current === 5);

  const isVisible = index => positions[index].bottom > 0 && positions[index].top < screen;
  const heroWasVisible = cake.visible;
  cake.visible = isVisible(0);
  if (cake.visible) cake.wake();
  else if (heroWasVisible) {
    cake.ctx?.clearRect(0, 0, cake.width, cake.height);
    cake.particleRenderer?.clear();
  }
  updateAlbum(isVisible(1));
  capsuleMachine.setVisible(isVisible(2));
  partyRoom.setVisible(isVisible(3));

  if (isVisible(4) || isVisible(5)) {
    const height = night.getBoundingClientRect().height - screen;
    const next = smooth(-positions[4].top / Math.max(1, height));
    if (!cityNeedsResize && (!cityWasVisible || Math.abs(cityProgress - next) > .001)) city.draw(next);
    cityProgress = next;
  }
  cityWasVisible = isVisible(4) || isVisible(5);
  prepareUpcomingCity();
  if (!isVisible(5)) fireworks.finish(false);
}

function onScroll() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScenes);
}

function onResize() {
  paintStars(starCanvas);
  cake.resize();
  cityPreparation = null;
  cityNeedsResize = true;
  if (fireworks.busy) fireworks.resize();
  onScroll();
}

window.addEventListener('resize', () => {
  // Mobile browser chrome can emit a resize for every frame of a scroll.
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(onResize, 100);
}, { passive: true });
window.addEventListener('scroll', onScroll, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (albumState === 'rendering') watchAlbumFrame(albumAttempt);
    return;
  }
  updateScenes();
  if (albumState === 'rendering') watchAlbumFrame(albumAttempt);
  cake.wake();
});
onResize();
installSceneTransitions(scenes, byId('scene-veil'), section => {
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  updateScenes();
  if (section === albumSection && albumState === 'idle') startAlbumUpgrade();
}, active => {
  sceneTransitionActive = active;
  cake.pageTurning = active;
  if (!active && cake.visible) cake.wake();
  album?.setTransitioning?.(active);
  if (albumState === 'rendering') watchAlbumFrame(albumAttempt);
  if (!active) {
    updateAlbum(albumVisible);
    prepareUpcomingCity();
  }
});
if (birthdayOpening.active) playIntro(false);

if (new URLSearchParams(location.search).get('compat-debug') === '1') {
  const report = document.createElement('button');
  report.type = 'button';
  report.className = 'bare';
  report.textContent = '导出图形诊断';
  report.style.cssText = 'position:fixed;z-index:30;right:12px;top:52px;padding:8px;background:#211b33;color:#fff;border-radius:8px';
  report.onclick = () => {
    const data = {
      ...window.birthdayGraphicsDiagnostics(),
      browser: navigator.userAgent,
      viewport: [innerWidth, innerHeight],
      resources: performance.getEntriesByType('resource').map(entry => ({
        url: new URL(entry.name).pathname,
        durationMs: Math.round(entry.duration),
        bytes: entry.transferSize
      }))
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'birthday-graphics-diagnostics.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  document.body.append(report);
}

// Opt-in local diagnostics. Play from the final settled digit.
if (new URLSearchParams(location.search).get('cake-debug') === '1') {
  const button = document.createElement('button');
  button.id = 'cake-debug';
  button.type = 'button';
  button.className = 'cake-debug';
  button.textContent = '测试蛋糕转换';
  button.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    cake.visible = true;
    playIntro();
    cake.displayed = 1;
    cake.number.textContent = '1';
    cake.drawNumber(1);
    birthdayOpening.finish();
  });
  document.body.append(button);
}
