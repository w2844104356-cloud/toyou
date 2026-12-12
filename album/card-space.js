import { SpatialWorld } from './engine/world.js?v=20261203-p0';
import { MouseCamera } from './engine/mouse.js?v=20261126-mobile';
import { MemoryTour, timelineOverview } from './engine/flow.js?v=20261023-depth1';
import { finiteSlot } from './engine/spatial.js?v=20261019-library2';
import { makeBirthdayCards, usePaper } from './card-paper.js?v=7';

export { SpatialWorld };

export function openAlbum(section, greetings, { onReady = () => {}, onFailure = () => {}, trace = () => {} } = {}) {
  const byId = id => document.getElementById(id);
  const dataStart = performance.now();
  trace('T1', { source: 'page configuration', network: false });
  const cards = makeBirthdayCards(greetings);
  trace('T2', { cards: cards.length, durationMs: performance.now() - dataStart });
  const stage = byId('album-stage');
  const dock = byId('album-dock');
  const tourPanel = byId('album-tour');
  const options = byId('album-options');
  const worldButtons = [...section.querySelectorAll('[data-layout]')];
  const view = byId('card-dialog');
  const indexDialog = byId('album-card-index');
  if (typeof view.showModal !== 'function') throw new Error('This browser has no native card reader dialog');
  const indexButton = byId('album-index');
  const modeViews = new Map();
  const touchScreen = matchMedia('(pointer: coarse)').matches;
  const gestureHint = touchScreen ? '单指拖动 · 双指缩放 · 轻点贺卡' : '上下左右拖动 · 滚轮调远近 · 点卡片阅读';
  let world, controls, tour, reading = 0, frame = 0, last = 0, lastLabel = 0, visible = false;
  let transitioning = false;
  let firstFrame = false;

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
  const dialogEvents = new AbortController();
  for (const dialog of [view, indexDialog]) {
    dialog.addEventListener('close', closeReader, { signal: dialogEvents.signal });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    }, { signal: dialogEvents.signal });
  }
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

  function dispose() {
    cancelAnimationFrame(frame);
    frame = 0;
    dialogEvents.abort();
    if (view.open) view.close();
    if (indexDialog.open) indexDialog.close();
    document.body.classList.remove('card-open');
    dock.hidden = tourPanel.hidden = indexButton.hidden = true;
    controls?.dispose();
    world?.dispose();
    stage.replaceChildren();
    controls = world = null;
  }

  function fallback(error, phase) {
    dispose();
    onFailure(error, phase);
  }

  try {
    world = new SpatialWorld(stage, { touchScreen, trace });
    const hitTest = (x, y) => world.pickIndex(x, y);
    controls = new MouseCamera(world.canvas, world.camera, (x, y, hit = hitTest(x,y)) => {
      if (hit !== undefined) openCard(hit);
    }, hitTest);
    world.viewBase = controls.base;
    tour = new MemoryTour(world, controls);
    controls.onManual = () => { tour.interrupt(); world.focusId = null; world.releaseTransition(); };
    world.canvas.setAttribute('aria-label', `三维贺卡，${gestureHint}`);
    stage.addEventListener('engineerror', event => fallback(event.detail, 'context-lost'), { once: true, signal: dialogEvents.signal });
    // Let the page scroll into the album before the original wheel-to-dolly control takes over.
    stage.addEventListener('wheel', event => {
      const bounds = section.getBoundingClientRect();
      if (bounds.top > 32 || bounds.bottom < innerHeight * .7) event.stopPropagation();
    }, { capture: true, passive: true, signal: dialogEvents.signal });
    world.setPhotos(cards);
  } catch (error) {
    dispose();
    throw error;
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
    try {
      // Cached covers stay visible during input. Start the next full-size
      // decode and upload once the user finishes dragging or pinching.
      world.cache.refinementDeferred = !!controls.gesture;
      tour.update(dt);
      controls.update(dt);
      world.update(dt, now);
      if (!firstFrame && world.visible.some(item => item.drawnFrame === world.frame)) {
        firstFrame = true;
        trace('T12', { drawCalls: world.renderer.info.render.calls, texturedCards: world.visible.length });
        onReady();
      }
      if (now - lastLabel > 130) { updateControls(); lastLabel = now; }
    } catch (error) {
      fallback(error, world?.shaderError ? 'shader-failure' : 'render-failure');
      return;
    }
    wake();
  }
  function wake() {
    if (!frame && world && visible && !transitioning && !document.hidden && !controls.paused) frame = requestAnimationFrame(animate);
  }

  updateControls();
  const syncVisibility = () => {
    if (!world) return;
    world.cache.setSuspended(transitioning || !visible || document.hidden);
    if (visible && !transitioning && !document.hidden) wake();
    else {
      cancelAnimationFrame(frame);
      frame = last = 0;
    }
  };
  document.addEventListener('visibilitychange', syncVisibility, { signal: dialogEvents.signal });
  window.addEventListener('pageshow', syncVisibility, { signal: dialogEvents.signal });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) dispose();
  }, { signal: dialogEvents.signal });

  return {
    dispose,
    diagnostics: () => world?.frameSummary(),
    showControls() {
      if (!world) return;
      byId('album-gesture').textContent = gestureHint;
      dock.hidden = tourPanel.hidden = indexButton.hidden = false;
      world.cache.enableRefinement();
    },
    setTransitioning(value) {
      transitioning = value;
      syncVisibility();
    },
    setVisible(value) {
      if (!world) return;
      if (visible && !value) controls.cancel();
      visible = value;
      syncVisibility();
    }
  };
}
