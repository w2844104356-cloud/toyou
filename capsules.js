function createCapsuleMachine(section, fortunes) {
  const find = selector => section.querySelector(selector);
  const art = find('#machine-art');
  const trigger = find('#turn-knob');
  const knob = find('#machine-knob');
  const pickup = find('#capsule-pickup');
  const review = find('#capsule-review');
  const status = find('#capsule-result');
  const count = find('#capsule-count');
  const dialog = find('#capsule-dialog');
  const paper = find('.capsule-paper');
  const front = find('.capsule-paper-front');
  const back = find('.capsule-paper-back');
  const flip = find('#capsule-flip');
  const historyControls = find('.capsule-history');
  const previous = find('#capsule-previous');
  const next = find('#capsule-next');

  const opened = [];
  let deck = [];
  let lastDrawn;
  let pending;
  let rollTimer = 0;
  let shownIndex = 0;
  let latestOpened = 0;

  function nextFortune() {
    if (!deck.length) {
      deck = fortunes.slice();
      for (let index = deck.length - 1; index > 0; index--) {
        const pick = Math.floor(Math.random() * (index + 1));
        [deck[index], deck[pick]] = [deck[pick], deck[index]];
      }
      if (deck.length > 1 && deck.at(-1) === lastDrawn) {
        const end = deck.length - 1;
        [deck[0], deck[end]] = [deck[end], deck[0]];
      }
    }
    lastDrawn = deck.pop();
    return lastDrawn;
  }

  function setButton(label, spinning) {
    trigger.lastElementChild.textContent = label;
    for (const button of [trigger, knob]) button.setAttribute('aria-disabled', String(spinning));
    knob.setAttribute('aria-label', label);
  }

  function land() {
    if (!rollTimer) return;
    clearTimeout(rollTimer);
    rollTimer = 0;
    art.classList.remove('is-turning');
    pickup.hidden = false;
    status.textContent = '扭蛋落下来了，点一下拆开。';
    setButton('拆开扭蛋', false);
  }

  function spin() {
    if (pending || !fortunes.length) return;
    pending = nextFortune();
    art.dataset.capsuleTheme = pending.theme;
    review.disabled = true;
    status.textContent = '扭蛋正在滚出来。';
    setButton('正在转动…', true);
    art.classList.add('is-turning');
    rollTimer = setTimeout(land, 1420);
  }

  function setSide(flipped) {
    paper.classList.toggle('is-flipped', flipped);
    front.setAttribute('aria-hidden', String(flipped));
    back.setAttribute('aria-hidden', String(!flipped));
    flip.textContent = flipped ? '翻回祝福' : '翻面看彩蛋';
    flip.setAttribute('aria-pressed', String(flipped));
  }

  function showFortune(index) {
    shownIndex = index;
    const { theme, mark, title, wish, surprise } = opened[index];
    dialog.dataset.capsuleTheme = theme;
    find('#capsule-paper-title').textContent = title;
    find('#capsule-paper-wish').textContent = wish;
    find('#capsule-paper-surprise').textContent = surprise;
    for (const stamp of paper.querySelectorAll('.capsule-paper-stamp b')) stamp.textContent = mark;
    setSide(false);
    historyControls.hidden = opened.length < 2;
    previous.disabled = index === 0;
    next.disabled = index === opened.length - 1;
    find('#capsule-paper-position').textContent = `${index + 1} / ${opened.length}`;
  }

  function openFortune(index) {
    showFortune(index);
    dialog.showModal();
    document.body.classList.add('card-open');
    flip.focus({ preventScroll: true });
  }

  function unwrap() {
    if (rollTimer || !pending) return;
    if (!opened.includes(pending)) opened.push(pending);
    latestOpened = opened.indexOf(pending);
    pending = null;
    pickup.hidden = true;
    review.hidden = false;
    review.disabled = false;
    status.textContent = '';
    count.textContent = `已拆开 ${opened.length} / ${fortunes.length} 种祝福`;
    setButton('再扭一次', false);
    openFortune(latestOpened);
  }

  function useMachine() {
    if (pending) unwrap();
    else spin();
  }

  trigger.addEventListener('click', useMachine);
  knob.addEventListener('click', useMachine);
  pickup.addEventListener('click', unwrap);
  review.addEventListener('click', () => openFortune(latestOpened));
  flip.addEventListener('click', () => setSide(!paper.classList.contains('is-flipped')));
  previous.addEventListener('click', () => showFortune(shownIndex - 1));
  next.addEventListener('click', () => showFortune(shownIndex + 1));
  find('#capsule-repeat').addEventListener('click', () => {
    dialog.close();
    spin();
  });
  find('#capsule-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    document.body.classList.remove('card-open');
    trigger.focus({ preventScroll: true });
  });

  return {
    setVisible(visible) {
      art.classList.toggle('is-offscreen', !visible);
      if (!visible) land();
    }
  };
}
