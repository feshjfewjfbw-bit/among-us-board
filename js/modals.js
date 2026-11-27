/* =======================================================
   Модальные окна на нативном <dialog>:
   ловушка фокуса, Esc и возврат фокуса — встроены в браузер.
   ======================================================= */
import { COLORS, COLOR_MAP, RATINGS, TEAMS, CUSTOM_PALETTE, STATS_KEY } from './data.js';
import {
  $, $$, esc, S, store, toast, commit, getToken, getRole, teamOf, uid, newToken, tokenLabel,
  attachRole, detachRole, applyRating, setDead, setCloseModalHook,
} from './app.js';
import { miniHTML } from './render.js';

const dlg = () => $('#modal');
let returnFocus = null;

export function openModal(html, mount) {
  const d = dlg();
  if (!d.open) returnFocus = document.activeElement;
  // Подменяем тело на новый узел, чтобы не накапливать обработчики событий
  const old = $('#modalBody');
  const fresh = old.cloneNode(false);
  old.replaceWith(fresh);
  fresh.innerHTML = html;
  if (!d.open) d.showModal();
  mount?.(fresh);
  // Фокус: на первое поле с autofocus, иначе на первый интерактивный элемент тела
  const af = fresh.querySelector('[autofocus]') || fresh.querySelector('button, input, select, textarea');
  af?.focus();
}

export function closeModal() {
  const d = dlg();
  if (d.open) d.close();
}
setCloseModalHook(closeModal);

export function initModal() {
  const d = dlg();
  d.addEventListener('click', (e) => {
    // Клик по подложке (сам dialog, вне содержимого) или по [data-close]
    if (e.target === d || e.target.closest('[data-close]')) closeModal();
  });
  d.addEventListener('close', () => {
    // Событие close асинхронное: если окно уже открыли снова — ничего не трогаем
    if (d.open) return;
    $('#modalBody').innerHTML = '';
    // Возвращаем фокус туда, откуда открыли (если узел пережил перерисовку — по data-focus-key)
    const key = returnFocus?.dataset?.focusKey;
    const el = key ? document.querySelector(`[data-focus-key="${CSS.escape(key)}"]`) : returnFocus;
    if (el?.isConnected) el.focus({ preventScroll: true });
    returnFocus = null;
  });
}

/* =======================================================
   Меню персонажа: имя, смерть, труп, оценка, роли, заметка
   ======================================================= */
