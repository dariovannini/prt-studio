/* ---------- tempo-locked modulation from a looping buffer ---------- */
function syncMod(ac, nch = 1) {
  const sp = nch > 1 ? ac.createChannelSplitter(nch) : null,
    outs = [...Array(nch)].map(() => G(ac, 1));
  if (sp) outs.forEach((g, k) => sp.connect(g, k));
  let src = null,
    buf = null,
    per = 1,
    key = '';
  const go = () => {
    if (!buf) return;
    const now = ac.currentTime + (isOff(ac) ? 0 : 0.01),
      off = frac((now - songT0(ac)) / per) * per,
      s = ac.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.connect(sp || outs[0]);
    s.start(now, Math.min(off, buf.duration - 1e-4));
    if (src)
      try {
        src.stop(now);
      } catch (_) {}
    src = s;
  };
  return {
    outs,
    set(gen, period, k) {
      const kk = k + '|' + period.toFixed(5);
      if (kk === key) return;
      key = kk;
      per = period;
      const sr = ac.sampleRate,
        n = Math.max(64, Math.round(period * sr)),
        b = ac.createBuffer(nch, n, sr),
        arr = gen(n, sr);
      arr.forEach((a, c) => b.getChannelData(c).set(a));
      buf = b;
      go();
    },
    sync: go,
    kill() {
      try {
        src?.stop();
      } catch (_) {}
    },
  };
}
function smoothLoop(a, tauS, sr) {
  const k = Math.exp(-1 / Math.max(1, tauS * sr));
  let y = a[a.length - 1];
  for (let pass = 0; pass < 2; pass++)
    for (let j = 0; j < a.length; j++) {
      y = a[j] + (y - a[j]) * k;
      if (pass) a[j] = y;
    }
  return a;
}
const songPh = per => frac(now() / per);
const LENS = [
  [1, '1/4'],
  [2, '1/2'],
  [4, '1 battuta'],
  [8, '2 battute'],
];

