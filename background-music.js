(() => {
  const audio = document.getElementById('background-music');
  const button = document.getElementById('music-toggle');
  const label = document.getElementById('music-toggle-label');
  const status = document.getElementById('music-status');
  const intro = document.getElementById('intro');
  const debug = new URLSearchParams(location.search).get('music-debug') === '1';
  const source = new URL('audio/canon-in-d-major.mp3', document.baseURI).href;
  const expectedBytes = 7119559;
  const expectedHash = 'cc874d350607a65ef55cecbb47e3a0feba4fd6d5264618b0f914a62317dd589f';
  const preference = 'birthday-background-music';
  const firstNoteOffset = .075;
  const volume = .28;

  let resource = 'idle';
  let playback = 'stopped';
  let countdown = !intro.hidden;
  let queued = false;
  let preferred;
  let intent;
  let formationAt;
  let objectURL;
  let mediaSource;
  let preferNativeOnRetry = false;
  let preparation;
  let nextPreparation = 0;
  let disposed = false;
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
    const retry = resource === 'error' || playback === 'error';
    const loading = Boolean(intent && ['downloading', 'verifying', 'preparing'].includes(resource));
    const waiting = loading || playback === 'starting' || playback === 'decoder-wait';
    button.dataset.resourceState = resource;
    button.dataset.playbackState = playback;
    button.toggleAttribute('data-playing', audible);
    button.setAttribute('aria-busy', String(waiting));
    if (retry && !waiting && !countdown) {
      button.setAttribute('aria-label', '重试背景音乐');
      label.textContent = '点击重试';
      return;
    }
    button.setAttribute('aria-label', queued ? '取消倒计时后播放' :
      audible || waiting ? '关闭背景音乐' : '开启背景音乐');
    if (playback === 'blocked') {
      label.textContent = '点击播放';
    } else if (waiting) {
      label.textContent = loading ? '加载中' : playback === 'starting' ? '启动中' : '缓冲中';
    } else {
      label.textContent = queued ? '已预约' : '音乐';
    }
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
    if (hasPlayed && audio.readyState >= 1 && !audio.seeking && !audio.error) resumePosition = audio.currentTime;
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

  function releaseMedia() {
    audio.removeAttribute('src');
    audio.load();
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = mediaSource = undefined;
  }

  function resourceFailed(event, error) {
    if (disposed) return;
    report(event, error);
    resource = 'error';
    stop('error');
    releaseMedia();
    if (!countdown) showStatus('音乐暂时无法播放，请点击重试');
  }

  function deadline(promise, ms, phase, onTimeout) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new DOMException(phase + ' timed out', 'TimeoutError'));
        onTimeout?.();
      }, ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  function guard(run) {
    if (disposed || preparation !== run || run.abort.signal.aborted)
      throw new DOMException('Superseded preparation', 'AbortError');
  }

  async function verifiedBlob(run, signal) {
    const check = () => {
      guard(run);
      if (signal.aborted) throw new DOMException('Download cancelled', 'AbortError');
    };
    const response = await fetch(source, {mode:'same-origin', signal});
    check();
    if (response.status !== 200) throw new Error('Unexpected MP3 HTTP status ' + response.status);
    const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (type && !['audio/mpeg','audio/mp3','audio/x-mp3','application/octet-stream'].includes(type))
      throw new Error('Unexpected MP3 content type ' + type);
    const length = response.headers.get('Content-Length');
    if (length !== null && (!response.headers.get('Content-Encoding') ||
        response.headers.get('Content-Encoding') === 'identity') && Number(length) !== expectedBytes)
      throw new Error('Unexpected MP3 Content-Length ' + length);
    const blob = await response.blob();
    check();
    if (blob.size !== expectedBytes) throw new Error('Incomplete MP3: ' + blob.size + ' bytes');
    if (!window.crypto?.subtle) throw new Error('SHA-256 verification requires a secure browser context');
    resource = 'verifying';
    updateControl();
    const digest = new Uint8Array(await deadline(blob.arrayBuffer().then(buffer => {
      check();
      return crypto.subtle.digest('SHA-256', buffer);
    }), 6000, 'MP3 integrity check'));
    check();
    const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    if (hex !== expectedHash) throw new Error('MP3 SHA-256 mismatch');
    return blob.slice(0, blob.size, 'audio/mpeg');
  }

  async function attachMedia(url, run) {
    guard(run);
    mediaSource = url === source ? 'native' : 'blob';
    resource = 'preparing';
    audio.preload = 'auto';
    updateControl();
    let cleanup = () => {};
    try {
      const metadata = new Promise((resolve, reject) => {
        const ready = () => {
          if (preparation !== run || audio.getAttribute('src') !== url || audio.readyState < 1) return;
          if (!Number.isFinite(audio.duration) || Math.abs(audio.duration - 296.6) > .6)
            reject(new Error('Unexpected MP3 duration: ' + audio.duration));
          else {
            try { audio.currentTime = resumePosition; }
            catch (error) { report('initial-position-unavailable', error); }
            resolve();
          }
        };
        const failed = () => {
          if (preparation === run && audio.getAttribute('src') === url && audio.error)
            reject(new Error('Local media error ' + audio.error.code));
        };
        const abort = () => reject(new DOMException('Preparation cancelled', 'AbortError'));
        const readinessEvents = ['loadedmetadata', 'loadeddata', 'canplay'];
        cleanup = () => {
          for (const event of readinessEvents) audio.removeEventListener(event, ready);
          audio.removeEventListener('error', failed);
          run.abort.signal.removeEventListener('abort', abort);
        };
        for (const event of readinessEvents) audio.addEventListener(event, ready);
        audio.addEventListener('error', failed);
        run.abort.signal.addEventListener('abort', abort, { once: true });
        audio.src = url;
        if (mediaSource === 'native') audio.load();
        ready();
      });
      await deadline(metadata, mediaSource === 'native' ? 8000 : 6000, mediaSource + ' media preparation');
    } finally { cleanup(); }
  }

  async function prepare(allowNativeGesture = false) {
    if (disposed || preparation || (resource !== 'idle' && resource !== 'error')) return;
    const run = {id: ++nextPreparation, abort: new AbortController()};
    preparation = run;
    try {
      if (!preferNativeOnRetry) {
        resource = 'downloading';
        updateControl();
        report('download-start', undefined, {attempt: run.id});
        const download = new AbortController();
        const abortDownload = () => download.abort();
        run.abort.signal.addEventListener('abort', abortDownload, {once:true});
        try {
          const file = await deadline(verifiedBlob(run, download.signal), 18000, 'MP3 complete download and verification', abortDownload);
          guard(run);
          objectURL = URL.createObjectURL(file);
          report('integrity-verified', undefined, {bytes:file.size, sha256:expectedHash});
          await attachMedia(objectURL, run);
        } catch (error) {
          guard(run);
          report('complete-source-failed', error);
          if (objectURL) releaseMedia();
        } finally {
          abortDownload();
          run.abort.signal.removeEventListener('abort', abortDownload);
        }
      }
      const retryingWithNative = preferNativeOnRetry;
      preferNativeOnRetry = false;
      if (!objectURL) {
        report('native-fallback');
        const attached = attachMedia(source, run);
        if (retryingWithNative && allowNativeGesture) startIfReady(true);
        await attached;
      }
      guard(run);
      resource = 'ready';
      performance.mark('birthday-music-ready');
      report('resource-ready', undefined, {source:mediaSource});
      updateControl();
      startIfReady();
    } catch (error) {
      if (preparation === run && !disposed) {
        preferNativeOnRetry = mediaSource === 'native';
        resourceFailed('prepare-failed', error);
      }
    } finally {
      run.abort.abort();
      if (preparation === run) {
        preparation = undefined;
        updateControl();
      }
    }
  }

  function playbackFailed(error) {
    const blocked = error.name === 'NotAllowedError';
    report('play-failed', error);
    if (!blocked && mediaSource === 'blob') {
      preferNativeOnRetry = true;
      resourceFailed('local-playback-failed', error);
      return;
    }
    stop(blocked ? 'blocked' : 'error');
    showStatus(blocked ? '点击「音乐」开启声音' : '本机音频暂时无法播放，请点击重试');
  }

  function startIfReady(allowNativeGesture = false) {
    const nativeGesture = allowNativeGesture && mediaSource === 'native' && resource === 'preparing';
    if (countdown || !intent || (resource !== 'ready' && !nativeGesture) || disposed ||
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
          playbackFailed(new DOMException('Media did not begin playback', 'TimeoutError'));
      }, 8000);
      if (confirmation?.then) confirmation.then(confirm, error => {
        if (token === attempt) playbackFailed(error);
      });
      else audio.addEventListener('playing', confirm, { once:true });
    } catch (error) {
      playbackFailed(error);
    }
  }

  function requestPlay(reason, allowNativeGesture = false) {
    if (countdown || disposed) return;
    showStatus('');
    if (playback === 'stopping' && !audio.paused) {
      playback = 'playing';
      updateControl();
      fadeTo(volume, 350);
      return;
    }
    intent = reason;
    prepare(allowNativeGesture);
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
      requestPlay('switch', event.isTrusted);
    }
  }, true);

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
    if (playback === 'decoder-wait') return;
    clearTimeout(decoderTimer);
    if (playback !== 'playing' || audio.seeking || audio.paused) return;
    const position = audio.currentTime;
    decoderTimer = setTimeout(() => {
      if (playback !== 'playing' || audio.paused || audio.readyState >= 3 ||
          audio.currentTime - position > .12 || audio.duration - position < .3) return;
      playback = 'decoder-wait';
      updateControl();
      const token = attempt;
      decoderTimer = setTimeout(() => {
        if (token === attempt && playback === 'decoder-wait')
          playbackFailed(new DOMException('Local media stopped making progress', 'TimeoutError'));
      }, 8000);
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
  audio.addEventListener('error', () => {
    if (!audio.error || disposed || resource !== 'ready') return;
    preferNativeOnRetry = mediaSource === 'blob';
    resourceFailed('local-media-error', {name: 'MediaError-' + audio.error.code,
      message: audio.error.message || 'Local media decoder error'});
  });
  document.addEventListener('visibilitychange', () => {
    report('visibility-change');
    if (document.hidden && finishFade) finishFade();
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    disposed = true;
    preparation?.abort.abort();
    releaseMedia();
  });

  function endCountdown() {
    if (!countdown) return;
    countdown = false;
    queued = false;
    playback = 'stopped';
    showStatus('');
    updateControl();
  }

  intro.addEventListener('birthday-countdown-start', () => {
    countdown = true;
    queued = false;
    formationAt = undefined;
    stop('stopped');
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
  if (readPreference() !== 'off') prepare();
})();

