(() => {
  const audio = document.getElementById('background-music');
  const button = document.getElementById('music-toggle');
  const label = document.getElementById('music-toggle-label');
  const status = document.getElementById('music-status');
  const intro = document.getElementById('intro');
  const source = 'audio/canon-in-d-major.mp3';
  const preference = 'birthday-background-music';
  const debug = new URLSearchParams(location.search).get('music-debug') === '1';
  // The first note crosses -60 dBFS at 0.088s in this MP3.
  const firstNoteOffset = 0.075;
  const volume = 0.28;
  const fadeOut = 400;
  const startupLimit = 10000;

  let state = 'paused';
  let countdown = !intro.hidden;
  let queued = false;
  let triedUnlock = false;
  let hasPlayed = false;
  let volumeSupported;
  let preferenceInSession;
  let resumePosition = firstNoteOffset;
  let pendingSeek;
  let attempt = 0;
  let startupTimer;
  let statusTimer;
  let animation = 0;
  let finishFade;
  let fadeIn = 0;

  function report(event, error, details) {
    if (!debug) return;
    const snapshot = {
      state, paused: audio.paused, muted: audio.muted, readyState: audio.readyState,
      currentTime: audio.currentTime, audioContextState: null,
      loaded: audio.readyState >= 2, canStart: !countdown, queued, ...details
    };
    if (error) console.warn('[birthday-music]', event, error.name, error.message, snapshot);
    else console.debug('[birthday-music]', event, snapshot);
  }

  function setState(next) {
    state = next;
    const audible = next === 'playing' || next === 'stopping';
    const busy = next === 'starting' || next === 'buffering';
    button.toggleAttribute('data-playing', audible);
    button.setAttribute('aria-busy', String(busy));
    button.setAttribute('aria-label', audible || next === 'buffering' ? '关闭背景音乐' :
      queued ? '取消倒计时后播放' : '开启背景音乐');
    label.textContent = busy ? '加载中' : queued ? '已预约' : '音乐';
    report('state-change');
  }

  function showStatus(message) {
    clearTimeout(statusTimer);
    status.textContent = message;
    if (message) statusTimer = setTimeout(() => { status.textContent = ''; }, 4000);
  }

  function readPreference() {
    if (preferenceInSession !== undefined) return preferenceInSession;
    try { return localStorage.getItem(preference); }
    catch { return null; }
  }

  function savePreference(value) {
    preferenceInSession = value;
    try { localStorage.setItem(preference, value); }
    catch { /* The control works without persistent storage. */ }
  }

  function seek(position) {
    try {
      audio.currentTime = position;
      pendingSeek = undefined;
    } catch (error) {
      pendingSeek = position;
      report('seek-deferred', error);
    }
  }

  function prepare() {
    if (audio.hasAttribute('src')) return;
    audio.preload = 'auto';
    audio.src = source;
    seek(firstNoteOffset);
  }

  function unlockFromGesture(event) {
    if (!event.isTrusted || !countdown || triedUnlock ||
        button.contains(event.target) || readPreference() === 'off') return;
    triedUnlock = true;
    // Prepare the same native element on existing gestures during the intro.
    // A muted play followed by a synchronous pause cannot advance the track.
    audio.muted = true;
    try {
      prepare();
      const authorization = audio.play();
      audio.pause();
      authorization?.then(
        () => report('silent-authorization-completed'),
        error => report('silent-authorization-aborted', error)
      );
    } catch (error) {
      report('silent-authorization-failed', error);
    }
  }

  function setVolume(value) {
    if (volumeSupported === false) return false;
    try {
      audio.volume = value;
      volumeSupported = Math.abs(audio.volume - value) < .001;
    } catch (error) {
      volumeSupported = false;
      report('volume-unavailable', error);
    }
    return volumeSupported;
  }

  function stopFade() {
    cancelAnimationFrame(animation);
    animation = 0;
    finishFade = undefined;
  }

  function fadeTo(target, duration, done) {
    stopFade();
    const from = audio.volume;
    if (volumeSupported === false || document.hidden || from === target) {
      setVolume(target);
      done?.();
      return;
    }
    finishFade = () => {
      stopFade();
      setVolume(target);
      done?.();
    };
    const started = performance.now();
    function step(now) {
      const fraction = Math.min(1, Math.max(0, (now - started) / duration));
      if (fraction === 1 || !setVolume(from + (target - from) * fraction)) finishFade();
      else animation = requestAnimationFrame(step);
    }
    animation = requestAnimationFrame(step);
  }

  function pause() {
    ++attempt;
    clearTimeout(startupTimer);
    stopFade();
    if (hasPlayed && !audio.error && !audio.seeking) resumePosition = audio.currentTime;
    audio.pause();
    setState('paused');
  }

  function playbackFailed(reason, error) {
    report(reason, error);
    pause();
    if (!countdown) showStatus('音乐暂时无法播放，请再次点击');
  }

  function waitForPlayback(currentAttempt) {
    clearTimeout(startupTimer);
    startupTimer = setTimeout(() => {
      if (attempt !== currentAttempt || (state !== 'starting' && state !== 'buffering')) return;
      playbackFailed('play-timeout', new DOMException('Audio did not become playable in 10 seconds.', 'TimeoutError'));
    }, startupLimit);
  }

  function confirmPlayback() {
    if ((state !== 'starting' && state !== 'buffering') ||
        countdown || audio.paused || audio.muted || audio.readyState < 2) return;
    clearTimeout(startupTimer);
    hasPlayed = true;
    showStatus('');
    setState('playing');
    if (fadeIn && audio.volume < volume) fadeTo(volume, fadeIn);
    fadeIn = 0;
  }

  function play(reason) {
    if (countdown || state === 'starting' || state === 'playing') return;
    if (state === 'stopping' && !audio.paused) {
      setState('playing');
      fadeTo(volume, 350);
      return;
    }
    const currentAttempt = ++attempt;
    const looping = reason === 'loop';
    fadeIn = looping ? 0 : hasPlayed ? 750 : reason === 'switch' ? 300 : 0;
    showStatus('');
    setState('starting');
    try {
      prepare();
      if (audio.error) {
        audio.load();
        seek(resumePosition);
      }
      if (!looping) setVolume(fadeIn ? .01 : volume);
      audio.muted = false;
      // The switch calls this directly from the trusted click, before yielding.
      const playback = audio.play();
      report('play-called', undefined, { reason });
      waitForPlayback(currentAttempt);
      playback?.then(() => {
        if (currentAttempt !== attempt) return;
        report('play-resolved');
        confirmPlayback();
      }, error => {
        if (currentAttempt === attempt) playbackFailed('play-rejected', error);
      });
    } catch (error) {
      if (currentAttempt === attempt) playbackFailed('play-threw', error);
    }
  }

  // The scene transition consumes clicks at document capture while it runs.
  // Handle this global control at window capture so the same click still works.
  window.addEventListener('click', event => {
    if (!event.composedPath().includes(button)) return;
    report('switch-click', undefined, { trusted: event.isTrusted });
    if (countdown) {
      queued = !queued;
      savePreference(queued ? 'on' : 'off');
      setState('paused');
      showStatus(queued ? '蛋糕开始成形时播放' : '');
      return;
    }
    if (state === 'playing' || state === 'buffering') {
      savePreference('off');
      if (state === 'buffering') pause();
      else {
        setState('stopping');
        fadeTo(0, fadeOut, pause);
      }
      return;
    }
    savePreference('on');
    if (state === 'starting') pause();
    play('switch');
  }, true);

  audio.addEventListener('playing', confirmPlayback);
  audio.addEventListener('loadedmetadata', () => {
    if (pendingSeek !== undefined) seek(pendingSeek);
  });
  audio.addEventListener('loadeddata', () => report('audio-loaded'));
  audio.addEventListener('timeupdate', () => {
    if (hasPlayed && !audio.seeking && !audio.error) resumePosition = audio.currentTime;
  });
  audio.addEventListener('waiting', () => {
    if (state !== 'playing' || audio.paused || audio.seeking) return;
    setState('buffering');
    waitForPlayback(attempt);
  });
  audio.addEventListener('pause', () => {
    if (!audio.paused || state === 'paused' || state === 'starting') return;
    const resumeLoop = state === 'playing' && audio.loop && audio.seeking && audio.currentTime < .25;
    pause();
    // Some WebKit builds rewind the track and pause while seeking.
    if (resumeLoop) {
      const loopAttempt = attempt;
      audio.addEventListener('seeked', () => {
        if (loopAttempt === attempt && audio.paused) play('loop');
      }, { once: true });
    }
  });
  audio.addEventListener('ended', () => {
    if (!audio.ended) return;
    const shouldLoop = audio.loop && state === 'playing';
    pause();
    if (shouldLoop) play('loop');
  });
  audio.addEventListener('error', () => {
    if (!audio.error) return;
    const names = ['MediaError', 'AbortError', 'NetworkError', 'DecodeError', 'NotSupportedError'];
    const error = { name: names[audio.error.code] || names[0],
      message: audio.error.message || 'Media element error ' + audio.error.code };
    if (state !== 'paused') playbackFailed('audio-error', error);
    else report('audio-load-failed', error);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && finishFade) finishFade();
  });

  function endCountdown() {
    if (!countdown) return;
    countdown = false;
    queued = false;
    showStatus('');
    setState(state);
  }

  intro.addEventListener('birthday-countdown-start', () => {
    countdown = true;
    queued = false;
    audio.muted = true;
    pause();
    showStatus('');
  });
  intro.addEventListener('cakeFormationStart', () => {
    endCountdown();
    if (readPreference() !== 'off') play('cake-formation');
  });
  intro.addEventListener('birthday-opening-end', endCountdown);
  document.addEventListener('click', unlockFromGesture, true);
  setState('paused');
  button.hidden = false;
  if (!location.hash || location.hash === '#birthday') {
    const preload = () => {
      if (readPreference() !== 'off') prepare();
    };
    if (window.requestIdleCallback) window.requestIdleCallback(preload, { timeout: 750 });
    else window.setTimeout(preload, 0);
  }
})();

