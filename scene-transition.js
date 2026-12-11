function installSceneTransitions(scenes, veil, prepareScene, setTransitioning = () => {}) {
  const settleDelay = 160;
  const nightStart = scenes.length - 2;
  const openingScenes = scenes.slice(0, nightStart);
  const localInput = '#album-stage .space-canvas, .album-basic-track, input, textarea, select, [contenteditable]';
  const covered = .998;
  const transitionLimit = 1600;
  const recoveryFade = 145;
  const presented = new WeakSet();
  const debug = new URLSearchParams(location.search).get('scene-debug') === '1';
  const records = [];
  const longTasks = [];
  let active;
  let lastWheel = -Infinity;
  let settleTimer;
  let swipe;
  let gestureFrame = 0, gestureTop;

  const screenHeight = () => document.documentElement.clientHeight;
  const canNavigate = () => !document.body.classList.contains('intro-active') && !document.body.classList.contains('card-open');
  const requiresLink = index => scenes[index]?.hasAttribute('data-manual-navigation');
  const scrollInstantly = top => window.scrollTo({ top, behavior: 'instant' });
  function remember(list, value) {
    list.push(value);
    if (list.length > 120) list.shift();
  }

  if (debug) {
    const hasLongTasks = window.PerformanceObserver?.supportedEntryTypes?.includes('longtask') ?? false;
    if (hasLongTasks) {
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) remember(longTasks, {
          at: entry.startTime, duration: entry.duration
        });
      });
      observer.observe({ type: 'longtask' });
    }
    document.addEventListener('webglcontextlost', event => {
      active?.events.push({ type: event.type, at: performance.now(), element: event.target.id });
    }, true);
    document.addEventListener('error', event => {
      const url = event.target.currentSrc || event.target.src || event.target.href;
      if (url) active?.events.push({ type: 'resource-error', at: performance.now(), url });
    }, true);
    window.birthdaySceneTransitions = () => ({
      state: active?.state ?? 'IDLE',
      supportsLongTasks: hasLongTasks,
      records: records.map(record => ({
        ...record,
        longTasks: hasLongTasks ? longTasks.filter(task => task.at < record.endedAt &&
          task.at + task.duration >= record.startedAt) : null
      }))
    });
  }

  function queueGestureScroll(top) {
    gestureTop = top;
    if (!gestureFrame) gestureFrame = requestAnimationFrame(() => {
      gestureFrame = 0;
      scrollInstantly(gestureTop);
    });
  }

  // One cancellable wait at a time per transition. Its deadline uses wall time.
  function wait(tx, limit, subscribe) {
    return new Promise(resolve => {
      let unsubscribe;
      const finish = result => {
        if (tx.stopWait !== finish) return;
        tx.stopWait = null;
        clearTimeout(timer);
        unsubscribe?.();
        resolve(result);
      };
      const timer = setTimeout(() => finish('timeout'), limit);
      tx.stopWait = finish;
      unsubscribe = subscribe?.(finish);
    });
  }

  function nextFrame(tx) {
    return wait(tx, 100, done => {
      const frame = requestAnimationFrame(() => done('frame'));
      return () => cancelAnimationFrame(frame);
    });
  }

  async function waitForPaint(tx, minimum, warmUp = false) {
    const deadline = performance.now() + 160;
    let frames = 0;
    let previous = performance.now();
    while (tx.state === 'TRANSITIONING') {
      const result = await nextFrame(tx);
      if (result !== 'frame') return result;
      const now = performance.now();
      const gap = now - previous;
      tx.maxPaintGapMs = Math.max(tx.maxPaintGapMs, gap);
      frames = warmUp && gap > 36 ? 0 : frames + 1;
      previous = now;
      if (frames >= minimum || now >= deadline) return 'painted';
    }
  }

  function note(tx, stage, error) {
    if (debug) tx.events.push({ type: stage, at: performance.now(), message: String(error) });
  }

  function cancelFade(tx) {
    const animation = tx.animation;
    tx.animation = null;
    try {
      animation?.cancel();
    } catch (error) {
      // A discarded animation must not leave its forwards fill above the page.
      veil.style.setProperty('display', 'none', 'important');
      note(tx, 'animation-cleanup', error);
    }
  }

  async function fadeVeil(tx, from, to, duration, easing) {
    const startedAt = performance.now();
    const animation = tx.animation = veil.animate([{ opacity: from }, { opacity: to }], {
      duration, easing, fill: 'forwards'
    });
    // Start on the document timeline immediately. A pending play task may
    // otherwise wait on the compositor before the opacity curve even begins.
    const timelineStart = animation.timeline?.currentTime;
    if (typeof timelineStart === 'number') animation.startTime = timelineStart;
    const atTimelineEnd = () => animation.playState === 'finished' &&
      animation.effect?.getComputedTiming().progress === 1;
    const result = await wait(tx, duration + 200, done => {
      const finished = () => done('finished');
      const cancelled = () => done('cancelled');
      animation.addEventListener('finish', finished);
      animation.addEventListener('cancel', cancelled);
      animation.finished.then(finished, cancelled);
      return () => {
        animation.removeEventListener('finish', finished);
        animation.removeEventListener('cancel', cancelled);
      };
    });
    tx.animationMs += performance.now() - startedAt;
    // WebKit can report stale computed opacity and defer the finish event
    // after the animation timeline has reached its endpoint.
    if (tx.state === 'TRANSITIONING' && (result === 'finished' || result === 'timeout') && atTimelineEnd()) {
      tx.endpoints.push({ phase: tx.phase, signal: result === 'finished' ? 'finish' : 'timeline', at: performance.now() });
      veil.style.opacity = to;
      cancelFade(tx);
      return 'finished';
    }
    if (debug && tx.state === 'TRANSITIONING') {
      tx.events.push({
        type: 'animation-not-complete', phase: tx.phase, at: performance.now(),
        result, playState: animation.playState, pending: animation.pending,
        startTime: animation.startTime, currentTime: animation.currentTime,
        progress: animation.effect?.getComputedTiming().progress
      });
    }
    return result === 'finished' ? 'unconfirmed-endpoint' : result;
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

  function commit(tx) {
    if (tx.committed) return;
    const { section, fromLink, alignEnd } = tx;
    const hash = `#${section.id}`;
    if (fromLink && location.hash !== hash) {
      try {
        history.pushState(null, '', hash);
      } catch (error) {
        note(tx, 'history', error);
        location.hash = hash;
      }
    }
    try {
      const { top, bottom } = section.getBoundingClientRect();
      scrollInstantly(window.scrollY + (alignEnd ? bottom - screenHeight() : top));
    } catch (error) {
      note(tx, 'scroll', error);
      section.scrollIntoView({ block: alignEnd ? 'end' : 'start', behavior: 'instant' });
    }
    tx.committed = true;
    tx.committedAt = performance.now();
    try {
      section.querySelector('h1, h2')?.focus({ preventScroll: true });
    } catch (error) {
      note(tx, 'focus', error);
    }
  }

  function prepare(tx) {
    try {
      prepareScene(tx.section);
    } catch (error) {
      note(tx, 'optional-scene-preparation', error);
    }
  }

  function finish(tx) {
    if (active !== tx) return;
    if (tx.state === 'TRANSITIONING') tx.state = 'COMPLETED';
    // Release ownership before calling browser animation APIs or scene code.
    active = null;
    clearTimeout(tx.deadline);
    tx.stopWait?.('stopped');
    veil.hidden = true;
    veil.classList.remove('is-portal');
    cancelFade(tx);
    veil.style.removeProperty('opacity');
    veil.style.removeProperty('transition');
    try {
      setTransitioning(false);
    } catch (error) {
      note(tx, 'resume-scene', error);
    }
    if (debug) {
      const endedAt = performance.now();
      remember(records, {
        from: tx.from, to: tx.section.id, state: tx.state, phase: tx.phase,
        reason: tx.reason, startedAt: tx.startedAt, committedAt: tx.committedAt ?? null, endedAt,
        durationMs: endedAt - tx.startedAt, animationMs: tx.animationMs,
        maxPaintGapMs: tx.maxPaintGapMs, events: tx.events, endpoints: tx.endpoints
      });
    }
  }

  async function recover(tx, reason, immediate = false) {
    if (active !== tx) return;
    if (tx.state === 'FALLBACK') {
      if (immediate) finish(tx);
      return;
    }
    tx.state = 'FALLBACK';
    tx.reason = reason;
    tx.stopWait?.('stopped');
    try {
      const opacity = Number(getComputedStyle(veil).opacity);
      veil.style.opacity = opacity;
      cancelFade(tx);
      if (!tx.committed) {
        commit(tx);
        prepare(tx);
      }
      if (!immediate && !document.hidden && opacity > .01) {
        // A short CSS fade can still uncover the page if WAAPI was interrupted.
        void veil.offsetWidth;
        veil.style.transition = `opacity ${recoveryFade}ms ease-out`;
        veil.style.opacity = 0;
        await wait(tx, recoveryFade + 40);
      }
    } catch (error) {
      note(tx, 'recovery', error);
    } finally {
      finish(tx);
    }
  }

  async function moveTo(section, { fromLink = false, alignEnd = false, portal = false } = {}) {
    if (active || !canNavigate()) return;
    const tx = {
      section, fromLink, alignEnd, state: 'TRANSITIONING', phase: 'start',
      from: debug ? scenes[currentScene()]?.id : undefined,
      startedAt: performance.now(), animationMs: 0, maxPaintGapMs: 0, events: [], endpoints: []
    };
    active = tx;
    tx.deadline = setTimeout(() => recover(tx, 'transaction-timeout', true), transitionLimit);
    try {
      cancelAnimationFrame(gestureFrame);
      gestureFrame = 0;
      swipe = null;
      clearTimeout(settleTimer);
      scrollInstantly(window.scrollY);
      veil.style.removeProperty('display');
      veil.classList.toggle('is-portal', portal);
      veil.hidden = false;
      setTransitioning(true);
      if (document.hidden) return recover(tx, 'document-hidden', true);
      if (typeof veil.animate !== 'function') return recover(tx, 'animation-unavailable');
      const opening = await waitForPaint(tx, 2);
      if (tx.state !== 'TRANSITIONING') return;
      if (opening !== 'painted') note(tx, 'opening-frame-wait', opening);

      tx.phase = 'cover';
      const cover = await fadeVeil(tx, 0, covered, 245, 'ease-in-out');
      if (tx.state !== 'TRANSITIONING') return;
      if (cover !== 'finished') return recover(tx, `cover-${cover}`);

      tx.phase = 'destination';
      commit(tx);
      // Scroll exposes real HTML immediately. Decoration is optional.
      prepare(tx);
      const painted = await waitForPaint(tx, presented.has(section) ? 2 : 3, !presented.has(section));
      if (tx.state !== 'TRANSITIONING') return;
      if (painted === 'painted') presented.add(section);
      else note(tx, 'destination-frame-wait', painted);

      tx.phase = 'reveal';
      const reveal = await fadeVeil(tx, covered, 0, 370, 'cubic-bezier(.22,.7,.38,1)');
      if (tx.state !== 'TRANSITIONING') return;
      if (reveal !== 'finished') return recover(tx, `reveal-${reveal}`);
      finish(tx);
    } catch (error) {
      note(tx, tx.phase, error);
      return recover(tx, `${tx.phase}-exception`);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active) recover(active, 'document-hidden', true);
  });
  window.addEventListener('pagehide', () => {
    if (active) recover(active, 'page-hidden', true);
  });
  window.addEventListener('popstate', () => {
    if (!active) return;
    active.state = 'INTERRUPTED';
    active.reason = 'history-navigation';
    finish(active);
  });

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
    if (active || now - lastWheel < settleDelay) {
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
      if (active) lastWheel = now;
    }
  }, { capture: true, passive: false });

  window.addEventListener('touchstart', event => {
    swipe = null;
    if (active || !canNavigate() || event.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1) {
      return;
    }
    const index = currentScene();
    if (index < 0 || index > nightStart || requiresLink(index) || event.target.closest(`${localInput}, [data-scene-drag]`)) return;
    if (!scenes[index].contains(event.target)) return;
    const { clientX, clientY } = event.touches[0];
    swipe = { x: clientX, y: clientY, top: window.scrollY, index };
  }, { capture: true, passive: true });

  window.addEventListener('touchmove', event => {
    if (!swipe || active || event.touches.length !== 1) return;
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
    if (active || step(previous ? -1 : 1, distance, event.repeat)) event.preventDefault();
  });

  document.addEventListener('click', event => {
    if (active) {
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
    if (active || !canNavigate()) return;
    settleTimer = window.setTimeout(() => {
      if (active || !canNavigate()) return;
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
