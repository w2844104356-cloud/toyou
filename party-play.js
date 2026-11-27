function createPartyBubbles(stage, machine, controls, sprinkle, announce) {
  const layer = stage.querySelector('#party-bubble-layer');
  const bubbles = new Map();
  let lastBlow = -Infinity;

  function removeBubble(bubble, restoreFocus = true) {
    const flight = bubbles.get(bubble);
    if (!flight) return;
    bubbles.delete(bubble);
    flight.cancel();
    if (restoreFocus && document.activeElement === bubble) {
      const neighbor = [...bubbles.keys()].find(item => item.tabIndex === 0);
      (neighbor ?? controls).focus({ preventScroll: true });
    }
    bubble.remove();
  }

  function blow() {
    const now = performance.now();
    if (now - lastBlow < 650 || bubbles.size > 8) return;
    lastBlow = now;
    const weightless = stage.classList.contains('is-weightless');
    const box = stage.getBoundingClientRect();
    const nozzle = machine.querySelector('.bubble-maker i').getBoundingClientRect();
    const startX = nozzle.left + nozzle.width / 2 - box.left;
    const startY = nozzle.top - box.top;
    const announcement = weightless ? '泡泡在半空打转。点一下试试。' : '泡泡飘起来了。点它就会破。';
    announce(announcement);
    const colors = ['#c2f4e4', '#ffe6b4', '#ffd0bb', '#ace2e6'];

    colors.forEach((color, index) => {
      const bubble = document.createElement('button');
      bubble.type = 'button';
      bubble.className = 'party-bubble';
      bubble.setAttribute('aria-label', '戳破泡泡');
      bubble.tabIndex = -1;
      bubble.style.left = `${startX}px`;
      bubble.style.top = `${startY}px`;
      bubble.style.setProperty('--bubble-color', color);
      bubble.style.setProperty('--bubble-size', `${44 + index * 4}px`);
      layer.append(bubble);

      const distanceX = box.width * (.32 + index * .115) - startX;
      const distanceY = box.height * (.42 - index * .038) - startY;
      const flight = bubble.animate([
        { transform: 'translate(-50%, -50%) scale(.12)', opacity: 0 },
        { transform: `translate(calc(-50% + ${distanceX}px), calc(-50% + ${distanceY}px)) scale(1)`, opacity: 1, offset: .24 },
        { transform: `translate(calc(-50% + ${distanceX + (index % 2 ? 12 : -10)}px), calc(-50% + ${distanceY - (weightless ? 8 : 23)}px)) scale(1.04)`, opacity: 1, offset: .67 },
        { transform: `translate(calc(-50% + ${distanceX + (weightless ? -5 : 19)}px), calc(-50% + ${distanceY - (weightless ? 5 : 60)}px)) scale(.85)`, opacity: 0 }
      ], { duration: weightless ? 6600 : 4600, delay: index * 110, fill: 'both' });
      bubbles.set(bubble, flight);
      flight.ready.then(() => {
        if (bubbles.has(bubble)) bubble.tabIndex = 0;
      }, () => {});
      flight.finished.then(() => removeBubble(bubble), () => {});
      bubble.addEventListener('click', () => {
        sprinkle(bubble, 11, false, true);
        removeBubble(bubble);
      });
    });
  }

  return { blow, clear() {
    for (const bubble of bubbles.keys()) removeBubble(bubble, false);
    lastBlow = -Infinity;
  } };
}

function installPartyBalloon(button, stage, announce) {
  const balloon = button.querySelector('.party-bob');
  let grip;
  let traveled = false;
  let rebound;
  const offset = (x, y) => `${x}px ${y}px`;

  function release(event, fling) {
    if (grip?.pointer !== event.pointerId) return;
    const { moved, dx, dy } = grip;
    grip = null;
    button.classList.remove('is-held');
    if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
    if (!moved) return;
    traveled = true;
    const floating = stage.classList.contains('is-weightless');
    balloon.style.removeProperty('translate');
    rebound = balloon.animate([
      { translate: offset(dx, dy) },
      { translate: offset(dx * (fling ? 1.12 : .65), dy * (fling ? 1.1 : .65) - (floating && fling ? 14 : 0)), offset: .23 },
      { translate: offset(-dx * .15, -dy * .12), offset: .74 },
      { translate: '0 0' }
    ], { duration: floating ? 1100 : 690, easing: 'ease-out' });
    if (fling) {
      announce(floating ? '气球在失重里多飘了一会儿。' : '松手了，气球又弹了回来。');
    }
  }

  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || grip) return;
    traveled = false;
    rebound?.cancel();
    grip = { pointer: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0, moved: false };
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointermove', event => {
    if (grip?.pointer !== event.pointerId) return;
    const dx = event.clientX - grip.x;
    const dy = event.clientY - grip.y;
    if (!grip.moved && Math.hypot(dx, dy) < 7) return;
    grip.moved = true;
    button.classList.add('is-held');
    const room = stage.getBoundingClientRect();
    const anchor = button.getBoundingClientRect();
    grip.dx = Math.max(room.left - anchor.left, Math.min(room.right - anchor.right, dx));
    grip.dy = Math.max(room.top - anchor.top, Math.min(room.bottom - anchor.bottom, dy));
    balloon.style.translate = offset(grip.dx, grip.dy);
  });
  button.addEventListener('pointerup', event => release(event, true));
  for (const name of ['pointercancel', 'lostpointercapture']) button.addEventListener(name, event => release(event, false));

  return event => {
    const suppress = traveled && event.detail !== 0;
    traveled = false;
    return suppress;
  };
}
