/* =======================================================
   Обёртка над Web Speech API (SpeechRecognition).
   Chrome/Edge/Safari — есть; Firefox — нет (вернётся null,
   и интерфейс оставит только текстовую строку команд).
   ======================================================= */

export const VOICE_ERRORS = {
  'not-allowed': 'Доступ к микрофону запрещён — разрешите его через значок 🔒 в адресной строке',
  'service-not-allowed': 'Браузер запретил распознавание речи на этой странице',
  'audio-capture': 'Микрофон не найден',
  'network': 'Нет связи с сервисом распознавания (Chrome распознаёт речь через интернет)',
  'language-not-supported': 'Этот язык распознавания не поддерживается',
  'bad-grammar': 'Ошибка распознавания',
};
const FATAL = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported']);

export const isVoiceSupported = () => !!(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition);

export function createRecognizer({ lang, onState, onInterim, onFinal, onError }) {
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SR) return null;

  const rec = new SR();
  rec.lang = lang;
  rec.continuous = true;        // слушаем непрерывно, а не одну фразу
  rec.interimResults = true;    // промежуточный текст — показываем «вживую»
  rec.maxAlternatives = 3;      // несколько гипотез: выберем ту, что лучше разбирается

  let wanted = false;           // пользователь хочет, чтобы микрофон был включён
  let restarts = 0;             // защита от бесконечного цикла перезапусков

  rec.onstart = () => onState('listening');

  rec.onresult = (e) => {
    restarts = 0;
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        // SpeechRecognitionResult — array-like
        onFinal(Array.from(r, a => ({ text: a.transcript.trim(), confidence: a.confidence })));
      } else {
        interim += r[0].transcript;
      }
    }
    onInterim(interim);
  };

  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;   // штатные ситуации
    if (FATAL.has(e.error)) wanted = false;                         // перезапускать бессмысленно
    onError(e.error);
  };

  // Chrome сам останавливается после паузы — перезапускаем, пока микрофон «включён»
  rec.onend = () => {
    onInterim('');
    if (wanted && restarts++ < 50) {
      try { rec.start(); return; } catch { /* уже запущен */ }
    }
    wanted = false;
    onState('idle');
  };

  return {
    get active() { return wanted; },
    start() { wanted = true; restarts = 0; try { rec.start(); } catch { /* уже запущен */ } },
    stop() { wanted = false; try { rec.stop(); } catch { /* не запущен */ } },
    toggle() { wanted ? this.stop() : this.start(); },
    // Язык применяется при следующем старте: перезапускаем через onend
    setLang(l) { rec.lang = l; if (wanted) rec.stop(); },
  };
}
