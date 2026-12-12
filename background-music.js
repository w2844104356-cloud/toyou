(() => {
  'use strict';

  const VERSION = 'v17';
  if (window.__birthdayMusic) return;
  const audio = document.getElementById('background-music');
  const button = document.getElementById('music-toggle');
  const label = document.getElementById('music-toggle-label');
  const status = document.getElementById('music-status');
  const intro = document.getElementById('intro');
  const storageKey = 'birthday-background-music';
  const introPosition = .075;
  const urls = ['audio/canon-in-d-major.mp3?v=2', 'audio/canon-in-d-major.m4a?v=2']
    .map(path => new URL(path, document.baseURI).href);
  let source = 0;
  const pending = () => ['loading','retrying','buffering'].includes(phase);
  const active = () => pending() || phase === 'playing';
  let resumeOnReturn = false;
  let enabled = true;
  try { enabled = localStorage.getItem(storageKey) !== 'off'; } catch { /* session only */ }
  let countdown = !intro.hidden;
  let phase = 'idle', generation = 0, startTimer = 0, warmTimer = 0;
  let warm = false, warmAttempted = false, message = '';
  let seekTo = null, retryAt = introPosition;
  let bufferedEnd = 0;
  let lastAdvance = 0, lastTime = 0, lastReady = 0, loadActivity = 0, loadStarted = 0;
  let loopTail = -Infinity, loopRecovered = false;
  const events = [];
  const debug = new URLSearchParams(location.search).has('music-debug');
  function log(event, detail = {}) {
    const entry = {event, t: performance.now(), ...snapshot(), ...detail};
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
    const busy = pending();
    button.toggleAttribute('data-playing', live);
    button.setAttribute('aria-pressed', String(live));
    button.setAttribute('aria-busy', String(busy));
    button.dataset.playbackState = phase;
    button.dataset.resourceState = phase === 'error' || audio.error ? 'error' : audio.readyState >= 2 ? 'ready' : audio.src ? 'loading' : 'idle';
    const caption = countdown ? '音乐' :
      ({retrying:'重试中',loading:'加载中',buffering:'缓冲中',blocked:'点击播放',error:'点击重试'})[phase] || '音乐';
    if (label.textContent !== caption) label.textContent = caption;
    const action = countdown ? (enabled ? '取消蛋糕成形时播放' : '预约蛋糕成形时播放') :
      phase === 'blocked' ? '播放背景音乐' : phase === 'error' ? '重试背景音乐' :
      (live || busy) ? '关闭背景音乐' : '开启背景音乐';
    button.setAttribute('aria-label', action);
    if (status.textContent !== detail) status.textContent = detail;
  }
  function invalidate() {
    resumeOnReturn = false;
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
  function unavailable(reason, error) {
    if (!enabled || phase === 'error' || phase === 'blocked') return;
    retryAt = seekTo ?? (audio.currentTime || lastTime || introPosition);
    log('source-failure',{reason,code:error?.code,name:error?.name,message:error?.message});
    invalidate();
    audio.pause();
    audio.muted = false;
    if (source === 0) {
      source = 1;
      if (countdown) attach(retryAt);
      else start('fallback',retryAt);
    } else {
      render('error','两种音源均未能播放，请点击重试');
    }
  }
  function played() {
    if (countdown || warm || !enabled || audio.paused || audio.muted || audio.readyState < 3 ||
        !pending()) return;
    lastAdvance = performance.now();
    lastTime = audio.currentTime;
    render('playing','');
    log('play-confirmed');
  }

  // Progress can precede metadata. Bound even a stream that trickles indefinitely.
  function activity() {
    if (pending()) loadActivity = performance.now();
  }
  function check(token) {
    if (token !== generation || !active()) return;
    const now = performance.now();
    // Native media may keep running while background timeupdate events are throttled.
    if (phase === 'playing' && audio.currentTime !== lastTime && !audio.paused) {
      lastTime = audio.currentTime;
      lastAdvance = now;
    }
    if (audio.readyState > lastReady) activity();
    lastReady = audio.readyState;
    if (phase === 'playing' && now-lastAdvance > 1500) {
      if (audio.paused) {
        resumeOnReturn = document.hidden;
        render('paused','');
        return;
      }
      loadStarted = loadActivity = now;
      render('buffering','');
      log('no-advance');
    }
    if (pending()) {
      const idle = phase === 'buffering' ? 16000 : 10000;
      if (now-loadActivity >= idle || now-loadStarted >= 45000) {
        unavailable(audio.readyState < 3 ? 'network-timeout' : 'playback-timeout');
        return;
      }
    }
    startTimer = setTimeout(() => check(token), 1000);
  }
  function start(origin, at = introPosition, force = false) {
    if (countdown || !enabled) return;
    const token = invalidate();
    audio.muted = false;
    try { audio.volume = .28; } catch { /* system volume */ }
    loadStarted = loadActivity = performance.now();
    lastReady = bufferedEnd = 0;
    attach(at,force);
    render(origin === 'fallback' ? 'retrying' : 'loading','');
    log('play-request',{origin});
    const rejected = error => {
      if (token !== generation) return;
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
        invalidate();
        audio.pause();
        render('blocked','浏览器需要一次点击，请打开音乐');
        log('blocked',{name:error.name,message:error.message});
      } else if (error.name === 'AbortError') {
        log('interrupted',{message:error.message});
      } else unavailable('play-rejected',audio.error || error);
    };
    startTimer = setTimeout(() => check(token),1000);
    try {
      Promise.resolve(audio.play()).then(() => { if (token === generation) played(); },rejected);
    } catch (error) { rejected(error); }
  }
  function seekForOpening() {
    if (audio.readyState >= 3 && audio.currentTime !== introPosition) {
      try { audio.currentTime = introPosition; } catch (error) { log('seek-failed',{message:error.message}); }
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
    if (enabled && phase !== 'error') start('formation');
    else if (enabled) render();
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
    log('toggle');
    if (countdown) {
      setEnabled(!enabled);
      if (!enabled) { invalidate(); audio.pause(); audio.muted = false; }
      else { warmAttempted = false; warmFromGesture(event,true); }
      render('paused', enabled ? '蛋糕成形时播放音乐' : '已关闭背景音乐');
      return;
    }
    if (active() && (phase !== 'playing' || !audio.paused)) {
      setEnabled(false);
      invalidate();
      audio.pause();
      render('paused','');
      return;
    }
    setEnabled(true);
    const retry = phase === 'error' || !!audio.error;
    if (retry) source = 0;
    start('manual',retry ? retryAt : introPosition,retry);
  });
  audio.addEventListener('loadedmetadata', () => {
    activity();
    render();
  });
  // Seeking on metadata alone can stall WebKit before it has playable frames.
  audio.addEventListener('canplay', () => {
    if (seekTo !== null) {
      if (seekTo > 0 && seekTo < audio.duration && (seekTo > introPosition || audio.currentTime < seekTo)) {
        try { audio.currentTime = seekTo; } catch (error) { log('seek-failed',{message:error.message}); }
      }
      seekTo = null;
    }
    render();
  });
  for (const event of ['loadstart','loadedmetadata','loadeddata','canplay','progress','playing',
    'waiting','stalled','suspend','pause','ended','error']) {
    audio.addEventListener(event, () => {
      if (event === 'loadeddata' || event === 'canplay') activity();
      if (event === 'progress' && audio.networkState === 2) {
        const ranges = audio.buffered;
        const end = ranges.length ? ranges.end(ranges.length - 1) : 0;
        // Some engines emit progress heartbeats even after transfer has stopped.
        if (end > bufferedEnd || (!end && performance.now()-loadStarted < 6500)) activity();
        bufferedEnd = end;
      }
      if (event !== 'progress' || debug) log(event);
    });
  }
  audio.addEventListener('playing',played);
  audio.addEventListener('timeupdate', () => {
    if (countdown || warm || audio.paused || audio.muted) return;
    const t = audio.currentTime;
    if (audio.duration-t < 1.5) loopTail = performance.now();
    if (t > 2 && audio.duration-t > 2) loopRecovered = false;
    if (Math.abs(t-lastTime) > .04) {
      lastTime=t;
      lastAdvance=performance.now();
      if (phase === 'buffering' && !audio.seeking) played();
    }
  });
  audio.addEventListener('pause', () => {
    if (!audio.paused || warm || countdown || !active() || audio.error) return;
    if (document.hidden) {
      invalidate();
      resumeOnReturn = true;
      render('paused','');
    } else if (!recoverLoop(audio.ended) && !pending()) {
      invalidate();
      render('paused','');
    }
    log('native-pause');
  });
  audio.addEventListener('ended', () => { if (audio.ended) recoverLoop(true); });
  audio.addEventListener('error', () => {
    if (audio.error && (active() || countdown)) unavailable('media-error',audio.error);
  });
  function recheck() {
    log('visibility',{hidden:document.hidden});
    if (document.hidden || !enabled || countdown) return;
    if (resumeOnReturn || (audio.paused && phase === 'playing')) {
      if (!recoverLoop(audio.ended)) start('foreground');
    } else if (!audio.paused && audio.readyState >= 3 && audio.currentTime !== lastTime) played();
  }
  document.addEventListener('visibilitychange', recheck);
  window.addEventListener('pageshow', recheck);
  intro.addEventListener('birthday-countdown-start', () => {
    countdown = true;
    warmAttempted = false;
    invalidate();
    audio.pause();
    audio.muted = false;
    lastTime = 0;
    loopTail = -Infinity;
    seekForOpening();
    render('paused','');
  });
  intro.addEventListener('cakeFormationStart',endCountdown);
  // The opening watchdog also releases the page when its graphics are unavailable.
  intro.addEventListener('birthday-opening-end',endCountdown);
  window.addEventListener('click', warmFromGesture, {capture:true,passive:true});

  const snapshot = () => ({
    version:VERSION, playback:phase, countdown, enabled, source:audio.src, currentSrc:audio.currentSrc, fallback:source === 1,
    code:audio.error?.code ?? null, elapsedMs:loadStarted ? performance.now()-loadStarted : null,
    buffered:Array.from({length:audio.buffered.length},(_,i)=>[audio.buffered.start(i),audio.buffered.end(i)]),
    position:audio.currentTime, duration:Number.isFinite(audio.duration) ? audio.duration : null,
    paused:audio.paused, muted:audio.muted, readyState:audio.readyState, networkState:audio.networkState
  });
  window.__birthdayMusic = { version:VERSION, get state(){return snapshot();}, snapshot, events:()=>events.slice() };
  render();
})();
