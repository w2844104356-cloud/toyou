const byId = id => document.getElementById(id);
const scenes = [...document.querySelectorAll('main section.scene')];
const navLinks = [...document.querySelectorAll('.scene-nav a')];
const hero = byId('birthday');
const cakeStage = byId('cake-stage');
const cake = birthdayCake.show;
const city = new NightCity(byId('city'));
const starCanvas = byId('stars');
const intro = byId('intro');
const wishButton = byId('make-wish');
const candleButton = byId('candle-wish');
const wishStatus = byId('wish-status');
const candleHint = byId('candle-hint');
byId('recipient').textContent = birthdayText.name ? `${birthdayText.name}，` : '';
byId('greeting').textContent = birthdayText.greeting;

function playIntro() {
  setWishState('ready');
  birthdayCake.start();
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
let albumAttempt = 0, albumState = 'idle', albumModule, albumDeadline;
const albumRuntimeURL = document.currentScript.dataset.albumRuntime;
let albumDownload, albumPrefetch;
let albumDownloads = 0;
let albumInitScheduled = false;
let basicScrollUntil = 0, basicScrollTimer, starsPainted;
let portalImage;
const basicCards = byId('album-basic');
const albumNotice = byId('album-loading');
const albumRetry = byId('album-retry');
const albumSection = byId('wishes');
const basicTrack = basicCards.querySelector('.album-basic-track');
const albumGesture = byId('album-gesture');
const albumLog = [];
const logAlbum = (phase, detail) => {
  if (albumLog.length === 120) albumLog.shift();
  albumLog.push({ phase, ms: performance.now(), attempt: albumAttempt,
    ...(detail && typeof detail === 'object' ? { detail } : detail ? { error: String(detail) } : {}) });
  performance.mark('album:' + phase);
};
window.birthdayAlbumDiagnostics = () => albumLog.slice();
window.birthdayGraphicsDiagnostics = () => ({
  countdown: { backend: intro.dataset.particles, events: cake.diagnostics.slice(),
    canvas: [cake.canvas.width, cake.canvas.height], particles: Math.ceil(cake.count / cake.stride) },
  album: { state: albumState, events: window.birthdayAlbumDiagnostics(), frame: album?.diagnostics() },
  device: { dpr: devicePixelRatio, cores: navigator.hardwareConcurrency, memoryGiB: navigator.deviceMemory ?? null }
});
document.addEventListener('click', event => {
  if (!event.target.closest('a[href="#wishes"]')) return;
  logAlbum('T0', { entry: 'link' });
  if (albumState === 'idle') startAlbumUpgrade();
}, true);
let sceneTransitionActive = false;
let cityIdlePending = false;
let cityPreparation;

function prepareCityStep() {
  cityPreparation ??= city.prepareSize();
  city.progress = cityProgress;
  if (cityPreparation.next().done) {
    cityPreparation = null;
    cityNeedsResize = false;
  }
}

function prepareUpcomingCity() {
  const nearCity = () => (activeScene >= 1 && activeScene <= 3) || cityWasVisible;
  const albumStarting = () => albumState === 'queued' || albumState === 'rendering';
  if (!cityNeedsResize || !nearCity() || document.hidden) return;
  // A visible scene must not wait behind idle prefetch or album work.
  if (cityWasVisible) {
    while (cityNeedsResize) prepareCityStep();
    return;
  }
  if (cityIdlePending || sceneTransitionActive || albumStarting()) return;
  cityIdlePending = true;
  const prepare = () => {
    cityIdlePending = false;
    if (!nearCity() || !cityNeedsResize || sceneTransitionActive || albumStarting() || document.hidden) return;
    prepareCityStep();
    prepareUpcomingCity();
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(prepare, { timeout: 200 });
  else window.setTimeout(prepare, 32);
}

function setAlbumNotice(message, retry = false, label = '重试三维空间') {
  byId('album-status').textContent = message;
  albumNotice.hidden = !message;
  albumRetry.hidden = !retry;
  albumRetry.textContent = label;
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
  logAlbum(phase, error instanceof Error ? error.message : error);
  setAlbumNotice('三维空间暂不可用，贺卡可继续阅读。', true);
  prepareUpcomingCity();
}

async function downloadAlbumRuntime(url, priority) {
  const controller = new AbortController();
  const stallLimit = 8500, totalLimit = 60000;
  let stallTimer, deadline, lastLog = -Infinity, bytes = 0;
  const timeout = message => controller.abort(new Error(message));
  const noteProgress = count => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => timeout('Album runtime received no data for 8.5 seconds'), stallLimit);
    bytes += count;
    const now = performance.now();
    if (count && now - lastLog >= 1000) {
      lastLog = now;
      logAlbum('module-progress', { bytes });
    }
  };
  noteProgress(0);
  deadline = setTimeout(() => timeout('Album runtime exceeded its total download deadline'), totalLimit);
  try {
    const response = await fetch(url, { mode: 'same-origin', signal: controller.signal, priority });
    if (!response.ok) throw new Error(`Album runtime HTTP ${response.status}`);
    noteProgress(0);
    if (!response.body?.getReader) return await response.blob();
    const reader = response.body.getReader();
    const chunks = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value.byteLength) continue;
        chunks.push(value);
        noteProgress(value.byteLength);
      }
    } finally {
      reader.releaseLock();
    }
    logAlbum('module-downloaded', { bytes });
    return new Blob(chunks, { type: 'text/javascript' });
  } catch (error) {
    throw controller.signal.reason || error;
  } finally {
    clearTimeout(stallTimer);
    clearTimeout(deadline);
  }
}