/* ===== Tide: rhythmic volume / filter shaper ===== */
const st16 = s => s.split('').map(c => +c / 9);
const MPAT = {
  'Gate 1/16': st16('9090909090909090'),
  'Taglio a terzine': st16('9909909909909900'),
  Stutter: st16('9999090909999090'),
  Respiro: st16('0123456789876543'),
  Battito: st16('9000900090009000'),
  Sincopato: st16('9909099090990909'),
};
FX.marea = {
  n: 'Tide',
  s: 'Modellatore ritmico di volume e filtro, a tempo di BPM',
  sk: 'ma',
  w: 620,
  def: () => ({
    steps: MPAT['Gate 1/16'].slice(),
    len: 4,
    depth: 1,
    smooth: 0.2,
    filt: 0,
    cut: 18000,
    res: 1,
    mix: 1,
  }),
  pre: Object.fromEntries(
    Object.entries(MPAT).map(([k, v]) => [
      k,
      {
        steps: v.slice(),
        len: 4,
        depth: 1,
        smooth: k === 'Respiro' ? 0.8 : 0.2,
        filt: k === 'Respiro' ? 0.7 : 0,
        cut: 18000,
        res: k === 'Respiro' ? 4 : 1,
        mix: 1,
      },
    ]),
  ),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      lp = BQ(ac, 'lowpass', 18000, 1),
      vca = G(ac, 0),
      dg = G(ac, 1),
      fg = G(ac, 0),
      wet = G(ac),
      dry = G(ac, 0),
      S = syncMod(ac);
    S.outs[0].connect(dg);
    dg.connect(vca.gain);
    S.outs[0].connect(fg);
    fg.connect(lp.detune);
    i.connect(lp);
    lp.connect(vca);
    vca.connect(wet);
    wet.connect(o);
    i.connect(dry);
    dry.connect(o);
    return {
      i,
      o,
      set(q) {
        p = q;
        const per = p.len * beat(),
          sd = per / 16;
        S.set(
          (n, sr) => {
            const a = new Float32Array(n);
            for (let j = 0; j < n; j++) a[j] = p.steps[Math.min(15, Math.floor((j / n) * 16))];
            return [smoothLoop(a, 0.0015 + p.smooth * sd * 0.5, sr)];
          },
          per,
          p.steps.join() + p.smooth,
        );
        ST(vca.gain, 1 - p.depth, ac);
        ST(dg.gain, p.depth, ac);
        ST(lp.frequency, p.cut, ac);
        ST(lp.Q, p.res, ac);
        ST(lp.detune, -p.filt * 5400, ac);
        ST(fg.gain, p.filt * 5400, ac);
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix, ac);
      },
      sync: S.sync,
      kill: S.kill,
    };
  },
  ui(p, ap) {
    const c = cvs(150),
      col = '#4fc3f7';
    let drag = false;
    const paint = () => {
      const [g, W, H] = fit(c),
        sw = W / 16;
      g.fillStyle = '#08131c';
      g.fillRect(0, 0, W, H);
      p.steps.forEach((v, k) => {
        g.fillStyle = k % 4 ? '#ffffff08' : '#ffffff12';
        g.fillRect(k * sw + 1, 0, sw - 2, H);
        g.fillStyle = col;
        g.globalAlpha = 0.35 + v * 0.65;
        g.fillRect(k * sw + 2, H - v * (H - 6), sw - 4, v * (H - 6));
        g.globalAlpha = 1;
      });
      g.fillStyle = '#fff';
      g.fillRect(Math.round(songPh(p.len * beat()) * W), 0, 1.5, H);
    };
    live(c, paint);
    reg(c, paint);
    const setAt = ev => {
      const r = c.getBoundingClientRect(),
        k = clamp(Math.floor(((ev.clientX - r.left) / r.width) * 16), 0, 15);
      p.steps[k] = Math.round(clamp(1 - (ev.clientY - r.top) / r.height) * 10) / 10;
      ap();
      refresh();
    };
    c.onpointerdown = ev => {
      drag = true;
      c.setPointerCapture(ev.pointerId);
      setAt(ev);
    };
    c.onpointermove = ev => {
      if (drag) setAt(ev);
    };
    c.onpointerup = () => (drag = false);
    return [
      row(
        el('span', 'plab', 'Ciclo'),
        bRow(
          LENS,
          () => p.len,
          v => {
            p.len = v;
            ap();
          },
          'mini',
        ),
      ),
      c,
      kr(
        [
          { k: 'depth', l: 'Profondità', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'smooth', l: 'Morbidezza', min: 0, max: 1, f: pct },
          { k: 'filt', l: 'Filtro a tempo', min: 0, max: 1, f: pct },
          { k: 'cut', l: 'Taglio', min: 200, max: 18000, log: 1, f: hz },
          { k: 'res', l: 'Risonanza', min: 0.5, max: 12, log: 1, f: x1 },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
      el(
        'div',
        'hint',
        "Disegna con il mouse l'altezza di ogni passo. Funziona a tempo con la riproduzione e nell'esportazione.",
      ),
    ];
  },
};

/* ===== Pump: one-knob sidechain pumping ===== */
const PCURV = [
  [0.3, 0.55],
  [0.5, 1],
  [0.75, 1.6],
  [0.4, 3],
];
const pumpV = (ph, per, c) => {
  const [R, P] = PCURV[c],
    v = Math.pow(Math.min(1, ph / R), P),
    t = ph * per;
  return t < 0.004 ? 1 - (1 - v) * (t / 0.004) : v;
};
FX.pompa = {
  n: 'Pompa sidechain',
  s: 'Effetto pompa a tempo, come un sidechain sulla cassa',
  sk: 'pm',
  w: 440,
  def: () => ({ mix: 0.7, curve: 1, rate: 1 }),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      vca = G(ac, 0),
      mg2 = G(ac, 0),
      S = syncMod(ac);
    S.outs[0].connect(mg2);
    mg2.connect(vca.gain);
    i.connect(vca);
    vca.connect(o);
    return {
      i,
      o,
      set(q) {
        p = q;
        const per = p.rate * beat();
        S.set(
          n => {
            const a = new Float32Array(n);
            for (let j = 0; j < n; j++) a[j] = pumpV(j / n, per, p.curve);
            return [a];
          },
          per,
          'c' + p.curve,
        );
        ST(vca.gain, 1 - p.mix, ac);
        ST(mg2.gain, p.mix, ac);
      },
      sync: S.sync,
      kill: S.kill,
    };
  },
  ui(p, ap) {
    const c = cvs(110),
      col = '#ff4f6e';
    const paint = () => {
      const [g, W, H] = fit(c),
        per = p.rate * beat();
      g.fillStyle = '#180a0e';
      g.fillRect(0, 0, W, H);
      g.beginPath();
      for (let x = 0; x <= W; x++) {
        const ph = frac((x / W) * 2),
          v = 1 - p.mix * (1 - pumpV(ph, per, p.curve)),
          y = 6 + (1 - v) * (H - 12);
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.strokeStyle = col;
      g.lineWidth = 2.5;
      g.stroke();
      g.lineWidth = 1;
      g.fillStyle = '#fff';
      g.fillRect(Math.round(songPh(per * 2) * W), 0, 1.5, H);
    };
    live(c, paint);
    reg(c, paint);
    return [
      c,
      row(
        el('span', 'plab', 'Curva'),
        bRow(
          PCURV.map((_, k) => [k, String(k + 1)]),
          () => p.curve,
          v => {
            p.curve = v;
            ap();
          },
          'mini',
        ),
        el('span', 'plab', 'Tempo'),
        bRow(
          [
            [0.5, '1/8'],
            [1, '1/4'],
            [2, '1/2'],
          ],
          () => p.rate,
          v => {
            p.rate = v;
            ap();
          },
          'mini',
        ),
      ),
      kr([{ k: 'mix', l: 'Quantità', min: 0, max: 1, f: pct, sz: 'l', c: col }], p, ap, 'gr'),
    ];
  },
};

/* ===== Pendulum: tempo-synced auto-panner ===== */
const PSHAPE = {
  sinusoide: 'Sinusoide',
  triangolo: 'Triangolo',
  quadra: 'Quadra',
  dente: 'Dente',
  casuale: 'Casuale',
};
const panV = (ph, sh, seed) => {
  if (sh === 'triangolo') return 1 - 4 * Math.abs(frac(ph + 0.25) - 0.5);
  if (sh === 'quadra') return Math.tanh(Math.sin(2 * Math.PI * ph) * 8) / Math.tanh(8);
  if (sh === 'dente') return 2 * frac(ph + 0.5) - 1;
  if (sh === 'casuale') {
    const r = rnd(seed * 97 + Math.floor(ph * 8) + 1);
    r();
    return r() * 2 - 1;
  }
  return Math.sin(2 * Math.PI * ph);
};
FX.pendolo = {
  n: 'Auto-pan',
  s: 'Panner automatico a tempo, per ad-lib e charleston',
  sk: 'pe',
  w: 460,
  def: () => ({ shape: 'sinusoide', rate: 2, depth: 0.8, phase: 0, seed: 1 }),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      pan = ac.createStereoPanner(),
      dg = G(ac, 0),
      S = syncMod(ac);
    S.outs[0].connect(dg);
    dg.connect(pan.pan);
    i.connect(pan);
    pan.connect(o);
    return {
      i,
      o,
      set(q) {
        p = q;
        const per = p.rate * beat();
        S.set(
          (n, sr) => {
            const a = new Float32Array(n);
            for (let j = 0; j < n; j++) a[j] = panV(frac(j / n + p.phase), p.shape, p.seed);
            return [p.shape === 'casuale' ? smoothLoop(a, 0.01, sr) : a];
          },
          per,
          p.shape + p.phase + p.seed,
        );
        ST(dg.gain, p.depth, ac);
      },
      sync: S.sync,
      kill: S.kill,
    };
  },
  ui(p, ap) {
    const c = cvs(70),
      col = '#ffd23f';
    const paint = () => {
      const [g, W, H] = fit(c),
        v = panV(frac(songPh(p.rate * beat()) + p.phase), p.shape, p.seed) * p.depth;
      g.fillStyle = '#18150a';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffffff20';
      g.fillRect(W / 2, 8, 1, H - 16);
      g.fillStyle = '#ffffff80';
      g.font = '600 12px Inter,sans-serif';
      g.fillText('S', 10, H / 2 + 4);
      g.fillText('D', W - 18, H / 2 + 4);
      g.beginPath();
      g.arc(W / 2 + v * (W / 2 - 40), H / 2, 10, 0, 7);
      g.fillStyle = col;
      g.fill();
    };
    live(c, paint);
    reg(c, paint);
    return [
      bRow(
        Object.entries(PSHAPE),
        () => p.shape,
        v => {
          p.shape = v;
          if (v === 'casuale') p.seed = (p.seed % 50) + 1;
          ap();
        },
      ),
      c,
      row(
        el('span', 'plab', 'Un giro ogni'),
        bRow(
          [
            [0.5, '1/8'],
            [1, '1/4'],
            [2, '1/2'],
            [4, '1 battuta'],
            [8, '2 battute'],
          ],
          () => p.rate,
          v => {
            p.rate = v;
            ap();
          },
          'mini',
        ),
      ),
      kr(
        [
          { k: 'depth', l: 'Ampiezza', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'phase', l: 'Fase', min: 0, max: 1, f: v => Math.round(v * 360) + '°' },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
    ];
  },
};

/* ===== Calm: half-time ===== */
FX.bonaccia = {
  n: 'Mezzo tempo',
  s: 'Mezzo tempo: rallenta la melodia per il mood dark trap',
  sk: 'bo',
  w: 480,
  def: () => ({ speed: 0.5, len: 4, mix: 1, fade: 8 }),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      dl = ac.createDelay(20),
      dg = G(ac, 0),
      vca = G(ac, 0),
      wet = G(ac),
      dry = G(ac, 0),
      S = syncMod(ac, 2);
    dl.delayTime.value = 0.003;
    S.outs[0].connect(dg);
    dg.connect(dl.delayTime);
    S.outs[1].connect(vca.gain);
    i.connect(dl);
    dl.connect(vca);
    vca.connect(wet);
    wet.connect(o);
    i.connect(dry);
    dry.connect(o);
    return {
      i,
      o,
      set(q) {
        p = q;
        const per = p.len * beat(),
          fd = p.fade / 1000 / per;
        S.set(
          n => {
            const a = new Float32Array(n),
              b = new Float32Array(n);
            for (let j = 0; j < n; j++) {
              const ph = j / n;
              a[j] = ph;
              b[j] = Math.min(1, ph / fd, (1 - ph) / fd);
            }
            return [a, b];
          },
          per,
          'f' + p.fade,
        );
        ST(dg.gain, (1 - p.speed) * per, ac);
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix, ac);
      },
      sync: S.sync,
      kill: S.kill,
    };
  },
  ui(p, ap) {
    const col = '#7aa2ff';
    const big = el('div', 'pbig');
    reg(
      big,
      () =>
        (big.textContent =
          p.speed === 0.5 ? 'Mezzo tempo' : p.speed === 0.25 ? 'Quarto di tempo' : 'Due terzi di tempo'),
    );
    return [
      big,
      bRow(
        [
          [0.5, '1/2 velocità'],
          [2 / 3, '2/3 velocità'],
          [0.25, '1/4 velocità'],
        ],
        () => p.speed,
        v => {
          p.speed = v;
          ap();
        },
      ),
      row(
        el('span', 'plab', 'Finestra'),
        bRow(
          LENS,
          () => p.len,
          v => {
            p.len = v;
            ap();
          },
          'mini',
        ),
      ),
      kr(
        [
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'fade', l: 'Dissolvenza', min: 2, max: 60, f: v => Math.round(v) + ' ms' },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
      el(
        'div',
        'hint',
        'Ogni finestra riparte da capo e suona la prima parte più lenta e più grave, a tempo con il brano.',
      ),
    ];
  },
};

/* ===== Cthulhu: tape stop / vinyl brake ===== */
const FCUR = {
  nastro: { n: 'Nastro', f: x => 1 - x },
  vinile: { n: 'Vinile', f: x => Math.pow(1 - x, 2.4) },
  morbido: { n: 'Morbido', f: x => Math.cos((Math.PI / 2) * x) },
};
FX.freno = {
  n: 'Cthulhu',
  s: 'Frenata del nastro o del vinile prima del drop',
  sk: 'fr',
  w: 480,
  def: () => ({ curve: 'nastro', dur: 2, bar: 0, back: 2 }),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      dl = ac.createDelay(12),
      vca = G(ac, 1);
    dl.delayTime.value = 0;
    i.connect(dl);
    dl.connect(vca);
    vca.connect(o);
    const trig = at => {
      const T = Math.min(10, p.dur * beat()),
        N = 256,
        c = new Float32Array(N),
        fn = FCUR[p.curve].f;
      let acc = 0;
      for (let k = 0; k < N; k++) {
        const x = k / (N - 1);
        if (k) acc += ((1 - fn(x)) * T) / (N - 1);
        c[k] = acc;
      }
      const now = ac.currentTime;
      [dl.delayTime, vca.gain].forEach(par => {
        try {
          par.cancelScheduledValues(Math.max(now, 0));
        } catch (_) {}
      });
      try {
        dl.delayTime.setValueAtTime(0, at);
        dl.delayTime.setValueCurveAtTime(c, at + 0.001, T);
        vca.gain.setValueAtTime(1, at + T * 0.8);
        vca.gain.linearRampToValueAtTime(0, at + T);
        const tb = at + T + p.back * beat();
        dl.delayTime.setValueAtTime(0, tb);
        vca.gain.setValueAtTime(0, tb);
        vca.gain.linearRampToValueAtTime(1, tb + 0.01);
      } catch (_) {}
    };
    const nd = {
      i,
      o,
      trig,
      set(q) {
        p = q;
        nd.sync();
      },
      sync() {
        const now = ac.currentTime;
        if (!(p.bar > 0)) {
          if (!isOff(ac)) {
            try {
              dl.delayTime.cancelScheduledValues(now);
              vca.gain.cancelScheduledValues(now);
            } catch (_) {}
          }
          return;
        }
        const at = songT0(ac) + (p.bar - 1) * 4 * beat();
        if (at > now + 0.005) trig(at);
      },
    };
    return nd;
  },
  ui(p, ap, h) {
    const col = '#ff9a3c',
      c = cvs(90),
      go = el('button', 'acc', 'Frena ora');
    go.onclick = async () => {
      await ensure();
      const nd = h.nd();
      if (nd) nd.trig(ctx.currentTime + 0.02);
    };
    const paint = () => {
      const [g, W, H] = fit(c),
        fn = FCUR[p.curve].f;
      g.fillStyle = '#1a1008';
      g.fillRect(0, 0, W, H);
      g.beginPath();
      for (let x = 0; x <= W; x++) {
        const y = 8 + (1 - fn(x / W)) * (H - 16);
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.strokeStyle = col;
      g.lineWidth = 2.5;
      g.stroke();
      g.lineWidth = 1;
      g.fillStyle = '#ffffff90';
      g.font = '500 10px Inter,sans-serif';
      g.fillText('velocità', 6, 16);
    };
    reg(c, paint);
    return [
      bRow(
        Object.entries(FCUR).map(([k, v]) => [k, v.n]),
        () => p.curve,
        v => {
          p.curve = v;
          ap();
        },
      ),
      c,
      kr(
        [
          { k: 'dur', l: 'Durata', min: 0.25, max: 8, step: 0.25, f: v => v + ' mov.', sz: 'l' },
          { k: 'bar', l: 'Alla battuta', min: 0, max: 64, step: 1, f: v => (v < 1 ? 'manuale' : 'n. ' + v) },
          { k: 'back', l: 'Riparte dopo', min: 0, max: 8, step: 0.25, f: v => v + ' mov.' },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'am',
        's',
      ),
      row(go),
      el(
        'div',
        'hint',
        "Con «Alla battuta» la frenata parte da sola in quel punto, anche nell'esportazione. Il suono torna dopo i movimenti indicati.",
      ),
    ];
  },
};

/* ===== Porthole: tempo-synced oscilloscope (kick vs 808) ===== */
FX.oblo = {
  n: 'Oscilloscopio',
  s: 'Oscilloscopio a tempo: vedi se cassa e 808 vanno in controfase',
  sk: 'ob',
  w: 660,
  def: () => ({ sc: -1, len: 1, zoom: 1 }),
  mk(ac, p, e) {
    const i = st2(ac),
      o = G(ac),
      an = ac.createAnalyser(),
      an2 = ac.createAnalyser();
    an.fftSize = an2.fftSize = 32768;
    i.connect(o);
    i.connect(an);
    const L = scLink(ac, an2);
    return {
      i,
      o,
      an,
      an2,
      set(q, e2) {
        p = q;
        const en = e2 || e;
        L.to(p.sc >= 0 && en?.tr[p.sc] ? en.tr[p.sc].vol : null);
      },
      kill: L.kill,
    };
  },
  ui(p, ap, h) {
    const c = cvs(200),
      NC = 480,
      A = [0, 1].map(() => ({
        mn: new Float32Array(NC),
        mx: new Float32Array(NC),
        cy: new Float64Array(NC).fill(-1),
      }));
    let last = 0,
      cor = '';
    const b1 = new Float32Array(32768),
      b2 = new Float32Array(32768);
    const ingest = (an, buf, T, k, ct, sr, per, T0) => {
      an.getFloatTimeDomainData(buf);
      const N = buf.length,
        n = Math.min(N, Math.round((ct - last) * sr) + 256);
      for (let j = N - n; j < N; j++) {
        const s = ct - (N - j) / sr - T0;
        if (s < 0) continue;
        const cyc = Math.floor(s / per),
          col = Math.min(NC - 1, Math.floor(frac(s / per) * NC)),
          v = buf[j];
        if (T.cy[col] !== cyc) {
          T.cy[col] = cyc;
          T.mn[col] = v;
          T.mx[col] = v;
        }
        if (v < T.mn[col]) T.mn[col] = v;
        if (v > T.mx[col]) T.mx[col] = v;
      }
    };
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        col = ['#59c3ff', '#ff9f43'];
      g.fillStyle = '#06090d';
      g.fillRect(0, 0, W, H);
      const per = p.len * beat();
      for (let k = 0; k <= 8; k++) {
        const x = Math.round((k / 8) * W) + 0.5;
        g.fillStyle = k % 2 ? '#ffffff0a' : '#ffffff18';
        g.fillRect(x, 0, 1, H);
      }
      g.fillStyle = '#ffffff20';
      g.fillRect(0, H / 2, W, 1);
      if (nd && ctx && playing) {
        const ct = ctx.currentTime,
          sr = ctx.sampleRate,
          T0 = songT0(ctx);
        if (last && ct - last < 1) {
          ingest(nd.an, b1, A[0], 0, ct, sr, per, T0);
          if (p.sc >= 0) ingest(nd.an2, b2, A[1], 1, ct, sr, per, T0);
        }
        last = ct;
      } else last = 0;
      A.forEach((T, k) => {
        if (k && p.sc < 0) return;
        g.fillStyle = col[k] + (k ? 'aa' : 'cc');
        for (let x = 0; x < NC; x++) {
          if (T.cy[x] < 0) continue;
          const X = (x / NC) * W,
            y0 = H / 2 - clamp(T.mx[x] * p.zoom, -1, 1) * (H / 2 - 4),
            y1 = H / 2 - clamp(T.mn[x] * p.zoom, -1, 1) * (H / 2 - 4);
          g.fillRect(X, y0, W / NC + 0.5, Math.max(1, y1 - y0));
        }
      });
      if (p.sc >= 0) {
        let s = 0,
          a = 0,
          b = 0;
        for (let x = 0; x < NC; x++) {
          const u = (A[0].mn[x] + A[0].mx[x]) / 2,
            v = (A[1].mn[x] + A[1].mx[x]) / 2;
          s += u * v;
          a += u * u;
          b += v * v;
        }
        const r = a && b ? s / Math.sqrt(a * b) : 0;
        cor =
          r > 0.2
            ? 'in fase'
            : r < -0.2
              ? 'controfase: prova a invertire la polarità o a spostare la 808'
              : 'neutro';
        g.fillStyle = r < -0.2 ? '#ff6b6b' : '#7ee08a';
        g.font = '600 12px Inter,sans-serif';
        g.fillText('correlazione ' + r.toFixed(2) + ' · ' + cor, 10, H - 10);
      }
      g.font = '500 10px Inter,sans-serif';
      g.fillStyle = col[0];
      g.fillText('questa traccia', 10, 16);
      if (p.sc >= 0) {
        g.fillStyle = col[1];
        g.fillText(tracks[p.sc]?.name || '', 110, 16);
      }
      if (!playing) {
        g.fillStyle = '#ffffff90';
        g.fillText("Avvia la riproduzione per vedere la forma d'onda.", 10, 34);
      }
    };
    live(c, paint);
    reg(c, paint);
    return [
      row(
        ...scPick(p, h, 'Confronta con'),
        el('span', 'plab', 'Finestra'),
        bRow(
          [
            [0.25, '1/16'],
            [0.5, '1/8'],
            [1, '1/4'],
            [2, '1/2'],
          ],
          () => p.len,
          v => {
            p.len = v;
            A.forEach(T => T.cy.fill(-1));
            ap();
          },
          'mini',
        ),
      ),
      c,
      kr(
        [{ k: 'zoom', l: 'Zoom', min: 0.5, max: 8, log: 1, f: v => '×' + v.toFixed(1), c: '#59c3ff' }],
        p,
        ap,
        'gr',
        's',
      ),
    ];
  },
};

/* ===================== PRT instruments pack 2 ===================== */
const deep = (a, b) => {
  const o = JSON.parse(JSON.stringify(a));
  if (b)
    Object.entries(b).forEach(([k, v]) => {
      o[k] =
        v &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        o[k] &&
        typeof o[k] === 'object' &&
        !Array.isArray(o[k])
          ? deep(o[k], v)
          : JSON.parse(JSON.stringify(v));
    });
  return o;
};
const trackOf = P => tracks.find(t => t.inst === P);
/* score notes of a track as absolute song times */
function scoreOf(P) {
  const t = trackOf(P),
    out = [];
  if (!t) return out;
  t.regions.forEach(r =>
    (r.notes || []).forEach(nt => {
      if (nt.t >= r.len) return;
      const s = r.start + nt.t;
      out.push({ s, e: s + Math.min(nt.d, r.len - nt.t), n: nt.n });
    }),
  );
  return out;
}

/* ===== 808: 808 bass, mono with glide ===== */
const OT_DEF = () => ({
  mode: 'segue',
  glide: 0.09,
  punch: 12,
  pdec: 0.045,
  dec: 1.4,
  drive: 0.35,
  tone: 1400,
  click: 0.25,
  tune: 0,
  vol: 0.8,
  root: 36,
  name: '',
});
INST.ottocento = {
  n: 'Basso 808',
  s: 'Basso 808 monofonico con glide, punch e distorsione',
  sk: 'ot',
  w: 620,
  def: OT_DEF,
  pre: {
    'Classica lunga': deep(OT_DEF(), { dec: 2.4, drive: 0.2, punch: 10, glide: 0.08 }),
    'Corta e secca': deep(OT_DEF(), { dec: 0.45, punch: 16, pdec: 0.03, click: 0.45, drive: 0.3 }),
    Distorta: deep(OT_DEF(), { dec: 1.6, drive: 0.85, tone: 2600, click: 0.35 }),
    'Scivolata lunga': deep(OT_DEF(), { glide: 0.22, dec: 2, drive: 0.4 }),
    'Sub pulito': deep(OT_DEF(), { drive: 0, tone: 500, click: 0, punch: 5, dec: 1.8 }),
  },
  mk(ac, p, dest) {
    const sum = G(ac),
      dr = shaper(ac, colorCurve(p.drive * 0.9, 0), '2x'),
      lp = BQ(ac, 'lowpass', p.tone, 0.6),
      vol = G(ac, p.vol);
    sum.connect(dr);
    dr.connect(lp);
    lp.connect(vol);
    vol.connect(dest);
    let cur = null;
    const stack = [];
    const voice = (when, n, v, dur, from, legato) => {
      const tn = n + p.tune,
        f = m2f(tn),
        g = G(ac, 0),
        srcs = [];
      let fp;
      if (p._buf) {
        const s = ac.createBufferSource();
        s.buffer = p._buf;
        const r = Math.pow(2, (tn - p.root) / 12);
        s.playbackRate.setValueAtTime(from != null ? Math.pow(2, (from + p.tune - p.root) / 12) : r, when);
        if (from != null) s.playbackRate.setTargetAtTime(r, when, Math.max(0.005, p.glide / 3));
        s.connect(g);
        srcs.push(s);
      } else {
        const o = ac.createOscillator();
        o.type = 'sine';
        fp = o.frequency;
        if (from != null) {
          fp.setValueAtTime(m2f(from + p.tune), when);
          fp.setTargetAtTime(f, when, Math.max(0.005, p.glide / 3));
        } else {
          fp.setValueAtTime(f * Math.pow(2, p.punch / 12), when);
          fp.exponentialRampToValueAtTime(f, when + Math.max(0.005, p.pdec));
        }
        o.connect(g);
        srcs.push(o);
      }
      g.connect(sum);
      const pk = 0.9 * v,
        am = g.gain;
      am.setValueAtTime(0, when);
      am.linearRampToValueAtTime(legato ? pk * 0.8 : pk, when + (legato ? 0.006 : 0.002));
      am.setTargetAtTime(0, when + 0.006, Math.max(0.02, p.dec / 4.6));
      if (!legato && p.click > 0 && !p._buf) {
        const nz = ac.createBufferSource(),
          hp = BQ(ac, 'highpass', 3000, 0.7),
          cg = G(ac, 0);
        nz.buffer = noiseBuf(ac);
        nz.connect(hp);
        hp.connect(cg);
        cg.connect(sum);
        cg.gain.setValueAtTime(p.click * 0.6 * v, when);
        cg.gain.exponentialRampToValueAtTime(0.0008, when + 0.014);
        srcs.push(nz);
      }
      srcs.forEach(s => s.start(when));
      let done = false;
      const vc = {
        n,
        end: Infinity,
        rel(at, fast) {
          if (done) return;
          done = true;
          at = Math.max(at, when + 0.003);
          am.cancelScheduledValues(at);
          am.setTargetAtTime(0, at, fast ? 0.003 : 0.025);
          const st = at + (fast ? 0.03 : 0.2);
          srcs.forEach(s => {
            try {
              s.stop(st);
            } catch (_) {}
          });
          vc.end = st;
        },
        stop() {
          srcs.forEach(s => {
            try {
              s.stop();
            } catch (_) {}
          });
        },
      };
      if (dur != null) vc.rel(when + dur);
      else {
        const st = when + p.dec * 2 + 0.5;
        srcs.forEach(s => {
          try {
            s.stop(st);
          } catch (_) {}
        });
      }
      return vc;
    };
    /* score: mono cut at the next note, glide when two notes overlap */
    const note = (when, n, v, dur) => {
      const T = when - songT0(ac),
        sc = scoreOf(p).sort((a, b) => a.s - b.s);
      let prev = null,
        next = Infinity;
      sc.forEach(x => {
        if (x.s < T - 1e-4 && x.e > T + 1e-4 && (!prev || x.s > prev.s)) prev = x;
        if (x.s > T + 1e-4 && x.s < next) next = x.s;
      });
      const leg = p.mode === 'segue' && prev && prev.n !== n,
        len = Math.min(dur, next - T);
      return voice(when, n, v, Math.max(0.02, len), leg ? prev.n : null, leg);
    };
    return {
      note,
      set(p2) {
        p = p2;
        dr.curve = colorCurve(p.drive * 0.9, 0);
        ST(lp.frequency, p.tone, ac);
        ST(vol.gain, p.vol, ac);
      },
      on(n, v) {
        const t = ac.currentTime + 0.005,
          prevN = stack.length ? stack[stack.length - 1] : null;
        const leg = p.mode === 'segue' && prevN != null;
        if (cur) cur.rel(t, true);
        stack.push(n);
        cur = voice(t, n, v, null, leg ? prevN : null, leg);
        cur.v = v;
      },
      off(n) {
        const k = stack.lastIndexOf(n);
        if (k < 0) return;
        const top = k === stack.length - 1;
        stack.splice(k, 1);
        if (!top) return;
        const t = ac.currentTime + 0.005;
        if (stack.length && p.mode === 'segue') {
          const v = cur?.v || 0.8;
          cur?.rel(t, true);
          cur = voice(t, stack[stack.length - 1], v, null, n, true);
          cur.v = v;
        } else {
          cur?.rel(t);
          cur = null;
        }
      },
      all() {
        stack.length = 0;
        cur?.rel(ac.currentTime);
        cur = null;
      },
    };
  },
  ui(p, ap, i) {
    const col = '#ff5c5c',
      c = cvs(110);
    const paint = () => {
      const [g, W, H] = fit(c);
      g.fillStyle = '#120a0a';
      g.fillRect(0, 0, W, H);
      const T = Math.max(0.6, p.dec * 1.2),
        X = t => 8 + (t / T) * (W - 16);
      g.strokeStyle = '#ffffff12';
      for (let k = 1; k < 4; k++) {
        g.beginPath();
        g.moveTo(0, (H * k) / 4);
        g.lineTo(W, (H * k) / 4);
        g.stroke();
      }
      g.beginPath();
      for (let x = 0; x <= 200; x++) {
        const t = (x / 200) * T,
          a = t < 0.002 ? t / 0.002 : Math.exp(-(t - 0.006) / Math.max(0.02, p.dec / 4.6));
        const y = H - 10 - Math.min(1, a) * (H - 24);
        x ? g.lineTo(X(t), y) : g.moveTo(X(t), y);
      }
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.stroke();
      g.beginPath();
      for (let x = 0; x <= 200; x++) {
        const t = (x / 200) * Math.min(T, 0.4),
          pt = p._buf ? 0 : p.punch * Math.pow(0.5, t / Math.max(0.005, p.pdec / 2));
        const y = 14 + (1 - pt / 24) * (H - 40) * 0.5;
        x ? g.lineTo(X(t), y) : g.moveTo(X(t), y);
      }
      g.strokeStyle = '#ffd43b';
      g.lineWidth = 1.5;
      g.stroke();
      g.lineWidth = 1;
      g.fillStyle = '#ffffffa0';
      g.font = '500 10px Inter,sans-serif';
      g.fillText('volume', W - 52, H - 4);
      g.fillStyle = '#ffd43b';
      g.fillText('punch (intonazione)', X(0) + 4, 12);
      g.fillStyle = '#ffffff80';
      g.fillText(p._buf ? 'Campione: ' + (p.name || 'caricato') : 'Suono sintetico', W - 150, 12);
    };
    reg(c, paint);
    const f = el('input');
    f.type = 'file';
    f.accept = 'audio/*';
    f.className = 'hide';
    const setBuf = (b, name) => {
      p._buf = b;
      p.name = name;
      ap();
      refresh();
    };
    f.onchange = async () => {
      const fl = f.files[0];
      if (!fl) return;
      try {
        await ensure();
        setBuf(await ctx.decodeAudioData(await fl.arrayBuffer()), fl.name.replace(/\.[^.]+$/, ''));
        status('Campione 808 caricato: ' + fl.name, 'ok');
      } catch (_) {
        status('File non leggibile.', 'err');
      }
      f.value = '';
    };
    const lb = el('button', null, 'Carica campione 808…');
    lb.onclick = () => f.click();
    const ur = el('button', null, 'Usa la regione selezionata');
    ur.onclick = () => {
      if (selR?.buf) setBuf(selR.buf, selR.name);
      else status("Seleziona prima una regione audio nell'arrangiamento.", 'err');
    };
    const sy = el('button', null, 'Suono sintetico');
    sy.onclick = () => {
      p._buf = null;
      p.name = '';
      ap();
      refresh();
    };
    return [
      c,
      row(
        bRow(
          [
            ['segue', 'Glide sulle note legate'],
            ['libero', 'Sempre ribattuto'],
          ],
          () => p.mode,
          v => {
            p.mode = v;
            ap();
          },
        ),
        el('span', 'sp'),
        lb,
        ur,
        sy,
        f,
      ),
      kr(
        [
          { k: 'glide', l: 'Glide', min: 0.01, max: 0.5, log: 1, f: ms2 },
          { k: 'punch', l: 'Punch', min: 0, max: 24, f: st },
          { k: 'pdec', l: 'Durata punch', min: 0.005, max: 0.2, log: 1, f: ms2 },
          { k: 'dec', l: 'Coda', min: 0.1, max: 5, log: 1, f: ms2 },
          { k: 'drive', l: 'Distorsione', min: 0, max: 1, f: pct },
          { k: 'tone', l: 'Tono', min: 120, max: 8000, log: 1, f: hz },
          { k: 'click', l: 'Click', min: 0, max: 1, f: pct },
          { k: 'tune', l: 'Intonazione', min: -12, max: 12, step: 1, bi: 1, f: st },
          { k: 'vol', l: 'Volume', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'cr',
        's',
      ),
      row(
        el('span', 'plab', 'nota base del campione'),
        pick(
          [...Array(37)].map((_, k) => [String(24 + k), NOTE(24 + k)]),
          () => p.root,
          v => {
            p.root = +v;
            ap();
          },
          'Nota base del campione',
        ),
        el(
          'div',
          'hint',
          "Due note che si sovrappongono scivolano una nell'altra: allunga la prima sopra la seconda nel piano roll.",
        ),
      ),
    ];
  },
};

/* ===== Choir: formant vocal chops ===== */
const VOW = {
  a: [
    [800, 1],
    [1150, 0.5],
    [2900, 0.25],
  ],
  e: [
    [400, 1],
    [1700, 0.45],
    [2600, 0.25],
  ],
  i: [
    [270, 1],
    [2140, 0.35],
    [2950, 0.25],
  ],
  o: [
    [450, 1],
    [800, 0.5],
    [2830, 0.2],
  ],
  u: [
    [325, 1],
    [700, 0.4],
    [2700, 0.15],
  ],
};
const FRASI = {
  'Nota tenuta': null,
  'Scala su': [
    [0, 'a', 0, 2],
    [2, 'e', 1, 2],
    [4, 'i', 2, 2],
    [6, 'o', 4, 2],
    [8, 'a', 4, 4],
    [12, 'u', 2, 4],
  ],
  'Chop trap': [
    [0, 'o', 0, 1],
    [1, 'o', 0, 1],
    [3, 'a', 2, 1],
    [4, 'e', 4, 2],
    [7, 'a', 2, 1],
    [8, 'o', 0, 1],
    [10, 'i', 5, 2],
    [12, 'a', 4, 3],
    [15, 'u', 2, 1],
  ],
  Richiamo: [
    [0, 'a', 4, 3],
    [3, 'a', 2, 1],
    [4, 'o', 0, 4],
    [10, 'e', -1, 2],
    [12, 'u', 0, 4],
  ],
  'Eco alto': [
    [0, 'i', 7, 1],
    [2, 'i', 7, 1],
    [4, 'e', 4, 2],
    [8, 'a', 0, 6],
    [14, 'a', -1, 2],
  ],
  'Ooh lento': [
    [0, 'u', 0, 6],
    [6, 'o', 1, 2],
    [8, 'u', 2, 8],
  ],
  Singhiozzo: [
    [0, 'e', 0, 1],
    [2, 'e', 0, 1],
    [3, 'a', 2, 1],
    [6, 'e', 0, 1],
    [8, 'i', 4, 1],
    [10, 'e', 2, 1],
    [11, 'a', 0, 1],
    [14, 'o', -2, 2],
  ],
};
const scaleStep = (n, d, key, sc) => {
  const S = SCALES[sc] || SCALES.minore,
    L = S.length,
    rel = n - key;
  let oc = Math.floor(rel / 12),
    r = ((rel % 12) + 12) % 12,
    i = 0,
    b = 99;
  S.forEach((s, k) => {
    if (Math.abs(s - r) < b) {
      b = Math.abs(s - r);
      i = k;
    }
  });
  const j = i + d,
    o2 = oc + Math.floor(j / L);
  return key + o2 * 12 + S[((j % L) + L) % L];
};
function coroVoice(ac, p, out, n, v, when, dur, vow) {
  const f = m2f(n + p.oct * 12),
    os = ac.createOscillator(),
    pu = ac.createOscillator(),
    vib = ac.createOscillator(),
    vg = G(ac, 0),
    src = G(ac, 0.5),
    nz = ac.createBufferSource(),
    ng = G(ac, p.breath * 0.5),
    g = G(ac, 0),
    srcs = [os, pu, vib, nz];
  os.type = 'sawtooth';
  pu.type = 'square';
  pu.detune.value = 7;
  [os, pu].forEach(o => {
    o.frequency.setValueAtTime(f * 0.985, when);
    o.frequency.exponentialRampToValueAtTime(f, when + 0.045);
    vg.connect(o.detune);
    o.connect(src);
  });
  vib.frequency.value = 5.4;
  vib.connect(vg);
  vg.gain.setValueAtTime(0, when);
  vg.gain.linearRampToValueAtTime(p.vib * 28, when + Math.min(0.35, dur * 0.6));
  nz.buffer = noiseBuf(ac);
  nz.loop = true;
  nz.connect(ng);
  const F = VOW[vow] || VOW.a;
  F.forEach(([ff, gg]) => {
    const bp = BQ(ac, 'bandpass', ff * p.form, (ff * p.form) / (60 + ff * 0.04)),
      bg = G(ac, gg * 2.2);
    src.connect(bp);
    ng.connect(bp);
    bp.connect(bg);
    bg.connect(g);
  });
  g.connect(out);
  const pk = 0.5 * v,
    am = g.gain;
  am.setValueAtTime(0, when);
  am.linearRampToValueAtTime(pk, when + 0.012);
  am.setTargetAtTime(pk * 0.85, when + 0.012, 0.08);
  srcs.forEach(s => s.start(when));
  let done = false;
  const vc = {
    n,
    w: when,
    end: Infinity,
    rel(at, force) {
      if (done && !force) return;
      if (done && at >= vc.end) return;
      done = true;
      at = Math.max(at, when + 0.01);
      am.cancelScheduledValues(at);
      am.setTargetAtTime(0, at, Math.max(0.005, p.rel / 4));
      const st = at + p.rel * 1.6 + 0.05;
      srcs.forEach(s => {
        try {
          s.stop(st);
        } catch (_) {}
      });
      vc.end = st;
    },
    stop() {
      srcs.forEach(s => {
        try {
          s.stop();
        } catch (_) {}
      });
    },
  };
  if (dur != null) vc.rel(when + dur);
  return vc;
}
const CO_DEF = () => ({
  frase: 'Chop trap',
  key: 0,
  scale: 'minore',
  vow: 'a',
  form: 1,
  breath: 0.18,
  vib: 0.35,
  rel: 0.12,
  oct: 0,
  vol: 0.75,
});
INST.coro = {
  n: 'Vocal Chop',
  s: 'Vocal chop e cori sintetici a formanti, con frasi a tempo',
  sk: 'co',
  w: 640,
  def: CO_DEF,
  pre: {
    'Chop trap': CO_DEF(),
    'Coro angelico': deep(CO_DEF(), {
      frase: 'Ooh lento',
      vow: 'u',
      form: 1.12,
      breath: 0.3,
      vib: 0.25,
      rel: 0.6,
      oct: 1,
    }),
    'Voce scura': deep(CO_DEF(), {
      frase: 'Richiamo',
      vow: 'o',
      form: 0.82,
      breath: 0.1,
      vib: 0.4,
      rel: 0.25,
    }),
    Singhiozzo: deep(CO_DEF(), { frase: 'Singhiozzo', form: 1.08, rel: 0.06 }),
    'Pad vocale': deep(CO_DEF(), { frase: 'Nota tenuta', vow: 'a', breath: 0.25, vib: 0.3, rel: 0.9 }),
  },
  mk(ac, p, dest) {
    const out = G(ac),
      vol = G(ac, p.vol);
    out.connect(vol);
    vol.connect(dest);
    const live2 = new Map();
    const play = (when, n, v, dur, max) => {
      const FR = FRASI[p.frase];
      if (!FR) return coroVoice(ac, p, out, n, v, when, dur, p.vow);
      const s16 = beat() / 4,
        L = 16 * s16,
        vs = [];
      for (let c0 = 0; c0 < (max || 64); c0++) {
        const base = when + c0 * L;
        if (dur != null && base >= when + dur) break;
        FR.forEach(([o, vw, d, l]) => {
          const at = base + o * s16;
          if (dur != null && at >= when + dur) return;
          const len = dur != null ? Math.min(l * s16 * 0.92, when + dur - at) : l * s16 * 0.92;
          vs.push(coroVoice(ac, p, out, scaleStep(n, d, p.key, p.scale), v, at, Math.max(0.03, len), vw));
        });
      }
      return {
        n,
        get end() {
          return Math.max(0, ...vs.map(x => x.end));
        },
        rel(at) {
          vs.forEach(x => (x.w > at ? x.stop() : x.rel(at, true)));
        },
        stop() {
          vs.forEach(x => x.stop());
        },
      };
    };
    return {
      note: (w, n, v, d) => play(w, n, v, d),
      set(p2) {
        p = p2;
        ST(vol.gain, p.vol, ac);
      },
      on(n, v) {
        live2.get(n)?.rel(ac.currentTime);
        const vc = FRASI[p.frase]
          ? play(ac.currentTime + 0.01, n, v, null, 16)
          : play(ac.currentTime + 0.005, n, v, null);
        live2.set(n, vc);
      },
      off(n) {
        const vc = live2.get(n);
        if (vc) {
          vc.rel(ac.currentTime);
          live2.delete(n);
        }
      },
      all() {
        live2.forEach(x => x.rel(ac.currentTime));
        live2.clear();
      },
    };
  },
  ui(p, ap, i) {
    const col = '#c08bff',
      c = cvs(96),
      VC = { a: '#ff8787', e: '#ffd43b', i: '#69db7c', o: '#4dabf7', u: '#c08bff' };
    const paint = () => {
      const [g, W, H] = fit(c);
      g.fillStyle = '#100c16';
      g.fillRect(0, 0, W, H);
      const FR = FRASI[p.frase],
        X = s => 6 + (s / 16) * (W - 12);
      for (let s = 0; s <= 16; s++) {
        g.fillStyle = s % 4 ? '#ffffff0d' : '#ffffff22';
        g.fillRect(Math.round(X(s)), 0, 1, H - 14);
      }
      if (!FR) {
        g.fillStyle = VC[p.vow];
        g.fillRect(X(0), H / 2 - 8, X(16) - X(0), 14);
        g.fillStyle = '#000';
        g.font = '700 10px Inter,sans-serif';
        g.fillText(p.vow.toUpperCase() + ' tenuta per tutta la nota', X(0) + 6, H / 2 + 3);
      } else {
        const ds = FR.map(x => x[2]),
          lo = Math.min(...ds, 0),
          hi = Math.max(...ds, 1),
          Y = d => 8 + (1 - (d - lo) / (hi - lo || 1)) * (H - 40);
        FR.forEach(([o, vw, d, l]) => {
          g.fillStyle = VC[vw];
          g.fillRect(X(o) + 1, Y(d), X(o + l) - X(o) - 2, 12);
          g.fillStyle = '#000';
          g.font = '700 9px Inter,sans-serif';
          g.fillText(vw.toUpperCase(), X(o) + 4, Y(d) + 9);
        });
      }
      g.fillStyle = '#ffffff90';
      g.font = '500 10px Inter,sans-serif';
      g.fillText('1 battuta · tonalità ' + KEYS[p.key] + ' ' + p.scale, 6, H - 3);
    };
    reg(c, paint);
    return [
      c,
      row(
        el('span', 'plab', 'Frase'),
        pick(
          Object.keys(FRASI).map(k => [k, k]),
          () => p.frase,
          v => {
            p.frase = v;
            ap();
          },
          'Frase',
        ),
        el('span', 'plab', 'Tonalità'),
        pick(
          KEYS.map((k, j) => [String(j), k]),
          () => p.key,
          v => {
            p.key = +v;
            ap();
          },
          'Tonalità',
        ),
        pick(
          Object.keys(SCALES).map(k => [k, k]),
          () => p.scale,
          v => {
            p.scale = v;
            ap();
          },
          'Scala',
        ),
      ),
      row(
        el('span', 'plab', 'Vocale della nota tenuta'),
        bRow(
          Object.keys(VOW).map(k => [k, k.toUpperCase()]),
          () => p.vow,
          v => {
            p.vow = v;
            ap();
          },
          'mini',
        ),
      ),
      kr(
        [
          { k: 'form', l: 'Formanti', min: 0.7, max: 1.35, f: v => '×' + v.toFixed(2) },
          { k: 'breath', l: 'Respiro', min: 0, max: 1, f: pct },
          { k: 'vib', l: 'Vibrato', min: 0, max: 1, f: pct },
          { k: 'rel', l: 'Rilascio', min: 0.02, max: 2, log: 1, f: ms2 },
          { k: 'oct', l: 'Ottava', min: -2, max: 2, step: 1, bi: 1, f: v => (v > 0 ? '+' : '') + v },
          { k: 'vol', l: 'Volume', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'au',
        's',
      ),
      el(
        'div',
        'hint',
        'Ogni nota avvia la frase a tempo di BPM, trasposta sulla nota e tenuta nella tonalità scelta. Voci sintetiche, non campioni registrati.',
      ),
    ];
  },
};

/* ===== arpeggiator for Mermaid and Galleon ===== */
const ARP0 = () => ({ on: 0, mode: 'su', rate: 0.25, oct: 1, gate: 0.7 });
['sirena', 'galeone'].forEach(k => {
  const d = INST[k].def;
  INST[k].def = () => ({ ...d(), arp: ARP0() });
});
const hash1 = x => {
  x = Math.imul(x ^ 61, 0x27d4eb2d);
  x ^= x >>> 15;
  return x >>> 0;
};
function arpSeq(chord, A) {
  const ext = [];
  for (let o = 0; o < Math.max(1, A.oct); o++) chord.forEach(n => ext.push({ b: n, n: n + 12 * o }));
  if (A.mode === 'giù') ext.reverse();
  else if (A.mode === 'su-giù' && ext.length > 2) ext.push(...ext.slice(1, -1).reverse());
  return ext;
}
const arpPickAt = (seq, idx, A) =>
  A.mode === 'casuale' ? seq[hash1(idx) % seq.length] : seq[((idx % seq.length) + seq.length) % seq.length];
/* la voce giusta per lo strumento: solo Leviathan ha i collegamenti di modulazione */
const voxOf = P => (P.mat ? lvVoice : synthVoice);
function arpNote(ac, P, out, n, v, when, dur) {
  const A = P.arp,
    g = A.rate * beat(),
    T0 = songT0(ac),
    st = when - T0,
    sc = scoreOf(P),
    vs = [];
  for (let k = Math.ceil(st / g - 1e-6); k * g < st + dur - 1e-6; k++) {
    const T = k * g,
      chord = [...new Set(sc.filter(x => x.s <= T + 1e-4 && x.e > T + 1e-4).map(x => x.n))].sort(
        (a, b) => a - b,
      );
    if (!chord.includes(n)) continue;
    const at = T0 + T,
      len = Math.min(g * A.gate, st + dur - T);
    if (len < 0.01) continue;
    if (A.mode === 'accordo') {
      for (let o = 0; o < Math.max(1, A.oct); o++)
        vs.push(voxOf(P)(ac, P, out, n + 12 * o, v, at, len, null));
      continue;
    }
    const e = arpPickAt(arpSeq(chord, A), k, A);
    if (e && e.b === n) vs.push(voxOf(P)(ac, P, out, e.n, v, at, len, null));
  }
  return {
    n,
    get end() {
      return Math.max(0, ...vs.map(x => x.end));
    },
    stop() {
      vs.forEach(x => x.stop());
    },
  };
}
function arpLive(ac, getP, out) {
  const held = new Map();
  let tm = null,
    nextK = null;
  const tick = () => {
    const P = getP(),
      A = P.arp;
    if (!held.size || !A?.on) {
      clearInterval(tm);
      tm = null;
      return;
    }
    const g = A.rate * beat(),
      T0 = songT0(ac);
    if (nextK == null) nextK = Math.ceil((ac.currentTime + 0.02 - T0) / g);
    while (T0 + nextK * g < ac.currentTime + 0.12) {
      const at = Math.max(ac.currentTime + 0.005, T0 + nextK * g),
        chord = [...held.keys()].sort((a, b) => a - b),
        len = g * A.gate;
      if (A.mode === 'accordo')
        chord.forEach(n => {
          for (let o = 0; o < Math.max(1, A.oct); o++)
            voxOf(P)(ac, P, out, n + 12 * o, held.get(n), at, len, null);
        });
      else {
        const e = arpPickAt(arpSeq(chord, A), nextK, A);
        if (e) voxOf(P)(ac, P, out, e.n, held.get(e.b) || 0.8, at, len, null);
      }
      nextK++;
    }
  };
  return {
    has: n => held.has(n),
    on(n, v) {
      held.set(n, v);
      if (!tm) {
        nextK = null;
        tick();
        tm = setInterval(tick, 25);
      }
    },
    off(n) {
      held.delete(n);
      if (!held.size) {
        clearInterval(tm);
        tm = null;
      }
    },
    all() {
      held.clear();
      clearInterval(tm);
      tm = null;
    },
  };
}
const arpGrp = (P, ap, col, sk) => {
  if (!P.arp) P.arp = ARP0();
  const A = P.arp;
  return grp(
    'Arpeggiatore',
    row(
      tgl(
        'Attivo',
        () => A.on,
        v => {
          A.on = v ? 1 : 0;
          ap();
        },
      ),
      pick(
        [
          ['su', 'Su'],
          ['giù', 'Giù'],
          ['su-giù', 'Su e giù'],
          ['casuale', 'Casuale'],
          ['accordo', 'Accordo ritmico'],
        ],
        () => A.mode,
        v => {
          A.mode = v;
          ap();
        },
        'Modo arpeggio',
      ),
      pick(
        [
          ['0.125', '1/32'],
          ['0.25', '1/16'],
          ['0.3333333333333333', '1/8 terz.'],
          ['0.5', '1/8'],
          ['1', '1/4'],
        ],
        () => A.rate,
        v => {
          A.rate = +v;
          ap();
        },
        'Passo arpeggio',
      ),
    ),
    kr(
      [
        { k: 'oct', l: 'Ottave', min: 1, max: 3, step: 1, f: v => v + ' ott' },
        { k: 'gate', l: 'Durata', min: 0.1, max: 1, f: pct },
      ].map(d => ({ ...d, c: col })),
      A,
      ap,
      sk,
      's',
    ),
  );
};

/* ===== extra presets for Mermaid and Galleon ===== */
(() => {
  const S = INST.sirena,
    Gl = INST.galeone,
    sd = S.def(),
    gd = Gl.def();
  delete sd.arp;
  delete gd.arp;
  Object.assign(S.pre, {
    'Basso reese': deep(sd, {
      o: [
        osc0({ wt: 'base', pos: 0.66, pos2: 0.66, mov: 1, uni: 3, det: 18, spr: 0.2, lvl: 0.8, oct: -1 }),
        osc0({
          wt: 'base',
          pos: 0.66,
          pos2: 0.66,
          mov: 1,
          uni: 3,
          det: 32,
          spr: 0.3,
          lvl: 0.6,
          oct: -1,
          fine: -12,
        }),
      ],
      sub: 0.35,
      glide: 0.03,
      flt: { cut: 1100, res: 2, env: 0.6, drive: 0.4, kt: 0.3, slope: 24 },
      ae: { a: 0.005, d: 0.5, s: 0.9, r: 0.2 },
      lfo: { rate: 0.25, amt: 0.25, dst: 'cut' },
      vol: 0.65,
    }),
    'Pad oscuro': deep(sd, {
      o: [
        osc0({ wt: 'vocale', pos: 0.1, pos2: 0.5, mov: 6, uni: 5, det: 14, spr: 1, lvl: 0.6, oct: -1 }),
        osc0({ wt: 'organo', pos: 0.6, pos2: 0.2, mov: 5, uni: 3, det: 8, spr: 0.8, lvl: 0.4 }),
      ],
      noise: 0.04,
      flt: { cut: 1400, res: 1.4, env: 0.4, kt: 0.2, slope: 24 },
      ae: { a: 1.8, d: 2, s: 0.85, r: 3 },
      fe: { a: 2, d: 2, s: 0.6, r: 3 },
      lfo: { rate: 0.12, amt: 0.2, dst: 'cut' },
      vol: 0.6,
    }),
    'Campana trap': deep(sd, {
      o: [
        osc0({ wt: 'metallo', pos: 0.45, pos2: 0.1, mov: 0.8, uni: 1, lvl: 0.6, oct: 1 }),
        osc0({ wt: 'base', pos: 0, pos2: 0, mov: 1, lvl: 0.35, oct: 2 }),
      ],
      flt: { cut: 9000, res: 0.8, env: 0, kt: 0 },
      ae: { a: 0.001, d: 0.9, s: 0, r: 0.9 },
      vol: 0.55,
    }),
    'Lead pluck': deep(sd, {
      o: [
        osc0({ wt: 'digitale', pos: 0.4, pos2: 0.4, mov: 1, uni: 3, det: 12, spr: 0.6, lvl: 0.7 }),
        osc0({ on: 0, wt: 'base', pos: 0.5, pos2: 0.5, mov: 1 }),
      ],
      flt: { cut: 900, res: 3, env: 4, kt: 0.5, slope: 24 },
      ae: { a: 0.002, d: 0.35, s: 0.15, r: 0.3 },
      fe: { a: 0.001, d: 0.22, s: 0, r: 0.2 },
      vol: 0.6,
    }),
    'Arpeggio cristallo': deep(sd, {
      o: [
        osc0({ wt: 'metallo', pos: 0.25, pos2: 0.25, mov: 1, uni: 2, det: 8, spr: 0.7, lvl: 0.6 }),
        osc0({ wt: 'base', pos: 0.1, pos2: 0.1, mov: 1, oct: 1, lvl: 0.3 }),
      ],
      flt: { cut: 5000, res: 1.5, env: 1.2, kt: 0.4 },
      ae: { a: 0.002, d: 0.3, s: 0.2, r: 0.35 },
      fe: { a: 0.001, d: 0.2, s: 0.2, r: 0.3 },
      arp: { on: 1, mode: 'su-giù', rate: 0.25, oct: 2, gate: 0.6 },
      vol: 0.85,
    }),
  });
  Object.assign(Gl.pre, {
    'Piano elettrico FM': deep(gd, {
      o: [osc0({ wave: 'sine', pw: 0.5, lvl: 0.8 }), osc0({ wave: 'sine', pw: 0.5, oct: 1, lvl: 0 })],
      fm: 0.35,
      drift: 0.1,
      cho: 0.45,
      flt: { type: 'lowpass', cut: 6000, res: 0.7, env: 0.3, drive: 0.1, kt: 0.3, slope: 12 },
      ae: { a: 0.002, d: 1.6, s: 0.15, r: 0.5 },
      fe: { a: 0.002, d: 0.6, s: 0.3, r: 0.4 },
      lfo: { rate: 4.5, amt: 0.06, dst: 'amp' },
      vol: 0.65,
    }),
    'Chitarra sintetica': deep(gd, {
      o: [
        osc0({ wave: 'pulse', pw: 0.22, lvl: 0.7 }),
        osc0({ wave: 'sawtooth', pw: 0.5, fine: 5, lvl: 0.4 }),
      ],
      cho: 0.3,
      flt: { cut: 1200, res: 2.5, env: 3, drive: 0.35, kt: 0.6, slope: 24 },
      ae: { a: 0.002, d: 0.6, s: 0.25, r: 0.35 },
      fe: { a: 0.001, d: 0.25, s: 0.1, r: 0.3 },
      vol: 0.6,
    }),
    'Archi larghi': deep(gd, {
      o: [
        osc0({ wave: 'sawtooth', pw: 0.5, lvl: 0.6 }),
        osc0({ wave: 'sawtooth', pw: 0.5, fine: -11, lvl: 0.55 }),
      ],
      drift: 0.6,
      cho: 1,
      flt: { cut: 2600, res: 0.9, env: 0.4, drive: 0, kt: 0.4, slope: 12 },
      ae: { a: 0.9, d: 1.5, s: 0.9, r: 1.8 },
      fe: { a: 1, d: 1, s: 0.7, r: 1.5 },
      lfo: { rate: 0.25, amt: 0.06, dst: 'cut' },
      vol: 0.55,
    }),
    'Basso sub morbido': deep(gd, {
      o: [
        osc0({ wave: 'triangle', pw: 0.5, lvl: 0.9, oct: -1 }),
        osc0({ wave: 'sine', pw: 0.5, oct: -2, lvl: 0.6 }),
      ],
      cho: 0,
      drift: 0.1,
      glide: 0.04,
      flt: { cut: 700, res: 1, env: 0.5, drive: 0.2, kt: 0.2, slope: 24 },
      ae: { a: 0.004, d: 0.4, s: 0.85, r: 0.15 },
      vol: 0.75,
    }),
    'Brass sintetico': deep(gd, {
      o: [
        osc0({ wave: 'sawtooth', pw: 0.5, lvl: 0.7 }),
        osc0({ wave: 'sawtooth', pw: 0.5, fine: 6, lvl: 0.6 }),
      ],
      cho: 0.25,
      flt: { cut: 700, res: 1.5, env: 2.6, drive: 0.2, kt: 0.5, slope: 24 },
      ae: { a: 0.04, d: 0.5, s: 0.75, r: 0.3 },
      fe: { a: 0.08, d: 0.45, s: 0.45, r: 0.3 },
      vol: 0.6,
    }),
    'Arpeggio anni 80': deep(gd, {
      o: [
        osc0({ wave: 'square', pw: 0.5, lvl: 0.6 }),
        osc0({ wave: 'sawtooth', pw: 0.5, fine: 7, lvl: 0.4, oct: 1 }),
      ],
      cho: 0.6,
      flt: { cut: 1800, res: 5, env: 2, drive: 0.2, kt: 0.5, slope: 24 },
      ae: { a: 0.002, d: 0.2, s: 0.3, r: 0.15 },
      fe: { a: 0.001, d: 0.15, s: 0.1, r: 0.15 },
      arp: { on: 1, mode: 'su', rate: 0.25, oct: 2, gate: 0.55 },
      vol: 0.55,
    }),
  });
  [S, Gl].forEach(I =>
    Object.values(I.pre).forEach(x => {
      if (!x.arp) x.arp = ARP0();
    }),
  );
})();

/* ===== «Libreria suoni» ===== */
const LIB = [
  [
    'Bassi',
    [
      ['ottocento', 'Classica lunga'],
      ['ottocento', 'Corta e secca'],
      ['ottocento', 'Distorta'],
      ['ottocento', 'Scivolata lunga'],
      ['ottocento', 'Sub pulito'],
      ['sirena', 'Basso ruggito'],
      ['sirena', 'Basso reese'],
      ['galeone', 'Basso acido'],
      ['galeone', 'Basso sub morbido'],
    ],
  ],
  [
    'Pad e atmosfere',
    [
      ['sirena', 'Pad vocale'],
      ['sirena', 'Pad oscuro'],
      ['galeone', 'Archi vintage'],
      ['galeone', 'Archi larghi'],
      ['coro', 'Coro angelico'],
      ['coro', 'Pad vocale'],
    ],
  ],
  [
    'Lead',
    [
      ['sirena', 'Supersaw'],
      ['sirena', 'Lead pluck'],
      ['galeone', 'Lead caldo'],
      ['galeone', 'Brass sintetico'],
      ['galeone', 'Chitarra sintetica'],
    ],
  ],
  [
    'Tasti e campane',
    [
      ['galeone', 'Piano elettrico FM'],
      ['galeone', 'Campana FM'],
      ['sirena', 'Campana digitale'],
      ['sirena', 'Campana trap'],
      ['stiva', ''],
    ],
  ],
  [
    'Arpeggi',
    [
      ['sirena', 'Arpeggio cristallo'],
      ['galeone', 'Arpeggio anni 80'],
    ],
  ],
  [
    'Cori e vocal chop',
    [
      ['coro', 'Chop trap'],
      ['coro', 'Voce scura'],
      ['coro', 'Singhiozzo'],
    ],
  ],
  ['Batterie', Object.keys(RITMI).map(r => ['tamburo', '#' + r])],
];
/* mio: i valori di un suono salvato da chi usa l'app */
function libAdd(k, pn, mio) {
  addTrack(k);
  const i = sel,
    t = tracks[i];
  if (!t?.inst) return;
  if (pn && pn[0] === '#') {
    const p = t.inst,
      R = RITMI[pn.slice(1)];
    p.pat.forEach(r => r.fill(0));
    Object.entries(R).forEach(([kk, ss]) =>
      ss.forEach(s => {
        const [a, c] = Array.isArray(s) ? s : [s, 1];
        p.pat[kk][a] = c;
      }),
    );
    t.name = 'Batteria ' + pn.slice(1);
  } else if (mio || (pn && INST[k].pre?.[pn])) {
    Object.assign(t.inst, mio || JSON.parse(JSON.stringify(INST[k].pre[pn])));
    E?.tr[i]?.inst?.set(t.inst);
    t.name = pn;
  }
  wins['inst' + i]?.rebuild();
  renderAll();
  refresh();
  status('Suono aggiunto: ' + t.name + '.', 'ok');
}
let libStop = null;
async function libPlay(k, pn, mio) {
  await ensure();
  /* un ascolto per volta */
  libStop?.();
  const g = G(ctx, 0.9);
  g.connect(liveOut());
  const p = JSON.parse(JSON.stringify(INST[k].def()));
  if (mio) Object.assign(p, deepCopy(mio));
  else if (pn && pn[0] !== '#' && INST[k].pre?.[pn])
    Object.assign(p, JSON.parse(JSON.stringify(INST[k].pre[pn])));
  const I = INST[k].mk(ctx, p, g, E);
  I.set(p);
  const t = ctx.currentTime + 0.05,
    b = beat();
  if (k === 'tamburo') {
    const R = pn ? RITMI[pn.slice(1)] : {};
    Object.entries(R).forEach(([kk, ss]) =>
      ss.forEach(s => {
        const [a, c] = Array.isArray(s) ? s : [s, 1];
        for (let j = 0; j < c; j++) I.note(t + (a * b) / 4 + (j * b) / 4 / c, 36 + +kk, 0.85);
      }),
    );
  } else if (k === 'ottocento') {
    [
      [0, 36, 0.9],
      [1.5, 36, 0.4],
      [2, 43, 0.9],
      [3, 41, 0.9],
    ].forEach(([o, n, d]) => I.note(t + o * b, n, 0.9, d * b));
  } else if (k === 'coro' || p.solo) I.note(t, 60, 0.85, b * 4);
  else if (p.mat && p.o[0].oct < 0 && !p.arp.on)
    [48, 48, 51, 46].forEach((n, j) => I.note(t + j * b, n, 0.85, b * 0.95));
  else if (p.arp?.on) {
    const A = p.arp,
      gS = A.rate * b;
    for (let s = 0; s < 16; s++) {
      const e = arpPickAt(arpSeq([60, 64, 67], A), s, A);
      voxOf(p)(ctx, p, g, e.n, 0.8, t + s * gS, gS * A.gate, null);
    }
  } else {
    const low = /Bass|Sub|808/.test(pn) ? -24 : 0;
    [
      [0, [60, 64, 67]],
      [1, [57, 60, 64]],
      [2, [53, 57, 60]],
      [3, [55, 59, 62]],
    ].forEach(([o, ch]) => ch.forEach(n => I.note(t + o * b, n + low, 0.75, b * 0.9)));
  }
  const via = () => {
    clearTimeout(tm);
    if (libStop === via) libStop = null;
    ST(g.gain, 0, ctx);
    setTimeout(() => {
      try {
        I.all?.();
        g.disconnect();
      } catch (_) {}
    }, 120);
  };
  const tm = setTimeout(via, (b * 4 + 3) * 1000);
  libStop = via;
}
function openLib() {
  let q = '';
  shell('lib', {
    n: 'Libreria suoni',
    sk: 'lb',
    w: 680,
    title: 'Libreria suoni',
    body: () => {
      const box = el('div', 'libx'),
        srch = el('input');
      srch.type = 'search';
      srch.placeholder = 'Cerca un suono…';
      srch.setAttribute('aria-label', 'Cerca un suono');
      srch.value = q;
      const fill = () => {
        box.replaceChildren();
        const mie = miSezione(q);
        if (mie) box.append(mie);
        LIB.forEach(([cat, items]) => {
          const its = items.filter(([k, pn]) =>
            (INST[k].n + ' ' + pn + ' ' + cat).toLowerCase().includes(q.toLowerCase()),
          );
          if (!its.length) return;
          const sec = el('div', 'libc');
          sec.append(el('div', 'pgt', cat + ' · ' + its.length));
          const gr = el('div', 'libg');
          its.forEach(([k, pn]) => {
            const it = el('div', 'libi'),
              nm = pn ? pn.replace(/^#/, 'Ritmo ') : INST[k].n + ' (base)',
              pl = el('button', 'ib libp', '▶');
            pl.title = 'Ascolta';
            pl.setAttribute('aria-label', 'Ascolta ' + nm);
            pl.onclick = ev => {
              ev.stopPropagation();
              libPlay(k, pn);
            };
            const ad = el('button', 'libn');
            ad.append(el('b', null, nm), el('span', null, INST[k].n));
            ad.onclick = () => libAdd(k, pn);
            ad.title = 'Aggiungi come nuova traccia';
            it.append(pl, ad);
            gr.append(it);
          });
          sec.append(gr);
          box.append(sec);
        });
        if (!box.children.length) box.append(el('div', 'hint', 'Nessun suono trovato.'));
      };
      srch.oninput = () => {
        q = srch.value;
        fill();
      };
      fill();
      const dl = el('button', 'acc', 'Scarica altri suoni…');
      dl.onclick = openStore;
      const im = el('button', null, 'Apri un suono ricevuto…');
      im.title = 'Un file .prtsuono che ti ha mandato qualcuno';
      im.onclick = () => {
        const f = el('input');
        f.type = 'file';
        f.accept = '.prtsuono';
        f.multiple = true;
        f.onchange = async () => {
          for (const x of f.files) await miImporta(x);
        };
        f.click();
      };
      return [
        nameRow(
          'Libreria suoni',
          'Preset pronti degli strumenti PRT: ▶ per ascoltare, clic sul nome per creare la traccia',
        ),
        row(srch, dl, im),
        box,
      ];
    },
  });
}

/* ===================== 5 motori DSP: plugin simili uniti in uno solo ===================== */
const SUB = Object.assign({}, FX),
  IN_ENGINE = {};
const bindOn = p =>
  Object.values(p.s || {}).forEach(s => {
    const d = Object.getOwnPropertyDescriptor(s, 'on');
    if (!d || !d.get)
      Object.defineProperty(s, 'on', { get: () => p.on, configurable: true, enumerable: false });
  });
function mergedFx(key, n, s, modes) {
  const keys = modes.map(m => m[0]),
    lab = k => modes.find(m => m[0] === k)[1],
    defs = () => Object.fromEntries(keys.map(k => [k, SUB[k].def()]));
  const F = {
    n,
    s,
    modes,
    sk: SUB[keys[0]].sk,
    w: SUB[keys[0]].w,
    tick: keys.some(k => SUB[k].tick),
    needs: p => !!SUB[p.mode]?.tick,
    def: () => ({ mode: keys[0], s: defs() }),
    pre: {},
    mk(ac, p, e) {
      const i = G(ac),
        o = G(ac);
      let cur = null,
        inner = null;
      return {
        i,
        o,
        get inner() {
          return inner;
        },
        set(q, e2) {
          p = q;
          bindOn(p);
          const en = e2 || e;
          if (cur !== p.mode || !inner) {
            if (inner) {
              try {
                i.disconnect(inner.i);
              } catch (_) {}
              try {
                inner.o.disconnect();
              } catch (_) {}
              inner.kill?.();
            }
            cur = p.mode;
            inner = SUB[cur].mk(ac, p.s[cur], en);
            i.connect(inner.i);
            inner.o.connect(o);
          }
          inner.set(p.s[cur], en);
        },
        tick() {
          inner?.tick?.();
        },
        sync() {
          inner?.sync?.();
        },
        kill() {
          inner?.kill?.();
        },
      };
    },
    ui(p, ap, h) {
      bindOn(p);
      const S = SUB[p.mode],
        W = wins['fx' + p.id];
      if (W) {
        W.className = 'pw sk-' + S.sk;
        W.style.width = S.w + 'px';
        const r = W.getBoundingClientRect();
        if (r.right > innerWidth - 8) W.style.left = Math.max(8, innerWidth - 8 - r.width) + 'px';
      }
      const tabs = bRow(
        modes,
        () => p.mode,
        v => {
          if (v === p.mode) return;
          p.mode = v;
          ap();
          wins['fx' + p.id]?.rebuild();
        },
        'etabs',
      );
      tabs.setAttribute('role', 'tablist');
      return [
        tabs,
        el('div', 'emode', lab(p.mode) + ': ' + S.s.charAt(0).toLowerCase() + S.s.slice(1)),
        ...S.ui(p.s[p.mode], ap, { ...h, nd: () => h.nd()?.inner }),
      ];
    },
  };
  keys.forEach(k => {
    Object.entries(SUB[k].pre || {}).forEach(([pn, v]) => {
      F.pre[lab(k) + ' · ' + pn] = { mode: k, s: { ...defs(), [k]: JSON.parse(JSON.stringify(v)) } };
    });
    IN_ENGINE[k] = key;
    delete FX[k];
  });
  FX[key] = F;
  return key;
}
const ENGINES = [
  [
    '1 · Pitch Correction & Auto-Tune Engine',
    [
      mergedFx(
        'sintonia',
        'Parrot',
        'Intonazione: correzione automatica, trasposizione con formanti e raddoppio',
        [
          ['sintonia', 'Correzione'],
          ['pappagallo', 'Trasposizione e formanti'],
          ['gemelli', 'Raddoppio'],
        ],
      ),
    ],
  ],
  [
    '2 · Time & Buffer Engine',
    [
      mergedFx('richiamo', 'Siren', 'Delay: nastro, analogico, digitale, ping-pong e dub', [
        ['richiamo', 'Delay'],
        ['scogliera', 'Dub'],
      ]),
      mergedFx('marea', 'Tide', 'Modulazione a tempo di BPM: ritmo, pompa e auto-pan', [
        ['marea', 'Ritmo'],
        ['pompa', 'Pompa sidechain'],
        ['pendolo', 'Auto-pan'],
      ]),
      mergedFx('freno', 'Cthulhu', 'Velocità del nastro: frenata e mezzo tempo', [
        ['freno', 'Frenata'],
        ['bonaccia', 'Mezzo tempo'],
      ]),
    ],
  ],
  [
    '3 · Saturation & Harmonics Engine',
    [
      mergedFx('fornace', 'Kraken', 'Saturazione, multibanda, clipper e armoniche dei sub', [
        ['fornace', 'Saturazione'],
        ['forgia', 'Multibanda'],
        ['mannaia', 'Clipper'],
        ['fondale', 'Armoniche sub'],
      ]),
      mergedFx('polvere', 'Tempest', 'Colore lo-fi: vintage, telefono e radio', [
        ['polvere', 'Vintage'],
        ['radiolina', 'Telefono e radio'],
      ]),
      'cannone',
    ],
  ],
  [
    '4 · Dynamics Engine',
    [
      mergedFx('ciurma', 'Atlas', 'Compressione: 7 circuiti, catena voce, multibanda e livellatore', [
        ['ciurma', 'Compressore'],
        ['gola', 'Catena voce'],
        ['uragano', 'Multibanda'],
        ['timone', 'Livellatore'],
      ]),
      mergedFx('cancello', 'Medusa', 'Inviluppo: gate, expander e transienti', [
        ['cancello', 'Gate'],
        ['colpo', 'Transienti'],
      ]),
      'tesoro',
    ],
  ],
  [
    '5 · Filter, Space & Spectral Engine',
    [
      mergedFx('bussola', 'Compass', 'Equalizzazione: EQ dinamico a 8 bande e aria', [
        ['bussola', 'EQ dinamico'],
        ['brezza', 'Aria'],
      ]),
      mergedFx('quiete', 'Cetus', 'Spettrale: risonanze, de-esser e spazio per la voce', [
        ['quiete', 'Risonanze'],
        ['sibilo', 'De-esser'],
        ['varco', 'Ducker spettrale'],
      ]),
      mergedFx('abisso', 'Abyss', 'Riverbero: algoritmico e a convoluzione', [
        ['abisso', 'Algoritmico'],
        ['grotta', 'Convoluzione'],
      ]),
      'orizzonte',
      mergedFx('vedetta', 'Nautilus', 'Misura: spettro, loudness LUFS e oscilloscopio a tempo', [
        ['vedetta', 'Spettro'],
        ['scandaglio', 'LUFS'],
        ['oblo', 'Oscilloscopio'],
      ]),
    ],
  ],
];
CATS.length = 0;
ENGINES.forEach(([h, ks]) => CATS.push([h, ks]));
const fxTick = p => {
  const F = FX[p.k];
  return F.needs ? F.needs(p) : !!F.tick;
};

/* ---------- AI: impostazioni e modelli linguistici ---------- */
/* ogni fornitore ha la sua chiave e il suo modello: la chiave di uno non parte mai verso l'altro */
const AIS = {
  prov: 'aperto',
  keys: { anthropic: '', openai: '' },
  models: { anthropic: '', openai: '' },
  remember: false,
};
function aiLoad(v) {
  const str = x => (typeof x === 'string' ? x.slice(0, 400) : '');
  if (!v || typeof v !== 'object') return;
  AIS.prov = str(v.prov) || AIS.prov;
  AIS.remember = v.remember === true;
  Object.keys(AIS.keys).forEach(p => {
    AIS.keys[p] = str(v.keys?.[p]);
    AIS.models[p] = str(v.models?.[p]);
  });
  if (v.keys) return;
  /* formato vecchio, una chiave sola: il fornitore si riconosce da come comincia */
  const k = str(v.key).trim(),
    m = str(v.model).trim(),
    p = /^sk-ant-/.test(k) ? 'anthropic' : /^sk-/.test(k) ? 'openai' : str(v.prov),
    pm = /^claude/i.test(m) ? 'anthropic' : /^(gpt|chatgpt|o\d)/i.test(m) ? 'openai' : p;
  if (Object.hasOwn(AIS.keys, p)) AIS.keys[p] = k;
  if (Object.hasOwn(AIS.models, pm)) AIS.models[pm] = m;
}
try {
  aiLoad(JSON.parse(localStorage.getItem('prt.ai') || 'null'));
  AIS.prov = localStorage.getItem('prt.ai.prov') || AIS.prov;
  if (!['aperto', 'locale', 'anthropic', 'openai'].includes(AIS.prov)) AIS.prov = 'aperto';
} catch (_) {}
const aiSave = () => {
  try {
    localStorage.setItem('prt.ai.prov', AIS.prov);
    if (AIS.remember) localStorage.setItem('prt.ai', JSON.stringify(AIS));
    else localStorage.removeItem('prt.ai');
  } catch (_) {}
};
const PROV = [
  ['aperto', 'IA open source (gratis, su questo computer)'],
  ['locale', 'Solo motore locale (regole musicali)'],
  ['anthropic', 'Anthropic API (con chiave)'],
  ['openai', 'OpenAI API (con chiave)'],
];
function aiMode() {
  if (AIS.prov === 'aperto') return oaOn() ? 'aperto' : 'locale';
  if ((AIS.prov === 'anthropic' || AIS.prov === 'openai') && AIS.keys[AIS.prov].trim()) return AIS.prov;
  return 'locale';
}
const aiLabel = () =>
  ({ locale: 'Motore locale', aperto: 'IA open source', anthropic: 'Anthropic API', openai: 'OpenAI API' })[aiMode()];
const aiKey = () => aiMode() === 'anthropic' || aiMode() === 'openai';
function parseJ(t) {
  t = String(t || '');
  const a = t.indexOf('{'),
    b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('la risposta non contiene JSON');
  return JSON.parse(t.slice(a, b + 1));
}
const LLM_MS = 120000;
async function llmJSON(sys, usr) {
  const m = aiMode(),
    signal = AbortSignal.timeout?.(LLM_MS);
  if (m === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': AIS.keys.anthropic.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: AIS.models.anthropic.trim() || 'claude-sonnet-5-5',
        max_tokens: 4096,
        system: sys,
        messages: [{ role: 'user', content: usr }],
      }),
    });
    if (!r.ok) throw new Error('Anthropic ha risposto ' + r.status);
    const j = await r.json();
    return parseJ((j.content || []).map(c => c.text || '').join(''));
  }
  if (m === 'openai') {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + AIS.keys.openai.trim() },
      body: JSON.stringify({
        model: AIS.models.openai.trim() || 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: usr },
        ],
      }),
    });
    if (!r.ok) throw new Error('OpenAI ha risposto ' + r.status);
    const j = await r.json();
    return parseJ(j.choices?.[0]?.message?.content);
  }
  throw new Error('locale');
}
const llmErr = e => {
  const m = String(e?.message || e?.code || e);
  if (e?.name === 'TimeoutError') return 'nessuna risposta entro ' + LLM_MS / 60000 + ' minuti';
  return /fetch|network|load failed/i.test(m)
    ? 'connessione non riuscita: controlla internet e riprova'
    : m;
};
function openAISet() {
  shell('aiset', {
    n: 'Impostazioni IA',
    sk: 'ai',
    w: 470,
    title: 'Impostazioni IA',
    close: tabOn,
    body: () => {
      const root = el('div', 'ai'),
        sel2 = pick(
          PROV,
          () => AIS.prov,
          v => {
            AIS.prov = v;
            aiSave();
            wins.aiset?.rebuild();
            refresh();
          },
          'Motore IA',
        );
      root.append(
        nameRow('Impostazioni IA', 'Motore usato da Assistente, AI Mix e AI Beat'),
        row(el('span', 'plab', 'Motore'), sel2),
      );
      if (AIS.prov === 'anthropic' || AIS.prov === 'openai') {
        const pv = AIS.prov,
          k = el('input', 'aiin');
        k.type = 'password';
        k.autocomplete = 'off';
        k.spellcheck = false;
        k.placeholder = pv === 'anthropic' ? 'sk-ant-…' : 'sk-…';
        k.value = AIS.keys[pv];
        k.setAttribute('aria-label', 'API Key');
        k.oninput = () => {
          AIS.keys[pv] = k.value;
          aiSave();
          refresh();
        };
        const md = el('input', 'aiin');
        md.placeholder = pv === 'anthropic' ? 'claude-sonnet-5-5' : 'gpt-4o-mini';
        md.value = AIS.models[pv];
        md.setAttribute('aria-label', 'Modello');
        md.oninput = () => {
          AIS.models[pv] = md.value;
          aiSave();
        };
        const rm = el('label', 'aichk'),
          cb = el('input');
        cb.type = 'checkbox';
        cb.checked = AIS.remember;
        cb.onchange = () => {
          AIS.remember = cb.checked;
          aiSave();
        };
        rm.append(cb, document.createTextNode(' Ricorda le chiavi in questo browser'));
        root.append(
          row(el('span', 'plab', 'API Key'), k),
          row(el('span', 'plab', 'Modello'), md),
          rm,
          el(
            'p',
            'note',
            "La chiave resta in questo browser e parte solo verso il fornitore scelto. Il costo delle richieste lo paga il titolare della chiave.",
          ),
        );
      }
      if (AIS.prov === 'aperto') root.append(oaBox());
      const st = el('p', 'note');
      reg(
        st,
        () =>
          (st.textContent =
            'In uso adesso: ' +
            aiLabel() +
            '. Se il modello non risponde, i moduli tornano da soli al motore locale.'),
      );
      root.append(st);
      return [root];
    },
  });
  tabOn();
}

