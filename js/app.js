/* =======================================================
   Ядро приложения: стор, состояние вида, утилиты, действия.
   Остальные модули импортируют отсюда.
   ======================================================= */
import { COLOR_MAP, RATINGS, CUSTOM_PALETTE, PREFS_KEY } from './data.js';
import { createStore, uid, emptyCorpse, newToken, teamOf } from './store.js';

export { uid, emptyCorpse, newToken, teamOf };

/* ---------- DOM-утилиты ---------- */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

let toastTimer = null;
// toast(msg, { action: { label, run } }) — с необязательной кнопкой (например, «Отменить»)
export function toast(msg, { action, ms = 2200 } = {}) {
  const el = $('#toast');
  el.innerHTML = esc(msg) + (action ? ` <button type="button" class="toast-btn">${esc(action.label)}</button>` : '');
  if (action) el.querySelector('button').onclick = () => { el.classList.remove('show'); action.run(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? Math.max(ms, 5000) : ms);
}

// Сообщение для скринридера (визуально скрытый aria-live="assertive")
export function announce(msg) {
  const el = $('#sr');
  el.textContent = '';
  requestAnimationFrame(() => { el.textContent = msg; });
}

/* ---------- Настройки интерфейса (не входят в доску и историю) ---------- */
export const prefs = (() => {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { /* пусто */ }
  return {
    get: (k, d) => (k in p ? p[k] : d),
    set: (k, v) => { p[k] = v; try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ок */ } },
  };
})();

/* ---------- Состояние вида (фильтры, поиск) — не сохраняется в доску ---------- */
export const view = {
  filter: null,      // null | 'norole' | 'crew' | 'impostor' | 'alive' | 'dead' | 'sus'
  roleTeam: '',      // '' | 'crew' | 'impostor' | 'neutral'
  roleQuery: '',
};

/* ---------- Стор ---------- */
let renderer = () => {};
export const setRenderer = (fn) => { renderer = fn; };

export const store = createStore({
  onChange: () => renderer(),
  onError: () => toast('⚠️ Не удалось сохранить: память браузера заполнена?'),
});

// Удобные геттеры: всегда берём актуальное состояние (после undo объекты заменяются!)
export const S = () => store.state;
export const getToken = (id) => S().tokens.find(t => t.id === id);
export const getRole = (id) => S().roles.find(r => r.id === id);
export const colorName = (tok) => COLOR_MAP[tok.color].name;
// «Красный (Дима)» — с именем игрока, если оно задано
export const tokenLabel = (tok) => colorName(tok) + (tok.player ? ` (${tok.player})` : '');

export function commit(label, opts) { return store.commit(label, opts); }

export function undo() {
  const label = store.undo();
  closeModalHook();
  label ? toast(`↶ Отменено: ${label}`) : toast('Нечего отменять');
}
export function redo() {
  const label = store.redo();
  closeModalHook();
  label ? toast(`↷ Повторено: ${label}`) : toast('Нечего повторять');
}
// modals.js регистрирует закрытие модалки: после undo ссылки в ней устаревают
let closeModalHook = () => {};
export const setCloseModalHook = (fn) => { closeModalHook = fn; };

/* =======================================================
   Действия над данными. Мутируют S(), возвращают подпись
   для истории (или null, если ничего не сделано).
   Вызывающий код потом делает commit(label).
   ======================================================= */

export function attachRole(tok, roleId) {
  const role = getRole(roleId);
  if (!role) return null;
  if (tok.roles.includes(roleId)) { toast('Эта роль уже прикреплена'); return null; }
  tok.roles.push(roleId);
  return `${role.icon} ${role.name} → ${tokenLabel(tok)}`;
}

export function detachRole(tok, roleId) {
  const role = getRole(roleId);
  if (!tok.roles.includes(roleId)) return null;
  tok.roles = tok.roles.filter(r => r !== roleId);
  return `${tokenLabel(tok)}: снята роль ${role ? role.name : ''}`;
}

