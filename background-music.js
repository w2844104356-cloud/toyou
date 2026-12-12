(() => {
  'use strict';

  const VERSION = 'v15';
  if (window.__birthdayMusic) return;
  const byId = id => document.getElementById(id);
  const audio = byId('background-music');
  const button = byId('music-toggle');
  const panel = byId('music-panel');
  const power = byId('music-power');
  const list = byId('music-list');
  const intro = byId('intro');
  const status = byId('music-status');
  const stateLabel = byId('music-state');
  const label = byId('music-toggle-label');
  const tracks = [
    ['next-to-you', 'Next to You', 'Øneheart'],
    ['qing-tian', '晴天', ''],
    ['what-happened-to-us', 'What Happened to Us', 'Jessica Mauboy & Jay Sean'],
    ['yin-wei-liao-jie', '因为了解', '汪苏泷'],
    ['canon-in-d-major', 'Canon in D Major', '']
  ];
  const preferenceKey = 'birthday-background-music';
  const trackKey = 'birthday-track';
  const canon = 4;
  const volume = .28;
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  function save(key, value) { try { localStorage.setItem(key, value); } catch { /* session only */ } }

  const remembered = tracks.findIndex(([id]) => id === read(trackKey));
  let selected = remembered < 0 ? canon : remembered;
  let enabled = read(preferenceKey) !== 'off';
  let countdown = !intro.hidden;
  let resource = 'idle', playback = 'paused', reason = '';
  let generation = 0, guard = 0, unlockGuard = 0;
  let warming = false, attemptedUnlock = false;
  let fallback = false, resumeAt = null, failedPosition = 0;
  let canRecoverLoop = true, loopTail = -Infinity;
  let startedAt = 0, progressAt = 0, bufferedEnd = 0, lastPosition = 0;
  let pendingPlay = false;
  const events = [];
  function log(event, detail = {}) {
    const entry = {event, t: performance.now(), song: tracks[selected][0], position: audio.currentTime,
      resource, playback, readyState: audio.readyState, networkState: audio.networkState, ...detail};
    events.push(entry);
    if (events.length > 400) events.shift();
    if (new URLSearchParams(location.search).has('music-debug')) console.debug('[birthday-music]', entry);
  }
  const rows = tracks.map(([, title, artist], index) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.setAttribute('aria-label', artist ? title + ' · ' + artist : title);
    row.dataset.track = index;
    const number = document.createElement('small');
    number.textContent = '0' + (index + 1);
    const name = document.createElement('span');
    name.textContent = title;
    const mark = document.createElement('i');
    mark.setAttribute('aria-hidden','true');
    row.append(number, name, mark);
    list.append(row);
    return row;
  });
  const playing = () => playback === 'playing' && !audio.paused && !audio.muted;
  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
  function render() {
    const live = playing();
    const busy = playback === 'loading' || playback === 'buffering';
    const text = countdown ? (enabled ? '蛋糕成形时播放' : '已关闭') :
      ({playing:'正在播放', buffering:'缓冲中', loading:'加载中', blocked:'请点播放', error:'播放失败', paused:'已暂停'})[playback];
    setText(stateLabel, text || '待播放');
    setText(power, countdown ? (enabled ? '取消播放' : '预约播放') :
      playback === 'error' ? '重试' : busy ? '停止' : live ? '暂停' : '播放');
    setText(label, !countdown && busy ? text : playback === 'error' ? '点击重试' : playback === 'blocked' ? '点击播放' : '音乐');
    setText(status, panel.hidden ? reason : '');
    button.dataset.resourceState = resource;
    button.dataset.playbackState = playback;
    button.setAttribute('aria-label', '选择音乐 · ' + tracks[selected][1]);
    button.toggleAttribute('data-playing', live);
    power.setAttribute('aria-pressed', String(live));
    for (const [index, row] of rows.entries()) {
      row.setAttribute('aria-pressed', String(selected === index));
      row.toggleAttribute('data-live', selected === index && live);
      setText(row.lastElementChild, selected === index && !live ? '✓' : '');
    }
  }
  function setPanel(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    render();
  }
  function setState(value, message = '') {
    playback = value;
    reason = message;
    render();
  }
  function url() {
    const ext = selected === canon && !fallback && audio.canPlayType('audio/mp4') ? '.m4a?v=2' :
      selected === canon ? '.mp3?v=2' : '.mp3';
    return new URL('audio/' + tracks[selected][0] + ext, document.baseURI).href;
  }
  function cancelWork() {
    generation++;
    clearTimeout(guard);
    clearTimeout(unlockGuard);
    pendingPlay = false;
    warming = false;
    return generation;
  }
  function attach({reload = false, at = null} = {}) {
    const src = url();
    if (audio.src === src && !reload) return;
    resumeAt = at ?? (selected === canon ? .075 : null);
    resource = 'loading';
    audio.preload = 'metadata';
    audio.src = src;
    if (reload) audio.load();
    log('source', { source: src });
  }
  function fail(message, error) {
    failedPosition = audio.currentTime;
    cancelWork();
    audio.pause();
    audio.muted = false;
    setState('error',message);
    log('error', { message, code: error?.code, name: error?.name });
  }
  function confirmPlaying() {
    if (countdown || warming || !enabled || audio.paused || audio.muted || audio.readyState < 2) return;
    if (playback !== 'loading' && playback !== 'buffering') return;
    pendingPlay = false;
    clearTimeout(guard);
    resource = 'ready';
    lastPosition = audio.currentTime;
    progressAt = performance.now();
    setState('playing');
    log('playing');
  }
  function checkStart(token) {
    if (token !== generation || playback !== 'loading') return;
    const now = performance.now();
    if (now - progressAt >= 8000 || now - startedAt >= 24000) {
      const text = audio.readyState < 1 ? '音频下载无响应，请重试' :
        audio.readyState < 3 ? '音频数据不足，请重试' : '浏览器未开始播放，请重试';
      fail(text);
    } else guard = setTimeout(() => checkStart(token), 500);
  }
  function handlePlayError(error, token) {
    if (token !== generation) return;
    pendingPlay = false;
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      cancelWork();
      setState('blocked','浏览器需要一次点击，请打开音乐面板点播放');
      log('blocked',{name:error.name});
    } else if (error.name === 'NotSupportedError') handleMediaError(audio.error, 4);
    else if (error.name !== 'AbortError') fail('音乐无法播放，请重试',error);
  }
  function begin(origin, options) {
    if (countdown || !enabled || pendingPlay || playing()) return;
    const token = cancelWork();
    audio.muted = false;
    try { audio.volume = volume; } catch { /* system volume */ }
    attach(options);
    pendingPlay = true;
    startedAt = progressAt = performance.now();
    bufferedEnd = 0;
    setState('loading');
    log('play-request',{origin});
    try {
      // The first play call on this path stays inside the original click.
      Promise.resolve(audio.play()).then(() => {
        if (token !== generation) return;
        pendingPlay = false;
        confirmPlaying();
      }, error => handlePlayError(error, token));
      guard = setTimeout(() => checkStart(token), 8000);
    } catch (error) { handlePlayError(error, token); }
  }
  function handleMediaError(error, code = error?.code) {
    if (code === 1 || !enabled) return;
    if (selected === canon && !fallback && audio.src.includes('.m4a') && (code === 3 || code === 4)) {
      const at = audio.currentTime;
      cancelWork();
      fallback = true;
      if (!countdown) begin('canonical-mp3-fallback',{at});
      else attach({at});
      return;
    }
    resource = 'error';
    const message = code === 3 ? '浏览器无法解码，请重试' : code === 4 ?
      '浏览器无法读取音源，请重试' : '音频连接中断，请重试';
    fail(message,error);
  }
  function changeEnabled(value) {
    enabled = value;
    save(preferenceKey, value ? 'on' : 'off');
  }
  function changeTrack(index) {
    const retry = playback === 'error';
    if (index !== selected) {
      cancelWork();
      audio.pause();
      audio.removeAttribute('src');
      selected = index;
      fallback = false;
      failedPosition = 0;
      canRecoverLoop = true;
      loopTail = -Infinity;
      save(trackKey, tracks[index][0]);
      resource = 'idle';
      setState('paused');
    }
    changeEnabled(true);
    if (countdown) { render(); return; }
    begin('track', retry && audio.hasAttribute('src') ? {reload:true,at:failedPosition} : undefined);
  }
  function togglePlayback() {
    if (countdown) {
      changeEnabled(!enabled);
      if (!enabled) { cancelWork(); audio.pause(); audio.muted = false; }
      render();
      return;
    }
    if (!audio.paused || pendingPlay || playback === 'buffering') {
      changeEnabled(false);
      cancelWork();
      audio.pause();
      setState('paused');
      return;
    }
    changeEnabled(true);
    const retry = playback === 'error';
    if (retry && selected === canon) fallback = false;
    begin('manual', retry ? {reload:true,at:failedPosition} : undefined);
  }
  function unlock(event) {
    if (!event.isTrusted || attemptedUnlock || !enabled || !countdown ||
        event.target.closest?.('#music-toggle, #music-panel')) return;
    attemptedUnlock = true;
    const token = generation;
    warming = true;
    attach();
    audio.muted = true;
    const settled = () => {
      if (token !== generation || !warming) return;
      clearTimeout(unlockGuard);
      warming = false;
      audio.pause();
      audio.muted = false;
      try { audio.currentTime = selected === canon ? .075 : 0; } catch { /* no metadata */ }
    };
    unlockGuard = setTimeout(settled,2500);
    try { Promise.resolve(audio.play()).then(settled,settled); } catch { settled(); }
  }
  function endCountdown() {
    if (!countdown) return;
    countdown = false;
    if (warming) {
      audio.pause();
      if (audio.readyState) audio.currentTime = selected === canon ? .075 : 0;
    }
    render();
    if (enabled) begin('formation');
  }
  function recoverLoop(ended = false) {
    if (document.hidden || !enabled || countdown || !canRecoverLoop || audio.error ||
        (!ended && (audio.currentTime > .75 || performance.now() - loopTail > 2200))) return false;
    canRecoverLoop = false;
    playback = 'paused';
    if (ended) audio.currentTime = 0;
    log('loop-recovery');
    begin('loop-recovery');
    return true;
  }
  audio.addEventListener('loadedmetadata', () => {
    resource = 'ready';
    progressAt = performance.now();
    if (resumeAt !== null) {
      if (resumeAt > 0 && resumeAt < audio.duration) audio.currentTime = resumeAt;
      resumeAt = null;
    }
    render();
  });
  audio.addEventListener('progress', () => {
    const end = audio.buffered.length ? audio.buffered.end(audio.buffered.length - 1) : 0;
    if (end > bufferedEnd) { bufferedEnd = end; if (playback === 'loading') progressAt = performance.now(); }
  });
  audio.addEventListener('playing', confirmPlaying);
  audio.addEventListener('timeupdate', () => {
    if (audio.paused || audio.muted || countdown) return;
    const position = audio.currentTime;
    if (audio.duration - position < 1.5) loopTail = performance.now();
    if (position > 2 && audio.duration - position > 2) canRecoverLoop = true;
    if (Math.abs(position - lastPosition) > .04) {
      lastPosition = position;
      progressAt = performance.now();
      if (playback === 'buffering') confirmPlaying();
    }
  });
  for (const name of ['waiting','stalled']) audio.addEventListener(name, () => log(name));
  audio.addEventListener('pause', () => {
    if (!audio.paused || warming || countdown ||
        !['playing','buffering'].includes(playback)) return;
    if (!recoverLoop(audio.ended)) setState('paused');
    log('native-pause');
  });
  audio.addEventListener('ended', () => { if (audio.ended) recoverLoop(true); });
  audio.addEventListener('error', () => { if (audio.error) handleMediaError(audio.error); });
  setInterval(() => {
    if (!enabled || countdown || document.hidden || audio.paused ||
        !['playing','buffering'].includes(playback)) return;
    const waited = performance.now() - progressAt;
    if (waited > 22000) fail('缓冲连接已中断，请重试');
    else if (waited > 1200 && playback === 'playing' && audio.readyState < 3) {
      setState('buffering');
      log('buffering');
    }
  },300);
  document.addEventListener('visibilitychange', () => {
    log('visibility', {hidden:document.hidden});
    if (document.hidden) return;
    progressAt = performance.now();
    // Preserve the user's choice and position. A platform pause requires
    // an actual new gesture unless this is a natural loop boundary.
    if (audio.paused && ['playing','buffering'].includes(playback) && !recoverLoop(audio.ended)) setState('paused');
    else if (!audio.paused && audio.readyState >= 3) confirmPlaying();
  });

  intro.addEventListener('birthday-countdown-start', () => {
    countdown = true;
    cancelWork();
    audio.pause();
    audio.muted = false;
    if (audio.readyState) audio.currentTime = selected === canon ? .075 : 0;
    setState('paused');
  });
  intro.addEventListener('cakeFormationStart', endCountdown);
  intro.addEventListener('birthday-opening-end', endCountdown);
  window.addEventListener('click',unlock,{capture:true,passive:true});
  button.addEventListener('click', () => setPanel(panel.hidden));
  power.addEventListener('click', togglePlayback);
  list.addEventListener('click', event => {
    const row = event.target.closest('button[data-track]');
    if (row) changeTrack(Number(row.dataset.track));
  });
  document.addEventListener('click', event => {
    if (!panel.hidden && !button.contains(event.target) && !panel.contains(event.target)) setPanel(false);
  },true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) { setPanel(false); button.focus({preventScroll:true}); }
  });
  const snapshot = () => ({
    version:VERSION, resource, playback, countdown, enabled, selected:tracks[selected][0],
    position:audio.currentTime, duration:Number.isFinite(audio.duration) ? audio.duration : null,
    paused:audio.paused, muted:audio.muted, volume:audio.volume, source:audio.currentSrc,
    readyState:audio.readyState, networkState:audio.networkState, error:audio.error?.code ?? null
  });
  window.__birthdayMusic = {version:VERSION,get state(){return snapshot();},snapshot,events:()=>events.slice()};
  render();
})();
