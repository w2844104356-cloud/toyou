const byId = id => document.getElementById(id);
const scenes = [...document.querySelectorAll('main section.scene')];
const navLinks = [...document.querySelectorAll('.scene-nav a')];
const cake = new CakeShow(byId('cake-canvas'), byId('cake-stage'));
const city = new NightCity(byId('city'));
const starCanvas = byId('stars');
const intro = byId('intro');
const introControls = [byId('main'), document.querySelector('.masthead'), document.querySelector('.scene-nav')];

byId('recipient').textContent = birthdayText.name ? `${birthdayText.name}，` : '';
byId('greeting').textContent = birthdayText.greeting;
byId('signature').textContent = birthdayText.signature;

function endIntro() {
  document.body.classList.remove('intro-active');
  introControls.forEach(item => { item.inert = false; });
  if (intro.contains(document.activeElement)) byId('make-wish').focus({ preventScroll: true });
  intro.hidden = true;
}

function playIntro() {
  intro.hidden = false;
  intro.classList.remove('is-opening');
  intro.classList.toggle('no-canvas', !cake.ctx);
  document.body.classList.add('intro-active');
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

byId('make-wish').addEventListener('click', event => {
  const button = event.currentTarget;
  const label = button.lastElementChild;
  if (!cake.wish(() => {
    label.textContent = '愿望已送出';
    byId('wish-status').textContent = birthdayText.wish;
  })) return;
  button.setAttribute('aria-disabled', 'true');
  label.textContent = '正在许愿…';
});


const capsuleMachine = createCapsuleMachine(byId('capsules'), birthdayText.capsules);

const partyRoom = createPartyRoom(byId('gravity'));

const cityHit = byId('city-hit-area');
let lightGesture;
function lightBuilding(x, y) {
  const canvasTop = city.canvas.getBoundingClientRect().top;
  if (city.lightAt(x, y - canvasTop)) byId('light-status').textContent = `已点亮 ${city.lit.size} 栋小楼`;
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
const finalMessage = byId('final-message');
const signature = byId('signature');
const fireworks = new FireworkShow(byId('firework-canvas'), () => {
  fireworksButton.disabled = false;
  fireworksButton.lastElementChild.textContent = '再放一次';
  finalMessage.textContent = birthdayText.finale;
  signature.hidden = !birthdayText.signature;
});
fireworksButton.addEventListener('click', () => {
  if (fireworks.busy) return;
  fireworksButton.disabled = true;
  fireworksButton.lastElementChild.textContent = '烟花在升空';
  signature.hidden = true;
  fireworks.launch();
});

const night = byId('night');
let scrollFrame = 0, resizeTimer = 0, activeScene = navLinks.findIndex(link => link.hasAttribute('aria-current')), cityProgress = 0;
let cityNeedsResize = true;
let album, albumOpening, albumVisible;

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
  albumOpening = import('./album/card-space.js?v=5')
    .then(({ openAlbum }) => {
      album = openAlbum(byId('wishes'), birthdayText.cards);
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

  const isVisible = index => positions[index].bottom > 0 && positions[index].top < screen;
  const heroWasVisible = cake.visible;
  cake.visible = isVisible(0);
  if (cake.visible) cake.wake();
  else if (heroWasVisible) cake.ctx?.clearRect(0, 0, cake.width, cake.height);
  updateAlbum(isVisible(1));
  capsuleMachine.setVisible(isVisible(2));
  partyRoom.setVisible(isVisible(3));

  if (isVisible(4) || isVisible(5)) {
    if (cityNeedsResize) {
      city.resize();
      cityNeedsResize = false;
    }
    const height = night.getBoundingClientRect().height - screen;
    const next = smooth(-positions[4].top / Math.max(1, height));
    if (Math.abs(cityProgress - next) > .001) { cityProgress = next; city.draw(next); }
  }
  if (!isVisible(5)) fireworks.finish();
}

function onScroll() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScenes);
}

function onResize() {
  paintStars(starCanvas);
  cake.resize();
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
  if (section.id === 'wishes') return updateAlbum(true);
});
if (!location.hash || location.hash === '#birthday') playIntro();
else { intro.hidden = true; document.body.classList.remove('intro-active'); }
