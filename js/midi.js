/* Lector de archivos MIDI estándar (formato 0 y 1) -> canción con notas en segundos */
PL.midi = (() => {
  function parse(buffer) {
    const d = new DataView(buffer);
    let p = 0;
    const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
    const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
    const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
    const u8 = () => d.getUint8(p++);
    const vlq = () => { let v = 0, b; do { b = u8(); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };

    // Algunos archivos llevan cabecera RIFF (RMID)
    if (str(4) === 'RIFF') {
      p = 8; if (str(4) !== 'RMID') throw new Error('Archivo RIFF no compatible');
      while (p < d.byteLength) { const id = str(4); const len = d.getUint32(p, true); p += 4; if (id === 'data') break; p += len; }
    } else p = 0;

    if (str(4) !== 'MThd') throw new Error('No es un archivo MIDI válido');
    const hlen = u32();
    const format = u16();
    const ntrks = u16();
    const division = u16();
    p += hlen - 6;
    if (division & 0x8000) {
      // SMPTE: lo convertimos a "ticks por segundo" con un tempo ficticio
      const fps = 256 - (division >> 8);
      const tpf = division & 0xff;
      return finish(readTracks(ntrks), fps * tpf, true, format);
    }
    return finish(readTracks(ntrks), division, false, format);

    function readTracks(n) {
      const tracks = [];
      for (let t = 0; t < n && p < d.byteLength - 8; t++) {
        const id = str(4);
        const len = u32();
        const end = p + len;
        if (id !== 'MTrk') { p = end; t--; continue; }
        const ev = [];
        let tick = 0, status = 0, name = '';
        while (p < end) {
          tick += vlq();
          let b = u8();
          if (b === 0xff) {
            const type = u8(); const l = vlq(); const start = p;
            if (type === 0x51 && l === 3) ev.push({ tick, kind: 'tempo', us: (d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2) });
            else if (type === 0x58 && l >= 2) ev.push({ tick, kind: 'timesig', num: d.getUint8(p), den: Math.pow(2, d.getUint8(p + 1)) });
            else if (type === 0x03 || type === 0x04) { let s = ''; for (let i = 0; i < l; i++) s += String.fromCharCode(d.getUint8(p + i)); if (!name) name = s; }
            else if (type === 0x2f) { p = start + l; break; }
            p = start + l;
            continue;
          }
          if (b === 0xf0 || b === 0xf7) { p += vlq(); continue; }
          if (b & 0x80) { status = b; } else { p--; b = status; }
          const type = b & 0xf0, ch = b & 0x0f;
          if (type === 0x90 || type === 0x80) {
            const note = u8(), vel = u8();
            ev.push({ tick, kind: type === 0x90 && vel > 0 ? 'on' : 'off', note, vel, ch });
          } else if (type === 0xb0) { const c = u8(), v = u8(); if (c === 64) ev.push({ tick, kind: 'pedal', on: v >= 64, ch }); }
          else if (type === 0xc0 || type === 0xd0) p += 1;
          else p += 2;
        }
        p = end;
        tracks.push({ name, ev });
      }
      return tracks;
    }
  }

  function finish(tracks, division, smpte, format) {
    // Mapa de tempo global
    const tempos = [];
    let timesig = { num: 4, den: 4 };
    let gotTS = false;
    tracks.forEach((t) => t.ev.forEach((e) => {
      if (e.kind === 'tempo') tempos.push(e);
      if (e.kind === 'timesig' && !gotTS) { timesig = { num: e.num, den: e.den }; gotTS = true; }
    }));
    tempos.sort((a, b) => a.tick - b.tick);
    const map = [{ tick: 0, sec: 0, us: 500000 }];
    tempos.forEach((tp) => {
      const last = map[map.length - 1];
      const sec = last.sec + ((tp.tick - last.tick) / division) * (last.us / 1e6);
      if (tp.tick === last.tick) last.us = tp.us; else map.push({ tick: tp.tick, sec, us: tp.us });
    });
    const toSec = smpte
      ? (tick) => tick / division
      : (tick) => {
        let i = map.length - 1;
        while (i > 0 && map[i].tick > tick) i--;
        const m = map[i];
        return m.sec + ((tick - m.tick) / division) * (m.us / 1e6);
      };

    const notes = [];
    const pedals = [];
    tracks.forEach((t, ti) => {
      const open = {};
      t.ev.forEach((e) => {
        if (e.kind === 'pedal') pedals.push({ t: toSec(e.tick), on: e.on });
        if (e.ch === 9) return; // percusión fuera
        if (e.kind === 'on') {
          const k = e.ch * 128 + e.note;
          (open[k] = open[k] || []).push(e);
        } else if (e.kind === 'off') {
          const k = e.ch * 128 + e.note;
          const st = open[k] && open[k].shift();
          if (st) {
            const s = toSec(st.tick);
            notes.push({ midi: st.note, start: s, dur: Math.max(0.05, toSec(e.tick) - s), vel: st.vel / 127, track: ti, ch: st.ch });
          }
        }
      });
      // notas sin "off": duración corta
      Object.values(open).forEach((arr) => arr.forEach((st) => {
        const s = toSec(st.tick);
        notes.push({ midi: st.note, start: s, dur: 0.5, vel: st.vel / 127, track: ti, ch: st.ch });
      }));
    });
    notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
    if (!notes.length) throw new Error('El archivo MIDI no contiene notas');

    // Pulsos para metrónomo y líneas de compás
    const beats = [];
    const last = notes.reduce((m, n) => Math.max(m, n.start + n.dur), 0);
    if (!smpte) {
      const beatTicks = division * (4 / timesig.den);
      let tick = 0, i = 0;
      while (true) {
        const s = toSec(tick);
        if (s > last + 0.5 || i > 20000) break;
        beats.push({ t: s, bar: i % timesig.num === 0 });
        tick += beatTicks; i++;
      }
    }

    return {
      notes,
      beats,
      timesig,
      trackNames: tracks.map((t) => t.name),
      pedals: pedals.sort((a, b) => a.t - b.t),
      format,
    };
  }

  /* Asigna cada nota a mano izquierda (L) o derecha (R) */
  function assignHands(parsed, method = 'auto') {
    const notes = parsed.notes;
    const split = () => notes.forEach((n) => { n.hand = n.midi < 60 ? 'L' : 'R'; });
    if (method === 'split') { split(); return; }
    // Pistas/canales con notas
    const groups = {};
    notes.forEach((n) => {
      const k = parsed.format === 0 ? 'c' + n.ch : 't' + n.track;
      (groups[k] = groups[k] || { key: k, notes: [], sum: 0, name: '' });
      groups[k].notes.push(n); groups[k].sum += n.midi;
    });
    const gs = Object.values(groups);
    if (gs.length < 2) { split(); return; }
    gs.forEach((g) => {
      g.avg = g.sum / g.notes.length;
      if (g.key[0] === 't') g.name = (parsed.trackNames[+g.key.slice(1)] || '').toLowerCase();
    });
    const leftRe = /(left|izq|izquierda|l\.?h|bass|bajo|gauche|links|sinistra)/;
    const rightRe = /(right|der|derecha|r\.?h|melod|treble|droite|rechts|destra)/;
    let named = false;
    gs.forEach((g) => {
      if (leftRe.test(g.name)) { g.hand = 'L'; named = true; } else if (rightRe.test(g.name)) { g.hand = 'R'; named = true; }
    });
    if (!named) {
      // La pista más aguda es la derecha; el resto según su altura media
      const sorted = gs.slice().sort((a, b) => b.avg - a.avg);
      sorted.forEach((g, i) => { g.hand = i === 0 ? 'R' : (g.avg >= 62 ? 'R' : 'L'); });
      if (!sorted.some((g) => g.hand === 'L')) sorted[sorted.length - 1].hand = 'L';
    } else {
      gs.forEach((g) => { if (!g.hand) g.hand = g.avg < 60 ? 'L' : 'R'; });
    }
    gs.forEach((g) => g.notes.forEach((n) => { n.hand = g.hand; }));
  }

  function toSong(buffer, meta = {}) {
    const parsed = parse(buffer);
    assignHands(parsed, meta.handMethod || 'auto');
    // Normaliza: el principio de la canción empieza en la primera nota
    const first = parsed.notes[0].start;
    const shift = first > 1 ? first - 0.5 : 0;
    parsed.notes.forEach((n) => { n.start -= shift; });
    parsed.beats = parsed.beats.map((b) => ({ t: b.t - shift, bar: b.bar })).filter((b) => b.t >= -0.01);
    const duration = parsed.notes.reduce((m, n) => Math.max(m, n.start + n.dur), 0);
    return Object.assign({
      title: meta.title || 'Sin título',
      composer: meta.composer || 'Importado',
      level: meta.level || 0,
      cat: 'Mis canciones',
      notes: parsed.notes,
      beats: parsed.beats,
      timesig: parsed.timesig,
      duration,
    }, meta);
  }

  return { parse, assignHands, toSong };
})();
