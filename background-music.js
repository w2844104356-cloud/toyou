/*!
 * 生日祝福 · 五首背景音乐 v14
 * 同一 audio 使用原生流式播放，卡农沿用 M4A 和 MP3 两种来源。
 * 倒计时只记录意愿。切歌与恢复必须在用户手势中同步调用 play()。
 * 使用 ?music-debug=1 或 window.__birthdayMusic 查看状态。
 */
(() => {
  'use strict';

  const VERSION = 'v14';
  if (window.__birthdayMusic) return; // 全局唯一实例：重复执行直接退出

  const audio = document.getElementById('background-music');
  const button = document.getElementById('music-toggle');
  const label = document.getElementById('music-toggle-label');
  const status = document.getElementById('music-status');
  const intro = document.getElementById('intro');
  if (!audio || !button || !label || !intro) return;

  // 两份等价音频：AAC 优先（体积小、同样网速下更不容易断），MP3 兜底。
  // ?v=2 只是为了绕开旧文件的浏览器缓存。
  const canon = [
    { url: new URL('audio/canon-in-d-major.m4a?v=2', document.baseURI).href, type: 'audio/mp4' },
    { url: new URL('audio/canon-in-d-major.mp3?v=2', document.baseURI).href, type: 'audio/mpeg' },
  ];
  const tracks = [
    ['next-to-you', 'Next to You', 'Øneheart'],
    ['qing-tian', '晴天', ''],
    ['what-happened-to-us', 'What Happened to Us', 'Jessica Mauboy & Jay Sean'],
    ['yin-wei-liao-jie', '因为了解', '汪苏泷'],
    ['canon-in-d-major', 'Canon in D Major', '']
  ];
  const trackKey = 'birthday-track';
  let selected = 4;
  try {
    const remembered = localStorage.getItem(trackKey);
    const index = tracks.findIndex(([id]) => id === remembered);
    if (index >= 0) selected = index;
  } catch { /* Private browsing: keep the in-memory selection. */ }
  function sourcesFor(index) {
    return index === 4 ? canon : [{
      url: new URL('audio/' + tracks[index][0] + '.mp3', document.baseURI).href,
      type: 'audio/mpeg'
    }];
  }
  const panel = document.getElementById('music-panel');
  const power = document.getElementById('music-power');
  const list = document.getElementById('music-list');
  let sources = sourcesFor(selected);
  let sourceIndex = pickSource();
  let source = sources[sourceIndex].url;
  const PREFERENCE = 'birthday-background-music';
  const VOLUME = 0.28;
  let startAt = selected === 4 ? .075 : 0;

  // 每个过渡态的最长寿命。它们是「绝不永久卡住」这条承诺的实际保证。
  const START_TIMEOUT = 8000;       // play() 迟迟不开始
  const METADATA_TIMEOUT = 12000;   // 音频元数据迟迟不到
  const BUFFER_GRACE = 2600;        // 播放头停止前进多久算缓冲
  const STALL_NUDGE = 9000;         // 缓冲多久后轻推一次播放头
  const STALL_RELOAD = 18000;       // 缓冲多久后重新加载同一位置
  const STALL_FAIL = 30000;         // 缓冲多久后判定失败、交给用户重试
  const FADE_FIRST = 900;
  const FADE_SWITCH = 300;
  const FADE_RESUME = 1200;
  const FADE_OUT = 400;

  const RESOURCE = { IDLE: 'idle', LOADING: 'loading', READY: 'ready', ERROR: 'error' };
  const PLAYBACK = {
    STOPPED: 'stopped', STARTING: 'starting', PLAYING: 'playing',
    BUFFERING: 'buffering', PAUSED: 'paused', BLOCKED: 'blocked', ERROR: 'error',
  };

  const debug = /(?:^|[?&])music-debug=1/.test(location.search);

  let resource = RESOURCE.IDLE;
  let playback = PLAYBACK.STOPPED;
  let countdown = !intro.hidden;   // 开场倒计时：必须静音
  let queued = false;              // 倒计时期间点了「开」
  let want = false;                // 设计或用户希望有声音
  let unlocked = false;            // 已在真实手势中解锁播放权限
  let hasPlayed = false;           // 是否已经真正响过（决定是否淡入/是否从头开始）
  let unlocking = false;           // 解锁播放权限的 play() 正在进行
  let attempt = 0;                 // 每次播放尝试的令牌，防止迟到的回调改状态
  let preferred;                   // localStorage 缓存值
  let formationAt;
  let loadingAt = 0;
  let startingAt = 0;
  let lastProgressAt = 0;
  let lastPosition = 0;
  let bufferedSince = 0;
  let nudged = false;
  let reloaded = false;
  let networkRetries = 0;
  let startGuard;
  let pauseGuard;
  let statusTimer;
  let frame;
  let finishFade;
  let volumeSupported;
  let disposed = false;
  let pendingSeek = null;
  let loopTailAt = -Infinity;
  let loopRecovered = false;
  let switchedSources = 0;
  let handledMediaError;
  const unsupportedSources = new Set();

  const events = [];
  const log = (event, details) => {
    const entry = {
      t: Math.round(performance.now()),
      event, resource, playback,
      want, unlocked, countdown, queued,
      position: Number.isFinite(audio.currentTime) ? Number(audio.currentTime.toFixed(2)) : null,
      readyState: audio.readyState, networkState: audio.networkState,
      paused: audio.paused, muted: audio.muted, volume: audio.volume,
      error: audio.error ? audio.error.code : null,
      ...details,
    };
    events.push(entry);
    if (events.length > 300) events.shift();
    if (debug) console.debug('[birthday-music]', event, entry);
    return entry;
  };

  /* ------------------------------------------------------------------ 状态与界面 */

  function render() {
    const audible = playback === PLAYBACK.PLAYING && !audio.paused && !audio.muted;
    const busy = playback === PLAYBACK.STARTING || playback === PLAYBACK.BUFFERING;
    button.dataset.resourceState = resource;
    button.dataset.playbackState = playback;
    button.toggleAttribute('data-playing', audible);
    button.setAttribute('aria-busy', String(busy));
    power.setAttribute('aria-pressed', String(audible));

    let text = '音乐';
    let aria = '开启背景音乐';
    if (countdown) {
      text = queued ? '已预约' : '音乐';
      aria = queued ? '取消倒计时后播放背景音乐' : '开启背景音乐';
    } else if (playback === PLAYBACK.BLOCKED) {
      text = '点击播放';
      aria = '点击播放背景音乐';
    } else if (playback === PLAYBACK.ERROR) {
      text = '点击重试';
      aria = '重试背景音乐';
    } else if (playback === PLAYBACK.BUFFERING) {
      text = '缓冲中';
      aria = '关闭背景音乐';
    } else if (playback === PLAYBACK.STARTING) {
      text = '启动中';
      aria = '关闭背景音乐';
    } else if (audible || want) {
      aria = '关闭背景音乐';
    }
    if (label.textContent !== text) label.textContent = text;
    button.setAttribute('aria-label', '选择音乐 · ' + tracks[selected][1]);
    const scheduled = countdown && readPreference() !== 'off';
    power.textContent = countdown ? (scheduled ? '取消播放' : '预约播放') :
      playback === PLAYBACK.ERROR ? '重试' : busy ? '停止' : audible ? '暂停' : '播放';
    power.setAttribute('aria-label', countdown ? power.textContent : aria);
    const state = countdown ? (scheduled ? '蛋糕成形时播放' : '已关闭') :
      audible ? '正在播放' : busy ? text : playback === PLAYBACK.ERROR ? '播放失败' :
      playback === PLAYBACK.BLOCKED ? '请点播放' : hasPlayed ? '已暂停' : '待播放';
    document.getElementById('music-state').textContent = state;
    [...list.children].forEach((row, i) => {
      row.setAttribute('aria-pressed', String(i === selected));
      row.toggleAttribute('data-live', i === selected && audible);
      row.lastElementChild.textContent = i === selected && !audible ? '✓' : '';
    });
  }

  function showStatus(message, ms = 6000) {
    clearTimeout(statusTimer);
    if (status.textContent !== message) status.textContent = message;
    if (message && ms) statusTimer = setTimeout(() => { status.textContent = ''; }, ms);
  }

  function readPreference() {
    if (preferred !== undefined) return preferred;
    try { return localStorage.getItem(PREFERENCE); }
    catch { return null; }
  }

  function savePreference(value) {
    preferred = value;
    try { localStorage.setItem(PREFERENCE, value); }
    catch { /* 隐私模式下只在本次页面内生效 */ }
  }

  /* ------------------------------------------------------------------ 音量与淡入淡出 */

  function probeVolume() {
    if (volumeSupported !== undefined) return volumeSupported;
    try {
      const before = audio.volume;
      audio.volume = 0.5;
      volumeSupported = Math.abs(audio.volume - 0.5) < 0.001;
      audio.volume = before;
    } catch {
      volumeSupported = false;
    }
    if (!volumeSupported) log('volume-unsupported');
    return volumeSupported;
  }

  function setVolume(value) {
    if (!probeVolume()) return false;
    const target = Math.min(1, Math.max(0, value));
    try { audio.volume = target; } catch { return false; }
    return true;
  }

  function cancelFade() {
    cancelAnimationFrame(frame);
    finishFade = undefined;
  }

  function fadeTo(target, duration, after) {
    cancelFade();
    const from = audio.volume;
    finishFade = () => {
      cancelFade();
      setVolume(target);
      if (after) after();
    };
    if (!probeVolume() || document.hidden || duration <= 0 || Math.abs(from - target) < 0.002) {
      finishFade();
      return;
    }
    const began = performance.now();
    const step = now => {
      const ratio = Math.min(1, Math.max(0, (now - began) / duration));
      if (ratio === 1 || !setVolume(from + (target - from) * ratio)) finishFade();
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  /* ------------------------------------------------------------------ 音频元素 */

  // 选一个当前浏览器能播的编码。canPlayType 对容器较宽松，真正的兜底在
  // handleMediaError 里：解码失败（code 3/4）时切到另一份等价音频。
  function pickSource() {
    try {
      const probe = audio;
      for (let i = 0; i < sources.length; i++) {
        if (probe.canPlayType(sources[i].type)) return i;
      }
    } catch { /* 忽略，退回第一份 */ }
    return 0;
  }

  function switchSource(reason) {
    if (sources.length < 2) return false;
    const next = (sourceIndex + 1) % sources.length;
    if (next === sourceIndex) return false;
    sourceIndex = next;
    source = sources[sourceIndex].url;
    log('source-switch', { reason, source });
    return true;
  }

  function attachSource() {
    resource = RESOURCE.LOADING;
    loadingAt = performance.now();
    audio.preload = 'metadata';
    audio.setAttribute('playsinline', '');
    audio.loop = true;
    audio.muted = false;
    if (audio.getAttribute('src') !== source) audio.src = source;
    log('source-attached', { source });
    render();
  }

  // 彻底重开一次资源请求：先摘掉地址再重新挂上，浏览器才会真的发出新的
  // HTTP 请求，而不是继续等那条已经卡死的连接。
  function reload() {
    try {
      audio.pause();
      audio.muted = false;
      if (audio.getAttribute('src') !== source) audio.src = source;
      else audio.load();
    } catch (error) {
      log('reload-failed', { message: error && error.message });
      attachSource();
    }
    resource = RESOURCE.LOADING;
    loadingAt = performance.now();
    networkRetries = 0;
    log('reload');
    render();
  }

  function reloadAt(position) {
    pendingSeek = position;
    const token = attempt;
    let resumed = false;
    const resume = () => {
      audio.removeEventListener('loadedmetadata', resume);
      if (resumed || token !== attempt || !want || disposed) return;
      resumed = true;
      if (pendingSeek !== null) {
        const target = pendingSeek;
        pendingSeek = null;
        try { audio.currentTime = target; } catch { /* 忽略 */ }
      }
      begin('recover');
    };
    reload();
    audio.addEventListener('loadedmetadata', resume, { once: true });
    setTimeout(resume, 9000);
  }

  function becomeReady(phase) {
    if (resource === RESOURCE.READY) return;
    resource = RESOURCE.READY;
    log('resource-ready', { phase });
    render();
  }

  function seekToStart() {
    if (audio.readyState < 1 || hasPlayed || audio.currentTime === startAt) return;
    try { audio.currentTime = startAt; } catch { /* 某些内核在 ready 前拒绝 seek */ }
  }

  function clearStartGuard() {
    clearTimeout(startGuard);
    startGuard = undefined;
  }

  function clearPauseGuard() {
    clearTimeout(pauseGuard);
    pauseGuard = undefined;
  }

  function begin(reason) {
    if (disposed || unsupportedSources.size === sources.length) return;
    if (countdown) { queued = true; want = true; render(); return; }
    if (typeof reason !== 'string') reason = 'manual';
    if (!audio.getAttribute('src')) attachSource();
    want = true;
    if (!audio.paused && playback === PLAYBACK.PLAYING) {
      // 已经在响：不打断、不重置音量。
      render();
      return;
    }
    clearStartGuard();
    unlocking = false;
    const token = ++attempt;
    const resuming = !audio.paused || playback === PLAYBACK.BUFFERING;
    const naturalLoop = reason === 'loop-ended' || reason === 'loop-pause';
    const fade = naturalLoop ? 0 : resuming ? FADE_RESUME :
      !hasPlayed ? (reason === 'switch' ? FADE_SWITCH : FADE_FIRST) : FADE_RESUME;
    clearPauseGuard();
    playback = PLAYBACK.STARTING;
    startingAt = performance.now();
    seekToStart();
    audio.muted = false;
    if (probeVolume()) setVolume(resuming ? audio.volume : fade > 0 ? 0.01 : VOLUME);
    render();
    log('play-request', { reason, fade, token });

    let promise;
    try {
      promise = audio.play();
    } catch (error) {
      onRejected(error, token, reason);
      return;
    }
    startGuard = setTimeout(() => {
      if (token !== attempt || playback !== PLAYBACK.STARTING) return;
      if (!audio.paused && audio.readyState >= 2) onStarted(token, reason, fade);
      else onStartTimeout(token);
    }, START_TIMEOUT);

    if (promise && typeof promise.then === 'function') {
      promise.then(() => {
        if (token !== attempt) return;
        // play() 已兑现，但不代表真的出声（个别内核会给出「成功但暂停」）。
        if (audio.paused) onStartTimeout(token);
        else onStarted(token, reason, fade);
      }, error => {
        if (token !== attempt) return;
        onRejected(error, token, reason);
      });
    } else {
      audio.addEventListener('playing', () => {
        if (token === attempt) onStarted(token, reason, fade);
      }, { once: true });
    }
  }

  function onStarted(token, reason, fade) {
    if (token !== attempt) return;
    clearStartGuard();
    playback = PLAYBACK.PLAYING;
    hasPlayed = true;
    lastProgressAt = performance.now();
    lastPosition = audio.currentTime;
    bufferedSince = 0;
    nudged = false;
    if (reason !== 'recover') reloaded = false;
    if (reason !== 'network-retry') networkRetries = 0;
    showStatus('');
    render();
    if (fade > 0 && audio.volume < VOLUME) fadeTo(VOLUME, fade);
    else setVolume(VOLUME);
    performance.mark('birthday-music-playing');
    log('play-confirmed', {
      reason, fade,
      sinceFormation: formationAt === undefined ? null : Math.round(performance.now() - formationAt),
    });
  }

  function onRejected(error, token, reason) {
    if (token !== attempt) return;
    clearStartGuard();
    const name = error && error.name;
    log('play-rejected', { reason, name, message: error && error.message });
    if (name === 'AbortError') {
      // 被我们自己的 pause()/load() 打断：不是故障，也不能把已经落定的
      // 错误/失败状态降级成「暂停」。
      if (playback === PLAYBACK.STARTING) {
        playback = PLAYBACK.PAUSED;
        render();
      }
      return;
    }
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      playback = PLAYBACK.BLOCKED;
      want = true;
      render();
      showStatus('点击「音乐」开启声音');
      return;
    }
    try { audio.pause(); } catch { /* 忽略 */ }
    if (audio.error || name === 'NotSupportedError') {
      handleMediaError(audio.error, name === 'NotSupportedError' ? 4 : 0);
      return;
    }
    playback = PLAYBACK.ERROR;
    render();
    showStatus('音乐暂时无法播放，请点击重试');
  }

  function onStartTimeout(token) {
    if (token !== attempt) return;
    clearStartGuard();
    log('play-timeout');
    if (!audio.paused && audio.readyState >= 2 && audio.currentTime > 0) {
      onStarted(token, 'timeout', FADE_SWITCH);
      return;
    }
    try { audio.pause(); } catch { /* 忽略 */ }
    ++attempt;
    playback = PLAYBACK.ERROR;
    render();
    showStatus('音乐启动超时，请点击重试');
  }

  function handleMediaError(error = audio.error, fallbackCode = 0) {
    if (error && error === handledMediaError) return;
    ++attempt;
    clearStartGuard();
    unlocking = false;
    handledMediaError = error;
    const code = error?.code || fallbackCode;
    log('media-error', { code, message: error?.message });
    resource = RESOURCE.ERROR;
    // 解码失败（3）或格式不支持（4）：换另一份等价音频再试一次。
    if (code === 4) unsupportedSources.add(sourceIndex);
    if ((code === 3 || code === 4) && switchedSources < sources.length - 1) {
      switchedSources++;
      if (switchSource('media-error-' + code)) {
        reload();
        if (want) begin('source-retry');
        return;
      }
    }
    // 网络类错误给一次自动重试机会；其余错误直接让用户重试。
    if (code === 2 && want && networkRetries < 1) {
      networkRetries++;
      playback = PLAYBACK.PAUSED;
      render();
      showStatus('网络中断，正在重新连接音乐…');
      const token = attempt;
      setTimeout(() => {
        if (disposed || !want || token !== attempt) return;
        try { audio.load(); } catch { /* 忽略 */ }
        begin('network-retry');
      }, 1200);
      return;
    }
    playback = PLAYBACK.ERROR;
    render();
    showStatus(unsupportedSources.size === sources.length ?
      '背景音乐未能加载或解码，请点击重试' : '音乐暂时无法播放，请点击重试');
  }

  function stopPlayback({ reset = false } = {}) {
    ++attempt;
    clearStartGuard();
    pendingSeek = null;
    loopTailAt = -Infinity;
    want = false;
    const from = playback;
    playback = PLAYBACK.PAUSED;
    render();
    log('stop-request', { from, reset });
    const wasPlaying = !audio.paused;
    if (!wasPlaying) {
      if (reset) seekToStart();
      return;
    }
    fadeTo(0, FADE_OUT, () => {
      if (want) return;
      audio.pause();
      if (reset) {
        try { audio.currentTime = startAt; } catch { /* 忽略 */ }
      }
    });
    clearPauseGuard();
    pauseGuard = setTimeout(() => {
      if (!want && !audio.paused) audio.pause();
      if (reset) { try { audio.currentTime = startAt; } catch { /* 忽略 */ } }
    }, FADE_OUT + 300);
  }

  /* ------------------------------------------------------------------ 缓冲与停滞监视 */

  function noteLoopPosition() {
    if (!want || audio.paused || !Number.isFinite(audio.duration) || audio.duration < 4) return;
    const position = audio.currentTime;
    if (position > 2 && position < audio.duration - 1.2) loopRecovered = false;
    if (position >= audio.duration - 1.2) loopTailAt = performance.now();
  }

  function recoverNativeLoop(reason, ended = false) {
    if (loopRecovered || disposed || !want || countdown || !hasPlayed || document.hidden ||
        readPreference() === 'off' || audio.error || audio.readyState < 2) return false;
    if (!ended && (!audio.loop || audio.currentTime > .5 || performance.now() - loopTailAt > 1700)) return false;
    loopRecovered = true;
    loopTailAt = -Infinity;
    log('loop-recovery', { reason });
    begin(reason);
    return true;
  }

  function monitor() {
    if (disposed) return;
    const now = performance.now();

    if (resource === RESOURCE.LOADING && now - loadingAt > METADATA_TIMEOUT) {
      if (audio.readyState >= 1) becomeReady('late-metadata');
      else {
        resource = RESOURCE.ERROR;
        log('metadata-timeout');
        render();
        if (want) showStatus('音频加载超时，请点击重试');
      }
    }

    if (playback !== PLAYBACK.PLAYING && playback !== PLAYBACK.BUFFERING) return;
    if (document.hidden) return;

    if (audio.paused) {
      log('platform-paused');
      if (recoverNativeLoop('loop-pause')) return;
      playback = PLAYBACK.PAUSED;
      want = true;
      render();
      showStatus('点击「音乐」继续播放');
      return;
    }

    noteLoopPosition();
    const position = audio.currentTime;
    if (Math.abs(position - lastPosition) > 0.05) {
      lastPosition = position;
      lastProgressAt = now;
      bufferedSince = 0;
      nudged = false;
      reloaded = false;
      if (playback === PLAYBACK.BUFFERING) {
        playback = PLAYBACK.PLAYING;
        showStatus('');
        render();
        log('buffering-recovered');
      }
      return;
    }

    const stalledFor = now - lastProgressAt;
    if (playback === PLAYBACK.PLAYING && stalledFor > BUFFER_GRACE) {
      playback = PLAYBACK.BUFFERING;
      bufferedSince = now;
      log('buffering-start', { stalledFor: Math.round(stalledFor) });
      render();
      showStatus('音乐正在缓冲…', 0);
      return;
    }
    if (playback !== PLAYBACK.BUFFERING) return;

    if (!nudged && stalledFor > STALL_NUDGE) {
      nudged = true;
      log('stall-nudge');
      try { audio.currentTime = position + 0.01; } catch { /* 忽略 */ }
      return;
    }
    if (!reloaded && stalledFor > STALL_RELOAD) {
      reloaded = true;
      log('stall-reload', { position: Math.round(position * 10) / 10 });
      reloadAt(position);
      return;
    }
    if (stalledFor > STALL_FAIL) {
      log('stall-failed', { stalledFor: Math.round(stalledFor) });
      ++attempt;
      audio.pause();
      playback = PLAYBACK.ERROR;
      render();
      showStatus('音乐缓冲失败，请点击重试');
    }
  }

  /* ------------------------------------------------------------------ 用户手势与开关 */

  function unlock(event) {
    if (unlocked || unlocking || disposed || playback === PLAYBACK.ERROR || unsupportedSources.size === sources.length) return;
    if (event && (button.contains(event.target) || panel.contains(event.target))) return; // 交给按钮自身的点击逻辑
    if (playback === PLAYBACK.STARTING || playback === PLAYBACK.BUFFERING) return;
    if (playback === PLAYBACK.PLAYING) { unlocked = true; return; }
    // 粒子已经开始聚集、音乐本该在响：这一次手势直接把它放出来，而不是先静音试播。
    if (want && !countdown) { begin('gesture'); return; }
    if (readPreference() === 'off') return;
    if (!audio.getAttribute('src')) attachSource();
    const unlockAttempt = attempt;
    unlocking = true;
    log('unlock-attempt', { type: event && event.type });
    const restoreVolume = audio.volume;
    const restoreMuted = audio.muted;
    audio.muted = true;
    if (probeVolume()) setVolume(0);
    let promise;
    try { promise = audio.play(); }
    catch (error) { unlocking = false; audio.muted = restoreMuted; return; }
    const settle = ok => {
      if (unlockAttempt !== attempt) return;
      unlocking = false;
      unlocked = unlocked || ok;
      audio.muted = restoreMuted;
      log(ok ? 'unlock-ok' : 'unlock-failed');
      // 已经在等音乐（例如粒子已开始聚集但被浏览器拦下），这次手势直接续上。
      if (ok && want && !countdown && audio.paused === false) {
        hasPlayed = true;
        playback = PLAYBACK.PLAYING;
        lastProgressAt = performance.now();
        lastPosition = audio.currentTime;
        bufferedSince = 0;
        if (probeVolume()) setVolume(0.01);
        fadeTo(VOLUME, FADE_RESUME);
        showStatus('');
        render();
        log('unlock-resume');
        return;
      }
      if (!want || countdown) {
        try { audio.pause(); } catch { /* 忽略 */ }
      }
      if (probeVolume()) setVolume(want ? 0.01 : restoreVolume);
      if (!hasPlayed) seekToStart();
      render();
    };
    if (promise && typeof promise.then === 'function') promise.then(() => settle(true), () => settle(false));
    else setTimeout(() => settle(!audio.paused), 60);
  }

  function onClick(event) {
    if (disposed) return;
    event.stopPropagation();
    if (countdown) {
      // 倒计时期间只记录意愿，保持静音。一次点击必须真的改变“到点是否播放”，
      // 而不是让用户点两下才生效。
      const scheduled = readPreference() !== 'off';
      queued = !scheduled;
      want = queued;
      savePreference(queued ? 'on' : 'off');
      render();
      showStatus(queued ? '蛋糕开始成形时播放' : '蛋糕成形时保持安静');
      return;
    }
    const requested = playback === PLAYBACK.PLAYING || playback === PLAYBACK.BUFFERING ||
      playback === PLAYBACK.STARTING;
    if (requested) {
      savePreference('off');
      stopPlayback();
      showStatus('');
      return;
    }
    savePreference('on');
    showStatus('');
    if (playback === PLAYBACK.ERROR || resource === RESOURCE.ERROR || audio.error) {
      // MEDIA_ERR_SRC_NOT_SUPPORTED can also be caused by an unavailable
      // response. Only a deliberate retry starts a new bounded source pass.
      if (unsupportedSources.size === sources.length) {
        unsupportedSources.clear();
        switchedSources = 0;
      }
      // 上一次失败：彻底重开一次资源请求，再在本次手势内启动。
      reload();
    }
    begin('switch');
  }

  /* ------------------------------------------------------------------ 开场事件 */

  function endCountdown() {
    if (!countdown) return;
    countdown = false;
    queued = false;
    render();
  }

  intro.addEventListener('birthday-countdown-start', () => {
    countdown = true;
    queued = false;
    formationAt = undefined;
    if (!audio.paused) stopPlayback({ reset: true });
    else { try { audio.currentTime = startAt; } catch { /* 忽略 */ } }
    log('countdown-start');
    render();
  });

  intro.addEventListener('cakeFormationStart', () => {
    if (!countdown) return;
    formationAt = performance.now();
    performance.mark('birthday-music-formation');
    endCountdown();
    log('cake-formation', { preference: readPreference() });
    if (readPreference() !== 'off') begin('cake');
  });

  intro.addEventListener('birthday-opening-end', () => {
    if (!countdown) return;
    // 正常流程里 formation 事件先到；这里只是兜底，避免漏事件导致全程无声。
    formationAt = formationAt ?? performance.now();
    endCountdown();
    log('opening-end');
    if (readPreference() !== 'off') begin('opening-end');
  });

  /* ------------------------------------------------------------------ 音频事件 */

  audio.addEventListener('loadedmetadata', () => {
    becomeReady('loadedmetadata');
    if (pendingSeek !== null) {
      const target = pendingSeek;
      pendingSeek = null;
      try { audio.currentTime = target; } catch { /* 忽略 */ }
    } else if (!hasPlayed) seekToStart();
  });
  audio.addEventListener('loadeddata', () => becomeReady('loadeddata'));
  audio.addEventListener('canplay', () => becomeReady('canplay'));
  audio.addEventListener('playing', () => {
    if (playback === PLAYBACK.BUFFERING && !audio.paused) {
      playback = PLAYBACK.PLAYING;
      lastProgressAt = performance.now();
      lastPosition = audio.currentTime;
      showStatus('');
      render();
      log('playing-event-resume');
    }
  });
  audio.addEventListener('waiting', () => log('waiting'));
  audio.addEventListener('stalled', () => log('stalled'));
  audio.addEventListener('timeupdate', noteLoopPosition);
  audio.addEventListener('pause', () => {
    if (audio.paused && (playback === PLAYBACK.PLAYING || playback === PLAYBACK.BUFFERING)) {
      log('pause-event');
      if (recoverNativeLoop('loop-pause', audio.ended)) return;
      playback = PLAYBACK.PAUSED;
      render();
    }
  });
  audio.addEventListener('ended', () => {
    // 正常情况下 loop 会自己接上；这里覆盖个别内核对 loop 支持不完整的情况。
    log('ended');
    recoverNativeLoop('loop-ended', true);
  });
  audio.addEventListener('error', () => {
    if (!audio.error || disposed) return;
    // 我们自己换地址 / load() 就会产生 MEDIA_ERR_ABORTED，那不算故障。
    if (audio.error.code === 1) { log('media-error-aborted'); return; }
    handleMediaError();
  });

  document.addEventListener('visibilitychange', () => {
    log('visibility', { hidden: document.hidden });
    if (document.hidden) {
      if (finishFade) finishFade();
      return;
    }
    if (want && audio.paused && playback !== PLAYBACK.ERROR && playback !== PLAYBACK.BLOCKED) {
      begin('visible');
    }
  });

  window.addEventListener('pageshow', () => {
    if (want && audio.paused && playback !== PLAYBACK.ERROR) begin('pageshow');
  });

  window.addEventListener('pagehide', () => {
    // 音频地址保持不变，浏览器前进/后退缓存里也不会丢；不做资源释放。
    clearStartGuard();
    clearPauseGuard();
    cancelFade();
  });

  /* ------------------------------------------------------------------ 启动 */

  function setPanel(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) render();
  }

  function selectTrack(index) {
    ++attempt;
    clearStartGuard();
    clearPauseGuard();
    cancelFade();
    unlocking = false;
    audio.pause();
    audio.muted = false;
    selected = index;
    try { localStorage.setItem(trackKey, tracks[index][0]); } catch { /* session only */ }
    savePreference('on');
    showStatus('');
    sources = sourcesFor(index);
    sourceIndex = pickSource();
    source = sources[sourceIndex].url;
    startAt = index === 4 ? .075 : 0;
    unsupportedSources.clear();
    switchedSources = networkRetries = 0;
    handledMediaError = pendingSeek = null;
    loopTailAt = -Infinity;
    loopRecovered = hasPlayed = nudged = reloaded = false;
    lastPosition = bufferedSince = 0;
    playback = PLAYBACK.STOPPED;
    queued = countdown;
    want = true;
    attachSource();
    if (!countdown) begin('switch');
  }

  function boot() {
    tracks.forEach(([, title, artist], index) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.dataset.track = index;
      row.setAttribute('aria-label', artist ? title + ' · ' + artist : title);
      row.innerHTML = '<small></small><span></span><i aria-hidden="true"></i>';
      row.firstChild.textContent = '0' + (index + 1);
      row.children[1].textContent = title;
      list.append(row);
    });
    button.hidden = false;
    // Leave the URL unattached until formation or a real unlocking gesture.
    // Visiting a deep link or keeping music off need not start a media transfer.
    probeVolume();
    if (readPreference() === 'off') {
      want = false;
      log('preference-off');
    }
    render();
    log('boot', { countdown, preference: readPreference(), version: VERSION });

    button.addEventListener('click', () => setPanel(panel.hidden));
    power.addEventListener('click', onClick);
    list.addEventListener('click', event => {
      const row = event.target.closest('button');
      if (!row || disposed) return;
      const index = Number(row.dataset.track);
      if (index !== selected) selectTrack(index);
      else if (countdown ? readPreference() === 'off' :
          ![PLAYBACK.PLAYING, PLAYBACK.STARTING, PLAYBACK.BUFFERING].includes(playback)) onClick(event);
    });
    document.addEventListener('click', event => {
      if (!panel.hidden && !panel.contains(event.target) && !button.contains(event.target)) setPanel(false);
    }, true);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) { setPanel(false); button.focus({ preventScroll: true }); }
    });
    // 首次真实手势里解锁同一个 <audio>，这是移动端后续自动响起的唯一可靠前提。
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true });
    setInterval(monitor, 250);
  }

  window.__birthdayMusic = {
    version: VERSION,
    get state() {
      return {
        resource, playback, want, unlocked, countdown, queued,
        preferred: readPreference(), hasPlayed, attempt,
      };
    },
    snapshot() {
      return {
        version: VERSION, resource, playback, want, unlocked, countdown, queued,
        preferred: readPreference(), hasPlayed,
        source: source.replace(/^.*\//, ''), sourceIndex, switchedSources,
        position: Number.isFinite(audio.currentTime) ? Number(audio.currentTime.toFixed(2)) : null,
        duration: Number.isFinite(audio.duration) ? Number(audio.duration.toFixed(2)) : null,
        readyState: audio.readyState, networkState: audio.networkState,
        paused: audio.paused, muted: audio.muted, volume: Number(audio.volume.toFixed(3)),
        error: audio.error ? audio.error.code : null,
      };
    },
    events: () => events.slice(),
    start: () => begin('manual'),
    stop: () => stopPlayback(),
    dispose: () => { disposed = true; },
  };

  try { boot(); }
  catch (error) {
    // 极端情况下也要让开关可用，而不是停在「加载中」。
    console.error('[birthday-music] boot failed', error);
    button.hidden = false;
    label.textContent = '点击重试';
    button.dataset.resourceState = 'error';
    button.setAttribute('aria-label', '重试背景音乐');
    button.addEventListener('click', () => location.reload());
  }
})();
