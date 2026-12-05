/* Aplicación: biblioteca, ajustes, pantalla de práctica y resultados */
(() => {
  const U = PL.util, A = PL.audio, I = PL.input, P = PL.player, M = PL.midi, SONGS = PL.songs;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------------- Ajustes persistentes ---------------- */
  const DEFAULTS = {
    noteNames: 'es', keyLabels: 'c', led: true, accomp: true, metronome: false, look: 3, fullKeyboard: false,
    soundMode: 'sampled', volume: 0.8, soundMidi: false, kbd: true, micSens: 0.5, micOct: true,
    lightOut: '', lightCh: 0, autoMidi: false, autoMic: false,
  };
  const set = Object.assign({}, DEFAULTS, U.store.get('settings', {}));
  const saveSet = () => U.store.set('settings', set);
  const progress = U.store.get('progress', {});
  let favs = new Set(U.store.get('favs', []));
  let mySongs = U.store.get('mysongs', []);
  const songPrefs = U.store.get('songprefs', {});

  function applySettings() {
    P.setConfig({ noteNames: set.noteNames, keyLabels: set.keyLabels, led: set.led, accomp: set.accomp, metronome: set.metronome, look: set.look, fullKeyboard: set.fullKeyboard });
    A.setVolume(set.volume);
    A.state.mode = set.soundMode;
    I.kb.enabled = set.kbd;
    I.mic.sensitivity = set.micSens;
    I.mic.ignoreOctave = set.micOct;
    I.midi.outId = set.lightOut || null;
    I.midi.outChannel = set.lightCh;
    P.layout();
  }

  /* ---------------- Cielo estrellado de fondo ---------------- */
  (function sky() {
    const c = $('#sky'), g = c.getContext('2d');
    let stars = [];
    function size() {
      c.width = innerWidth; c.height = innerHeight;
      stars = Array.from({ length: Math.round((innerWidth * innerHeight) / 9000) }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, r: Math.random() * 1.3 + 0.2, p: Math.random() * 6 }));
    }
    size(); addEventListener('resize', size);
    (function loop(t) {
      if (document.querySelector('#library.active') || document.querySelector('.modal.open')) {
        g.clearRect(0, 0, c.width, c.height);
        const grd = g.createRadialGradient(c.width * 0.8, -50, 10, c.width * 0.8, 0, c.width);
        grd.addColorStop(0, 'rgba(163,61,255,0.25)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.fillRect(0, 0, c.width, c.height);
        stars.forEach((s) => { g.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t / 1400 + s.p)); g.fillStyle = '#fff'; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7); g.fill(); });
        g.globalAlpha = 1;
      }
      requestAnimationFrame(loop);
    })(0);
  })();

  /* ---------------- Racha de días ---------------- */
  const today = () => new Date().toLocaleDateString('sv-SE');
  function streakInfo() {
    const s = U.store.get('streak', { last: null, count: 0 });
    if (s.last) {
      const diff = Math.round((new Date(today()) - new Date(s.last)) / 864e5);
      if (diff > 1) s.count = 0;
    }
    return s;
  }
  function bumpStreak() {
    const s = streakInfo();
    if (s.last === today()) return;
    const diff = s.last ? Math.round((new Date(today()) - new Date(s.last)) / 864e5) : 99;
    s.count = diff === 1 ? s.count + 1 : 1;
    s.last = today();
    U.store.set('streak', s);
    renderStreak();
  }
  function renderStreak() { $('#streak b').textContent = streakInfo().count; }

  /* ---------------- Biblioteca ---------------- */
  const lib = { tab: 'songs', cat: 'Todas', level: 0, q: '', favOnly: false };
  const CATS = ['Todas', 'Clásica', 'Infantil', 'Navidad', 'Tradicional', 'Ejercicios'];
  const LEVELS = [[0, 'Todos'], [1, '★1 Novato'], [2, '★2 Principiante'], [3, '★3 Intermedio']];

  function renderChips() {
    $('#catChips').innerHTML = CATS.map((c) => `<button class="chip ${lib.cat === c ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('');
    $('#levelChips').innerHTML = LEVELS.map(([v, l]) => `<button class="chip lv${v} ${lib.level === v ? 'on' : ''}" data-lv="${v}">${l}</button>`).join('');
    $('#catChips').style.display = lib.tab === 'songs' ? '' : 'none';
    $('#levelChips').style.display = lib.tab === 'songs' ? '' : 'none';
  }

  function cover(item) {
    const h = U.hashColor(item.title);
    const init = item.title.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    return `<div class="cover" style="background:linear-gradient(135deg,hsl(${h},80%,62%),hsl(${(h + 60) % 360},75%,45%))">${U.esc(init || '♪')}</div>`;
  }

  function starsStr(n) { return n ? '★'.repeat(n) + '☆'.repeat(3 - n) : ''; }

  function renderList() {
    const q = lib.q.trim().toLowerCase();
    const items = lib.tab === 'songs' ? SONGS.list : mySongs.map((s) => ({ id: s.id, title: s.title, composer: s.composer || 'Importado', level: 0, cat: 'Mis canciones' }));
    let list = items.filter((s) => (!q || (s.title + ' ' + s.composer).toLowerCase().includes(q))
      && (lib.tab !== 'songs' || lib.cat === 'Todas' || s.cat === lib.cat)
      && (lib.tab !== 'songs' || !lib.level || s.level === lib.level)
      && (!lib.favOnly || favs.has(s.id)));
    const el = $('#songList');
    $('#importCard').style.display = lib.tab === 'mine' ? '' : 'none';
    if (!list.length) {
      el.innerHTML = `<div class="empty">${lib.tab === 'mine' ? 'Todavía no has importado canciones.<br>Pulsa «Importar canción» y elige un archivo MIDI.' : 'No hay canciones con esos filtros.'}</div>`;
      return;
    }
    let html = '';
    let lastCat = null;
    const grouped = lib.tab === 'songs' && lib.cat === 'Todas' && !q;
    list.forEach((s) => {
      if (grouped && s.cat !== lastCat) { html += `<div class="cat-title">${U.esc(s.cat)}</div>`; lastCat = s.cat; }
      const pr = progress[s.id];
      html += `<div class="song" role="button" tabindex="0" data-id="${s.id}">
        ${cover(s)}
        <div class="info"><div class="t">${U.esc(s.title)}</div><div class="c">${U.esc(s.composer)}</div>${pr && pr.stars ? `<div class="best">${starsStr(pr.stars)}</div>` : ''}</div>
        ${s.level ? `<span class="lv l${s.level}">★${s.level}</span>` : ''}
        ${lib.tab === 'mine' ? `<button class="del" data-del="${s.id}" title="Eliminar">🗑</button>` : ''}
        <button class="heart ${favs.has(s.id) ? 'on' : ''}" data-fav="${s.id}" title="Favorita">${favs.has(s.id) ? '♥' : '♡'}</button>
      </div>`;
    });
    el.innerHTML = html;
  }

  $('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    lib.tab = b.dataset.tab;
    $$('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    $('.tabs').dataset.active = lib.tab;
    renderChips(); renderList();
  });
  $('#catChips').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; lib.cat = b.dataset.cat; renderChips(); renderList(); });
  $('#levelChips').addEventListener('click', (e) => { const b = e.target.closest('[data-lv]'); if (!b) return; lib.level = +b.dataset.lv; renderChips(); renderList(); });
  $('#search').addEventListener('input', (e) => { lib.q = e.target.value; renderList(); });
  $('#favFilter').addEventListener('click', (e) => { lib.favOnly = !lib.favOnly; e.currentTarget.classList.toggle('on', lib.favOnly); e.currentTarget.textContent = lib.favOnly ? '♥' : '♡'; renderList(); });
  $('#songList').addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const id = fav.dataset.fav;
      favs.has(id) ? favs.delete(id) : favs.add(id);
      U.store.set('favs', Array.from(favs)); renderList(); return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      const s = mySongs.find((x) => x.id === del.dataset.del);
      if (s) ask(`¿Eliminar «${s.title}» de Mis canciones?`, 'Eliminar').then((ok) => {
        if (!ok) return;
        mySongs = mySongs.filter((x) => x.id !== s.id);
        U.store.set('mysongs', mySongs); renderList();
      });
      return;
    }
    const it = e.target.closest('[data-id]');
    if (it) openPre(it.dataset.id);
  });
  $('#songList').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const it = e.target.closest('[data-id]'); if (it) openPre(it.dataset.id); } });

  /* ---------------- Importar MIDI ---------------- */
  const b64 = {
    enc(buf) { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); },
    dec(str) { const s = atob(str); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; },
  };
  async function importFiles(files) {
    let ok = 0, last = null;
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer();
        const title = f.name.replace(/\.(mid|midi|kar)$/i, '').replace(/[_-]+/g, ' ').trim();
        M.toSong(buf, { title }); // valida
        const item = { id: 'my-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title, composer: 'Importado', data: b64.enc(buf), added: Date.now() };
        mySongs.unshift(item);
        if (!U.store.set('mysongs', mySongs)) { mySongs.shift(); throw new Error('No queda espacio para guardar más canciones'); }
        ok++; last = item;
      } catch (err) {
        U.toast(`«${f.name}»: ${err.message}`, 4000);
      }
    }
    if (ok) {
      U.toast(ok === 1 ? `Añadida «${last.title}» a Mis canciones` : `${ok} canciones añadidas`);
      $('.tabs [data-tab="mine"]').click();
    }
  }
  $('#btnImport').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', (e) => { importFiles(Array.from(e.target.files)); e.target.value = ''; });
  let dragN = 0;
  addEventListener('dragenter', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) { dragN++; document.body.classList.add('dragging'); } });
  addEventListener('dragleave', () => { dragN = Math.max(0, dragN - 1); if (!dragN) document.body.classList.remove('dragging'); });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault(); dragN = 0; document.body.classList.remove('dragging');
    const files = Array.from(e.dataTransfer.files).filter((f) => /\.(mid|midi|kar)$/i.test(f.name));
    if (files.length) importFiles(files); else U.toast('Arrastra un archivo .mid');
  });

  function loadSong(id, handMethod) {
    if (id === 'free') return freeSong();
    if (id.startsWith('my-')) {
      const s = mySongs.find((x) => x.id === id);
      if (!s) return null;
      const song = M.toSong(b64.dec(s.data), { title: s.title, composer: s.composer, handMethod: handMethod || 'auto' });
      song.id = id;
      return song;
    }
    return SONGS.get(id);
  }

  function freeSong() {
    return { id: 'free', title: 'Tocar libre', composer: 'Toca lo que quieras con el teclado, el ratón o tu piano', notes: [36, 60, 84].map((m) => ({ midi: m, start: 99999, dur: 0.1, hand: 'R' })), beats: [], duration: 99999, free: true, level: 0 };
  }

  /* ---------------- Controles reutilizables ---------------- */
  function bindSeg(root, value, onPick) {
    const btns = $$('button', root);
    const mark = (v) => btns.forEach((b) => b.classList.toggle('on', b.dataset.v === String(v)));
    mark(value);
    root.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (!b) return; mark(b.dataset.v); onPick(b.dataset.v); });
    return mark;
  }

  function makeRange2(el, { min = 0, max = 1, a = 0, b = 1, onChange }) {
    el.innerHTML = '<div class="r-track"></div><div class="r-sel"></div><div class="r-th" data-k="a"></div><div class="r-th" data-k="b"></div>';
    const st = { min, max, a, b };
    const sel = $('.r-sel', el), ta = $('[data-k=a]', el), tb = $('[data-k=b]', el);
    const pct = (v) => ((v - st.min) / (st.max - st.min || 1)) * 100;
    function draw() {
      ta.style.left = pct(st.a) + '%'; tb.style.left = pct(st.b) + '%';
      sel.style.left = pct(st.a) + '%'; sel.style.width = pct(st.b) - pct(st.a) + '%';
    }
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      const r = el.getBoundingClientRect();
      const v = st.min + ((e.clientX - r.left) / r.width) * (st.max - st.min);
      drag = e.target.dataset.k || (Math.abs(v - st.a) < Math.abs(v - st.b) ? 'a' : 'b');
      el.setPointerCapture(e.pointerId);
      move(e);
    });
    const move = (e) => {
      if (!drag) return;
      const r = el.getBoundingClientRect();
      let v = st.min + U.clamp((e.clientX - r.left) / r.width, 0, 1) * (st.max - st.min);
      const gap = Math.min(1, (st.max - st.min) / 10);
      if (drag === 'a') st.a = Math.min(v, st.b - gap); else st.b = Math.max(v, st.a + gap);
      draw(); onChange && onChange(st.a, st.b, false);
    };
    el.addEventListener('pointermove', move);
    const end = () => { if (drag) { drag = null; onChange && onChange(st.a, st.b, true); } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    draw();
    return { set(o) { Object.assign(st, o); draw(); }, get: () => ({ a: st.a, b: st.b }) };
  }

  /* ---------------- Antes de tocar ---------------- */
  const pre = { id: null, song: null, hands: 'B', mode: 'wait', speed: 100, a: 0, b: 0, loop: false, handMethod: 'auto' };
  const preRange = makeRange2($('#preRange'), {
    onChange(a, b) { pre.a = a; pre.b = b; $('#preRangeLbl').textContent = `Repetir de ${U.fmtTime(a)} a ${U.fmtTime(b)}`; },
  });
  const markPreHands = bindSeg($('[data-group=preHands]'), pre.hands, (v) => { pre.hands = v; });
  const markPreMode = bindSeg($('[data-group=preMode]'), pre.mode, (v) => { pre.mode = v; });
  const markHandMethod = bindSeg($('[data-group=handMethod]'), 'auto', (v) => {
    pre.handMethod = v; pre.song = loadSong(pre.id, v); U.toast(v === 'split' ? 'Notas graves → izquierda, agudas → derecha' : 'Manos según las pistas del archivo');
  });
  $('#preSpeed').addEventListener('input', (e) => { pre.speed = +e.target.value; $('#preSpeedVal').textContent = pre.speed + '%'; });
  $('#preLoop').addEventListener('change', (e) => { pre.loop = e.target.checked; });

  function openPre(id) {
    let song;
    try { song = loadSong(id, (songPrefs[id] || {}).handMethod); } catch (err) { U.toast('No se pudo abrir: ' + err.message); return; }
    if (!song) return;
    const pr = songPrefs[id] || {};
    Object.assign(pre, { id, song, hands: pr.hands || 'B', mode: pr.mode || 'wait', speed: pr.speed || 100, a: 0, b: song.duration, loop: false, handMethod: pr.handMethod || 'auto' });
    if (pr.a != null && pr.b != null && pr.b <= song.duration + 0.01 && pr.loop) { pre.a = pr.a; pre.b = pr.b; pre.loop = true; }
    $('#preTitle').textContent = song.title;
    $('#preComposer').textContent = song.composer;
    const lv = ['', 'Novato', 'Principiante', 'Intermedio'][song.level || 0];
    const best = progress[id];
    $('#preMeta').innerHTML = `${U.fmtTime(song.duration)} · ${song.notes.length} notas${lv ? ' · ★' + song.level + ' ' + lv : ''}${best ? ` · <span style="color:#ffd34d">${starsStr(best.stars) || '☆☆☆'} ${best.best} pts</span>` : ''}`;
    $('#preCover').outerHTML = cover(song).replace('class="cover"', 'class="cover" id="preCover"');
    markPreHands(pre.hands); markPreMode(pre.mode);
    $('#preSpeed').value = pre.speed; $('#preSpeedVal').textContent = pre.speed + '%';
    preRange.set({ min: 0, max: song.duration, a: pre.a, b: pre.b });
    $('#preRangeLbl').textContent = `Repetir de ${U.fmtTime(pre.a)} a ${U.fmtTime(pre.b)}`;
    $('#preLoop').checked = pre.loop;
    $('#preHandSplit').classList.toggle('hidden', !id.startsWith('my-'));
    markHandMethod(pre.handMethod);
    renderInputStatus();
    openModal('#preModal');
    A.resume();
  }

  $('#preStart').addEventListener('click', () => {
    const whole = pre.a <= 0.05 && pre.b >= pre.song.duration - 0.05;
    songPrefs[pre.id] = { hands: pre.hands, mode: pre.mode, speed: pre.speed, a: pre.a, b: pre.b, loop: pre.loop, handMethod: pre.handMethod };
    U.store.set('songprefs', songPrefs);
    closeModal('#preModal');
    startPlayer(pre.song, {
      hands: pre.hands, mode: pre.mode, speed: pre.speed / 100,
      loop: { on: pre.loop || !whole, a: pre.a, b: pre.b, fragmentOnly: !pre.loop && !whole },
    });
  });

  function renderInputStatus() {
    const parts = [];
    const ins = I.midi.inputs.length;
    if (ins) parts.push(`🎹 <b>${U.esc(I.midi.inputs[0].name)}</b> conectado`);
    else parts.push('🎹 Sin teclado MIDI <button data-act="midi">Conectar</button>');
    parts.push(I.mic.enabled ? '🎤 <b>Micrófono activo</b>' : '🎤 <button data-act="mic">Usar micrófono</button>');
    if (set.kbd) parts.push('⌨️ Teclado del ordenador');
    parts.push('👆 Pantalla');
    const html = 'Cómo tocas: ' + parts.join(' · ');
    $('#preInput').innerHTML = html;
    const icon = ins ? '🎹' : I.mic.enabled ? '🎤' : '👆';
    $('#inputIcon').textContent = icon;
    $('#btnInput').classList.toggle('on', !!ins || I.mic.enabled);
    $('#inputBadge').textContent = ins ? '🎹 MIDI' : I.mic.enabled ? '🎤 Micrófono' : set.kbd ? '⌨️ Teclado / 👆 pantalla' : '👆 Pantalla';
  }
  $('#preInput').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'midi') await connectMIDI(); else await toggleMic(true);
    renderInputStatus();
  });

  /* ---------------- Diálogo de confirmación propio (confirm() no funciona en todas partes) ---------------- */
  function ask(msg, okText = 'Sí, borrar') {
    return new Promise((res) => {
      $('#askMsg').textContent = msg;
      $('#askOk').textContent = okText;
      openModal('#askModal');
      const done = (v) => { closeModal('#askModal'); $('#askOk').onclick = $('#askNo').onclick = null; res(v); };
      $('#askOk').onclick = () => done(true);
      $('#askNo').onclick = () => done(false);
    });
  }
  const EMBEDDED = (() => { try { return window.top !== window.self; } catch (e) { return true; } })();

  /* ---------------- Modales ---------------- */
  function openModal(sel) { $(sel).classList.add('open'); }
  function closeModal(sel) { $(sel).classList.remove('open'); }
  $$('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) closeModal('#' + m.id); }));

  /* ---------------- Reproductor ---------------- */
  let cur = null; // { song, opts }
  let wakeLock = null;
  P.attach($('#stage'));

  function show(screen) {
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === screen));
    if (screen === 'player') requestAnimationFrame(() => P.layout());
  }

  const handsObj = (h) => ({ L: h === 'L' || h === 'B', R: h === 'R' || h === 'B' });
  const handsKey = (o) => (o.L && o.R ? 'B' : o.L ? 'L' : 'R');

  function startPlayer(song, opts) {
    cur = { song, opts };
    $('#player').classList.toggle('free', !!song.free);
    show('player');
    P.load(song, { hands: handsObj(opts.hands), mode: song.free ? 'listen' : opts.mode, speed: opts.speed, loop: opts.loop });
    $('#pTitle').textContent = song.title;
    $('#pSub').textContent = song.composer;
    $('#rotateHint').classList.add('on');
    syncPlayerUI();
    renderInputStatus();
    loopUI.set({ min: 0, max: song.duration, a: P.S.loop.a, b: P.S.loop.b });
    updateLoopUI();
    updateTime();
    setCenter(true);
    if (song.free) {
      $('#centerCtrl').classList.add('hide');
      $('#hudMode').textContent = 'Tocar libre';
    }
  }

  function syncPlayerUI() {
    const S = P.S;
    $('#tHandsLbl').textContent = { L: 'Izq.', R: 'Der.', B: 'Ambas' }[handsKey(S.hands)];
    markHands(handsKey(S.hands)); markMode(S.mode);
    $('#tSpeedLbl').textContent = Math.round(S.speed * 100) + '%';
    $('#speedRange').value = Math.round(S.speed * 100);
    $('#speedVal').textContent = Math.round(S.speed * 100) + '%';
    markPresets(String(Math.round(S.speed * 100)));
    $('#optAccomp').checked = set.accomp;
    $('#optMetro').checked = set.metronome;
    $('#optLed').checked = set.led;
    $('#optFull').checked = set.fullKeyboard;
    $('#lookRange').value = set.look;
    markNames(set.noteNames); markLabels(set.keyLabels);
    $('#hudMode').textContent = { wait: '⏸ Modo espera', rhythm: '🎯 A ritmo', listen: '🎧 Escuchar' }[S.mode];
    $('#modeHint').textContent = {
      wait: 'La canción se detiene hasta que tocas las notas correctas.',
      rhythm: 'La canción sigue su tempo; acierta las notas a tiempo.',
      listen: 'Escucha y mira la canción completa.',
    }[S.mode];
    $('#tLoop').classList.toggle('on', S.loop.on);
  }

  function setCenter(paused) {
    if (cur && cur.song.free) return;
    $('#centerCtrl').classList.toggle('hide', !paused);
    $('#pPlay').textContent = paused ? '▶' : '❚❚';
  }

  async function togglePlay(force) {
    if (!cur || cur.song.free) return;
    await A.resume();
    const p = force !== undefined ? force : !P.S.playing;
    closePops();
    P.setPlaying(p);
  }

  P.on('state', async (playing) => {
    setCenter(!playing);
    if (playing) {
      try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* */ }
    } else if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  });

  function updateTime() {
    if (!cur) return;
    const S = P.S, d = S.song.duration;
    const t = U.clamp(S.t, 0, d);
    const pct = (t / (d || 1)) * 100;
    $('#seekFill').style.width = pct + '%';
    $('#seekThumb').style.left = pct + '%';
    $('#pTime').textContent = `${U.fmtTime(t)} / ${U.fmtTime(d)}`;
    // Mensaje de espera
    const w = S.waiting;
    const msg = $('#waitMsg');
    if (w && S.playing) {
      const left = w.notes.filter((n) => n.state === 0).map((n) => U.noteName(n.midi, set.noteNames === 'en' ? 'en' : 'es'));
      msg.textContent = 'Toca: ' + left.join(' + ');
      msg.classList.add('show');
    } else msg.classList.remove('show');
  }
  let lastTimeUI = 0;
  P.on('time', () => { const n = performance.now(); if (n - lastTimeUI > 60) { lastTimeUI = n; updateTime(); } });
  P.on('stats', (s, r) => {
    if (!cur || cur.song.free) return;
    const judged = s.hit + s.wrong + s.miss;
    $('#hudAcc').textContent = P.S.mode === 'listen' ? '🎵 Escuchando' : `✔ ${s.hit}  ✖ ${s.wrong + s.miss}${judged ? ' · ' + Math.round((s.hit / judged) * 100) + '%' : ''}`;
    $('#hudCombo').textContent = s.combo >= 5 ? `🔥 x${s.combo}` : '';
  });
  P.on('looped', (n) => {
    if (cur && cur.opts.loop.fragmentOnly) { P.setPlaying(false); P.S.finished = true; showResults(P.result()); }
    else U.toast(`Repetición ${n + 1}`, 1200);
  });
  P.on('finish', (r) => showResults(r));

  // Barra de progreso
  (function seekBar() {
    const el = $('#seek');
    let drag = false;
    const go = (e) => {
      const r = el.getBoundingClientRect();
      const t = U.clamp((e.clientX - r.left) / r.width, 0, 1) * P.S.song.duration;
      P.seek(t); updateTime();
    };
    el.addEventListener('pointerdown', (e) => { if (!cur || cur.song.free) return; drag = true; el.setPointerCapture(e.pointerId); go(e); });
    el.addEventListener('pointermove', (e) => { if (drag) go(e); });
    el.addEventListener('pointerup', () => { drag = false; });
  })();

  function jump(sec) {
    if (!cur || cur.song.free) return;
    P.seek(U.clamp(P.S.t + sec * P.S.speed, -1, P.S.song.duration));
    updateTime();
  }
  $('#cPlay').addEventListener('click', () => togglePlay(true));
  $('#pPlay').addEventListener('click', () => togglePlay());
  $('#cBack5').addEventListener('click', () => jump(-5));
  $('#cFwd5').addEventListener('click', () => jump(5));
  $('#pStage').addEventListener('click', (e) => {
    // Tocar en la zona de notas pausa/reanuda
    if (!cur || cur.song.free || e.target.id !== 'stage') return;
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientY - r.top < r.height * 0.6 && P.S.playing) togglePlay(false);
  });
  $('#pBack').addEventListener('click', () => leavePlayer());
  $('#rotateHint button').addEventListener('click', (e) => { e.stopPropagation(); $('#rotateHint').classList.remove('on'); });

  function leavePlayer() {
    P.detach(); A.allOff(); closePops();
    cur = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    show('library'); renderList();
  }

  // Paneles
  const pops = { tHands: '#popHands', tLoop: '#popLoop', tSpeed: '#popSpeed', tView: '#popView' };
  function closePops() { $$('.pop').forEach((p) => p.classList.remove('open')); $$('.tool').forEach((t) => t.classList.remove('active')); }
  Object.entries(pops).forEach(([btn, pop]) => {
    $('#' + btn).addEventListener('click', (e) => {
      e.stopPropagation();
      const open = $(pop).classList.contains('open');
      closePops();
      if (!open) { $(pop).classList.add('open'); if (P.S.playing) P.setPlaying(false); }
    });
  });
  $$('.pop').forEach((p) => p.addEventListener('click', (e) => e.stopPropagation()));
  $('#pStage').addEventListener('pointerdown', (e) => { if (!e.target.closest('.pop')) closePops(); });

  const markHands = bindSeg($('#popHands [data-group=hands]'), 'B', (v) => {
    P.setHands(handsObj(v)); cur.opts.hands = v; syncPlayerUI();
  });
  const markMode = bindSeg($('#popHands [data-group=mode]'), 'wait', (v) => { P.setMode(v); cur.opts.mode = v; syncPlayerUI(); });
  $('#optAccomp').addEventListener('change', (e) => { set.accomp = e.target.checked; saveSet(); applySettings(); });

  // Velocidad
  const markPresets = bindSeg($('#speedPresets'), '100', (v) => setSpeedPct(+v));
  function setSpeedPct(v) { P.setSpeed(v / 100); cur && (cur.opts.speed = v / 100); syncPlayerUI(); }
  $('#speedRange').addEventListener('input', (e) => setSpeedPct(+e.target.value));
  $('#optMetro').addEventListener('change', (e) => { set.metronome = e.target.checked; saveSet(); applySettings(); });

  // Vista
  const markNames = bindSeg($('[data-group=noteNames]'), set.noteNames, (v) => { set.noteNames = v; saveSet(); applySettings(); });
  const markLabels = bindSeg($('[data-group=keyLabels]'), set.keyLabels, (v) => { set.keyLabels = v; saveSet(); applySettings(); });
  $('#lookRange').addEventListener('input', (e) => { set.look = +e.target.value; saveSet(); applySettings(); });
  $('#optLed').addEventListener('change', (e) => { set.led = e.target.checked; saveSet(); applySettings(); });
  $('#optFull').addEventListener('change', (e) => { set.fullKeyboard = e.target.checked; saveSet(); applySettings(); });
  $('#tFull').addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        try { await screen.orientation.lock('landscape'); } catch (e) { /* */ }
      } else await document.exitFullscreen();
    } catch (e) { U.toast('Pantalla completa no disponible'); }
  });

  // Repetición (bucle A-B)
  const loopUI = makeRange2($('#loopRange'), {
    onChange(a, b, done) {
      $('#loopLbl').textContent = `Repetir de ${U.fmtTime(a)} a ${U.fmtTime(b)}`;
      if (done && P.S.loop.on) { P.setLoop({ a, b }); cur.opts.loop.fragmentOnly = false; updateLoopUI(); }
    },
  });
  function updateLoopUI() {
    const L = P.S.loop, d = P.S.song ? P.S.song.duration : 1;
    const v = loopUI.get();
    $('#loopLbl').textContent = `Repetir de ${U.fmtTime(v.a)} a ${U.fmtTime(v.b)}`;
    $('#loopToggle').textContent = L.on ? 'Desactivar el modo repetición' : 'Activar el modo repetición';
    $('#tLoop').classList.toggle('on', L.on);
    const sl = $('#seekLoop');
    sl.style.display = L.on ? 'block' : 'none';
    sl.style.left = (L.a / d) * 100 + '%'; sl.style.width = ((L.b - L.a) / d) * 100 + '%';
  }
  $('#loopToggle').addEventListener('click', () => {
    const v = loopUI.get();
    const on = !P.S.loop.on;
    cur.opts.loop = { on, a: v.a, b: v.b, fragmentOnly: false };
    P.setLoop({ on, a: v.a, b: v.b });
    updateLoopUI();
    U.toast(on ? `Repitiendo ${U.fmtTime(v.a)}–${U.fmtTime(v.b)}` : 'Modo repetición desactivado');
  });
  $('#loopA').addEventListener('click', () => { const v = loopUI.get(); loopUI.set({ a: U.clamp(P.S.t, 0, v.b - 0.5) }); const n = loopUI.get(); $('#loopLbl').textContent = `Repetir de ${U.fmtTime(n.a)} a ${U.fmtTime(n.b)}`; if (P.S.loop.on) { P.setLoop(n); updateLoopUI(); } });
  $('#loopB').addEventListener('click', () => { const v = loopUI.get(); loopUI.set({ b: U.clamp(P.S.t, v.a + 0.5, P.S.song.duration) }); const n = loopUI.get(); $('#loopLbl').textContent = `Repetir de ${U.fmtTime(n.a)} a ${U.fmtTime(n.b)}`; if (P.S.loop.on) { P.setLoop(n); updateLoopUI(); } });

  /* ---------------- Resultados ---------------- */
  function showResults(r) {
    if (!cur) return;
    const id = cur.song.id;
    $('#resStars').innerHTML = [1, 2, 3].map((i) => `<span class="${r.stars >= i ? 'on' : ''}">★</span>`).join('');
    $('#resTitle').textContent = r.mode === 'listen' ? 'Fin de la canción' : r.stars === 3 ? '¡Perfecto! 🎉' : r.stars === 2 ? '¡Muy bien! 👏' : r.stars === 1 ? '¡Vas mejorando! 💪' : 'Sigue practicando 🎹';
    $('#resSong').textContent = cur.song.title;
    $('#resScore').textContent = r.mode === 'listen' ? '—' : r.score;
    $('#resAcc').textContent = Math.round(r.acc * 100) + '%';
    $('#resHit').textContent = `${r.hit}/${r.total}`;
    $('#resWrong').textContent = r.wrong + r.miss;
    $('#resCombo').textContent = r.maxCombo;
    let bestTxt = '';
    if (r.mode !== 'listen' && r.hit > 0) {
      const p = progress[id] || { best: 0, stars: 0, plays: 0 };
      p.plays++;
      const isFull = !P.S.loop.on || (P.S.loop.a <= 0.05 && P.S.loop.b >= cur.song.duration - 0.05);
      if (isFull && r.score > p.best) { if (p.best) bestTxt = `🏆 ¡Nuevo récord! (antes ${p.best})`; p.best = r.score; p.stars = Math.max(p.stars, r.stars); }
      else if (p.best) bestTxt = `Tu récord: ${p.best} puntos`;
      p.last = Date.now();
      progress[id] = p;
      U.store.set('progress', progress);
    }
    if (r.mode !== 'listen' && (r.hit >= 8 || r.seconds > 30)) bumpStreak();
    $('#resBest').textContent = bestTxt;
    const tips = [];
    if (r.mode !== 'listen' && r.acc < 0.7) tips.push('Prueba a bajar la velocidad o practica una mano cada vez.');
    if (r.mode === 'wait' && r.stars >= 2) tips.push('¿Te atreves con el modo «A ritmo»?');
    if (P.S.speed < 1 && r.stars === 3) tips.push('¡Sube la velocidad un poco!');
    $('#resTip').textContent = tips[0] || '';
    openModal('#resModal');
  }
  $('#resAgain').addEventListener('click', () => { closeModal('#resModal'); P.reset(); togglePlay(true); });
  $('#resLib').addEventListener('click', () => { closeModal('#resModal'); leavePlayer(); });

  /* ---------------- Ajustes ---------------- */
  async function connectMIDI() {
    const ok = await I.enableMIDI();
    if (!ok) U.toast(EMBEDDED ? 'Esta versión web no puede usar MIDI: abre la app en tu ordenador (index.html) para conectar el teclado.' : (I.midi.error || 'No se pudo activar MIDI'), 5000);
    else {
      set.autoMidi = true; saveSet();
      U.toast(I.midi.inputs.length ? `Conectado: ${I.midi.inputs.map((i) => i.name).join(', ')}` : 'MIDI activo. Conecta tu teclado y se detectará solo.', 3500);
    }
    renderMidi(); renderInputStatus();
  }
  function renderMidi() {
    $('#midiList').innerHTML = I.midi.inputs.length ? I.midi.inputs.map((i) => `<li>${U.esc(i.name)}</li>`).join('') : I.midi.enabled ? '<li style="list-style:none;color:#a7a3c7">Ningún teclado detectado todavía</li>' : '';
    $('#setMidiBtn').textContent = I.midi.enabled ? 'MIDI activado ✓' : 'Conectar teclado MIDI';
    const sel = $('#setLightOut');
    sel.innerHTML = '<option value="">Luces: desactivadas</option>' + I.midi.outputs.map((o) => `<option value="${U.esc(o.id)}" ${o.id === set.lightOut ? 'selected' : ''}>${U.esc(o.name)}</option>`).join('');
  }
  I.on('devices', () => { renderMidi(); renderInputStatus(); });
  $('#setMidiBtn').addEventListener('click', connectMIDI);
  $('#btnInput').addEventListener('click', () => openSettings());
  $('#setSoundMidi').addEventListener('change', (e) => { set.soundMidi = e.target.checked; saveSet(); });
  $('#setLightCh').innerHTML = Array.from({ length: 16 }, (_, i) => `<option value="${i}">Canal ${i + 1}</option>`).join('');
  $('#setLightOut').addEventListener('change', (e) => { set.lightOut = e.target.value; saveSet(); applySettings(); });
  $('#setLightCh').addEventListener('change', (e) => { set.lightCh = +e.target.value; saveSet(); applySettings(); });

  async function toggleMic(on) {
    if (on && !I.mic.enabled) {
      const ok = await I.enableMic();
      if (!ok) { U.toast(EMBEDDED ? 'Esta versión web no puede usar el micrófono: abre la app en tu ordenador (index.html) para usarlo.' : I.mic.error, 5000); return; }
      set.autoMic = true; saveSet();
      U.toast('Micrófono activo: toca una nota en tu piano');
    } else if (!on && I.mic.enabled) { I.disableMic(); set.autoMic = false; saveSet(); }
    $('#setMicBtn').textContent = I.mic.enabled ? 'Desactivar micrófono' : 'Activar micrófono';
    renderInputStatus();
  }
  $('#setMicBtn').addEventListener('click', () => toggleMic(!I.mic.enabled));
  $('#setMicSens').addEventListener('input', (e) => { set.micSens = +e.target.value; saveSet(); applySettings(); });
  $('#setMicOct').addEventListener('change', (e) => { set.micOct = e.target.checked; saveSet(); applySettings(); });
  let lastBadge = 0;
  I.on('miclevel', (rms, found) => {
    // Indicador en vivo en la pantalla de práctica: se ve que el móvil está escuchando
    const now = performance.now();
    if (cur && now - lastBadge > 120) {
      lastBadge = now;
      const bars = '▁▂▃▄▅▆▇'[Math.min(6, Math.floor(rms * 120))];
      $('#inputBadge').textContent = '🎤 ' + bars + ' ' + (found.length ? found.map((m) => U.noteName(m, set.noteNames === 'en' ? 'en' : 'es')).join(' ') : 'escuchando…');
    }
    if (!$('#setModal').classList.contains('open')) return;
    $('#micMeter').style.width = Math.min(100, Math.sqrt(rms) * 400) + '%';
    $('#micNotes').textContent = 'Notas detectadas: ' + (found.length ? found.map((m) => U.noteName(m, set.noteNames === 'en' ? 'en' : 'es')).join(', ') : '—');
  });
  // Evita que el micrófono "oiga" el propio sonido de la app
  I.mic.suppress = (m) => {
    for (const [s, until] of P.S.sounding) {
      if (until < performance.now() - 250) continue;
      const d = m - s;
      if (d === 0 || d === 12 || d === 19 || d === 24 || d === -12) return true;
    }
    return false;
  };

  $('#setKbd').addEventListener('change', (e) => { set.kbd = e.target.checked; saveSet(); applySettings(); renderInputStatus(); });
  const markSound = bindSeg($('[data-group=soundMode]'), set.soundMode, (v) => { set.soundMode = v; saveSet(); A.setMode(v); renderSampleState(); });
  function renderSampleState() {
    const s = A.state;
    $('#sampleState').textContent = set.soundMode === 'synth' ? 'Sonido generado por el navegador (no necesita internet).'
      : s.failed ? 'No se pudo descargar el piano real; se usa el sintetizado.'
        : s.ready && !s.loading ? 'Piano de cola muestreado listo ✓'
          : s.loading ? `Descargando piano real… ${s.loaded}/${s.total}` : 'Se descargará al tocar la primera nota.';
  }
  A.on('progress', renderSampleState);
  $('#setVol').addEventListener('input', (e) => { set.volume = +e.target.value; saveSet(); applySettings(); });
  $('#setReset').addEventListener('click', async () => {
    if (!(await ask('¿Borrar récords, estrellas y racha?'))) return;
    Object.keys(progress).forEach((k) => delete progress[k]);
    U.store.set('progress', {}); U.store.set('streak', { last: null, count: 0 });
    renderStreak(); renderList(); U.toast('Progreso borrado');
  });

  function openSettings() {
    $('#setSoundMidi').checked = set.soundMidi;
    $('#setMicSens').value = set.micSens;
    $('#setMicOct').checked = set.micOct;
    $('#setKbd').checked = set.kbd;
    $('#setVol').value = set.volume;
    $('#setLightCh').value = set.lightCh;
    $('#setMicBtn').textContent = I.mic.enabled ? 'Desactivar micrófono' : 'Activar micrófono';
    markSound(set.soundMode);
    renderMidi(); renderSampleState();
    openModal('#setModal');
  }
  $('#btnSettings').addEventListener('click', openSettings);

  $('.bottom-nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]'); if (!b) return;
    if (b.dataset.nav === 'settings') openSettings();
    if (b.dataset.nav === 'free') { A.resume(); startPlayer(freeSong(), { hands: 'B', mode: 'listen', speed: 1, loop: { on: false } }); }
  });

  /* ---------------- Sonido de lo que toca el usuario ---------------- */
  I.on('noteon', (m, vel, src) => {
    if (src === 'mic') return; // el piano acústico ya suena
    if (src === 'midi' && !set.soundMidi) return;
    A.noteOn(m, vel);
  });
  I.on('noteoff', (m, src) => {
    if (src === 'mic') return;
    if (src === 'midi' && !set.soundMidi) return;
    A.noteOff(m);
  });
  I.on('pedal', (on) => { if (set.soundMidi) A.setSustain(on); });
  // La primera interacción desbloquea el audio
  ['pointerdown', 'keydown'].forEach((t) => addEventListener(t, () => A.resume(), { once: true, capture: true }));

  /* ---------------- Atajos ---------------- */
  addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code === 'Escape') {
      const open = $('.modal.open');
      if (open) { open.classList.remove('open'); return; }
      if ($$('.pop.open').length) { closePops(); return; }
      if (cur) leavePlayer();
      return;
    }
    if (!cur || $('.modal.open')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    if (e.code === 'ArrowLeft') { e.preventDefault(); jump(-5); }
    if (e.code === 'ArrowRight') { e.preventDefault(); jump(5); }
    if (e.code === 'ArrowUp') { e.preventDefault(); setSpeedPct(Math.min(150, Math.round(P.S.speed * 100) + 5)); }
    if (e.code === 'ArrowDown') { e.preventDefault(); setSpeedPct(Math.max(25, Math.round(P.S.speed * 100) - 5)); }
    if (e.code === 'Home') { e.preventDefault(); P.reset(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && cur && P.S.playing) togglePlay(false); });

  /* ---------------- Arranque ---------------- */
  applySettings();
  renderChips(); renderList(); renderStreak(); renderInputStatus();
  // Reconexión automática si ya se dio permiso antes
  if (set.autoMidi && navigator.requestMIDIAccess) I.enableMIDI().then(() => { renderMidi(); renderInputStatus(); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  // Precarga del piano real tras la primera interacción
  addEventListener('pointerdown', () => {
    A.init(); if (set.soundMode === 'sampled') A.loadSamples();
    // Si ya se usó el micrófono, se reactiva solo (no hay que entrar en Ajustes cada vez)
    if (set.autoMic && !EMBEDDED && !I.mic.enabled) toggleMic(true);
  }, { once: true });

  window.PLApp = { startPlayer, openPre, loadSong, importFiles, set };
})();
