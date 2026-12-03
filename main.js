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
  document.body.classList.remove('intro-active');
  introControls.forEach(item => { item.inert = false; });
  if (intro.contains(document.activeElement)) byId('birthday-title').focus({ preventScroll: true });
  intro.hidden = true;
  introLayerTimer = setTimeout(() => document.body.classList.remove('intro-layered'), 900);
}

function playIntro() {
  setWishState('ready');
  intro.hidden = false;
  intro.classList.remove('is-opening');
  intro.classList.toggle('no-canvas', !cake.ctx);
  clearTimeout(introLayerTimer);
  document.body.classList.add('intro-active', 'intro-layered');
  setIntroInputLocked(true);
  introControls.forEach(item => { item.inert = true; });
  byId('skip-intro').focus({ preventScroll: true });
  cake.startIntro(() => intro.classList.add('is-opening'), endIntro);
}

byId('skip-intro').addEventListener('click', () => cake.reveal());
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
let album, albumOpening, albumVisible;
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
  if (activeScene < 2 || activeScene > 3 || !cityNeedsResize || cityIdlePending || sceneTransitionActive) return;
  cityIdlePending = true;
  const prepare = () => {
    cityIdlePending = false;
    if (activeScene < 2 || activeScene > 3 || !cityNeedsResize || sceneTransitionActive || document.hidden) return;
    prepareCityStep();
    prepareUpcomingCity();
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(prepare);
  else window.setTimeout(prepare, 32);
}

function updateAlbum(visible) {
  albumVisible = visible;
  if (album) {
    album.setVisible(visible);
    return;
  }
  if (!visible || albumOpening) return albumOpening;
  const status = byId('album-status');
  status.textContent = '正在打开贺卡空间…';
  status.hidden = false;
  albumOpening = import('./album/card-space.js?v=17')
    .then(({ openAlbum }) => {
      album = openAlbum(byId('wishes'), birthdayText.cards);
      album.setTransitioning?.(sceneTransitionActive);
      album.setVisible(albumVisible);
    })
    .catch(() => {
      status.textContent = '贺卡空间加载失败，刷新页面后可以重试。';
      albumOpening = null;
    });
  return albumOpening;
}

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
    const firstDraw = !cityWasVisible || cityNeedsResize;
    while (cityNeedsResize) prepareCityStep();
    const height = night.getBoundingClientRect().height - screen;
    const next = smooth(-positions[4].top / Math.max(1, height));
    if (firstDraw || Math.abs(cityProgress - next) > .001) { cityProgress = next; city.draw(next); }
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
  if (document.hidden) return;
  updateScenes();
  cake.wake();
});
onResize();
installSceneTransitions(scenes, byId('scene-veil'), section => {
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  updateScenes();
  if (section.id === 'wishes') {
    return Promise.resolve(updateAlbum(true)).then(() => album?.prepareFirstFrame?.());
  }
}, active => {
  sceneTransitionActive = active;
  cake.pageTurning = active;
  if (!active && cake.visible) cake.wake();
  album?.setTransitioning?.(active);
  if (!active) prepareUpcomingCity();
});
if (!location.hash || location.hash === '#birthday') playIntro();
else { intro.hidden = true; document.body.classList.remove('intro-active'); }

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
    cake.reveal();
  });
  document.body.append(button);
}
