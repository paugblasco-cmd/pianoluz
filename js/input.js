/* Entradas: teclado MIDI, micrófono (detección de notas), teclado del ordenador y pantalla táctil */
PL.input = (() => {
  const U = PL.util;
  const ev = U.emitter();
  const held = new Map(); // midi -> source

  function press(midi, vel, source) {
    if (midi < 21 || midi > 108) return;
    held.set(midi, source);
    ev.emit('noteon', midi, vel, source);
  }
  function release(midi, source) {
    if (!held.has(midi)) return;
    held.delete(midi);
    ev.emit('noteoff', midi, source);
  }

  /* ---------------- MIDI ---------------- */
  const midi = { access: null, inputs: [], outputs: [], enabled: false, outId: null, outChannel: 0, error: null };

  async function enableMIDI() {
    if (!navigator.requestMIDIAccess) { midi.error = 'Este navegador no es compatible con Web MIDI (usa Chrome o Edge).'; return false; }
    try {
      midi.access = await navigator.requestMIDIAccess({ sysex: false });
      midi.enabled = true;
      midi.access.onstatechange = refreshMIDI;
      refreshMIDI();
      return true;
    } catch (e) {
      midi.error = 'Permiso MIDI denegado.';
      return false;
    }
  }

  function refreshMIDI() {
    if (!midi.access) return;
    midi.inputs = Array.from(midi.access.inputs.values());
    midi.outputs = Array.from(midi.access.outputs.values());
    midi.inputs.forEach((inp) => { inp.onmidimessage = onMIDI; });
    ev.emit('devices', midi);
  }

  function onMIDI(e) {
    const [st, a, b] = e.data;
    const type = st & 0xf0;
    if (type === 0x90 && b > 0) press(a, b / 127, 'midi');
    else if (type === 0x80 || (type === 0x90 && b === 0)) release(a, 'midi');
    else if (type === 0xb0 && a === 64) ev.emit('pedal', b >= 64);
  }

  // Luces por MIDI (teclados con teclas iluminadas)
  const litOut = new Set();
  function lightKeys(set) {
    if (!midi.access || !midi.outId) return;
    const out = midi.access.outputs.get(midi.outId);
    if (!out) return;
    const ch = midi.outChannel & 0x0f;
    litOut.forEach((m) => { if (!set.has(m)) { out.send([0x80 | ch, m, 0]); litOut.delete(m); } });
    set.forEach((m) => { if (!litOut.has(m)) { out.send([0x90 | ch, m, 1]); litOut.add(m); } });
  }
  function clearLights() { lightKeys(new Set()); }

  /* ---------------- Teclado del ordenador ---------------- */
  const KEYMAP = {
    KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
    KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17, BracketRight: 18, Backslash: 19,
  };
  const kb = { octave: 4, enabled: true, down: new Map() };
  function kbBase() { return (kb.octave + 1) * 12; }
  function onKeyDown(e) {
    if (!kb.enabled || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return;
    if (e.code === 'KeyZ') { kb.octave = Math.max(1, kb.octave - 1); U.toast('Octava del teclado: ' + kb.octave); return; }
    if (e.code === 'KeyX') { kb.octave = Math.min(7, kb.octave + 1); U.toast('Octava del teclado: ' + kb.octave); return; }
    if (e.code in KEYMAP) {
      e.preventDefault();
      const m = kbBase() + KEYMAP[e.code];
      kb.down.set(e.code, m);
      press(m, 0.8, 'kbd');
    }
  }
  function onKeyUp(e) {
    const m = kb.down.get(e.code);
    if (m != null) { kb.down.delete(e.code); release(m, 'kbd'); }
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => { kb.down.forEach((m) => release(m, 'kbd')); kb.down.clear(); });

  /* ---------------- Micrófono ---------------- */
  const mic = {
    enabled: false, stream: null, analyser: null, src: null, freqData: null, timeData: null,
    sensitivity: 0.5, ignoreOctave: true, level: 0, detected: [], error: null, timer: null,
    state: {}, prevSpec: null, lastOnset: 0, suppress: () => false,
  };

  async function enableMic() {
    const ctx = PL.audio.init();
    // Hay que reanudar el audio dentro del toque del usuario (iPhone/Android lo bloquean si no)
    try { ctx.resume(); } catch (e) { /* */ }
    try {
      mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      mic.error = 'No se pudo acceder al micrófono: ' + (e.message || e.name);
      return false;
    }
    await PL.audio.resume();
    mic.src = ctx.createMediaStreamSource(mic.stream);
    mic.analyser = ctx.createAnalyser();
    mic.analyser.fftSize = 8192;
    mic.analyser.smoothingTimeConstant = 0.0;
    mic.src.connect(mic.analyser);
    mic.freqData = new Float32Array(mic.analyser.frequencyBinCount);
    mic.timeData = new Float32Array(mic.analyser.fftSize);
    mic.enabled = true;
    mic.state = {};
    mic.timer = setInterval(micTick, 25);
    return true;
  }

  function disableMic() {
    clearInterval(mic.timer);
    if (mic.stream) mic.stream.getTracks().forEach((t) => t.stop());
    Object.keys(mic.state).forEach((m) => { if (mic.state[m].on) release(+m, 'mic'); });
    mic.state = {}; mic.enabled = false; mic.stream = null;
  }

  const LOW = 36, HIGH = 96; // Do2 .. Do7
  function micTick() {
    const an = mic.analyser;
    if (!an) return;
    an.getFloatTimeDomainData(mic.timeData);
    let rms = 0;
    for (let i = 0; i < mic.timeData.length; i += 2) rms += mic.timeData[i] * mic.timeData[i];
    rms = Math.sqrt(rms / (mic.timeData.length / 2));
    mic.level = rms;
    an.getFloatFrequencyData(mic.freqData);
    const sr = PL.audio.ctx.sampleRate;
    const bw = sr / an.fftSize;
    const n = mic.freqData.length;
    const spec = new Float32Array(n);
    for (let i = 0; i < n; i++) spec[i] = Math.pow(10, mic.freqData[i] / 20);

    // Flujo espectral para detectar ataques (notas repetidas)
    let flux = 0, energy = 0;
    const maxBin = Math.min(n, Math.floor(4000 / bw));
    if (mic.prevSpec) {
      for (let i = 2; i < maxBin; i++) { const dd = spec[i] - mic.prevSpec[i]; if (dd > 0) flux += dd; energy += spec[i]; }
    }
    mic.hist = mic.hist || [];
    const prevSpec = mic.hist.length >= 3 ? mic.hist[mic.hist.length - 3] : mic.prevSpec;
    mic.hist.push(spec); if (mic.hist.length > 4) mic.hist.shift();
    mic.prevSpec = spec;
    const fundMag = (m, sp) => { const i = Math.round(U.freq(m) / bw); return sp && i > 0 && i + 1 < n ? Math.max(sp[i - 1], sp[i], sp[i + 1]) : 0; };
    const now = performance.now();
    const onset = energy > 0 && flux / (energy + 1e-9) > 0.35 && energy > (mic.prevEnergy || 0) * 1.4 && now - mic.lastOnset > 90;
    mic.prevEnergy = energy;
    if (onset) mic.lastOnset = now;

    // Puerta de ruido según sensibilidad
    const gate = 0.0005 + (1 - mic.sensitivity) * 0.006;
    let found = [];
    if (rms > gate) {
      // Suelo de ruido aproximado
      let floor = 0, cnt = 0;
      for (let i = Math.floor(60 / bw); i < maxBin; i++) { floor += spec[i]; cnt++; }
      floor = floor / Math.max(1, cnt);
      const peakAt = (f, sp) => {
        const i0 = Math.round(f / bw);
        if (i0 + 1 >= n || i0 < 1) return 0;
        return Math.max(sp[i0 - 1], sp[i0], sp[i0 + 1]);
      };
      const W = [1, 0.75, 0.6, 0.5, 0.42, 0.36];
      const salOn = (m, sp) => {
        const f0 = U.freq(m); let s = 0;
        for (let h = 1; h <= 6; h++) { const f = f0 * h; if (f > 5000) break; s += W[h - 1] * peakAt(f, sp); }
        // Penaliza candidatos sin fundamental (suelen ser la octava grave de otra nota)
        const fund = peakAt(f0, sp), up = Math.max(peakAt(f0 * 2, sp), peakAt(f0 * 3, sp));
        if (fund < up * 0.15) s *= 0.35;
        return s;
      };
      // Saliencia en el espectro original para exigir máximo local por semitono
      const orig = {};
      for (let m = LOW - 1; m <= HIGH + 1; m++) orig[m] = salOn(m, spec);
      const resid = spec.slice();
      const thr = floor * (14 - mic.sensitivity * 8);
      let firstSal = 0;
      for (let k = 0; k < 4; k++) {
        let best = -1, bs = 0;
        for (let m = LOW; m <= HIGH; m++) {
          if (found.includes(m)) continue;
          if (orig[m] < orig[m - 1] || orig[m] < orig[m + 1]) continue;
          const s = salOn(m, resid);
          if (s > bs) { bs = s; best = m; }
        }
        if (best < 0 || bs < thr) break;
        if (k > 0 && bs < firstSal * 0.3) break;
        const f0 = U.freq(best);
        if (peakAt(f0, resid) < floor * 3 && peakAt(f0 * 2, resid) < floor * 3) break;
        if (k === 0) firstSal = bs;
        found.push(best);
        for (let h = 1; h <= 10; h++) {
          const b = Math.round((f0 * h) / bw);
          for (let j = b - 2; j <= b + 2; j++) if (j > 0 && j < n) resid[j] *= 0.12;
        }
      }
    }
    found = found.filter((m) => !mic.suppress(m));
    mic.detected = found;

    // Histéresis por nota
    const st = mic.state;
    for (let m = LOW; m <= HIGH; m++) {
      const s = st[m] || (st[m] = { on: false, hits: 0, miss: 0, t: 0 });
      if (found.includes(m)) {
        s.hits++; s.miss = 0;
        if (!s.on && s.hits >= 3) { s.on = true; s.t = now; press(m, 0.8, 'mic'); }
        else if (s.on && now - s.t > 140 && fundMag(m, spec) > fundMag(m, prevSpec) * 1.6) { release(m, 'mic'); s.t = now; press(m, 0.8, 'mic'); }
      } else {
        s.hits = 0; s.miss++;
        if (s.on && s.miss >= 4) { s.on = false; release(m, 'mic'); }
      }
    }
    ev.emit('miclevel', rms, found);
  }

  return {
    on: ev.on.bind(ev), press, release, held,
    midi, enableMIDI, lightKeys, clearLights,
    kb, mic, enableMic, disableMic,
  };
})();
