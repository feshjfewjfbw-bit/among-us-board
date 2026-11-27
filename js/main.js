/* =======================================================
   Точка входа: связывает модули, вешает обработчики,
   горячие клавиши, экспорт/импорт, таймер, PWA.
   ======================================================= */
import { RATINGS, FILTERS } from './data.js';
import {
  $, $$, S, store, view, toast, announce, commit, undo, redo, setRenderer,
  getToken, tokenLabel, applyRating, setDead, swapTokens, attachRole,
  attachRoleFromCount, moveCount, clearMarks, uid,
} from './app.js';
import { defaultState } from './store.js';
import { renderAll, renderRoles, renderCounts, updateCountTotal } from './render.js';
import { initDnd } from './dnd.js';
import {
  initModal, openModal, closeModal, openTokenMenu, openRoleInfo, openAddRole, openAddToken,
  openNamesMode, openResult, openStats, openHelp, openVoiceHelp,
} from './modals.js';
import { initVoice } from './voice/ui.js';
import { createTimer, fmt } from './timer.js';

setRenderer(renderAll);
initModal();

/* ---------- Drag & Drop ---------- */
function canDrop(p, target) {
  if (!p || !target) return false;
  switch (target.dataset.drop) {
    case 'token':    return ['role', 'rating', 'token', 'count'].includes(p.type) && !(p.type === 'token' && p.id === target.dataset.id);
    case 'rating':   return p.type === 'token';
    case 'countRow': return p.type === 'count' && p.id !== target.dataset.id;
    default:         return false;
  }
}

function onDrop(p, target) {
  let label = null;
  const kind = target.dataset.drop;
  if (kind === 'token') {
    const tok = getToken(target.dataset.id);
    if (!tok) return;
    if (p.type === 'role') label = attachRole(tok, p.id);
    else if (p.type === 'rating') label = applyRating(tok, p.id);
    else if (p.type === 'token') label = swapTokens(p.id, tok.id);
    else if (p.type === 'count') label = attachRoleFromCount(tok, p.id);
  } else if (kind === 'rating') {
    const tok = getToken(p.id);
    if (tok) label = applyRating(tok, target.dataset.value);
  } else if (kind === 'countRow') {
    label = moveCount(p.id, target.dataset.id);
  }
  if (label) { commit(label); toast(label); }
}

// Описание цели/источника для скринридера при перетаскивании с клавиатуры
function describeEl(el) {
  if (el.dataset.drop === 'token') { const t = getToken(el.dataset.id); return t ? tokenLabel(t) : 'персонаж'; }
  if (el.dataset.drop === 'rating') return `зона «${RATINGS[el.dataset.value].title}»`;
  if (el.dataset.drop === 'countRow') return `строка «${el.querySelector('.cnt-name')?.value || ''}»`;
  return el.getAttribute('aria-label') || el.textContent.trim();
}

const dnd = initDnd({ canDrop, onDrop, announce, describe: describeEl });

/* ---------- Таймер ---------- */
const timerUi = { time: $('#timerTime'), box: $('#timer'), pause: $('#timerPause'), stop: $('#timerStop') };
const timer = createTimer({
  onTick: (rem, total, running) => {
    timerUi.time.textContent = fmt(rem);
    timerUi.box.classList.toggle('running', running);
    timerUi.box.classList.toggle('warn', running && rem <= 10);
    timerUi.box.classList.toggle('done', !running && rem <= 0 && total > 0);
    timerUi.pause.hidden = timerUi.stop.hidden = !(running || rem > 0);
    timerUi.pause.textContent = running ? '⏸' : '▶';
    timerUi.pause.setAttribute('aria-label', running ? 'Пауза' : 'Продолжить');
    timerUi.box.style.setProperty('--progress', total ? `${(rem / total) * 100}%` : '0%');
  },
  onAnnounce: announce,
});
timerUi.box.addEventListener('click', (e) => {
  const b = e.target.closest('[data-timer]');
  if (!b) return;
  const v = b.dataset.timer;
  if (v === 'stop') timer.stop();
  else if (v === 'pause') timer.pause();
  else timer.start(+v);
});

