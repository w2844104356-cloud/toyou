(() => {
  const audio = document.getElementById('background-music');
  const button = document.getElementById('music-toggle');
  const label = document.getElementById('music-toggle-label');
  const status = document.getElementById('music-status');
  const intro = document.getElementById('intro');
  const debug = new URLSearchParams(location.search).get('music-debug') === '1';
  const source = 'audio/canon-in-d-major.mp3';
  const expectedBytes = 7119559;
  const expectedHash = 'cc874d350607a65ef55cecbb47e3a0feba4fd6d5264618b0f914a62317dd589f';
  const preference = 'birthday-background-music';
  const firstNoteOffset = .075;
  const volume = .28;

  let resource = 'idle';
  let playback = 'idle';
  let countdown = !intro.hidden;
  let queued = false;
  let preferred;
  let intent;
  let formationAt;
  let objectURL;
  let mediaURL;
  let verifiedFile;
  let fallbackPending = false;
  let preparedOnce = false;
  let controller;
  let disposed = false;
  let localRetryUsed = false;
  let hasPlayed = false;
  let resumePosition = firstNoteOffset;
  let volumeSupported;
  let attempt = 0;
  let startupTimer;
  let decoderTimer;
  let statusTimer;
  let frame;
  let finishFade;

  function report(event, error, details) {
    if (!debug) return;
    const snapshot = {
      resource, playback, paused: audio.paused, muted: audio.muted, readyState: audio.readyState,
      networkState: audio.networkState, currentTime: audio.currentTime, hidden: document.hidden,
      formationAt, ...details
    };
    if (error) console.warn('[birthday-music]', event, error.name, error.message, snapshot);
    else console.debug('[birthday-music]', event, snapshot);
  }

  function updateControl() {
    const audible = playback === 'playing' || playback === 'stopping';
    const waiting = playback === 'starting' || playback === 'decoder-wait' ||
      Boolean(intent && resource !== 'ready' && resource !== 'error');
    button.dataset.resourceState = resource;
    button.dataset.playbackState = playback;
    button.toggleAttribute('data-playing', audible);
    button.setAttribute('aria-busy', String(waiting));
    button.setAttribute('aria-label', queued ? '取消倒计时后播放' :
      audible || waiting ? '关闭背景音乐' : '开启背景音乐');
    label.textContent = playback === 'decoder-wait' ? '缓冲中' : waiting ? '加载中' : queued ? '已预约' : '音乐';
  }

  function showStatus(message) {
    clearTimeout(statusTimer);
    status.textContent = message;
    if (message) statusTimer = setTimeout(() => { status.textContent = ''; }, 6000);
  }

  function readPreference() {
    if (preferred !== undefined) return preferred;
    try { return localStorage.getItem(preference); }
    catch { return null; }
  }

  function savePreference(value) {
    preferred = value;
    try { localStorage.setItem(preference, value); }
    catch { /* Use the preference for the lifetime of this document. */ }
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
    cancelAnimationFrame(frame);
    finishFade = undefined;
  }

  function fadeTo(target, duration, after) {
    stopFade();
    const from = audio.volume;
    finishFade = () => {
      stopFade();
      setVolume(target);
      after?.();
    };
    if (volumeSupported === false || document.hidden || from === target) {
      finishFade();
      return;
    }
    const began = performance.now();
    function step(now) {
      const elapsed = Math.min(1, Math.max(0, (now - began) / duration));
      if (elapsed === 1 || !setVolume(from + (target - from) * elapsed)) finishFade();
      else frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
  }

  function rememberPosition() {
    if (hasPlayed && !audio.seeking && !audio.error) resumePosition = audio.currentTime;
  }

  function stop(next = 'paused') {
    ++attempt;
    intent = undefined;
    clearTimeout(startupTimer);
    clearTimeout(decoderTimer);
    stopFade();
    rememberPosition();
    playback = next;
    if (!audio.paused) audio.pause();
    updateControl();
  }

  function resourceFailed(event, error) {
    if (disposed) return;
    report(event, error);
    resource = 'error';
    stop('error');
    if (!countdown) showStatus(mediaURL && (!preparedOnce || localRetryUsed) ?
      '当前浏览器无法解码本地音乐' : '音乐资源未能准备，请点击重试');
  }

  async function verifiedBlob(signal) {
    const response = await fetch(source, { mode:'same-origin', signal });
    if (response.status !== 200) throw new Error('Unexpected MP3 HTTP status ' + response.status);
    const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (type && !['audio/mpeg','audio/mp3','audio/x-mp3','application/octet-stream'].includes(type))
      throw new Error('Unexpected MP3 content type ' + type);
    const length = response.headers.get('Content-Length');
    if (length !== null && (!response.headers.get('Content-Encoding') ||
        response.headers.get('Content-Encoding') === 'identity') && Number(length) !== expectedBytes)
      throw new Error('Unexpected MP3 Content-Length ' + length);
    const blob = await response.blob();
    if (blob.size !== expectedBytes) throw new Error('Incomplete MP3: ' + blob.size + ' bytes');
    if (!window.crypto?.subtle) throw new Error('SHA-256 verification requires a secure browser context');
    resource = 'verifying';
    updateControl();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    if (hex !== expectedHash) throw new Error('MP3 SHA-256 mismatch');
    return blob.slice(0, blob.size, 'audio/mpeg');
  }

  async function prepare() {
    if (disposed || mediaURL || (resource !== 'idle' && resource !== 'error')) return;
    controller = new AbortController();
    resource = 'downloading';
    updateControl();
    report('download-start');
    try {
      const blob = await verifiedBlob(controller.signal);
      if (disposed) return;
      verifiedFile = blob;
      objectURL = URL.createObjectURL(blob);
      mediaURL = objectURL;
      resource = 'preparing';
      audio.preload = 'auto';
      audio.src = mediaURL;
      updateControl();
      report('integrity-verified', undefined, { bytes:blob.size, sha256:expectedHash });
    } catch (error) {
      resourceFailed('prepare-failed', error);
    } finally {
      controller = undefined;
    }
  }

  function ready() {
    if (resource !== 'preparing' || !mediaURL || audio.getAttribute('src') !== mediaURL) return;
    if (!Number.isFinite(audio.duration) || Math.abs(audio.duration - 296.6) > .6) {
      resourceFailed('invalid-duration', new Error('Unexpected MP3 duration: ' + audio.duration));
      return;
    }
    try { audio.currentTime = resumePosition; }
    catch (error) { report('initial-position-unavailable', error); }
    resource = 'ready';
    preparedOnce = true;
    verifiedFile = undefined;
    performance.mark('birthday-music-ready');
    report('resource-ready');
    updateControl();
    startIfReady();
  }

  function playbackFailed(error) {
    const blocked = error.name === 'NotAllowedError';
    report('play-failed', error);
    stop(blocked ? 'blocked' : 'error');
    showStatus(blocked ? '点击「音乐」开启声音' : '本机音频暂时无法播放，请点击重试');
  }

  function startIfReady() {
    if (countdown || !intent || resource !== 'ready' || disposed ||
        playback === 'starting' || playback === 'playing') return;
    const reason = intent;
    intent = undefined;
    const token = ++attempt;
    const fadeIn = reason === 'loop' ? 0 : hasPlayed ? 1500 : reason === 'switch' ? 300 : 0;
    playback = 'starting';
    updateControl();
    if (reason !== 'loop') setVolume(fadeIn ? .01 : volume);
    audio.muted = false;
    report('play-requested', undefined, { reason, delay:formationAt === undefined ? null : performance.now() - formationAt });
    try {
      const confirmation = audio.play();
      const confirm = () => {
        if (token !== attempt || playback !== 'starting' || audio.paused || audio.muted || countdown) return;
        clearTimeout(startupTimer);
        audio.removeEventListener('playing', confirm);
        hasPlayed = true;
        playback = 'playing';
        showStatus('');
        updateControl();
        performance.mark('birthday-music-playing');
        report('play-confirmed', undefined, { reason, delay:formationAt === undefined ? null : performance.now() - formationAt });
        if (fadeIn && audio.volume < volume) fadeTo(volume, fadeIn);
      };
      startupTimer = setTimeout(() => {
        if (token === attempt && playback === 'starting')
          playbackFailed(new DOMException('Local decoder did not begin playback', 'TimeoutError'));
      }, 12000);
      if (confirmation?.then) confirmation.then(confirm, error => {
        if (token === attempt) playbackFailed(error);
      });
      else audio.addEventListener('playing', confirm, { once:true });
    } catch (error) {
      playbackFailed(error);
    }
  }

  function requestPlay(reason) {
    if (countdown || disposed) return;
    showStatus('');
    if (playback === 'stopping' && !audio.paused) {
      playback = 'playing';
      updateControl();
      fadeTo(volume, 350);
      return;
    }
    intent = reason;
    if (resource === 'error' && mediaURL) {
      if (!preparedOnce || localRetryUsed) {
        intent = undefined;
        showStatus('当前浏览器无法解码本地音乐');
        updateControl();
        return;
      }
      localRetryUsed = true;
      resource = 'preparing';
      audio.load();
    } else prepare();
    updateControl();
    startIfReady();
  }

  window.addEventListener('click', event => {
    if (!event.composedPath().includes(button)) return;
    if (countdown) {
      queued = !queued;
      savePreference(queued ? 'on' : 'off');
      if (queued) prepare();
      updateControl();
      showStatus(queued ? '蛋糕开始成形时播放' : '');
      return;
    }
    if (playback === 'playing') {
      savePreference('off');
      playback = 'stopping';
      updateControl();
      fadeTo(0, 400, stop);
    } else if (intent || playback === 'starting' || playback === 'decoder-wait') {
      savePreference('off');
      stop();
      showStatus('');
    } else {
      savePreference('on');
      requestPlay('switch');
    }
  }, true);

  audio.addEventListener('loadedmetadata', ready);
  audio.addEventListener('timeupdate', rememberPosition);
  audio.addEventListener('playing', () => {
    clearTimeout(decoderTimer);
    if (playback === 'decoder-wait' && !audio.paused) {
      playback = 'playing';
      showStatus('');
      updateControl();
      report('decoder-resumed');
    }
  });
  audio.addEventListener('waiting', () => {
    report('native-waiting', undefined, { seeking:audio.seeking });
    clearTimeout(decoderTimer);
    if (playback !== 'playing' || audio.seeking || audio.paused) return;
    const position = audio.currentTime;
    decoderTimer = setTimeout(() => {
      if (playback !== 'playing' || audio.paused || audio.readyState >= 3 ||
          audio.currentTime - position > .12 || audio.duration - position < .3) return;
      playback = 'decoder-wait';
      updateControl();
      showStatus('本机音频解码暂时等待');
    }, 300);
  });
  audio.addEventListener('stalled', () => report('native-stalled'));
  audio.addEventListener('pause', () => {
    if (!audio.paused || !['playing','stopping','decoder-wait'].includes(playback)) return;
    const loop = playback === 'playing' && audio.loop && audio.currentTime < .25 &&
      (audio.seeking || resumePosition > audio.duration - 2);
    report(loop ? 'native-loop-paused' : 'platform-paused');
    stop();
    if (loop) {
      const token = attempt;
      const resume = () => {
        if (token === attempt && audio.paused && !countdown) requestPlay('loop');
      };
      if (audio.seeking) audio.addEventListener('seeked', resume, { once:true });
      else resume();
    }
  });
  audio.addEventListener('ended', () => {
    if (playback === 'playing' && audio.ended && audio.loop) {
      playback = 'paused';
      requestPlay('loop');
    }
  });
  async function tryCachedSource() {
    if (fallbackPending) return;
    fallbackPending = true;
    try {
      const workerURL = new URL('music-cache-worker.js', location.href).href;
      const endpoint = new URL('audio/verified-canon.mp3', workerURL).href;
      if (!navigator.serviceWorker || !window.caches) throw new Error('Local media cache is unavailable');
      if (navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL !== workerURL)
        throw new Error('A different service worker controls this page');
      const cache = await caches.open('birthday-verified-music-v1');
      await cache.put(endpoint, new Response(verifiedFile, { headers:{'Content-Type':'audio/mpeg'} }));
      await navigator.serviceWorker.register(workerURL);
      await new Promise((resolve, reject) => {
        const worker = navigator.serviceWorker;
        const done = () => {
          if (worker.controller?.scriptURL !== workerURL) return;
          clearTimeout(timer);
          worker.removeEventListener('controllerchange', done);
          resolve();
        };
        const timer = setTimeout(() => {
          worker.removeEventListener('controllerchange', done);
          reject(new Error('Verified media cache did not take control'));
        }, 7000);
        worker.addEventListener('controllerchange', done);
        done();
      });
      if (disposed) return;
      mediaURL = endpoint;
      audio.src = mediaURL;
      URL.revokeObjectURL(objectURL);
      objectURL = undefined;
      report('verified-cache-attached');
    } catch (error) {
      verifiedFile = undefined;
      resourceFailed('local-fallback-unavailable', error);
    } finally {
      fallbackPending = false;
    }
  }

  audio.addEventListener('error', () => {
    if (!audio.error || disposed) return;
    if (resource === 'preparing' && verifiedFile && mediaURL === objectURL && audio.error.code === 4) {
      report('blob-decoder-rejected', audio.error);
      tryCachedSource();
      return;
    }
    verifiedFile = undefined;
    resourceFailed('local-media-error',
      { name:'MediaError-' + audio.error.code, message:audio.error.message || 'Local media decoder error' });
  });
  document.addEventListener('visibilitychange', () => {
    report('visibility-change');
    if (document.hidden && finishFade) finishFade();
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    disposed = true;
    controller?.abort();
    if (objectURL) {
      audio.removeAttribute('src');
      URL.revokeObjectURL(objectURL);
      objectURL = undefined;
    }
  });

  function endCountdown() {
    if (!countdown) return;
    countdown = false;
    queued = false;
    playback = 'paused';
    showStatus('');
    updateControl();
  }

  intro.addEventListener('birthday-countdown-start', () => {
    countdown = true;
    queued = false;
    formationAt = undefined;
    stop('idle');
    showStatus('');
  });
  intro.addEventListener('cakeFormationStart', () => {
    if (!countdown) return;
    formationAt = performance.now();
    performance.mark('birthday-music-formation');
    endCountdown();
    if (readPreference() !== 'off') requestPlay('cake');
  });
  intro.addEventListener('birthday-opening-end', endCountdown);

  updateControl();
  button.hidden = false;
  if ((!location.hash || location.hash === '#birthday') && readPreference() !== 'off') prepare();
})();

