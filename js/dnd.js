/* =======================================================
   Drag & Drop: HTML5 API (мышь) + эмуляция для тач-экранов
   + перетаскивание с клавиатуры (Пробел → стрелки → Enter).

   Источники помечены data-drag-type / data-drag-id,
   цели — data-drop. Все три режима используют одни и те же
   canDrop() и onDrop(), поэтому ведут себя одинаково.
   ======================================================= */

export function initDnd({ canDrop, onDrop, announce, describe }) {
  let payload = null;          // что сейчас тащим: { type, id }
  let hoverEl = null;          // подсвеченная цель
  let suppressClick = false;   // гасим клик сразу после тач-перетаскивания
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const payloadFrom = (el) => ({ type: el.dataset.dragType, id: el.dataset.dragId });

  function findDropTarget(node) {
    const t = node && node.closest ? node.closest('[data-drop]') : null;
    return t && canDrop(payload, t) ? t : null;
  }

  function setHover(el) {
    if (hoverEl === el) return;
    hoverEl?.classList.remove('drop-hover');
    hoverEl = el;
    hoverEl?.classList.add('drop-hover');
  }

  // Подсветить все цели, куда можно бросить текущий объект
  function markTargets() {
    document.querySelectorAll('[data-drop]').forEach(el => el.classList.toggle('can-drop', canDrop(payload, el)));
  }

  function begin(el) {
    payload = payloadFrom(el);
    el.classList.add('dragging');
    document.body.classList.add('is-dragging');
    markTargets();
  }

  function end() {
    setHover(null);
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
    document.querySelectorAll('.can-drop').forEach(el => el.classList.remove('can-drop'));
    document.body.classList.remove('is-dragging');
    payload = null;
  }

  function drop(p, target) {
    // Запоминаем, куда бросили, — после перерисовки найдём новый узел и «мигнём» им
    const sel = target.dataset.drop === 'token' ? `.token[data-id="${CSS.escape(target.dataset.id)}"]` : null;
    onDrop(p, target);
    if (sel && !reducedMotion.matches) {
      requestAnimationFrame(() => {
        const el = document.querySelector(sel);
        if (!el) return;
        el.classList.add('landed');
        el.addEventListener('animationend', () => el.classList.remove('landed'), { once: true });
      });
    }
  }

  /* ---------- Мышь: HTML5 Drag and Drop ---------- */
  document.addEventListener('dragstart', (e) => {
    const el = e.target.closest?.('[data-drag-type]');
    if (!el) return;
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', JSON.stringify(payloadFrom(el)));
    const img = el.closest('[data-drag-image]');
    if (img && img !== el) e.dataTransfer.setDragImage(img, 20, 20);
    // Класс .is-dragging меняет раскладку — откладываем, иначе Chrome отменит drag
    requestAnimationFrame(() => begin(el));
    payload = payloadFrom(el);
  });
  document.addEventListener('dragover', (e) => {
    const t = findDropTarget(e.target);
    if (t) {
      e.preventDefault();
      e.dataTransfer.dropEffect = payload.type === 'token' || payload.type === 'count' ? 'move' : 'copy';
    }
    setHover(t);
  });
  document.addEventListener('drop', (e) => {
    const t = findDropTarget(e.target);
    if (!t) return;
    e.preventDefault();
    const p = payload;
    end();
    drop(p, t);
  });
  document.addEventListener('dragend', end);

  /* ---------- Тач: удержание ~0.2 с запускает перетаскивание, быстрый свайп — прокрутка ---------- */
  let touch = null;

  function moveGhost(x, y) {
    if (!touch?.ghost) return;
    touch.ghost.style.left = x + 'px';
    touch.ghost.style.top = y + 'px';
  }

  function beginTouchDrag() {
    if (!touch) return;
    touch.active = true;
    const src = touch.el.closest('[data-drag-image]') || touch.el;
    const r = src.getBoundingClientRect();
    const ghost = src.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.removeAttribute('id');
    ghost.style.width = r.width + 'px';
    ghost.style.height = r.height + 'px';
    document.body.appendChild(ghost);
    touch.ghost = ghost;
    moveGhost(touch.x, touch.y);
    begin(touch.el);
    navigator.vibrate?.(12);
  }

  function cleanupTouch() {
    if (!touch) return;
    clearTimeout(touch.timer);
    touch.ghost?.remove();
    touch = null;
  }

  // Автопрокрутка, если палец у края экрана
  function autoScroll(y) {
    const edge = 70;
    if (y < edge) window.scrollBy(0, -14);
    else if (y > window.innerHeight - edge) window.scrollBy(0, 14);
  }

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const el = e.target.closest?.('[data-drag-type]');
    if (!el) return;
    const t = e.touches[0];
    touch = { el, x: t.clientX, y: t.clientY, active: false, ghost: null, target: null };
    touch.timer = setTimeout(beginTouchDrag, 200);
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!touch) return;
    const t = e.touches[0];
    if (!touch.active) {
      // Палец сдвинулся до старта перетаскивания — это прокрутка
      if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > 10) cleanupTouch();
      return;
    }
    e.preventDefault();
    touch.x = t.clientX; touch.y = t.clientY;
    moveGhost(touch.x, touch.y);
    touch.target = findDropTarget(document.elementFromPoint(touch.x, touch.y));
    setHover(touch.target);
    autoScroll(touch.y);
  }, { passive: false });

  document.addEventListener('touchend', (e) => {
    if (!touch) return;
    if (touch.active) {
      e.preventDefault();
      const p = payload, target = touch.target;
      cleanupTouch();
      end();
      if (target) drop(p, target);
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 350);
    } else {
      cleanupTouch();
    }
  }, { passive: false });

  document.addEventListener('touchcancel', () => { cleanupTouch(); end(); });

  /* ---------- Клавиатура: Пробел — взять, стрелки — цель, Enter — бросить, Esc — отмена ---------- */
  let kbd = null;   // { payload, targets, i, source }

  function focusTarget() {
    const el = kbd.targets[kbd.i];
    setHover(el);
    el.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    announce(`${kbd.i + 1} из ${kbd.targets.length}: ${describe(el)}`);
  }

  function finishKbd(refocus = true) {
    const src = kbd?.source;
    kbd = null;
    end();
    if (refocus && src?.isConnected) src.focus();
  }

  document.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select, dialog')) return;

    if (!kbd) {
      const src = e.target.closest?.('[data-drag-type]');
      if (!src || e.key !== ' ' || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      begin(src);
      const targets = [...document.querySelectorAll('.can-drop')].filter(el => el.offsetParent !== null);
      if (!targets.length) { end(); announce('Некуда положить'); return; }
      kbd = { payload: payloadFrom(src), targets, i: 0, source: src };
      announce(`Взято: ${describe(src)}. Стрелки — выбор цели, Enter — положить, Escape — отмена`);
      focusTarget();
      return;
    }

    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault(); e.stopImmediatePropagation();
      kbd.i = (kbd.i + step + kbd.targets.length) % kbd.targets.length;
      focusTarget();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); e.stopImmediatePropagation();
      const { payload: p, targets, i } = kbd;
      const t = targets[i];
      finishKbd(false);
      drop(p, t);
      announce('Готово');
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); }
      finishKbd(e.key === 'Escape');
      announce('Отменено');
    }
  }, true);   // capture: раньше остальных обработчиков

  return {
    get suppressClick() { return suppressClick; },
    get active() { return !!kbd; },
  };
}