/* ---------- Голос ---------- */
const voice = initVoice({ timer, onFilterChange: renderAll });
document.addEventListener('open-voice-help', openVoiceHelp);
document.addEventListener('app-undo', undo);

/* ---------- Клики и поля (делегирование) ---------- */
const rolesEl = $('#roles');
rolesEl.addEventListener('click', (e) => {
  if (dnd.suppressClick) return;
  if (e.target.closest('#btnAddRole')) { openAddRole(); return; }
  const card = e.target.closest('[data-role-id]');
  if (card) openRoleInfo(card.dataset.roleId);
});
rolesEl.addEventListener('keydown', (e) => {
  const card = e.target.closest('[data-role-id]');
  if (card && e.key === 'Enter') { e.preventDefault(); openRoleInfo(card.dataset.roleId); }
});

$('#roleSearch').addEventListener('input', (e) => { view.roleQuery = e.target.value; renderRoles(); });
$('#roleTabs').addEventListener('click', (e) => {
  const tab = e.target.closest('[role=tab]');
  if (!tab) return;
  view.roleTeam = tab.dataset.team;
  renderRoles();
});
// Стрелки внутри вкладок (паттерн WAI-ARIA Tabs)
$('#roleTabs').addEventListener('keydown', (e) => {
  const tabs = $$('#roleTabs [role=tab]');
  const i = tabs.indexOf(document.activeElement);
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (i < 0 || !d) return;
  e.preventDefault();
  const next = tabs[(i + d + tabs.length) % tabs.length];
  next.focus(); next.click();
});

$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-filter]');
  if (!b) return;
  const v = b.dataset.filter || null;
  view.filter = view.filter === v ? null : v;
  renderAll();
});

const boardEl = $('#board');
boardEl.addEventListener('click', (e) => {
  if (dnd.suppressClick) return;
  if (e.target.closest('#addToken')) { openAddToken(); return; }
  const tokEl = e.target.closest('[data-token-id]');
  if (tokEl) openTokenMenu(tokEl.dataset.tokenId);
});

// Клик или Enter по мини-кружку в зонах оценок
$('#ratings').addEventListener('click', (e) => {
  if (dnd.suppressClick) return;
  const mini = e.target.closest('[data-token-id]');
  if (mini) openTokenMenu(mini.dataset.tokenId);
});

// Счётчик профессий
const countList = $('#countList');
countList.addEventListener('input', (e) => {
  const row = e.target.closest('.count-row');
  const item = row && S().counts.find(c => c.id === row.dataset.id);
  if (!item) return;
  if (e.target.dataset.field === 'name') item.name = e.target.value;
  if (e.target.dataset.field === 'count') item.count = Math.max(0, parseInt(e.target.value, 10) || 0);
  store.saveDraft();
  updateCountTotal();
});
countList.addEventListener('change', (e) => {
  if (e.target.dataset.field) commit('Счётчик профессий', { render: false });
});
countList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const row = b.closest('.count-row');
  const item = S().counts.find(c => c.id === row.dataset.id);
  if (!item) return;
  if (b.dataset.act === 'inc') item.count = (Number(item.count) || 0) + 1;
  if (b.dataset.act === 'dec') item.count = Math.max(0, (Number(item.count) || 0) - 1);
  if (b.dataset.act === 'del') S().counts = S().counts.filter(c => c.id !== item.id);
  commit(b.dataset.act === 'del' ? `Удалена строка «${item.name}»` : `${item.name}: ${item.count}`);
});
$('#btnAddCount').addEventListener('click', () => {
  S().counts.push({ id: uid(), name: '', count: 1 });
  commit('Новая строка профессий');
  $$('.cnt-name', countList).at(-1)?.focus();
});

$('#historyList').addEventListener('click', (e) => { if (e.target.closest('[data-undo]')) undo(); });
$('#btnUndo').addEventListener('click', undo);
$('#btnRedo').addEventListener('click', redo);

