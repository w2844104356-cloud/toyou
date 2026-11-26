function createPartyRoom(section) {
  const stage = section.querySelector('#gravity-art');
  const gravity = section.querySelector('#gravity-toggle');
  const label = section.querySelector('#gravity-label');
  const feedback = section.querySelector('#party-feedback');
  const moon = section.querySelector('#party-moon');
  const meteor = section.querySelector('#party-meteor');
  const sign = section.querySelector('#party-star-sign');
  const message = section.querySelector('#party-sign-message');
  const candle = stage.querySelector('[data-party-prop="cake"]');
  const balloons = [...stage.querySelectorAll('[data-party-prop="star"], [data-party-prop="round"]')];
  const starGame = createPartyStars(section, stage, message => { feedback.textContent = message; });
  const colors = ['#ffe0a0', '#f9aaba', '#c6b5ff', '#9fe4d9', '#fff1dc'];
  const fleckDensity = matchMedia('(pointer: coarse)').matches ? .72 : 1;
  const bursts = new Map();
  const balloonVisits = new Set();
  let meteorFlight;

  function animate(element, frames, duration) {
    element.getAnimations().forEach(animation => animation.cancel());
    return element.animate(frames.map(transform => ({ transform })), { duration, easing: 'ease-in-out' });
  }

  function sprinkle(button, count, wide = false) {
    bursts.get(button)?.remove();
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
      const angle = (Math.random() - .5) * (wide ? 2.65 : 2.14);
      const radius = distance * (.4 + Math.random() * .6);
      fleck.style.setProperty('--arc-x', `${Math.sin(angle) * radius}px`);
      fleck.style.setProperty('--arc-y', `${-Math.cos(angle) * radius}px`);
      fleck.style.setProperty('--spin', `${(Math.random() - .5) * 680}deg`);
      fleck.style.setProperty('--fleck', colors[index % colors.length]);
      burst.append(fleck);
    }

    stage.append(burst);
    bursts.set(button, burst);
    const fade = burst.animate([{ opacity: 1 }, { opacity: 1, offset: .6 }, { opacity: 0 }], { duration: 850 });
    const remove = () => {
      if (bursts.get(button) === burst) bursts.delete(button);
      burst.remove();
    };
    fade.finished.then(remove, remove);
  }

  function toggle(button) {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    return on;
  }

  function gift(button, openMessage) {
    const open = toggle(button);
    if (open) sprinkle(button, 13);
    return open ? openMessage : '礼物重新系好了。';
  }

  function pairBalloons(button) {
    if (gravity.getAttribute('aria-pressed') !== 'true') return '';
    balloonVisits.add(button);
    if (balloonVisits.size < balloons.length) return '';
    balloonVisits.clear();
    balloons.forEach((balloon, index) => {
      const toward = index === 0 ? 1 : -1;
      animate(balloon.querySelector('.party-figure'), [
        'none',
        `translate(${toward * 44}%, -23%) rotate(${toward * 28}deg)`,
        `translate(${toward * 18}%, -9%) rotate(${toward * -13}deg)`,
        'none'
      ], 940);
      sprinkle(balloon, 13);
    });
    return '原来两只气球会一起跳舞。愿你这一岁的快乐常常成双。';
  }

  const actions = {
    star(button, figure) {
      const duet = pairBalloons(button);
      if (duet) return duet;
      animate(figure, ['none', 'translate(-10%, -22%) rotate(-29deg) scale(1.08)', 'translate(5%, -8%) rotate(12deg)', 'none'], 760);
      sprinkle(button, 9);
      return '星星气球打了个转，抖下一点星光。';
    },
    round(button, figure) {
      const duet = pairBalloons(button);
      if (duet) return duet;
      animate(figure, ['none', 'translate(14%, -26%) rotate(20deg)', 'translate(-11%, -8%) rotate(-15deg)', 'none'], 860);
      return '珍珠气球晃着丝带飘了一圈。';
    },
    'lilac-gift'(button) {
      return gift(button, '打开紫色礼物，里面藏着一颗星星。');
    },
    'gold-gift'(button) {
      if (starGame.openGift()) {
        sprinkle(button, 26, true);
        return '生日快乐！你亲手点亮了这场派对。';
      }
      return gift(button, '打开金色礼物，洒出了一把彩纸。');
    },
    cake(button, figure) {
      const lit = toggle(button);
      animate(figure, ['none', 'translateY(-5%) scale(1.03)', 'none'], 430);
      if (lit) sprinkle(button, 7);
      return lit ? '杯子蛋糕的蜡烛点亮啦。' : '杯子蛋糕的蜡烛熄灭了。';
    },
    hat(button, figure) {
      animate(figure, ['none', 'translateY(-28%) rotate(-25deg)', 'translateY(-12%) rotate(23deg)', 'none'], 670);
      sprinkle(button, 8);
      return '派对尖帽跳起来翻了个跟头。';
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
    if (!weightless) balloonVisits.clear();
    stage.classList.toggle('is-weightless', weightless);
    label.textContent = weightless ? '恢复重力' : '开启失重';
    feedback.textContent = starGame.setEnabled(weightless);
  });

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

  sign.addEventListener('click', () => {
    if (sign.hidden) return;
    message.hidden = false;
    animate(sign, ['none', 'scale(1.06)', 'none'], 460);
    sprinkle(sign, 14);
    feedback.textContent = '你找到了派对最后留给你的一句话。';
  });

  for (const button of stage.querySelectorAll('[data-party-prop]')) {
    const action = actions[button.dataset.partyProp];
    const figure = button.querySelector('.party-figure');
    button.addEventListener('click', () => { feedback.textContent = action(button, figure); });
  }

  return {
    setVisible(visible) {
      stage.classList.toggle('is-offscreen', !visible);
      if (!visible) {
        starGame.leave();
        meteorFlight?.cancel();
        meteorFlight = null;
        bursts.forEach(burst => burst.remove());
        bursts.clear();
      }
    }
  };
}
