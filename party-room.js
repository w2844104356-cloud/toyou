function createPartyRoom(section) {
  const stage = section.querySelector('#gravity-art');
  const gravity = section.querySelector('#gravity-toggle');
  const label = section.querySelector('#gravity-label');
  const feedback = section.querySelector('#party-feedback');
  const moon = section.querySelector('#party-moon');
  const meteor = section.querySelector('#party-meteor');
  const candle = stage.querySelector('[data-party-prop="cake"]');
  const controls = section.querySelector('#party-blow');
  const machine = stage.querySelector('[data-party-prop="bubbles"]');
  const announce = message => { feedback.textContent = message; };
  const bubbles = createPartyBubbles(stage, machine, controls, sprinkle, announce);
  const colors = ['#e8c899', '#e7b7aa', '#d6c0e8', '#aec9e4', '#f6edf9'];
  const fleckDensity = matchMedia('(pointer: coarse)').matches ? .72 : 1;
  const bursts = new Map();
  let meteorFlight;

  function animate(element, frames, duration) {
    element.getAnimations().forEach(animation => animation.cancel());
    return element.animate(frames.map(transform => ({ transform })), { duration, easing: 'ease-in-out' });
  }

  function sprinkle(button, count, wide = false, burstInPlace = false) {
    const burstKey = burstInPlace ? 'bubble' : button;
    bursts.get(burstKey)?.remove();
    const bounds = stage.getBoundingClientRect();
    const prop = (button.querySelector('.party-figure') ?? button).getBoundingClientRect();
    const burst = document.createElement('span');
    burst.className = 'party-burst';
    burst.setAttribute('aria-hidden', 'true');
    burst.style.left = `${prop.left - bounds.left + prop.width / 2}px`;
    burst.style.top = `${prop.top - bounds.top + prop.height * .29}px`;
    const distance = Math.min(bounds.width * (wide ? .3 : .18), wide ? 175 : 102);

    const fleckCount = Math.round(count * fleckDensity);
    for (let index = 0; index < fleckCount; index++) {
      const fleck = document.createElement('i');
      const angle = (Math.random() - .5) * (burstInPlace ? 2 * Math.PI : wide ? 2.65 : 2.14);
      const radius = distance * (.4 + Math.random() * .6) * (burstInPlace ? .38 : 1);
      fleck.style.setProperty('--arc-x', `${Math.sin(angle) * radius}px`);
      fleck.style.setProperty('--arc-y', `${-Math.cos(angle) * radius}px`);
      fleck.style.setProperty('--spin', `${(Math.random() - .5) * 680}deg`);
      fleck.style.setProperty('--fleck', colors[index % colors.length]);
      burst.append(fleck);
    }

    stage.append(burst);
    bursts.set(burstKey, burst);
    const fade = burst.animate([{ opacity: 1 }, { opacity: 1, offset: .6 }, { opacity: 0 }], { duration: 850 });
    const remove = () => {
      if (bursts.get(burstKey) === burst) bursts.delete(burstKey);
      burst.remove();
    };
    fade.finished.then(remove, remove);
  }

  function toggle(button) {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    return on;
  }

  const actions = {
    star(button, figure) {
      animate(figure, ['none', 'translate(-10%, -22%) rotate(-29deg) scale(1.08)', 'translate(5%, -8%) rotate(12deg)', 'none'], 760);
      sprinkle(button, 9);
      return '星星气球打了个转，抖下一点星光。';
    },
    round(button, figure) {
      animate(figure, ['none', 'translate(14%, -26%) rotate(20deg)', 'translate(-11%, -8%) rotate(-15deg)', 'none'], 860);
      return '珍珠气球晃着丝带飘了一圈。';
    },
    'teal-gift'(button) {
      const opened = toggle(button);
      if (opened) {
        const balloons = stage.querySelectorAll('.balloon-figure');
        balloons.forEach((figure, index) => {
          const direction = index === 0 ? 1 : -1;
          animate(figure, ['none', `translate(${direction * 24}%, -20%) rotate(${direction * 24}deg)`, `rotate(${direction * -15}deg)`, 'none'], 980);
        });
        sprinkle(button, 14);
      }
      return opened ? '礼物盒里吹出一阵风，两只气球一起跳了个舞。' : '雾蓝礼物合上了，还可以再打开。';
    },
    'gold-gift'(button) {
      const open = toggle(button);
      stage.classList.toggle('has-party-lights', open);
      if (open) sprinkle(button, 26, true);
      return open ? '杏桃礼物打开了，灯光正在桌面上跳舞。' : '派对灯光熄下来了。';
    },
    cake(button, figure) {
      const lit = toggle(button);
      animate(figure, ['none', 'translateY(-5%) scale(1.03)', 'none'], 430);
      if (lit) sprinkle(button, 7);
      return lit ? '杯子蛋糕的蜡烛点亮啦。' : '杯子蛋糕的蜡烛熄灭了。';
    },
    horn(button, figure) {
      animate(figure.querySelector('i'), ['scaleX(1)', 'scaleX(1.95)', 'scaleX(1.95)', 'scaleX(1)'], 630);
      animate(figure.querySelector('span'), ['none', 'translateX(108%)', 'translateX(108%)', 'none'], 630);
      sprinkle(button, 6);
      return '彩纸吹龙展开，又卷了起来。';
    },
    popper(button, figure) {
      animate(figure, ['none', 'translate(-8%, 8%) rotate(-16deg)', 'translate(5%, -8%) rotate(7deg)', 'none'], 470);
      sprinkle(button, 22, true);
      return '礼花筒喷出了一阵彩纸！';
    }
  };

  gravity.addEventListener('click', () => {
    const weightless = toggle(gravity);
    stage.classList.toggle('is-weightless', weightless);
    label.textContent = weightless ? '恢复重力' : '开启失重';
    announce(weightless ? '桌上的小东西浮起来了。现在吹出的泡泡会多飘一会儿。' : '重力回来了，桌上的东西慢慢落下。');
  });

  controls.addEventListener('click', bubbles.blow);
  machine.addEventListener('click', bubbles.blow);

  moon.addEventListener('click', () => {
    if (candle.getAttribute('aria-pressed') === 'true') {
      feedback.textContent = '玻璃上映着烛光，晚一点也许能看清窗外。';
      return;
    }
    meteorFlight?.cancel();
    const drop = moon.parentElement.clientHeight * .38;
    meteorFlight = meteor.animate([
      { transform: 'translate(18%, -5px)', opacity: 0 },
      { opacity: 1, offset: .22 },
      { opacity: .9, offset: .68 },
      { transform: `translate(-185%, ${drop}px)`, opacity: 0 }
    ], { duration: 1150, easing: 'ease-out' });
    feedback.textContent = '窗外有颗流星。给还没说出口的愿望留个位置吧。';
  });

  for (const button of stage.querySelectorAll('[data-party-prop]')) {
    const action = actions[button.dataset.partyProp];
    if (!action) continue;
    const figure = button.querySelector('.party-figure');
    const skipClick = button.hasAttribute('data-scene-drag') && installPartyBalloon(button, stage, announce);
    button.addEventListener('click', event => {
      if (!skipClick || !skipClick(event)) announce(action(button, figure));
    });
  }

  function stopTransientEffects() {
    bubbles.clear();
    meteorFlight?.cancel();
    meteorFlight = null;
    bursts.forEach(burst => burst.remove());
    bursts.clear();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopTransientEffects();
  });

  return {
    setVisible(visible) {
      const wasVisible = !stage.classList.contains('is-offscreen');
      stage.classList.toggle('is-offscreen', !visible);
      if (wasVisible && !visible) stopTransientEffects();
    }
  };
}
