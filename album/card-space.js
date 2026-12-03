import { SpatialWorld } from './engine/world.js?v=20261203';
import { MouseCamera } from './engine/mouse.js?v=20261126-mobile';
import { MemoryTour, timelineOverview } from './engine/flow.js?v=20261128-overview';
import { finiteSlot } from './engine/spatial.js?v=20261019-library2';
import { makeBirthdayCards, usePaper } from './card-paper.js?v=6';

export function openAlbum(section, greetings) {
  const byId = id => document.getElementById(id);
  const cards = makeBirthdayCards(greetings);
  const stage = byId('album-stage');
  const status = byId('album-status');
  const dock = byId('album-dock');
  const tourPanel = byId('album-tour');
  const options = byId('album-options');
  const worldButtons = [...section.querySelectorAll('[data-layout]')];
  const view = byId('card-dialog');
  const indexDialog = byId('album-card-index');
  const indexButton = byId('album-index');
  const modeViews = new Map();
  const touchScreen = matchMedia('(pointer: coarse)').matches;
  const gestureHint = touchScreen ? '单指拖动 · 双指缩放 · 轻点贺卡' : '上下左右拖动 · 滚轮调远近 · 点卡片阅读';
  let world, controls, tour, reading = 0, frame = 0, last = 0, lastLabel = 0, visible = false;
  let transitioning = false;

  function readCard(index) {
    reading = (index + cards.length) % cards.length;
    const card = cards[reading];
    usePaper(byId('opened-card'), card.paper);
    byId('open-card-title').textContent = card.title;
    byId('open-card-text').textContent = card.text;
    byId('open-card-symbol').textContent = card.paper.symbol;
    byId('reader-count').textContent = `${reading + 1} / ${cards.length}`;
  }

  function openCard(index) {
    if (!cards.length) return;
    readCard(index);
    controls?.pause();
    if (indexDialog.open) indexDialog.close();
    if (!view.open) view.showModal();
    document.body.classList.add('card-open');
  }

  function closeReader() {
    if (view.open || indexDialog.open) return;
    document.body.classList.remove('card-open');
    controls?.resume();
    wake();
  }

  byId('reader-prev').onclick = () => readCard(reading - 1);
  byId('reader-next').onclick = () => readCard(reading + 1);
  byId('close-card').onclick = () => view.close();
  byId('album-index-close').onclick = () => indexDialog.close();
  for (const dialog of [view, indexDialog]) {
    dialog.addEventListener('close', closeReader);
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  }
  indexButton.hidden = false;
  indexButton.textContent = `查看全部 ${cards.length} 张贺卡`;
  indexButton.onclick = () => {
    controls?.pause();
    indexDialog.showModal();
    document.body.classList.add('card-open');
  };
  byId('album-card-list').replaceChildren(...cards.map((card, index) => {
    const button = document.createElement('button');
    usePaper(button, card.paper);
    button.textContent = `${card.paper.symbol} ${card.title}`;
    button.type = 'button';
    button.onclick = () => openCard(index);
    return button;
  }));

  function fallback() {
    cancelAnimationFrame(frame);
    frame = 0;
    dock.hidden = tourPanel.hidden = true;
    status.textContent = '当前浏览器无法打开三维空间，点「查看全部贺卡」仍可阅读祝福。';
    status.hidden = false;
    stage.replaceChildren();
    controls?.dispose();
    world?.dispose();
    controls = world = null;
  }

  try {
    world = new SpatialWorld(stage, openCard, { touchScreen });
    controls = new MouseCamera(world.canvas, world.camera, (x, y) => world.pick(x, y));
    world.viewBase = controls.base;
    tour = new MemoryTour(world, controls);
    controls.onManual = () => { tour.interrupt(); world.focusId = null; world.releaseTransition(); };
    world.canvas.setAttribute('aria-label', `三维贺卡，${gestureHint}`);
    stage.addEventListener('engineerror', fallback, { once: true });
    // Let the page scroll into the album before the original wheel-to-dolly control takes over.
    stage.addEventListener('wheel', event => {
      const bounds = section.getBoundingClientRect();
      if (bounds.top > 32 || bounds.bottom < innerHeight * .7) event.stopPropagation();
    }, { capture: true, passive: true });
    world.setPhotos(cards);
  } catch {
    fallback();
    return { setVisible() {} };
  }

  // Keep the album's camera targets, per-mode viewpoint restoration and object morphs.
  function setLayout(mode) {
    if (mode === world.mode) return;
    modeViews.set(world.mode, controls.base.toArray());
    tour.reset();
    let destination = modeViews.get(mode);
    if(!destination&&mode==='timeline'){
      const slots=cards.map((card,index)=>{
        const slot=card.placements?.timeline||finiteSlot('timeline',index,cards.length);
        return {...slot,height:(slot.width-14)/card.ratio+21};
      });
      destination=timelineOverview(slots,world.camera.aspect,world.camera.fov);
    }
    destination ||= mode==='scatter'?[0,0,1650]:[0,0,2200];
    world.setMode(mode, destination);
    world.canvas.setAttribute('aria-label', `三维贺卡，${gestureHint}`);
    controls.mode = mode;
    world.alignTransition(destination);
    controls.flyTo(destination);
    updateControls();
  }

  const play = byId('album-play');
  const position = byId('album-position');
  const caption = byId('album-caption');
  const more = byId('album-more');
  const previous = byId('album-previous');
  const next = byId('album-next');
  const track = byId('album-track');
  const speeds = [.65, 1, 1.5];
  const speedLabels = ['慢速', '标准', '轻快'];
  const speed = byId('album-speed');
  const direction = byId('album-direction');
  const forward = byId('album-forward');
  const backward = byId('album-backward');
  const rotation = byId('album-orbit-rotation');
  const vertical = byId('album-orbit-vertical');
  const depth = byId('album-depth');
  const ranges = [rotation, vertical, depth];
  const outputs = ranges.map(input => byId(`${input.id}-value`));
  const steps = byId('album-steps');
  const orbitOptions = byId('album-orbit-options');
  const scatterOptions = byId('album-scatter-options');
  const cruiseOptions = byId('album-cruise-options');

  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function updateControls() {
    const state = tour.state();
    const mode = world.mode;
    const orbit = mode === 'orbit', scatter = mode === 'scatter';
    const action = orbit ? '旋转播放' : scatter ? '随风漫游' : '贺卡放映';
    const heading = orbit ? '层层上升，环绕星海' : scatter ? '穿过贺卡的远近' : '按顺序读过每一张贺卡';
    section.dataset.layout = mode;
    setText(play, state.playing ? '暂停漫游' : action);
    play.setAttribute('aria-pressed', String(state.playing));
    setText(caption, state.focused ? state.title : heading);
    setText(position, state.focused ? `${state.index + 1} / ${state.total}${orbit ? ' · ∞' : ''}` : `${state.total} 张${orbit ? ' · ∞' : ''}`);
    steps.hidden = scatter;
    orbitOptions.hidden = !orbit;
    scatterOptions.hidden = !scatter;
    cruiseOptions.hidden = mode === 'timeline';
    speed.hidden = orbit;
    setText(speed, `节奏 · ${speedLabels[speeds.indexOf(tour.speed)]}`);
    setText(direction, `${scatter ? '横向' : '旋转与升降'} · ${tour.direction === 1 ? '正向' : '反向'}`);
    track.hidden = mode !== 'timeline';
    track.firstElementChild.style.transform = `scaleX(${state.progress})`;
    previous.disabled = mode === 'timeline' && state.focused && state.index === 0;
    next.disabled = mode === 'timeline' && state.focused && state.index === state.total - 1;
    forward.setAttribute('aria-pressed', String(tour.scatterDepthDirection === 1));
    backward.setAttribute('aria-pressed', String(tour.scatterDepthDirection === -1));
    [tour.orbitRotation, tour.orbitVertical, tour.scatterDepthSpeed].forEach((value, i) => {
      if (document.activeElement !== ranges[i]) ranges[i].value = value;
      outputs[i].value = `${Number(value.toFixed(2))}×`;
    });
    for (const button of worldButtons) button.setAttribute('aria-pressed', String(button.dataset.layout === mode));
  }

  more.onclick = () => { options.hidden = !options.hidden; more.setAttribute('aria-expanded', String(!options.hidden)); more.textContent = options.hidden ? '更多' : '收起'; };
  play.onclick = () => {
    tour.toggle();
    updateControls();
  };
  previous.onclick = () => { tour.step(-1); updateControls(); };
  next.onclick = () => { tour.step(1); updateControls(); };
  for (const button of worldButtons) button.onclick = () => setLayout(button.dataset.layout);
  speed.onclick = () => { tour.speed = speeds[(speeds.indexOf(tour.speed) + 1) % speeds.length]; updateControls(); };
  direction.onclick = () => { tour.direction *= -1; updateControls(); };
  rotation.oninput = vertical.oninput = () => { tour.setOrbitSpeeds(Number(rotation.value), Number(vertical.value)); updateControls(); };
  byId('album-orbit-reset').onclick = () => { tour.setOrbitSpeeds(1, 3); updateControls(); };
  depth.oninput = () => { tour.setScatterDepth(Number(depth.value), tour.scatterDepthDirection); updateControls(); };
  forward.onclick = () => { tour.setScatterDepth(tour.scatterDepthSpeed, 1); updateControls(); };
  backward.onclick = () => { tour.setScatterDepth(tour.scatterDepthSpeed, -1); updateControls(); };
  byId('album-zoom-in').onclick = () => controls?.impulse(-1);
  byId('album-zoom-out').onclick = () => controls?.impulse(1);
  byId('album-reset').onclick = () => {
    tour.reset();
    if (world.mode === 'scatter') controls.flyTo([0, 0, 1650]);
    else tour.focus(0);
    updateControls();
  };

  function animate(now) {
    frame = 0;
    if (!world || !visible || transitioning || document.hidden || controls.paused) { last = 0; return; }
    const dt = last ? Math.min((now - last) / 1000, .05) : 1 / 60;
    last = now;
    tour.update(dt);
    controls.update(dt);
    world.update(dt, now);
    if (now - lastLabel > 130) { updateControls(); lastLabel = now; }
    wake();
  }
  function wake() {
    if (!frame && world && visible && !transitioning && !document.hidden && !controls.paused) frame = requestAnimationFrame(animate);
  }

  byId('album-gesture').textContent = gestureHint;
  status.hidden = true;
  dock.hidden = tourPanel.hidden = false;
  updateControls();
  window.addEventListener('pagehide', event => {
    if (event.persisted || !world) return;
    cancelAnimationFrame(frame);
    controls.dispose();
    world.dispose();
  });

  return {
    async prepareFirstFrame() {
      if (!world || !transitioning || !visible || world.renderer.info.render.calls) return;
      // Request the normal visible textures while the navigation veil covers the canvas.
      const now = performance.now();
      world.update(1 / 60, now);
      const deadline = now + 250;
      while (world && transitioning && visible && world.cache.pending.size &&
             !world.cache.entries.size && performance.now() < deadline && !document.hidden) {
        await new Promise(resolve => setTimeout(resolve, 16));
      }
      if (world && transitioning && visible) world.update(1 / 60, performance.now());
    },
    setTransitioning(value) {
      transitioning = value;
      cancelAnimationFrame(frame);
      frame = last = 0;
      if(!transitioning)wake();
    },
    setVisible(value) {
      if (!world) return;
      if (visible && !value) controls.cancel();
      visible = value;
      if (visible) wake();
      else {
        cancelAnimationFrame(frame);
        frame = last = 0;
      }
    }
  };
}