function executeAlbumScript(src, limit) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const finish = error => {
      clearTimeout(timer);
      script.onload = script.onerror = null;
      script.remove();
      if (error) reject(error);
      else if (typeof window.BirthdayAlbum?.openAlbum !== 'function') reject(new Error('Album runtime did not initialize'));
      else resolve(window.BirthdayAlbum);
    };
    const timer = setTimeout(() => finish(new Error('Album runtime script timed out')), limit);
    script.onload = () => finish();
    script.onerror = () => finish(new TypeError('Album runtime script could not load'));
    script.fetchPriority = 'high';
    script.src = src;
    document.head.append(script);
  });
}

function warmAlbumDownload() {
  if (albumState !== 'idle' || albumModule || albumPrefetch || document.hidden ||
      location.protocol === 'file:' || typeof URL.createObjectURL !== 'function' ||
      typeof AbortController !== 'function') return;
  const connection = navigator.connection;
  if (connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType ?? '')) return;
  const url = new URL(albumRuntimeURL, document.baseURI);
  logAlbum('prefetch-start');
  const pending = downloadAlbumRuntime(url, 'low');
  albumPrefetch = pending;
  pending.then(() => logAlbum('prefetch-ready'), () => {
    if (albumPrefetch === pending) albumPrefetch = null;
    logAlbum('prefetch-failure');
  });
}

async function acquireAlbumRuntime(url) {
  if (location.protocol === 'file:' || typeof URL.createObjectURL !== 'function' || typeof AbortController !== 'function') {
    return executeAlbumScript(url.href, 60000);
  }
  const pending = albumPrefetch;
  albumPrefetch = null;
  // Reuse a warm request even while it is in flight. If it failed, navigation
  // gets its own single normal attempt instead of inheriting an idle failure.
  const warm = pending ? await pending.catch(() => null) : null;
  const blob = warm ?? await downloadAlbumRuntime(url, 'high');
  const objectURL = URL.createObjectURL(blob);
  try {
    return await executeAlbumScript(objectURL, 5000);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    // Some offline/private hosts enforce script-src 'self'. The normal HTTP
    // cache can supply the bytes already downloaded on that fallback path.
    logAlbum('module-native-script', { reason: error.message });
    return executeAlbumScript(url.href, 60000);
  } finally {
    URL.revokeObjectURL(objectURL);
  }
}

