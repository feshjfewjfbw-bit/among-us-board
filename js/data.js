/* =======================================================
   Справочные данные: цвета, роли, команды, оценки
   ======================================================= */

export const STORAGE_KEY_V2 = 'amongus-board-v2';   // старый формат: одна доска
export const STORAGE_KEY = 'amongus-board-v3';      // новый формат: несколько досок
export const PREFS_KEY = 'amongus-prefs';           // настройки интерфейса
export const STATS_KEY = 'amongus-stats';           // статистика побед (не зависит от досок)

// 18 цветов, как в игре, с HEX-значениями из игры
export const COLORS = [
  { key: 'red',    name: 'Красный',        hex: '#C51111' },
  { key: 'blue',   name: 'Синий',          hex: '#132ED1' },
  { key: 'green',  name: 'Зелёный',        hex: '#117F2D' },
  { key: 'pink',   name: 'Розовый',        hex: '#ED54BA' },
  { key: 'orange', name: 'Оранжевый',      hex: '#EF7D0D' },
  { key: 'yellow', name: 'Жёлтый',         hex: '#F5F557' },
  { key: 'black',  name: 'Чёрный',         hex: '#3F474E' },
  { key: 'white',  name: 'Белый',          hex: '#D6E0F0' },
  { key: 'purple', name: 'Фиолетовый',     hex: '#6B2FBB' },
  { key: 'brown',  name: 'Коричневый',     hex: '#71491E' },
  { key: 'cyan',   name: 'Голубой',        hex: '#38FEDC' },
  { key: 'lime',   name: 'Лаймовый',       hex: '#50EF39' },
  { key: 'maroon', name: 'Бордовый',       hex: '#6B2B3C' },
  { key: 'rose',   name: 'Нежно-розовый', hex: '#ECC0D3' },
  { key: 'banana', name: 'Банановый',      hex: '#FFFEBE' },
  { key: 'gray',   name: 'Серый',          hex: '#708496' },
  { key: 'tan',    name: 'Загар',        hex: '#928776' },
  { key: 'coral',  name: 'Коралловый',     hex: '#EC7578' },
];
export const COLOR_MAP = Object.fromEntries(COLORS.map(c => [c.key, c]));

// Команды. Цвет команды задаёт цвет карточек её ролей по умолчанию.
export const TEAMS = {
  crew:     { key: 'crew',     name: 'Экипаж',    plural: 'экипаж',    color: '#1593c4' },
  impostor: { key: 'impostor', name: 'Предатели', plural: 'предатели', color: '#d42a2a' },
  neutral:  { key: 'neutral',  name: 'Нейтралы',  plural: 'нейтралы',  color: '#8c6d1f' },
};

// Роли из «Настроек ролей» лобби
export const DEFAULT_ROLES = [
  { id: 'scientist',  team: 'crew',     name: 'Учёный',          icon: '🧪', desc: 'Экипаж. Носит портативный монитор жизненных показателей и может проверить его в любой момент; заряд пополняется за выполнение заданий.' },
  { id: 'angel',      team: 'crew',     name: 'Ангел-хранитель', icon: '😇', desc: 'Экипаж. После смерти становится ангелом и может на время защищать живых игроков от убийства.' },
  { id: 'engineer',   team: 'crew',     name: 'Инженер',         icon: '🔧', desc: 'Экипаж. Может прыгать в вентиляцию, но ограниченное время и с перезарядкой.' },
  { id: 'noisemaker', team: 'crew',     name: 'Паникёр',         icon: '📢', desc: 'Экипаж. Когда его убивают, всех оповещает сигнал, указывающий на место тела.' },
  { id: 'tracker',    team: 'crew',     name: 'Следопыт',        icon: '🧭', desc: 'Экипаж. Помечает игрока и некоторое время видит его положение на карте.' },
  { id: 'detective',  team: 'crew',     name: 'Детектив',        icon: '🔍', desc: 'Экипаж. Расследует убийства и получает подсказки о подозреваемых.' },
  { id: 'judge',      team: 'crew',     name: 'Судья',           icon: '⚖️', desc: 'Экипаж. Роль из настроек лобби — точную способность уточните в описании роли в игре.' },
  { id: 'influencer', team: 'crew',     name: 'Инфлюэнсер',      icon: '📱', desc: 'Экипаж. Роль из настроек лобби — точную способность уточните в описании роли в игре.' },
  { id: 'impostor',   team: 'impostor', name: 'Предатель',       icon: '🔪', desc: 'Предатель без особой роли. Убивает, устраивает саботажи и прячется в вентиляции.' },
  { id: 'shifter',    team: 'impostor', name: 'Оборотень',       icon: '🎭', desc: 'Предатель. Может на время принять облик другого игрока.' },
  { id: 'phantom',    team: 'impostor', name: 'Фантом',          icon: '👻', desc: 'Предатель. Может на время становиться невидимым.' },
  { id: 'viper',      team: 'impostor', name: 'Гадюка',          icon: '🐍', desc: 'Предатель. Тела его жертв постепенно растворяются.' },
].map(r => ({ ...r, color: TEAMS[r.team].color }));
export const DEFAULT_ROLE_TEAM = Object.fromEntries(DEFAULT_ROLES.map(r => [r.id, r.team]));

// Три зоны оценки. В каждой — несколько перетаскиваемых чипов-формулировок
export const RATINGS = {
  bad:  { key: 'bad',  title: 'Подозрительный', sub: 'отрицательный участник', symbol: '−', color: '#ff4d7a', text: '#ffffff', chips: ['Подозрительный', 'Видели у тела', 'Врёт про задания'] },
  mid:  { key: 'mid',  title: 'Среднячок',      sub: '«Def, но не до конца»',  symbol: '±', color: '#f2c94c', text: '#2b2100', chips: ['Среднячок', 'Def, но не до конца', 'Был рядом, не уверен'] },
  good: { key: 'good', title: 'Точно не он',    sub: 'положительный участник', symbol: '+', color: '#9b6dff', text: '#ffffff', chips: ['Точно не он', 'Визуальное задание', 'Подтверждён'] },
};

const EXCLUDED_PROFESSION_IDS = new Set(['impostor', 'influencer', 'angel', 'phantom']);
const EXCLUDED_PROFESSION_NAMES = new Set([
  'предатель', 'предатели', 'инфлюэнсер', 'инфлюенсер', 'инфлюентер',
  'ангел', 'ангел-хранитель', 'ангел хранитель', 'фантом',
]);
export const isExcludedProfession = ({ id, name }) =>
  EXCLUDED_PROFESSION_IDS.has(id) || EXCLUDED_PROFESSION_NAMES.has(name.trim().toLowerCase());

export const DEFAULT_COUNTS = [['Члены экипажа', 13], ['Предатель', 2], ['Учёный', 1], ['Инженер', 1], ['Детектив', 1]];
export const CUSTOM_PALETTE = ['#e76f51', '#2a9d8f', '#d4a72c', '#8338ec', '#3a86ff', '#ff006e', '#06a77d', '#5c677d'];

// Фильтры доски: ключ → подпись
export const FILTERS = [
  [null, 'Все'], ['norole', 'Без роли'], ['crew', 'Экипаж'], ['impostor', 'Предатели'],
  ['alive', 'Живые'], ['dead', 'Выбывшие'], ['sus', 'Подозрительные'],
];

// Пресеты таймера, секунды
export const TIMER_PRESETS = [['Обсуждение', 45], ['Голосование', 120]];