/* ---------- AI: applicazione di parametri ai 5 motori ---------- */
const ENG_ORDER = [
  'cancello:cancello',
  'bussola:bussola',
  'sintonia:sintonia',
  'sintonia:pappagallo',
  'cancello:colpo',
  'ciurma:gola',
  'ciurma:ciurma',
  'ciurma:uragano',
  'fornace:fondale',
  'fornace:fornace',
  'fornace:forgia',
  'polvere:polvere',
  'polvere:radiolina',
  'cannone:',
  'fornace:mannaia',
  'quiete:quiete',
  'quiete:sibilo',
  'quiete:varco',
  'ciurma:timone',
  'bussola:brezza',
  'sintonia:gemelli',
  'richiamo:richiamo',
  'richiamo:scogliera',
  'marea:marea',
  'marea:pompa',
  'marea:pendolo',
  'freno:freno',
  'freno:bonaccia',
  'abisso:abisso',
  'abisso:grotta',
  'orizzonte:',
  'tesoro:',
  'vedetta:vedetta',
  'vedetta:scandaglio',
  'vedetta:oblo',
];
const fxPar = p => (p.s ? p.s[p.mode] : p),
  fxRank = p => {
    const i = ENG_ORDER.indexOf(p.k + ':' + (p.s ? p.mode : ''));
    return i < 0 ? 99 : i;
  };
