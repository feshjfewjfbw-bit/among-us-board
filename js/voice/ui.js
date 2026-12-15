/* =======================================================
   Панель голосовых/текстовых команд + исполнитель действий.
   Поток: речь → (несколько гипотез) → лучшая по разбору →
   поле ввода (можно поправить) → превью → применить.
   ======================================================= */
import { COLOR_MAP, RATINGS } from '../data.js';
import {
  $, esc, S, view, toast, announce, prefs, commit, undo, redo, getRole, tokenLabel,
  attachRole, detachRole, applyRating, setDead, clearMarks, resetRoles, impostorBalance,
} from '../app.js';
import { parseCommand, isSafe, score } from './parser.js';
import { createRecognizer, VOICE_ERRORS } from './recognizer.js';

let timerApi = null;
let rerender = () => {};

/* ---------- Выбор персонажа по действию ---------- */
// Если одного цвета несколько персонажей — берём подходящего по смыслу
function pickToken(a) {
  if (a.tokenId) return S().tokens.find(t => t.id === a.tokenId);
  const list = S().tokens.filter(t => t.color === a.color);
  if (a.type === 'revive') return list.find(t => t.dead) || list[0];
  return list.find(t => !t.dead) || list[0];
}

/* ---------- Человекочитаемое описание действия (для превью) ---------- */
const FILTER_NAMES = { impostor: 'предатели', crew: 'экипаж', norole: 'без роли', dead: 'выбывшие', alive: 'живые', sus: 'подозрительные' };
export function describe(a) {
  const tok = a.color ? pickToken(a) : null;
  const who = tok ? tokenLabel(tok) : a.color ? COLOR_MAP[a.color].name + ' (нет на доске)' : '';
  const r = a.roleId ? getRole(a.roleId) : null;
  switch (a.type) {
    case 'assign':     return `${who} → ${r.icon} ${r.name}`;
    case 'unassign':   return `${who} ✕ ${r.name}`;
    case 'rate':       return a.value === 'none' ? `${who}: без оценки` : `${RATINGS[a.value.split('|')[0]].symbol} ${who}: ${a.value.split('|')[1]}`;
    case 'kill':       return `💀 ${who}` + (a.where ? ` · ${a.where}` : '') + (a.killer ? ` · от ${COLOR_MAP[a.killer].name}` : '');
    case 'revive':     return `❤️ ${who} жив`;
    case 'note':       return `📝 ${who}: «${a.text}»`;
    case 'filter':     return a.value ? `🔎 Показать: ${FILTER_NAMES[a.value]}` : '🔎 Показать всех';
    case 'timerStart': return `⏱ Таймер ${Math.floor(a.seconds / 60)}:${String(a.seconds % 60).padStart(2, '0')}`;
    case 'timerStop':  return '⏱ Стоп';
    case 'undo':       return '↶ Отменить';
    case 'redo':       return '↷ Повторить';
    case 'resetRoles': return '🧹 Сбросить все роли';
    case 'newRound':   return '🧹 Новый раунд';
    case 'unknown':    return `❓ ${a.text}`;
    default:           return a.type;
  }
}

/* ---------- Исполнитель: одна фраза = одна запись в истории ---------- */
export function runActions(actions, source) {
  const done = [];
  for (const a of actions) {
    if (a.type === 'undo') { undo(); continue; }
    if (a.type === 'redo') { redo(); continue; }
    const tok = a.color ? pickToken(a) : null;
    if (a.color && !tok) { toast(`Нет на доске: ${COLOR_MAP[a.color].name}`); continue; }
    let label = null;
    switch (a.type) {
      case 'assign':     label = attachRole(tok, a.roleId); break;
      case 'unassign':   label = detachRole(tok, a.roleId); break;
      case 'rate':       label = applyRating(tok, a.value); break;
      case 'kill':       label = setDead(tok, true, { where: a.where, killer: a.killer && COLOR_MAP[a.killer].name }); break;
      case 'revive':     label = setDead(tok, false); break;
      case 'note':       tok.note = tok.note ? `${tok.note}; ${a.text}` : a.text; label = `📝 ${tokenLabel(tok)}`; break;
      case 'resetRoles': label = resetRoles(); break;
      case 'newRound':   label = clearMarks(); break;
      case 'filter':     view.filter = a.value; rerender(); label = null; done.push(describe(a)); break;
      case 'timerStart': timerApi?.start(a.seconds); done.push(describe(a)); break;
      case 'timerStop':  timerApi?.stop(); done.push(describe(a)); break;
    }
    if (label) done.push(label);
  }
  // Журнал раунда: распознанные фразы с отметкой времени
  if (done.length && actions.some(a => !['filter', 'timerStart', 'timerStop', 'undo', 'redo'].includes(a.type))) {
    S().log.push({ t: Date.now(), text: source });
    commit(`🎤 ${source}`);
  }
  if (done.length) {
    toast(done.join(' · '));
    announce(done.join('. '));
    // Контекстная подсказка: предателей больше, чем в настройках лобби
    const { assigned, expected } = impostorBalance();
    if (expected != null && assigned > expected && actions.some(a => a.type === 'assign')) {
      setTimeout(() => toast(`⚠️ Предателей отмечено ${assigned}, а в настройках ${expected}`), 2300);
    }
  }
}

