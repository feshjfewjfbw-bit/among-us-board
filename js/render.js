/* =======================================================
   Рендеринг: строим HTML по состоянию.
   После перерисовки восстанавливаем фокус на элементе
   с тем же data-focus-key — иначе клавиатурная навигация
   сбрасывалась бы после каждого действия.
   ======================================================= */
import { COLORS, COLOR_MAP, RATINGS, TEAMS, FILTERS, isExcludedProfession } from './data.js';
import { $, $$, esc, S, store, view, getRole, teamOf, matchesFilter } from './app.js';

const focusKey = () => document.activeElement?.closest?.('[data-focus-key]')?.dataset.focusKey;
function restoreFocus(key) {
  if (!key) return;
  const el = document.querySelector(`[data-focus-key="${CSS.escape(key)}"]`);
  if (el && el !== document.activeElement) el.focus({ preventScroll: true });
}

export function renderAll() {
  const key = focusKey();
  const { scrollX, scrollY } = window;
  renderBoards();
  renderRoles();
  renderRatings();
  renderFilters();
  renderBoard();
  renderCounts();
  restoreFocus(key);
  if (window.scrollX !== scrollX || window.scrollY !== scrollY) window.scrollTo(scrollX, scrollY);
}

/* ---------- Переключатель досок + кнопки undo/redo ---------- */
function renderBoards() {
  const sel = $('#boardSelect');
  sel.innerHTML = store.boards.map(b => `<option value="${b.id}" ${b.id === store.board.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
  $('#btnDeleteBoard').disabled = store.boards.length < 2;
  $('#btnUndo').disabled = !store.canUndo;
  $('#btnRedo').disabled = !store.canRedo;
  const last = store.history.past.at(-1);
  $('#btnUndo').title = last ? `Отменить: ${last.label} (Ctrl+Z)` : 'Отменить (Ctrl+Z)';
  const next = store.history.future.at(-1);
  $('#btnRedo').title = next ? `Повторить: ${next.label} (Ctrl+Y)` : 'Повторить (Ctrl+Y)';
  document.title = `${store.board.name} · Доска подозрений`;
}

/* ---------- Панель ролей: поиск + вкладки ---------- */
const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е');

export function renderRoles() {
  const st = S();
  const q = norm(view.roleQuery.trim());
  const holders = (id) => st.tokens.filter(t => t.roles.includes(id)).length;
  const list = st.roles.filter(r =>
    !isExcludedProfession(r) && (!view.roleTeam || teamOf(r) === view.roleTeam) && (!q || norm(r.name).includes(q)));

  $$('#roleTabs [role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.team === view.roleTeam)));

  $('#roles').innerHTML = list.map(r => {
    const n = holders(r.id);
    const team = TEAMS[teamOf(r)];
    return `
      <div class="role-card" role="button" tabindex="0" draggable="true"
           data-drag-type="role" data-drag-id="${esc(r.id)}" data-role-id="${esc(r.id)}" data-focus-key="role:${esc(r.id)}"
           style="--rc:${esc(r.color)}" aria-label="${esc(r.name)}, ${team.name.toLowerCase()}${n ? `, назначена: ${n}` : ''}">
        <span class="role-icon" aria-hidden="true">${esc(r.icon)}</span>
        <span class="role-name">${esc(r.name)}</span>
        ${n ? `<span class="role-count" aria-hidden="true">${n}</span>` : ''}
      </div>`;
  }).join('') + (list.length ? '' : '<p class="muted empty-roles">Ничего не найдено</p>') + `
    <button class="role-card add" id="btnAddRole" type="button" data-focus-key="addRole">
      <span class="role-icon" aria-hidden="true">＋</span><span class="role-name">Своя роль</span>
    </button>`;
}

/* ---------- Маленький кружок персонажа ---------- */
export function miniHTML(t, where = '') {
  const c = COLOR_MAP[t.color];
  const label = c.name + (t.player ? ` (${t.player})` : '') + (t.dead ? ', выбыл' : '') + (t.ratingLabel ? ' — ' + t.ratingLabel : '');
  return `<span class="mini ${t.dead ? 'dead' : ''}" role="button" tabindex="0" draggable="true"
    data-drag-type="token" data-drag-id="${t.id}" data-token-id="${t.id}" data-focus-key="mini${where}:${t.id}"
    style="--c:${c.hex}" title="${esc(label)}" aria-label="${esc(label)}"></span>`;
}

/* ---------- Левая колонка оценок ---------- */
function renderRatings() {
  const st = S();
  const zones = Object.values(RATINGS).map(R => {
    const members = st.tokens.filter(t => t.rating === R.key);
    return `
      <div class="rating-zone" data-drop="rating" data-value="${R.key}" style="--z:${R.color};--zt:${R.text}"
           aria-label="Зона «${esc(R.title)}»">
        <div class="zone-head">
          <span class="zone-sym" aria-hidden="true">${R.symbol}</span>
          <div><b>${esc(R.title)}</b><small>${esc(R.sub)}</small></div>
        </div>
        <div class="chips">
          ${R.chips.map(label => `<span class="chip" role="button" tabindex="0" draggable="true"
              data-drag-type="rating" data-drag-id="${R.key}|${esc(label)}" data-focus-key="chip:${R.key}|${esc(label)}"
              aria-label="Оценка «${esc(label)}»">${R.symbol} ${esc(label)}</span>`).join('')}
        </div>
        <div class="zone-members">
          ${members.length ? members.map(t => miniHTML(t, 'z')).join('') : '<span class="zone-empty">Бросьте сюда персонажа</span>'}
        </div>
      </div>`;
  }).join('');
  $('#ratings').innerHTML = `
    <div class="panel-title">Оценки <span class="hint">тяните чип на персонажа</span></div>
    <div class="zones">${zones}</div>
    <div class="chip clear-chip" role="button" tabindex="0" draggable="true" data-drag-type="rating" data-drag-id="none"
         data-focus-key="chip:none" aria-label="Снять оценку">✕ Снять оценку</div>`;
}

/* ---------- Фильтры над доской ---------- */
function renderFilters() {
  const st = S();
  $('#filters').innerHTML = FILTERS.map(([key, label]) => {
    const n = key ? st.tokens.filter(t => matchesFilter(t, key)).length : st.tokens.length;
    const on = view.filter === key;
    return `<button type="button" class="filter ${on ? 'on' : ''}" data-filter="${key ?? ''}" aria-pressed="${on}"
      data-focus-key="filter:${key}">${label} <span class="n">${n}</span></button>`;
  }).join('');
}

/* ---------- Всплывающая карточка при наведении ---------- */
function tipHTML(t) {
  const lines = [];
  if (t.rating) lines.push(`${RATINGS[t.rating].symbol} ${esc(t.ratingLabel || RATINGS[t.rating].title)}`);
  if (t.roles.length) lines.push('🎭 ' + t.roles.map(getRole).filter(Boolean).map(r => esc(r.name)).join(', '));
  if (t.note) lines.push('📝 ' + esc(t.note));
  return lines.length ? `<div class="tip" aria-hidden="true">${lines.map(l => `<div>${l}</div>`).join('')}</div>` : '';
}

/* ---------- Центральное поле персонажей ---------- */
export function renderBoard() {
  const st = S();
  const remaining = [...st.tokens];
  const baseSlots = COLORS.map(({ key }) => {
    const index = remaining.findIndex(t => t.color === key);
    return index === -1 ? null : remaining.splice(index, 1)[0];
  });
  const slots = [...baseSlots, ...remaining];
  $('#board').innerHTML = slots.map(t => {
    if (!t) return '<div class="color-slot" aria-hidden="true"></div>';
    const c = COLOR_MAP[t.color];
    const R = t.rating ? RATINGS[t.rating] : null;
    const roles = t.roles.map(getRole).filter(Boolean);
    const badges = roles.map(r => `<span class="rb" style="--rc:${esc(r.color)}" title="${esc(r.name)}">${esc(r.icon)}</span>`).join('');
    // Полоса состояния: без роли / команда роли / выбыл
    const team = roles.length ? teamOf(roles[0]) : 'none';
    const dim = view.filter && !matchesFilter(t) ? 'dim' : '';
    const label = [
      c.name + (t.player ? `, ${t.player}` : ''),
      t.dead ? 'умер' : null,
      roles.length ? 'роли: ' + roles.map(r => r.name).join(', ') : 'без роли',
      R ? `оценка: ${t.ratingLabel}` : null,
      t.note ? `заметка: ${t.note}` : null,
    ].filter(Boolean).join('; ');
    return `
      <div class="token ${t.dead ? 'dead' : ''} ${R ? 'rated rated-' + R.key : ''} team-${team} ${dim}"
           role="button" tabindex="0" draggable="true" data-drag-type="token" data-drag-id="${t.id}"
           data-drop="token" data-id="${t.id}" data-token-id="${t.id}" data-focus-key="token:${t.id}"
           style="--c:${c.hex}" aria-label="${esc(label)}">
        <div class="avatar-wrap">
          <div class="avatar"></div>
          ${t.dead ? '<span class="skull" aria-hidden="true">💀</span>' : ''}
          ${R ? `<span class="rate-badge" aria-hidden="true">${R.symbol}</span>` : ''}
          ${t.note ? '<span class="note-dot" aria-hidden="true" title="Есть заметка">📝</span>' : ''}
        </div>
        <div class="name">${esc(c.name)}</div>
        ${t.player ? `<div class="player">${esc(t.player)}</div>` : ''}
        ${t.dead ? '<div class="dead-label">Умер</div>' : ''}
        <div class="role-badges" aria-hidden="true">${badges}</div>
        <span class="state-bar" aria-hidden="true"></span>
        ${tipHTML(t)}
      </div>`;
  }).join('');
}

/* ---------- Правая панель: счётчик профессий ---------- */
export function renderCounts() {
  $('#countList').innerHTML = S().counts.filter(c => !isExcludedProfession(c)).map(c => `
    <li class="count-row" data-drop="countRow" data-id="${c.id}" data-drag-image aria-label="${esc(c.name || 'Профессия')}: ${c.count}">
      <span class="handle" role="button" tabindex="0" draggable="true" data-drag-type="count" data-drag-id="${c.id}"
            data-focus-key="handle:${c.id}" aria-label="Перетащить «${esc(c.name || 'строку')}»"
            title="Тяните: поменять порядок или бросить на персонажа">⠿</span>
      <input class="cnt-name" data-field="name" value="${esc(c.name)}" placeholder="Профессия" aria-label="Название профессии" data-focus-key="cname:${c.id}" />
      <button type="button" class="mini-btn" data-act="dec" aria-label="Меньше" data-focus-key="dec:${c.id}">−</button>
      <input class="cnt-num" data-field="count" type="number" min="0" inputmode="numeric" value="${c.count}" aria-label="Количество" data-focus-key="cnum:${c.id}" />
      <button type="button" class="mini-btn" data-act="inc" aria-label="Больше" data-focus-key="inc:${c.id}">+</button>
      <button type="button" class="mini-btn del" data-act="del" aria-label="Удалить строку" title="Удалить строку">✕</button>
    </li>`).join('');
  updateCountTotal();
}

export function updateCountTotal() {
  const st = S();
  const sum = st.counts.filter(c => !isExcludedProfession(c)).reduce((a, c) => a + (Number(c.count) || 0), 0);
  $('#countTotal').textContent = `Итого: ${sum}`;
}