const fxLabel = (eng, mode) => {
  const F = FX[eng],
    m = F.modes?.find(x => x[0] === mode);
  return F.n + (m && F.modes.length > 1 ? ' · ' + m[1] : '');
};
function resolveFx(eng, mode) {
  eng = String(eng || '')
    .toLowerCase()
    .trim();
  mode = String(mode || '')
    .toLowerCase()
    .trim();
  if (mode && IN_ENGINE[mode]) return [IN_ENGINE[mode], mode];
  if (IN_ENGINE[eng] && !FX[eng]) return [IN_ENGINE[eng], eng];
  const F = FX[eng];
  if (!F) return null;
  if (F.modes) return [eng, F.modes.some(m => m[0] === mode) ? mode : F.modes[0][0]];
  return [eng, ''];
}
const STRV = {};
function strvOf(eng, mode) {
  const id = eng + ':' + mode;
  if (STRV[id]) return STRV[id];
  const S = {},
    src = mode ? SUB[mode] : FX[eng],
    walk = o => {
      if (!o || typeof o !== 'object') return;
      Object.entries(o).forEach(([k, v]) => {
        if (typeof v === 'string') (S[k] || (S[k] = new Set())).add(v);
        else walk(v);
      });
    };
  walk(src.def());
  Object.values(src.pre || {}).forEach(walk);
  if (eng === 'sintonia' && mode === 'sintonia') S.scale = new Set(Object.keys(SCALES));
  if (eng === 'tesoro') S.target = new Set(Object.keys(TARG));
  return (STRV[id] = S);
}
const UNIT = new Set([
  'mix',
  'amt',
  'depth',
  'high',
  'mid',
  'spd',
  'soft',
  'diff',
  'mod',
  'size',
  'sat',
  'wow',
  'width',
  'duck',
  'fb',
  'col',
  'lev',
  'peak',
  'rum',
  'osc',
  'dist',
  'digi',
  'spazio',
  'magn',
  'spring',
  'smooth',
  'filt',
  'harm',
  'odd',
  'det',
  'sharp',
  'sens',
  'str',
]);
function mergeKnown(o, v, S) {
  let n = 0;
  for (const [k, x] of Object.entries(v || {})) {
    if (!(k in o) || k === 'mask' || k === 'on') continue;
    const d = o[k];
    if (typeof d === 'number') {
      let y = +x;
      if (!isFinite(y)) continue;
      if (UNIT.has(k) && d >= 0 && d <= 1) y = clamp(y, 0, k === 'fb' ? 0.95 : 1);
      else if (['thr', 'floor', 'ceil', 'gate', 't1', 't2', 't3'].includes(k)) y = clamp(y, -90, 0);
      else y = clamp(y, -20000, 20000);
      o[k] = y;
      n++;
    } else if (typeof d === 'boolean') {
      o[k] = !!x;
      n++;
    } else if (typeof d === 'string') {
      if (typeof x === 'string' && S[k]?.has(x)) {
        o[k] = x;
        n++;
      }
    } else if (Array.isArray(d) && Array.isArray(x)) {
      if (d.every(e => typeof e === 'number')) {
        if (x.length === d.length && x.every(e => isFinite(+e))) {
          o[k] = x.map(Number);
          n++;
        }
      } else
        x.slice(0, d.length).forEach((e, i) => {
          if (e && typeof e === 'object' && d[i] && typeof d[i] === 'object') n += mergeKnown(d[i], e, S);
        });
    } else if (d && typeof d === 'object' && x && typeof x === 'object') n += mergeKnown(d, x, S);
  }
  return n;
}
const fxScTarget = sc => (sc === 'm' ? busName('mst') : tracks[sc]?.name || '');
let UNDO = null;
function aiSnap(sc) {
  UNDO = { sc, list: JSON.parse(JSON.stringify(fxList(sc))) };
}
function aiUndo() {
  if (!UNDO) return;
  const { sc, list } = UNDO;
  if (sc !== 'm' && !tracks[sc]) return;
  const L = fxList(sc);
  [...L, ...list].forEach(p => wins['fx' + p.id]?.remove());
  L.splice(0, L.length, ...list);
  sc === 'm' ? wireM(E) : wireFx(E, sc);
  UNDO = null;
  renderAll();
  status('Catena di ' + fxScTarget(sc) + ' riportata a prima della modifica IA.', 'ok');
}
/* mods: [{engine,mode,params,say,off}] → applica con transizioni morbide (setTargetAtTime nei motori) */
function applyModules(sc, mods, tag) {
  const L = fxList(sc),
    sum = [];
  mods.forEach(m => {
    const r = resolveFx(m.engine, m.mode);
    if (!r) return;
    const [eng, mode] = r;
    if (m.off) {
      const p = L.find(q => q.k === eng && (!q.s || q.mode === mode));
      if (p && p.on) {
        p.on = false;
        sum.push(fxLabel(eng, mode) + ': spento');
      }
      return;
    }
    let p = L.find(q => q.k === eng && (!q.s || q.mode === mode));
    if (!p) {
      p = { k: eng, id: nid(), on: true, ...JSON.parse(JSON.stringify(FX[eng].def())) };
      if (mode && p.s) p.mode = mode;
      p.ai = tag;
      L.push(p);
    }
    p.on = true;
    const o = fxPar(p),
      pr = m.params && typeof m.params === 'object' ? m.params : {};
    mergeKnown(o, pr, strvOf(eng, mode));
    if (o.mask && ('key' in pr || 'scale' in pr)) o.mask = maskOf(o.key, o.scale);
    sum.push(
      m.say
        ? String(m.say).slice(0, 160)
        : fxLabel(eng, mode) +
            (Object.keys(pr).length
              ? ': ' +
                Object.keys(pr)
                  .filter(k => k in o && typeof o[k] !== 'object')
                  .slice(0, 3)
                  .map(k => k + ' ' + (typeof o[k] === 'number' ? Math.round(o[k] * 100) / 100 : o[k]))
                  .join(', ')
              : ''),
    );
  });
  const idx = [],
    it = [];
  L.forEach((p, i) => {
    if (p.ai) {
      idx.push(i);
      it.push(p);
    }
  });
  it.sort((a, b) => fxRank(a) - fxRank(b));
  idx.forEach((i, j) => (L[i] = it[j]));
  sc === 'm' ? wireM(E) : wireFx(E, sc);
  L.forEach(p => wins['fx' + p.id]?.rebuild?.());
  renderAll();
  return sum;
}
function fxSchema() {
  const out = [];
  ENGINES.forEach(([h, ks]) =>
    ks.forEach(k => {
      const F = FX[k];
      (F.modes || [['', F.n]]).forEach(([m, l]) => {
        const d = m ? SUB[m].def() : F.def(),
          S = strvOf(k, m);
        const ps = Object.entries(d)
          .filter(
            ([a, v]) =>
              a !== 'mask' &&
              (typeof v !== 'object' || (Array.isArray(v) && v.every(e => typeof e === 'number'))),
          )
          .map(([a, v]) => a + '=' + JSON.stringify(v) + (S[a] ? ' (' + [...S[a]].join('|') + ')' : ''))
          .join(', ');
        out.push(
          h.replace(/ Engine$/, '') +
            ' → engine "' +
            k +
            '", mode "' +
            m +
            '" (' +
            F.n +
            (m ? ' · ' + l : F.alt ? ' · ' + F.alt : '') +
            '): ' +
            ps,
        );
      });
    }),
  );
  return (
    out.join('\n') +
    '\nBussola/bussola also accepts "bands": array of 5 objects {type:lcut|lshelf|bell|hshelf|hcut, f:Hz, g:dB, q}.'
  );
}

