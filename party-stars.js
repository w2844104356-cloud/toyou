function createPartyStars(section, stage, announce) {
  const layer = section.querySelector('#party-star-layer');
  const task = section.querySelector('#party-star-task');
  const goal = section.querySelector('#party-star-goal');
  const total = section.querySelector('#party-star-total');
  const restart = section.querySelector('#party-star-replay');
  const sign = section.querySelector('#party-star-sign');
  const gift = stage.querySelector('[data-party-prop="gold-gift"]');
  const stars = [...layer.querySelectorAll('.party-star')];
  const collected = new Set();
  const flights = new Set();
  const hint = '把星星拖进金色礼物盒，轻点星星也可以收集。';
  let enabled = false;
  let finished = false;
  let drag;
  let ignoreClick;

  const ready = () => collected.size === stars.length;

  function render() {
    task.hidden = !enabled;
    layer.hidden = !enabled || finished;
    restart.hidden = !finished;
    sign.hidden = !finished;
    goal.textContent = finished ? '派对已点亮' : ready() ? '打开金色礼物' : '收集祝福星';
    total.textContent = `${collected.size} / ${stars.length}`;
    gift.dataset.starCount = String(collected.size);
    gift.classList.toggle('is-star-receiver', enabled && !finished);
    gift.classList.toggle('is-star-ready', enabled && !finished && ready());
    gift.setAttribute('aria-label', enabled && ready() && !finished ? '打开装好星星的金色礼物' : '金色礼物');
    stage.classList.toggle('is-star-celebration', finished);
  }

  function sendToGift(star) {
    const origin = star.getBoundingClientRect();
    const target = gift.getBoundingClientRect();
    const room = stage.getBoundingClientRect();
    const x = origin.left + origin.width / 2;
    const y = origin.top + origin.height / 2;
    const dx = target.left + target.width / 2 - x;
    const dy = target.top + target.height * .49 - y;
    const glint = document.createElement('span');
    glint.className = 'party-star-flight';
    glint.textContent = '✦';
    glint.setAttribute('aria-hidden', 'true');
    glint.style.left = `${x - room.left}px`;
    glint.style.top = `${y - room.top}px`;
    stage.append(glint);
    flights.add(glint);
    const motion = glint.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * .53}px, ${dy * .37 - 18}px) scale(1.18)`, opacity: 1, offset: .55 },
      { transform: `translate(${dx}px, ${dy}px) scale(.18)`, opacity: 0 }
    ], { duration: 470, easing: 'cubic-bezier(.21,.59,.34,1)' });
    const remove = () => { flights.delete(glint); glint.remove(); };
    motion.finished.then(remove, remove);
  }

  function collect(star) {
    if (!enabled || finished || collected.has(star)) return;
    const hadFocus = document.activeElement === star;
    sendToGift(star);
    collected.add(star);
    star.hidden = true;
    if (ready()) gift.setAttribute('aria-pressed', 'false');
    render();
    if (hadFocus) (stars.find(item => !collected.has(item)) ?? gift).focus({ preventScroll: true });
    announce(ready() ? '三颗星都装进去了。打开金色礼物吧。' : '一颗星落进了礼物盒。');
  }

  function resetDrag() {
    if (!drag) return;
    const { star, pointer } = drag;
    drag = null;
    if (star.hasPointerCapture(pointer)) star.releasePointerCapture(pointer);
    star.classList.remove('is-dragging');
    star.style.removeProperty('--star-dx');
    star.style.removeProperty('--star-dy');
  }

  for (const star of stars) {
    star.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || !enabled || drag) return;
      ignoreClick = null;
      drag = { star, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      star.setPointerCapture(event.pointerId);
    });
    star.addEventListener('pointermove', event => {
      if (drag?.pointer !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 8) return;
      drag.moved = true;
      star.classList.add('is-dragging');
      star.style.setProperty('--star-dx', `${dx}px`);
      star.style.setProperty('--star-dy', `${dy}px`);
    });
    star.addEventListener('pointerup', event => {
      if (drag?.pointer !== event.pointerId) return;
      if (drag.moved) {
        ignoreClick = star;
        const { left, right, top, bottom } = gift.getBoundingClientRect();
        const margin = 13;
        const { clientX: x, clientY: y } = event;
        if (x >= left - margin && x <= right + margin && y >= top - margin && y <= bottom + margin) collect(star);
        else announce('星星飘回去了，再拖到金色礼物盒试试。');
      }
      resetDrag();
    });
    for (const event of ['pointercancel', 'lostpointercapture']) {
      star.addEventListener(event, pointer => { if (drag?.pointer === pointer.pointerId) resetDrag(); });
    }
    star.addEventListener('click', event => {
      if (ignoreClick !== star || event.detail === 0) collect(star);
    });
  }

  restart.addEventListener('click', () => {
    if (!enabled || !finished) return;
    finished = false;
    collected.clear();
    ignoreClick = null;
    stars.forEach(star => { star.hidden = false; });
    gift.setAttribute('aria-pressed', 'false');
    render();
    stars[0].focus({ preventScroll: true });
    announce(hint);
  });

  return {
    setEnabled(value) {
      enabled = value;
      if (!enabled) resetDrag();
      render();
      if (!enabled) return '道具慢慢落回桌面了。';
      if (finished) return '派对已经点亮，可以再玩一次。';
      return ready() ? '三颗星都装进去了。打开金色礼物吧。' : hint;
    },
    openGift() {
      if (!enabled || finished || !ready()) return false;
      finished = true;
      gift.setAttribute('aria-pressed', 'true');
      render();
      return true;
    },
    leave() {
      resetDrag();
      flights.forEach(glint => glint.remove());
      flights.clear();
    }
  };
}