/* ---------- Шапка: новый раунд и сброс — без confirm(), но с «Отменить» ---------- */
const undoAction = { label: 'Отменить', run: undo };
$('#btnClearMarks').addEventListener('click', () => {
  if (commit(clearMarks())) toast('🧹 Новый раунд: метки очищены', { action: undoAction });
});
$('#btnReset').addEventListener('click', () => {
  if (store.replaceState(defaultState(), '⟲ Доска сброшена')) toast('⟲ Доска сброшена', { action: undoAction });
});

/* ---------- Доски ---------- */
$('#boardSelect').addEventListener('change', (e) => switchBoard(e.target.value));
function switchBoard(id) {
  timer.stop(false);
  if (store.switchBoard(id)) { view.filter = null; toast(`📋 ${store.board.name}`); }
}
function cycleBoard(dir) {
  const list = store.boards;
  if (list.length < 2) return;
  const i = list.findIndex(b => b.id === store.board.id);
  switchBoard(list[(i + dir + list.length) % list.length].id);
}
$('#btnNewBoard').addEventListener('click', () => {
  const name = prompt('Название новой доски:', `Партия ${store.boards.length + 1}`);
  if (name === null) return;
  // Новая доска наследует список ролей и счётчики текущей (обычно лобби то же самое)
  const fresh = defaultState();
  fresh.roles = structuredClone(S().roles);
  fresh.counts = structuredClone(S().counts);
  fresh.tokens.forEach((t, i) => { t.player = S().tokens.find(x => x.color === t.color)?.player || ''; });
  store.newBoard(name.trim() || undefined, fresh);
  toast(`📋 Создана: ${store.board.name}`);
});
$('#btnRenameBoard').addEventListener('click', () => {
  const name = prompt('Новое название доски:', store.board.name);
  if (name && name.trim()) store.renameBoard(store.board.id, name);
});
$('#btnDeleteBoard').addEventListener('click', () => {
  const b = store.board;
  if (!confirm(`Удалить доску «${b.name}»? Это нельзя отменить — сначала можно сделать экспорт JSON.`)) return;
  if (store.deleteBoard(b.id)) toast(`Удалена доска «${b.name}»`);
});

/* ---------- Меню «Ещё»: экспорт/импорт/PNG/статистика ---------- */
const mainMenu = $('#mainMenu');
mainMenu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-menu]');
  if (!b) return;
  mainMenu.open = false;
  ({
    names: openNamesMode, export: exportJSON, import: () => $('#importFile').click(),
    png: exportPNG, result: openResult, stats: openStats, help: openHelp,
  })[b.dataset.menu]?.();
});
// Закрывать меню по клику вне и по Esc
document.addEventListener('click', (e) => { if (mainMenu.open && !mainMenu.contains(e.target)) mainMenu.open = false; });
mainMenu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { mainMenu.open = false; mainMenu.querySelector('summary').focus(); } });

const safeName = (s) => s.replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '') || 'board';

