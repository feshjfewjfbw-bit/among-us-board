/* =======================================================
   Разбор фраз (голос или текст) в список действий.
   Не зависит от DOM — покрыт тестами в tests/parser.test.js.

   Действия:
     { type: 'assign' | 'unassign', color, roleId }
     { type: 'rate', color, value: 'bad|Подозрительный' }
     { type: 'kill', color, where?, killer? }   { type: 'revive', color }
     { type: 'note', color, text, needsConfirm: true }
     { type: 'undo' | 'redo' | 'resetRoles' | 'newRound' | 'timerStop' }
     { type: 'newRound', needsConfirm: true }
     { type: 'filter', value: null | 'impostor' | 'crew' | 'norole' | 'dead' | 'alive' | 'sus' }
     { type: 'timerStart', seconds }
     { type: 'unknown', text }
   Цвет может быть заменён именем игрока: { color, tokenId }.
   ======================================================= */

// ---------- Нормализация ----------
export const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е')
  .replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/(^|\s)-+|-+(?=\s|$)/g, ' ')
  .replace(/\s+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter(Boolean);

// Прилагательное в любом падеже/числе: «син» → синий/синего/синему/синие…
const ADJ = '(ый|ий|ой|ая|яя|ое|ее|ого|его|ому|ему|ым|им|ом|ем|ую|юю|ые|ие|ых|их|ыми|ими)?';
const adj = (stem) => new RegExp(`^${stem}${ADJ}$`);
const pre = (stem) => new RegExp(`^${stem}`);

// ---------- Словари ----------
// Ключи совпадают с COLORS[].key. Каждый вариант — последовательность слов.
// Порядок неважен: побеждает самое длинное совпадение («светло розовый» > «розовый»).
const COLOR_LEX = {
  rose:   [[adj('светло-розов')], [/^светло$/, adj('розов')], [adj('нежно-розов')], [/^нежно$/, adj('розов')], [/^rose$/]],
  red:    [[adj('красн')], [/^red$/]],
  blue:   [[adj('син')], [/^blue$/]],
  green:  [[adj('зелен')], [/^green$/]],
  pink:   [[adj('розов')], [/^pink$/]],
  orange: [[adj('оранжев')], [adj('рыж')], [/^orange$/]],
  yellow: [[adj('желт')], [/^yellow$/]],
  black:  [[adj('черн')], [/^black$/]],
  white:  [[adj('бел')], [/^white$/]],
  purple: [[adj('фиолетов')], [/^purple$/]],
  brown:  [[adj('коричнев')], [/^brown$/]],
  cyan:   [[adj('голуб')], [/^cyan$/]],
  lime:   [[adj('лаймов')], [adj('салатов')], [/^lime$/]],
  maroon: [[adj('бордов')], [/^maroon$/]],
  banana: [[adj('бананов')], [/^banana$/]],
  gray:   [[adj('сер')], [/^gr[ae]y$/]],
  tan:    [[adj('бежев')], [/^загар(?:а|у|ом|е)?$/], [/^tan$/]],
  coral:  [[adj('кораллов')], [adj('коралов')], [/^coral$/]],
};

const ROLE_LEX = {
  impostor:   [pre('предател'), pre('импост'), pre('impost')],
  shifter:    [pre('оборот'), pre('шейпшифт'), pre('shapeshift'), pre('shifter')],
  phantom:    [pre('фантом'), pre('phantom')],
  viper:      [pre('гадюк'), pre('вайпер'), pre('viper')],
  scientist:  [pre('учен'), pre('scientist')],
  angel:      [pre('ангел'), pre('angel'), pre('guardian')],
  engineer:   [pre('инженер'), pre('engineer')],
  noisemaker: [pre('паникер'), pre('noisemaker')],
  tracker:    [pre('следопыт'), pre('трекер'), pre('tracker')],
  detective:  [pre('детектив'), pre('detective')],
  judge:      [/^суд(ья|ьи|ье|ью|ьей|ей|ьям)$/, pre('judge')],
  influencer: [pre('инфлюенс'), pre('инфлюэнс'), pre('блогер'), pre('influencer')],
};

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Роли доски: стандартные — словарь, свои — префикс первого слова названия
function buildRoleLex(roles) {
  return roles.map(r => {
    if (ROLE_LEX[r.id]) return { id: r.id, patterns: ROLE_LEX[r.id] };
    const w = norm(r.name).split(' ')[0] || '';
    if (!w) return { id: r.id, patterns: [] };
    return { id: r.id, patterns: [pre(escRe(w.slice(0, Math.max(3, w.length - 2))))] };
  });
}

// Имена игроков: «Дима», «Диму», «Диме»… — совпадение по основе слова
function buildPlayerLex(tokens) {
  return tokens.filter(t => t.player && t.player.trim()).map(t => {
    const w = norm(t.player).split(' ')[0];
    const stem = w.length > 3 ? w.slice(0, -1) : w;
    return { tokenId: t.id, color: t.color, re: new RegExp(`^${escRe(stem)}[\\p{L}]{0,3}$`, 'u') };
  });
}

// ---------- Команды управления (проверяются первыми, по порядку) ----------
const NUM_WORDS = { одн: 1, одна: 1, один: 1, две: 2, два: 2, три: 3, четыре: 4, пять: 5, полторы: 1.5, полминуты: 0.5, one: 1, two: 2, three: 3, five: 5 };
function parseTimer(ws) {
  let n = null, unit = 'min';
  for (const w of ws) {
    if (/^\d+$/.test(w)) n = +w;
    else if (NUM_WORDS[w] != null) n = NUM_WORDS[w];
    else if (/^(сек|sec)/.test(w)) unit = 'sec';
    else if (/^полминут/.test(w)) { n = 30; unit = 'sec'; }
  }
  if (n == null) return null;
  // «таймер 45» без единицы — секунды, если число большое
  if (!ws.some(w => /^(мин|min|сек|sec)/.test(w)) && n > 10) unit = 'sec';
  return Math.round(unit === 'sec' ? n : n * 60);
}

const COMMANDS = [
  { re: /^(отмени(ть)?|отмена|назад|undo)( последн\S*)?( действие)?$/, make: () => ({ type: 'undo' }) },
  { re: /^(верни|повтори|вперед|redo)$/,                     make: () => ({ type: 'redo' }) },
  { re: /(сброс\S*|очист\S*|сним\S*|убер\S*)( все)? рол|reset roles|clear roles/, make: () => ({ type: 'resetRoles' }) },
  { re: /^(новый раунд|начать раунд|new round)/,             make: () => ({ type: 'newRound', needsConfirm: true }) },
  { re: /(покажи|показать|фильтр|show)( всех| только)? (предател|импост|impostor)/, make: () => ({ type: 'filter', value: 'impostor' }) },
  { re: /(покажи|показать|фильтр|show)( всех| только)? (экипаж|crew)/,              make: () => ({ type: 'filter', value: 'crew' }) },
  { re: /(покажи|показать|фильтр|show)( всех| тех| только)? (без рол|unassigned)/,  make: () => ({ type: 'filter', value: 'norole' }) },
  { re: /(покажи|показать|фильтр|show)( всех| только)? (мертв|выбыв|убит|dead)/,    make: () => ({ type: 'filter', value: 'dead' }) },
  { re: /(покажи|показать|фильтр|show)( всех| только)? (жив|alive)/,                make: () => ({ type: 'filter', value: 'alive' }) },
  { re: /(покажи|показать|фильтр|show)( всех| только)? (подозр|sus)/,               make: () => ({ type: 'filter', value: 'sus' }) },
  { re: /^(покажи всех|показать всех|сбрось фильтр|сбросить фильтр|убери фильтр|show all|clear filter)$/, make: () => ({ type: 'filter', value: null }) },
  { re: /(стоп|останови\S*|выключи\S*|сбрось|stop)( \S+)? таймер|таймер (стоп|выключи)|stop timer/, make: () => ({ type: 'timerStop' }) },
  // Внимание: \b в JS не считает кириллицу словом, поэтому «(\s|$)»
  { re: /^(таймер|timer|засеки|засечь)(\s|$)/, make: (m, ws) => ({ type: 'timerStart', seconds: parseTimer(ws) ?? 120 }) },
  { re: /^(обсуждение|discussion)$/, make: () => ({ type: 'timerStart', seconds: 45 }) },
  { re: /^(голосование|voting)$/,    make: () => ({ type: 'timerStart', seconds: 120 }) },
];

const KILL   = /^(убит|убил|убили|умер|умерл|мертв|труп|погиб|killed|dead|died)/;
const REVIVE = /^(жив|оживи|воскрес|alive|revive)/;
const NOTE   = /^(заметк|запиш|запомни|note)/;
const NEG    = new Set(['не', 'not']);
const RATES  = [
  { re: /не он|чист|подтвержд|не предател|clear|safe|trusted/, value: 'good|Точно не он' },
  { re: /не уверен|средн|сомнит/,                              value: 'mid|Был рядом, не уверен' },
  { re: /подозр|(^| )сус|(^| )sus|врет|sus$/,                  value: 'bad|Подозрительный' },
  { re: /у тела|возле тела|рядом с телом/,                     value: 'bad|Видели у тела' },
];
const RATE_CLEAR = /(сними|убери|сбрось) оценк/;

// ---------- Поиск упоминаний цветов, игроков и ролей ----------
function findMentions(ws, roleLex, playerLex) {
  const out = [];
  for (let i = 0; i < ws.length; i++) {
    let hit = null;
    for (const [key, seqs] of Object.entries(COLOR_LEX)) {
      for (const seq of seqs) {
        if (seq.every((re, j) => re.test(ws[i + j] ?? '')) && (!hit || seq.length > hit.len)) {
          hit = { kind: 'color', key, len: seq.length };
        }
      }
    }
    if (!hit) {
      const p = playerLex.find(p => p.re.test(ws[i]));
      if (p) hit = { kind: 'color', key: p.color, tokenId: p.tokenId, len: 1 };
    }
    if (!hit) {
      const r = roleLex.find(r => r.patterns.some(re => re.test(ws[i])));
      if (r) hit = { kind: 'role', id: r.id, len: 1 };
    }
    if (hit) { out.push({ ...hit, index: i }); i += hit.len - 1; }
  }
  return out;
}

const target = (c) => (c.tokenId ? { color: c.key, tokenId: c.tokenId } : { color: c.key });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// «… в электрике», «… на складе» → «электрике»
function placeAfter(ws, from, mentions) {
  const i = ws.findIndex((w, k) => k > from && /^(в|во|на|у|около|возле|in|at|near)$/.test(w));
  if (i < 0) return '';
  const stop = mentions.find(m => m.index > i);
  return ws.slice(i + 1, stop ? stop.index : i + 3).slice(0, 2).join(' ');
}

function noteAction(clauseWords, c) {
  const text = clauseWords
    .filter((w, i) => (i < c.index || i >= c.index + c.len) && !NOTE.test(w))
    .join(' ').replace(/^(для|про|к|о|об) /, '');
  return { type: 'note', ...target(c), text: cap(text), needsConfirm: true };
}

// «Красный предатель синий учёный», «красный и синий предатели», «предатель — красный»
function pairRoles(ws, mentions) {
  const role = (m) => ({ id: m.id, neg: NEG.has(ws[m.index - 1]) });
  const act = (c, r) => ({ type: r.neg ? 'unassign' : 'assign', ...target(c), roleId: r.id });
  const roles = mentions.filter(m => m.kind === 'role');

  // Роль впереди: «предатели красный и синий»
  if (mentions[0].kind === 'role' && roles.length === 1) {
    return mentions.filter(m => m.kind === 'color').map(c => act(c, role(roles[0])));
  }
  const out = [];
  let pending = [];
  for (const m of mentions) {
    if (m.kind === 'color') pending.push(m);
    else if (pending.length) { pending.forEach(c => out.push(act(c, role(m)))); pending = []; }
  }
  if (pending.length) out.push({ type: 'unknown', text: 'нет роли для: ' + pending.map(c => c.key).join(', ') });
  return out;
}

function parseClause(clause, roleLex, playerLex) {
  const ws = words(clause);
  const joined = ws.join(' ');
  if (!ws.length) return [];

  for (const c of COMMANDS) {
    const m = joined.match(c.re);
    if (m) return [c.make(m, ws)];
  }

  const mentions = findMentions(ws, roleLex, playerLex);
  const colors = mentions.filter(m => m.kind === 'color');
  if (!colors.length) return [{ type: 'unknown', text: clause }];

  // Явная заметка: «заметка синий был в реакторе», «запиши синему …»
  if (ws.some(w => NOTE.test(w))) return [noteAction(ws, colors[0])];

  if (RATE_CLEAR.test(joined)) return colors.map(c => ({ type: 'rate', ...target(c), value: 'none' }));

  const k = ws.findIndex(w => KILL.test(w));
  if (k >= 0 && !NEG.has(ws[k - 1])) {
    const before = colors.filter(c => c.index < k);
    const after = colors.filter(c => c.index > k);
    const where = placeAfter(ws, k, mentions);
    // «Красный убил синего [в электрике]»
    if (/^(убил|убила|killed)$/.test(ws[k]) && before.length && after.length) {
      return after.map(c => ({ type: 'kill', ...target(c), killer: before[0].key, where }));
    }
    // «Синего убил красный» — убийца после глагола, жертва перед
    if (/^(убил|убила)$/.test(ws[k]) && before.length && after.length === 0) {
      return before.map(c => ({ type: 'kill', ...target(c), where }));
    }
    return colors.map(c => ({ type: 'kill', ...target(c), where }));
  }
  if (ws.some(w => REVIVE.test(w))) return colors.map(c => ({ type: 'revive', ...target(c) }));

  if (mentions.some(m => m.kind === 'role')) return pairRoles(ws, mentions);

  const rate = RATES.find(r => r.re.test(joined));
  if (rate) return colors.map(c => ({ type: 'rate', ...target(c), value: rate.value }));

  // Цвет + произвольный текст → заметка («Синий был в реакторе»), всегда с подтверждением
  if (ws.length - colors[0].len >= 2) return [noteAction(ws, colors[0])];
  return [{ type: 'unknown', text: clause }];
}

// ---------- Точка входа ----------
// roles — state.roles, tokens — state.tokens (для имён игроков; можно не передавать)
export function parseCommand(text, roles, tokens = []) {
  const roleLex = buildRoleLex(roles);
  const playerLex = buildPlayerLex(tokens);

  // Части фразы: по знакам препинания и связкам «потом/затем/then»
  const parts = String(text)
    .split(/[,;.!?\n—–]+|\s(?:потом|затем|then|а также)\s/i)
    .map(s => s.trim()).filter(Boolean);

  // «Красный, синий — предатели»: часть только из цветов приклеиваем к следующей
  const onlyColors = (s) => {
    const ws = words(s).filter(w => w !== 'и' && w !== 'and');
    const m = findMentions(ws, roleLex, playerLex);
    return m.length > 0 && m.every(x => x.kind === 'color') && m.reduce((a, x) => a + x.len, 0) === ws.length;
  };
  const clauses = [];
  for (let i = 0; i < parts.length; i++) {
    if (onlyColors(parts[i]) && i + 1 < parts.length) parts[i + 1] = parts[i] + ' ' + parts[i + 1];
    else clauses.push(parts[i]);
  }
  return clauses.flatMap(c => parseClause(c, roleLex, playerLex));
}

// Безопасно применять без подтверждения: всё распознано и нет заметок/сбросов
export const isSafe = (actions) =>
  actions.length > 0 && actions.every(a => a.type !== 'unknown' && !a.needsConfirm);

// Сколько частей фразы распознано — для выбора лучшей гипотезы распознавания
export const score = (actions) =>
  actions.filter(a => a.type !== 'unknown').length - actions.filter(a => a.type === 'unknown').length;
