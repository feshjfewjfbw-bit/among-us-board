// Тесты стора: миграция v2 → v3, история, доски
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, setStorage, normalize, defaultState, teamOf } from '../js/store.js';
import { STORAGE_KEY, STORAGE_KEY_V2 } from '../js/data.js';

class MemStorage {
  constructor(init = {}) { this.m = new Map(Object.entries(init)); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

let mem;
beforeEach(() => { mem = new MemStorage(); setStorage(mem); });

// Сохранение в формате текущего сайта (v2): роли без team, токены без player
const V2 = {
  tokens: [
    { id: 'a', color: 'red', dead: true, corpse: { where: 'Электрика' }, roles: ['impostor', 'ghost'], rating: 'bad', ratingLabel: 'Подозрительный', note: 'врёт' },
    { id: 'b', color: 'blue', dead: false, roles: [] },
    { id: 'x', color: 'nonexistent' },
  ],
  roles: [
    { id: 'scientist', name: 'Учёный', icon: '🧪', color: '#1593c4', desc: '' },
    { id: 'impostor', name: 'Предатель', icon: '🔪', color: '#d42a2a', desc: '' },
    { id: 'c_1', name: 'Шпион', icon: 'Ш', color: '#d42a2a', desc: '', custom: true },
  ],
  counts: [{ id: 'k', name: 'Предатель', count: 2 }],
};

test('миграция v2 → v3 сохраняет данные пользователя', () => {
  mem.setItem(STORAGE_KEY_V2, JSON.stringify(V2));
  const s = createStore();
  assert.equal(s.boards.length, 1);
  assert.equal(s.board.name, 'Партия 1');
  const st = s.state;
  assert.equal(st.tokens.length, 2, 'токен с неизвестным цветом отброшен');
  assert.equal(st.tokens[0].corpse.where, 'Электрика');
  assert.equal(st.tokens[0].corpse.killer, '', 'недостающие поля трупа дополнены');
  assert.deepEqual(st.tokens[0].roles, ['impostor'], 'ссылка на несуществующую роль убрана');
  assert.equal(st.tokens[0].note, 'врёт');
  assert.equal(st.tokens[0].player, '');
  assert.equal(st.roles.find(r => r.id === 'impostor').team, 'impostor');
  assert.equal(st.roles.find(r => r.id === 'scientist').team, 'crew');
  assert.equal(st.roles.find(r => r.id === 'c_1').team, 'impostor', 'своя красная роль → предатели');
  assert.ok(mem.getItem(STORAGE_KEY), 'записан ключ v3');
  assert.ok(mem.getItem(STORAGE_KEY_V2), 'старый ключ не удалён (на случай отката)');
});

test('новая доска: счётчики совпадают с числом персонажей', () => {
  const st = defaultState();
  assert.equal(st.counts.reduce((a, c) => a + c.count, 0), st.tokens.length);
});

test('commit → undo → redo', () => {
  const s = createStore();
  s.state.tokens[0].roles.push('impostor');
  assert.equal(s.commit('Красный → Предатель'), true);
  s.state.tokens[1].dead = true;
  s.commit('Синий умер');
  assert.equal(s.history.past.length, 2);

  assert.equal(s.undo(), 'Синий умер');
  assert.equal(s.state.tokens[1].dead, false);
  assert.deepEqual(s.state.tokens[0].roles, ['impostor']);
  assert.equal(s.undo(), 'Красный → Предатель');
  assert.deepEqual(s.state.tokens[0].roles, []);
  assert.equal(s.undo(), null);

  assert.equal(s.redo(), 'Красный → Предатель');
  assert.deepEqual(s.state.tokens[0].roles, ['impostor']);
  assert.equal(s.redo(), 'Синий умер');
  assert.equal(s.state.tokens[1].dead, true);
});

test('новое действие очищает redo; пустой commit не пишется', () => {
  const s = createStore();
  s.state.tokens[0].dead = true; s.commit('a');
  s.undo();
  s.state.tokens[2].dead = true; s.commit('b');
  assert.equal(s.canRedo, false);
  assert.equal(s.commit('ничего'), false);
  assert.equal(s.history.past.length, 1);
});

test('состояние переживает перезагрузку', () => {
  const s = createStore();
  s.state.tokens[0].player = 'Дима'; s.commit('имя');
  const s2 = createStore();
  assert.equal(s2.state.tokens[0].player, 'Дима');
});

test('несколько досок: у каждой своё состояние и своя история', () => {
  const s = createStore();
  const first = s.board.id;
  s.state.tokens[0].dead = true; s.commit('x');
  const b2 = s.newBoard('Вторая');
  assert.equal(s.board.id, b2.id);
  assert.equal(s.state.tokens[0].dead, false);
  assert.equal(s.canUndo, false, 'история новой доски пуста');
  s.switchBoard(first);
  assert.equal(s.state.tokens[0].dead, true);
  assert.equal(s.boards.map(b => b.name).join(), 'Партия 1,Вторая');
  assert.equal(s.deleteBoard(b2.id), true);
  assert.equal(s.deleteBoard(first), false, 'последнюю доску удалить нельзя');
});

test('сброс доски отменяется', () => {
  const s = createStore();
  s.state.tokens[0].note = 'важно'; s.commit('note');
  s.replaceState(defaultState(), 'Сброс');
  assert.equal(s.state.tokens[0].note, '');
  s.undo();
  assert.equal(s.state.tokens[0].note, 'важно');
});

test('normalize отклоняет мусор', () => {
  assert.throws(() => normalize({ foo: 1 }));
  assert.throws(() => normalize(null));
});

test('teamOf для старых ролей', () => {
  assert.equal(teamOf({ id: 'viper', color: '#000' }), 'impostor');
  assert.equal(teamOf({ id: 'zz', color: '#D42A2A' }), 'impostor');
  assert.equal(teamOf({ id: 'zz', color: '#123456' }), 'crew');
  assert.equal(teamOf({ id: 'zz', team: 'neutral' }), 'neutral');
});
