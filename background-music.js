(() => {
  'use strict';

  const VERSION = 'v16';
  if (window.__birthdayMusic) return;
  const audio = document.getElementById('background-music');
  const button = document.getElementById('music-toggle');
  const label = document.getElementById('music-toggle-label');
  const status = document.getElementById('music-status');
  const intro = document.getElementById('intro');
  const storageKey = 'birthday-background-music';
  const introPosition = .075;
  const urls = ['audio/canon-in-d-major.m4a?v=2', 'audio/canon-in-d-major.mp3?v=2']
    .map(path => new URL(path, document.baseURI).href);
  const preferredSource = audio.canPlayType('audio/mp4') ? 0 : 1;
  let source = preferredSource;
  let enabled = true;
  try { enabled = localStorage.getItem(storageKey) !== 'off'; } catch { /* session only */ }
  let countdown = !intro.hidden;
  let phase = 'paused', generation = 0, startTimer = 0, warmTimer = 0;
  let warm = false, warmAttempted = false, message = '';
  let seekTo = null, retryAt = introPosition;
  let lastAdvance = 0, lastTime = 0, highWater = 0, loadActivity = 0, loadStarted = 0;
  let loopTail = -Infinity, loopRecovered = false;
  const events = [];
  const debug = new URLSearchParams(location.search).has('music-debug');
  function log(event, detail = {}) {
    const entry = {event, t: performance.now(), phase, position: audio.currentTime,
      muted:audio.muted, paused:audio.paused, readyState:audio.readyState, ...detail};
    events.push(entry);
    if (events.length > 500) events.shift();
    if (debug) console.debug('[birthday-music]',entry);
  }
  function setEnabled(value) {
    enabled = value;
    try { localStorage.setItem(storageKey, value ? 'on' : 'off'); } catch { /* session only */ }
  }
  function render(next = phase, detail = message) {
    phase = next;
    message = detail;
    const live = phase === 'playing' && !audio.paused && !audio.muted;
    const busy = phase === 'loading' || phase === 'buffering';
    button.toggleAttribute('data-playing', live);
    button.setAttribute('aria-pressed', String(live));
    button.setAttribute('aria-busy', String(busy));
    button.dataset.playbackState = phase;
    button.dataset.resourceState = audio.error ? 'error' : audio.readyState >= 1 ? 'ready' : audio.src ? 'loading' : 'idle';
    const caption = countdown ? '音乐' :
      ({loading:'加载中',buffering:'缓冲中',blocked:'点击播放',error:'点击重试'})[phase] || '音乐';
    if (label.textContent !== caption) label.textContent = caption;
    const action = countdown ? (enabled ? '取消蛋糕成形时播放' : '预约蛋糕成形时播放') :
      phase === 'blocked' ? '播放背景音乐' : phase === 'error' ? '重试背景音乐' :
      (live || busy) ? '关闭背景音乐' : '开启背景音乐';
    button.setAttribute('aria-label', action);
    if (status.textContent !== detail) status.textContent = detail;
  }
  function invalidate() {
    generation++;
    clearTimeout(startTimer);
    clearTimeout(warmTimer);
    warm = false;
    return generation;
  }
  function attach(at = introPosition, force = false) {
    const url = urls[source];
    if (audio.src === url && !force) return;
    seekTo = at;
    audio.preload = 'metadata';
    if (audio.src !== url) audio.src = url;
    else audio.load();
    log('source',{source:url});
  }
  function failure(detail, error) {
    retryAt = audio.currentTime || seekTo || introPosition;
    invalidate();
    audio.pause();
    audio.muted = false;
    render('error',detail);
    log('error',{detail,code:error?.code,name:error?.name});
  }
  function played() {
    if (countdown || warm || !enabled || audio.paused || audio.muted || audio.readyState < 2 ||
        !['loading','buffering'].includes(phase)) return;
    clearTimeout(startTimer);
    lastAdvance = performance.now();
    lastTime = audio.currentTime;
    render('playing','');
    log('playing');
  }
  function checkStart(token) {
    if (token !== generation || phase !== 'loading') return;
    const now = performance.now();
    if (now-loadActivity >= 8000 || now-loadStarted >= 24000) {
      failure(audio.readyState < 1 ? '音频下载无响应，请点击重试' :
        audio.readyState < 3 ? '音频数据不足，请点击重试' : '浏览器未开始播放，请点击重试');
    } else startTimer = setTimeout(() => checkStart(token),500);
  }
  function mediaError(error, code = error?.code) {
    if (!enabled || code === 1 || phase === 'error') return;
    if (source === 0 && (code === 3 || code === 4)) {
      const at = audio.currentTime || introPosition;
      invalidate();
      source = 1;
      if (countdown) { attach(at); render('paused',''); }
      else start('mp3-fallback',at);
      return;
    }
    failure(code === 3 ? '浏览器无法解码，请点击重试' :
      code === 4 ? '浏览器无法读取音源，请点击重试' : '音频连接中断，请点击重试',error);
  }
  function start(origin, at = introPosition, force = false) {
    if (countdown || !enabled) return;
    const token = invalidate();
    audio.muted = false;
    try { audio.volume = .28; } catch { /* system volume */ }
    attach(at,force);
    highWater = 0;
    loadStarted = loadActivity = performance.now();
    render('loading','');
    log('play-request',{origin});
    const rejected = error => {
      if (token !== generation) return;
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
        invalidate();
        render('blocked','浏览器需要一次点击，请打开音乐');
        log('blocked',{name:error.name});
      } else if (error.name === 'NotSupportedError') mediaError(audio.error,4);
      else if (error.name !== 'AbortError') failure('音乐无法播放，请点击重试',error);
    };
    try {
      // This call stays in the initiating click for manual starts.
      Promise.resolve(audio.play()).then(() => { if (token === generation) played(); },rejected);
      startTimer = setTimeout(() => checkStart(token),8000);
    } catch (error) { rejected(error); }
  }
  function seekForOpening() {
    if (audio.readyState >= 1) {
      try { audio.currentTime = introPosition; } catch { /* wait for metadata */ }
    }
  }
  function warmFromGesture(event, fromSwitch = false) {
    if (!event.isTrusted || !countdown || !enabled || warmAttempted || (!fromSwitch && button.contains(event.target))) return;
    warmAttempted = true;
    const token = generation;
    warm = true;
    audio.muted = true;
    attach();
    const done = () => {
      if (token !== generation || !warm) return;
      clearTimeout(warmTimer);
      warm = false;
      audio.pause();
      seekForOpening();
      audio.muted = false;
    };
    warmTimer = setTimeout(done,2500);
    try { Promise.resolve(audio.play()).then(done,done); } catch { done(); }
  }
  function endCountdown() {
    if (!countdown) return;
    if (warm) audio.pause();
    seekForOpening();
    countdown = false;
    log('formation');
    if (enabled) start('formation');
    else render('paused','');
  }
  function recoverLoop(ended) {
    if (!enabled || countdown || document.hidden || loopRecovered || audio.error ||
        (!ended && (audio.currentTime > .75 || performance.now()-loopTail > 2200))) return false;
    loopRecovered = true;
    if (ended) audio.currentTime = 0;
    start('loop-recovery');
    return true;
  }

  button.addEventListener('click', event => {
    if (countdown) {
      setEnabled(!enabled);
      if (!enabled) { invalidate(); audio.pause(); audio.muted = false; }
      else { warmAttempted = false; warmFromGesture(event,true); }
      render('paused', enabled ? '蛋糕成形时播放音乐' : '已关闭背景音乐');
      return;
    }
    if (['playing','loading','buffering'].includes(phase) && (phase !== 'playing' || !audio.paused)) {
      setEnabled(false);
      invalidate();
      audio.pause();
      render('paused','');
      return;
    }
    setEnabled(true);
    const retry = phase === 'error';
    if (retry) source = preferredSource;
    start('manual',retry ? retryAt : introPosition,retry);
  });
  audio.addEventListener('loadedmetadata', () => {
    loadActivity = performance.now();
    if (seekTo !== null) {
      if (seekTo > 0 && seekTo < audio.duration) audio.currentTime = seekTo;
      seekTo = null;
    }
    render();
  });
  audio.addEventListener('progress', () => {
    const end = audio.buffered.length ? audio.buffered.end(audio.buffered.length-1) : 0;
    if (end > highWater) { highWater = end; loadActivity = performance.now(); }
  });
  audio.addEventListener('playing',played);
  audio.addEventListener('timeupdate', () => {
    if (countdown || warm || audio.paused || audio.muted) return;
    const t = audio.currentTime;
    if (audio.duration-t < 1.5) loopTail = performance.now();
    if (t > 2 && audio.duration-t > 2) loopRecovered = false;
    if (Math.abs(t-lastTime) > .04) {
      lastTime=t;
      lastAdvance=performance.now();
      if (phase === 'buffering') played();
    }
  });
  for (const event of ['waiting','stalled']) audio.addEventListener(event, () => log(event));
  audio.addEventListener('pause', () => {
    if (!audio.paused || warm || countdown || !['playing','buffering'].includes(phase)) return;
    if (!recoverLoop(audio.ended)) render('paused','');
    log('native-pause');
  });
  audio.addEventListener('ended', () => { if (audio.ended) recoverLoop(true); });
  audio.addEventListener('error', () => { if (audio.error) mediaError(audio.error); });
  setInterval(() => {
    if (!enabled || countdown || document.hidden || audio.paused ||
        !['playing','buffering'].includes(phase)) return;
    const waited = performance.now()-lastAdvance;
    if (waited > 22000) failure('音频缓冲已中断，请点击重试');
    else if (waited > 1200 && phase === 'playing' && audio.readyState < 3) {
      render('buffering','');
      log('buffering');
    }
  },300);
  document.addEventListener('visibilitychange', () => {
    log('visibility',{hidden:document.hidden});
    if (document.hidden) return;
    lastAdvance=performance.now();
    if (audio.paused && ['playing','buffering'].includes(phase) && !recoverLoop(audio.ended)) render('paused','');
    else if (!audio.paused && audio.readyState >= 3) played();
  });
  intro.addEventListener('birthday-countdown-start', () => {
    countdown = true;
    warmAttempted = false;
    invalidate();
    audio.pause();
    audio.muted = false;
    seekForOpening();
    render('paused','');
  });
  intro.addEventListener('cakeFormationStart',endCountdown);
  // The opening watchdog also releases the page when its graphics are unavailable.
  intro.addEventListener('birthday-opening-end',endCountdown);
  window.addEventListener('click', warmFromGesture, {capture:true,passive:true});

  const snapshot = () => ({
    version:VERSION, playback:phase, countdown, enabled, source:audio.currentSrc,
    position:audio.currentTime, duration:Number.isFinite(audio.duration) ? audio.duration : null,
    paused:audio.paused, muted:audio.muted, readyState:audio.readyState, networkState:audio.networkState
  });
  window.__birthdayMusic = { version:VERSION, get state(){return snapshot();}, snapshot, events:()=>events.slice() };
  render();
})();