export function openTokenMenu(id, { focus } = {}) {
  const tok = getToken(id);
  if (!tok) return;
  const c = COLOR_MAP[tok.color];
  const f = tok.corpse;

  const roleTags = tok.roles.map(getRole).filter(Boolean).map(r =>
    `<span class="tag" style="--rc:${esc(r.color)}">${esc(r.icon)} ${esc(r.name)}
      <button type="button" data-unrole="${esc(r.id)}" aria-label="Открепить роль ${esc(r.name)}">×</button></span>`).join('')
    || '<span class="muted">Нет — перетащите роль на персонажа или выберите ниже</span>';
  const roleOptions = Object.values(TEAMS).map(T => {
    const opts = S().roles.filter(r => teamOf(r) === T.key && !tok.roles.includes(r.id))
      .map(r => `<option value="${esc(r.id)}">${esc(r.icon)} ${esc(r.name)}</option>`).join('');
    return opts ? `<optgroup label="${T.name}">${opts}</optgroup>` : '';
  }).join('');
  const rateBtns = Object.values(RATINGS).map(R =>
    `<button type="button" class="rate-btn ${tok.rating === R.key ? 'on' : ''}" data-rate="${R.key}" aria-pressed="${tok.rating === R.key}"
      style="--z:${R.color};--zt:${R.text}">${R.symbol} ${esc(R.title)}</button>`).join('')
    + `<button type="button" class="rate-btn none ${!tok.rating ? 'on' : ''}" data-rate="none" aria-pressed="${!tok.rating}">✕ Без оценки</button>`;

  openModal(`
    <div class="menu-head">
      <span class="dot big" style="--c:${c.hex}" aria-hidden="true"></span>
      <div>
        <h2 id="modalTitle">${esc(c.name)}</h2>
        <span class="status ${tok.dead ? 'is-dead' : 'is-alive'}">${tok.dead ? '💀 Выбыл' : '❤️ Жив'}</span>
        ${tok.rating ? `<span class="muted"> · ${RATINGS[tok.rating].symbol} ${esc(tok.ratingLabel)}</span>` : ''}
      </div>
    </div>
    <label class="field">Имя игрока
      <input data-player value="${esc(tok.player)}" maxlength="24" placeholder="Например, Дима — можно называть голосом" ${focus === 'player' ? 'autofocus' : ''} />
    </label>
    <div class="menu-actions">
      ${tok.dead
        ? '<button type="button" class="btn" data-act="revive">↩ Снять статус смерти</button>'
        : '<button type="button" class="btn danger" data-act="die">💀 Умер</button>'}
    </div>
    <fieldset class="corpse ${tok.dead ? '' : 'inactive'}">
      <legend>Описание трупа</legend>
      <label>Где умер<input data-corpse="where" value="${esc(f.where)}" placeholder="Электрика, медпункт…" ${focus === 'corpse' ? 'autofocus' : ''} /></label>
      <label>От кого умер<input data-corpse="killer" value="${esc(f.killer)}" placeholder="Подозреваемый цвет" /></label>
      <label>Кто был рядом<input data-corpse="nearby" value="${esc(f.nearby)}" placeholder="Цвета через запятую" /></label>
      <label>Кто нашёл<input data-corpse="finder" value="${esc(f.finder)}" placeholder="Кто зарепортил" /></label>
    </fieldset>
    <h3>Оценка</h3>
    <div class="rate-row" role="group" aria-label="Оценка">${rateBtns}</div>
    <h3>Роли</h3>
    <div class="tags">${roleTags}</div>
    ${roleOptions ? `<label class="sr-only" for="addRoleSel">Прикрепить роль</label>
      <select id="addRoleSel" data-addrole><option value="">+ Прикрепить роль…</option>${roleOptions}</select>` : ''}
    <h3><label for="noteArea">Заметка</label></h3>
    <div class="note-wrap">
      <textarea id="noteArea" data-note rows="3" placeholder="Алиби, задания, как голосовал…" ${focus === 'note' ? 'autofocus' : ''}>${esc(tok.note)}</textarea>
      <button type="button" class="icon-btn note-mic" data-act="dictate" aria-label="Надиктовать заметку" title="Надиктовать заметку">🎤</button>
    </div>
    <div class="menu-foot">
      <button type="button" class="btn ghost" data-act="remove">Убрать с доски</button>
      <button type="button" class="btn primary" data-close>Готово</button>
    </div>`, (body) => {
    // Текстовые поля: пока печатают — черновик без истории; при уходе с поля — одна запись в истории
    const fieldLabel = { where: 'место смерти', killer: 'убийца', nearby: 'кто рядом', finder: 'кто нашёл' };
    body.addEventListener('input', (e) => {
      const t = getToken(id);   // после undo объект мог смениться
      if (!t) return;
      const key = e.target.dataset.corpse;
      if (key) t.corpse[key] = e.target.value;
      else if (e.target.matches('[data-note]')) t.note = e.target.value;
      else if (e.target.matches('[data-player]')) t.player = e.target.value.trimStart();
      else return;
      store.saveDraft();
    });
    body.addEventListener('change', (e) => {
      const t = getToken(id);
      if (!t) return;
      if (e.target.matches('[data-addrole]') && e.target.value) {
        const label = attachRole(t, e.target.value);
        if (label) commit(label);
        openTokenMenu(id);
        $('#addRoleSel')?.focus();
        return;
      }
      if (e.target.dataset.corpse) commit(`${tokenLabel(t)}: ${fieldLabel[e.target.dataset.corpse]}`);
      else if (e.target.matches('[data-note]')) commit(`📝 Заметка: ${tokenLabel(t)}`);
      else if (e.target.matches('[data-player]')) { t.player = t.player.trim(); commit(`✍️ Имя: ${tokenLabel(t)}`); }
    });
    body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const t = getToken(id);
      if (!b || !t) return;
      let label = null;
      if (b.dataset.act === 'die') { label = setDead(t, true); commit(label); openTokenMenu(id, { focus: 'corpse' }); return; }
      if (b.dataset.act === 'revive') { label = setDead(t, false); commit(label); openTokenMenu(id); return; }
      if (b.dataset.act === 'dictate') { document.dispatchEvent(new CustomEvent('dictate-note', { detail: { id } })); return; }
      if (b.dataset.act === 'remove') {
        const name = tokenLabel(t);
        S().tokens = S().tokens.filter(x => x.id !== id);
        commit(`Убран с доски: ${name}`);
        closeModal();
        toast(`Убран: ${name}`, { action: { label: 'Отменить', run: () => document.dispatchEvent(new Event('app-undo')) } });
        return;
      }
      if (b.dataset.rate) label = applyRating(t, b.dataset.rate);
      else if (b.dataset.unrole) label = detachRole(t, b.dataset.unrole);
      else return;
      if (label) commit(label);
      openTokenMenu(id);
      const sel = b.dataset.rate ? `[data-rate="${b.dataset.rate}"]` : '[data-addrole]';
      body.ownerDocument.querySelector(`#modalBody ${sel}`)?.focus();
    });
  });
}

