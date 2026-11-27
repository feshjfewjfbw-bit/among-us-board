/* =======================================================
   Состояние, сохранение, несколько досок, undo/redo.
   Модуль не трогает DOM — его можно тестировать в Node.
   ======================================================= */
import {
  STORAGE_KEY, STORAGE_KEY_V2, COLOR_MAP, DEFAULT_ROLES, DEFAULT_ROLE_TEAM,
  DEFAULT_COUNTS, COLORS, TEAMS,
} from './data.js';

export const uid = () => Math.random().toString(36).slice(2, 10);
export const emptyCorpse = () => ({ where: '', killer: '', nearby: '', finder: '' });
export const newToken = (color) => ({
  id: uid(), color, player: '', dead: false, corpse: emptyCorpse(),
  roles: [], rating: null, ratingLabel: '', note: '',
});

export function defaultState() {
  return {
    tokens: COLORS.map(c => newToken(c.key)),
    roles: DEFAULT_ROLES.map(r => ({ ...r, custom: false })),
    counts: DEFAULT_COUNTS.map(([name, count]) => ({ id: uid(), name, count })),
    log: [],   // журнал раунда: { t, text } — распознанные фразы и пр.
  };
}

// Определяем команду роли. В старых сохранениях поля team нет —
// выводим его из id стандартной роли или из цвета карточки.
export function teamOf(role) {
  if (!role) return null;
  if (TEAMS[role.team]) return role.team;
  if (DEFAULT_ROLE_TEAM[role.id]) return DEFAULT_ROLE_TEAM[role.id];
  return String(role.color).toLowerCase() === TEAMS.impostor.color ? 'impostor' : 'crew';
}

// Приводим любое (старое, повреждённое, импортированное) состояние к текущей схеме
export function normalize(s) {
  if (!s || !Array.isArray(s.tokens) || !Array.isArray(s.roles) || !Array.isArray(s.counts)) {
    throw new Error('bad state');
  }
  const roles = s.roles
    .filter(r => r && r.id && r.name)
    .map(r => ({ icon: '❔', desc: '', custom: false, ...r, team: teamOf(r) }));
  const roleIds = new Set(roles.map(r => r.id));
  return {
    tokens: s.tokens
      .filter(t => t && COLOR_MAP[t.color])
      .map(t => ({
        ...newToken(t.color), ...t,
        id: t.id || uid(),
        player: String(t.player || ''),
        corpse: { ...emptyCorpse(), ...(t.corpse || {}) },
        roles: Array.isArray(t.roles) ? t.roles.filter(id => roleIds.has(id)) : [],
      })),
    roles,
    counts: s.counts.filter(Boolean).map(c => ({ id: c.id || uid(), name: String(c.name ?? ''), count: Math.max(0, Number(c.count) || 0) })),
    log: Array.isArray(s.log) ? s.log.slice(-500) : [],
  };
}

/* ---------- Хранилище (подменяется в тестах) ---------- */
let storage = globalThis.localStorage;
export function setStorage(s) { storage = s; }

const makeBoard = (name, state) => ({ id: 'b' + uid(), name, updated: Date.now(), state });

// Загружаем v3; если его нет — мигрируем одну доску из v2, данные пользователя не теряются
export function loadStore() {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      const boards = {};
      for (const b of Object.values(s.boards || {})) {
        try { boards[b.id] = { ...b, state: normalize(b.state) }; } catch { /* битую доску пропускаем */ }
      }
      const ids = Object.keys(boards);
      if (ids.length) return { version: 3, activeId: boards[s.activeId] ? s.activeId : ids[0], boards };
    }
  } catch (e) { console.warn('Не удалось прочитать сохранение v3', e); }

  let state;
  try {
    const old = storage.getItem(STORAGE_KEY_V2);
    state = old ? normalize(JSON.parse(old)) : defaultState();
  } catch (e) {
    console.warn('Не удалось прочитать сохранение v2, начинаем заново', e);
    state = defaultState();
  }
  const b = makeBoard('Партия 1', state);
  return { version: 3, activeId: b.id, boards: { [b.id]: b } };
}