/* ---------- AI Mix: analisi locale ---------- */
function aiGrab(an) {
  const f = new Float32Array(an.frequencyBinCount),
    t = new Float32Array(an.fftSize);
  an.getFloatFrequencyData(f);
  an.getFloatTimeDomainData(t);
  let s = 0,
    pk = 0;
  for (let i = 0; i < t.length; i++) {
    const v = t[i];
    s += v * v;
    const a = Math.abs(v);
    if (a > pk) pk = a;
  }
  return { rms: Math.sqrt(s / t.length), pk, f };
}
async function framesFromBuffer(buf, maxS = 10, fft = 4096, step = 0.05, onP) {
  const sr = buf.sampleRate,
    dur = Math.min(buf.duration, maxS),
    oc = new OfflineAudioContext(1, Math.max(256, Math.ceil(dur * sr)), sr),
    s = oc.createBufferSource(),
    an = oc.createAnalyser();
  an.fftSize = fft;
  an.smoothingTimeConstant = 0;
  s.buffer = buf;
  s.connect(an);
  an.connect(oc.destination);
  s.start();
  const fr = [];
  for (let t = step; t < dur - 0.02; t += step)
    oc.suspend(t).then(() => {
      fr.push(aiGrab(an));
      onP?.(t / dur);
      oc.resume();
    });
  await oc.startRendering();
  return { fr, sr };
}
async function framesLive(sec, onP) {
  const an = ctx.createAnalyser();
  an.fftSize = 4096;
  an.smoothingTimeConstant = 0;
  monG.connect(an);
  const fr = [],
    t0 = performance.now();
  await new Promise(res => {
    const iv = setInterval(() => {
      fr.push(aiGrab(an));
      const e = (performance.now() - t0) / 1000;
      onP?.(e / sec);
      if (e >= sec) {
        clearInterval(iv);
        res();
      }
    }, 50);
  });
  try {
    monG.disconnect(an);
  } catch (_) {}
  return { fr, sr: ctx.sampleRate };
}
function aiStats({ fr, sr }, o) {
  const db = x => 20 * Math.log10(Math.max(x, 1e-9)),
    L = fr.map(f => db(f.rms));
  if (L.length < 10) return null;
  const srt = [...L].sort((a, b) => a - b),
    floor = Math.max(-90, srt[Math.floor(srt.length * 0.1)]);
  const act = fr.filter(f => db(f.rms) > (o?.loose ? -60 : Math.max(floor + 10, -60)));
  if (act.length < 5) return { floor, silent: true };
  const avg = 10 * Math.log10(act.reduce((a, f) => a + f.rms * f.rms, 0) / act.length),
    peak = db(Math.max(...fr.map(f => f.pk))),
    la = act.map(f => db(f.rms)).sort((a, b) => a - b),
    dyn = la[Math.floor(la.length * 0.9)] - la[Math.floor(la.length * 0.1)];
  const nb2 = act[0].f.length,
    hzb = sr / 2 / nb2,
    P = new Float64Array(nb2);
  act.forEach(f => {
    for (let i = 0; i < nb2; i++) P[i] += Math.pow(10, (isFinite(f.f[i]) ? f.f[i] : -200) / 10);
  });
  const band = (a, b) => {
    let s = 0,
      n = 0;
    for (let i = Math.max(1, Math.floor(a / hzb)); i <= Math.min(nb2 - 1, Math.ceil(b / hzb)); i++) {
      s += P[i];
      n++;
    }
    return 10 * Math.log10(s / Math.max(1, n) / act.length + 1e-20);
  };
  const pkF = (a, b) => {
    let bi = Math.floor(a / hzb),
      bv = -1;
    for (let i = Math.floor(a / hzb); i <= Math.ceil(b / hzb) && i < nb2; i++)
      if (P[i] > bv) {
        bv = P[i];
        bi = i;
      }
    return Math.round(bi * hzb);
  };
  const ref = band(1000, 3000);
  return {
    floor,
    avg,
    peak,
    crest: peak - avg,
    dyn,
    rumble: band(30, 70) - band(150, 300),
    lowmid: band(150, 300) - band(700, 1400),
    lmF: clamp(pkF(150, 300), 150, 300),
    sib: band(5000, 8000) - ref,
    sibF: pkF(5000, 8500),
    air: band(10000, 15000) - ref,
    B: band,
    PF: pkF,
    RES: (a, b) => {
      let best = { db: -99, f: a };
      for (let f = a; f <= b; f *= Math.pow(2, 1 / 24)) {
        const d = band(f / Math.pow(2, 1 / 6), f * Math.pow(2, 1 / 6)) - band(f / 2, f * 2);
        if (d > best.db) best = { db: d, f: Math.round(f) };
      }
      return best;
    },
  };
}
function analysisMods(S) {
  const M = [],
    r = Math.round,
    f1 = x => (Math.round(x * 10) / 10).toString().replace('.', ',');
  if (S.avg - S.floor > 15) {
    const thr = r(clamp(S.floor + 6, -80, -25));
    M.push({
      engine: 'cancello',
      mode: 'cancello',
      params: { thr, rng: -30, ratio: 6, att: 1, rel: 140, hp: 80, lp: 12000 },
      say: 'Noise Gate a ' + thr + ' dB (rumore di fondo a ' + r(S.floor) + ' dBFS)',
    });
  } else {
    const thr = r(clamp(S.floor + 3, -80, -25));
    M.push({
      engine: 'cancello',
      mode: 'cancello',
      params: { thr, rng: -10, ratio: 2, att: 3, rel: 200, hp: 80, lp: 12000 },
      say:
        'Rumore di fondo alto (' +
        r(S.floor) +
        ' dBFS): gate morbido a ' +
        thr +
        ' dB, attenua solo di 10 dB',
    });
  }
  const cut = S.lowmid > 9 ? clamp((S.lowmid - 8) * 0.7, 1, 6) : 0,
    hpF = S.rumble > -6 ? 100 : 80,
    bands = [
      nb('lcut', hpF),
      nb('lshelf', 120, 0),
      { ...nb('bell', S.lmF, -r(cut * 10) / 10), q: 1.2 },
      nb('bell', 3000, 0),
      nb('hshelf', 11000, 0),
    ];
  M.push({
    engine: 'bussola',
    mode: 'bussola',
    params: { bands },
    say:
      'EQ: taglio sotto ' +
      hpF +
      ' Hz' +
      (cut
        ? ', −' + f1(cut) + ' dB a ' + S.lmF + ' Hz (medio-basse accumulate)'
        : ', medio-basse già in equilibrio'),
  });
  const thrC = r(clamp(S.avg + 4, -40, -6)),
    ratio = S.crest > 18 ? 4 : 3;
  M.push({
    engine: 'ciurma',
    mode: 'ciurma',
    params: { mode: 'opt', thr: thrC, ratio, att: 12, rel: 160, knee: 8, auto: true, mix: 1 },
    say:
      'Compressore ottico: soglia ' +
      thrC +
      ' dB, rapporto ' +
      ratio +
      ':1 (picchi a ' +
      r(S.peak) +
      ' dBFS)',
  });
  if (S.sib > -16) {
    const ex = S.sib + 16,
      thr = r(clamp(S.avg - 6 - ex * 1.5, -45, -14)),
      rng = r(clamp(5 + ex * 0.8, 4, 12)),
      fq = r(clamp(S.sibF, 5000, 8500) / 100) * 100;
    M.push({
      engine: 'quiete',
      mode: 'sibilo',
      params: { f: fq, thr, rng, mode: 'banda' },
      say:
        'De-Esser a ' +
        f1(fq / 1000) +
        ' kHz, soglia ' +
        thr +
        ' dB, fino a −' +
        rng +
        ' dB (sibilanti forti)',
    });
  } else M.push({ engine: 'quiete', mode: 'sibilo', off: true });
  const tgt = r(S.avg),
    rng = r(clamp(S.dyn * 0.6, 3, 10));
  M.push({
    engine: 'ciurma',
    mode: 'timone',
    params: { tgt, rng, spd: 0.5, floor: r(S.floor + 4), out: 0 },
    say: 'Vocal Rider: tiene la voce a ' + tgt + ' dB, ±' + rng + ' dB',
  });
  if (S.air < -30) {
    const hi = r(clamp(0.3 + (-30 - S.air) / 25, 0.3, 0.8) * 100) / 100;
    M.push({
      engine: 'bussola',
      mode: 'brezza',
      params: { mid: 0.25, high: hi, tone: 11000, mix: 1 },
      say: 'Air Exciter al ' + r(hi * 100) + '% sopra 11 kHz (manca aria)',
    });
  }
  return M;
}
/* ---------- AI Mix: target (voce, batteria, 808 / basso, melodia, master) ---------- */
const TGTN = { voce: 'Voce', drums: 'Batteria', bass: 'Basso / 808', melody: 'Melodia', master: 'Master' },
  TGT_LLM = { voce: 'voce', drums: 'batteria', bass: '808_basso', melody: 'melodia', master: 'master' };