/* =======================================================
   Карточка роли
   ======================================================= */
export function openRoleInfo(id) {
  const r = getRole(id);
  if (!r) return;
  const holders = S().tokens.filter(t => t.roles.includes(id));
  const team = TEAMS[teamOf(r)];
  openModal(`
    <div class="role-hero" style="--rc:${esc(r.color)}">
      <span class="role-icon" aria-hidden="true">${esc(r.icon)}</span>
      <div><h2 id="modalTitle">${esc(r.name)}</h2><span>${team.name} · ${r.custom ? 'своя роль' : 'стандартная роль'}</span></div>
    </div>
    <p class="role-desc">${esc(r.desc || 'Описание не задано.')}</p>
    <p class="muted">Перетащите карточку на персонажа (или выделите её и нажмите Пробел), чтобы закрепить роль.</p>
    <h3>Закреплена за</h3>
    <div class="holders">${holders.length ? holders.map(t => miniHTML(t, 'h')).join('') : '<span class="muted">пока никем</span>'}</div>
    <div class="menu-foot">
      <button type="button" class="btn ghost" data-act="delrole">Удалить из панели</button>
      <button type="button" class="btn primary" data-close>Понятно</button>
    </div>`, (body) => {
    body.addEventListener('click', (e) => {
      const mini = e.target.closest('[data-token-id]');
      if (mini) { openTokenMenu(mini.dataset.tokenId); return; }
      if (e.target.closest('[data-act="delrole"]')) {
        S().roles = S().roles.filter(x => x.id !== id);
        S().tokens.forEach(t => { t.roles = t.roles.filter(x => x !== id); });
        commit(`Удалена роль «${r.name}»`);
        closeModal();
        toast(`Удалена роль «${r.name}»`, { action: { label: 'Отменить', run: () => document.dispatchEvent(new Event('app-undo')) } });
      }
    });
    body.addEventListener('keydown', (e) => {
      const mini = e.target.closest('[data-token-id]');
      if (mini && e.key === 'Enter') openTokenMenu(mini.dataset.tokenId);
    });
  });
}

/* =======================================================
   Своя роль
   ======================================================= */
export function openAddRole() {
  const color = CUSTOM_PALETTE[S().roles.length % CUSTOM_PALETTE.length];
  openModal(`
    <h2 id="modalTitle">Новая роль</h2>
    <form class="form" id="roleForm">
      <div class="form-row">
        <label>Название<input name="name" required maxlength="24" placeholder="Например, Шпион" autofocus /></label>
        <label>Иконка<input name="icon" maxlength="4" placeholder="🕵️" /></label>
        <label>Цвет<input name="color" type="color" value="${color}" /></label>
      </div>
      <label>Команда
        <select name="team">
          ${Object.values(TEAMS).map(T => `<option value="${T.key}">${T.name}</option>`).join('')}
        </select>
      </label>
      <label>Описание роли<textarea name="desc" rows="3" placeholder="Что умеет эта роль?"></textarea></label>
      <div class="menu-foot">
        <button type="button" class="btn ghost" data-close>Отмена</button>
        <button type="submit" class="btn primary">Добавить</button>
      </div>
    </form>`, (body) => {
    const form = $('#roleForm', body);
    // Цвет по умолчанию подстраивается под выбранную команду, пока его не меняли вручную
    let colorTouched = false;
    form.elements.color.addEventListener('input', () => { colorTouched = true; });
    form.elements.team.addEventListener('change', () => {
      if (!colorTouched && form.elements.team.value !== 'crew') form.elements.color.value = TEAMS[form.elements.team.value].color;
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = form.elements.name.value.trim();
      if (!name) return;
      const icon = form.elements.icon.value.trim() || name[0].toUpperCase();
      S().roles.push({ id: 'c_' + uid(), name, icon, team: form.elements.team.value,
        color: form.elements.color.value, desc: form.elements.desc.value.trim(), custom: true });
      commit(`Добавлена роль «${name}»`);
      closeModal();
      toast(`Добавлена роль «${name}»`);
    });
  });
}

/* =======================================================
   Добавить персонажа
   ======================================================= */