function download(href, filename) {
  const a = Object.assign(document.createElement('a'), { href, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
}

function exportJSON() {
  const b = store.board;
  const data = { app: 'among-us-board', version: 3, exported: new Date().toISOString(), board: { name: b.name, state: b.state } };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  download(url, `${safeName(b.name)}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('⬇️ Доска сохранена в файл');
}

$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    // Поддерживаем и наш экспорт, и «сырое» состояние старой версии (v2)
    const st = data?.app === 'among-us-board' ? data.board?.state : data;
    const name = (data?.board?.name || file.name.replace(/\.json$/i, '')) + ' (импорт)';
    store.newBoard(name, st);   // normalize() внутри бросит ошибку на мусоре
    toast(`⬆️ Импортирована доска «${name}»`);
  } catch (err) {
    console.warn(err);
    toast('⚠️ Файл не похож на экспорт доски', { ms: 4000 });
  }
});

// PNG: библиотеку грузим лениво и только по клику (лежит локально — работает офлайн)
async function exportPNG() {
  toast('🖼 Готовлю картинку…');
  try {
    const { toPng } = await import('./vendor/html-to-image.js');
    document.body.classList.add('exporting');
    const node = $('.layout');
    const url = await toPng(node, {
      backgroundColor: '#060a18', pixelRatio: Math.min(2, devicePixelRatio || 1),
      filter: (n) => !(n.classList && (n.classList.contains('tip') || n.classList.contains('hotkey'))),
    });
    download(url, `${safeName(store.board.name)}.png`);
    toast('🖼 Картинка сохранена');
  } catch (err) {
    console.warn(err);
    toast('⚠️ Не удалось сохранить картинку', { ms: 4000 });
  } finally {
    document.body.classList.remove('exporting');
  }
}

/* =======================================================
   Горячие клавиши
   ======================================================= */
const inField = (el) => el?.closest?.('input, textarea, select, [contenteditable]');
const focusedToken = () => {
  const el = document.activeElement?.closest?.('[data-token-id]');
  return el ? getToken(el.dataset.tokenId) : null;
};

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const modalOpen = $('#modal').open;

  // Ctrl+M — микрофон (e.code, чтобы работало и на русской раскладке)
  if (mod && e.code === 'KeyM') { e.preventDefault(); voice.toggleMic(); return; }

  if (inField(e.target) || modalOpen || dnd.active) return;

  // Undo/redo — в полях ввода работает нативная отмена текста
  if (mod && e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (mod && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) { e.preventDefault(); redo(); return; }
  if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); cycleBoard(e.key === 'ArrowRight' ? 1 : -1); return; }
  if (mod || e.altKey) return;

  if (e.key === '/') { e.preventDefault(); voice.focusInput(); return; }
  if (e.key === '?') { e.preventDefault(); openHelp(); return; }

  // 1–9: фокус на персонажа
  if (/^[1-9]$/.test(e.key)) {
    const el = $$('#board .token[data-token-id]')[+e.key - 1];
    if (el) { e.preventDefault(); el.focus(); }
    return;
  }

  // Enter на персонаже/кружке — меню
  const tokEl = e.target.closest?.('[data-token-id]');
  if (tokEl && e.key === 'Enter') { e.preventDefault(); openTokenMenu(tokEl.dataset.tokenId); return; }

  const code = e.code;
  if (code === 'KeyF') {   // циклический фильтр
    const keys = FILTERS.map(f => f[0]);
    view.filter = keys[(keys.indexOf(view.filter) + 1) % keys.length];
    renderAll();
    announce(`Фильтр: ${FILTERS.find(f => f[0] === view.filter)[1]}`);
    return;
  }
  if (code === 'KeyT') { timer.running ? timer.stop() : timer.start(45); return; }

  const tok = focusedToken();
  if (!tok) return;
  const rate = { KeyB: 'bad', KeyM: 'mid', KeyG: 'good', Digit0: 'none' }[code];
  if (rate) {
    const label = applyRating(tok, rate);
    if (label) { commit(label); announce(label); }
    return;
  }
  if (code === 'KeyK') { const label = setDead(tok, !tok.dead); commit(label); announce(label); return; }
  if (code === 'KeyN') { e.preventDefault(); openTokenMenu(tok.id, { focus: 'note' }); return; }
  if (code === 'KeyR') { e.preventDefault(); openTokenMenu(tok.id); $('#addRoleSel')?.focus(); }
});

/* ---------- Старт ---------- */
renderAll();
renderCounts();

// Подсказка о «Только имена» при первом запуске
if (!localStorage.getItem('amongus-hint-names') && S().tokens.every(t => !t.player)) {
  setTimeout(() => toast('Совет: «☰ Ещё → Только имена» — впишите имена, чтобы называть игроков голосом', { ms: 6000 }), 1200);
  localStorage.setItem('amongus-hint-names', '1');
}

/* ---------- PWA ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW:', err)));
}

// Для отладки из консоли
window.__board = { store, get state() { return S(); } };
