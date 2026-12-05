/* Motor de audio: piano muestreado (Salamander Grand) con respaldo sintetizado */
PL.audio = (() => {
  const U = PL.util;
  let ctx = null, master = null, comp = null, reverb = null, revGain = null;
  const voices = new Map(); // midi -> [voice]
  const samples = new Map(); // midi base -> AudioBuffer
  let sustain = false;
  const sustained = new Set();
  const state = { mode: 'sampled', volume: 0.8, loaded: 0, total: 0, loading: false, ready: false };
  const ev = U.emitter();

  const SOURCES = [
    (n) => `https://tonejs.github.io/audio/salamander/${n.replace('#', 's')}.mp3`,
    (n) => `https://cdn.jsdelivr.net/gh/Tonejs/audio@master/salamander/${n.replace('#', 's')}.mp3`,
  ];
  // Notas base cada tercera menor: A0, C1, D#1, F#1, A1 ... C8
  const BASES = [];
  for (let m = 21; m <= 108; m += 3) BASES.push(m);

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain();
    master.gain.value = state.volume;
    // Reverb suave generada
    reverb = ctx.createConvolver();
    reverb.buffer = impulse(1.8, 2.6);
    revGain = ctx.createGain(); revGain.gain.value = 0.14;
    master.connect(comp);
    master.connect(reverb); reverb.connect(revGain); revGain.connect(comp);
    comp.connect(ctx.destination);
    if (state.mode === 'sampled') loadSamples();
    return ctx;
  }

  function impulse(sec, decay) {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  async function resume() {
    init();
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch (e) { /* */ } }
  }

  async function fetchSample(m) {
    const name = U.noteName(m, 'en');
    for (const src of SOURCES) {
      try {
        const r = await fetch(src(name), { mode: 'cors' });
        if (!r.ok) continue;
        const ab = await r.arrayBuffer();
        return await new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
      } catch (e) { /* siguiente fuente */ }
    }
    return null;
  }

  async function loadSamples() {
    if (state.loading || state.ready) return;
    state.loading = true; state.total = BASES.length; state.loaded = 0;
    ev.emit('progress', state);
    // Primero las notas centrales para poder empezar antes
    const order = BASES.slice().sort((a, b) => Math.abs(a - 62) - Math.abs(b - 62));
    let fails = 0;
    const queue = order.slice();
    const worker = async () => {
      while (queue.length) {
        const m = queue.shift();
        const buf = await fetchSample(m);
        if (buf) samples.set(m, buf); else fails++;
        state.loaded++;
        ev.emit('progress', state);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    state.loading = false;
    state.ready = samples.size > 0;
    state.failed = fails === BASES.length;
    ev.emit('progress', state);
  }

  function nearestSample(m) {
    let best = null, bd = 99;
    samples.forEach((buf, base) => { const d = Math.abs(base - m); if (d < bd) { bd = d; best = base; } });
    return best == null || bd > 6 ? null : { base: best, buf: samples.get(best) };
  }

  function sampledVoice(m, vel, when) {
    const s = nearestSample(m);
    if (!s) return null;
    const src = ctx.createBufferSource();
    src.buffer = s.buf;
    src.playbackRate.value = Math.pow(2, (m - s.base) / 12);
    const g = ctx.createGain();
    const v = Math.pow(vel, 1.6) * 1.1;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(v, when + 0.004);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800 + vel * 9000;
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start(when);
    return {
      stop(t, rel = 0.28) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.setTargetAtTime(0, t, rel / 3);
        src.stop(t + rel * 2.5);
      },
      src,
    };
  }

  function synthVoice(m, vel, when) {
    const f = U.freq(m);
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const cut = Math.min(16000, f * (6 + vel * 10));
    lp.frequency.setValueAtTime(cut, when);
    lp.frequency.setTargetAtTime(f * 2.5, when + 0.02, 0.4);
    const oscs = [];
    [[1, 'triangle', 0.6], [2, 'sine', 0.25], [3, 'sine', 0.1], [4.01, 'sine', 0.05]].forEach(([mul, type, amp]) => {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = f * mul;
      o.detune.value = (Math.random() - 0.5) * 4;
      const og = ctx.createGain(); og.gain.value = amp;
      o.connect(og); og.connect(lp);
      o.start(when);
      oscs.push(o);
    });
    lp.connect(g); g.connect(master);
    const peak = Math.pow(vel, 1.5) * 0.5;
    const tau = U.clamp(1.6 - (m - 21) / 70, 0.25, 1.6);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.005);
    g.gain.setTargetAtTime(peak * 0.25, when + 0.01, tau * 0.35);
    g.gain.setTargetAtTime(0.0001, when + 0.4, tau * 1.6);
    return {
      stop(t, rel = 0.2) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.setTargetAtTime(0, t, rel / 3);
        oscs.forEach((o) => o.stop(t + rel * 3));
      },
    };
  }

  function noteOn(m, vel = 0.8, when = 0) {
    if (!ctx) init();
    if (ctx.state !== 'running') ctx.resume();
    const t = Math.max(ctx.currentTime, when || 0);
    let v = null;
    if (state.mode === 'sampled') v = sampledVoice(m, vel, t);
    if (!v) v = synthVoice(m, vel, t);
    v.start = t;
    const arr = voices.get(m) || [];
    // Si se repite una nota muy sonora, apagamos la anterior
    arr.forEach((old) => old.stop(t, 0.06));
    voices.set(m, [v]);
    sustained.delete(m);
    return v;
  }

  function noteOff(m, when = 0) {
    if (!ctx) return;
    if (sustain) { sustained.add(m); return; }
    const t = Math.max(ctx.currentTime, when || 0);
    const arr = voices.get(m);
    if (arr) { arr.forEach((v) => v.stop(Math.max(t, v.start + 0.04))); voices.delete(m); }
  }

  function playNote(m, dur, vel = 0.75) {
    if (!ctx) init();
    const v = noteOn(m, vel);
    const off = ctx.currentTime + Math.max(0.08, dur);
    setTimeout(() => {
      const arr = voices.get(m);
      if (arr && arr[0] === v) { v.stop(ctx.currentTime); voices.delete(m); }
    }, Math.max(80, dur * 1000));
    return off;
  }

  function setSustain(on) {
    sustain = on;
    if (!on) { sustained.forEach((m) => noteOff(m)); sustained.clear(); }
  }

  function allOff() {
    if (!ctx) return;
    voices.forEach((arr) => arr.forEach((v) => v.stop(ctx.currentTime, 0.08)));
    voices.clear(); sustained.clear();
  }

  function click(accent) {
    if (!ctx) init();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = accent ? 1600 : 1100;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(accent ? 0.35 : 0.22, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g); g.connect(comp);
    o.start(t); o.stop(t + 0.08);
  }

  function setVolume(v) { state.volume = v; if (master) master.gain.value = v; }
  function setMode(mode) { state.mode = mode; if (ctx && mode === 'sampled') loadSamples(); }

  return {
    init, resume, noteOn, noteOff, playNote, allOff, click, setSustain, setVolume, setMode, loadSamples,
    state, on: ev.on.bind(ev), get ctx() { return ctx; },
  };
})();