export function openAddToken() {
  openModal(`
    <h2 id="modalTitle">Добавить персонажа</h2>
    <p class="muted">Цвета могут повторяться — сводка справа покажет, сколько раз цвет встречается на доске.</p>
    <div class="color-pick">
      ${COLORS.map(c => `<button type="button" data-color="${c.key}"><span class="dot" style="--c:${c.hex}" aria-hidden="true"></span>${c.name}</button>`).join('')}
    </div>`, (body) => {
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-color]');
      if (!b) return;
      S().tokens.push(newToken(b.dataset.color));
      commit(`Добавлен: ${COLOR_MAP[b.dataset.color].name}`);
      closeModal();
    });
  });
}

/* =======================================================
   Режим «Только имена»: быстро вписать имена игроков.
   Enter — к следующему полю; всё сохраняется одной записью.
   ======================================================= */
export function openNamesMode() {
  openModal(`
    <h2 id="modalTitle">✍️ Имена игроков</h2>
    <p class="muted">Enter — следующий. Имена можно потом называть голосом: «Дима — предатель».</p>
    <form class="names-list" id="namesForm">
      ${S().tokens.map((t, i) => `
        <label class="name-row">
          <span class="dot" style="--c:${COLOR_MAP[t.color].hex}" aria-hidden="true"></span>
          <span class="nm">${esc(COLOR_MAP[t.color].name)}</span>
          <input data-id="${t.id}" value="${esc(t.player)}" maxlength="24" placeholder="Имя" enterkeyhint="next" ${i === 0 ? 'autofocus' : ''} />
        </label>`).join('')}
      <div class="menu-foot">
        <button type="button" class="btn ghost" data-clear>Очистить все</button>
        <button type="submit" class="btn primary">Сохранить</button>
      </div>
    </form>`, (body) => {
    const form = $('#namesForm', body);
    const inputs = $$('input', form);
    inputs.forEach((inp, i) => inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && i < inputs.length - 1) { e.preventDefault(); inputs[i + 1].focus(); inputs[i + 1].select(); }
    }));
    $('[data-clear]', form).addEventListener('click', () => { inputs.forEach(i => { i.value = ''; }); inputs[0].focus(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      inputs.forEach(inp => { const t = getToken(inp.dataset.id); if (t) t.player = inp.value.trim(); });
      if (commit('✍️ Имена игроков')) toast('Имена сохранены');
      closeModal();
    });
  });
}

/* =======================================================
   Итог партии и статистика побед по ролям
   ======================================================= */
const loadStats = () => { try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { games: 0, roles: {} }; } catch { return { games: 0, roles: {} }; } };
const saveStats = (s) => { try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch { /* ок */ } };

export function openResult() {
  const assigned = S().roles.filter(r => S().tokens.some(t => t.roles.includes(r.id)));
  openModal(`
    <h2 id="modalTitle">🏆 Итог партии</h2>
    <p class="muted">Кто победил? Каждой назначенной на доске роли засчитается победа или поражение.</p>
    ${assigned.length ? `<p>Роли в партии: ${assigned.map(r => `${esc(r.icon)} ${esc(r.name)}`).join(', ')}</p>`
      : '<p class="warn">На доске нет назначенных ролей — статистика не изменится.</p>'}
    <div class="menu-actions">
      <button type="button" class="btn primary" data-win="crew">👨‍🚀 Победил экипаж</button>
      <button type="button" class="btn danger" data-win="impostor">🔪 Победили предатели</button>
      <button type="button" class="btn" data-win="neutral">🎲 Нейтрал</button>
    </div>`, (body) => {
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-win]');
      if (!b) return;
      const s = loadStats();
      s.games++;
      for (const r of assigned) {
        const rec = s.roles[r.name] ||= { icon: r.icon, wins: 0, losses: 0 };
        teamOf(r) === b.dataset.win ? rec.wins++ : rec.losses++;
      }
      saveStats(s);
      openStats();
      toast('Результат записан');
    });
  });
}