// value: 'bad' | 'mid' | 'good' | 'none', опционально с подписью: 'bad|Видели у тела'
export function applyRating(tok, value) {
  const [key, label] = String(value).split('|');
  if (key === 'none' || !RATINGS[key]) {
    if (!tok.rating) return null;
    tok.rating = null; tok.ratingLabel = '';
    return `Оценка снята: ${tokenLabel(tok)}`;
  }
  tok.rating = key; tok.ratingLabel = label || RATINGS[key].title;
  return `${RATINGS[key].symbol} ${tokenLabel(tok)}: ${tok.ratingLabel}`;
}

export function setDead(tok, dead, { where, killer } = {}) {
  tok.dead = dead;
  if (where) tok.corpse.where = where;
  if (killer) tok.corpse.killer = killer;
  return dead ? `💀 ${tokenLabel(tok)}` + (where ? ` · ${where}` : '') : `❤️ ${tokenLabel(tok)} снова жив`;
}

export function swapTokens(aId, bId) {
  const t = S().tokens;
  const a = t.findIndex(x => x.id === aId), b = t.findIndex(x => x.id === bId);
  if (a < 0 || b < 0) return null;
  [t[a], t[b]] = [t[b], t[a]];
  return `⇄ ${tokenLabel(t[b])} ↔ ${tokenLabel(t[a])}`;
}

// Строку счётчика бросили на персонажа — прикрепляем роль с таким названием (или создаём её)
export function attachRoleFromCount(tok, countId) {
  const st = S();
  const row = st.counts.find(c => c.id === countId);
  const name = row && row.name.trim();
  if (!name) { toast('Сначала впишите название профессии'); return null; }
  let role = st.roles.find(r => r.name.toLowerCase() === name.toLowerCase());
  if (!role) {
    role = { id: 'c_' + uid(), name, icon: name[0].toUpperCase(), team: 'crew',
             color: CUSTOM_PALETTE[st.roles.length % CUSTOM_PALETTE.length], desc: 'Создано из счётчика профессий.', custom: true };
    st.roles.push(role);
  }
  return attachRole(tok, role.id);
}

export function moveCount(fromId, toId) {
  const c = S().counts;
  const from = c.findIndex(x => x.id === fromId);
  const origTo = c.findIndex(x => x.id === toId);
  if (from < 0 || origTo < 0) return null;
  const [row] = c.splice(from, 1);
  const to = c.findIndex(x => x.id === toId);
  c.splice(from < origTo ? to + 1 : to, 0, row);   // тянем вниз — после цели, вверх — перед
  return `Порядок профессий: ${row.name || 'строка'}`;
}

// Новый раунд: снять смерти, оценки, роли и заметки; имена игроков и счётчики остаются
export function clearMarks() {
  S().tokens.forEach(t => Object.assign(t, { dead: false, corpse: emptyCorpse(), roles: [], rating: null, ratingLabel: '', note: '' }));
  S().log = [];
  return '🧹 Новый раунд';
}

export function resetRoles() {
  S().tokens.forEach(t => { t.roles = []; });
  return 'Роли сброшены';
}

// Фильтр доски: подходит ли персонаж
export function matchesFilter(t, f = view.filter) {
  const teams = t.roles.map(id => teamOf(getRole(id)));
  switch (f) {
    case 'norole':   return t.roles.length === 0;
    case 'crew':     return teams.includes('crew');
    case 'impostor': return teams.includes('impostor');
    case 'alive':    return !t.dead;
    case 'dead':     return t.dead;
    case 'sus':      return t.rating === 'bad';
    default:         return true;
  }
}

// Сколько назначено ролей команды «предатели» и сколько их по счётчику профессий
export function impostorBalance() {
  const st = S();
  const assigned = st.tokens.filter(t => t.roles.some(id => teamOf(getRole(id)) === 'impostor')).length;
  const row = st.counts.find(c => /^предател/i.test(c.name.trim()));
  return { assigned, expected: row ? Number(row.count) || 0 : null };
}