/* =======================================================
   Стор: состояние активной доски + история
   ======================================================= */
const HISTORY_LIMIT = 100;
const clone = (o) => structuredClone(o);

export function createStore({ onChange = () => {}, onError = () => {} } = {}) {
  let store = loadStore();
  let history = { past: [], future: [] };   // элементы: { label, time, snapshot }
  let baseline = clone(active().state);     // состояние на момент последнего commit
  let saveTimer = null;

  function active() { return store.boards[store.activeId]; }

  function persist() {
    clearTimeout(saveTimer); saveTimer = null;
    active().updated = Date.now();
    try { storage.setItem(STORAGE_KEY, JSON.stringify(store)); return true; }
    catch (e) { onError(e); return false; }
  }
  // Для частых правок (ввод текста) — сохраняем не чаще раза в 400 мс
  function persistSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 400);
  }

  const api = {
    get state() { return active().state; },
    get board() { return active(); },
    get boards() { return Object.values(store.boards); },   // порядок добавления
    get history() { return history; },
    get canUndo() { return history.past.length > 0; },
    get canRedo() { return history.future.length > 0; },

    // Мутации делаются прямо в api.state, затем commit(label):
    // в историю уходит состояние «до» → одно действие = один шаг отмены.
    commit(label = 'Изменение', { render = true } = {}) {
      const now = JSON.stringify(api.state);
      if (now === JSON.stringify(baseline)) { if (render) onChange(); return false; }   // ничего не изменилось
      history.past.push({ label, time: Date.now(), snapshot: baseline });
      if (history.past.length > HISTORY_LIMIT) history.past.shift();
      history.future = [];
      baseline = JSON.parse(now);
      persist();
      if (render) onChange();
      return true;
    },

    // Сохранить без записи в историю (например, пока человек печатает заметку)
    saveDraft() { persistSoon(); },

    undo() {
      const e = history.past.pop();
      if (!e) return null;
      history.future.push({ ...e, snapshot: clone(baseline) });
      restore(e.snapshot);
      return e.label;
    },
    redo() {
      const e = history.future.pop();
      if (!e) return null;
      history.past.push({ ...e, snapshot: clone(baseline) });
      restore(e.snapshot);
      return e.label;
    },

    /* ---------- Доски ---------- */
    switchBoard(id) {
      if (!store.boards[id] || id === store.activeId) return false;
      persist();
      store.activeId = id;
      resetHistory();
      persist(); onChange();
      return true;
    },
    newBoard(name, state = defaultState()) {
      const n = Object.keys(store.boards).length + 1;
      const b = makeBoard(name || `Партия ${n}`, normalize(state));
      store.boards[b.id] = b;
      persist();
      api.switchBoard(b.id);
      return b;
    },
    renameBoard(id, name) {
      if (!store.boards[id] || !name.trim()) return;
      store.boards[id].name = name.trim().slice(0, 40);
      persist(); onChange();
    },
    deleteBoard(id) {
      if (!store.boards[id] || Object.keys(store.boards).length < 2) return false;
      delete store.boards[id];
      if (store.activeId === id) { store.activeId = Object.keys(store.boards)[0]; resetHistory(); }
      persist(); onChange();
      return true;
    },
    // Полная замена состояния активной доски (сброс) — с возможностью отмены
    replaceState(state, label) {
      active().state = normalize(state);
      return api.commit(label);
    },
    flush: persist,
  };

  function restore(snap) {
    active().state = clone(snap);
    baseline = clone(snap);
    persist(); onChange();
  }
  function resetHistory() {
    history = { past: [], future: [] };
    baseline = clone(active().state);
  }

  // Сразу фиксируем формат v3 (после миграции из v2 или при первом запуске)
  if (!storage.getItem(STORAGE_KEY)) persist();

  // Не теряем черновик заметки при закрытии вкладки
  globalThis.addEventListener?.('pagehide', () => { if (saveTimer) persist(); });

  return api;
}