export function openStats() {
  const s = loadStats();
  const rows = Object.entries(s.roles).sort((a, b) => (b[1].wins + b[1].losses) - (a[1].wins + a[1].losses));
  openModal(`
    <h2 id="modalTitle">📊 Статистика ролей</h2>
    <p class="muted">Партий записано: ${s.games}. Хранится отдельно от досок — сброс доски её не трогает.</p>
    ${rows.length ? `<table class="stats-table">
      <thead><tr><th scope="col">Роль</th><th scope="col">Побед</th><th scope="col">Поражений</th><th scope="col">% побед</th></tr></thead>
      <tbody>${rows.map(([name, r]) => {
        const pct = Math.round((r.wins / Math.max(1, r.wins + r.losses)) * 100);
        return `<tr><th scope="row">${esc(r.icon)} ${esc(name)}</th><td>${r.wins}</td><td>${r.losses}</td>
          <td><span class="bar" style="--p:${pct}%"></span> ${pct}%</td></tr>`;
      }).join('')}</tbody></table>` : '<p class="muted">Пока пусто: после партии нажмите «☰ Ещё → Итог партии».</p>'}
    <div class="menu-foot">
      <button type="button" class="btn ghost" data-act="clear" ${rows.length ? '' : 'disabled'}>Очистить статистику</button>
      <button type="button" class="btn primary" data-close>Закрыть</button>
    </div>`, (body) => {
    body.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="clear"]') && confirm('Удалить всю статистику побед? Это нельзя отменить.')) {
        saveStats({ games: 0, roles: {} }); openStats();
      }
    });
  });
}

/* =======================================================
   Шпаргалки: горячие клавиши и примеры голосовых команд
   ======================================================= */
export function openHelp() {
  const keys = [
    ['Ctrl + M', 'Включить / выключить микрофон'], ['/', 'Фокус в строку команд'],
    ['Ctrl + Z / Ctrl + Y', 'Отменить / повторить'], ['1 … 9', 'Выбрать персонажа'],
    ['Enter', 'Открыть меню персонажа / описание роли'],
    ['Пробел', 'Взять (роль, чип, персонажа) → стрелки → Enter'],
    ['K', 'Персонаж в фокусе: умер / жив'], ['N', 'Персонаж в фокусе: заметка'],
    ['R', 'Персонаж в фокусе: прикрепить роль'],
    ['B / M / G / 0', 'Оценка: подозрительный / средне / не он / снять'],
    ['F', 'Переключить фильтр'], ['T', 'Таймер 45 с'],
    ['Alt + ← / →', 'Предыдущая / следующая доска'], ['?', 'Эта шпаргалка'], ['Esc', 'Закрыть окно'],
  ];
  openModal(`
    <h2 id="modalTitle">⌨️ Горячие клавиши</h2>
    <table class="keys"><tbody>
      ${keys.map(([k, d]) => `<tr><th scope="row">${k.split(' ').map(p => /^[+…\/]$|^или$/.test(p) ? p : `<kbd>${esc(p)}</kbd>`).join(' ')}</th><td>${esc(d)}</td></tr>`).join('')}
    </tbody></table>
    <div class="menu-foot"><span></span><button type="button" class="btn primary" data-close>Понятно</button></div>`);
}

export function openVoiceHelp() {
  const ex = [
    ['Роли', ['Красный — предатель', 'Красный и синий предатели', 'Жёлтый учёный, зелёный инженер', 'Зелёный не инженер', 'Дима — предатель (по имени игрока)']],
    ['Смерти', ['Красный убил синего в электрике', 'Оранжевый умер на складе', 'Оранжевый жив']],
    ['Оценки', ['Жёлтый подозрительный', 'Коричневый точно не он', 'Сними оценку с лаймового']],
    ['Заметки', ['Синий был в реакторе', 'Заметка чёрный стоял у камер']],
    ['Доска', ['Отмена · Повтори', 'Покажи предателей · Покажи без ролей · Покажи всех', 'Сбросить роли · Новый раунд', 'Таймер 2 минуты · Стоп таймер']],
  ];
  openModal(`
    <h2 id="modalTitle">🎤 Голосовые команды</h2>
    <p class="muted">Работают и голосом, и текстом. Несколько команд — через запятую или «потом».
      Распознавание речи в Chrome идёт через интернет; в Firefox доступна только текстовая строка.</p>
    ${ex.map(([h, list]) => `<h3>${h}</h3><ul class="examples">${list.map(x => `<li><button type="button" class="link-btn" data-try="${esc(x.split(' (')[0].split(' · ')[0])}">«${esc(x)}»</button></li>`).join('')}</ul>`).join('')}
    <p class="muted">С галочкой «авто» однозначные команды применяются сразу. Заметки и сбросы всегда ждут подтверждения. Любое действие отменяется Ctrl+Z.</p>
    <div class="menu-foot"><span></span><button type="button" class="btn primary" data-close>Понятно</button></div>`, (body) => {
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-try]');
      if (!b) return;
      closeModal();
      const inp = $('#voiceInput');
      inp.value = b.dataset.try;
      inp.dispatchEvent(new Event('input'));
      inp.focus();
    });
  });
}
