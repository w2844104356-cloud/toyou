(() => {
  const audio = document.getElementById('background-music');
  const button = document.getElementById('music-toggle');
  const intro = document.getElementById('intro');
  const source = 'audio/canon-in-d-major.mp3';
  // The first note crosses -60 dBFS at 0.088s in this MP3.
  const firstNoteOffset = 0.075;
  const preference = 'birthday-background-music';
  const volume = 0.28;
  const fadeIn = 1500;
  const fadeOut = 400;

  let state = 'paused';
  let attempt = 0;
  let canSetVolume;
  let animation = 0;
  let finishFade;
  let countdown = !intro.hidden;
  let hasPlayed = false;
  let triedUnlock = false;
  let context;
  let gain;

  function setState(next) {
    state = next;
    const audible = next === 'playing' || next === 'stopping';
    button.toggleAttribute('data-playing', audible);
    button.setAttribute('aria-label', audible ? '关闭背景音乐' : '开启背景音乐');
    button.setAttribute('aria-busy', String(next === 'starting'));
  }

  function readPreference() {
    try { return localStorage.getItem(preference); }
    catch { return null; }
  }

  function savePreference(value) {
    try { localStorage.setItem(preference, value); }
    catch { /* Playback still works if storage is unavailable. */ }
  }

  function prepare() {
    if (audio.hasAttribute('src')) return;
    audio.preload = 'auto';
    audio.src = source;
    audio.currentTime = firstNoteOffset;
  }

  function unlockFromGesture(event) {
    if (!event.isTrusted || !countdown || triedUnlock || readPreference() === 'off') return;
    triedUnlock = true;
    prepare();
    // Authorize this media element on browsers that gate it separately from
    // Web Audio. Mute before the call and pause before it can advance.
    audio.muted = true;
    try {
      const authorization = audio.play();
      audio.pause();
      authorization?.catch(() => {});
    } catch { /* The manual music control is still available after countdown. */ }

    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      context = new AudioContext();
      const connect = () => {
        if (state !== 'paused' || !audio.paused || context.state !== 'running') return;
        const output = context.createGain();
        output.gain.value = 0;
        output.connect(context.destination);
        context.createMediaElementSource(audio).connect(output);
        gain = output;
        audio.volume = 1;
      };
      if (context.state === 'running') connect();
      else context.resume().then(connect).catch(() => {});
      context.addEventListener('statechange', () => {
        if (!gain) return;
        if (context.state === 'running') confirmPlayback();
        else if (state === 'playing' || state === 'stopping') pause();
      });
    } catch { /* Native media volume remains available. */ }
  }

  function setLevel(value) {
    if (gain) gain.gain.value = value;
    else if (canSetVolume) audio.volume = value;
  }

  function stopFade() {
    cancelAnimationFrame(animation);
    animation = 0;
    finishFade = undefined;
  }

  function fadeTo(target, duration, after) {
    stopFade();
    finishFade = () => {
      stopFade();
      setLevel(target);
      if (after) after();
    };
    if ((!gain && !canSetVolume) || document.hidden) {
      finishFade();
      return;
    }
    const from = gain ? gain.gain.value : audio.volume;
    const started = performance.now();
    function step(now) {
      const progress = Math.min(1, Math.max(0, (now - started) / duration));
      if (progress === 1) finishFade();
      else {
        setLevel(from + (target - from) * progress);
        animation = requestAnimationFrame(step);
      }
    }
    animation = requestAnimationFrame(step);
  }

  function pause() {
    ++attempt;
    stopFade();
    audio.pause();
    setState('paused');
  }

  function confirmPlayback() {
    if (state !== 'starting' || audio.paused || countdown ||
        (gain && context.state !== 'running')) return;
    const restarting = hasPlayed;
    hasPlayed = true;
    setState('playing');
    if (restarting && (gain ? gain.gain.value : audio.volume) < volume) fadeTo(volume, fadeIn);
  }

  function play(continuingLoop = false) {
    if (countdown || state === 'playing' || state === 'starting') return;
    if (state === 'stopping') {
      setState('playing');
      fadeTo(volume, fadeIn);
      return;
    }
    const currentAttempt = ++attempt;
    setState('starting');
    try {
      // iOS may leave the volume property at its system-controlled value.
      if (!gain && canSetVolume === undefined) {
        try {
          audio.volume = 0.001;
          canSetVolume = Math.abs(audio.volume - 0.001) < 0.0001;
        } catch { canSetVolume = false; }
      }
      if (!continuingLoop) setLevel(hasPlayed ? 0.001 : volume);
      prepare();
      if (audio.error) {
        audio.load();
        if (!hasPlayed) audio.currentTime = firstNoteOffset;
      }
      if (gain && context.state !== 'running') context.resume().catch(() => {
        if (currentAttempt === attempt) pause();
      });
      audio.muted = false;
      const playback = audio.play();
      playback?.then(() => {
        if (currentAttempt === attempt) confirmPlayback();
      }, () => {
        if (currentAttempt === attempt) pause();
      });
    } catch {
      if (currentAttempt === attempt) pause();
    }
  }

  button.addEventListener('click', () => {
    if (state === 'playing') {
      savePreference('off');
      setState('stopping');
      fadeTo(0, fadeOut, pause);
    } else {
      savePreference('on');
      if (state === 'starting') pause();
      play();
    }
  });
  audio.addEventListener('playing', confirmPlayback);
  audio.addEventListener('pause', () => {
    if (!audio.paused || state === 'starting') return;
    // Some WebKit builds rewind a looping MP3 but pause during the rewind.
    if (state === 'playing' && audio.loop && audio.seeking && audio.currentTime < 0.25) {
      const loopingAttempt = attempt;
      audio.addEventListener('seeked', () => {
        if (loopingAttempt === attempt && state === 'paused' && audio.paused) play(true);
      }, { once: true });
    }
    stopFade();
    setState('paused');
  });
  audio.addEventListener('ended', () => {
    if (!audio.ended) return;
    const shouldLoop = audio.loop && state === 'playing';
    pause();
    if (shouldLoop) play(true);
  });
  audio.addEventListener('error', () => {
    if (audio.error) pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && finishFade) finishFade();
  });

  function beginCountdown() {
    countdown = true;
    button.hidden = true;
    audio.muted = true;
    pause();
  }

  function showMusicControl() {
    countdown = false;
    button.hidden = false;
  }

  intro.addEventListener('birthday-countdown-start', beginCountdown);
  intro.addEventListener('cakeFormationStart', () => {
    showMusicControl();
    if (readPreference() !== 'off') play();
  });
  intro.addEventListener('birthday-opening-end', showMusicControl);
  document.addEventListener('click', unlockFromGesture, true);
  if (intro.hidden) showMusicControl();
  if (!location.hash || location.hash === '#birthday') {
    const preload = () => {
      if (readPreference() !== 'off') prepare();
    };
    if (window.requestIdleCallback) window.requestIdleCallback(preload, { timeout: 750 });
    else window.setTimeout(preload, 0);
  }
})();
