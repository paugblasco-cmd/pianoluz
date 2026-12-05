/* Motor de práctica + dibujo de la cascada de notas, barra LED y teclado */
PL.player = (() => {
  const U = PL.util, A = PL.audio, I = PL.input;
  const ev = U.emitter();

  const COLORS = {
    R: { a: '#6aa2ff', b: '#3d63f0', glow: 'rgba(90,140,255,', key: '#5b8cff' },
    L: { a: '#ffb36b', b: '#ff7a2f', glow: 'rgba(255,140,60,', key: '#ff9447' },
  };

  const S = {
    song: null, notes: [], userNotes: [], chords: [], ci: 0, autoIdx: 0, beatIdx: 0, missIdx: 0,
    t: 0, playing: false, speed: 1, mode: 'wait', hands: { L: true, R: true },
    loop: { on: false, a: 0, b: 0 }, loops: 0, finished: false,
    stats: null, lead: 2, waiting: null, waitSince: 0,
    lo: 48, hi: 84, keys: {}, whiteCount: 0,
    flashes: new Map(), particles: [], sounding: new Map(), lastFrame: 0, raf: 0,
  };
  let cfg = {
    noteNames: 'es', keyLabels: 'c', led: true, accomp: true, metronome: false,
    look: 3, fullKeyboard: false, armWin: 0.6, rhythmWin: 0.17, ledLook: 1.4,
  };

  let canvas = null, g = null, W = 0, H = 0, dpr = 1;
  let geo = { hitY: 0, kbTop: 0, kh: 0, ledY: 0, ledH: 0 };

  /* ---------------- Carga y estado ---------------- */
  function load(song, opts = {}) {
    S.song = song;
    S.notes = song.notes.map((n, i) => ({ i, midi: n.midi, start: n.start, dur: n.dur, vel: n.vel || 0.75, hand: n.hand || (n.midi < 60 ? 'L' : 'R'), state: 0, user: false }));
    Object.assign(S, { speed: opts.speed || 1, mode: opts.mode || 'wait' });
    S.hands = Object.assign({ L: true, R: true }, opts.hands || {});
    S.loop = Object.assign({ on: false, a: 0, b: song.duration }, opts.loop || {});
    computeRange();
    layout();
    prepare();
    reset();
  }

  function prepare() {
    S.notes.forEach((n) => { n.user = S.mode !== 'listen' && !!S.hands[n.hand]; });
    S.userNotes = S.notes.filter((n) => n.user);
    // Acordes: notas de las manos elegidas que empiezan casi a la vez
    S.chords = [];
    let cur = null;
    S.userNotes.forEach((n) => {
      if (cur && n.start - cur.start < 0.035) cur.notes.push(n);
      else { cur = { start: n.start, notes: [n], hit: new Set() }; S.chords.push(cur); }
    });
  }

  function rangeStart() { return S.loop.on ? S.loop.a : 0; }
  function rangeEnd() { return S.loop.on ? S.loop.b : S.song.duration; }

  function reset(keepLoops) {
    S.notes.forEach((n) => { n.state = 0; });
    S.chords.forEach((c) => c.hit.clear());
    S.stats = { hit: 0, wrong: 0, miss: 0, perfect: 0, combo: 0, maxCombo: 0, startedAt: performance.now() };
    if (!keepLoops) S.loops = 0;
    S.finished = false;
    S.particles = [];
    seek(rangeStart() - S.lead * S.speed, true);
    emitStats();
  }

  function seek(t, silent) {
    S.t = t;
    A.allOff();
    S.sounding.clear();
    const key = (n) => n.start;
    S.autoIdx = U.lowerBound(S.notes, t - 1e-4, key);
    // En el modo repetición no se exigen las notas previas al inicio del fragmento
    const from = S.loop.on ? Math.max(t, S.loop.a) : t;
    S.ci = U.lowerBound(S.chords, from - 1e-4, (c) => c.start);
    S.missIdx = U.lowerBound(S.userNotes, from - 1e-4, key);
    S.beatIdx = U.lowerBound(S.song.beats || [], t - 1e-4, (b) => b.t);
    // Las notas posteriores vuelven a estar pendientes
    S.notes.forEach((n) => { if (n.start >= t - 1e-4) n.state = 0; });
    S.chords.forEach((c) => { if (c.start >= t - 1e-4) c.hit.clear(); });
    S.waiting = null;
    if (!silent) ev.emit('time', S.t);
  }

  function setPlaying(p) {
    if (p === S.playing) return;
    if (p && S.finished) reset(true);
    S.playing = p;
    if (!p) { A.allOff(); S.sounding.clear(); }
    S.lastFrame = performance.now();
    ev.emit('state', S.playing);
  }

  function setSpeed(s) { S.speed = U.clamp(s, 0.25, 2); ev.emit('speed', S.speed); }
  function setMode(m) { S.mode = m; prepare(); seek(S.t); emitStats(); }
  function setHands(h) { S.hands = Object.assign({}, h); prepare(); seek(S.t); emitStats(); }
  function setLoop(l) {
    S.loop = Object.assign(S.loop, l);
    if (S.loop.on && (S.t < S.loop.a - S.lead * S.speed - 0.01 || S.t > S.loop.b)) seek(S.loop.a - S.lead * S.speed);
    ev.emit('loop', S.loop);
  }
  function setConfig(c) {
    const fullChanged = c.fullKeyboard !== undefined && c.fullKeyboard !== cfg.fullKeyboard;
    Object.assign(cfg, c);
    if (fullChanged && S.song) { computeRange(); layout(); }
  }

  /* ---------------- Bucle principal ---------------- */
  function frame(now) {
    S.raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - S.lastFrame) / 1000);
    S.lastFrame = now;
    if (S.song) {
      if (S.playing) update(dt);
      draw(now);
    }
  }

  function update(dt) {
    let target = S.t + dt * S.speed;
    S.waiting = null;
    if (S.mode === 'wait') {
      const c = S.chords[S.ci];
      if (c && target >= c.start && c.start <= rangeEnd() + 1e-4) {
        target = Math.max(S.t, c.start);
        S.waiting = c;
      }
    }
    crossAuto(target);
    crossBeats(target);
    S.t = target;
    if (S.mode === 'rhythm') checkMisses();
    // Fin del fragmento o de la canción
    if (S.loop.on && S.t >= S.loop.b) {
      S.loops++;
      ev.emit('looped', S.loops);
      seek(S.loop.a - Math.min(1, S.lead) * S.speed);
      S.notes.forEach((n) => { if (n.start >= S.loop.a - 1e-4) n.state = 0; });
    } else if (!S.loop.on && S.t >= S.song.duration + 0.6) {
      finish();
    }
    ev.emit('time', S.t);
  }

  function crossAuto(target) {
    const ns = S.notes;
    while (S.autoIdx < ns.length && ns[S.autoIdx].start <= target) {
      const n = ns[S.autoIdx++];
      if (n.start < S.t - 0.25) continue; // tras un salto
      const auto = S.mode === 'listen' || (!n.user && cfg.accomp);
      if (auto) {
        A.playNote(n.midi, n.dur / S.speed, n.vel * (n.user ? 1 : 0.85));
        S.sounding.set(n.midi, performance.now() + (n.dur / S.speed) * 1000);
      }
    }
  }

  function crossBeats(target) {
    const bs = S.song.beats || [];
    while (S.beatIdx < bs.length && bs[S.beatIdx].t <= target) {
      const b = bs[S.beatIdx++];
      if (cfg.metronome && b.t >= S.t - 0.05) A.click(b.bar);
    }
  }

  function checkMisses() {
    const win = cfg.rhythmWin * S.speed;
    const un = S.userNotes;
    while (S.missIdx < un.length && un[S.missIdx].start + win < S.t) {
      const n = un[S.missIdx++];
      if (n.state === 0 && n.start >= rangeStart() - 1e-4 && n.start <= rangeEnd()) {
        n.state = 2; S.stats.miss++; S.stats.combo = 0; emitStats();
      }
    }
  }

  function finish() {
    S.playing = false;
    S.finished = true;
    A.allOff();
    ev.emit('state', false);
    ev.emit('finish', result());
  }

  function result() {
    const s = S.stats;
    const judged = s.hit + s.wrong + s.miss;
    const acc = judged ? s.hit / judged : 0;
    const total = S.userNotes.filter((n) => n.start >= rangeStart() - 1e-4 && n.start <= rangeEnd()).length;
    const complete = total ? s.hit / total : 0;
    const score = Math.round(acc * Math.min(1, complete + 0.0001) * 100);
    const stars = S.mode === 'listen' ? 0 : score >= 95 ? 3 : score >= 80 ? 2 : score >= 55 ? 1 : 0;
    return { acc, score, stars, total, hit: s.hit, wrong: s.wrong, miss: s.miss, perfect: s.perfect, maxCombo: s.maxCombo, mode: S.mode, seconds: (performance.now() - s.startedAt) / 1000 };
  }

  function emitStats() { ev.emit('stats', S.stats, result()); }

  /* ---------------- Evaluación de lo que toca el usuario ---------------- */
  function match(played, target, source) {
    if (played === target) return true;
    return source === 'mic' && I.mic.ignoreOctave && ((played - target) % 12 + 12) % 12 === 0;
  }

  function onUserNote(m, vel, source) {
    if (!S.song || !S.playing || S.mode === 'listen') { flash(m, 'free'); return; }
    if (S.mode === 'wait') {
      const c = S.chords[S.ci];
      if (c && c.start - S.t <= cfg.armWin * S.speed) {
        const n = c.notes.find((x) => !c.hit.has(x) && match(m, x.midi, source));
        if (n) {
          c.hit.add(n); n.state = 1;
          good(n, true);
          if (c.hit.size === c.notes.length) { S.ci++; S.waiting = null; }
        } else if (c.notes.some((x) => match(m, x.midi, source))) {
          flash(m, 'free'); // ya acertada (repetición)
        } else bad(m);
      } else flash(m, 'free');
    } else if (S.mode === 'rhythm') {
      const win = cfg.rhythmWin * S.speed;
      let best = null, bd = 1e9;
      const from = U.lowerBound(S.userNotes, S.t - win - 0.001, (n) => n.start);
      for (let i = from; i < S.userNotes.length; i++) {
        const n = S.userNotes[i];
        if (n.start > S.t + win) break;
        if (n.state !== 0 || !match(m, n.midi, source)) continue;
        const d = Math.abs(n.start - S.t);
        if (d < bd) { bd = d; best = n; }
      }
      if (best) { best.state = 1; good(best, bd <= 0.06 * S.speed); } else bad(m);
    }
  }

  function good(n, perfect) {
    S.stats.hit++;
    if (perfect) S.stats.perfect++;
    S.stats.combo++;
    S.stats.maxCombo = Math.max(S.stats.maxCombo, S.stats.combo);
    flash(n.midi, n.hand);
    burst(n.midi, COLORS[n.hand].a);
    emitStats();
  }
  function bad(m) {
    S.stats.wrong++; S.stats.combo = 0;
    flash(m, 'bad');
    emitStats();
  }
  function flash(m, kind) { S.flashes.set(m, { kind, t: performance.now() }); }

  I.on('noteon', (m, vel, src) => onUserNote(m, vel, src));

  /* ---------------- Geometría del teclado ---------------- */
  function computeRange() {
    if (cfg.fullKeyboard || !S.song) { S.lo = 21; S.hi = 108; return; }
    let lo = 127, hi = 0;
    S.song.notes.forEach((n) => { lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi); });
    lo = Math.floor((lo - 2) / 12) * 12; // desde un Do
    hi = Math.ceil((hi + 2) / 12) * 12; // hasta un Do
    while (hi - lo < 24) { lo -= 6; hi += 6; lo = Math.floor(lo / 12) * 12; hi = Math.ceil(hi / 12) * 12; }
    S.lo = Math.max(21, lo); S.hi = Math.min(108, hi);
  }

  function layout() {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let whites = 0;
    for (let m = S.lo; m <= S.hi; m++) if (!U.isBlack(m)) whites++;
    S.whiteCount = whites;
    const ww = W / whites;
    const kh = U.clamp(Math.min(H * 0.24, ww * 6.2), 56, 200);
    const ledH = cfg.led ? U.clamp(ww * 0.55, 8, 16) : 0;
    geo = { kh, kbTop: H - kh, ledH, ledY: H - kh - ledH - 3, hitY: H - kh - (ledH ? ledH + 6 : 0), ww };
    S.keys = {};
    let wi = 0;
    for (let m = S.lo; m <= S.hi; m++) {
      if (!U.isBlack(m)) { S.keys[m] = { x: wi * ww, w: ww, black: false }; wi++; }
    }
    const bw = ww * 0.6;
    const off = { 1: -0.12, 3: 0.12, 6: -0.15, 8: 0, 10: 0.15 };
    for (let m = S.lo; m <= S.hi; m++) {
      if (U.isBlack(m)) {
        const prev = S.keys[m - 1];
        if (!prev) continue;
        S.keys[m] = { x: prev.x + ww - bw / 2 + off[m % 12] * bw, w: bw, black: true };
      }
    }
  }

  function keyAt(x, y) {
    if (y < geo.kbTop) return null;
    const blackH = geo.kh * 0.62;
    if (y < geo.kbTop + blackH) {
      for (let m = S.lo; m <= S.hi; m++) { const k = S.keys[m]; if (k && k.black && x >= k.x && x <= k.x + k.w) return m; }
    }
    for (let m = S.lo; m <= S.hi; m++) { const k = S.keys[m]; if (k && !k.black && x >= k.x && x < k.x + k.w) return m; }
    return null;
  }

  /* ---------------- Dibujo ---------------- */
  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  function burst(m, color) {
    const k = S.keys[m]; if (!k) return;
    for (let i = 0; i < 14; i++) {
      S.particles.push({ x: k.x + k.w / 2, y: geo.hitY, vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 260 - 60, life: 1, color });
    }
  }

  function draw(now) {
    const { hitY, kbTop, kh } = geo;
    const look = cfg.look * S.speed;
    const pps = hitY / look;
    // Fondo
    const bg = g.createLinearGradient(0, 0, 0, hitY);
    bg.addColorStop(0, '#0b0b1a'); bg.addColorStop(1, '#171433');
    g.fillStyle = bg; g.fillRect(0, 0, W, kbTop);

    // Líneas guía en cada Do y Fa
    for (let m = S.lo; m <= S.hi; m++) {
      const pc = m % 12;
      if (pc === 0 || pc === 5) {
        const k = S.keys[m];
        g.fillStyle = pc === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.04)';
        g.fillRect(Math.round(k.x), 0, 1, hitY);
      }
    }
    // Líneas de compás
    const bs = S.song.beats || [];
    let bi = U.lowerBound(bs, S.t, (b) => b.t);
    for (; bi < bs.length && bs[bi].t <= S.t + look; bi++) {
      const y = hitY - (bs[bi].t - S.t) * pps;
      g.fillStyle = bs[bi].bar ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.035)';
      g.fillRect(0, Math.round(y), W, 1);
    }
    // Zona del bucle
    if (S.loop.on) {
      const yb = hitY - (S.loop.b - S.t) * pps;
      if (yb > 0 && yb < hitY) { g.fillStyle = 'rgba(255,80,140,0.6)'; g.fillRect(0, yb, W, 2); }
    }

    // Notas que caen
    const ns = S.notes;
    const nowLit = new Map(); // midi -> hand (sonando ahora)
    let i0 = U.lowerBound(ns, S.t - 12, (n) => n.start);
    const pulse = 0.5 + 0.5 * Math.sin(now / 140);
    const showNames = cfg.noteNames !== 'none';
    g.font = '600 ' + Math.max(9, Math.min(13, geo.ww * 0.42)) + 'px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'bottom';
    for (let i = i0; i < ns.length; i++) {
      const n = ns[i];
      if (n.start > S.t + look) break;
      const end = n.start + n.dur;
      if (end < S.t - 0.05) continue;
      const k = S.keys[n.midi]; if (!k) continue;
      const yBottom = hitY - (n.start - S.t) * pps;
      const yTop = hitY - (end - S.t) * pps;
      const h = Math.max(4, yBottom - yTop);
      const pad = k.black ? 0.5 : 1.5;
      const x = k.x + pad, w = k.w - pad * 2;
      const col = COLORS[n.hand];
      const active = n.start <= S.t + 0.001 && end > S.t;
      if (active && (n.state === 1 || !n.user || S.mode === 'listen')) nowLit.set(n.midi, n.hand);
      let alpha = 1;
      if (S.mode !== 'listen' && !n.user) alpha = 0.32;
      g.globalAlpha = alpha;
      const grad = g.createLinearGradient(x, yTop, x + w, yBottom);
      if (n.state === 2) { grad.addColorStop(0, '#ff6b7a'); grad.addColorStop(1, '#b8233a'); }
      else { grad.addColorStop(0, col.a); grad.addColorStop(1, col.b); }
      const waitingNote = S.waiting && S.waiting.notes.includes(n) && n.state === 0;
      if (n.state === 1 || waitingNote) { g.shadowColor = col.glow + (waitingNote ? 0.5 + pulse * 0.5 : 0.9) + ')'; g.shadowBlur = 16; }
      g.fillStyle = grad;
      rr(x, Math.min(yTop, yBottom - 4), w, h, Math.min(6, w / 3));
      g.fill();
      g.shadowBlur = 0;
      if (n.state === 1) { g.fillStyle = 'rgba(255,255,255,0.25)'; g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.stroke();
      if (showNames && w > 13 && h > 16) {
        g.fillStyle = 'rgba(255,255,255,0.95)';
        const label = U.noteName(n.midi, cfg.noteNames, false);
        const fs = Math.max(8, Math.min(12, w * 0.42));
        g.font = '700 ' + fs + 'px system-ui, sans-serif';
        g.fillText(label.length > 3 && w < 26 ? label.replace('#', '♯').slice(0, 4) : label, x + w / 2, yBottom - 3);
      }
      g.globalAlpha = 1;
    }

    // Línea de impacto
    const lg = g.createLinearGradient(0, hitY - 6, 0, hitY + 2);
    lg.addColorStop(0, 'rgba(255,90,170,0)'); lg.addColorStop(1, 'rgba(255,90,170,0.75)');
    g.fillStyle = lg; g.fillRect(0, hitY - 6, W, 8);

    // Partículas
    const dt = 1 / 60;
    S.particles = S.particles.filter((p) => p.life > 0);
    S.particles.forEach((p) => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; p.life -= dt * 1.6;
      g.globalAlpha = Math.max(0, p.life);
      g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, 2.2, 0, Math.PI * 2); g.fill();
    });
    g.globalAlpha = 1;

    // Qué teclas iluminar (LED y teclado)
    const upcoming = new Map(); // midi -> {hand, closeness}
    const nextChord = S.mode === 'wait' ? S.chords[S.ci] : null;
    if (S.mode !== 'listen') {
      const ledLook = cfg.ledLook * S.speed;
      let j = U.lowerBound(S.userNotes, S.t - 0.2, (n) => n.start);
      for (; j < S.userNotes.length; j++) {
        const n = S.userNotes[j];
        if (n.start > S.t + ledLook) break;
        if (n.state !== 0) continue;
        const d = n.start - S.t;
        const c = U.clamp(1 - d / ledLook, 0, 1);
        const prev = upcoming.get(n.midi);
        if (!prev || prev.c < c) upcoming.set(n.midi, { hand: n.hand, c, now: d <= 0.02 });
      }
      if (nextChord) nextChord.notes.forEach((n) => { if (n.state === 0) upcoming.set(n.midi, { hand: n.hand, c: 1, now: true }); });
    } else {
      nowLit.forEach((hand, m) => upcoming.set(m, { hand, c: 1, now: true }));
    }

    // Barra LED (estilo barra de luces sobre las teclas)
    if (cfg.led) {
      g.fillStyle = '#05050b'; g.fillRect(0, geo.ledY - 2, W, geo.ledH + 4);
      for (let m = S.lo; m <= S.hi; m++) {
        const k = S.keys[m]; if (!k) continue;
        const cx = k.x + k.w / 2, cy = geo.ledY + geo.ledH / 2;
        const r = Math.min(geo.ledH * 0.36, k.w * 0.32);
        const u = upcoming.get(m);
        if (u) {
          let color;
          if (u.now) color = u.hand === 'L' ? `rgba(255,140,50,${0.7 + pulse * 0.3})` : `rgba(80,140,255,${0.7 + pulse * 0.3})`;
          else color = `rgba(255,200,70,${0.25 + u.c * 0.6})`;
          g.shadowColor = color; g.shadowBlur = u.now ? 14 : 8;
          g.fillStyle = color;
        } else { g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.07)'; }
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      }
      g.shadowBlur = 0;
    }
    // Luces por MIDI (teclados iluminados)
    if (I.midi.outId) {
      const set = new Set(); upcoming.forEach((u, m) => { if (u.now || u.c > 0.6) set.add(m); });
      I.lightKeys(set);
    }

    drawKeyboard(now, nowLit, upcoming, pulse);
  }

  function keyFill(m, nowLit, upcoming, pulse, now) {
    const f = S.flashes.get(m);
    const held = I.held.has(m);
    if (held && f) {
      if (f.kind === 'bad') return '#ff4d64';
      if (f.kind === 'R' || f.kind === 'L') return COLORS[f.kind].key;
      return '#c58bff';
    }
    if (held) return '#c58bff';
    if (f && now - f.t < 160) return f.kind === 'bad' ? '#ff4d64' : f.kind === 'free' ? '#c58bff' : COLORS[f.kind].key;
    if (nowLit.has(m)) return COLORS[nowLit.get(m)].key;
    const u = upcoming.get(m);
    if (u && u.now) return u.hand === 'L' ? `rgba(255,150,70,${0.35 + pulse * 0.35})` : `rgba(90,140,255,${0.35 + pulse * 0.35})`;
    return null;
  }

  function drawKeyboard(now, nowLit, upcoming, pulse) {
    const { kbTop, kh } = geo;
    g.fillStyle = '#111'; g.fillRect(0, kbTop - 2, W, kh + 2);
    // Teclas blancas
    for (let m = S.lo; m <= S.hi; m++) {
      const k = S.keys[m]; if (!k || k.black) continue;
      const fill = keyFill(m, nowLit, upcoming, pulse, now);
      const grad = g.createLinearGradient(0, kbTop, 0, kbTop + kh);
      grad.addColorStop(0, '#e9e9ef'); grad.addColorStop(1, '#ffffff');
      g.fillStyle = grad;
      rr(k.x + 0.5, kbTop, k.w - 1, kh - 1, 4); g.fill();
      if (fill) { g.fillStyle = fill; rr(k.x + 0.5, kbTop, k.w - 1, kh - 1, 4); g.fill(); }
      const showLabel = cfg.keyLabels === 'all' || (cfg.keyLabels === 'c' && m % 12 === 0);
      if (showLabel && cfg.noteNames !== 'none') {
        g.fillStyle = fill ? '#fff' : '#8b8b9a';
        g.font = '600 ' + Math.max(8, Math.min(12, k.w * 0.38)) + 'px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'bottom';
        const label = cfg.keyLabels === 'all' ? U.noteName(m, cfg.noteNames, m % 12 === 0) : U.noteName(m, cfg.noteNames, true);
        g.fillText(label, k.x + k.w / 2, kbTop + kh - 5);
      }
    }
    // Teclas negras
    const bh = kh * 0.62;
    for (let m = S.lo; m <= S.hi; m++) {
      const k = S.keys[m]; if (!k || !k.black) continue;
      const fill = keyFill(m, nowLit, upcoming, pulse, now);
      const grad = g.createLinearGradient(0, kbTop, 0, kbTop + bh);
      grad.addColorStop(0, '#22222a'); grad.addColorStop(1, '#3a3a46');
      g.fillStyle = grad;
      rr(k.x, kbTop - 1, k.w, bh, 3); g.fill();
      if (fill) { g.fillStyle = fill; rr(k.x, kbTop - 1, k.w, bh, 3); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(k.x + 2, kbTop + bh - 6, k.w - 4, 2);
    }
    // Sombra superior
    const sh = g.createLinearGradient(0, kbTop, 0, kbTop + 10);
    sh.addColorStop(0, 'rgba(0,0,0,0.45)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh; g.fillRect(0, kbTop, W, 10);
  }

  /* ---------------- Teclado táctil en pantalla ---------------- */
  const pointers = new Map();
  function bindPointer() {
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      const m = keyAt(e.clientX - r.left, e.clientY - r.top);
      if (m == null) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      PL.audio.resume();
      pointers.set(e.pointerId, m);
      I.press(m, 0.8, 'touch');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      const r = canvas.getBoundingClientRect();
      const m = keyAt(e.clientX - r.left, e.clientY - r.top);
      const old = pointers.get(e.pointerId);
      if (m !== old) {
        if (old != null) I.release(old, 'touch');
        if (m != null) I.press(m, 0.8, 'touch');
        pointers.set(e.pointerId, m);
      }
    });
    const up = (e) => {
      const m = pointers.get(e.pointerId);
      if (m != null) I.release(m, 'touch');
      pointers.delete(e.pointerId);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
  }

  function attach(cv) {
    canvas = cv; g = cv.getContext('2d');
    bindPointer();
    const ro = new ResizeObserver(() => layout());
    ro.observe(cv);
    if (!S.raf) { S.lastFrame = performance.now(); S.raf = requestAnimationFrame(frame); }
  }

  function detach() {
    setPlaying(false);
    I.clearLights();
    S.song = null;
  }

  return {
    attach, detach, load, reset, seek, setPlaying, setSpeed, setMode, setHands, setLoop, setConfig, layout, result,
    on: ev.on.bind(ev), S, get cfg() { return cfg; }, COLORS,
    isSounding: (m) => (S.sounding.get(m) || 0) > performance.now() - 250,
  };
})();
