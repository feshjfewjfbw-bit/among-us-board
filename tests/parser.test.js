// Тесты парсера голосовых команд: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, isSafe } from '../js/voice/parser.js';
import { DEFAULT_ROLES } from '../js/data.js';

const roles = [...DEFAULT_ROLES, { id: 'c_spy', name: 'Шпион', team: 'neutral' }];
const P = (text, tokens) => parseCommand(text, roles, tokens);
const strip = (acts) => acts.map(({ needsConfirm, ...a }) => a);

const cases = [
  ['Красный — предатель',               [{ type: 'assign', color: 'red', roleId: 'impostor' }]],
  ['красный предатель',                 [{ type: 'assign', color: 'red', roleId: 'impostor' }]],
  ['Жёлтый учёный',                     [{ type: 'assign', color: 'yellow', roleId: 'scientist' }]],
  ['желтый ученый',                     [{ type: 'assign', color: 'yellow', roleId: 'scientist' }]],
  ['Красный и синий предатели',         [{ type: 'assign', color: 'red', roleId: 'impostor' }, { type: 'assign', color: 'blue', roleId: 'impostor' }]],
  ['Красный, синий — предатели',        [{ type: 'assign', color: 'red', roleId: 'impostor' }, { type: 'assign', color: 'blue', roleId: 'impostor' }]],
  ['красный предатель синий инженер',   [{ type: 'assign', color: 'red', roleId: 'impostor' }, { type: 'assign', color: 'blue', roleId: 'engineer' }]],
  ['предатели красный и белый',         [{ type: 'assign', color: 'red', roleId: 'impostor' }, { type: 'assign', color: 'white', roleId: 'impostor' }]],
  ['Зелёный не инженер',                [{ type: 'unassign', color: 'green', roleId: 'engineer' }]],
  ['светло розовый оборотень',          [{ type: 'assign', color: 'rose', roleId: 'shifter' }]],
  ['Светло-розовый судья',              [{ type: 'assign', color: 'rose', roleId: 'judge' }]],
  ['розовый фантом',                    [{ type: 'assign', color: 'pink', roleId: 'phantom' }]],
  ['серый шпион',                       [{ type: 'assign', color: 'gray', roleId: 'c_spy' }]],
  ['red impostor',                      [{ type: 'assign', color: 'red', roleId: 'impostor' }]],
  ['blue is the engineer',              [{ type: 'assign', color: 'blue', roleId: 'engineer' }]],
  ['Красный убил синего в электрике',   [{ type: 'kill', color: 'blue', killer: 'red', where: 'электрике' }]],
  ['синего убили',                      [{ type: 'kill', color: 'blue', where: '' }]],
  ['Оранжевый умер на складе',          [{ type: 'kill', color: 'orange', where: 'складе' }]],
  ['оранжевый жив',                     [{ type: 'revive', color: 'orange' }]],
  ['Синий был в реакторе',              [{ type: 'note', color: 'blue', text: 'Был в реакторе' }]],
  ['заметка чёрный стоял у камер',      [{ type: 'note', color: 'black', text: 'Стоял у камер' }]],
  ['Жёлтый подозрительный',             [{ type: 'rate', color: 'yellow', value: 'bad|Подозрительный' }]],
  ['коричневый точно не он',            [{ type: 'rate', color: 'brown', value: 'good|Точно не он' }]],
  ['голубой чистый',                    [{ type: 'rate', color: 'cyan', value: 'good|Точно не он' }]],
  ['сними оценку с лаймового',          [{ type: 'rate', color: 'lime', value: 'none' }]],
  ['Отмена',                            [{ type: 'undo' }]],
  ['повтори',                           [{ type: 'redo' }]],
  ['Сбросить роли',                     [{ type: 'resetRoles' }]],
  ['Покажи предателей',                 [{ type: 'filter', value: 'impostor' }]],
  ['покажи без ролей',                  [{ type: 'filter', value: 'norole' }]],
  ['Покажи всех',                       [{ type: 'filter', value: null }]],
  ['Таймер 2 минуты',                   [{ type: 'timerStart', seconds: 120 }]],
  ['таймер на 30 секунд',               [{ type: 'timerStart', seconds: 30 }]],
  ['таймер две минуты',                 [{ type: 'timerStart', seconds: 120 }]],
  ['стоп таймер',                       [{ type: 'timerStop' }]],
  ['новый раунд',                       [{ type: 'newRound' }]],
];

for (const [phrase, expected] of cases) {
  test(phrase, () => assert.deepEqual(strip(P(phrase)), expected));
}

test('несколько команд через «потом»', () => {
  assert.deepEqual(strip(P('красный предатель потом синий умер')), [
    { type: 'assign', color: 'red', roleId: 'impostor' },
    { type: 'kill', color: 'blue', where: '' },
  ]);
});

test('слово «серьёзно» не распознаётся как серый', () => {
  assert.equal(P('серьезно').every(a => a.type === 'unknown'), true);
});

test('нераспознанная фраза → unknown', () => {
  assert.equal(P('привет как дела')[0].type, 'unknown');
});

test('имя игрока вместо цвета, в разных падежах', () => {
  const tokens = [{ id: 't1', color: 'red', player: 'Дима' }, { id: 't2', color: 'blue', player: 'Катя' }];
  assert.deepEqual(strip(P('Дима предатель', tokens)), [{ type: 'assign', color: 'red', tokenId: 't1', roleId: 'impostor' }]);
  assert.deepEqual(strip(P('Катю убили', tokens)), [{ type: 'kill', color: 'blue', tokenId: 't2', where: '' }]);
});

test('безопасность: заметки и новый раунд требуют подтверждения', () => {
  assert.equal(isSafe(P('красный предатель')), true);
  assert.equal(isSafe(P('синий был в реакторе')), false);
  assert.equal(isSafe(P('новый раунд')), false);
  assert.equal(isSafe(P('абракадабра')), false);
});
