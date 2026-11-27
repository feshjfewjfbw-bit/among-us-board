/* =======================================================
   Таймер обсуждения/голосования.
   Считает от реального времени (Date.now), поэтому не «плывёт»,
   когда вкладка в фоне и setInterval замедляется.
   ======================================================= */

let audioCtx = null;
function beep(freq = 880, ms = 140) {
  try {
    audioCtx ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + ms / 1000);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + ms / 1000);
  } catch { /* звук недоступен — не страшно */ }
}

export const fmt = (sec) => {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// onTick(remainingSec, totalSec, running), onAnnounce(text) — для aria-live
export function createTimer({ onTick, onAnnounce }) {
  let endAt = 0, total = 0, remaining = 0, running = false, iv = null, lastWhole = null;

  function tick() {
    remaining = Math.max(0, (endAt - Date.now()) / 1000);
    const whole = Math.ceil(remaining);
    if (whole !== lastWhole) {
      lastWhole = whole;
      if (whole === 30 || whole === 10) onAnnounce(`Осталось ${whole} секунд`);
      if (whole <= 5 && whole > 0) beep(660, 80);
    }
    if (remaining <= 0) {
      stop(false);
      beep(880, 400);
      navigator.vibrate?.([200, 100, 200]);
      onAnnounce('Время вышло');
    }
    onTick(remaining, total, running);
  }

  function start(seconds) {
    clearInterval(iv);
    total = seconds; remaining = seconds;
    endAt = Date.now() + seconds * 1000;
    running = true; lastWhole = null;
    iv = setInterval(tick, 250);
    onAnnounce(`Таймер: ${fmt(seconds)}`);
    tick();
  }

  function stop(announce = true) {
    clearInterval(iv); iv = null;
    running = false;
    if (announce) { remaining = 0; onAnnounce('Таймер остановлен'); }
    onTick(remaining, total, false);
  }

  function pause() {
    if (!running) return resume();
    clearInterval(iv); iv = null; running = false;
    remaining = Math.max(0, (endAt - Date.now()) / 1000);
    onTick(remaining, total, false);
  }

  function resume() {
    if (running || remaining <= 0) return;
    endAt = Date.now() + remaining * 1000;
    running = true;
    iv = setInterval(tick, 250);
    tick();
  }

  return { start, stop, pause, get running() { return running; }, get remaining() { return remaining; } };
}