/* ---------- UI ---------- */
export function initVoice({ timer, onFilterChange }) {
  timerApi = timer;
  rerender = onFilterChange;
  const tools = $('#extraTools');
  const ui = {
    mic: $('#micBtn'), form: $('#voiceForm'), input: $('#voiceInput'), lang: $('#voiceLang'),
    auto: $('#voiceAuto'), interim: $('#voiceInterim'), preview: $('#voicePreview'), bar: $('#voiceBar'),
  };
  ui.lang.value = prefs.get('voiceLang', 'ru-RU');
  ui.auto.checked = prefs.get('voiceAuto', true);
  ui.auto.addEventListener('change', () => prefs.set('voiceAuto', ui.auto.checked));

  let noteTarget = null;   // режим диктовки заметки конкретному персонажу

  function preview(text) {
    if (noteTarget) {
      ui.preview.innerHTML = text.trim() ? `<span class="vp">📝 ${esc(tokenLabel(noteTarget))}: «${esc(text.trim())}»</span>` : '';
      return [];
    }
    const acts = text.trim() ? parseCommand(text, S().roles, S().tokens) : [];
    ui.preview.innerHTML = acts.map(a =>
      `<span class="vp ${a.type === 'unknown' ? 'bad' : ''} ${a.needsConfirm ? 'confirm' : ''}">${esc(describe(a))}</span>`).join('')
      + (acts.some(a => a.needsConfirm) ? '<span class="vp-hint">Enter — применить</span>' : '');
    return acts;
  }

  function clear() {
    ui.input.value = ''; ui.preview.innerHTML = ''; ui.interim.textContent = '';
  }

  function apply(text) {
    text = text.trim();
    if (!text) return;
    if (noteTarget) {
      const t = S().tokens.find(x => x.id === noteTarget.id);
      if (t) {
        t.note = t.note ? `${t.note}; ${text}` : text;
        commit(`📝 Заметка: ${tokenLabel(t)}`);
        toast(`📝 ${tokenLabel(t)}: ${text}`);
      }
      endNoteMode();
      clear();
      return;
    }
    const acts = parseCommand(text, S().roles, S().tokens);
    const known = acts.filter(a => a.type !== 'unknown');
    if (!known.length) { toast('❓ Не понял команду — нажмите «?» для примеров'); ui.input.select(); return; }
    runActions(known, text);
    clear();
  }

  function endNoteMode() {
    noteTarget = null;
    ui.bar.classList.remove('note-mode');
    ui.input.placeholder = ui.input.dataset.ph;
  }
  ui.input.dataset.ph = ui.input.placeholder;

  ui.input.addEventListener('input', () => preview(ui.input.value));
  ui.input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); clear(); if (noteTarget) endNoteMode(); ui.input.blur(); }
  });
  ui.form.addEventListener('submit', (e) => { e.preventDefault(); apply(ui.input.value); });
  $('#voiceHelpBtn').addEventListener('click', () => document.dispatchEvent(new Event('open-voice-help')));

  const rec = createRecognizer({
    lang: ui.lang.value,
    onState: (s) => {
      const on = s === 'listening';
      ui.mic.classList.toggle('on', on);
      ui.mic.setAttribute('aria-pressed', String(on));
      ui.mic.setAttribute('aria-label', on ? 'Выключить микрофон (Ctrl+M)' : 'Голосовой ввод (Ctrl+M)');
      if (!on) ui.interim.textContent = '';
    },
    onInterim: (t) => { ui.interim.textContent = t ? `🎙 ${t}…` : ''; },
    onFinal: (alts) => {
      ui.interim.textContent = '';
      if (noteTarget) {   // диктовка заметки: текст как есть
        ui.input.value = (ui.input.value ? ui.input.value + ' ' : '') + alts[0].text;
        preview(ui.input.value);
        return;
      }
      // Из нескольких гипотез берём ту, что лучше разбирается
      const ranked = alts.map(a => ({ ...a, acts: parseCommand(a.text, S().roles, S().tokens) }))
        .sort((a, b) => score(b.acts) - score(a.acts));
      const best = ranked[0];
      ui.input.value = best.text;
      preview(best.text);
      // Chrome иногда отдаёт confidence = 0 — считаем это «неизвестно», а не «плохо»
      const confident = !best.confidence || best.confidence >= 0.55;
      if (ui.auto.checked && isSafe(best.acts) && confident) {
        // Короткая пауза, чтобы человек успел увидеть распознанный текст
        setTimeout(() => { if (ui.input.value === best.text) apply(best.text); }, 450);
      }
    },
    onError: (code) => {
      toast('🎤 ' + (VOICE_ERRORS[code] || `Ошибка распознавания: ${code}`), { ms: 4500 });
      announce(VOICE_ERRORS[code] || 'Ошибка распознавания');
    },
  });

  if (!rec) {
    // Firefox и др.: остаётся только текстовая строка
    ui.mic.disabled = true;
    ui.mic.title = 'Браузер не поддерживает распознавание речи — используйте текстовую строку (Chrome, Edge или Safari поддерживают)';
    ui.mic.setAttribute('aria-label', 'Голосовой ввод недоступен в этом браузере');
  } else {
    ui.mic.addEventListener('click', () => rec.toggle());
    ui.lang.addEventListener('change', () => { prefs.set('voiceLang', ui.lang.value); rec.setLang(ui.lang.value); });
  }

  // Диктовка заметки из меню персонажа
  document.addEventListener('dictate-note', (e) => {
    const t = S().tokens.find(x => x.id === e.detail.id);
    if (!t) return;
    document.querySelector('#modal')?.close();
    tools.open = true;
    noteTarget = t;
    ui.bar.classList.add('note-mode');
    ui.input.placeholder = `Заметка для: ${tokenLabel(t)} — говорите или печатайте, Enter — сохранить, Esc — отмена`;
    clear();
    ui.input.focus();
    if (rec && !rec.active) rec.start();
  });

  return {
    toggleMic: () => { tools.open = true; if (rec) rec.toggle(); else ui.input.focus(); },
    focusInput: () => { tools.open = true; ui.input.focus(); ui.input.select(); },
  };
}
