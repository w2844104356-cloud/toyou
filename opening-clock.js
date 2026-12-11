// The text clock starts with the document. Deferred scripts only enhance it.
(() => {
  const overlay = document.getElementById('intro');
  const number = document.getElementById('intro-number');
  const progress = document.getElementById('intro-progress');
  const duration = 6000;
  const animationStallLimit = 4000;
  const animationHardLimit = 14000;
  let started = 0, active = false, released = false, tickTimer, deadline, watchdog, onExpire, onRecover;
  let animationStarted, lastAnimationFrame;
  const elapsed = () => Math.min(duration, Math.max(0, Date.now() - started));
  function release(fallback) {
    if (released) return;
    // The recovery hook also performs normal teardown and may reenter release().
    released = true;
    active = false;
    clearInterval(tickTimer);
    clearTimeout(deadline);
    clearTimeout(watchdog);
    overlay.hidden = true;
    document.body.classList.remove('intro-active');
    overlay.dispatchEvent(new Event('birthday-opening-end'));
    if (fallback) {
      document.getElementById('birthday').classList.add('hero-no-canvas');
      if (onRecover) onRecover();
    }
  }
  function finish() {
    if (!active) return;
    active = false;
    clearInterval(tickTimer);
    clearTimeout(deadline);
    progress.style.transform = 'scaleX(1)';
    if (!onExpire) { release(true); return; }
    // Slow drawing can stretch the morph because each frame advances a
    // bounded step. Watch for a stall without cutting off a moving cake.
    animationStarted = lastAnimationFrame = performance.now();
    watchdog = setTimeout(watchAnimation, animationStallLimit);
    try { onExpire(); } catch (error) {
      console.warn('Birthday opening could not animate', error);
      release(true);
    }
  }
  function watchAnimation() {
    const deadline = Math.min(animationStarted + animationHardLimit, lastAnimationFrame + animationStallLimit);
    const remaining = deadline - performance.now();
    if (remaining <= 0) release(true);
    else watchdog = setTimeout(watchAnimation, remaining);
  }
  function tick() {
    if (!active) return;
    const gone = elapsed();
    if (gone >= duration) { finish(); return; }
    const label = String(5 - Math.floor(gone / 1200));
    if (number.textContent !== label) number.textContent = label;
    progress.style.transform = 'scaleX(' + gone / duration + ')';
  }
  function start() {
    clearInterval(tickTimer);
    clearTimeout(deadline);
    clearTimeout(watchdog);
    active = true;
    released = false;
    started = Date.now();
    overlay.hidden = false;
    overlay.classList.remove('is-opening', 'particles-painted');
    overlay.dataset.particles = 'svg';
    document.body.classList.add('intro-active');
    tick();
    tickTimer = setInterval(tick, 100);
    deadline = setTimeout(tick, duration);
    overlay.dispatchEvent(new Event('birthday-countdown-start'));
  }
  window.birthdayOpening = {
    start, finish, release, elapsed,
    noteFrame() { if (!active && !released) lastAnimationFrame = performance.now(); },
    get active() { return active; },
    attach(expire, recover) { onExpire = expire; onRecover = recover; }
  };
  document.getElementById('skip-intro').addEventListener('click', finish);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  if (!location.hash || location.hash === '#birthday') start();
  else release(false);
})();

// These later pages keep their existing styles without blocking the first paint.
for (const style of document.querySelectorAll('link[data-scene-style]')) {
  const activate = () => { style.media = 'all'; };
  if (style.sheet) activate();
  else style.addEventListener('load', activate, { once: true });
}

// Native links and text cards remain usable even while the shared application
// script is still downloading. Bound that wait independently of the application.
(() => {
  const script = document.querySelector('script[src^="site-runtime.js"]');
  const panel = document.getElementById('album-loading');
  const status = document.getElementById('album-status');
  const retry = document.getElementById('album-retry');
  let timer, failed = false, opened = false;
  const ready = () => typeof window.birthdayAlbumDiagnostics === 'function';
  function check() {
    if (!opened || ready()) return;
    status.textContent = '三维空间启动超时，贺卡可继续阅读。';
    retry.textContent = '重新加载三维空间';
    panel.hidden = retry.hidden = false;
  }
  function enter() {
    if (opened || ready()) return;
    opened = true;
    if (failed) check();
    else timer = setTimeout(check, 5000);
  }
  function onClick(event) {
    if (event.target.closest('a[href="#wishes"]')) enter();
  }
  function onHash() { if (location.hash === '#wishes') enter(); }
  function reload(event) {
    if (ready()) return;
    event.stopImmediatePropagation();
    location.reload();
  }
  document.addEventListener('click',onClick,true);
  window.addEventListener('hashchange',onHash);
  retry.addEventListener('click',reload,true);
  const viewport = typeof IntersectionObserver === 'function' ?
    new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) enter(); },
      { rootMargin: '-45% 0px -45% 0px' }) : null;
  viewport?.observe(document.getElementById('wishes'));
  script?.addEventListener('error', () => { failed = true; check(); }, { once: true });
  script?.addEventListener('load', () => {
    if (!ready()) { failed = true; check(); return; }
    clearTimeout(timer);
    document.removeEventListener('click',onClick,true);
    window.removeEventListener('hashchange',onHash);
    retry.removeEventListener('click',reload,true);
    viewport?.disconnect();
    if (retry.textContent === '重新加载三维空间') panel.hidden = retry.hidden = true;
  }, { once: true });
  onHash();
})();