const aiF1 = x => (Math.round(x * 10) / 10).toString().replace('.', ','),
  aiF2 = x => (Math.round(x * 100) / 100).toFixed(2).replace('.', ',');
function guessTarget(sc) {
  if (sc === 'm') return 'master';
  const t = tracks[sc];
  if (!t) return 'voce';
  const pt = t.inst?.part;
  if (pt === 'drums' || pt === 'bass') return pt;
  if (pt === 'keys') return 'melody';
  const n = ' ' + String(t.name || '').toLowerCase() + ' ';
  if (/batter|drum|kick|cassa|snare|rullant|hi-?hat|percuss/.test(n)) return 'drums';
  if (/808|bass|basso|\bsub\b/.test(n)) return 'bass';
  if (/melod|synth|piano|keys|tastier|chitarr|guitar|\bpad\b|lead|archi|organ|pluck|arpegg/.test(n) || t.inst)
    return 'melody';
  return 'voce';
}
/* render offline di una traccia (o del mix) senza i plugin che l'IA sta per regolare */
async function renderScope(sc, { maxS = 20, pre = true, raw = false, onP } = {}) {
  const ac = await ensure(),
    sr = ac.sampleRate,
    all = sc === 'm',
    use = new Set(all ? tracks.map((_, i) => i) : [sc]);
  let a0 = Infinity,
    a1 = 0;
  tracks.forEach((t, i) => {
    if (use.has(i))
      t.regions.forEach(r => {
        if (!r.buf && !r.notes) return;
        a0 = Math.min(a0, r.start);
        a1 = Math.max(a1, r.start + rl(r));
      });
  });
  if (!(a1 > a0)) return null;
  await arrHatPrep(sr);
  const dur = Math.min(maxS, a1 - a0),
    oc = new OfflineAudioContext(2, Math.ceil((dur + 0.05) * sr), sr),
    keepR = tracks.map(t => t.regions),
    keepM = M.fx,
    keepT = all ? null : tracks[sc].fx;
  let e;
  try {
    tracks.forEach((t, i) => {
      if (!use.has(i)) t.regions = [];
    });
    if (!all) {
      M.fx = [];
      if (pre) tracks[sc].fx = [];
    } else if (pre) M.fx = [];
    e = buildEngine(oc, false);
    e.conv.buffer = makeIR(oc);
    applyAll(e);
    e.master.gain.value = pg(M.bus);
    if (raw && all) {
      e.master.disconnect();
      e.master.connect(oc.destination);
    }
    schedule(e, 0, a0, []);
    schedNotes(e, a0, a0 + dur, [], at => at - a0);
    autoStep(e, a0, a0 + dur, at => at - a0, true);
  } finally {
    tracks.forEach((t, i) => (t.regions = keepR[i]));
    M.fx = keepM;
    if (!all) tracks[sc].fx = keepT;
  }
  if (needsTick())
    for (let q = 0.08; q < dur - 0.02; q += 0.08)
      oc.suspend(q).then(() => {
        tickAll(e);
        onP?.(q / dur);
        oc.resume();
      });
  const out = await oc.startRendering();
  onP?.(1);
  return out;
}
/* correlazione L/R e rapporto Side/Mid, opzionalmente solo sotto lp Hz */
function stereoInfo(buf, lp = 0, maxS = 30) {
  if (!buf || buf.numberOfChannels < 2) return null;
  const n = Math.min(buf.length, buf.sampleRate * maxS);
  let L = buf.getChannelData(0).subarray(0, n),
    R = buf.getChannelData(1).subarray(0, n);
  if (lp) {
    const c = rbj('lowpass', lp, buf.sampleRate, 0.707);
    L = runBQ(runBQ(L, c), c);
    R = runBQ(runBQ(R, c), c);
  }
  let lr = 0,
    ll = 0,
    rr = 0;
  for (let i = 0; i < n; i++) {
    const a = L[i],
      b = R[i];
    lr += a * b;
    ll += a * a;
    rr += b * b;
  }
  if (ll + rr < 1e-7) return null;
  return {
    corr: ll > 0 && rr > 0 ? lr / Math.sqrt(ll * rr) : 1,
    side: 10 * Math.log10(((ll + rr - 2 * lr) / 4 + 1e-12) / ((ll + rr + 2 * lr) / 4 + 1e-12)),
  };
}
/* true peak: sovracampionamento 4x con sinc a finestra (48 coefficienti), come nella BS.1770 */
const TPK = (() => {
  const T = 12,
    P = 4,
    h = [];
  for (let p = 0; p < P; p++) {
    const k = new Float32Array(T);
    for (let j = 0; j < T; j++) {
      const x = j - T / 2 + 1 - p / P,
        w = 0.5 + 0.5 * Math.cos((Math.PI * x) / (T / 2 + 1));
      k[j] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w;
    }
    h.push(k);
  }
  return { T, P, h };
})();
function truePeak(buf, maxS = 60) {
  const { T, P, h } = TPK;
  let pk = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c),
      n = Math.min(d.length, buf.sampleRate * maxS);
    for (let i = 0; i < n; i++) {
      const a = Math.abs(d[i]);
      if (a > pk) pk = a;
    }
    for (let i = T / 2 - 1; i < n - T / 2 - 1; i++) {
      if (Math.max(Math.abs(d[i]), Math.abs(d[i + 1])) < pk * 0.5) continue;
      for (let p = 1; p < P; p++) {
        const k = h[p];
        let y = 0;
        for (let j = 0; j < T; j++) y += d[i + j - T / 2 + 1] * k[j];
        y = Math.abs(y);
        if (y > pk) pk = y;
      }
    }
  }
  return 20 * Math.log10(pk + 1e-9);
}
/* ogni target restituisce {met (misure), mods (moduli), notes (note senza modifiche), pub (numeri per l'LLM)} */
function modsVoice(S) {
  const r = Math.round;
  return {
    met: [
      ['rumore di fondo', r(S.floor) + ' dBFS'],
      ['volume medio (RMS)', r(S.avg) + ' dBFS'],
      ['picco', aiF1(S.peak) + ' dBFS'],
      ['dinamica', r(S.dyn) + ' dB'],
      ['sibilanti 5–8 kHz', (S.sib > -16 ? 'alte ' : 'ok ') + aiF1(S.sib + 16)],
      ['medio-basse 150–300 Hz', (S.lowmid > 9 ? 'accumulo ' : 'ok ') + aiF1(S.lowmid - 9)],
      ['aria >10 kHz', (S.air < -30 ? 'manca ' : 'ok ') + aiF1(S.air + 30)],
    ],
    mods: analysisMods(S),
    notes: [],
    pub: {
      rumore_dBFS: r(S.floor),
      rms_dBFS: r(S.avg),
      picco_dBFS: r(S.peak),
      sibilanti_rel_dB: r(S.sib),
      medio_basse_rel_dB: r(S.lowmid),
      aria_rel_dB: r(S.air),
      freq_medio_basse: S.lmF,
    },
  };
}
function modsDrums(S) {
  const r = Math.round,
    M = [],
    cr = S.crest,
    lm = S.B(200, 400) - S.B(800, 1600),
    lmF = clamp(S.PF(200, 400), 200, 400),
    hi = S.B(8000, 14000) - S.B(1000, 3000);
  const att = cr < 10 ? 0.6 : cr < 14 ? 0.35 : 0.15;
  M.push({
    engine: 'cancello',
    mode: 'colpo',
    params: { att, sus: S.dyn < 6 ? -0.2 : 0, spd: 0.5, mix: 1, out: 0 },
    say:
      'Transienti: attacco +' +
      r(att * 100) +
      '% (crest factor ' +
      aiF1(cr) +
      ' dB' +
      (cr < 10 ? ': colpi schiacciati, serve punch)' : cr < 14 ? ')' : ': già incisivi, ritocco leggero)'),
  });
  const cut = lm > 8 ? r(clamp((lm - 7) * 0.5, 1, 4) * 10) / 10 : 0,
    hs =
      hi < -22
        ? r(clamp((-22 - hi) * 0.25, 1, 3) * 10) / 10
        : hi > -6
          ? -r(clamp((hi + 6) * 0.4, 1, 3) * 10) / 10
          : 0;
  M.push({
    engine: 'bussola',
    mode: 'bussola',
    params: {
      bands: [
        nb('lcut', 30),
        nb('lshelf', 80, 0),
        { ...nb('bell', lmF, -cut), q: 1.4 },
        nb('bell', 4000, 0),
        nb('hshelf', 9000, hs),
      ],
    },
    say:
      'EQ batteria: ' +
      (cut
        ? '−' + aiF1(cut) + ' dB a ' + lmF + ' Hz (medio-basse 200–400 Hz in eccesso)'
        : 'medio-basse 200–400 Hz in equilibrio') +
      (hs ? ', alti sopra 8 kHz ' + (hs > 0 ? '+' : '−') + aiF1(Math.abs(hs)) + ' dB' : ''),
  });
  const thr = r(clamp(S.avg + 6, -40, -6)),
    ratio = S.dyn > 10 ? 4 : 2;
  M.push({
    engine: 'ciurma',
    mode: 'ciurma',
    params: { mode: 'vcl', thr, ratio, att: 10, rel: 120, knee: 6, auto: true, mix: 1 },
    say:
      'Compressore glue VCA: soglia ' +
      thr +
      ' dB, ' +
      ratio +
      ':1, attacco 10 ms che lascia passare il colpo',
  });
  const inp = cr > 16 ? 3 : cr > 12 ? 2 : 1;
  M.push({
    engine: 'fornace',
    mode: 'mannaia',
    params: { inp, ceil: -0.3, soft: 0.4, shape: 'morbido', out: 0 },
    say: 'Clipper morbido +' + inp + ' dB sui picchi (picco ' + aiF1(S.peak) + ' dBFS)',
  });
  return {
    mods: M,
    notes: [],
    met: [
      ['crest factor', aiF1(cr) + ' dB' + (cr < 10 ? ' basso' : '')],
      ['volume medio (RMS)', r(S.avg) + ' dBFS'],
      ['picco', aiF1(S.peak) + ' dBFS'],
      ['medio-basse 200–400 Hz', (lm > 8 ? 'eccesso ' : 'ok ') + aiF1(lm - 8)],
      ['alti >8 kHz', (hi < -22 ? 'spenti ' : hi > -6 ? 'duri ' : 'ok ') + aiF1(hi)],
      ['dinamica', r(S.dyn) + ' dB'],
    ],
    pub: {
      crest_dB: r(cr * 10) / 10,
      rms_dBFS: r(S.avg),
      picco_dBFS: r(S.peak),
      medio_basse_200_400_rel_dB: r(lm),
      freq_medio_basse: lmF,
      alti_8k_rel_dB: r(hi),
      dinamica_dB: r(S.dyn),
    },
  };
}
function modsBass(S, buf) {
  const r = Math.round,
    M = [],
    N = [],
    subF = clamp(S.PF(30, 80), 30, 80),
    lm = S.B(100, 250) - S.B(30, 80),
    lmF = clamp(S.PF(100, 250), 100, 250),
    mid = S.B(500, 2000) - S.B(30, 80),
    st = stereoInfo(buf, 120);
  const cut = lm > -4 ? r(clamp((lm + 5) * 0.6, 1.5, 5) * 10) / 10 : 0;
  M.push({
    engine: 'bussola',
    mode: 'bussola',
    params: {
      bands: [
        nb('lcut', 25),
        { ...nb('bell', subF, 0), q: 1 },
        { ...nb('bell', lmF, -cut), q: 1.2 },
        nb('bell', 2500, 0),
        nb('hshelf', 8000, 0),
      ],
    },
    say:
      'EQ basso: pulizia sotto 25 Hz' +
      (cut
        ? ', −' + aiF1(cut) + ' dB a ' + lmF + ' Hz (medio-basse che coprono il sub)'
        : ', medio-basse 100–250 Hz in equilibrio'),
  });
  if (mid < -28) {
    const harm = r(clamp(0.4 + (-28 - mid) * 0.03, 0.4, 0.85) * 100) / 100;
    M.push({
      engine: 'fornace',
      mode: 'fondale',
      params: { f: subF, harm, odd: 0.35 },
      say:
        'Armoniche sub al ' +
        r(harm * 100) +
        '% sul fondamentale a ' +
        subF +
        ' Hz: medie 0,5–2 kHz a ' +
        r(mid) +
        ' dB dal sub, sui telefoni sparirebbe',
    });
    if (mid < -36)
      M.push({
        engine: 'fornace',
        mode: 'forgia',
        params: {
          f1: 110,
          f2: 1800,
          b: [fb0('valvola', 2, true), fb0('transistor', 10, false), fb0('bagliore', 2, false)],
          mix: 1,
          out: -2,
        },
        say: 'Saturazione multibanda: banda media saturata (+10 dB a transistor) per farsi sentire sulle casse piccole',
      });
  } else N.push('Medie 0,5–2 kHz già presenti (' + r(mid) + ' dB dal sub): niente armoniche aggiunte');
  if (st && st.corr < 0.97)
    M.push({
      engine: 'orizzonte',
      mode: '',
      params: { w: [1, 1, 1], mono: 120, monoOn: true, haas: 0 },
      say:
        'Bass mono sotto 120 Hz: correlazione ' +
        aiF2(st.corr) +
        ', il sub in stereo si svuota in mono e nei club',
    });
  else
    N.push(
      st
        ? 'Sub già mono sotto 120 Hz (correlazione ' + aiF2(st.corr) + '): Galleon non serve'
        : 'Analisi stereo non disponibile con il microfono',
    );
  const thr = r(clamp(S.avg + 2, -40, -6)),
    ratio = S.dyn > 8 ? 4 : 3;
  M.push({
    engine: 'ciurma',
    mode: 'ciurma',
    params: { mode: 'opt', thr, ratio, att: 30, rel: 250, knee: 6, auto: true, mix: 1 },
    say:
      'Compressore ottico per un sustain costante: soglia ' +
      thr +
      ' dB, ' +
      ratio +
      ':1 (dinamica ' +
      r(S.dyn) +
      ' dB)',
  });
  return {
    mods: M,
    notes: N,
    met: [
      ['picco del sub', subF + ' Hz'],
      ['medio-basse 100–250 Hz', aiF1(lm) + ' dB vs sub'],
      ['medie 0,5–2 kHz', aiF1(mid) + ' dB vs sub' + (mid < -28 ? ' · basse' : '')],
      ['correlazione <120 Hz', st ? aiF2(st.corr) : 'n/d'],
      ['volume medio (RMS)', r(S.avg) + ' dBFS'],
      ['dinamica', r(S.dyn) + ' dB'],
    ],
    pub: {
      freq_sub: subF,
      medio_basse_vs_sub_dB: r(lm),
      medie_vs_sub_dB: r(mid),
      correlazione_sotto_120: st ? r(st.corr * 100) / 100 : null,
      rms_dBFS: r(S.avg),
      dinamica_dB: r(S.dyn),
    },
  };
}
function modsMelody(S, buf) {
  const r = Math.round,
    M = [],
    N = [],
    low = S.B(30, 120) - S.B(300, 1000),
    RS = S.RES(2000, 5000),
    hr = S.B(2000, 5000) - S.B(500, 1500),
    st = stereoInfo(buf);
  const hp = low > -12 ? 160 : 120;
  M.push({
    engine: 'bussola',
    mode: 'bussola',
    params: {
      bands: [
        nb('lcut', hp),
        nb('lshelf', 250, 0),
        { ...nb('bell', 400, 0), q: 1 },
        { ...nb('bell', 3000, 0), q: 0.8 },
        nb('hshelf', 10000, 0),
      ],
    },
    say:
      'Passa-alto pulito a ' +
      hp +
      ' Hz' +
      (low > -12
        ? " (sotto 120 Hz c'era " + aiF1(low) + ' dB di ingombro che copre cassa e 808)'
        : ': lascia il basso a cassa e 808'),
  });
  if (RS.db > 5 || hr > -3) {
    const depth = r(clamp(3 + RS.db * 0.8, 4, 10));
    M.push({
      engine: 'quiete',
      mode: 'quiete',
      params: { depth, sharp: 0.6, sens: 0.5, lo: 1800, hi: 6000, mix: 1 },
      say:
        'Soppressore di risonanze 1,8–6 kHz, fino a −' +
        depth +
        ' dB (picco a ' +
        aiF1(RS.f / 1000) +
        ' kHz, +' +
        aiF1(RS.db) +
        ' dB sulla media)',
    });
  } else {
    M.push({ engine: 'quiete', mode: 'quiete', off: true });
    N.push('Nessuna risonanza dura tra 2 e 5 kHz (picco +' + aiF1(RS.db) + ' dB)');
  }
  if (!st || st.corr > 0.9)
    M.push({
      engine: 'orizzonte',
      mode: '',
      params: { w: [1, 1.25, 1.4], mono: 150, monoOn: true, haas: 0 },
      say:
        'Ampiezza controllata: medi ×1,25 e alti ×1,4, mono sotto 150 Hz' +
        (st ? ' (correlazione ' + aiF2(st.corr) + ': suono quasi mono)' : ''),
    });
  else
    M.push({
      engine: 'abisso',
      mode: 'abisso',
      params: { mode: 'sala', mix: 0.12, decay: 1.6, pre: 20, lc: 350 },
      say:
        'Spazio controllato: riverbero da sala al 12%, sotto 350 Hz resta asciutto (correlazione ' +
        aiF2(st.corr) +
        ': già largo)',
    });
  return {
    mods: M,
    notes: N,
    met: [
      ['risonanza 2–5 kHz', '+' + aiF1(RS.db) + ' dB a ' + aiF1(RS.f / 1000) + ' kHz'],
      ['durezza 2–5 kHz', aiF1(hr) + ' dB vs 0,5–1,5 kHz'],
      ['sotto 120 Hz', aiF1(low) + ' dB vs medi'],
      ['correlazione stereo', st ? aiF2(st.corr) : 'n/d'],
      ['picco', aiF1(S.peak) + ' dBFS'],
    ],
    pub: {
      risonanza_dB: r(RS.db * 10) / 10,
      freq_risonanza: RS.f,
      durezza_2_5k_rel_dB: r(hr),
      sotto_120_rel_dB: r(low),
      correlazione: st ? r(st.corr * 100) / 100 : null,
      picco_dBFS: r(S.peak),
    },
  };
}
function modsMaster(S, buf) {
  const r = Math.round,
    M = [],
    N = [],
    L = loudness(buf),
    tp = truePeak(buf),
    st = stereoInfo(buf),
    s120 = stereoInfo(buf, 120),
    g = BEAT.lanes ? BEAT.genre : null,
    T = ['Drill', 'Phonk', 'Grime'].includes(g) ? -8 : -9;
  const po = (a, b, o) => S.B(a, b) + 10 * Math.log10((b - a) / o),
    mid = po(300, 2400, 3),
    lo = po(40, 160, 2) - mid,
    hi = po(4000, 16000, 2) - mid;
  const eq = (v, t) => (Math.abs(v - t) > 2 ? r(clamp((t - v) * 0.35, -2, 2) * 2) / 2 : 0),
    dl = eq(lo, 8),
    dh = eq(hi, -9);
  M.push({
    engine: 'bussola',
    mode: 'bussola',
    params: {
      bands: [
        nb('lcut', 25),
        nb('lshelf', 90, dl),
        { ...nb('bell', 300, 0), q: 1 },
        { ...nb('bell', 3000, 0), q: 0.8 },
        nb('hshelf', 10000, dh),
      ],
    },
    say:
      'EQ correttivo leggero: ' +
      (dl || dh
        ? [
            dl ? 'bassi ' + (dl > 0 ? '+' : '') + aiF1(dl) + ' dB' : '',
            dh ? 'alti ' + (dh > 0 ? '+' : '') + aiF1(dh) + ' dB' : '',
          ]
            .filter(Boolean)
            .join(', ')
        : 'bilanciamento già nella norma, solo pulizia sotto 25 Hz') +
      ' (bassi ' +
      aiF1(lo) +
      ' e alti ' +
      aiF1(hi) +
      ' dB/ottava rispetto ai medi)',
  });
  const need = T - L.I,
    c = r(clamp(need * 0.3, 0, 3) * 2) / 2;
  if (c > 0)
    M.push({
      engine: 'fornace',
      mode: 'mannaia',
      params: { inp: c, ceil: -1, soft: 0.5, shape: 'morbido', out: 0 },
      say: 'Clipper morbido +' + aiF1(c) + ' dB: toglie i picchi prima del limiter',
    });
  const w = st && st.side > -6 ? [1, 0.9, 0.95] : st && st.side < -16 ? [1, 1.1, 1.25] : [1, 1, 1.1];
  M.push({
    engine: 'orizzonte',
    mode: '',
    params: { w, mono: 120, monoOn: true, haas: 0 },
    say:
      'Bassi mono sotto 120 Hz' +
      (s120 ? ' (correlazione ' + aiF2(s120.corr) + ')' : '') +
      ', ampiezza ' +
      (st
        ? (st.side > -6
            ? 'ridotta: mix già molto largo'
            : st.side < -16
              ? 'aumentata sugli alti: mix stretto'
              : 'appena aperta sugli alti') +
          ' (Side/Mid ' +
          aiF1(st.side) +
          ' dB)'
        : 'invariata'),
  });
  const mx = r(clamp(need - c, 0, 14) * 10) / 10;
  M.push({
    engine: 'tesoro',
    mode: '',
    params: { target: 'club', inG: 0, lo: 0, air: 0, mb: true, r: 1.5, width: 1, exc: 0, max: mx, ceil: -1 },
    say:
      'Treasure: maximizer +' +
      aiF1(mx) +
      ' dB e ceiling −1 dB verso ' +
      T +
      ' LUFS (partenza ' +
      aiF1(L.I) +
      ' LUFS)',
  });
  return {
    T,
    mods: M,
    notes: N,
    met: [
      ['loudness integrata', aiF1(L.I) + ' LUFS'],
      ['true peak', aiF1(tp) + ' dBTP'],
      ['bassi vs medi', aiF1(lo) + ' dB/ott'],
      ['alti vs medi', aiF1(hi) + ' dB/ott'],
      ['ampiezza Side/Mid', st ? aiF1(st.side) + ' dB' : 'n/d'],
      ['correlazione <120 Hz', s120 ? aiF2(s120.corr) : 'n/d'],
    ],
    pub: {
      lufs_integrati: r(L.I * 10) / 10,
      true_peak_dBTP: r(tp * 10) / 10,
      bassi_vs_medi_dB_ott: r(lo),
      alti_vs_medi_dB_ott: r(hi),
      side_mid_dB: st ? r(st.side) : null,
      correlazione_sotto_120: s120 ? r(s120.corr * 100) / 100 : null,
      obiettivo_lufs: T,
    },
  };
}
/* loudness ad anello chiuso: misura il mix con la catena del master e regola il maximizer di Treasure */
/* solo la catena del master su un bus già calcolato (renderScope raw): le tracce non si ricalcolano a ogni giro */
const mLim = ac => {
  const l = ac.createDynamicsCompressor();
  l.threshold.value = -1.5;
  l.knee.value = 0;
  l.ratio.value = 20;
  l.attack.value = 0.002;
  l.release.value = 0.12;
  return l;
};
const masterFast = () => !M.fx.some(p => p.on && p.sc >= 0);
async function renderMaster(raw, maxS, list = M.fx) {
  const sr = raw.sampleRate,
    n = Math.min(raw.length, Math.ceil(maxS * sr)),
    oc = new OfflineAudioContext(2, n, sr),
    e = { ac: oc, tr: [], mfx: new Map() };
  e.master = oc.createGain();
  e.lim = mLim(oc);
  tetto(oc, e.lim).connect(oc.destination);
  const s = oc.createBufferSource();
  s.buffer = raw;
  s.connect(e.master);
  fxChain(e, list, e.master, e.lim, e.mfx);
  s.start(0);
  if (list.some(p => p.on && fxTick(p)))
    for (let q = 0.08; q < n / sr - 0.02; q += 0.08)
      oc.suspend(q).then(() => {
        e.mfx.forEach(nd => nd.tick?.());
        oc.resume();
      });
  try {
    return await oc.startRendering();
  } finally {
    e.mfx.forEach(nd => nd.kill?.());
  }
}
/* loudness ad anello chiuso: misura il mix con la catena del master e regola il maximizer di Treasure.
   Veloce: il bus delle tracce si calcola una volta (o arriva già pronto), poi ogni giro rifà solo i plugin del master.
   Se un plugin del master ha un sidechain da una traccia, si torna al calcolo completo. */