function loadAlbumRuntime() {
  if (albumModule) return Promise.resolve(albumModule);
  if (typeof window.BirthdayAlbum?.openAlbum === 'function') {
    albumModule = window.BirthdayAlbum;
    logAlbum('module-ready', { source: 'previously loaded runtime' });
    return Promise.resolve(albumModule);
  }
  if (albumDownload) return albumDownload;
  const started = performance.now();
  logAlbum('module-start', { source: 'separate album runtime', network: true });
  const url = new URL(albumRuntimeURL, document.baseURI);
  // The previous stream is aborted before a deliberate retry starts.
  if (albumDownloads++) url.searchParams.set('retry', String(albumDownloads - 1));
  albumDownload = acquireAlbumRuntime(url).then(module => {
    albumModule = module;
    logAlbum('module-ready', { durationMs: performance.now() - started });
    return module;
  }).finally(() => { albumDownload = null; });
  return albumDownload;
}

function showAlbumWhenIdle(attempt, explicit = false) {
  if (attempt !== albumAttempt || albumState !== 'painted' || sceneTransitionActive || !albumVisible) return;
  if (!explicit) {
    const focused = document.activeElement;
    const keyboardReading = basicCards.contains(focused) &&
      (CSS.supports('selector(:focus-visible)') ? focused.matches(':focus-visible') : focused === basicTrack);
    if (basicCards.querySelector('details[open]') || keyboardReading) {
      setAlbumNotice('三维空间已就绪。', true, '进入三维空间');
      return;
    }
    const remaining = basicScrollUntil - performance.now();
    if (remaining > 0) {
      clearTimeout(basicScrollTimer);
      basicScrollTimer = setTimeout(() => showAlbumWhenIdle(attempt), remaining + 1);
      return;
    }
  }
  albumState = 'ready';
  albumSection.classList.add('album-3d-ready');
  album.showControls();
  basicCards.hidden = true;
  setAlbumNotice('');
  logAlbum('3d-visible');
  logAlbum('T13', { interaction: 'pointer and controls enabled' });
  if (explicit) byId('album-index').focus({ preventScroll: true });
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
  if (!albumModule || !albumVisible || sceneTransitionActive || albumState !== 'queued' ||
      albumInitScheduled || document.hidden) return;
  albumInitScheduled = true;
  // Paint the usable cards first. Construction never runs on the scroll/veil callback.
  const init = () => {
    albumInitScheduled = false;
    if (!albumVisible || sceneTransitionActive || albumState !== 'queued' || document.hidden) return;
    const attempt = albumAttempt;
    albumState = 'rendering';
    try {
      logAlbum('webgl-start');
      logAlbum('T11', { source: 'existing background star canvas', paintedAt: starsPainted ?? null });
      album = albumModule.openAlbum(albumSection, birthdayText.cards, {
        trace: logAlbum,
        onReady() {
          if (attempt !== albumAttempt) return;
          clearTimeout(albumDeadline);
          albumState = 'painted';
          logAlbum('first-textured-frame');
          showAlbumWhenIdle(attempt);
          prepareUpcomingCity();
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
  if (typeof requestIdleCallback === 'function') requestIdleCallback(init, { timeout: 200 });
  else {
    const frame = requestAnimationFrame(() => {
      clearTimeout(deadline);
      setTimeout(init, 0);
    });
    const deadline = setTimeout(() => {
      cancelAnimationFrame(frame);
      init();
    }, 150);
  }
}

function startAlbumUpgrade() {
  if (albumState !== 'idle' && albumState !== 'fallback') return;
  const attempt = ++albumAttempt;
  albumState = 'queued';
  setAlbumNotice('正在加载三维空间，贺卡可先阅读。');
  if (albumModule) {
    scheduleAlbumInit();
    return;
  }
  loadAlbumRuntime().then(() => {
    if (attempt === albumAttempt) scheduleAlbumInit();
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
  if (albumState === 'idle' || albumState === 'queued') {
    if (!albumLog.some(event => event.phase === 'T0')) logAlbum('T0', { entry: 'viewport' });
    if (!albumLog.some(event => event.phase === 'T3')) requestAnimationFrame(() => {
      if (albumVisible && !sceneTransitionActive && !basicCards.hidden &&
          !albumLog.some(event => event.phase === 'T3')) logAlbum('T3', { source: 'inline HTML' });
    });
    if (albumState === 'idle') startAlbumUpgrade();
    else scheduleAlbumInit();
  }
  if (albumState === 'painted') showAlbumWhenIdle(albumAttempt);
}

albumRetry.addEventListener('click', () => {
  if (albumState === 'painted') showAlbumWhenIdle(albumAttempt, true);
  else startAlbumUpgrade();
});
for (const event of ['pointerdown', 'scroll']) basicTrack.addEventListener(event, () => {
  basicScrollUntil = performance.now() + 350;
}, { passive: true });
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
  // Fractional scroll offsets can leave the previous section a fraction of a pixel on screen.
  const isVisible = index => positions[index].bottom > 1 && positions[index].top < screen - 1;
  capsuleMachine.setVisible(isVisible(2));
  partyRoom.setVisible(isVisible(3));
  if (current !== activeScene && current >= 0) {
    navLinks[activeScene]?.removeAttribute('aria-current');
    navLinks[current]?.setAttribute('aria-current', 'location');
    activeScene = current;
  }
  night.classList.toggle('is-finale', current === 5);

  const heroWasVisible = cake.visible;
  cake.visible = isVisible(0);
  if (cake.visible) cake.wake();
  else if (heroWasVisible) {
    cake.ctx?.clearRect(0, 0, cake.width, cake.height);
    cake.particleRenderer?.clear();
  }
  updateAlbum(isVisible(1));

  if (isVisible(4) || isVisible(5)) {
    const height = positions[5].bottom - positions[4].top - screen;
    const next = smooth(-positions[4].top / Math.max(1, height));
    if (!cityNeedsResize && (!cityWasVisible || city.progress !== next)) city.draw(next);
    cityProgress = next;
  }
  cityWasVisible = isVisible(4) || isVisible(5);
  // Windows WebKit repaints the distant hero during night scrolling. Keep its
  // layout and focus targets, and restore painting before a scene transition.
  hero.classList.toggle('offscreen-at-night', cityWasVisible && !cake.visible && !sceneTransitionActive);
  prepareUpcomingCity();
  if (!isVisible(5)) fireworks.finish(false);
}

function onScroll() {
  if (!sceneTransitionActive && !scrollFrame) scrollFrame = requestAnimationFrame(updateScenes);
}

function onResize() {
  paintStars(starCanvas);
  starsPainted = performance.now();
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
  updateScenes();
  if (section === albumSection && albumState === 'idle') startAlbumUpgrade();
}, active => {
  sceneTransitionActive = active;
  if (active) hero.classList.remove('offscreen-at-night');
  if (active && scrollFrame) {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
  }
  cake.pageTurning = active;
  if (!active && cake.visible) cake.wake();
  album?.setTransitioning?.(active);
  if (albumState === 'rendering') watchAlbumFrame(albumAttempt);
  if (!active) {
    updateAlbum(albumVisible);
    prepareUpcomingCity();
  }
});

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


// Fetch only the compressed album runtime after the countdown has already
// painted. Parsing, covers and WebGL still wait for the user to enter.
if (!location.hash || location.hash === '#birthday') {
  setTimeout(() => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(warmAlbumDownload, { timeout: 400 });
    else warmAlbumDownload();
  }, 1200);
}
