/* Repertorio integrado (obras de dominio público y ejercicios)
   Notación: NOTA[+NOTA...][:duración en pulsos]   r = silencio   | = barra (se ignora)
   Si no se indica duración se usa la anterior. */
PL.songs = (() => {
  const U = PL.util;

  function parseVoice(src) {
    const out = [];
    let beat = 0, dur = 1;
    src.split(/[\s|]+/).filter(Boolean).forEach((tok) => {
      let [n, d] = tok.split(':');
      if (d !== undefined) dur = parseFloat(d);
      if (n !== 'r') n.split('+').forEach((nn) => out.push({ midi: U.nameToMidi(nn), beat, beats: dur }));
      beat += dur;
    });
    return out;
  }

  function compile(def) {
    const spb = 60 / def.bpm;
    let raw = [];
    if (def.gen) raw = def.gen();
    else {
      parseVoice(def.rh || '').forEach((n) => raw.push(Object.assign(n, { hand: 'R' })));
      parseVoice(def.lh || '').forEach((n) => raw.push(Object.assign(n, { hand: 'L' })));
    }
    const notes = raw.map((n) => {
      const dur = n.beats * spb;
      return { midi: n.midi, start: n.beat * spb, dur: Math.max(0.06, dur - Math.min(0.05, dur * 0.12)), vel: n.vel || 0.75, hand: n.hand };
    }).sort((a, b) => a.start - b.start || a.midi - b.midi);
    const lastBeat = raw.reduce((m, n) => Math.max(m, n.beat + n.beats), 0);
    const bpb = def.bpb || 4;
    const beats = [];
    for (let b = 0; b <= Math.ceil(lastBeat); b++) beats.push({ t: b * spb, bar: (b - (def.pickup || 0)) % bpb === 0 });
    return {
      id: def.id, title: def.title, composer: def.composer, level: def.level, cat: def.cat,
      notes, beats, timesig: { num: bpb, den: 4 }, bpm: def.bpm,
      duration: lastBeat * spb, builtin: true,
    };
  }

  // Generadores para piezas con patrones (arpegios)
  const N = (s) => U.nameToMidi(s);

  function genPrelude() {
    const chords = [
      'C3 E3 G3 C4 E4', 'C3 D3 A3 D4 F4', 'B2 D3 G3 D4 F4', 'C3 E3 G3 C4 E4',
      'C3 E3 A3 E4 A4', 'C3 D3 F#3 A3 D4', 'B2 D3 G3 D4 G4', 'B2 C3 E3 G3 C4',
      'A2 C3 E3 G3 C4', 'D2 A2 D3 F#3 C4', 'G2 B2 D3 G3 B3', 'G2 Bb2 E3 G3 C#4',
      'F2 A2 D3 A3 D4', 'F2 Ab2 D3 F3 B3', 'E2 G2 C3 G3 C4', 'E2 F2 A2 C3 F3',
    ].map((c) => c.split(' ').map(N));
    const out = [];
    chords.forEach((c, bar) => {
      for (let half = 0; half < 2; half++) {
        const b0 = bar * 4 + half * 2;
        out.push({ midi: c[0], beat: b0, beats: 2, hand: 'L' });
        out.push({ midi: c[1], beat: b0 + 0.25, beats: 1.75, hand: 'L' });
        [2, 3, 4, 2, 3, 4].forEach((k, i) => out.push({ midi: c[k], beat: b0 + 0.5 + i * 0.25, beats: 0.25, hand: 'R' }));
      }
    });
    const end = chords.length * 4;
    ['C2', 'C3'].forEach((n) => out.push({ midi: N(n), beat: end, beats: 4, hand: 'L' }));
    ['E4', 'G4', 'C5'].forEach((n) => out.push({ midi: N(n), beat: end, beats: 4, hand: 'R' }));
    return out;
  }

  function genMoonlight() {
    // Compases iniciales: tresillos (mano derecha) sobre octavas (mano izquierda)
    const bars = [
      { lh: ['C#2+C#3:4'], rh: [['G#3', 'C#4', 'E4', 4]] },
      { lh: ['B1+B2:4'], rh: [['G#3', 'C#4', 'E4', 4]] },
      { lh: ['A1+A2:2', 'F#1+F#2:2'], rh: [['A3', 'C#4', 'E4', 2], ['A3', 'D4', 'F#4', 2]] },
      { lh: ['G#1+G#2:4'], rh: [['G#3', 'C4', 'F#4', 1], ['G#3', 'C#4', 'E4', 1], ['G#3', 'C#4', 'D#4', 1], ['F#3', 'C4', 'D#4', 1]] },
      { lh: ['C#2+C#3:4'], rh: [['E3', 'G#3', 'C#4', 4]] },
      { lh: ['G#1+G#2:4'], rh: [['G#3', 'C#4', 'E4', 3], ['G#3', 'C#4', 'E4', 1]], mel: [['G#4', 3.25, 0.75], ['G#4', 3.75, 0.25]] },
      { lh: ['C#2+C#3:4'], rh: [['G#3', 'C#4', 'E4', 4]], mel: [['G#4', 0, 3], ['G#4', 3.25, 0.75], ['G#4', 3.75, 0.25]] },
      { lh: ['C#2+C#3:4'], rh: [['A3', 'C#4', 'F#4', 4]], mel: [['G#4', 0, 2], ['A4', 2, 2]] },
      { lh: ['C#2+C#3:4'], rh: [['G#3', 'C#4', 'E4', 4]], mel: [['G#4', 0, 4]] },
    ];
    const out = [];
    bars.forEach((b, i) => {
      const b0 = i * 4;
      let lb = 0;
      b.lh.forEach((tok) => {
        const [ns, d] = tok.split(':');
        ns.split('+').forEach((n) => out.push({ midi: N(n), beat: b0 + lb, beats: +d, hand: 'L' }));
        lb += +d;
      });
      let k = 0;
      b.rh.forEach(([a, bb, c, beatsCount]) => {
        for (let j = 0; j < beatsCount; j++) {
          [a, bb, c].forEach((n, t) => out.push({ midi: N(n), beat: b0 + k + t / 3, beats: 1 / 3, hand: 'R', vel: 0.55 }));
          k++;
        }
      });
      (b.mel || []).forEach(([n, off, d]) => out.push({ midi: N(n), beat: b0 + off, beats: d, hand: 'R', vel: 0.9 }));
    });
    const e = bars.length * 4;
    ['C#2', 'C#3'].forEach((n) => out.push({ midi: N(n), beat: e, beats: 4, hand: 'L' }));
    ['G#3', 'C#4', 'E4'].forEach((n) => out.push({ midi: N(n), beat: e, beats: 4, hand: 'R' }));
    return out;
  }

  function genScale(hand, startNote, oct = 1) {
    return () => {
      const steps = [0, 2, 4, 5, 7, 9, 11, 12];
      const base = N(startNote);
      const up = [];
      for (let o = 0; o < oct; o++) steps.slice(0, 7).forEach((s) => up.push(base + s + o * 12));
      up.push(base + 12 * oct);
      const seq = up.concat(up.slice(0, -1).reverse());
      return seq.map((m, i) => ({ midi: m, beat: i, beats: i === seq.length - 1 ? 2 : 1, hand }));
    };
  }

  function genBothScales() {
    const r = genScale('R', 'C4')();
    const l = genScale('L', 'C3')();
    return r.concat(l);
  }

  function genChords() {
    // Acordes I-IV-V-I en Do, Sol y Fa con la mano derecha y bajos con la izquierda
    const prog = [
      ['C4+E4+G4', 'C3'], ['C4+F4+A4', 'F2'], ['B3+D4+G4', 'G2'], ['C4+E4+G4', 'C3'],
      ['B3+D4+G4', 'G2'], ['C4+E4+G4', 'C3'], ['A3+D4+F#4', 'D3'], ['B3+D4+G4', 'G2'],
      ['A3+C4+F4', 'F2'], ['Bb3+D4+F4', 'Bb2'], ['A3+C4+E4', 'C3'], ['A3+C4+F4', 'F2'],
    ];
    const out = [];
    prog.forEach(([rh, lh], i) => {
      rh.split('+').forEach((n) => out.push({ midi: N(n), beat: i * 2, beats: 2, hand: 'R' }));
      out.push({ midi: N(lh), beat: i * 2, beats: 2, hand: 'L' });
    });
    return out;
  }

  const DEFS = [
    // ---------- Ejercicios ----------
    { id: 'ex-scale-r', title: 'Escala de Do (mano derecha)', composer: 'Ejercicio', level: 1, cat: 'Ejercicios', bpm: 80, gen: genScale('R', 'C4') },
    { id: 'ex-scale-l', title: 'Escala de Do (mano izquierda)', composer: 'Ejercicio', level: 1, cat: 'Ejercicios', bpm: 80, gen: genScale('L', 'C3') },
    { id: 'ex-scale-both', title: 'Escala de Do (dos manos)', composer: 'Ejercicio', level: 2, cat: 'Ejercicios', bpm: 72, gen: genBothScales },
    { id: 'ex-chords', title: 'Acordes básicos', composer: 'Ejercicio', level: 2, cat: 'Ejercicios', bpm: 70, gen: genChords },
    {
      id: 'ex-five', title: 'Cinco dedos', composer: 'Ejercicio', level: 1, cat: 'Ejercicios', bpm: 90,
      rh: 'C4 D4 E4 F4 | G4 F4 E4 D4 | C4 E4 D4 F4 | E4 G4 F4 D4 | C4:4',
      lh: 'C3:4 | G2:4 | C3:4 | G2:4 | C3:4',
    },

    // ---------- Infantil ----------
    {
      id: 'twinkle', title: 'Estrellita, ¿dónde estás?', composer: 'Tradicional', level: 1, cat: 'Infantil', bpm: 100,
      rh: 'C4:1 C4 G4 G4 | A4 A4 G4:2 | F4:1 F4 E4 E4 | D4 D4 C4:2 | G4:1 G4 F4 F4 | E4 E4 D4:2 | G4:1 G4 F4 F4 | E4 E4 D4:2 | C4:1 C4 G4 G4 | A4 A4 G4:2 | F4:1 F4 E4 E4 | D4 D4 C4:2',
      lh: 'C3:4 | F3:2 C3:2 | F3:2 C3:2 | G2:2 C3:2 | C3:2 G2:2 | C3:2 G2:2 | C3:2 G2:2 | C3:2 G2:2 | C3:4 | F3:2 C3:2 | F3:2 C3:2 | G2:2 C3:2',
    },
    {
      id: 'frere', title: 'Martinillo', composer: 'Tradicional', level: 1, cat: 'Infantil', bpm: 100,
      rh: 'C4:1 D4 E4 C4 | C4 D4 E4 C4 | E4 F4 G4:2 | E4:1 F4 G4:2 | G4:0.5 A4 G4 F4 E4:1 C4 | G4:0.5 A4 G4 F4 E4:1 C4 | C4 G3 C4:2 | C4:1 G3 C4:2',
      lh: 'C3:4 | C3:4 | C3:4 | C3:4 | C3:4 | C3:4 | C3:2 G2:2 | C3:4',
    },
    {
      id: 'cumple', title: 'Cumpleaños feliz', composer: 'Tradicional', level: 1, cat: 'Infantil', bpm: 100, bpb: 3, pickup: 1,
      rh: 'G3:0.75 G3:0.25 | A3:1 G3 C4 | B3:2 G3:0.75 G3:0.25 | A3:1 G3 D4 | C4:2 G3:0.75 G3:0.25 | G4:1 E4 C4 | B3 A3 F4:0.75 F4:0.25 | E4:1 C4 D4 | C4:3',
      lh: 'r:1 | C3:3 | G2:3 | G2:3 | C3:3 | C3:3 | F2:3 | C3:1.5 G2:1.5 | C3:3',
    },
    {
      id: 'cucaracha', title: 'La cucaracha', composer: 'Tradicional mexicana', level: 1, cat: 'Infantil', bpm: 170, bpb: 3,
      rh: 'r:1.5 C4:0.5 C4 C4 | F4:1.5 A4:1.5 | r:1.5 C4:0.5 C4 C4 | F4:1.5 A4:1.5 | r:1 F4:0.5 F4 E4 E4 | D4:0.5 D4 C4:2 | r:1.5 C4:0.5 C4 C4 | E4:1.5 G4:1.5 | r:1.5 C4:0.5 C4 C4 | E4:1.5 G4:1.5 | C5:1 D5:0.5 C5 Bb4 A4 | G4:1 F4:2',
      lh: 'r:3 | F2:1 A2+C3:2 | F2:1 A2+C3:2 | F2:1 A2+C3:2 | F2:1 A2+C3:2 | C2:1 G2+Bb2:2 | C2:1 G2+Bb2:2 | C2:1 G2+Bb2:2 | C2:1 G2+Bb2:2 | C2:1 G2+Bb2:2 | C2:1 G2+Bb2:2 | F2:1 A2+C3:2',
    },

    // ---------- Navidad ----------
    {
      id: 'jingle', title: 'Jingle Bells', composer: 'James Lord Pierpont', level: 1, cat: 'Navidad', bpm: 120,
      rh: 'E4:1 E4 E4:2 | E4:1 E4 E4:2 | E4:1 G4 C4:1.5 D4:0.5 | E4:4 | F4:1 F4 F4:1.5 F4:0.5 | F4:1 E4 E4 E4:0.5 E4:0.5 | E4:1 D4 D4 E4 | D4:2 G4:2 | E4:1 E4 E4:2 | E4:1 E4 E4:2 | E4:1 G4 C4:1.5 D4:0.5 | E4:4 | F4:1 F4 F4:1.5 F4:0.5 | F4:1 E4 E4 E4:0.5 E4:0.5 | G4:1 G4 F4 D4 | C4:4',
      lh: 'C3:4 | C3:4 | C3:4 | C3:4 | F2:4 | C3:4 | G2:4 | G2:4 | C3:4 | C3:4 | C3:4 | C3:4 | F2:4 | C3:4 | G2:4 | C3:4',
    },
    {
      id: 'silent', title: 'Noche de paz', composer: 'Franz Xaver Gruber', level: 2, cat: 'Navidad', bpm: 80, bpb: 3,
      rh: 'G4:1.5 A4:0.5 G4:1 | E4:3 | G4:1.5 A4:0.5 G4:1 | E4:3 | D5:2 D5:1 | B4:3 | C5:2 C5:1 | G4:3 | A4:2 A4:1 | C5:1.5 B4:0.5 A4:1 | G4:1.5 A4:0.5 G4:1 | E4:3 | A4:2 A4:1 | C5:1.5 B4:0.5 A4:1 | G4:1.5 A4:0.5 G4:1 | E4:3 | D5:2 D5:1 | F5:1.5 D5:0.5 B4:1 | C5:3 | E5:3 | C5:1 G4 E4 | G4:1.5 F4:0.5 D4:1 | C4:3',
      lh: 'C3+G3:3 | C3+G3:3 | C3+G3:3 | C3+G3:3 | G2+F3:3 | G2+F3:3 | C3+G3:3 | C3+G3:3 | F2+C3:3 | F2+C3:3 | C3+G3:3 | C3+G3:3 | F2+C3:3 | F2+C3:3 | C3+G3:3 | C3+G3:3 | G2+F3:3 | G2+F3:3 | C3+G3:3 | C3+G3:3 | C3+G3:3 | G2+F3:3 | C3+G3:3',
    },

    // ---------- Clásica ----------
    {
      id: 'ode', title: 'Himno de la alegría', composer: 'Ludwig van Beethoven', level: 1, cat: 'Clásica', bpm: 110,
      rh: 'E4:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:0.5 D4:2 | E4:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:0.5 C4:2 | D4:1 D4 E4 C4 | D4 E4:0.5 F4 E4:1 C4 | D4 E4:0.5 F4 E4:1 D4 | C4 D4 G3:2 | E4:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:0.5 C4:2',
      lh: 'C3:4 | G2:4 | C3:4 | G2:4 | C3:4 | G2:4 | C3:4 | G2:2 C3:2 | G2:4 | C3:4 | G2:4 | C3:2 G2:2 | C3:4 | G2:4 | C3:4 | G2:2 C3:2',
    },
    {
      id: 'elise', title: 'Para Elisa', composer: 'Ludwig van Beethoven', level: 2, cat: 'Clásica', bpm: 132, bpb: 3, pickup: 1,
      rh: 'E5:0.5 D#5 | E5 D#5 E5 B4 D5 C5 | A4:1 r:0.5 C4 E4 A4 | B4:1 r:0.5 E4 G#4 B4 | C5:1 r:0.5 E4 E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4:1 r:0.5 C4 E4 A4 | B4:1 r:0.5 E4 C5 B4 | A4:1 r:0.5 B4 C5 D5 | E5:1.5 G4:0.5 F5 E5 | D5:1.5 F4:0.5 E5 D5 | C5:1.5 E4:0.5 D5 C5 | B4:1 r:0.5 E4 E5 E4 | E5 E5 E6 D#5 E5 D#5 | E5 D#5 E5 D#5 E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4:1 r:0.5 C4 E4 A4 | B4:1 r:0.5 E4 C5 B4 | A4:3',
      lh: 'r:1 | r:3 | A2:0.5 E3 A3 r:1.5 | E2:0.5 E3 G#3 r:1.5 | A2:0.5 E3 A3 r:1.5 | r:3 | A2:0.5 E3 A3 r:1.5 | E2:0.5 E3 G#3 r:1.5 | A2:0.5 E3 A3 r:1.5 | C3:0.5 G3 C4 r:1.5 | G2:0.5 G3 B3 r:1.5 | A2:0.5 E3 A3 r:1.5 | E2:0.5 E3 E4 r:1.5 | r:3 | r:3 | r:3 | A2:0.5 E3 A3 r:1.5 | E2:0.5 E3 G#3 r:1.5 | A2:0.5 E3 A3:2',
    },
    {
      id: 'minuet', title: 'Minueto en Sol (BWV Anh. 114)', composer: 'Christian Petzold', level: 2, cat: 'Clásica', bpm: 110, bpb: 3,
      rh: 'D5:1 G4:0.5 A4 B4 C5 | D5:1 G4 G4 | E5:1 C5:0.5 D5 E5 F#5 | G5:1 G4 G4 | C5:1 D5:0.5 C5 B4 A4 | B4:1 C5:0.5 B4 A4 G4 | F#4:1 G4:0.5 A4 B4 G4 | A4:3 | D5:1 G4:0.5 A4 B4 C5 | D5:1 G4 G4 | E5:1 C5:0.5 D5 E5 F#5 | G5:1 G4 G4 | C5:1 D5:0.5 C5 B4 A4 | B4:1 C5:0.5 B4 A4 G4 | A4:1 B4:0.5 A4 G4 F#4 | G4:3',
      lh: 'G3+B3+D4:2 A3:1 | B3:3 | C4:3 | B3:3 | A3:3 | G3:3 | D4:1 B3 G3 | D4:1 D3 C4 | B3:2 A3:1 | B3:1 G3 B3 | C4:3 | B3:1 G3 G2 | A3:2 F#3:1 | G3:2 B3:1 | C4:1 D4 D3 | G3:2 G2:1',
    },
    {
      id: 'gymno', title: 'Gymnopédie n.º 1', composer: 'Erik Satie', level: 2, cat: 'Clásica', bpm: 72, bpb: 3,
      rh: 'r:3 | r:3 | r:3 | r:3 | r:1 F#5 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4:3 | F#4:12 | r:1 F#5:1 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4:3 | C#5:3 | F#5:3 | E5:6 | r:6 | D5:6',
      lh: 'G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | G2:1 B3+D4+F#4:2 | D2:1 A3+C#4+F#4:2 | D2:3 | D2+A2+D3:3',
    },
    {
      id: 'canon', title: 'Canon en Re', composer: 'Johann Pachelbel', level: 2, cat: 'Clásica', bpm: 72,
      rh: 'F#5:2 E5 | D5 C#5 | B4 A4 | B4 C#5 | D5:2 C#5 | B4 A4 | G4 F#4 | G4 E4 | D4:1 F#4 A4 G4 | F#4 D4 F#4 E4 | D4 B3 D4 A4 | G4 B4 A4 G4 | F#4 D4 E4 C#5 | D5 F#5 A5 A4 | B4 G4 A4 F#4 | D4 D5 D5:2',
      lh: 'D3:2 A2 | B2 F#2 | G2 D2 | G2 A2 | D3:2 A2 | B2 F#2 | G2 D2 | G2 A2 | D3:2 A2 | B2 F#2 | G2 D2 | G2 A2 | D3:2 A2 | B2 F#2 | G2 D2 | G2:2 D2+D3:2',
    },
    { id: 'prelude', title: 'Preludio en Do mayor (BWV 846)', composer: 'Johann Sebastian Bach', level: 3, cat: 'Clásica', bpm: 66, gen: genPrelude },
    { id: 'moonlight', title: 'Sonata Claro de luna (1.er mov.)', composer: 'Ludwig van Beethoven', level: 3, cat: 'Clásica', bpm: 54, gen: genMoonlight },

    // ---------- Tradicional ----------
    {
      id: 'greensleeves', title: 'Greensleeves', composer: 'Tradicional inglesa', level: 2, cat: 'Tradicional', bpm: 120, bpb: 3, pickup: 1,
      rh: 'A4:1 | C5:2 D5:1 | E5:1.5 F5:0.5 E5:1 | D5:2 B4:1 | G4:1.5 A4:0.5 B4:1 | C5:2 A4:1 | A4:1.5 G#4:0.5 A4:1 | B4:2 G#4:1 | E4:2 A4:1 | C5:2 D5:1 | E5:1.5 F5:0.5 E5:1 | D5:2 B4:1 | G4:1.5 A4:0.5 B4:1 | C5:1.5 B4:0.5 A4:1 | G#4:1.5 F#4:0.5 G#4:1 | A4:3',
      lh: 'r:1 | A2+E3:3 | C3+G3:3 | G2+D3:3 | E2+B2:3 | A2+E3:3 | F2+C3:3 | E2+B2:3 | A2+E3:3 | A2+E3:3 | C3+G3:3 | G2+D3:3 | E2+B2:3 | A2+E3:3 | E2+B2:3 | A2+E3:3',
    },
    {
      id: 'scarborough', title: 'Scarborough Fair', composer: 'Tradicional inglesa', level: 2, cat: 'Tradicional', bpm: 110, bpb: 3,
      rh: 'D4:2 D4:1 | A4:2 A4:1 | E4:1.5 F4:0.5 E4:1 | D4:3 | r:1 A4 C5 | D5:2 C5:1 | A4:1 B4 G4 | A4:3 | r:2 D5:1 | D5:2 D5:1 | C5:2 A4:1 | A4:1 G4 F4 | E4:1 C4:2 | D4:2 A4:1 | G4:2 F4:1 | E4:1 D4 C4 | D4:3',
      lh: 'D3+A3:3 | D3+A3:3 | C3+G3:3 | D3+A3:3 | F2+C3:3 | D3+A3:3 | G2+D3:3 | A2+E3:3 | D3+A3:3 | D3+A3:3 | F2+C3:3 | F2+C3:3 | C3+G3:3 | D3+A3:3 | C3+G3:3 | C3+G3:3 | D3+A3:3',
    },
    {
      id: 'amazing', title: 'Amazing Grace', composer: 'Tradicional', level: 1, cat: 'Tradicional', bpm: 90, bpb: 3, pickup: 1,
      rh: 'G3:1 | C4:2 E4:0.5 C4 | E4:2 D4:1 | C4:2 A3:1 | G3:2 G3:1 | C4:2 E4:0.5 C4 | E4:2 D4:1 | G4:3 | G4:2 E4:1 | G4:2 E4:0.5 C4 | G3:2 A3:1 | C4:1.5 A3:0.5 G3:1 | G3:2 G3:1 | C4:2 E4:0.5 C4 | E4:2 D4:1 | C4:3',
      lh: 'r:1 | C3+G3:3 | C3+G3:3 | F2+C3:3 | C3+G3:3 | C3+G3:3 | C3+G3:3 | G2+D3:3 | G2+D3:3 | C3+G3:3 | C3+G3:3 | F2+C3:3 | C3+G3:3 | C3+G3:3 | G2+D3:3 | C3+G3:3',
    },
  ];

  const cache = {};
  function get(id) {
    if (cache[id]) return cache[id];
    const def = DEFS.find((d) => d.id === id);
    if (!def) return null;
    cache[id] = compile(def);
    return cache[id];
  }

  const list = DEFS.map((d) => ({ id: d.id, title: d.title, composer: d.composer, level: d.level, cat: d.cat, builtin: true }));

  return { list, get, compile, parseVoice };
})();