async function masterLoud(T, onP, raw) {
  const p = M.fx.find(q => q.k === 'tesoro' && q.on);
  if (!p) return null;
  let I = null,
    tp = null;
  const fast = masterFast(),
    had = !!raw;
  if (fast && !raw) {
    raw = await renderScope('m', { maxS: 8, pre: true, raw: true, onP: f => onP?.(f * 0.5) });
    if (!raw) return null;
  }
  const N = 3,
    base = fast && !had ? 0.5 : 0;
  for (let k = 0; k < N; k++) {
    const b = fast
      ? await renderMaster(raw, 8)
      : await renderScope('m', { maxS: 8, pre: false, onP: f => onP?.((k + f) / N) });
    if (!b) return null;
    if (fast) onP?.(base + ((1 - base) * (k + 1)) / N);
    I = loudness(b).I;
    tp = truePeak(b, 8);
    const err = T - I,
      over = tp + 1;
    if (k === N - 1 || (Math.abs(err) < 0.6 && over <= 0.05)) break;
    const nc = over > 0 ? Math.round(clamp(p.ceil - over * 1.6 - 0.2, -6, -0.1) * 10) / 10 : p.ceil;
    p.max = Math.round(clamp(p.max + err * 0.9 - (nc - p.ceil), 0, 16) * 10) / 10;
    p.ceil = nc;
    wireM(E);
    wins['fx' + p.id]?.rebuild?.();
  }
  renderAll();
  return { I, tp, max: p.max, ceil: p.ceil };
}
/* Auto-Key & BPM */
function estBpm(buf) {
  const sr = buf.sampleRate,
    n0 = Math.min(buf.length, sr * 30),
    ch = [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c)),
    hop = 512,
    N = Math.floor(n0 / hop),
    e1 = new Float32Array(N),
    e2 = new Float32Array(N);
  /* onset in due bande: energia piena (cassa, rullante) e derivata del segnale (hi-hat) */
  for (let i = 0; i < N; i++) {
    let s = 0,
      h = 0;
    for (const d of ch)
      for (let k = i * hop; k < (i + 1) * hop; k++) {
        const v = d[k];
        s += v * v;
        const q = v - (k ? d[k - 1] : 0);
        h += q * q;
      }
    e1[i] = Math.log10(1e-9 + s);
    e2[i] = Math.log10(1e-9 + h);
  }
  const raw = new Float32Array(N);
  for (let i = 1; i < N; i++) raw[i] = Math.max(0, e1[i] - e1[i - 1]) + Math.max(0, e2[i] - e2[i - 1]);
  const W = Math.round((sr / hop) * 0.25),
    on = new Float32Array(N);
  let acc = 0;
  for (let i = 0; i < N; i++) {
    acc += raw[i];
    if (i >= 2 * W + 1) acc -= raw[i - 2 * W - 1];
    const c = i - W;
    if (c >= 0) on[c] = Math.max(0, raw[c] - acc / Math.min(i + 1, 2 * W + 1));
  }
  const fps = sr / hop,
    at = a => {
      const a0 = Math.floor(a),
        fr = a - a0;
      return (on[a0] || 0) * (1 - fr) + (on[a0 + 1] || 0) * fr;
    };
  /* pettine: 1, 2 e 4 battiti più la croma, che scarta i falsi 2/3 e 4/3 */
  const sc = bpm => {
    const lag = (60 / bpm) * fps;
    let s = 0;
    for (let i = 0; i + 4 * lag + 1 < N; i++)
      s += on[i] * (at(i + lag) + 0.5 * at(i + 2 * lag) + 0.25 * at(i + 4 * lag) + 0.5 * at(i + lag / 2));
    return s;
  };
  /* peso percettivo: pieno tra 85 e 165 BPM, cala fuori da questa fascia */
  const w = b =>
    b < 85
      ? Math.exp(-0.5 * Math.pow(Math.log2(b / 85) / 0.2, 2))
      : b > 165
        ? Math.exp(-0.5 * Math.pow(Math.log2(b / 165) / 0.2, 2))
        : 1;
  let best = 120,
    bs = -1;
  for (let b = 55; b <= 210; b += 0.5) {
    const v = sc(b) * w(b);
    if (v > bs) {
      bs = v;
      best = b;
    }
  }
  /* errori di metà / doppio: sotto 75 prova ×2 (anche sotto 85 se il doppio regge), sopra 175 prova ÷2 */
  if (best < 75 && sc(best * 2) >= 0.3 * sc(best)) best *= 2;
  else if (best < 85 && sc(best * 2) >= 0.5 * sc(best)) best *= 2;
  else if (best > 175 && sc(best / 2) >= 0.3 * sc(best)) best /= 2;
  let fb = best,
    fs = -1;
  for (let b = best - 1; b <= best + 1; b += 0.1) {
    const v = sc(b);
    if (v > fs) {
      fs = v;
      fb = b;
    }
  }
  return Math.round(fb);
}
async function estKey(buf) {
  const { fr, sr } = await framesFromBuffer(buf, 30, 8192, 0.2),
    nb2 = fr[0]?.f.length || 0,
    hzb = sr / 2 / nb2,
    chr = new Float64Array(12);
  fr.forEach(f => {
    for (let i = Math.ceil(55 / hzb); i < Math.min(nb2, 2000 / hzb); i++) {
      if (!isFinite(f.f[i])) continue;
      const m = Math.round(12 * Math.log2((i * hzb) / 440) + 69);
      chr[((m % 12) + 12) % 12] += Math.pow(10, f.f[i] / 20);
    }
  });
  const MA = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    MI = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    corr = (a, b) => {
      const ma = a.reduce((x, y) => x + y) / 12,
        mb = b.reduce((x, y) => x + y) / 12;
      let n = 0,
        da = 0,
        db = 0;
      for (let i = 0; i < 12; i++) {
        n += (a[i] - ma) * (b[i] - mb);
        da += (a[i] - ma) ** 2;
        db += (b[i] - mb) ** 2;
      }
      return n / Math.sqrt(da * db + 1e-12);
    };
  let best = { r: -2, key: 0, scale: 'minore' };
  for (let k = 0; k < 12; k++)
    for (const [sc, P] of [
      ['maggiore', MA],
      ['minore', MI],
    ]) {
      const r = corr(
        [...chr],
        [...Array(12)].map((_, i) => P[(((i - k) % 12) + 12) % 12]),
      );
      if (r > best.r) best = { r, key: k, scale: sc };
    }
  return best;
}
/* segui: i pezzi restano sulle stesse battute, come quando il tempo lo cambia l'utente */
const setBpm = (v, segui) => {
  v = Math.round(clamp(+v || 96, 40, 240));
  if (+$('#bpm').value !== v) {
    $('#bpm').value = v;
    $('#bpm').onchange(segui);
  }
};
