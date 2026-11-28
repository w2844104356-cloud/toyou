function createCapsuleMachine(section, fortunes) {
  const byId = id => section.querySelector(`#${id}`);
  const art = byId('machine-art');
  const trigger = byId('turn-knob');
  const quick = byId('capsule-quick');
  const knob = byId('machine-knob');
  const coin = byId('capsule-coin');
  const light = byId('capsule-light');
  const pickup = byId('capsule-pickup');
  const review = byId('capsule-review');
  const gold = byId('capsule-gold');
  const veil = document.getElementById('scene-veil');
  const status = byId('capsule-result');
  const steps = [...section.querySelectorAll('.capsule-steps li')];

  const dialog = byId('capsule-dialog');
  const reader = byId('capsule-reader');
  const cabinet = byId('capsule-cabinet');
  const cabinetTitle = byId('capsule-cabinet-title');
  const count = byId('capsule-count');
  const collection = byId('capsule-collection');
  const readerStatus = byId('capsule-reader-status');
  const paper = section.querySelector('.capsule-paper');
  const front = section.querySelector('.capsule-paper-front');
  const back = section.querySelector('.capsule-paper-back');
  const marks = paper.querySelectorAll('.capsule-paper-stamp b');
  const flip = byId('capsule-flip');
  const stamp = byId('capsule-stamp');
  const previous = byId('capsule-previous');
  const next = byId('capsule-next');

  const deck = fortunes.slice();
  for (let index = deck.length - 1; index > 0; index--) {
    const pick = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[pick]] = [deck[pick], deck[index]];
  }
  const goldenFortune = {
    theme: 'gold',
    mark: '☀',
    title: '今天的主角',
    wish: '你把一份份小小的祝福集在了一起。现在，轮到它们合起来祝你生日快乐。愿你常常遇到让你想起今天的小事，也常常记得为自己庆祝。',
    surprise: '今天剩下的时间里，请替未来的你选一件想记住的小事。可以很小，比如这一口蛋糕，或者这个刚好喜欢的夜晚。'
  };
  const sealTarget = Math.min(3, deck.length);
  const opened = [];
  const seals = new Set();
  let goldUsed = false;
  let quickRun = false;
  let state;
  let pending;
  let currentIndex = 0;
  let returnFocus;
  let rattle;

  function canDrawQuickly() {
    return !quickRun && (state === 'landed' || state === 'ready' || (state === 'idle' && deck.length > 0));
  }

  function syncBonus() {
    const goal = byId('capsule-seals');
    const earned = [...seals];
    goal.replaceChildren(...Array.from({ length: sealTarget }, (_, index) => {
      const icon = document.createElement('i');
      const fortune = earned[index];
      icon.textContent = fortune?.mark || '·';
      icon.classList.toggle('is-earned', !!fortune);
      if (fortune) icon.dataset.capsuleTheme = fortune.theme;
      return icon;
    }));
    const unlocked = sealTarget > 0 && seals.size >= sealTarget;
    gold.hidden = !unlocked || goldUsed;
    gold.setAttribute('aria-disabled', String(state !== 'idle'));
    byId('capsule-bonus-hint').textContent = opened.includes(goldenFortune)
      ? '金色扭蛋已收进祝福收藏。'
      : goldUsed
        ? '这颗金色扭蛋等你拆开。'
        : unlocked
          ? '印章集齐，金色扭蛋已解锁。'
          : `已盖 ${seals.size} / ${sealTarget} 枚印章 · 集齐解锁金色扭蛋`;
    goal.parentElement.hidden = sealTarget === 0;
  }

  function setState(nextState, message) {
    state = nextState;
    section.dataset.machineState = state;
    const busy = ['loading', 'rolling', 'opening'].includes(state);
    const hasCapsule = !!deck.length;
    const [label, step] = {
      idle: [hasCapsule ? '投一枚星币' : '查看祝福收藏', 0],
      loading: ['星币入槽…', 0],
      ready: ['转动旋钮', 1],
      rolling: ['扭蛋滚动中…', 1],
      landed: ['拆开扭蛋', 2],
      opening: ['拆蛋中…', 2]
    }[state];
    trigger.lastElementChild.textContent = label;
    trigger.setAttribute('aria-disabled', String(busy || quickRun));
    quick.setAttribute('aria-disabled', String(!canDrawQuickly()));
    review.setAttribute('aria-disabled', String(state === 'opening' || quickRun));
    coin.setAttribute('aria-disabled', String(state !== 'idle' || !hasCapsule));
    knob.setAttribute('aria-disabled', String(state !== 'ready'));
    pickup.hidden = state !== 'landed' && state !== 'opening';
    pickup.setAttribute('aria-disabled', String(state === 'opening' || quickRun));
    steps.forEach((item, index) => {
      if (step === index) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
      item.classList.toggle('is-done', index < step);
    });
    if (message) status.textContent = message;
    syncBonus();
  }

  function tossCoin() {
    const bounds = art.getBoundingClientRect();
    const from = coin.firstElementChild.getBoundingClientRect();
    const to = byId('capsule-slot').getBoundingClientRect();
    const star = document.createElement('span');
    star.className = 'machine-flying-coin';
    star.setAttribute('aria-hidden', 'true');
    star.textContent = '✦';
    star.style.left = `${from.left + from.width / 2 - bounds.left}px`;
    star.style.top = `${from.top + from.height / 2 - bounds.top}px`;
    art.append(star);

    const dx = to.left + to.width / 2 - from.left - from.width / 2;
    const dy = to.top + to.height / 2 - from.top - from.height / 2;
    return star.animate([
      { transform: 'translate(-50%, -50%) scale(1)' },
      { transform: `translate(calc(-50% + ${dx * .53}px), calc(-50% + ${dy * .53 - 36}px)) rotateY(200deg) scale(1.12)`, offset: .58 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotateY(440deg) scale(.26)`, opacity: 0 }
    ], { duration: 510, easing: 'cubic-bezier(.24,.56,.24,1)', fill: 'both' }).finished.finally(() => star.remove());
  }

  async function insertCoin() {
    if (state !== 'idle' || !deck.length) return;
    setState('loading', '星币正飞向投币口。');
    try {
      await tossCoin();
    } finally {
      if (quickRun) spin(deck.pop());
      else setState('ready', '星币已就位。转一下旋钮，让扭蛋滚出来。');
    }
  }

  function spin(fortune) {
    pending = fortune;
    art.dataset.capsuleTheme = fortune.theme;
    setState('rolling', fortune === goldenFortune ? '金色扭蛋正在滚出来。' : '听，扭蛋滚向托盘了。');
    setTimeout(() => {
      setState('landed', quickRun ? '扭蛋到托盘啦，马上拆开。' : '扭蛋到托盘啦。点托盘里的扭蛋，把它拆开。');
      if (quickRun) setTimeout(unwrap, 320);
    }, 1450);
  }

  function setSide(flipped) {
    const fortune = opened[currentIndex];
    const sealed = seals.has(fortune);
    paper.classList.toggle('is-flipped', flipped);
    back.classList.toggle('has-seal', sealed);
    front.setAttribute('aria-hidden', String(flipped));
    back.setAttribute('aria-hidden', String(!flipped));
    flip.textContent = flipped ? '翻回祝福' : '翻面看彩蛋';
    flip.setAttribute('aria-pressed', String(flipped));
    stamp.hidden = !flipped || fortune === goldenFortune;
    stamp.setAttribute('aria-disabled', String(sealed));
    stamp.textContent = sealed ? '已盖章' : '盖下这枚印章';
    readerStatus.textContent = '';
  }

  function showFortune(index) {
    if (!opened[index]) return;
    currentIndex = index;
    const { theme, mark, title, wish, surprise } = opened[index];
    dialog.dataset.capsuleTheme = theme;
    byId('capsule-paper-title').textContent = title;
    byId('capsule-paper-wish').textContent = wish;
    byId('capsule-paper-surprise').textContent = surprise;
    for (const symbol of marks) symbol.textContent = mark;
    setSide(false);
    section.querySelector('.capsule-history').hidden = opened.length < 2;
    previous.disabled = index === 0;
    next.disabled = index === opened.length - 1;
    byId('capsule-paper-position').textContent = `${index + 1} / ${opened.length}`;
  }

  function openDialog(showReader, focusAfter) {
    reader.hidden = !showReader;
    cabinet.hidden = showReader;
    dialog.setAttribute('aria-label', showReader ? '扭蛋祝福' : '祝福收藏');
    if (!dialog.open) {
      returnFocus = focusAfter;
      dialog.showModal();
      document.body.classList.add('card-open');
    }
    (showReader ? flip : cabinetTitle).focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }

  function openCollection() {
    if (state === 'opening' || quickRun) return;
    count.textContent = opened.length
      ? `已拆开 ${opened.length} 张祝福 · 已盖 ${seals.size} 枚印章`
      : '还没有拆开的祝福。投一枚星币，收下第一张。';
    collection.replaceChildren(...opened.map((fortune, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.capsuleTheme = fortune.theme;
      const symbol = document.createElement('span');
      symbol.className = 'cabinet-symbol';
      symbol.setAttribute('aria-hidden', 'true');
      symbol.textContent = fortune.mark;
      const title = document.createElement('strong');
      title.textContent = fortune.title;
      const tag = document.createElement('small');
      tag.textContent = fortune === goldenFortune ? '金色扭蛋' : seals.has(fortune) ? '已盖章' : '可翻面盖章';
      button.append(symbol, title, tag);
      button.addEventListener('click', () => {
        showFortune(index);
        openDialog(true);
      });
      return button;
    }));
    openDialog(false, review);
  }

  function unwrap() {
    if (state !== 'landed') return;
    if (document.activeElement === pickup) trigger.focus({ preventScroll: true });
    setState('opening', '扭蛋打开了，祝福正在展开。');
    setTimeout(() => {
      const index = opened.push(pending) - 1;
      const focusAfter = quickRun && deck.length ? quick : trigger;
      quickRun = false;
      pending = null;
      setState('idle', deck.length ? '祝福已收入收藏。准备好就再投一枚。' : '普通祝福都已拆开，可以到收藏里慢慢回看。');
      const reveal = () => {
        if (!veil.hidden) {
          requestAnimationFrame(reveal);
          return;
        }
        const bounds = section.getBoundingClientRect();
        const middle = window.innerHeight / 2;
        if (state === 'idle' && !dialog.open && bounds.top <= middle && bounds.bottom > middle) {
          showFortune(index);
          openDialog(true, focusAfter);
        }
      };
      reveal();
    }, 540);
  }

  function useMachine() {
    if (state === 'idle') {
      if (deck.length) insertCoin();
      else openCollection();
    } else if (state === 'ready') {
      spin(deck.pop());
    } else if (state === 'landed') {
      unwrap();
    }
  }

  quick.addEventListener('click', () => {
    if (!canDrawQuickly()) return;
    quickRun = true;
    useMachine();
  });
  trigger.addEventListener('click', () => {
    if (!quickRun) useMachine();
  });
  coin.addEventListener('click', insertCoin);
  knob.addEventListener('click', () => {
    if (state === 'ready') spin(deck.pop());
    else if (state === 'idle' && deck.length) status.textContent = '先点旁边的星币投一枚，旋钮就亮了。';
    else if (state === 'landed') status.textContent = '上一颗扭蛋还在托盘里，先把它拆开吧。';
  });
  gold.addEventListener('click', () => {
    if (state !== 'idle' || goldUsed || !sealTarget || seals.size < sealTarget) return;
    goldUsed = true;
    trigger.focus({ preventScroll: true });
    spin(goldenFortune);
  });
  pickup.addEventListener('click', () => {
    if (!quickRun) unwrap();
  });
  const balls = section.querySelector('.machine-balls');
  byId('capsule-glass').addEventListener('click', () => {
    if (state === 'rolling' || state === 'opening') return;
    rattle?.cancel();
    rattle = balls.animate([
      { transform: 'none' },
      { transform: 'translate(-1%, -10%) rotate(-6deg)', offset: .27 },
      { transform: 'translate(1%, -5%) rotate(5deg)', offset: .49 },
      { transform: 'translateY(-2%) rotate(-3deg)', offset: .7 },
      { transform: 'none' }
    ], { duration: 570, easing: 'ease-out' });
    if (state === 'idle' && deck.length) status.textContent = '叮！玻璃里的扭蛋晃了晃。投一枚星币就能抽取。';
  });
  light.addEventListener('click', () => {
    const starLight = section.dataset.machineLight !== 'stars';
    section.dataset.machineLight = starLight ? 'stars' : 'warm';
    light.setAttribute('aria-pressed', String(starLight));
  });

  review.addEventListener('click', openCollection);
  byId('capsule-view-collection').addEventListener('click', openCollection);
  flip.addEventListener('click', () => {
    setSide(!paper.classList.contains('is-flipped'));
  });
  stamp.addEventListener('click', () => {
    const fortune = opened[currentIndex];
    if (stamp.hidden || seals.has(fortune)) return;
    seals.add(fortune);
    setSide(true);
    back.animate([{ transform: 'rotateY(180deg) scale(1.02)' }, { transform: 'rotateY(180deg)' }], { duration: 260, easing: 'ease-out' });
    syncBonus();
    readerStatus.textContent = seals.size === sealTarget ? '盖章成功！回扭蛋机领取金色扭蛋。' : '盖章成功，已收入祝福收藏。';
  });
  previous.addEventListener('click', () => {
    showFortune(currentIndex - 1);
    if (previous.disabled) flip.focus({ preventScroll: true });
  });
  next.addEventListener('click', () => {
    showFortune(currentIndex + 1);
    if (next.disabled) flip.focus({ preventScroll: true });
  });
  byId('capsule-repeat').addEventListener('click', () => {
    if (returnFocus !== quick) returnFocus = trigger;
    dialog.close();
  });
  byId('capsule-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    document.body.classList.remove('card-open');
    returnFocus?.focus({ preventScroll: true });
  });

  setState('idle', deck.length ? '点星币或下方按钮，开始第一轮。' : '可以打开祝福收藏。');
  return {
    setVisible(visible) {
      art.classList.toggle('is-offscreen', !visible);
    }
  };
}
