/* Utilidades generales: nombres de notas, almacenamiento, eventos */
window.PL = window.PL || {};

PL.util = (() => {
  const EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const ES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
  const FLATS = { Db: 1, Eb: 3, Gb: 6, Ab: 8, Bb: 10, Cb: 11, Fb: 4 };
  const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  function nameToMidi(s) {
    const m = /^([A-G])(#|b)?(-?\d)$/.exec(s.trim());
    if (!m) throw new Error('Nota no válida: ' + s);
    let pc = BASE[m[1]];
    if (m[2] === '#') pc += 1;
    if (m[2] === 'b') pc -= 1;
    return (parseInt(m[3], 10) + 1) * 12 + pc;
  }

  const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

  function noteName(m, style = 'es', withOctave = true) {
    const pc = ((m % 12) + 12) % 12;
    const oct = Math.floor(m / 12) - 1;
    const n = style === 'en' ? EN[pc] : ES[pc];
    return withOctave ? n + oct : n;
  }

  const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function fmtTime(s) {
    if (!isFinite(s) || s < 0) s = 0;
    const m = Math.floor(s / 60);
    const ss = Math.floor(s % 60);
    return m + ':' + String(ss).padStart(2, '0');
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const store = {
    get(key, def) {
      try {
        const v = localStorage.getItem('pl.' + key);
        return v == null ? def : JSON.parse(v);
      } catch (e) { return def; }
    },
    set(key, val) {
      try { localStorage.setItem('pl.' + key, JSON.stringify(val)); return true; } catch (e) { return false; }
    },
  };

  function emitter() {
    const map = {};
    return {
      on(ev, fn) { (map[ev] = map[ev] || []).push(fn); return () => this.off(ev, fn); },
      off(ev, fn) { map[ev] = (map[ev] || []).filter((f) => f !== fn); },
      emit(ev, ...a) { (map[ev] || []).slice().forEach((f) => { try { f(...a); } catch (e) { console.error(e); } }); },
    };
  }

  function lowerBound(arr, val, key) {
    let lo = 0, hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (key(arr[mid]) < val) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  function hashColor(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return h % 360;
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function toast(msg, ms = 2600) {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), ms);
  }

  return { EN, ES, FLATS, nameToMidi, isBlack, noteName, freq, fmtTime, clamp, store, emitter, lowerBound, hashColor, esc, toast };
})();
