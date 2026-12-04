function installSceneTransitions(scenes, veil, prepareScene, setTransitioning = () => {}) {
  const settleDelay = 160;
  const nightStart = scenes.length - 2;
  const openingScenes = scenes.slice(0, nightStart);
  const localInput = '#album-stage .space-canvas, .album-basic-track, input, textarea, select, [contenteditable]';
  let running = false;
  let lastWheel = -Infinity;
  let settleTimer;
  let swipe;
  let gestureFrame = 0, gestureTop;

  const screenHeight = () => document.documentElement.clientHeight;
  const canNavigate = () => !document.body.classList.contains('intro-active') && !document.body.classList.contains('card-open');
  const requiresLink = index => scenes[index]?.hasAttribute('data-manual-navigation');
  const scrollInstantly = top => window.scrollTo({ top, behavior: 'instant' });
  function queueGestureScroll(top) {
    gestureTop = top;
    if (!gestureFrame) gestureFrame = requestAnimationFrame(() => {
      gestureFrame = 0;
      scrollInstantly(gestureTop);
    });
  }

  function nextFrame() {
    return new Promise(resolve => {
      const frame = requestAnimationFrame(now => { clearTimeout(timer); resolve(now); });
      const timer = setTimeout(() => { cancelAnimationFrame(frame); resolve(performance.now()); }, 100);
    });
  }
  const afterPaint = async () => { await nextFrame(); await nextFrame(); };

  function fadeVeil(keyframes, options) {
    if (document.hidden || typeof veil.animate !== 'function') return Promise.resolve();
    const animation = veil.animate(keyframes, options);
    return new Promise(resolve => {
      const done = () => { clearTimeout(timer); resolve(); };
      // An interrupted compositor may never settle Animation.finished.
      // Commit the requested end state so the veil cannot cover usable content.
      const timer = setTimeout(() => {
        try { animation.finish(); } catch { /* Continue when the compositor discarded it. */ }
        done();
      }, options.duration + 120);
      animation.finished.then(done, done);
    });
  }

  // On first entry a new scene may miss its first compositor deadline.
  // Give it a short, bounded opportunity to present before uncovering it.
  const presented = new WeakSet();
  async function waitForDestination(section) {
    if (presented.has(section)) return afterPaint();
    const deadline = performance.now() + 160;
    let previous = await nextFrame();
    let stable = 0;
    do {
      const now = await nextFrame();
      stable = now - previous <= 36 ? stable + 1 : 0;
      previous = now;
    } while (stable < 2 && previous < deadline);
    presented.add(section);
  }

  function currentScene() {
    const middle = screenHeight() / 2;
    return scenes.findIndex(scene => {
      const { top, bottom } = scene.getBoundingClientRect();
      return top <= middle && bottom > middle;
    });
  }

  function adjacentScene(index, direction) {
    const destination = index + direction;
    if (index < 0 || Math.min(index, destination) >= nightStart) return;
    return scenes[destination];
  }

  function roomToScroll(section, direction) {
    const { top, bottom } = section.getBoundingClientRect();
    return direction > 0 ? bottom - screenHeight() : -top;
  }

  async function moveTo(section, { fromLink = false, alignEnd = false, portal = false } = {}) {
    if (running || !canNavigate()) return;
    running = true;
    cancelAnimationFrame(gestureFrame);
    gestureFrame = 0;
    window.clearTimeout(settleTimer);
    scrollInstantly(window.scrollY);
    veil.classList.toggle('is-portal', portal);
    veil.hidden = false;

    try {
      setTransitioning(true);
      await afterPaint();
      // Keep the destination eligible for rasterization beneath the cover.
      const covered = .998;
      await fadeVeil([{ opacity: 0 }, { opacity: covered }], {
        duration: 245, easing: 'ease-in-out', fill: 'forwards'
      });

      // Move the document only while the veil completely covers the viewport.
      if (fromLink && location.hash !== `#${section.id}`) history.pushState(null, '', `#${section.id}`);
      const { top, bottom } = section.getBoundingClientRect();
      scrollInstantly(window.scrollY + (alignEnd ? bottom - screenHeight() : top));
      section.querySelector('h1, h2').focus({ preventScroll: true });

      // Navigation only presents the ready DOM. Optional decoration loads independently.
      prepareScene(section);
      await waitForDestination(section);

      await fadeVeil([{ opacity: covered }, { opacity: 0 }], {
        duration: 370, easing: 'cubic-bezier(.22,.7,.38,1)', fill: 'forwards'
      });
    } finally {
      veil.hidden = true;
      veil.classList.remove('is-portal');
      veil.getAnimations?.().forEach(animation => animation.cancel());
      running = false;
      setTransitioning(false);
    }
  }

  openingScenes.forEach(section => section.classList.add('has-scene-transition'));

  function step(direction, distance, repeat = false) {
    const index = currentScene();
    if (requiresLink(index)) return true;
    const destination = adjacentScene(index, direction);
    if (!destination) return false;
    const remaining = roomToScroll(scenes[index], direction);
    if (remaining > 2) scrollInstantly(window.scrollY + direction * Math.min(remaining, distance));
    else if (!repeat) moveTo(destination);
    return true;
  }

  window.addEventListener('wheel', event => {
    if (event.ctrlKey || !canNavigate()) return;
    const now = performance.now();
    if (running || now - lastWheel < settleDelay) {
      event.preventDefault();
      event.stopPropagation();
      lastWheel = now;
      return;
    }
    const delta = Math.abs(event.deltaY);
    if (delta <= Math.abs(event.deltaX) || event.target.closest(localInput)) return;
    const distance = delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? screenHeight() : 1);
    if (step(Math.sign(event.deltaY), distance)) {
      event.preventDefault();
      if (running) lastWheel = now;
    }
  }, { capture: true, passive: false });

  window.addEventListener('touchstart', event => {
    swipe = null;
    if (running || !canNavigate() || event.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1) {
      return;
    }
    const index = currentScene();
    if (index < 0 || index > nightStart || requiresLink(index) || event.target.closest(`${localInput}, [data-scene-drag]`)) return;
    if (!scenes[index].contains(event.target)) return;
    const { clientX, clientY } = event.touches[0];
    swipe = { x: clientX, y: clientY, top: window.scrollY, index };
  }, { capture: true, passive: true });

  window.addEventListener('touchmove', event => {
    if (!swipe || running || event.touches.length !== 1) return;
    const { clientX, clientY } = event.touches[0];
    const rise = swipe.y - clientY;
    if (!swipe.direction) {
      const across = Math.abs(clientX - swipe.x);
      if (across > 8 && across >= Math.abs(rise)) { swipe = null; return; }
      if (Math.abs(rise) < 4 || Math.abs(rise) <= across) return;
      swipe.direction = Math.sign(rise);
      swipe.destination = adjacentScene(swipe.index, swipe.direction);
      if (!swipe.destination) { swipe = null; return; }
      swipe.remaining = roomToScroll(scenes[swipe.index], swipe.direction);
    }
    if (event.cancelable) event.preventDefault();
    const distance = Math.max(0, swipe.direction * rise);
    if (swipe.remaining > 2) {
      queueGestureScroll(swipe.top + swipe.direction * Math.min(swipe.remaining, distance));
    } else if (distance >= 36) {
      const destination = swipe.destination;
      swipe = null;
      moveTo(destination);
    }
  }, { capture: true, passive: false });
  const endSwipe = () => { swipe = null; };
  window.addEventListener('touchend', endSwipe, { passive: true });
  window.addEventListener('touchcancel', endSwipe, { passive: true });

  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || !canNavigate()) return;
    const space = event.key === ' ' && !event.target.closest('button, a, summary');
    const previous = event.key === 'PageUp' || event.key === 'ArrowUp' || (space && event.shiftKey);
    const next = event.key === 'PageDown' || event.key === 'ArrowDown' || (space && !event.shiftKey);
    if ((!next && !previous) || event.target.closest(localInput)) return;
    const distance = event.key.startsWith('Arrow') ? 40 : screenHeight() * .9;
    if (running || step(previous ? -1 : 1, distance, event.repeat)) event.preventDefault();
  });

  document.addEventListener('click', event => {
    if (running) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !canNavigate()) return;
    const link = event.target.closest('a[href]');
    if (!link || link.pathname !== location.pathname || link.origin !== location.origin) return;
    const to = scenes.findIndex(section => link.hash === `#${section.id}`);
    const source = link.closest('.scene');
    const from = source ? scenes.indexOf(source) : currentScene();
    if (to < 0 || from < 0 || to === from || Math.min(from, to) >= nightStart) return;
    event.preventDefault();
    moveTo(scenes[to], { fromLink: true, portal: link.hasAttribute('data-scene-portal') });
  }, { capture: true });

  // The browser scrollbar can still place the document between sections. Resolve it once the drag ends.
  window.addEventListener('scroll', () => {
    window.clearTimeout(settleTimer);
    if (running || !canNavigate()) return;
    settleTimer = window.setTimeout(() => {
      if (running || !canNavigate()) return;
      const height = screenHeight();
      for (let index = 1; index <= nightStart; index++) {
        const top = scenes[index].getBoundingClientRect().top;
        if (top <= 2 || top >= height - 2) continue;
        if (top < height / 2) moveTo(scenes[index]);
        else moveTo(scenes[index - 1], { alignEnd: true });
        break;
      }
    }, settleDelay);
  }, { passive: true });
}
