/* ===== Compass: 8-band dynamic EQ with mid/side ===== */
const BCOL = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7', '#9775fa', '#f783ac'];
const HASG = t => t === 'bell' || t === 'lshelf' || t === 'hshelf';
const BTYPE = {
  bell: 'peaking',
  lshelf: 'lowshelf',
  hshelf: 'highshelf',
  lcut: 'highpass',
  hcut: 'lowpass',
  notch: 'notch',
};
const nb = (type, f, g = 0) => ({
  on: true,
  type,
  f,
  g,
  q: type === 'lcut' || type === 'hcut' ? 0.71 : 1,
  slope: 24,
  mode: 'st',
  dyn: false,
  thr: -24,
  rng: -6,
});
const dynOff = (b, l) => (l <= b.thr ? 0 : Math.sign(b.rng) * Math.min(Math.abs(b.rng), (l - b.thr) * 0.6));
function bandFilters(ac, b) {
  const n = b.type === 'lcut' || b.type === 'hcut' ? Math.max(1, b.slope / 12) : 1;
  return [...Array(n)].map(() => BQ(ac, BTYPE[b.type], b.f, b.q, HASG(b.type) ? b.g : 0));
}
const rq = [...Array(4)].map(() => gctx.createBiquadFilter());
function bandResp(b, out) {
  out.fill(0);
  if (!b.on) return out;
  const f = rq[0];
  f.type = BTYPE[b.type];
  f.frequency.value = b.f;
  f.Q.value = b.q;
  f.gain.value = HASG(b.type) ? b.g : 0;
  f.getFrequencyResponse(FQ, mg, ph);
  const n = b.type === 'lcut' || b.type === 'hcut' ? b.slope / 12 : 1;
  for (let i = 0; i < 240; i++) out[i] = n * 20 * Math.log10(mg[i] + 1e-9);
  return out;
}
FX.bussola = {
  n: 'Compass',
  s: 'EQ dinamico a 8 bande, Mid/Side',
  sk: 'bu',
  w: 640,
  def: () => ({
    bands: [nb('lcut', 40), nb('lshelf', 120), nb('bell', 600), nb('bell', 2500), nb('hshelf', 9000)],
    out: 0,
    sel: 2,
    cmp: -1,
    spec: true,
  }),
  pre: {
    'Pulizia voce': {
      bands: [
        nb('lcut', 90),
        nb('bell', 250, -3),
        { ...nb('bell', 3200, 2.5), q: 0.8 },
        { ...nb('bell', 6500, 0), dyn: true, thr: -30, rng: -6, q: 3 },
        nb('hshelf', 11000, 2),
      ],
      out: 0,
      sel: 3,
      cmp: -1,
      spec: true,
    },
    'Basso controllato': {
      bands: [
        nb('lcut', 30),
        { ...nb('bell', 90, 0), dyn: true, thr: -20, rng: -5, q: 1.2 },
        nb('bell', 250, -2),
        nb('bell', 800, 1.5),
        { ...nb('hcut', 6000), slope: 12 },
      ],
      out: 0,
      sel: 1,
      cmp: -1,
      spec: true,
    },
    'Mix più largo (Side)': {
      bands: [
        { ...nb('lcut', 150), mode: 's' },
        { ...nb('hshelf', 6000, 3), mode: 's' },
        { ...nb('lcut', 25), mode: 'm' },
      ],
      out: 0,
      sel: 1,
      cmp: -1,
      spec: true,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      sp = ac.createChannelSplitter(2),
      Mg = G(ac, 0.5),
      Sg = G(ac, 0.5),
      inv = G(ac, -1),
      mO = G(ac),
      sO = G(ac),
      Ls = G(ac),
      Rs = G(ac),
      sN = G(ac, -1),
      mg2 = ac.createChannelMerger(2),
      og = G(ac),
      an = ac.createAnalyser();
    an.fftSize = 4096;
    an.smoothingTimeConstant = 0.78;
    i.connect(sp);
    sp.connect(Mg, 0);
    sp.connect(Mg, 1);
    sp.connect(Sg, 0);
    sp.connect(inv, 1);
    inv.connect(Sg);
    mO.connect(Ls);
    mO.connect(Rs);
    sO.connect(Ls);
    sO.connect(sN);
    sN.connect(Rs);
    Ls.connect(mg2, 0, 0);
    Rs.connect(mg2, 0, 1);
    mg2.connect(og);
    og.connect(o);
    og.connect(an);
    let sig = null,
      built = [],
      BN = [];
    const rebuild = () => {
      built.forEach(x => {
        try {
          x.disconnect();
        } catch (_) {}
      });
      built = [];
      BN = [];
      try {
        Mg.disconnect();
      } catch (_) {}
      try {
        Sg.disconnect();
      } catch (_) {}
      let cm = Mg,
        cs = Sg;
      p.bands.forEach((b, k) => {
        const bn = { fl: [] };
        BN[k] = bn;
        if (!b.on) return;
        const chans = b.mode === 'm' ? ['m'] : b.mode === 's' ? ['s'] : ['m', 's'];
        if (b.dyn && HASG(b.type)) {
          const src = b.mode === 's' ? cs : cm,
            bp = BQ(ac, 'bandpass', b.f, Math.max(0.7, b.q));
          src.connect(bp);
          const d = det(ac, bp, 0.025, l => dynOff(b, l));
          bn.bp = bp;
          bn.d = d;
          built.push(bp, ...d.nodes);
        }
        chans.forEach(ch => {
          const fl = bandFilters(ac, b);
          built.push(...fl);
          let cur = ch === 'm' ? cm : cs;
          fl.forEach(f => {
            cur.connect(f);
            cur = f;
            if (bn.d) bn.d.m.connect(f.gain);
          });
          bn.fl.push(...fl);
          if (ch === 'm') cm = cur;
          else cs = cur;
        });
      });
      cm.connect(mO);
      cs.connect(sO);
    };
    return {
      i,
      o,
      an,
      set(p) {
        const s = p.bands.map(b => [b.on, b.type, b.mode, b.dyn, b.slope].join()).join('|');
        if (s !== sig) {
          sig = s;
          rebuild();
        }
        p.bands.forEach((b, k) => {
          const bn = BN[k];
          if (!bn) return;
          bn.fl.forEach(f => {
            ST(f.frequency, b.f, ac);
            ST(f.Q, b.q, ac);
            if (HASG(b.type)) ST(f.gain, b.g, ac);
          });
          if (bn.d) {
            bn.d.map(l => dynOff(b, l));
            ST(bn.bp.frequency, b.f, ac);
          }
        });
        ST(og.gain, dbg(p.out), ac);
      },
      kill() {
        built.forEach(x => {
          try {
            x.disconnect();
          } catch (_) {}
        });
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(230),
      tot2 = new Float32Array(240),
      one = new Float32Array(240);
    let hov = -1,
      dragB = -1;
    const geo = () => {
      const W = c.clientWidth,
        H = c.clientHeight;
      return {
        x0: 34,
        x1: W - 8,
        y0: 8,
        y1: H - 22,
        X: f => fX(f, 34, W - 8),
        F: x => clamp(xF(x, 34, W - 8), 20, 20000),
        Y: d => 8 + (H - 30) / 2 - ((d / 24) * (H - 30)) / 2,
        D: y => ((8 + (H - 30) / 2 - y) / ((H - 30) / 2)) * 24,
      };
    };
    const hp = (b, q) => [q.X(b.f), HASG(b.type) ? q.Y(b.g) : q.Y(0)];
    const paint = () => {
      const [g, W, H] = fit(c),
        q = geo();
      g.fillStyle = '#0c1016';
      g.fillRect(0, 0, W, H);
      freqGrid(g, q.x0, q.x1, q.y0, q.y1, true);
      g.font = '500 10px Inter,sans-serif';
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      [-18, -12, -6, 0, 6, 12, 18].forEach(d => {
        const y = Math.round(q.Y(d)) + 0.5;
        g.strokeStyle = d ? '#ffffff0d' : '#ffffff26';
        g.beginPath();
        g.moveTo(q.x0, y);
        g.lineTo(q.x1, y);
        g.stroke();
        g.fillStyle = '#ffffff60';
        g.fillText((d > 0 ? '+' : '') + d, q.x0 - 6, y);
      });
      g.textAlign = 'start';
      g.textBaseline = 'alphabetic';
      const nd = h.nd();
      if (p.spec && nd) {
        const pts = specPath(
          g,
          nd.an,
          x => q.F(x),
          v => q.y1 - clamp((v + 96) / 84) * (q.y1 - q.y0),
          0,
          q.x0,
          q.x1,
          true,
        );
        g.beginPath();
        g.moveTo(q.x0, q.y1);
        pts.forEach(([x, y]) => g.lineTo(x, y));
        g.lineTo(q.x1, q.y1);
        g.fillStyle = '#5aa9ff1c';
        g.fill();
      }
      const ct = p.cmp >= 0 && E?.tr[p.cmp]?.fa;
      if (ct) {
        const pts = specPath(
          g,
          ct,
          x => q.F(x),
          v => q.y1 - clamp((v + 96) / 84) * (q.y1 - q.y0),
          0,
          q.x0,
          q.x1,
          true,
        );
        g.beginPath();
        pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.strokeStyle = '#ffb86b99';
        g.lineWidth = 1.2;
        g.stroke();
        g.lineWidth = 1;
      }
      tot2.fill(0);
      p.bands.forEach((b, k) => {
        bandResp(b, one);
        for (let j = 0; j < 240; j++) tot2[j] += one[j];
        if (k === p.sel && b.on) {
          g.beginPath();
          for (let j = 0; j < 240; j++) {
            const x = q.x0 + (j / 239) * (q.x1 - q.x0),
              y = q.Y(clamp(one[j], -30, 30));
            j ? g.lineTo(x, y) : g.moveTo(x, y);
          }
          g.lineTo(q.x1, q.Y(0));
          g.lineTo(q.x0, q.Y(0));
          g.fillStyle = BCOL[k] + '30';
          g.fill();
        }
      });
      g.beginPath();
      for (let j = 0; j < 240; j++) {
        const x = q.x0 + (j / 239) * (q.x1 - q.x0),
          y = q.Y(clamp(tot2[j] + p.out, -30, 30));
        j ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.strokeStyle = h.t && !p.on ? '#777' : '#e9f2ff';
      g.lineWidth = 2;
      g.stroke();
      g.lineWidth = 1;
      p.bands.forEach((b, k) => {
        const [x, y] = hp(b, q);
        g.beginPath();
        g.arc(x, y, k === p.sel ? 8 : 6.5, 0, 7);
        g.fillStyle = b.on ? BCOL[k] : '#555';
        g.fill();
        g.strokeStyle = k === p.sel || k === hov ? '#fff' : '#000';
        g.lineWidth = k === p.sel ? 2 : 1;
        g.stroke();
        g.lineWidth = 1;
        if (b.dyn) {
          g.beginPath();
          g.arc(x, y, 12, 0, 7);
          g.strokeStyle = BCOL[k] + 'aa';
          g.setLineDash([3, 3]);
          g.stroke();
          g.setLineDash([]);
        }
        if (b.mode !== 'st') {
          g.fillStyle = '#000';
          g.font = '700 9px Inter,sans-serif';
          g.textAlign = 'center';
          g.fillText(b.mode.toUpperCase(), x, y + 3);
          g.textAlign = 'start';
        }
      });
    };
    live(c, paint);
    reg(c, paint);
    const pt = ev => {
        const r = c.getBoundingClientRect();
        return [ev.clientX - r.left, ev.clientY - r.top];
      },
      hit = (x, y) => {
        const q = geo();
        let best = -1,
          bd = 13;
        p.bands.forEach((b, k) => {
          const [bx, by] = hp(b, q),
            d = Math.hypot(bx - x, by - y);
          if (d < bd) {
            bd = d;
            best = k;
          }
        });
        return best;
      };
    c.addEventListener('pointerdown', ev => {
      const [x, y] = pt(ev),
        k = hit(x, y);
      if (k < 0) return;
      if (ev.altKey) {
        p.bands.splice(k, 1);
        p.sel = Math.min(p.sel, p.bands.length - 1);
        ap();
        bandUI();
        refresh();
        return;
      }
      p.sel = k;
      dragB = k;
      c.setPointerCapture(ev.pointerId);
      bandUI();
      refresh();
    });
    c.addEventListener('pointermove', ev => {
      const [x, y] = pt(ev);
      if (dragB < 0) {
        const k = hit(x, y);
        if (k !== hov) {
          hov = k;
          c.style.cursor = k >= 0 ? 'grab' : 'crosshair';
        }
        return;
      }
      const b = p.bands[dragB],
        q = geo();
      b.f = Math.round(q.F(x));
      if (HASG(b.type)) b.g = clamp(Math.round(q.D(y) * 10) / 10, -24, 24);
      ap();
      refresh();
      showTip(ev, hz(b.f) + (HASG(b.type) ? ' · ' + dB(b.g) : ''));
    });
    c.addEventListener('pointerup', () => {
      dragB = -1;
      tip.style.display = 'none';
    });
    c.addEventListener('dblclick', ev => {
      const [x, y] = pt(ev),
        k = hit(x, y),
        q = geo();
      if (k >= 0) {
        p.bands.splice(k, 1);
        p.sel = Math.max(0, Math.min(p.sel, p.bands.length - 1));
      } else if (p.bands.length < 8) {
        p.bands.push(nb('bell', Math.round(q.F(x)), clamp(Math.round(q.D(y) * 10) / 10, -24, 24)));
        p.sel = p.bands.length - 1;
      }
      ap();
      bandUI();
      refresh();
    });
    c.addEventListener(
      'wheel',
      ev => {
        const b = p.bands[hov >= 0 ? hov : p.sel];
        if (!b) return;
        ev.preventDefault();
        b.q = clamp(b.q * (ev.deltaY > 0 ? 0.9 : 1.1), 0.1, 18);
        ap();
        refresh();
        showTip(ev, 'Q ' + b.q.toFixed(2));
        clearTimeout(c.tt);
        c.tt = setTimeout(() => (tip.style.display = 'none'), 600);
      },
      { passive: false },
    );
    const tabs = el('div', 'btabs'),
      bp = el('div', 'bpanel');
    const bandUI = () => {
      tabs.replaceChildren(
        ...p.bands.map((b, k) => {
          const t2 = el('button', null, String(k + 1));
          t2.style.setProperty('--bc', BCOL[k]);
          t2.title = 'Banda ' + (k + 1);
          t2.onclick = () => {
            p.sel = k;
            bandUI();
            refresh();
          };
          reg(t2, () => {
            t2.classList.toggle('on', p.sel === k);
            t2.classList.toggle('off', !b.on);
          });
          return t2;
        }),
      );
      if (p.bands.length < 8) {
        const a = el('button', null, '+');
        a.title = 'Aggiungi banda';
        a.onclick = () => {
          p.bands.push(nb('bell', 1000));
          p.sel = p.bands.length - 1;
          ap();
          bandUI();
          refresh();
        };
        tabs.append(a);
      }
      const b = p.bands[p.sel];
      if (!b) {
        bp.replaceChildren(el('div', 'hint', 'Doppio clic sul grafico per aggiungere una banda.'));
        return;
      }
      const col = BCOL[p.sel],
        aps = () => ap();
      const top = row(
        tgl(
          'Attiva',
          () => b.on,
          v => {
            b.on = v;
            ap();
          },
        ),
        pick(
          [
            ['bell', 'Campana'],
            ['lshelf', 'Scaffale basso'],
            ['hshelf', 'Scaffale alto'],
            ['lcut', 'Taglio bassi'],
            ['hcut', 'Taglio alti'],
            ['notch', 'Notch'],
          ],
          () => b.type,
          v => {
            b.type = v;
            if (v === 'lcut' || v === 'hcut') b.q = 0.71;
            ap();
            bandUI();
          },
          'Tipo banda',
        ),
        pick(
          [
            ['st', 'Stereo'],
            ['m', 'Mid'],
            ['s', 'Side'],
          ],
          () => b.mode,
          v => {
            b.mode = v;
            ap();
          },
          'Canali',
        ),
        b.type === 'lcut' || b.type === 'hcut'
          ? pick(
              [
                ['12', '12 dB/ott'],
                ['24', '24 dB/ott'],
                ['48', '48 dB/ott'],
              ],
              () => b.slope,
              v => {
                b.slope = +v;
                ap();
              },
              'Pendenza',
            )
          : tgl(
              'Dinamica',
              () => b.dyn,
              v => {
                b.dyn = v;
                ap();
                bandUI();
              },
            ),
      );
      const ks = [
        { k: 'f', l: 'Frequenza', min: 20, max: 20000, log: 1, f: hz, c: col },
        { k: 'q', l: 'Q', min: 0.1, max: 18, log: 1, f: x1, c: col },
      ];
      if (HASG(b.type)) ks.splice(1, 0, { k: 'g', l: 'Guadagno', min: -24, max: 24, bi: 1, f: dB, c: col });
      if (b.dyn && HASG(b.type))
        ks.push(
          { k: 'thr', l: 'Soglia', min: -60, max: 0, f: dB, c: col },
          { k: 'rng', l: 'Escursione', min: -18, max: 18, bi: 1, f: dB, c: col },
        );
      bp.replaceChildren(top, kr(ks, b, aps, 'gr', 's'));
    };
    bandUI();
    const foot = row(
      tgl(
        'Analizzatore',
        () => p.spec,
        v => (p.spec = v),
      ),
      el('span', 'plab', 'Confronta con'),
      pick(
        [
          ['-1', 'nessuna traccia'],
          ...tracks.map((t2, k) => [String(k), t2.name]).filter(([k]) => +k !== h.sc),
        ],
        () => p.cmp,
        v => (p.cmp = +v),
        'Traccia da confrontare',
      ),
      el('span', 'sp'),
      knob({ k: 'out', l: 'Uscita', min: -18, max: 18, bi: 1, f: dB, c: '#e9f2ff', sz: 's' }, p, ap),
    );
    return [
      c,
      el(
        'div',
        'hint',
        'Trascina i punti · doppio clic aggiunge o toglie una banda · rotella = Q · Alt+clic rimuove',
      ),
      tabs,
      bp,
      foot,
    ];
  },
};
/* ===== Atlas: compressor with seven circuits and sidechain ===== */
const CIRC = {
  dig: { n: 'Digitale', k: 1, a: 1, r: 1, c: 0, ev: 0 },
  vca: { n: 'VCA studio', k: 0.6, a: 1, r: 1, c: 0.12, ev: 0 },
  vcl: { n: 'VCA classico', k: 0, a: 1.4, r: 0.9, c: 0.22, ev: 1 },
  fet: { n: 'FET', k: 0, a: 0.18, r: 0.6, c: 0.35, ev: 0 },
  fev: { n: 'FET vintage', k: 0, a: 0.12, r: 0.5, c: 0.5, ev: 1 },
  opt: { n: 'Ottico', k: 2.5, a: 3, r: 2.4, c: 0.18, ev: 1 },
  tub: { n: 'Valvolare', k: 4, a: 2, r: 1.6, c: 0.4, ev: 1 },
};
function colorCurve(a, even) {
  const n = 2048,
    c = new Float32Array(n),
    k = 1 + a * 6;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1,
      y = even ? Math.tanh(k * (x + 0.15 * a * x * x)) / Math.tanh(k) : Math.tanh(k * x) / Math.tanh(k);
    c[i] = a < 0.005 ? x : y;
  }
  return c;
}
FX.ciurma = {
  n: 'Atlas',
  s: 'Compressore a 7 circuiti con sidechain',
  sk: 'ci',
  w: 620,
  def: () => ({
    mode: 'vca',
    inp: 0,
    thr: -20,
    ratio: 4,
    att: 10,
    rel: 150,
    knee: 6,
    col: 0.5,
    mk: 0,
    auto: true,
    mix: 1,
    sc: -1,
    schp: 20,
  }),
  pre: {
    'Voce in primo piano': {
      mode: 'opt',
      inp: 0,
      thr: -24,
      ratio: 3,
      att: 15,
      rel: 300,
      knee: 10,
      col: 0.5,
      mk: 0,
      auto: true,
      mix: 1,
      sc: -1,
      schp: 80,
    },
    'Batteria aggressiva': {
      mode: 'fev',
      inp: 4,
      thr: -22,
      ratio: 8,
      att: 1,
      rel: 80,
      knee: 0,
      col: 0.8,
      mk: 0,
      auto: true,
      mix: 0.55,
      sc: -1,
      schp: 20,
    },
    'Colla del bus': {
      mode: 'vcl',
      inp: 0,
      thr: -14,
      ratio: 2,
      att: 30,
      rel: 200,
      knee: 4,
      col: 0.4,
      mk: 0,
      auto: true,
      mix: 1,
      sc: -1,
      schp: 90,
    },
    'Pompa (sidechain)': {
      mode: 'dig',
      inp: 0,
      thr: -30,
      ratio: 10,
      att: 2,
      rel: 180,
      knee: 2,
      col: 0,
      mk: 0,
      auto: false,
      mix: 1,
      sc: -1,
      schp: 20,
    },
    'Basso livellato': {
      mode: 'tub',
      inp: 0,
      thr: -20,
      ratio: 4,
      att: 20,
      rel: 250,
      knee: 12,
      col: 0.6,
      mk: 0,
      auto: true,
      mix: 1,
      sc: -1,
      schp: 20,
    },
  },
  mk(ac, p, e) {
    const i = st2(ac),
      o = G(ac),
      inG = G(ac),
      dc = ac.createDynamicsCompressor(),
      vca = G(ac, 0),
      col = shaper(ac, colorCurve(0, 0), '2x'),
      mk = G(ac),
      wet = G(ac),
      dry = G(ac, 0),
      scIn = G(ac),
      hp = BQ(ac, 'highpass', 20, 0.707),
      gan = ac.createAnalyser();
    gan.fftSize = 256;
    i.connect(inG);
    i.connect(dry);
    dry.connect(o);
    col.connect(mk);
    mk.connect(wet);
    wet.connect(o);
    scIn.connect(hp);
    const d = det(ac, hp, 0.03, () => 1);
    d.m.connect(vca.gain);
    d.m.connect(gan);
    let path = '',
      scSrc = null,
      cc = '';
    const cur = () => CIRC[p.mode] || CIRC.dig;
    const route = np => {
      if (np === path) return;
      path = np;
      try {
        inG.disconnect();
      } catch (_) {}
      try {
        dc.disconnect();
      } catch (_) {}
      try {
        vca.disconnect();
      } catch (_) {}
      if (np === 'dc') {
        inG.connect(dc);
        dc.connect(col);
      } else {
        inG.connect(vca);
        vca.connect(col);
      }
      if (scSrc === inG) inG.connect(scIn);
    };
    return {
      i,
      o,
      dc,
      gan,
      get side() {
        return path === 'sc';
      },
      set(p, e2) {
        const C = cur(),
          en = e2 || e;
        const ext = p.sc >= 0 && en?.tr[p.sc];
        route(ext || p.schp > 25 ? 'sc' : 'dc');
        const want = ext ? en.tr[p.sc].in : inG;
        if (scSrc !== want) {
          if (scSrc)
            try {
              scSrc.disconnect(scIn);
            } catch (_) {}
          want.connect(scIn);
          scSrc = want;
        }
        const R = p.ratio * (p.mode === 'fev' ? 1.3 : p.mode === 'tub' ? 0.75 : 1),
          K = Math.min(40, p.knee + C.k * 6),
          A = clamp(p.att * C.a, 0.1, 1000),
          Rl = clamp(p.rel * C.r, 5, 3000);
        ST(inG.gain, dbg(p.inp), ac);
        ST(dc.threshold, p.thr, ac);
        ST(dc.ratio, clamp(R, 1, 20), ac);
        ST(dc.knee, K, ac);
        ST(dc.attack, A / 1000, ac);
        ST(dc.release, Rl / 1000, ac);
        ST(hp.frequency, Math.max(20, p.schp), ac);
        d.tau((Math.sqrt(A * Rl) / 1000) * 0.7);
        d.map(l => dbg(gcomp(l, p.thr, R, K)));
        const key = p.mode + '|' + p.col.toFixed(2);
        if (key !== cc) {
          cc = key;
          col.curve = colorCurve(C.c * p.col * 2, C.ev);
        }
        const am = p.auto ? -gcomp(0, p.thr, R, K) * 0.5 : 0;
        ST(mk.gain, dbg(p.mk + am), ac);
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix, ac);
      },
      gr() {
        if (path === 'dc') return dc.reduction;
        const b = gan._b || (gan._b = new Float32Array(gan.fftSize));
        gan.getFloatTimeDomainData(b);
        let s = 0;
        for (const v of b) s += v;
        return 20 * Math.log10(Math.max(1e-4, s / b.length));
      },
      kill() {
        if (scSrc)
          try {
            scSrc.disconnect(scIn);
          } catch (_) {}
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(150),
      hist = new Float32Array(160);
    let hi = 0;
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        gr = nd && p.on ? Math.min(0, nd.gr()) : 0;
      hist[(hi = (hi + 1) % 160)] = gr;
      g.fillStyle = '#10141a';
      g.fillRect(0, 0, W, H);
      const tw = H - 20,
        tx = 8,
        ty = 8,
        toX = v => tx + ((v + 60) / 60) * tw,
        toY = v => ty + tw - ((v + 60) / 60) * tw;
      g.strokeStyle = '#ffffff14';
      for (let v = -60; v <= 0; v += 12) {
        g.beginPath();
        g.moveTo(toX(v) + 0.5, ty);
        g.lineTo(toX(v) + 0.5, ty + tw);
        g.moveTo(tx, toY(v) + 0.5);
        g.lineTo(tx + tw, toY(v) + 0.5);
        g.stroke();
      }
      const C = CIRC[p.mode],
        R = p.ratio * (p.mode === 'fev' ? 1.3 : p.mode === 'tub' ? 0.75 : 1),
        K = Math.min(40, p.knee + C.k * 6);
      g.beginPath();
      for (let v = -60; v <= 0; v += 0.5) {
        const y = v + gcomp(v, p.thr, R, K);
        v === -60 ? g.moveTo(toX(v), toY(y)) : g.lineTo(toX(v), toY(y));
      }
      g.strokeStyle = '#8fd0ff';
      g.lineWidth = 2;
      g.stroke();
      g.lineWidth = 1;
      g.fillStyle = '#8fd0ff55';
      g.fillRect(toX(p.thr) - 0.5, ty, 1, tw);
      const gx = tx + tw + 16,
        gw = W - gx - 10;
      g.fillStyle = '#0a0d11';
      g.fillRect(gx, ty, gw, tw);
      g.beginPath();
      for (let k = 0; k < 160; k++) {
        const v = hist[(hi + 1 + k) % 160],
          x = gx + (k / 159) * gw,
          y = ty + clamp(-v / 24) * tw;
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.lineTo(gx + gw, ty);
      g.lineTo(gx, ty);
      g.fillStyle = '#ff8a3d55';
      g.fill();
      g.font = '500 10px Inter,sans-serif';
      g.fillStyle = '#ffffff80';
      [0, 6, 12, 18, 24].forEach(v => g.fillText('-' + v, gx + gw - 22, ty + (v / 24) * tw + (v ? -3 : 10)));
      g.fillStyle = '#ffb36b';
      g.font = '600 13px Inter,sans-serif';
      g.textAlign = 'left';
      g.fillText('GR ' + gr.toFixed(1) + ' dB', gx + 6, ty + tw - 6);
      g.textAlign = 'start';
    };
    live(c, paint);
    reg(c, paint);
    const scS = pick(
      [['-1', 'Interno'], ...tracks.map((t2, k) => [String(k), t2.name]).filter(([k]) => +k !== h.sc)],
      () => p.sc,
      v => {
        p.sc = +v;
        ap();
      },
      'Sorgente sidechain',
    );
    return [
      bRow(
        Object.entries(CIRC).map(([k, v]) => [k, v.n]),
        () => p.mode,
        v => {
          p.mode = v;
          ap();
        },
      ),
      c,
      kr(
        [
          { k: 'inp', l: 'Ingresso', min: -12, max: 24, bi: 1, f: dB },
          { k: 'thr', l: 'Soglia', min: -60, max: 0, f: dB },
          { k: 'ratio', l: 'Rapporto', min: 1, max: 20, log: 1, f: rat },
          { k: 'att', l: 'Attacco', min: 0.1, max: 200, log: 1, f: v => v.toFixed(v < 10 ? 1 : 0) + ' ms' },
          { k: 'rel', l: 'Rilascio', min: 10, max: 2000, log: 1, f: ms },
          { k: 'knee', l: 'Ginocchio', min: 0, max: 24, f: v => v.toFixed(0) + ' dB' },
          { k: 'col', l: 'Carattere', min: 0, max: 1, f: pct },
          { k: 'mk', l: 'Guadagno', min: -12, max: 24, bi: 1, f: dB },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: '#8fd0ff' })),
        p,
        ap,
        'st',
        's',
      ),
      row(
        tgl(
          'Auto guadagno',
          () => p.auto,
          v => {
            p.auto = v;
            ap();
          },
        ),
        el('span', 'plab', 'Sidechain'),
        scS,
        knob({ k: 'schp', l: 'Filtro SC', min: 20, max: 500, log: 1, f: hz, c: '#8fd0ff', sz: 's' }, p, ap),
      ),
    ];
  },
};
/* ===== Cetus: dynamic resonance suppressor ===== */
const QB = 28,
  QF = [...Array(QB)].map((_, k) => 150 * Math.pow(16000 / 150, k / (QB - 1)));
FX.quiete = {
  n: 'Cetus',
  s: 'Soppressore dinamico di risonanze',
  sk: 'qu',
  w: 600,
  tick: true,
  def: () => ({
    depth: 6,
    sharp: 0.5,
    sens: 0.5,
    att: 5,
    rel: 80,
    lo: 1200,
    hi: 14000,
    mix: 1,
    delta: false,
    out: 0,
  }),
  pre: {
    'Voce morbida': {
      depth: 6,
      sharp: 0.55,
      sens: 0.55,
      att: 5,
      rel: 90,
      lo: 1500,
      hi: 12000,
      mix: 1,
      delta: false,
      out: 0,
    },
    'Chitarra senza asprezze': {
      depth: 8,
      sharp: 0.4,
      sens: 0.5,
      att: 8,
      rel: 120,
      lo: 800,
      hi: 8000,
      mix: 0.9,
      delta: false,
      out: 0,
    },
    'Bus delicato': {
      depth: 3,
      sharp: 0.3,
      sens: 0.4,
      att: 10,
      rel: 150,
      lo: 200,
      hi: 16000,
      mix: 0.8,
      delta: false,
      out: 0,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      an = ac.createAnalyser(),
      oan = ac.createAnalyser(),
      wet = G(ac),
      dry = G(ac, 0),
      og = G(ac);
    an.fftSize = 4096;
    an.smoothingTimeConstant = 0.2;
    oan.fftSize = 4096;
    oan.smoothingTimeConstant = 0.8;
    i.connect(an);
    const fl = QF.map(f => BQ(ac, 'peaking', f, 4, 0));
    [i, ...fl].reduce((a, b) => (a.connect(b), b));
    fl[QB - 1].connect(wet);
    i.connect(dry);
    wet.connect(og);
    dry.connect(og);
    og.connect(o);
    og.connect(oan);
    const cut = new Float32Array(QB),
      E2 = new Float32Array(QB),
      buf = new Float32Array(an.frequencyBinCount);
    let last = 0,
      P = p;
    return {
      i,
      o,
      oan,
      cut,
      set(p2) {
        P = p2;
        fl.forEach(f => ST(f.Q, 2 + p2.sharp * 12, ac));
        ST(wet.gain, p2.delta ? 1 : p2.mix, ac);
        ST(dry.gain, p2.delta ? -1 : 1 - p2.mix, ac);
        ST(og.gain, dbg(p2.out), ac);
      },
      tick() {
        const t = ac.currentTime,
          dt = clamp(t - last, 0.001, 0.2);
        last = t;
        if (!P.on) return;
        an.getFloatFrequencyData(buf);
        const sr = ac.sampleRate,
          bw = Math.pow(2, 1 / 8);
        for (let k = 0; k < QB; k++) {
          const b0 = Math.floor((QF[k] / bw / (sr / 2)) * buf.length),
            b1 = Math.ceil(((QF[k] * bw) / (sr / 2)) * buf.length);
          let m = -160;
          for (let b = b0; b <= b1 && b < buf.length; b++) if (buf[b] > m) m = buf[b];
          E2[k] = m;
        }
        const th = 1.5 + (1 - P.sens) * 9;
        for (let k = 0; k < QB; k++) {
          let s = 0,
            n = 0;
          for (let j = k - 4; j <= k + 4; j++)
            if (j >= 0 && j < QB && j !== k) {
              s += E2[j];
              n++;
            }
          const ex = E2[k] - s / n - th,
            inR = QF[k] >= P.lo && QF[k] <= P.hi && E2[k] > -80,
            tg = inR ? clamp(ex * 1.2, 0, P.depth) : 0,
            tc = (tg > cut[k] ? P.att : P.rel) / 1000;
          cut[k] += (tg - cut[k]) * (1 - Math.exp(-dt / Math.max(0.001, tc)));
          fl[k].gain.setTargetAtTime(-cut[k], t, 0.008);
        }
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(170);
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        x0 = 8,
        x1 = W - 8,
        y0 = 6,
        y1 = H - 20,
        Y = v => y1 - clamp((v + 100) / 90) * (y1 - y0);
      g.fillStyle = '#12151b';
      g.fillRect(0, 0, W, H);
      freqGrid(g, x0, x1, y0, y1, true);
      g.fillStyle = '#8fd3c712';
      g.fillRect(fX(p.lo, x0, x1), y0, fX(p.hi, x0, x1) - fX(p.lo, x0, x1), y1 - y0);
      if (nd) {
        const pts = specPath(g, nd.oan, x => xF(x, x0, x1), Y, 0, x0, x1, true);
        g.beginPath();
        pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.strokeStyle = '#cfe9e4aa';
        g.stroke();
        nd.cut.forEach((v, k) => {
          const x = fX(QF[k], x0, x1),
            hh = (v / 12) * (y1 - y0) * 0.5;
          if (hh > 0.5) {
            g.fillStyle = '#ff7a8a';
            g.fillRect(x - 3, y0, 6, hh);
          }
        });
      }
      g.fillStyle = '#ffffff70';
      g.font = '500 10px Inter,sans-serif';
      g.fillText('riduzione in corso', x0 + 4, y0 + 12);
    };
    live(c, paint);
    reg(c, paint);
    return [
      c,
      kr(
        [
          { k: 'depth', l: 'Profondità', min: 0, max: 18, f: v => v.toFixed(1) + ' dB' },
          { k: 'sharp', l: 'Nitidezza', min: 0, max: 1, f: pct },
          { k: 'sens', l: 'Selettività', min: 0, max: 1, f: pct },
          { k: 'att', l: 'Attacco', min: 1, max: 50, log: 1, f: ms },
          { k: 'rel', l: 'Rilascio', min: 10, max: 500, log: 1, f: ms },
          { k: 'lo', l: 'Da', min: 20, max: 20000, log: 1, f: hz },
          { k: 'hi', l: 'A', min: 20, max: 20000, log: 1, f: hz },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: '#8fd3c7' })),
        p,
        ap,
        'gr',
        's',
      ),
      row(
        tgl(
          'Ascolta ciò che toglie (delta)',
          () => p.delta,
          v => {
            p.delta = v;
            ap();
          },
        ),
      ),
    ];
  },
};
/* ===== Abyss: algorithmic reverb, feedback delay network ===== */
const AB_BASE = [31.3, 37.9, 41.7, 47.3, 53.9, 59.3, 67.1, 73.7];
const AB_MODES = {
  sala: { n: 'Sala', size: 0.6, decay: 2.8, diff: 0.7, mod: 0.25, rate: 0.5, damp: 7000, pre: 20 },
  lamiera: { n: 'Lamiera', size: 0.35, decay: 2, diff: 0.9, mod: 0.15, rate: 0.8, damp: 11000, pre: 5 },
  camera: { n: 'Camera', size: 0.25, decay: 1.1, diff: 0.6, mod: 0.1, rate: 0.7, damp: 6000, pre: 8 },
  ottanta: { n: 'Anni 80', size: 0.75, decay: 3.6, diff: 0.8, mod: 0.55, rate: 0.35, damp: 9000, pre: 30 },
  nebulosa: { n: 'Nebulosa', size: 1, decay: 9, diff: 0.95, mod: 0.6, rate: 0.2, damp: 5500, pre: 60 },
  infinito: { n: 'Infinito', size: 0.9, decay: 60, diff: 0.9, mod: 0.4, rate: 0.25, damp: 6000, pre: 20 },
};
FX.abisso = {
  n: 'Abyss',
  s: 'Riverbero algoritmico, da stanza a spazio infinito',
  sk: 'ab',
  w: 640,
  def: () => ({
    mode: 'sala',
    mix: 0.28,
    pre: 20,
    decay: 2.8,
    size: 0.6,
    diff: 0.7,
    mod: 0.25,
    rate: 0.5,
    damp: 7000,
    bass: 0,
    lc: 150,
    hc: 12000,
    width: 1,
  }),
  pre: {
    'Voce pop': {
      mode: 'lamiera',
      mix: 0.22,
      pre: 35,
      decay: 1.8,
      size: 0.35,
      diff: 0.9,
      mod: 0.15,
      rate: 0.8,
      damp: 9000,
      bass: -2,
      lc: 250,
      hc: 10000,
      width: 1,
    },
    'Rullante anni 80': {
      mode: 'ottanta',
      mix: 0.35,
      pre: 10,
      decay: 2.4,
      size: 0.6,
      diff: 0.8,
      mod: 0.5,
      rate: 0.4,
      damp: 8000,
      bass: -3,
      lc: 300,
      hc: 9000,
      width: 1,
    },
    'Nebulosa infinita': {
      mode: 'nebulosa',
      mix: 0.5,
      pre: 80,
      decay: 14,
      size: 1,
      diff: 0.95,
      mod: 0.65,
      rate: 0.2,
      damp: 5000,
      bass: 0,
      lc: 200,
      hc: 9000,
      width: 1,
    },
    'Stanza naturale': {
      mode: 'camera',
      mix: 0.18,
      pre: 5,
      decay: 0.9,
      size: 0.25,
      diff: 0.6,
      mod: 0.1,
      rate: 0.7,
      damp: 6500,
      bass: 0,
      lc: 100,
      hc: 14000,
      width: 0.8,
    },
  },
  mk(ac, p) {
    const N = 8,
      i = st2(ac),
      o = G(ac),
      dry = G(ac),
      wet = G(ac),
      sp = ac.createChannelSplitter(2),
      mono = G(ac, 0.5),
      pre = ac.createDelay(1),
      lc = BQ(ac, 'highpass', 150, 0.6),
      hc = BQ(ac, 'lowpass', 12000, 0.6);
    i.connect(dry);
    dry.connect(o);
    i.connect(sp);
    sp.connect(mono, 0);
    sp.connect(mono, 1);
    mono.connect(pre);
    pre.connect(lc);
    lc.connect(hc);
    const ap4 = [220, 530, 1210, 2600].map(f => BQ(ac, 'allpass', f, 0.5));
    [hc, ...ap4].reduce((a, b) => (a.connect(b), b));
    const sum = G(ac, -2 / N),
      mg2 = ac.createChannelMerger(2),
      L = G(ac),
      R = G(ac),
      lines = [];
    for (let k = 0; k < N; k++) {
      const inp = G(ac),
        d = ac.createDelay(4),
        dm = BQ(ac, 'lowpass', 7000, 0.5),
        bs = BQ(ac, 'lowshelf', 250, null, 0),
        fb = G(ac, 0.5),
        inj = G(ac, k % 2 ? -0.35 : 0.35);
      ap4[3].connect(inj);
      inj.connect(inp);
      inp.connect(d);
      d.connect(dm);
      dm.connect(bs);
      bs.connect(fb);
      fb.connect(inp);
      fb.connect(sum);
      sum.connect(inp);
      const tap = G(ac, (k % 4 < 2 ? 1 : -1) * 0.35);
      fb.connect(tap);
      tap.connect(k % 2 ? R : L);
      lines.push({ d, dm, bs, fb });
    }
    L.connect(mg2, 0, 0);
    R.connect(mg2, 0, 1);
    const wd = widthNode(ac);
    mg2.connect(wd.i);
    wd.o.connect(wet);
    wet.connect(o);
    const lfo = [0.37, 0.53].map((r0, k) => {
      const os = ac.createOscillator(),
        gg = G(ac, 0);
      os.frequency.value = r0;
      os.connect(gg);
      lines.forEach((l, j) => {
        if (j % 2 === k) gg.connect(l.d.delayTime);
      });
      os.start();
      return { os, gg };
    });
    const an = ac.createAnalyser();
    an.fftSize = 1024;
    wet.connect(an);
    return {
      i,
      o,
      an,
      set(p) {
        const s = (0.35 + p.size * 1.9) * (p.mode === 'nebulosa' ? 6 : 1),
          T = p.mode === 'infinito' ? 1e4 : p.decay;
        lines.forEach((l, k) => {
          const dt = (AB_BASE[k] / 1000) * s,
            gk = Math.min(0.998, Math.pow(10, (-3 * dt) / T));
          ST(l.d.delayTime, dt, ac, 0.05);
          ST(l.fb.gain, gk, ac);
          ST(l.dm.frequency, p.damp, ac);
          ST(l.bs.gain, Math.min(p.bass, -20 * Math.log10(gk) - 0.3), ac);
        });
        ap4.forEach((a, k) => ST(a.Q, 0.15 + p.diff * 0.9, ac));
        ST(pre.delayTime, p.pre / 1000, ac);
        ST(lc.frequency, p.lc, ac);
        ST(hc.frequency, p.hc, ac);
        lfo.forEach((l, k) => {
          ST(l.os.frequency, p.rate * (k ? 1.37 : 1), ac);
          ST(l.gg.gain, p.mod * 0.0025 * (p.mode === 'nebulosa' ? 3 : 1), ac);
        });
        wd.set(p.width);
        ST(wet.gain, p.mix * (p.mode === 'nebulosa' ? 0.6 : 1), ac);
        ST(dry.gain, 1 - p.mix * 0.5, ac);
      },
      kill() {
        lfo.forEach(l => {
          try {
            l.os.stop();
          } catch (_) {}
        });
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(140);
    let ph2 = 0;
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd();
      g.fillStyle = '#070b14';
      g.fillRect(0, 0, W, H);
      ph2 += 0.004;
      let lv = 0;
      if (nd) {
        const b = nd.an._t || (nd.an._t = new Float32Array(nd.an.fftSize));
        nd.an.getFloatTimeDomainData(b);
        for (const v of b) lv = Math.max(lv, Math.abs(v));
      }
      const T = p.mode === 'infinito' ? 60 : p.decay,
        tt = Math.min(20, Math.max(2, T * 1.3)),
        pre = p.pre / 1000,
        X = t => 14 + (t / tt) * (W - 28),
        y1 = H - 24;
      g.strokeStyle = '#4fd1ff14';
      for (let s = 0; s < tt; s += tt > 8 ? 2 : 0.5) {
        g.beginPath();
        g.moveTo(X(s) + 0.5, 8);
        g.lineTo(X(s) + 0.5, y1);
        g.stroke();
      }
      const gr = g.createLinearGradient(0, 8, 0, y1);
      gr.addColorStop(0, '#4fd1ffcc');
      gr.addColorStop(1, '#4fd1ff10');
      g.beginPath();
      g.moveTo(X(0), y1);
      g.lineTo(X(pre), y1);
      for (let t = pre; t <= tt; t += tt / 200) {
        const e = Math.exp((-6.9 * (t - pre)) / T) * Math.min(1, (t - pre) / (0.02 + p.size * 0.08)),
          w = 1 + 0.06 * p.mod * Math.sin(t * 9 + ph2 * 10);
        g.lineTo(X(t), y1 - e * w * (y1 - 12));
      }
      g.lineTo(X(tt), y1);
      g.fillStyle = gr;
      g.fill();
      for (let k = 0; k < 26; k++) {
        const x = X((k * 0.37 + ph2 * (1 + (k % 3))) % tt),
          y = 10 + ((k * 53) % (y1 - 20)),
          a = clamp(lv * 3) * 0.8 + 0.1;
        g.fillStyle = 'rgba(160,230,255,' + a * 0.5 + ')';
        g.fillRect(x, y, 1.5, 1.5);
      }
      g.fillStyle = '#9fe7ff';
      g.font = '500 11px Inter,sans-serif';
      g.textBaseline = 'middle';
      g.fillText('pre-delay ' + Math.round(p.pre) + ' ms', 12, H - 11);
      g.textAlign = 'right';
      g.fillText(p.mode === 'infinito' ? 'coda infinita' : 'coda ' + sec(T), W - 12, H - 11);
      g.textAlign = 'start';
      g.textBaseline = 'alphabetic';
    };
    live(c, paint);
    reg(c, paint);
    return [
      bRow(
        Object.entries(AB_MODES).map(([k, v]) => [k, v.n]),
        () => p.mode,
        v => {
          const m = AB_MODES[v];
          Object.assign(p, {
            mode: v,
            size: m.size,
            decay: m.decay,
            diff: m.diff,
            mod: m.mod,
            rate: m.rate,
            damp: m.damp,
            pre: m.pre,
          });
          ap();
        },
      ),
      c,
      kr(
        [
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'pre', l: 'Pre-delay', min: 0, max: 300, f: ms },
          { k: 'decay', l: 'Decadimento', min: 0.2, max: 30, log: 1, f: sec },
          { k: 'size', l: 'Dimensione', min: 0, max: 1, f: pct },
          { k: 'diff', l: 'Diffusione', min: 0, max: 1, f: pct },
          { k: 'mod', l: 'Modulazione', min: 0, max: 1, f: pct },
          { k: 'rate', l: 'Velocità', min: 0.05, max: 3, log: 1, f: v => v.toFixed(2) + ' Hz' },
          { k: 'damp', l: 'Smorzamento', min: 1500, max: 18000, log: 1, f: hz },
          { k: 'bass', l: 'Bassi coda', min: -12, max: 6, bi: 1, f: dB },
          { k: 'lc', l: 'Taglio basso', min: 20, max: 1000, log: 1, f: hz },
          { k: 'hc', l: 'Taglio alto', min: 1500, max: 20000, log: 1, f: hz },
          { k: 'width', l: 'Ampiezza', min: 0, max: 1.5, f: pct },
        ].map(d => ({ ...d, c: '#4fd1ff' })),
        p,
        ap,
        'gr',
        's',
      ),
    ];
  },
};
/* ===== Cave: convolution reverb with generated spaces or a loaded impulse response ===== */
const GSP = {
  studio: 'Studio',
  teatro: 'Teatro',
  chiesa: 'Chiesa',
  cantina: 'Cantina',
  lamiera: 'Lamiera',
  molla: 'Molla',
};
function genSpace(ac, p) {
  const sr = ac.sampleRate,
    T = p.decay * (p.space === 'chiesa' ? 1.6 : 1),
    len = Math.max(sr * 0.2, Math.floor(sr * Math.min(12, T * 1.2))),
    b = ac.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c),
      r = rnd(31 + c * 577 + Object.keys(GSP).indexOf(p.space) * 9);
    let y = 0;
    const er =
      p.space === 'chiesa' ? 0.06 : p.space === 'teatro' ? 0.035 : p.space === 'cantina' ? 0.008 : 0.018;
    for (let i = 0; i < len; i++) {
      const t = i / sr,
        k = 1 - Math.min(0.97, p.damp * Math.min(1, t / T) * 1.1 + (p.space === 'cantina' ? 0.25 : 0));
      y += k * (r() * 2 - 1 - y);
      d[i] = y * Math.exp((-6.9 * t) / T) * Math.min(1, t / (0.002 + p.size * 0.05));
    }
    if (p.space === 'molla')
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        d[i] =
          d[i] * 0.35 +
          Math.sin(2 * Math.PI * (600 + 2400 * ((t * 33) % 1)) * t) *
            Math.exp((-6.9 * t) / T) *
            0.6 *
            ((t * 33) % 1 < 0.6 ? 1 : 0.3);
      }
    if (p.space !== 'lamiera' && p.space !== 'molla') {
      const n = p.space === 'cantina' ? 18 : 10;
      for (let j = 0; j < n; j++) {
        const at = Math.floor(sr * (0.003 + r() * er * (1 + p.size)));
        if (at < len) d[at] += (r() < 0.5 ? -1 : 1) * 0.8 * Math.pow(0.86, j);
      }
    }
  }
  return b;
}
FX.grotta = {
  n: 'Riverbero a convoluzione',
  s: "Riverbero a convoluzione: spazi veri o risposte all'impulso tue",
  sk: 'gt',
  w: 600,
  def: () => ({
    space: 'studio',
    decay: 1.6,
    size: 0.5,
    damp: 0.5,
    pre: 10,
    lc: 100,
    hc: 12000,
    mix: 0.3,
    irName: '',
  }),
  pre: {
    'Studio di ripresa': {
      space: 'studio',
      decay: 1.2,
      size: 0.4,
      damp: 0.55,
      pre: 8,
      lc: 120,
      hc: 12000,
      mix: 0.25,
      irName: '',
    },
    'Chiesa di pietra': {
      space: 'chiesa',
      decay: 4.5,
      size: 0.9,
      damp: 0.45,
      pre: 25,
      lc: 150,
      hc: 9000,
      mix: 0.35,
      irName: '',
    },
    'Molla da amplificatore': {
      space: 'molla',
      decay: 2.2,
      size: 0.3,
      damp: 0.3,
      pre: 0,
      lc: 300,
      hc: 6000,
      mix: 0.3,
      irName: '',
    },
  },
  mk(ac, p, e) {
    const i = st2(ac),
      o = G(ac),
      dry = G(ac),
      wet = G(ac),
      pre = ac.createDelay(1),
      lc = BQ(ac, 'highpass', 100, 0.6),
      hc = BQ(ac, 'lowpass', 12000, 0.6),
      cv2 = ac.createConvolver();
    i.connect(dry);
    dry.connect(o);
    i.connect(pre);
    pre.connect(lc);
    lc.connect(hc);
    hc.connect(cv2);
    cv2.connect(wet);
    wet.connect(o);
    let key = '',
      irRef,
      tm = null;
    const regen = () => {
      if (p.irName && p._ir && p._ir.sampleRate === ac.sampleRate) cv2.buffer = p._ir;
      else cv2.buffer = genSpace(ac, p);
    };
    return {
      i,
      o,
      ir: () => cv2.buffer,
      set(p2) {
        p = p2;
        const k = [p.space, p.decay, p.size, p.damp, p.irName].join();
        if (k !== key || p._ir !== irRef) {
          key = k;
          irRef = p._ir;
          clearTimeout(tm);
          if (isOff(ac) || !cv2.buffer) regen();
          else
            tm = setTimeout(() => {
              regen();
              refresh();
            }, 120);
        }
        ST(pre.delayTime, p.pre / 1000, ac);
        ST(lc.frequency, p.lc, ac);
        ST(hc.frequency, p.hc, ac);
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix * 0.5, ac);
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(110);
    const paint = () => {
      const [g, W, H] = fit(c),
        b = h.nd()?.ir();
      g.fillStyle = '#14110f';
      g.fillRect(0, 0, W, H);
      if (!b) return;
      const d = b.getChannelData(0),
        y1 = H - 22,
        mid = (8 + y1) / 2,
        hh = (y1 - 8) / 2;
      let mx = 1e-9;
      for (let k = 0; k < d.length; k += 8) mx = Math.max(mx, Math.abs(d[k]));
      g.fillStyle = '#d9a066';
      for (let x = 0; x < W; x++) {
        const a = Math.floor((x / W) * d.length),
          z = Math.floor(((x + 1) / W) * d.length);
        let m = 0;
        for (let k = a; k < z; k += 4) m = Math.max(m, Math.abs(d[k]));
        const v = (m / mx) * hh;
        g.fillRect(x, mid - v, 1, Math.max(1, v * 2));
      }
      g.fillStyle = '#e9d3b8';
      g.font = '500 11px Inter,sans-serif';
      g.fillText(p.irName ? 'IR: ' + p.irName : 'Spazio: ' + GSP[p.space], 10, H - 7);
      g.textAlign = 'right';
      g.fillText((d.length / b.sampleRate).toFixed(1) + ' s', W - 10, H - 7);
      g.textAlign = 'start';
    };
    reg(c, paint);
    const f = el('input');
    f.type = 'file';
    f.accept = 'audio/*';
    f.className = 'hide';
    f.onchange = async () => {
      const fl = f.files[0];
      if (!fl) return;
      try {
        await ensure();
        p._ir = await ctx.decodeAudioData(await fl.arrayBuffer());
        p.irName = fl.name.replace(/\.[^.]+$/, '');
        ap();
        setTimeout(refresh, 200);
        status("Risposta all'impulso caricata: " + fl.name, 'ok');
      } catch (_) {
        status("File non leggibile come risposta all'impulso.", 'err');
      }
      f.value = '';
    };
    const lb = el('button', null, "Carica risposta all'impulso…");
    lb.onclick = () => f.click();
    const cl = el('button', null, 'Usa spazio generato');
    cl.onclick = () => {
      p._ir = null;
      p.irName = '';
      ap();
      setTimeout(refresh, 200);
    };
    return [
      bRow(
        Object.entries(GSP),
        () => (p.irName ? '' : p.space),
        v => {
          p.space = v;
          p._ir = null;
          p.irName = '';
          ap();
          setTimeout(refresh, 200);
        },
      ),
      c,
      row(lb, cl, f),
      kr(
        [
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'pre', l: 'Pre-delay', min: 0, max: 250, f: ms },
          { k: 'decay', l: 'Durata', min: 0.2, max: 10, log: 1, f: sec },
          { k: 'size', l: 'Dimensione', min: 0, max: 1, f: pct },
          { k: 'damp', l: 'Smorzamento', min: 0, max: 1, f: pct },
          { k: 'lc', l: 'Taglio basso', min: 20, max: 1000, log: 1, f: hz },
          { k: 'hc', l: 'Taglio alto', min: 1500, max: 20000, log: 1, f: hz },
        ].map(d => ({ ...d, c: '#d9a066' })),
        p,
        v => {
          ap();
          if (['decay', 'size', 'damp'].includes(v)) setTimeout(refresh, 200);
        },
        'am',
        's',
      ),
    ];
  },
};
/* ===== Kraken: multi-model analog saturation ===== */
const FMOD = {
  valvola: { n: 'Valvola', f: x => Math.tanh(x + 0.18 * x * x) - Math.tanh(0) },
  nastro: { n: 'Nastro', f: x => (x / (1 + Math.abs(x))) * 1.4 },
  trasformatore: { n: 'Trasformatore', f: x => Math.tanh(1.2 * x) },
  transistor: { n: 'Transistor', f: x => (Math.abs(x) < 1 ? 1.5 * x - 0.5 * x * x * x : Math.sign(x)) },
  fuzz: { n: 'Fuzz', f: x => Math.sign(x) * (1 - Math.exp(-3 * Math.abs(x))) * (x > 0 ? 1 : 0.8) },
  bagliore: { n: 'Bagliore', f: x => Math.tanh(0.8 * x) + 0.08 * Math.tanh(x * x) },
};
const fornCurve = m => {
  const n = 4096,
    c = new Float32Array(n),
    f = FMOD[m].f,
    K = 4;
  let mx = 0;
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * K;
    c[i] = f(x);
    mx = Math.max(mx, Math.abs(c[i]));
  }
  for (let i = 0; i < n; i++) c[i] /= mx || 1;
  return c;
};
FX.fornace = {
  n: 'Kraken',
  s: 'Saturazione analogica a 6 modelli',
  sk: 'fo',
  w: 560,
  def: () => ({ model: 'valvola', drive: 8, tone: 0, lc: 20, hc: 20000, mix: 1, out: 0, auto: true }),
  pre: {
    'Calore leggero': {
      model: 'bagliore',
      drive: 6,
      tone: 0.5,
      lc: 20,
      hc: 20000,
      mix: 1,
      out: 0,
      auto: true,
    },
    'Nastro sul bus': { model: 'nastro', drive: 10, tone: -1, lc: 30, hc: 16000, mix: 1, out: 0, auto: true },
    'Voce sporca': {
      model: 'transistor',
      drive: 22,
      tone: 2,
      lc: 200,
      hc: 9000,
      mix: 0.5,
      out: 0,
      auto: true,
    },
    'Basso grasso': {
      model: 'trasformatore',
      drive: 14,
      tone: -1.5,
      lc: 30,
      hc: 8000,
      mix: 0.8,
      out: 0,
      auto: true,
    },
    Distruzione: { model: 'fuzz', drive: 32, tone: 1, lc: 120, hc: 7000, mix: 1, out: -4, auto: true },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      dry = G(ac, 0),
      wet = G(ac),
      lc = BQ(ac, 'highpass', 20, 0.707),
      pre = G(ac),
      emp = BQ(ac, 'lowshelf', 150, null, 0),
      sh = shaper(ac, fornCurve('valvola'), '4x'),
      dem = BQ(ac, 'lowshelf', 150, null, 0),
      dc = BQ(ac, 'highpass', 12, 0.7),
      tl = BQ(ac, 'lowshelf', 800, null, 0),
      th = BQ(ac, 'highshelf', 800, null, 0),
      hc = BQ(ac, 'lowpass', 20000, 0.707),
      post = G(ac);
    [i, lc, pre, emp, sh, dem, dc, tl, th, hc, post, wet, o].reduce((a, b) => (a.connect(b), b));
    i.connect(dry);
    dry.connect(o);
    let m = '';
    return {
      i,
      o,
      set(p) {
        if (p.model !== m) {
          m = p.model;
          sh.curve = fornCurve(m);
        }
        const tr = p.model === 'trasformatore' ? 6 : p.model === 'nastro' ? 2 : 0;
        ST(emp.gain, tr, ac);
        ST(dem.gain, -tr, ac);
        ST(lc.frequency, p.lc, ac);
        ST(hc.frequency, p.model === 'nastro' ? Math.min(p.hc, 15000) : p.hc, ac);
        ST(pre.gain, dbg(p.drive) / 4, ac);
        ST(tl.gain, -p.tone, ac);
        ST(th.gain, p.tone, ac);
        ST(post.gain, dbg(p.out - (p.auto ? p.drive * 0.8 : 0)), ac);
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix, ac);
      },
    };
  },
  ui(p, ap) {
    const c = cvs(130);
    const paint = () => {
      const [g, W, H] = fit(c),
        f = FMOD[p.model].f,
        cw = Math.min(H - 16, W * 0.4),
        x0 = 10,
        y0 = 8;
      g.fillStyle = '#160b07';
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#ffffff14';
      g.strokeRect(x0 + 0.5, y0 + 0.5, cw, cw);
      g.beginPath();
      g.moveTo(x0, y0 + cw / 2 + 0.5);
      g.lineTo(x0 + cw, y0 + cw / 2 + 0.5);
      g.moveTo(x0 + cw / 2 + 0.5, y0);
      g.lineTo(x0 + cw / 2 + 0.5, y0 + cw);
      g.stroke();
      const dr = dbg(p.drive) / 4;
      let mx = 0;
      for (let k = 0; k <= 200; k++) mx = Math.max(mx, Math.abs(f(4)));
      g.beginPath();
      for (let k = 0; k <= 200; k++) {
        const x = (k / 200) * 2 - 1,
          y = f(clamp(x * dr * 4, -4, 4)) / (Math.abs(f(4)) || 1);
        k
          ? g.lineTo(x0 + ((x + 1) / 2) * cw, y0 + ((1 - y) / 2) * cw)
          : g.moveTo(x0 + ((x + 1) / 2) * cw, y0 + ((1 - y) / 2) * cw);
      }
      g.strokeStyle = '#ff7a2a';
      g.lineWidth = 2;
      g.stroke();
      g.lineWidth = 1;
      const N = 64,
        hs = [];
      for (let hN = 1; hN <= 8; hN++) {
        let re = 0,
          im = 0;
        for (let k = 0; k < N; k++) {
          const ph = (2 * Math.PI * k) / N,
            v = f(clamp(Math.sin(ph) * dr * 2, -4, 4));
          re += v * Math.cos(hN * ph);
          im += v * Math.sin(hN * ph);
        }
        hs.push(Math.hypot(re, im));
      }
      const h0 = hs[0] || 1,
        bx = x0 + cw + 24,
        bw = (W - bx - 10) / 8;
      g.font = '500 10px Inter,sans-serif';
      g.textAlign = 'center';
      hs.forEach((v, k) => {
        const db = 20 * Math.log10(v / h0 + 1e-9),
          hh = clamp((db + 60) / 60) * (H - 34);
        g.fillStyle = k ? '#ff9d5c' : '#ffd7a8';
        g.fillRect(bx + k * bw + 3, H - 20 - hh, bw - 6, hh);
        g.fillStyle = '#ffffff80';
        g.fillText(String(k + 1), bx + k * bw + bw / 2, H - 6);
      });
      g.fillStyle = '#ffffff90';
      g.textAlign = 'left';
      g.fillText('armoniche', bx, 14);
      g.textAlign = 'start';
    };
    reg(c, paint);
    return [
      bRow(
        Object.entries(FMOD).map(([k, v]) => [k, v.n]),
        () => p.model,
        v => {
          p.model = v;
          ap();
        },
      ),
      c,
      kr(
        [
          { k: 'drive', l: 'Spinta', min: 0, max: 36, f: dB },
          { k: 'tone', l: 'Tono', min: -6, max: 6, bi: 1, f: dB },
          { k: 'lc', l: 'Taglio basso', min: 20, max: 1000, log: 1, f: hz },
          { k: 'hc', l: 'Taglio alto', min: 1500, max: 20000, log: 1, f: hz },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -18, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: '#ff7a2a' })),
        p,
        ap,
        'am',
        's',
      ),
      row(
        tgl(
          'Compensa volume',
          () => p.auto,
          v => {
            p.auto = v;
            ap();
          },
        ),
      ),
    ];
  },
};
/* ===== Siren: character delay ===== */
const RSTY = {
  nastro: { n: 'Nastro', wow: 0.35, sat: 0.4, hc: 5000 },
  analogico: { n: 'Analogico', wow: 0.12, sat: 0.25, hc: 2800 },
  digitale: { n: 'Digitale', wow: 0, sat: 0, hc: 18000 },
  pingpong: { n: 'Ping-pong', wow: 0.1, sat: 0.1, hc: 9000 },
  diffuso: { n: 'Diffuso', wow: 0.25, sat: 0.1, hc: 7000 },
};
FX.richiamo = {
  n: 'Siren',
  s: 'Delay a nastro, analogico, digitale, ping-pong, diffuso',
  sk: 'ri',
  w: 600,
  def: () => ({
    style: 'nastro',
    sync: true,
    div: 0.75,
    ms: 350,
    fb: 0.4,
    mix: 0.3,
    lc: 150,
    hc: 5000,
    wow: 0.35,
    sat: 0.4,
    width: 0.8,
    duck: 0,
  }),
  pre: {
    'Eco voce': {
      style: 'nastro',
      sync: true,
      div: 0.75,
      ms: 350,
      fb: 0.35,
      mix: 0.22,
      lc: 250,
      hc: 4500,
      wow: 0.3,
      sat: 0.35,
      width: 0.7,
      duck: 0.5,
    },
    'Slapback rock': {
      style: 'analogico',
      sync: false,
      div: 0.25,
      ms: 110,
      fb: 0.12,
      mix: 0.3,
      lc: 150,
      hc: 3500,
      wow: 0.1,
      sat: 0.3,
      width: 0.3,
      duck: 0,
    },
    'Ping-pong largo': {
      style: 'pingpong',
      sync: true,
      div: 0.5,
      ms: 300,
      fb: 0.5,
      mix: 0.3,
      lc: 200,
      hc: 8000,
      wow: 0.1,
      sat: 0.1,
      width: 1,
      duck: 0.3,
    },
    'Nube ambient': {
      style: 'diffuso',
      sync: true,
      div: 1,
      ms: 500,
      fb: 0.75,
      mix: 0.45,
      lc: 200,
      hc: 6000,
      wow: 0.3,
      sat: 0.1,
      width: 1,
      duck: 0,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      dry = G(ac),
      wet = G(ac),
      duck = G(ac, 1),
      sp = ac.createChannelSplitter(2),
      mono = G(ac, 0.5),
      dA = ac.createDelay(4),
      dB = ac.createDelay(4),
      mg2 = ac.createChannelMerger(2),
      wd = widthNode(ac);
    const chain = () => {
      const a = BQ(ac, 'highpass', 150, 0.6),
        b = BQ(ac, 'lowpass', 5000, 0.6),
        s = shaper(ac, colorCurve(0.3, 1)),
        g2 = G(ac, 0.4),
        df = [700, 1900].map(f => BQ(ac, 'allpass', f, 0.4));
      return { a, b, s, g: g2, df };
    };
    const fA = chain(),
      fB = chain();
    i.connect(dry);
    dry.connect(o);
    i.connect(sp);
    sp.connect(mono, 0);
    sp.connect(mono, 1);
    dA.connect(mg2, 0, 0);
    dB.connect(mg2, 0, 1);
    mg2.connect(wd.i);
    wd.o.connect(duck);
    duck.connect(wet);
    wet.connect(o);
    const d = det(ac, mono, 0.05, () => 1);
    d.m.connect(duck.gain);
    duck.gain.value = 0;
    const lfo = ac.createOscillator(),
      fl = ac.createOscillator(),
      lg = G(ac, 0),
      fg = G(ac, 0);
    lfo.frequency.value = 0.55;
    fl.frequency.value = 6.3;
    lfo.connect(lg);
    fl.connect(fg);
    [lg, fg].forEach(x => {
      x.connect(dA.delayTime);
      x.connect(dB.delayTime);
    });
    lfo.start();
    fl.start();
    let sty = '';
    const wire = s => {
      [mono, fA.a, fA.b, fA.s, fA.g, ...fA.df, fB.a, fB.b, fB.s, fB.g, ...fB.df].forEach(n => {
        try {
          n.disconnect();
        } catch (_) {}
      });
      const loop = (f, src, dst) => {
        let c = src;
        [f.a, f.b, f.s, ...(s === 'diffuso' ? f.df : [])].forEach(n => {
          c.connect(n);
          c = n;
        });
        c.connect(f.g);
        f.g.connect(dst);
      };
      mono.connect(dA);
      d.r.disconnect();
      mono.connect(d.r);
      if (s === 'pingpong') {
        loop(fA, dA, dB);
        loop(fB, dB, dA);
      } else {
        mono.connect(dB);
        loop(fA, dA, dA);
        loop(fB, dB, dB);
      }
    };
    return {
      i,
      o,
      set(p) {
        if (p.style !== sty) {
          sty = p.style;
          wire(sty);
        }
        const t = Math.min(3.9, p.sync ? beat() * p.div : p.ms / 1000);
        ST(dA.delayTime, t, ac, 0.05);
        ST(dB.delayTime, p.style === 'pingpong' ? t : t * 1.013, ac, 0.05);
        [fA, fB].forEach(f => {
          ST(f.a.frequency, p.lc, ac);
          ST(f.b.frequency, p.hc, ac);
          ST(f.g.gain, Math.min(0.95, p.fb), ac);
          f.s.curve = colorCurve(p.sat * 1.2, 1);
        });
        ST(lg.gain, p.wow * 0.004, ac);
        ST(fg.gain, p.wow * 0.0004, ac);
        wd.set(p.width);
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix * 0.4, ac);
        d.map(l => 1 - p.duck * clamp((l + 45) / 35));
      },
      kill() {
        try {
          lfo.stop();
          fl.stop();
        } catch (_) {}
      },
    };
  },
  ui(p, ap) {
    const c = cvs(90);
    const paint = () => {
      const [g, W, H] = fit(c),
        t = p.sync ? beat() * p.div : p.ms / 1000,
        span = Math.max(2, t * 8);
      g.fillStyle = '#efe5d1';
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#2b241b22';
      for (let s = 0; s < span; s += beat()) {
        const x = 10 + (s / span) * (W - 20);
        g.beginPath();
        g.moveTo(x + 0.5, 6);
        g.lineTo(x + 0.5, H - 6);
        g.stroke();
      }
      g.fillStyle = '#2b241b';
      g.fillRect(10, H - 36, 3, 30);
      for (let k = 1; k * t < span; k++) {
        const a = Math.pow(p.fb, k - 1) * p.mix * 2,
          x = 10 + ((k * t) / span) * (W - 20),
          hh = clamp(a) * (H - 16);
        g.fillStyle = p.style === 'pingpong' ? (k % 2 ? '#d0601e' : '#2b6cb0') : '#d0601e';
        g.fillRect(x, H - 6 - hh, 4, hh);
      }
    };
    reg(c, paint);
    return [
      bRow(
        Object.entries(RSTY).map(([k, v]) => [k, v.n]),
        () => p.style,
        v => {
          const s = RSTY[v];
          Object.assign(p, { style: v, wow: s.wow, sat: s.sat, hc: s.hc });
          ap();
        },
      ),
      bRow(
        [
          [1, '1/4'],
          [0.75, '1/8 punt.'],
          [0.5, '1/8'],
          [2 / 3, '1/4 terz.'],
          [0.25, '1/16'],
          [2, '1/2'],
        ],
        () => (p.sync ? p.div : -1),
        v => {
          p.sync = true;
          p.div = v;
          ap();
        },
      ),
      c,
      kr(
        [
          { k: 'ms', l: 'Tempo libero', min: 20, max: 2000, log: 1, f: ms },
          { k: 'fb', l: 'Ripetizioni', min: 0, max: 0.95, f: pct },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'lc', l: 'Taglio basso', min: 20, max: 2000, log: 1, f: hz },
          { k: 'hc', l: 'Taglio alto', min: 800, max: 20000, log: 1, f: hz },
          { k: 'wow', l: 'Usura', min: 0, max: 1, f: pct },
          { k: 'sat', l: 'Saturazione', min: 0, max: 1, f: pct },
          { k: 'width', l: 'Ampiezza', min: 0, max: 1.5, f: pct },
          { k: 'duck', l: 'Ducking', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: '#d0601e' })),
        p,
        k => {
          if (k === 'ms') p.sync = false;
          ap();
        },
        'cr',
        's',
      ),
    ];
  },
};
/* ===== Voice: voice pitch and character ===== */
function shifter(ac) {
  const i = G(ac),
    o = G(ac),
    A = { d: ac.createDelay(1), g: G(ac, 1) },
    B = { d: ac.createDelay(1), g: G(ac, 0) };
  [A, B].forEach(x => {
    i.connect(x.d);
    x.d.connect(x.g);
    x.g.connect(o);
    x.d.delayTime.value = 0;
  });
  let srcs = [],
    key = '';
  return {
    i,
    o,
    set(ratio, W) {
      const k = ratio.toFixed(4) + W;
      if (k === key) return;
      key = k;
      srcs.forEach(s => {
        try {
          s.stop();
        } catch (_) {}
        s.disconnect();
      });
      srcs = [];
      if (Math.abs(ratio - 1) < 1e-4) {
        A.g.gain.value = 1;
        B.g.gain.value = 0;
        return;
      }
      A.g.gain.value = 0;
      B.g.gain.value = 0;
      const T = W / Math.abs(ratio - 1),
        sr = ac.sampleRate,
        n = Math.max(256, Math.round(T * sr)),
        rb = ac.createBuffer(1, n, sr),
        fb2 = ac.createBuffer(1, n, sr),
        rd = rb.getChannelData(0),
        fd = fb2.getChannelData(0);
      for (let k = 0; k < n; k++) {
        const ph = k / n;
        rd[k] = ratio > 1 ? W * (1 - ph) : W * ph;
        fd[k] = Math.pow(Math.sin(Math.PI * ph), 2);
      }
      const t = ac.currentTime + (isOff(ac) ? 0 : 0.02);
      [
        [A, 0],
        [B, n / 2 / sr],
      ].forEach(([x, off]) => {
        [
          [rb, x.d.delayTime],
          [fb2, x.g.gain],
        ].forEach(([bf, par]) => {
          const s = ac.createBufferSource();
          s.buffer = bf;
          s.loop = true;
          s.connect(par);
          s.start(t, off);
          srcs.push(s);
        });
      });
    },
    kill() {
      srcs.forEach(s => {
        try {
          s.stop();
        } catch (_) {}
      });
    },
  };
}
const NOTE = n =>
  ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'][((n % 12) + 12) % 12] +
  (Math.floor(n / 12) - 1);
FX.pappagallo = {
  n: 'Pitch Shifter e formanti',
  s: 'Intonazione e carattere della voce in tempo reale',
  sk: 'pa',
  w: 520,
  def: () => ({ pitch: 0, fine: 0, tim: 0, drive: 0, mix: 1, out: 0, robot: false, rn: 57, grain: 70 }),
  pre: {
    'Voce più acuta': {
      pitch: 5,
      fine: 0,
      tim: 0.4,
      drive: 0,
      mix: 1,
      out: 0,
      robot: false,
      rn: 57,
      grain: 60,
    },
    'Voce profonda': {
      pitch: -7,
      fine: 0,
      tim: -0.5,
      drive: 0.1,
      mix: 1,
      out: 0,
      robot: false,
      rn: 57,
      grain: 80,
    },
    'Ottava sotto (doppia)': {
      pitch: -12,
      fine: 0,
      tim: -0.2,
      drive: 0,
      mix: 0.5,
      out: 0,
      robot: false,
      rn: 57,
      grain: 90,
    },
    Robot: { pitch: 0, fine: 0, tim: 0, drive: 0.3, mix: 1, out: 0, robot: true, rn: 57, grain: 60 },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      sh = shifter(ac),
      lo = BQ(ac, 'lowshelf', 300, null, 0),
      pk = BQ(ac, 'peaking', 1500, 0.8, 0),
      hi = BQ(ac, 'highshelf', 3000, null, 0),
      dr = shaper(ac, colorCurve(0, 0), '2x'),
      wet = G(ac),
      dry = G(ac, 0),
      rb = ac.createDelay(0.1),
      rf = G(ac, 0),
      rob = G(ac, 0),
      norm = G(ac, 1);
    i.connect(sh.i);
    sh.o.connect(lo);
    lo.connect(pk);
    pk.connect(hi);
    hi.connect(dr);
    dr.connect(norm);
    norm.connect(wet);
    dr.connect(rb);
    rb.connect(rf);
    rf.connect(rb);
    rb.connect(rob);
    rob.connect(wet);
    wet.connect(o);
    i.connect(dry);
    dry.connect(o);
    return {
      i,
      o,
      set(p) {
        sh.set(Math.pow(2, (p.pitch + p.fine / 100) / 12), p.grain / 1000);
        ST(lo.gain, -p.tim * 5, ac);
        ST(pk.frequency, 1500 * Math.pow(2, p.tim * 0.8), ac);
        ST(pk.gain, p.tim * 3, ac);
        ST(hi.gain, p.tim * 6, ac);
        dr.curve = colorCurve(p.drive, 1);
        ST(rb.delayTime, 1 / (440 * Math.pow(2, (p.rn - 69) / 12)), ac);
        ST(rf.gain, p.robot ? 0.86 : 0, ac);
        ST(rob.gain, p.robot ? 0.7 : 0, ac);
        ST(norm.gain, p.robot ? 0.35 : 1, ac);
        ST(wet.gain, p.mix * dbg(p.out), ac);
        ST(dry.gain, (1 - p.mix) * dbg(p.out), ac);
      },
      kill: sh.kill,
    };
  },
  ui(p, ap) {
    const big = el('div', 'pbig');
    reg(
      big,
      () =>
        (big.textContent =
          (p.pitch > 0 ? '+' : '') + p.pitch + ' semitoni' + (p.fine ? ' ' + cents(p.fine) : '')),
    );
    const keys = bRow(
      [
        [-12, '-12'],
        [-7, '-7'],
        [-5, '-5'],
        [0, '0'],
        [5, '+5'],
        [7, '+7'],
        [12, '+12'],
      ],
      () => p.pitch,
      v => {
        p.pitch = v;
        ap();
      },
    );
    return [
      big,
      keys,
      kr(
        [
          { k: 'pitch', l: 'Intonazione', min: -12, max: 12, step: 1, bi: 1, f: st, sz: 'l' },
          { k: 'fine', l: 'Fine', min: -50, max: 50, bi: 1, f: cents },
          { k: 'tim', l: 'Timbro', min: -1, max: 1, bi: 1, f: v => (v > 0 ? '+' : '') + Math.round(v * 100) },
          { k: 'drive', l: 'Grinta', min: 0, max: 1, f: pct },
          { k: 'grain', l: 'Grana', min: 30, max: 120, f: ms },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: '#3fe08a' })),
        p,
        ap,
        'gr',
        's',
      ),
      row(
        tgl(
          'Robot',
          () => p.robot,
          v => {
            p.robot = v;
            ap();
          },
        ),
        el('span', 'plab', 'nota'),
        pick(
          [...Array(25)].map((_, k) => [String(45 + k), NOTE(45 + k)]),
          () => p.rn,
          v => {
            p.rn = +v;
            ap();
          },
          'Nota del robot',
        ),
      ),
    ];
  },
};
/* ===== Cannon: amp and cabinet ===== */
const AMPS = {
  pulito: { n: 'Pulito', dr: 3, hp: 60, sc: 0, c: 0.3 },
  crunch: { n: 'Crunch', dr: 18, hp: 90, sc: -1, c: 0.6 },
  alto: { n: 'Alto guadagno', dr: 70, hp: 140, sc: -5, c: 1 },
  fuzz: { n: 'Fuzz', dr: 120, hp: 70, sc: -2, c: 1.4 },
  basso: { n: 'Basso', dr: 6, hp: 35, sc: 0, c: 0.4 },
};
const CABS = {
  '1x12': {
    n: '1x12 aperto',
    lc: 95,
    pk: [
      [120, 3, 2],
      [2200, 2, 4],
      [3600, 3, -3],
    ],
    lp: 5200,
  },
  '2x12': {
    n: '2x12',
    lc: 85,
    pk: [
      [105, 4, 2.5],
      [1800, 2, 3],
      [3000, 3, -4],
    ],
    lp: 5000,
  },
  '4x12': {
    n: '4x12 chiuso',
    lc: 75,
    pk: [
      [95, 5, 4],
      [1500, 1.5, 2],
      [2800, 2, 3],
      [4300, 4, -6],
    ],
    lp: 4600,
  },
  basso: {
    n: 'Basso 4x10',
    lc: 40,
    pk: [
      [70, 2, 3],
      [800, 1, -3],
      [2500, 2, 2],
    ],
    lp: 4000,
  },
  nessuna: { n: 'Nessuna cassa' },
};
function genCab(ac, cab, mic) {
  const C = CABS[cab],
    sr = ac.sampleRate,
    n = Math.round(sr * 0.06),
    b = ac.createBuffer(2, n, sr);
  let x = new Float32Array(n);
  x[0] = 1;
  x = runBQ(x, rbj('highpass', C.lc, sr, 0.8));
  C.pk.forEach(([f, q, gd]) => {
    x = runBQ(x, rbj('peaking', f, sr, q, gd));
  });
  const lp = C.lp * (0.6 + mic * 0.7);
  x = runBQ(runBQ(x, rbj('lowpass', lp, sr, 0.9)), rbj('lowpass', lp * 1.3, sr, 0.6));
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    d.set(x);
    if (cab === '1x12') {
      const at = Math.round(sr * (0.0042 + c * 0.0007));
      for (let k = at; k < n; k++) d[k] += x[k - at] * -0.25;
    }
  }
  return b;
}
const ampCurve = k => {
  const n = 4096,
    c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] =
      k === 'fuzz'
        ? Math.sign(x) * (1 - Math.exp(-4 * Math.abs(x)))
        : k === 'pulito' || k === 'basso'
          ? Math.tanh(1.5 * x) / Math.tanh(1.5)
          : Math.tanh(3 * (x + 0.1 * x * x)) / Math.tanh(3);
  }
  return c;
};
FX.cannone = {
  n: 'Cannon',
  alt: 'Amp chitarra e basso',
  s: 'Amplificatore per chitarra e basso con cassa',
  sk: 'ca',
  w: 620,
  def: () => ({
    amp: 'crunch',
    gain: 0.5,
    bass: 0,
    mid: 0,
    treble: 0,
    pres: 0,
    vol: 0,
    cab: '2x12',
    mic: 0.5,
    gate: -70,
    tight: 0.4,
  }),
  pre: {
    'Pulito brillante': {
      amp: 'pulito',
      gain: 0.4,
      bass: -1,
      mid: 0,
      treble: 3,
      pres: 2,
      vol: 0,
      cab: '1x12',
      mic: 0.7,
      gate: -80,
      tight: 0.2,
    },
    'Crunch classico': {
      amp: 'crunch',
      gain: 0.6,
      bass: 1,
      mid: 2,
      treble: 1,
      pres: 1,
      vol: 0,
      cab: '2x12',
      mic: 0.5,
      gate: -70,
      tight: 0.4,
    },
    'Metal moderno': {
      amp: 'alto',
      gain: 0.75,
      bass: 2,
      mid: -3,
      treble: 2,
      pres: 3,
      vol: -2,
      cab: '4x12',
      mic: 0.55,
      gate: -55,
      tight: 0.8,
    },
    'Basso rotondo': {
      amp: 'basso',
      gain: 0.4,
      bass: 3,
      mid: -1,
      treble: -1,
      pres: 0,
      vol: 0,
      cab: 'basso',
      mic: 0.4,
      gate: -80,
      tight: 0.1,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      gv = G(ac, 0),
      inG = G(ac),
      tight = BQ(ac, 'highpass', 90, 0.7),
      s1 = shaper(ac, ampCurve('crunch'), '4x'),
      scp = BQ(ac, 'peaking', 700, 0.7, 0),
      s2 = shaper(ac, ampCurve('crunch'), '4x'),
      lo = BQ(ac, 'lowshelf', 120, null, 0),
      md = BQ(ac, 'peaking', 800, 0.7, 0),
      tr = BQ(ac, 'highshelf', 3200, null, 0),
      pr = BQ(ac, 'peaking', 5000, 0.8, 0),
      cv2 = ac.createConvolver(),
      bp = G(ac, 0),
      cg = G(ac),
      vol = G(ac);
    const d = det(ac, i, 0.02, () => 1);
    d.m.connect(gv.gain);
    [i, gv, inG, tight, s1, scp, s2, lo, md, tr, pr].reduce((a, b) => (a.connect(b), b));
    pr.connect(cv2);
    cv2.connect(cg);
    pr.connect(bp);
    cg.connect(vol);
    bp.connect(vol);
    vol.connect(o);
    let ak = '',
      ck = '';
    return {
      i,
      o,
      set(p) {
        const A = AMPS[p.amp];
        if (p.amp !== ak) {
          ak = p.amp;
          s1.curve = ampCurve(p.amp);
          s2.curve = ampCurve(p.amp);
        }
        const k = p.cab + p.mic.toFixed(2);
        if (k !== ck && p.cab !== 'nessuna') {
          ck = k;
          cv2.buffer = genCab(ac, p.cab, p.mic);
        }
        ST(cg.gain, p.cab === 'nessuna' ? 0 : 1, ac);
        ST(bp.gain, p.cab === 'nessuna' ? 1 : 0, ac);
        const drv = 1 + p.gain * A.dr;
        ST(inG.gain, drv, ac);
        ST(tight.frequency, A.hp * (1 + p.tight * 1.5), ac);
        ST(scp.gain, A.sc, ac);
        ST(lo.gain, p.bass * 1.5, ac);
        ST(md.gain, p.mid * 1.5, ac);
        ST(tr.gain, p.treble * 1.5, ac);
        ST(pr.gain, p.pres * 1.5, ac);
        ST(vol.gain, (dbg(p.vol) * 0.5) / Math.sqrt(1 + A.c), ac);
        d.map(l => clamp((l - p.gate + 3) / 6));
      },
    };
  },
  ui(p, ap) {
    return [
      bRow(
        Object.entries(AMPS).map(([k, v]) => [k, v.n]),
        () => p.amp,
        v => {
          p.amp = v;
          ap();
        },
      ),
      el('div', 'amp-face'),
      kr(
        [
          { k: 'gain', l: 'Gain', min: 0, max: 1, f: pct },
          { k: 'bass', l: 'Bassi', min: -6, max: 6, bi: 1, f: dB },
          { k: 'mid', l: 'Medi', min: -6, max: 6, bi: 1, f: dB },
          { k: 'treble', l: 'Alti', min: -6, max: 6, bi: 1, f: dB },
          { k: 'pres', l: 'Presenza', min: -6, max: 6, bi: 1, f: dB },
          { k: 'vol', l: 'Volume', min: -24, max: 12, bi: 1, f: dB },
          { k: 'tight', l: 'Tight', min: 0, max: 1, f: pct },
          {
            k: 'gate',
            l: 'Noise gate',
            min: -90,
            max: -20,
            f: v => (v <= -89 ? 'spento' : Math.round(v) + ' dB'),
          },
        ].map(d => ({ ...d, c: '#e3b341' })),
        p,
        ap,
        'au',
        's',
      ),
      row(
        el('span', 'plab', 'Cassa'),
        pick(
          Object.entries(CABS).map(([k, v]) => [k, v.n]),
          () => p.cab,
          v => {
            p.cab = v;
            ap();
          },
          'Cassa',
        ),
        knob(
          {
            k: 'mic',
            l: 'Microfono',
            min: 0,
            max: 1,
            f: v => (v < 0.35 ? 'bordo' : v > 0.65 ? 'centro' : 'metà'),
            c: '#e3b341',
            sz: 's',
            skin: 'au',
          },
          p,
          ap,
        ),
      ),
    ];
  },
};
/* ===== Treasure: mastering suite with assistant ===== */
const TARG = {
  streaming: ['Streaming (-14 LUFS)', -14],
  club: ['Club ed elettronica (-9 LUFS)', -9],
  forte: ['Pop forte (-11 LUFS)', -11],
  podcast: ['Podcast e parlato (-16 LUFS)', -16],
  morbido: ['Acustico dinamico (-18 LUFS)', -18],
};
FX.tesoro = {
  n: 'Treasure',
  alt: 'Mastering',
  s: 'Mastering: EQ, multibanda, ampiezza, maximizer e assistente',
  sk: 'te',
  w: 680,
  def: () => ({
    inG: 0,
    sub: 25,
    lo: 0,
    lmid: 0,
    pres: 0,
    air: 0,
    mb: true,
    x1: 150,
    x2: 3000,
    t1: -18,
    t2: -18,
    t3: -18,
    r: 2,
    width: 1,
    exc: 0,
    max: 0,
    ceil: -1,
    target: 'streaming',
    str: 1,
    info: '',
  }),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      inG = G(ac),
      sub = BQ(ac, 'highpass', 25, 0.7),
      lo = BQ(ac, 'lowshelf', 100, null, 0),
      lm = BQ(ac, 'peaking', 350, 0.8, 0),
      pr = BQ(ac, 'peaking', 3000, 0.8, 0),
      air = BQ(ac, 'highshelf', 11000, null, 0);
    [i, inG, sub, lo, lm, pr, air].reduce((a, b) => (a.connect(b), b));
    const lr4 = (t, f) => [BQ(ac, t, f, 0.707), BQ(ac, t, f, 0.707)];
    const b1 = [...lr4('lowpass', 150)],
      b2 = [...lr4('highpass', 150), ...lr4('lowpass', 3000)],
      b3 = [...lr4('highpass', 3000)],
      sum = G(ac),
      byp = G(ac, 0),
      mbIn = G(ac);
    air.connect(mbIn);
    air.connect(byp);
    byp.connect(sum);
    const bands = [b1, b2, b3].map((ch, k) => {
      const c2 = ac.createDynamicsCompressor();
      c2.attack.value = [0.03, 0.015, 0.006][k];
      c2.release.value = [0.25, 0.18, 0.12][k];
      c2.knee.value = 6;
      const mk = G(ac);
      let cur = mbIn;
      ch.forEach(f => {
        cur.connect(f);
        cur = f;
      });
      cur.connect(c2);
      c2.connect(mk);
      mk.connect(sum);
      return { ch, c2, mk };
    });
    const wd = widthNode(ac),
      ex = BQ(ac, 'highpass', 3500, 0.7),
      exs = shaper(ac, colorCurve(0.8, 1)),
      exg = G(ac, 0),
      mx = G(ac),
      lim = ac.createDynamicsCompressor(),
      cl = G(ac),
      an = ac.createAnalyser();
    an.fftSize = 4096;
    an.smoothingTimeConstant = 0.8;
    sum.connect(wd.i);
    wd.o.connect(mx);
    wd.o.connect(ex);
    ex.connect(exs);
    exs.connect(exg);
    exg.connect(mx);
    mx.connect(lim);
    lim.connect(cl);
    cl.connect(o);
    cl.connect(an);
    lim.threshold.value = -1;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.001;
    lim.release.value = 0.08;
    return {
      i,
      o,
      an,
      lim,
      bands,
      set(p) {
        ST(inG.gain, dbg(p.inG), ac);
        ST(sub.frequency, p.sub, ac);
        ST(lo.gain, p.lo, ac);
        ST(lm.gain, p.lmid, ac);
        ST(pr.gain, p.pres, ac);
        ST(air.gain, p.air, ac);
        ST(mbIn.gain, p.mb ? 1 : 0, ac);
        ST(byp.gain, p.mb ? 0 : 1, ac);
        b1.forEach(f => ST(f.frequency, p.x1, ac));
        b2.slice(0, 2).forEach(f => ST(f.frequency, p.x1, ac));
        b2.slice(2).forEach(f => ST(f.frequency, p.x2, ac));
        b3.forEach(f => ST(f.frequency, p.x2, ac));
        bands.forEach((b, k) => {
          const t = [p.t1, p.t2, p.t3][k];
          ST(b.c2.threshold, t, ac);
          ST(b.c2.ratio, p.r, ac);
          ST(b.mk.gain, dbg(-gcomp(t + 12, t, p.r, 6) * 0.25), ac);
        });
        wd.set(p.width);
        ST(exg.gain, p.exc * 0.25, ac);
        ST(mx.gain, dbg(p.max), ac);
        ST(cl.gain, dbg(p.ceil + 1), ac);
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(150);
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        x0 = 8,
        x1 = W - 120,
        y0 = 6,
        y1 = H - 20;
      g.fillStyle = '#14120c';
      g.fillRect(0, 0, W, H);
      freqGrid(g, x0, x1, y0, y1, true);
      g.fillStyle = '#e3b34112';
      [
        [20, p.x1],
        [p.x1, p.x2],
        [p.x2, 20000],
      ].forEach(([a, b], k) => {
        if (k === 1) g.fillRect(fX(a, x0, x1), y0, fX(b, x0, x1) - fX(a, x0, x1), y1 - y0);
      });
      if (nd) {
        const pts = specPath(
          g,
          nd.an,
          x => xF(x, x0, x1),
          v => y1 - clamp((v + 100) / 90) * (y1 - y0),
          0,
          x0,
          x1,
          true,
        );
        g.beginPath();
        g.moveTo(x0, y1);
        pts.forEach(([x, y]) => g.lineTo(x, y));
        g.lineTo(x1, y1);
        g.fillStyle = '#e3b34140';
        g.fill();
      }
      const gr = nd ? Math.min(0, nd.lim.reduction) : 0,
        mx2 = x1 + 20;
      g.fillStyle = '#0b0a07';
      g.fillRect(mx2, y0, 90, y1 - y0);
      g.fillStyle = '#ff8a3d';
      g.fillRect(mx2 + 4, y0 + 2, 30, clamp(-gr / 12) * (y1 - y0 - 4));
      if (nd)
        nd.bands.forEach((b, k) => {
          g.fillStyle = '#e3b341';
          g.fillRect(mx2 + 40 + k * 16, y0 + 2, 12, clamp(-b.c2.reduction / 12) * (y1 - y0 - 4));
        });
      g.fillStyle = '#ffffffa0';
      g.font = '500 10px Inter,sans-serif';
      g.textAlign = 'center';
      g.fillText('lim.', mx2 + 19, H - 6);
      g.fillText('multib.', mx2 + 64, H - 6);
      g.textAlign = 'start';
    };
    live(c, paint);
    reg(c, paint);
    const info = el('div', 'pinfo');
    reg(
      info,
      () =>
        (info.textContent =
          p.info ||
          "L'assistente ascolta tutto il brano e regola EQ, multibanda, ampiezza e volume per l'obiettivo scelto."),
    );
    const go = el('button', 'acc', 'Analizza e regola');
    go.onclick = async () => {
      go.disabled = true;
      try {
        await masterAssist(p);
        ap();
        h.rew();
      } catch (err) {
        p.info = 'Analisi non riuscita: ' + (err?.message || err);
      }
      go.disabled = false;
      refresh();
    };
    return [
      c,
      grp(
        'Assistente',
        row(
          pick(
            Object.entries(TARG).map(([k, v]) => [k, v[0]]),
            () => p.target,
            v => (p.target = v),
            'Obiettivo',
          ),
          knob(
            { k: 'str', l: 'Intensità', min: 0, max: 1, f: pct, c: '#e3b341', sz: 's', skin: 'au' },
            p,
            () => {},
          ),
          go,
        ),
        info,
      ),
      grp(
        'Equalizzatore',
        kr(
          [
            { k: 'inG', l: 'Ingresso', min: -12, max: 12, bi: 1, f: dB },
            { k: 'sub', l: 'Sub', min: 10, max: 80, log: 1, f: hz },
            { k: 'lo', l: 'Bassi', min: -6, max: 6, bi: 1, f: dB },
            { k: 'lmid', l: 'Medio-bassi', min: -6, max: 6, bi: 1, f: dB },
            { k: 'pres', l: 'Presenza', min: -6, max: 6, bi: 1, f: dB },
            { k: 'air', l: 'Aria', min: -6, max: 6, bi: 1, f: dB },
          ].map(d => ({ ...d, c: '#e3b341' })),
          p,
          ap,
          'au',
          's',
        ),
      ),
      grp(
        'Multibanda e finale',
        row(
          tgl(
            'Multibanda',
            () => p.mb,
            v => {
              p.mb = v;
              ap();
            },
          ),
        ),
        kr(
          [
            { k: 'x1', l: 'Incrocio 1', min: 60, max: 500, log: 1, f: hz },
            { k: 'x2', l: 'Incrocio 2', min: 1000, max: 8000, log: 1, f: hz },
            { k: 't1', l: 'Soglia bassi', min: -40, max: 0, f: dB },
            { k: 't2', l: 'Soglia medi', min: -40, max: 0, f: dB },
            { k: 't3', l: 'Soglia alti', min: -40, max: 0, f: dB },
            { k: 'r', l: 'Rapporto', min: 1, max: 6, f: rat },
            { k: 'width', l: 'Ampiezza', min: 0, max: 2, f: pct },
            { k: 'exc', l: 'Brillantezza', min: 0, max: 1, f: pct },
            { k: 'max', l: 'Volume', min: -6, max: 18, bi: 1, f: dB },
            { k: 'ceil', l: 'Tetto', min: -3, max: 0, f: v => v.toFixed(1) + ' dB' },
          ].map(d => ({ ...d, c: '#e3b341' })),
          p,
          ap,
          'au',
          's',
        ),
      ),
    ];
  },
};
async function masterAssist(p) {
  let end = 0;
  tracks.forEach(t => t.regions.forEach(r => (end = Math.max(end, r.start + rl(r)))));
  if (!end) throw new Error("non c'è niente da ascoltare");
  status("L'assistente ascolta il mix…");
  const sr = (await ensure()).sampleRate,
    saved = M.fx;
  await arrHatPrep(sr);
  M.fx = [];
  let out;
  try {
    const oc = new OfflineAudioContext(2, Math.ceil(Math.min(end + 1, 240) * sr), sr),
      e = buildEngine(oc, false);
    e.conv.buffer = makeIR(oc);
    applyAll(e);
    schedule(e, 0, 0, []);
    schedNotes(e, 0, Infinity, [], at => at);
    autoStep(e, 0, oc.length / oc.sampleRate, at => at, true);
    M.fx = saved;
    out = await oc.startRendering();
  } finally {
    M.fx = saved;
  }
  const lu = loudness(out),
    N = 4096,
    re = new Float32Array(N),
    im = new Float32Array(N),
    pw = new Float32Array(N / 2),
    L = out.getChannelData(0),
    R = out.getChannelData(1);
  let fr = 0,
    sLR = 0,
    sLL = 0,
    sRR = 0;
  for (let s = 0; s + N < out.length; s += Math.round(sr * 0.25)) {
    for (let k = 0; k < N; k++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N);
      re[k] = (L[s + k] + R[s + k]) * 0.5 * w;
      im[k] = 0;
    }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) pw[k] += re[k] * re[k] + im[k] * im[k];
    fr++;
  }
  for (let k = 0; k < out.length; k += 7) {
    sLR += L[k] * R[k];
    sLL += L[k] * L[k];
    sRR += R[k] * R[k];
  }
  const corr = sLR / Math.sqrt(sLL * sRR + 1e-12);
  const band = (a, b) => {
    let s = 0,
      n = 0;
    for (let k = Math.floor((a / sr) * N); k <= Math.ceil((b / sr) * N) && k < N / 2; k++) {
      s += pw[k] / (fr || 1);
      n++;
    }
    return 10 * Math.log10(s / Math.max(1, n) + 1e-20);
  };
  const ref = f => -3 * Math.log2(f / 1000),
    bl = [
      [60, 200, 130],
      [200, 600, 350],
      [2000, 5000, 3000],
      [8000, 16000, 11000],
    ].map(([a, b, f]) => band(a, b) - ref(f)),
    avg = bl.reduce((x, y) => x + y, 0) / 4,
    tilt = p.target === 'club' ? [1.5, 0, -0.5, 0] : p.target === 'podcast' ? [-2, 0, 1, 0] : [0, 0, 0, 0];
  const sug = bl.map((v, k) => clamp((avg - v + tilt[k]) * 0.5 * p.str, -4, 4));
  p.lo = +sug[0].toFixed(1);
  p.lmid = +sug[1].toFixed(1);
  p.pres = +sug[2].toFixed(1);
  p.air = +sug[3].toFixed(1);
  const tgt = TARG[p.target][1];
  p.max = +clamp((tgt - lu.I) * (0.6 + 0.4 * p.str), -6, 18).toFixed(1);
  p.width = corr > 0.9 ? 1.15 : corr < 0.3 ? 0.9 : 1;
  p.mb = true;
  p.r = p.target === 'morbido' ? 1.6 : 2.2;
  const rms = lu.I + 3;
  p.t1 = p.t2 = p.t3 = +clamp(rms - 4, -40, -6).toFixed(1);
  p.ceil = -1;
  p.inG = 0;
  p.info = `Mix attuale ${lu.I.toFixed(1)} LUFS, picco ${lu.peak.toFixed(1)} dB, correlazione ${corr.toFixed(2)}. Obiettivo ${tgt} LUFS: volume ${p.max > 0 ? '+' : ''}${p.max} dB, EQ bassi ${p.lo}, medio-bassi ${p.lmid}, presenza ${p.pres}, aria ${p.air} dB. Controlla il risultato con il Misuratore LUFS.`;
  status('Assistente di mastering: regolazioni applicate.', 'ok');
}
/* ===== Sonar: loudness meter ===== */
FX.scandaglio = {
  n: 'Misuratore LUFS',
  s: 'Misuratore di loudness LUFS',
  sk: 'sc',
  w: 560,
  tick: true,
  def: () => ({ target: -14 }),
  mk(ac) {
    const i = st2(ac),
      o = G(ac),
      k1 = BQ(ac, 'highshelf', 1681.97, null, 4),
      k2 = BQ(ac, 'highpass', 38.13, 0.5003),
      sp = ac.createChannelSplitter(2),
      A = [0, 1].map(() => {
        const a = ac.createAnalyser();
        a.fftSize = 32768;
        return a;
      }),
      pkA = stereoAn(ac, i);
    i.connect(o);
    i.connect(k1);
    k1.connect(k2);
    k2.connect(sp);
    sp.connect(A[0], 0);
    sp.connect(A[1], 1);
    const bufs = A.map(a => new Float32Array(a.fftSize)),
      pb = new Float32Array(256),
      S = { blocks: [], mom: [], sh: [], hist: [], peak: -Infinity, acc: 0, n: 0, last: 0 };
    const L = e => -0.691 + 10 * Math.log10(e + 1e-12);
    let memo = null;
    return {
      i,
      o,
      S,
      set() {},
      reset() {
        Object.assign(S, { blocks: [], mom: [], sh: [], hist: [], peak: -Infinity, acc: 0, n: 0 });
        memo = null;
      },
      tick() {
        if (!playing) {
          S.last = ac.currentTime;
          return;
        }
        const t = ac.currentTime,
          sr = ac.sampleRate,
          nn = Math.min(32768, Math.round((t - S.last) * sr));
        S.last = t;
        if (nn <= 0) return;
        A.forEach((a, k) => a.getFloatTimeDomainData(bufs[k]));
        const bl = Math.round(sr * 0.1);
        for (let j = 32768 - nn; j < 32768; j++) {
          S.acc += bufs[0][j] * bufs[0][j] + bufs[1][j] * bufs[1][j];
          if (++S.n >= bl) {
            S.blocks.push(S.acc / S.n);
            S.acc = 0;
            S.n = 0;
            const B = S.blocks,
              m = B.length;
            if (m >= 4) {
              const mo = (B[m - 1] + B[m - 2] + B[m - 3] + B[m - 4]) / 4;
              S.mom.push(mo);
            }
            if (m >= 30) {
              let s = 0;
              for (let q = m - 30; q < m; q++) s += B[q];
              S.sh.push(s / 30);
            }
            S.hist.push([
              S.mom.length ? L(S.mom[S.mom.length - 1]) : -70,
              S.sh.length ? L(S.sh[S.sh.length - 1]) : -70,
            ]);
            if (S.hist.length > 600) S.hist.shift();
          }
        }
        pkA.forEach(a => {
          a.getFloatTimeDomainData(pb);
          for (const v of pb) S.peak = Math.max(S.peak, 20 * Math.log10(Math.abs(v) + 1e-9));
        });
      },
      read() {
        const mo = S.mom.length ? L(S.mom[S.mom.length - 1]) : -Infinity,
          sh = S.sh.length ? L(S.sh[S.sh.length - 1]) : -Infinity;
        if (memo && memo.m === S.mom.length && memo.s === S.sh.length)
          return { mo, sh, I: memo.I, lra: memo.lra, pk: S.peak };
        let a = S.mom.filter(e => L(e) > -70),
          I = -Infinity;
        if (a.length) {
          const rel = L(a.reduce((x, y) => x + y, 0) / a.length) - 10;
          a = a.filter(e => L(e) > rel);
          if (a.length) I = L(a.reduce((x, y) => x + y, 0) / a.length);
        }
        let lra = 0;
        const s2 = S.sh.filter(e => L(e) > -70).map(L);
        if (s2.length > 10 && isFinite(I)) {
          const q = s2.filter(v => v > I - 20).sort((x, y) => x - y);
          if (q.length > 4) lra = q[Math.floor(q.length * 0.95) - 1] - q[Math.floor(q.length * 0.1)];
        }
        memo = { m: S.mom.length, s: S.sh.length, I, lra };
        return { mo, sh, I, lra, pk: S.peak };
      },
    };
  },
  ui(p, ap, h) {
    const nums = el('div', 'lufs'),
      c = cvs(150),
      f = v => (isFinite(v) ? v.toFixed(1) : '–');
    const cells = [
      ['Momentaneo', 'mo'],
      ['Breve (3 s)', 'sh'],
      ['Integrato', 'I'],
      ['Escursione LU', 'lra'],
      ['Picco dB', 'pk'],
    ].map(([l, k]) => {
      const d = el('div', k === 'I' ? 'big' : null),
        b = el('b', null, '–');
      d.append(b, el('span', null, l));
      nums.append(d);
      return [k, b];
    });
    const paint = () => {
      const nd = h.nd(),
        [g, W, H] = fit(c);
      g.fillStyle = '#0e0f11';
      g.fillRect(0, 0, W, H);
      const Y = v => 8 + clamp((-v - 6) / 48) * (H - 24);
      g.font = '500 10px Inter,sans-serif';
      g.textBaseline = 'middle';
      [-6, -12, -18, -24, -36, -48].forEach(v => {
        g.strokeStyle = '#ffffff10';
        g.beginPath();
        g.moveTo(34, Y(v) + 0.5);
        g.lineTo(W - 8, Y(v) + 0.5);
        g.stroke();
        g.fillStyle = '#ffffff60';
        g.fillText(String(v), 6, Y(v));
      });
      g.textBaseline = 'alphabetic';
      g.strokeStyle = '#e3b341';
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(34, Y(p.target) + 0.5);
      g.lineTo(W - 8, Y(p.target) + 0.5);
      g.stroke();
      g.setLineDash([]);
      if (nd) {
        const hs = nd.S.hist,
          n = hs.length;
        [
          [0, '#5aa9ff66'],
          [1, '#7ee08a'],
        ].forEach(([k, col]) => {
          g.beginPath();
          hs.forEach((v, j) => {
            const x = W - 8 - ((n - 1 - j) * (W - 42)) / 600,
              y = Y(Math.max(-60, v[k]));
            j ? g.lineTo(x, y) : g.moveTo(x, y);
          });
          g.strokeStyle = col;
          g.lineWidth = k ? 2 : 1;
          g.stroke();
          g.lineWidth = 1;
        });
        const r = nd.read();
        cells.forEach(([k, b]) => {
          b.textContent = f(r[k]);
          b.classList.toggle(
            'warn',
            (k === 'pk' && r.pk > -1) || (k === 'I' && isFinite(r.I) && Math.abs(r.I - p.target) > 2),
          );
        });
      }
      g.fillStyle = '#ffffff70';
      g.fillText('ultimi 60 s · blu momentaneo · verde breve · tratteggio obiettivo', 38, H - 5);
    };
    live(c, paint);
    const rs = el('button', null, 'Azzera');
    rs.onclick = () => h.nd()?.reset();
    return [
      nums,
      c,
      row(
        el('span', 'plab', 'Obiettivo'),
        pick(
          [
            [-9, '-9 club'],
            [-11, '-11 pop forte'],
            [-14, '-14 streaming'],
            [-16, '-16 podcast'],
            [-23, '-23 TV/broadcast'],
          ],
          () => p.target,
          v => (p.target = +v),
          'Obiettivo LUFS',
        ),
        el('span', 'sp'),
        rs,
      ),
      el('div', 'hint', "Misura mentre il brano suona; il valore Integrato si aggiorna su tutto l'ascolto."),
    ];
  },
};
/* ===== Nautilus: spectrum analyser and stereo scope ===== */
FX.vedetta = {
  n: 'Nautilus',
  s: 'Analizzatore di spettro e immagine stereo',
  sk: 've',
  w: 680,
  def: () => ({ view: 'lr', slope: true, hold: true }),
  mk(ac) {
    const i = st2(ac),
      o = G(ac),
      sp = ac.createChannelSplitter(2),
      aL = ac.createAnalyser(),
      aR = ac.createAnalyser(),
      Mg = G(ac, 0.5),
      Sg = G(ac, 0.5),
      inv = G(ac, -1),
      aM = ac.createAnalyser(),
      aS = ac.createAnalyser();
    [aL, aR, aM, aS].forEach(a => {
      a.fftSize = 8192;
      a.smoothingTimeConstant = 0.72;
    });
    i.connect(o);
    i.connect(sp);
    sp.connect(aL, 0);
    sp.connect(aR, 1);
    sp.connect(Mg, 0);
    sp.connect(Mg, 1);
    sp.connect(Sg, 0);
    sp.connect(inv, 1);
    inv.connect(Sg);
    Mg.connect(aM);
    Sg.connect(aS);
    return { i, o, aL, aR, aM, aS, set() {} };
  },
  ui(p, ap, h) {
    const c = cvs(210),
      sc = el('canvas', 'disp');
    sc.style.cssText = 'width:170px;height:170px;flex:none';
    const cor = el('canvas', 'disp');
    cor.style.cssText = 'height:14px';
    const hold = new Float32Array(400).fill(1e4),
      tL = new Float32Array(2048),
      tR = new Float32Array(2048);
    const paint = () => {
      const nd = h.nd(),
        [g, W, H] = fit(c),
        x0 = 30,
        x1 = W - 8,
        y0 = 6,
        y1 = H - 20,
        Y = v => y1 - clamp((v + 100) / 96) * (y1 - y0);
      g.fillStyle = '#0c0e12';
      g.fillRect(0, 0, W, H);
      freqGrid(g, x0, x1, y0, y1, true);
      g.font = '500 10px Inter,sans-serif';
      g.textBaseline = 'middle';
      [-12, -24, -36, -48, -60, -72, -84].forEach(v => {
        g.strokeStyle = '#ffffff0d';
        g.beginPath();
        g.moveTo(x0, Y(v) + 0.5);
        g.lineTo(x1, Y(v) + 0.5);
        g.stroke();
        g.fillStyle = '#ffffff55';
        g.fillText(String(v), 2, Y(v));
      });
      g.textBaseline = 'alphabetic';
      if (!nd) return;
      const sets =
        p.view === 'ms'
          ? [
              [nd.aM, '#5aa9ff'],
              [nd.aS, '#ffb86b'],
            ]
          : [
              [nd.aL, '#7ee0ff'],
              [nd.aR, '#ff8fd0'],
            ];
      sets.forEach(([a, col], k) => {
        const pts = specPath(g, a, x => xF(x, x0, x1), Y, 0, x0, x1, p.slope);
        g.beginPath();
        g.moveTo(x0, y1);
        pts.forEach(([x, y]) => g.lineTo(x, y));
        g.lineTo(x1, y1);
        g.fillStyle = col + '22';
        g.fill();
        g.beginPath();
        pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.strokeStyle = col;
        g.stroke();
        if (p.hold && k === 0) {
          pts.forEach(([x, y], j) => {
            if (j < 400) hold[j] = Math.min(y, hold[j] + 0.25);
          });
          g.beginPath();
          pts.forEach(([x], j) => {
            if (j < 400) {
              const y = Math.min(y1, hold[j]);
              j ? g.lineTo(x, y) : g.moveTo(x, y);
            }
          });
          g.strokeStyle = '#ffffff55';
          g.stroke();
        }
      });
      const [s, SW, SH] = fit(sc);
      s.fillStyle = 'rgba(12,14,18,.35)';
      s.fillRect(0, 0, SW, SH);
      s.strokeStyle = '#ffffff18';
      s.beginPath();
      s.moveTo(SW / 2, 0);
      s.lineTo(SW / 2, SH);
      s.moveTo(0, SH / 2);
      s.lineTo(SW, SH / 2);
      s.stroke();
      nd.aL.getFloatTimeDomainData(tL);
      nd.aR.getFloatTimeDomainData(tR);
      s.fillStyle = '#7ee08a';
      let lr = 0,
        ll = 0,
        rr3 = 0;
      for (let k = 0; k < 2048; k += 2) {
        const l = tL[k],
          r = tR[k];
        lr += l * r;
        ll += l * l;
        rr3 += r * r;
        const x = SW / 2 + (r - l) * 0.7071 * SW * 0.45,
          y = SH / 2 - (l + r) * 0.7071 * SH * 0.45;
        s.fillRect(x, y, 1.2, 1.2);
      }
      const co = lr / Math.sqrt(ll * rr3 + 1e-12),
        [q, QW, QH] = fit(cor);
      q.fillStyle = '#0c0e12';
      q.fillRect(0, 0, QW, QH);
      q.fillStyle = '#ffffff30';
      q.fillRect(QW / 2, 0, 1, QH);
      q.fillStyle = co < 0 ? '#e5483d' : '#7ee08a';
      const cx2 = QW / 2 + co * (QW / 2 - 2);
      q.fillRect(Math.min(QW / 2, cx2), 3, Math.abs(cx2 - QW / 2) || 1, QH - 6);
      q.fillStyle = '#fff';
      q.font = '600 9px Inter,sans-serif';
      q.fillText('-1', 3, QH - 3);
      q.fillText('+1', QW - 14, QH - 3);
    };
    live(c, paint);
    const side = el('div', 'vside');
    side.append(sc, el('div', 'plab', 'fase / correlazione'), cor);
    const top = el('div', 'vtop');
    top.append(c, side);
    return [
      top,
      row(
        bRow(
          [
            ['lr', 'Sinistro e destro'],
            ['ms', 'Mid e Side'],
          ],
          () => p.view,
          v => (p.view = v),
        ),
        tgl(
          'Pendenza 4,5 dB/ott',
          () => p.slope,
          v => (p.slope = v),
        ),
        tgl(
          'Picchi',
          () => p.hold,
          v => {
            p.hold = v;
            hold.fill(1e4);
          },
        ),
      ),
    ];
  },
};

/* ---------- instruments ---------- */
const m2f = n => 440 * Math.pow(2, (n - 69) / 12);
const WTF = {
  base: (h, p) => {
    const sn = h === 1 ? 1 : 0,
      tr = h % 2 ? ((((h - 1) / 2) % 2 ? -1 : 1) / (h * h)) * 0.81 : 0,
      sw = 0.6 / h,
      sq = h % 2 ? 0.8 / h : 0,
      s = p * 3,
      k = Math.min(2, Math.floor(s)),
      f = s - k,
      A = [sn, tr, sw, sq];
    return A[k] * (1 - f) + A[k + 1] * f;
  },
  vocale: (h, p) => {
    const V = [
        [800, 1150, 2900],
        [400, 1600, 2700],
        [300, 2300, 3000],
        [450, 800, 2830],
        [325, 700, 2530],
      ],
      s = p * 4,
      k = Math.min(3, Math.floor(s)),
      f = s - k,
      fr = h * 130;
    let a = 0;
    for (let j = 0; j < 3; j++) {
      const F = V[k][j] * (1 - f) + V[k + 1][j] * f;
      a += Math.exp(-Math.pow((fr - F) / (90 + j * 60), 2)) * (j ? 0.6 : 1);
    }
    return (a * 1.2) / Math.sqrt(h) + (h === 1 ? 0.25 : 0);
  },
  metallo: (h, p) => Math.pow(h, -0.7) * (0.5 + 0.5 * Math.cos(h * (0.4 + p * 2.6))),
  digitale: (h, p) => (2 / (h * Math.PI)) * Math.sin(h * Math.PI * (0.05 + p * 0.9)),
  organo: (h, p) => {
    const d = [
        [1, 0.8, 0, 0.6, 0, 0, 0, 0.4],
        [1, 1, 0.8, 0.6, 0.4, 0.3, 0.2, 0.6],
        [0.6, 1, 0.4, 1, 0, 0.7, 0, 1],
      ],
      s = p * 2,
      k = Math.min(1, Math.floor(s)),
      f = s - k,
      m = { 1: 0, 2: 1, 3: 2, 4: 3, 6: 4, 8: 5, 10: 6, 16: 7 }[h];
    return m == null ? 0 : d[k][m] * (1 - f) + d[k + 1][m] * f;
  },
  ruggito: (h, p) => (1 / h) * (0.25 + Math.exp(-Math.pow((h - (2 + p * 28)) / 3, 2)) * 2.5),
};
const WTN = {
  base: 'Base',
  vocale: 'Vocale',
  metallo: 'Metallo',
  digitale: 'Digitale',
  organo: 'Organo',
  ruggito: 'Ruggito',
};
function wave(ac, fam, pos) {
  const c = ac._wt || (ac._wt = {}),
    P = Math.round(clamp(pos) * 24),
    key = fam + P;
  if (c[key]) return c[key];
  const N = 80,
    re = new Float32Array(N),
    im = new Float32Array(N);
  for (let h = 1; h < N; h++) im[h] = WTF[fam](h, P / 24);
  return (c[key] = ac.createPeriodicWave(re, im));
}
const envAt = (t, a, d, s, pk) =>
  t < a ? (pk * t) / Math.max(a, 1e-4) : s * pk + (pk - s * pk) * Math.exp(-(t - a) / Math.max(d / 3, 1e-4));
/* one polyphonic voice for both synths */
function synthVoice(ac, P, out, n, v, when, dur, from) {
  const nodes = [],
    osc = [],
    vg = G(ac, 0),
    flt = [BQ(ac, P.flt.type, 1000, P.flt.res)],
    kt = Math.pow(2, ((n - 60) / 12) * P.flt.kt);
  if (P.flt.slope >= 24) flt.push(BQ(ac, P.flt.type, 1000, P.flt.res * 0.5));
  const pre = G(ac, 1),
    dr = P.flt.drive > 0.01 ? shaper(ac, colorCurve(P.flt.drive, 0)) : null;
  let cur = pre;
  if (dr) {
    pre.connect(dr);
    cur = dr;
  }
  flt.forEach(f => {
    cur.connect(f);
    cur = f;
  });
  cur.connect(vg);
  vg.connect(out);
  const base = P.flt.cut * kt,
    c0 = clamp(base, 20, 19000),
    cpk = clamp(base * Math.pow(2, P.flt.env), 20, 19000),
    fe = P.fe;
  flt.forEach(f => {
    f.frequency.setValueAtTime(c0, when);
    f.frequency.linearRampToValueAtTime(cpk, when + fe.a);
    f.frequency.setTargetAtTime(
      clamp(c0 + (cpk - c0) * fe.s, 20, 19000),
      when + fe.a,
      Math.max(0.005, fe.d / 3),
    );
  });
  const drift = () => (P.drift ? (Math.random() * 2 - 1) * P.drift * 12 : 0);
  P.o.forEach((o, oi) => {
    if (!o.on || o.lvl <= 0) return;
    const og = G(ac, o.lvl / Math.sqrt(o.uni || 1));
    og.connect(pre);
    const f0 = m2f(n + o.oct * 12 + o.semi) * Math.pow(2, o.fine / 1200),
      U = o.uni || 1;
    for (let u = 0; u < U; u++) {
      const det = U > 1 ? ((u / (U - 1)) * 2 - 1) * o.det : 0,
        pn = U > 1 ? ((u / (U - 1)) * 2 - 1) * o.spr : 0,
        pan = ac.createStereoPanner();
      pan.pan.value = pn;
      pan.connect(og);
      const mk = pos => {
        const os = ac.createOscillator();
        if (o.wt) os.setPeriodicWave(wave(ac, o.wt, pos));
        else if (o.wave === 'pulse') os.setPeriodicWave(wave(ac, 'digitale', o.pw));
        else os.type = o.wave;
        os.detune.value = det + drift();
        if (from && P.glide > 0) {
          os.frequency.setValueAtTime(m2f(from + o.oct * 12 + o.semi) * Math.pow(2, o.fine / 1200), when);
          os.frequency.exponentialRampToValueAtTime(f0, when + P.glide);
        } else os.frequency.setValueAtTime(f0, when);
        osc.push(os);
        return os;
      };
      if (o.wt && Math.abs(o.pos2 - o.pos) > 0.02) {
        const a = mk(o.pos),
          b = mk(o.pos2),
          ga = G(ac, 0),
          gb = G(ac, 0);
        a.connect(ga);
        b.connect(gb);
        ga.connect(pan);
        gb.connect(pan);
        ga.gain.setValueAtTime(1, when);
        ga.gain.linearRampToValueAtTime(0, when + o.mov);
        gb.gain.setValueAtTime(0, when);
        gb.gain.linearRampToValueAtTime(1, when + o.mov);
      } else mk(o.pos).connect(pan);
      if (oi === 0) nodes.push(pan);
    }
  });
  if (P.fm > 0 && P.o[1]?.on) {
    const mod = ac.createOscillator(),
      mg3 = G(ac, P.fm * m2f(n) * 3);
    mod.type = P.o[1].wave || 'sine';
    mod.frequency.value = m2f(n + P.o[1].oct * 12 + P.o[1].semi) * Math.pow(2, P.o[1].fine / 1200);
    mod.connect(mg3);
    osc
      .filter(
        (_, k) => k < (P.o[0].uni || 1) * (P.o[0].wt && Math.abs(P.o[0].pos2 - P.o[0].pos) > 0.02 ? 2 : 1),
      )
      .forEach(o => mg3.connect(o.frequency));
    osc.push(mod);
  }
  if (P.sub > 0) {
    const s = ac.createOscillator(),
      sg = G(ac, P.sub * 0.7);
    s.type = 'sine';
    s.frequency.value = m2f(n - 12 + (P.o[0].oct || 0) * 12);
    s.connect(sg);
    sg.connect(pre);
    osc.push(s);
  }
  if (P.noise > 0) {
    const s = ac.createBufferSource(),
      sg = G(ac, P.noise * 0.4);
    s.buffer = noiseBuf(ac);
    s.loop = true;
    s.connect(sg);
    sg.connect(pre);
    osc.push(s);
  }
  if (P.lfo.amt > 0) {
    const l = ac.createOscillator(),
      lg = G(ac, 0);
    l.frequency.value = P.lfo.rate;
    l.connect(lg);
    osc.push(l);
    const a = P.lfo.amt;
    if (P.lfo.dst === 'cut') {
      lg.gain.value = a * 2400;
      flt.forEach(f => lg.connect(f.detune));
    } else if (P.lfo.dst === 'pitch') {
      lg.gain.value = a * 60;
      osc.forEach(o => o.detune && o !== l && lg.connect(o.detune));
    } else {
      lg.gain.value = a * 0.5;
      const t2 = G(ac, 1 - a * 0.5);
      vg.disconnect();
      vg.connect(t2);
      t2.connect(out);
      lg.connect(t2.gain);
    }
  }
  const A = P.ae,
    pk = 0.25 * v,
    amp = vg.gain;
  amp.setValueAtTime(0, when);
  amp.linearRampToValueAtTime(pk, when + A.a);
  amp.setTargetAtTime(pk * A.s, when + A.a, Math.max(0.005, A.d / 3));
  osc.forEach(o => o.start(when));
  let ended = false;
  const rel = at => {
    if (ended) return;
    ended = true;
    at = Math.max(at, when + 0.002);
    const cv = envAt(at - when, A.a, A.d, A.s, pk);
    amp.cancelScheduledValues(at);
    amp.setValueAtTime(cv, at);
    amp.setTargetAtTime(0, at, Math.max(0.005, A.r / 4));
    const fc = c0 + envAt(at - when, fe.a, fe.d, fe.s, 1) * (cpk - c0);
    flt.forEach(f => {
      f.frequency.cancelScheduledValues(at);
      f.frequency.setValueAtTime(clamp(fc, 20, 19000), at);
      f.frequency.setTargetAtTime(c0, at, Math.max(0.005, fe.r / 3));
    });
    const stopAt = at + A.r * 1.6 + 0.05;
    osc.forEach(o => {
      try {
        o.stop(stopAt);
      } catch (_) {}
    });
    vc.end = stopAt;
  };
  const vc = {
    n,
    rel,
    end: Infinity,
    stop() {
      try {
        osc.forEach(o => o.stop());
        vg.disconnect();
      } catch (_) {}
    },
  };
  if (dur != null) rel(when + dur);
  return vc;
}
function synthInst(ac, p, dest, withCho) {
  const out = G(ac),
    vol = G(ac);
  out.connect(vol);
  let cho = null;
  if (withCho) {
    const sp = G(ac, 1),
      dl = ac.createDelay(0.05),
      dr2 = ac.createDelay(0.05),
      l = ac.createOscillator(),
      lg = G(ac, 0.0025),
      mg2 = ac.createChannelMerger(2),
      wg = G(ac, 0);
    dl.delayTime.value = 0.012;
    dr2.delayTime.value = 0.017;
    l.frequency.value = 0.6;
    l.connect(lg);
    lg.connect(dl.delayTime);
    lg.connect(dr2.delayTime);
    l.start();
    out.connect(dl);
    out.connect(dr2);
    dl.connect(mg2, 0, 0);
    dr2.connect(mg2, 0, 1);
    mg2.connect(wg);
    wg.connect(vol);
    cho = wg;
  }
  vol.connect(dest);
  const live2 = new Map();
  let last = null;
  const arpL = arpLive(ac, () => p, out);
  return {
    note: (w, n, v, d) =>
      p.arp?.on ? arpNote(ac, p, out, n, v, w, d) : synthVoice(ac, p, out, n, v, w, d, null),
    set(p2) {
      p = p2;
      ST(vol.gain, p.vol, ac);
      if (cho) ST(cho.gain, p.cho * 0.8, ac);
    },
    on(n, v) {
      if (p.arp?.on) {
        arpL.on(n, v);
        return null;
      }
      const old = live2.get(n);
      if (old) old.rel(ac.currentTime);
      if (live2.size >= 16) {
        const f = live2.keys().next().value;
        live2.get(f).rel(ac.currentTime);
        live2.delete(f);
      }
      const vc = synthVoice(ac, p, out, n, v, ac.currentTime + 0.005, null, p.glide > 0 ? last : null);
      last = n;
      live2.set(n, vc);
      return vc;
    },
    off(n) {
      if (arpL.has(n)) {
        arpL.off(n);
        return;
      }
      const vc = live2.get(n);
      if (vc) {
        vc.rel(ac.currentTime);
        live2.delete(n);
      }
    },
    all() {
      arpL.all();
      live2.forEach(vc => vc.rel(ac.currentTime));
      live2.clear();
    },
  };
}
const osc0 = x => ({ on: 1, oct: 0, semi: 0, fine: 0, lvl: 0.7, uni: 1, det: 0, spr: 0, ...x });
const synthKnobs = (P, ap, col, sk) => [
  grp(
    'Filtro',
    row(
      pick(
        [
          ['lowpass', 'Passa basso'],
          ['highpass', 'Passa alto'],
          ['bandpass', 'Passa banda'],
        ],
        () => P.flt.type,
        v => {
          P.flt.type = v;
          ap();
        },
        'Tipo filtro',
      ),
      pick(
        [
          ['12', '12 dB'],
          ['24', '24 dB'],
        ],
        () => P.flt.slope,
        v => {
          P.flt.slope = +v;
          ap();
        },
        'Pendenza filtro',
      ),
    ),
    kr(
      [
        { k: 'cut', l: 'Taglio', min: 40, max: 18000, log: 1, f: hz },
        { k: 'res', l: 'Risonanza', min: 0.1, max: 20, log: 1, f: x1 },
        {
          k: 'env',
          l: 'Inviluppo',
          min: -4,
          max: 6,
          bi: 1,
          f: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' ott',
        },
        { k: 'drive', l: 'Drive', min: 0, max: 1, f: pct },
        { k: 'kt', l: 'Segue tasti', min: 0, max: 1, f: pct },
      ].map(d => ({ ...d, c: col })),
      P.flt,
      ap,
      sk,
      's',
    ),
  ),
  grp(
    'Inviluppo volume',
    kr(
      [
        { k: 'a', l: 'Attacco', min: 0.001, max: 4, log: 1, f: ms2 },
        { k: 'd', l: 'Decadimento', min: 0.01, max: 6, log: 1, f: ms2 },
        { k: 's', l: 'Sostegno', min: 0, max: 1, f: pct },
        { k: 'r', l: 'Rilascio', min: 0.01, max: 8, log: 1, f: ms2 },
      ].map(d => ({ ...d, c: col })),
      P.ae,
      ap,
      sk,
      's',
    ),
  ),
  grp(
    'Inviluppo filtro',
    kr(
      [
        { k: 'a', l: 'Attacco', min: 0.001, max: 4, log: 1, f: ms2 },
        { k: 'd', l: 'Decadimento', min: 0.01, max: 6, log: 1, f: ms2 },
        { k: 's', l: 'Sostegno', min: 0, max: 1, f: pct },
        { k: 'r', l: 'Rilascio', min: 0.01, max: 8, log: 1, f: ms2 },
      ].map(d => ({ ...d, c: col })),
      P.fe,
      ap,
      sk,
      's',
    ),
  ),
  grp(
    'LFO',
    row(
      pick(
        [
          ['cut', 'Filtro'],
          ['pitch', 'Intonazione'],
          ['amp', 'Volume'],
        ],
        () => P.lfo.dst,
        v => {
          P.lfo.dst = v;
          ap();
        },
        'Destinazione LFO',
      ),
    ),
    kr(
      [
        { k: 'rate', l: 'Velocità', min: 0.05, max: 20, log: 1, f: v => v.toFixed(2) + ' Hz' },
        { k: 'amt', l: 'Quantità', min: 0, max: 1, f: pct },
      ].map(d => ({ ...d, c: col })),
      P.lfo,
      ap,
      sk,
      's',
    ),
  ),
  arpGrp(P, ap, col, sk),
];
const g2 = k => {
  const d = el('div', 'g2');
  d.append(...k);
  return d;
};
const ms2 = v => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s');
/* Mermaid: wavetable synth */
INST.sirena = {
  n: 'Synth wavetable',
  s: 'Sintetizzatore wavetable a due oscillatori',
  sk: 'si',
  w: 720,
  def: () => ({
    o: [
      osc0({ wt: 'base', pos: 0.62, pos2: 0.62, mov: 1, uni: 5, det: 22, spr: 0.8, lvl: 0.7 }),
      osc0({ on: 0, wt: 'vocale', pos: 0.2, pos2: 0.8, mov: 2, oct: 0, lvl: 0.5, uni: 3, det: 12, spr: 0.5 }),
    ],
    sub: 0,
    noise: 0,
    fm: 0,
    drift: 0,
    glide: 0,
    flt: { type: 'lowpass', cut: 6000, res: 1.2, env: 1, drive: 0, kt: 0.3, slope: 12 },
    ae: { a: 0.01, d: 0.4, s: 0.8, r: 0.4 },
    fe: { a: 0.01, d: 0.5, s: 0.4, r: 0.4 },
    lfo: { rate: 0.4, amt: 0, dst: 'cut' },
    vol: 0.7,
  }),
  pre: {
    Supersaw: {
      o: [
        osc0({ wt: 'base', pos: 0.66, pos2: 0.66, mov: 1, uni: 7, det: 28, spr: 1, lvl: 0.7 }),
        osc0({ on: 0, wt: 'base', pos: 0.5, pos2: 0.5, mov: 1 }),
      ],
      sub: 0.3,
      noise: 0,
      fm: 0,
      drift: 0,
      glide: 0,
      flt: { type: 'lowpass', cut: 9000, res: 1, env: 0.5, drive: 0, kt: 0.2, slope: 12 },
      ae: { a: 0.005, d: 0.5, s: 0.9, r: 0.5 },
      fe: { a: 0.01, d: 0.5, s: 0.5, r: 0.5 },
      lfo: { rate: 0.4, amt: 0, dst: 'cut' },
      vol: 0.6,
    },
    'Pad vocale': {
      o: [
        osc0({ wt: 'vocale', pos: 0, pos2: 1, mov: 4, uni: 3, det: 10, spr: 0.7, lvl: 0.7 }),
        osc0({ wt: 'organo', pos: 0.3, pos2: 0.6, mov: 3, oct: 1, uni: 1, lvl: 0.3 }),
      ],
      sub: 0,
      noise: 0.05,
      fm: 0,
      drift: 0,
      glide: 0,
      flt: { type: 'lowpass', cut: 3500, res: 1, env: 0.5, drive: 0, kt: 0.2, slope: 12 },
      ae: { a: 1.2, d: 1, s: 0.8, r: 2.5 },
      fe: { a: 1.5, d: 1, s: 0.6, r: 2 },
      lfo: { rate: 0.2, amt: 0.15, dst: 'cut' },
      vol: 0.65,
    },
    'Basso ruggito': {
      o: [
        osc0({ wt: 'ruggito', pos: 0.1, pos2: 0.7, mov: 0.25, oct: -1, uni: 1, lvl: 0.8 }),
        osc0({ on: 1, wt: 'base', pos: 0.33, pos2: 0.33, mov: 1, oct: -2, lvl: 0.5 }),
      ],
      sub: 0.2,
      noise: 0,
      fm: 0,
      drift: 0,
      glide: 0.04,
      flt: { type: 'lowpass', cut: 900, res: 6, env: 2.5, drive: 0.5, kt: 0.4, slope: 24 },
      ae: { a: 0.003, d: 0.3, s: 0.7, r: 0.12 },
      fe: { a: 0.003, d: 0.25, s: 0.2, r: 0.15 },
      lfo: { rate: 4, amt: 0, dst: 'cut' },
      vol: 0.7,
    },
    'Campana digitale': {
      o: [
        osc0({ wt: 'metallo', pos: 0.7, pos2: 0.2, mov: 1.5, uni: 1, lvl: 0.6 }),
        osc0({ wt: 'digitale', pos: 0.15, pos2: 0.15, mov: 1, oct: 1, lvl: 0.3 }),
      ],
      sub: 0,
      noise: 0,
      fm: 0,
      drift: 0,
      glide: 0,
      flt: { type: 'lowpass', cut: 12000, res: 0.8, env: 0, drive: 0, kt: 0, slope: 12 },
      ae: { a: 0.002, d: 1.2, s: 0, r: 1.2 },
      fe: { a: 0.01, d: 0.5, s: 0.5, r: 0.5 },
      lfo: { rate: 5, amt: 0, dst: 'pitch' },
      vol: 0.6,
    },
  },
  mk: (ac, p, dest) => synthInst(ac, p, dest, false),
  ui(p, ap) {
    const col = '#ff4fd8',
      oscP = (o, k) => {
        const c = cvs(64),
          paint = () => {
            const [g, W, H] = fit(c);
            g.fillStyle = '#0b1020';
            g.fillRect(0, 0, W, H);
            if (!o.on) {
              g.fillStyle = '#ffffff40';
              g.fillText('spento', 8, 16);
              return;
            }
            [o.pos2, o.pos].forEach((ps, j) => {
              g.beginPath();
              const N = 200;
              for (let x = 0; x <= N; x++) {
                let y = 0;
                for (let h = 1; h < 40; h++) y += WTF[o.wt](h, ps) * Math.sin((2 * Math.PI * h * x) / N);
                x ? g.lineTo((x / N) * W, H / 2 - y * H * 0.32) : g.moveTo(0, H / 2 - y * H * 0.32);
              }
              g.strokeStyle = j ? col : '#4fd1ff66';
              g.lineWidth = j ? 1.8 : 1;
              g.stroke();
            });
            g.lineWidth = 1;
          };
        reg(c, paint);
        return grp(
          'Oscillatore ' + (k + 1),
          row(
            tgl(
              'Attivo',
              () => o.on,
              v => {
                o.on = v ? 1 : 0;
                ap();
              },
            ),
            pick(
              Object.entries(WTN),
              () => o.wt,
              v => {
                o.wt = v;
                ap();
              },
              'Tabella',
            ),
          ),
          c,
          kr(
            [
              { k: 'pos', l: 'Posizione', min: 0, max: 1, f: pct },
              { k: 'pos2', l: 'Arrivo', min: 0, max: 1, f: pct },
              { k: 'mov', l: 'Movimento', min: 0.05, max: 8, log: 1, f: ms2 },
              { k: 'oct', l: 'Ottava', min: -3, max: 3, step: 1, bi: 1, f: v => (v > 0 ? '+' : '') + v },
              { k: 'semi', l: 'Semitoni', min: -12, max: 12, step: 1, bi: 1, f: st },
              { k: 'fine', l: 'Fine', min: -50, max: 50, bi: 1, f: cents },
              { k: 'uni', l: 'Unisono', min: 1, max: 7, step: 1, f: v => v + ' voci' },
              { k: 'det', l: 'Detune', min: 0, max: 60, f: cents },
              { k: 'spr', l: 'Apertura', min: 0, max: 1, f: pct },
              { k: 'lvl', l: 'Livello', min: 0, max: 1, f: pct },
            ].map(d => ({ ...d, c: col })),
            o,
            ap,
            'gr',
            's',
          ),
        );
      };
    return [
      g2(p.o.map(oscP)),
      kr(
        [
          { k: 'sub', l: 'Sub', min: 0, max: 1, f: pct },
          { k: 'noise', l: 'Rumore', min: 0, max: 1, f: pct },
          { k: 'glide', l: 'Glide', min: 0, max: 0.5, f: ms2 },
          { k: 'vol', l: 'Volume', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
      g2(synthKnobs(p, ap, col, 'gr')),
    ];
  },
};
/* Galleon: analog-style synth */
INST.galeone = {
  n: 'Synth analogico',
  s: 'Sintetizzatore analogico con FM e chorus',
  sk: 'ga',
  w: 700,
  def: () => ({
    o: [
      osc0({ wave: 'sawtooth', pw: 0.5, lvl: 0.8 }),
      osc0({ wave: 'square', pw: 0.5, oct: -1, fine: 7, lvl: 0.5 }),
    ],
    sub: 0,
    noise: 0,
    fm: 0,
    drift: 0.3,
    glide: 0,
    cho: 0.35,
    flt: { type: 'lowpass', cut: 1600, res: 5, env: 2.5, drive: 0.25, kt: 0.5, slope: 24 },
    ae: { a: 0.005, d: 0.35, s: 0.6, r: 0.25 },
    fe: { a: 0.003, d: 0.35, s: 0.15, r: 0.3 },
    lfo: { rate: 5, amt: 0, dst: 'pitch' },
    vol: 0.7,
  }),
  pre: {
    'Basso acido': {
      o: [osc0({ wave: 'sawtooth', pw: 0.5, lvl: 0.9, oct: -1 }), osc0({ on: 0, wave: 'square', pw: 0.5 })],
      sub: 0.2,
      noise: 0,
      fm: 0,
      drift: 0.2,
      glide: 0.06,
      cho: 0,
      flt: { type: 'lowpass', cut: 500, res: 14, env: 3.5, drive: 0.6, kt: 0.3, slope: 24 },
      ae: { a: 0.002, d: 0.25, s: 0.5, r: 0.1 },
      fe: { a: 0.002, d: 0.18, s: 0, r: 0.1 },
      lfo: { rate: 5, amt: 0, dst: 'pitch' },
      vol: 0.7,
    },
    'Lead caldo': {
      o: [
        osc0({ wave: 'sawtooth', pw: 0.5, lvl: 0.7 }),
        osc0({ wave: 'sawtooth', pw: 0.5, fine: 9, lvl: 0.6 }),
      ],
      sub: 0,
      noise: 0,
      fm: 0,
      drift: 0.4,
      glide: 0.05,
      cho: 0.4,
      flt: { type: 'lowpass', cut: 2500, res: 3, env: 1.5, drive: 0.3, kt: 0.6, slope: 24 },
      ae: { a: 0.01, d: 0.4, s: 0.8, r: 0.3 },
      fe: { a: 0.01, d: 0.4, s: 0.4, r: 0.3 },
      lfo: { rate: 5.5, amt: 0.12, dst: 'pitch' },
      vol: 0.65,
    },
    'Archi vintage': {
      o: [
        osc0({ wave: 'sawtooth', pw: 0.5, lvl: 0.6 }),
        osc0({ wave: 'pulse', pw: 0.3, fine: -6, lvl: 0.5 }),
      ],
      sub: 0,
      noise: 0,
      fm: 0,
      drift: 0.5,
      glide: 0,
      cho: 0.8,
      flt: { type: 'lowpass', cut: 3000, res: 1, env: 0.5, drive: 0, kt: 0.4, slope: 12 },
      ae: { a: 0.6, d: 1, s: 0.85, r: 1.2 },
      fe: { a: 0.5, d: 1, s: 0.6, r: 1 },
      lfo: { rate: 0.3, amt: 0.05, dst: 'cut' },
      vol: 0.6,
    },
    'Campana FM': {
      o: [
        osc0({ wave: 'sine', pw: 0.5, lvl: 0.8 }),
        osc0({ wave: 'sine', pw: 0.5, semi: 7, oct: 1, lvl: 0 }),
      ],
      sub: 0,
      noise: 0,
      fm: 0.8,
      drift: 0,
      glide: 0,
      cho: 0.2,
      flt: { type: 'lowpass', cut: 14000, res: 0.7, env: 0, drive: 0, kt: 0, slope: 12 },
      ae: { a: 0.002, d: 1.4, s: 0, r: 1.5 },
      fe: { a: 0.01, d: 0.5, s: 0.5, r: 0.5 },
      lfo: { rate: 5, amt: 0, dst: 'pitch' },
      vol: 0.6,
    },
  },
  mk: (ac, p, dest) => synthInst(ac, p, dest, true),
  ui(p, ap) {
    const col = '#ffb347',
      oscP = (o, k) =>
        grp(
          'Oscillatore ' + (k + 1),
          row(
            tgl(
              'Attivo',
              () => o.on,
              v => {
                o.on = v ? 1 : 0;
                ap();
              },
            ),
            bRow(
              [
                ['sawtooth', 'Dente'],
                ['square', 'Quadra'],
                ['pulse', 'Impulso'],
                ['triangle', 'Triangolo'],
                ['sine', 'Sinusoide'],
              ],
              () => o.wave,
              v => {
                o.wave = v;
                ap();
              },
              'mini',
            ),
          ),
          kr(
            [
              { k: 'oct', l: 'Ottava', min: -3, max: 3, step: 1, bi: 1, f: v => (v > 0 ? '+' : '') + v },
              { k: 'semi', l: 'Semitoni', min: -12, max: 12, step: 1, bi: 1, f: st },
              { k: 'fine', l: 'Fine', min: -50, max: 50, bi: 1, f: cents },
              { k: 'pw', l: 'Larghezza', min: 0.05, max: 0.95, f: pct },
              { k: 'lvl', l: 'Livello', min: 0, max: 1, f: pct },
            ].map(d => ({ ...d, c: col })),
            o,
            ap,
            'cr',
            's',
          ),
        );
    return [
      g2(p.o.map(oscP)),
      kr(
        [
          { k: 'fm', l: 'FM 2→1', min: 0, max: 1, f: pct },
          { k: 'sub', l: 'Sub', min: 0, max: 1, f: pct },
          { k: 'noise', l: 'Rumore', min: 0, max: 1, f: pct },
          { k: 'drift', l: 'Deriva', min: 0, max: 1, f: pct },
          { k: 'glide', l: 'Glide', min: 0, max: 0.5, f: ms2 },
          { k: 'cho', l: 'Chorus', min: 0, max: 1, f: pct },
          { k: 'vol', l: 'Volume', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'cr',
        's',
      ),
      g2(synthKnobs(p, ap, col, 'cr')),
    ];
  },
};
/* Cargo: sampler */
function pluck(sr) {
  const f = m2f(60),
    N = Math.round(sr / f),
    len = sr * 2,
    b = new AudioBuffer({ length: len, sampleRate: sr, numberOfChannels: 1 }),
    d = b.getChannelData(0),
    r = rnd(5),
    ring = new Float32Array(N);
  for (let i = 0; i < N; i++) ring[i] = r() * 2 - 1;
  let k = 0;
  for (let i = 0; i < len; i++) {
    const nx = (k + 1) % N,
      v = 0.5 * (ring[k] + ring[nx]) * 0.996;
    d[i] = ring[k] * 0.6;
    ring[k] = v;
    k = nx;
  }
  return b;
}
function onsets(buf, sens, max = 32) {
  const d = buf.getChannelData(0),
    sr = buf.sampleRate,
    hop = Math.round(sr * 0.01),
    out = [0];
  let prev = 0,
    avg = 1e-6;
  for (let i = 0; i + hop < d.length; i += hop) {
    let e = 0;
    for (let j = i; j < i + hop; j++) e += d[j] * d[j];
    e = Math.sqrt(e / hop);
    if (e > avg * (1.6 + (1 - sens) * 4) && e > prev * 1.3 && e > 0.02 && i / sr - out[out.length - 1] > 0.06)
      out.push(i / sr);
    avg = avg * 0.9 + e * 0.1;
    prev = e;
    if (out.length >= max) break;
  }
  return out;
}
INST.stiva = {
  n: 'Campionatore',
  s: 'Campionatore: classico, one-shot, fette',
  sk: 'sv',
  w: 660,
  def: () => ({
    name: 'Corda pizzicata (sintetica)',
    root: 60,
    mode: 'classico',
    st: 0,
    en: 1,
    loop: false,
    ls: 0.3,
    le: 0.9,
    att: 0.002,
    dec: 0.4,
    sus: 1,
    rel: 0.25,
    cut: 20000,
    res: 0.7,
    tune: 0,
    vol: 0.8,
    sens: 0.5,
    slices: [],
  }),
  mk(ac, p, dest) {
    if (!p._buf) p._buf = pluck(ac.sampleRate);
    const out = G(ac),
      vol = G(ac);
    out.connect(vol);
    vol.connect(dest);
    const live2 = new Map();
    const play = (when, n, v, dur) => {
      const b = p._buf,
        D = b.duration,
        s = ac.createBufferSource(),
        f = BQ(ac, 'lowpass', p.cut, p.res),
        g = G(ac, 0);
      s.buffer = b;
      s.connect(f);
      f.connect(g);
      g.connect(out);
      let off = p.st * D,
        end = p.en * D,
        rate = Math.pow(2, p.tune / 12);
      if (p.mode === 'classico' || (p.mode === 'unico' && p.seg)) rate *= Math.pow(2, (n - p.root) / 12);
      if (p.mode === 'fette') {
        const sl = p.slices.length ? p.slices : [0],
          k = n - 36;
        if (k < 0 || k >= sl.length) return null;
        off = sl[k];
        end = k + 1 < sl.length ? sl[k + 1] : D;
      }
      s.playbackRate.value = rate;
      if (p.loop && p.mode === 'classico') {
        s.loop = true;
        s.loopStart = p.ls * D;
        s.loopEnd = Math.max(p.ls * D + 0.01, p.le * D);
      }
      const pk = v,
        am = g.gain;
      am.setValueAtTime(0, when);
      am.linearRampToValueAtTime(pk, when + p.att);
      am.setTargetAtTime(pk * p.sus, when + p.att, Math.max(0.005, p.dec / 3));
      const len = Math.max(0.01, (end - off) / rate);
      s.start(when, off, p.loop && p.mode === 'classico' ? undefined : len);
      let ended = false;
      const vc = {
        n,
        end: when + len + 0.05,
        rel(at) {
          if (ended || p.mode === 'unico') return;
          ended = true;
          at = Math.max(at, when + 0.002);
          am.cancelScheduledValues(at);
          am.setValueAtTime(envAt(at - when, p.att, p.dec, p.sus, pk), at);
          am.setTargetAtTime(0, at, Math.max(0.005, p.rel / 4));
          try {
            s.stop(at + p.rel * 1.6 + 0.05);
          } catch (_) {}
          vc.end = at + p.rel * 1.6;
        },
        stop() {
          try {
            s.stop();
          } catch (_) {}
        },
      };
      if (dur != null) vc.rel(when + dur);
      return vc;
    };
    return {
      note: (w, n, v, d) => play(w, n, v, d) || { stop() {}, end: 0 },
      set(p2) {
        p = p2;
        if (!p._buf) p._buf = pluck(ac.sampleRate);
        ST(vol.gain, p.vol, ac);
      },
      on(n, v) {
        const vc = play(ac.currentTime + 0.005, n, v, null);
        if (vc) {
          live2.get(n)?.rel(ac.currentTime);
          live2.set(n, vc);
        }
      },
      off(n) {
        live2.get(n)?.rel(ac.currentTime);
        live2.delete(n);
      },
      all() {
        live2.forEach(v => v.rel(ac.currentTime));
        live2.clear();
      },
    };
  },
  ui(p, ap, i) {
    const col = '#7ad7ff',
      c = cvs(120);
    const paint = () => {
      const [g, W, H] = fit(c),
        b = p._buf;
      g.fillStyle = '#0e1418';
      g.fillRect(0, 0, W, H);
      if (!b) return;
      const d = b.getChannelData(0),
        mid = H / 2 - 6,
        hh = H / 2 - 14;
      let mx = 1e-9;
      for (let k = 0; k < d.length; k += 16) mx = Math.max(mx, Math.abs(d[k]));
      g.fillStyle = '#ffffff10';
      g.fillRect(0, 0, p.st * W, H);
      g.fillRect(p.en * W, 0, W - p.en * W, H);
      g.fillStyle = col;
      for (let x = 0; x < W; x++) {
        const a = Math.floor((x / W) * d.length),
          z = Math.floor(((x + 1) / W) * d.length);
        let m = 0;
        for (let k = a; k < z; k += 4) m = Math.max(m, Math.abs(d[k]));
        const v = (m / mx) * hh;
        g.fillRect(x, mid - v, 1, Math.max(1, v * 2));
      }
      if (p.mode === 'fette') {
        g.fillStyle = '#ffd43b';
        p.slices.forEach((s2, k) => {
          const x = (s2 / b.duration) * W;
          g.fillRect(x, 0, 1, H - 14);
          g.font = '600 9px Inter,sans-serif';
          g.fillText(String(k + 1), x + 2, 10);
        });
      }
      if (p.loop && p.mode === 'classico') {
        g.fillStyle = '#69db7c33';
        g.fillRect(p.ls * W, 0, (p.le - p.ls) * W, H - 14);
      }
      g.fillStyle = '#ffffffa0';
      g.font = '500 10px Inter,sans-serif';
      g.fillText(p.name + ' · ' + b.duration.toFixed(2) + ' s', 6, H - 3);
    };
    reg(c, paint);
    const f = el('input');
    f.type = 'file';
    f.accept = 'audio/*';
    f.className = 'hide';
    const setBuf = (b, name) => {
      p._buf = b;
      p.name = name;
      p.slices = onsets(b, p.sens);
      ap();
      refresh();
    };
    f.onchange = async () => {
      const fl = f.files[0];
      if (!fl) return;
      try {
        await ensure();
        setBuf(await ctx.decodeAudioData(await fl.arrayBuffer()), fl.name.replace(/\.[^.]+$/, ''));
        status('Campione caricato: ' + fl.name, 'ok');
      } catch (_) {
        status('File non leggibile.', 'err');
      }
      f.value = '';
    };
    const lb = el('button', null, 'Carica campione…');
    lb.onclick = () => f.click();
    const ur = el('button', null, 'Usa la regione selezionata');
    ur.onclick = () => {
      if (selR?.buf) setBuf(selR.buf, selR.name);
      else status("Seleziona prima una regione audio nell'arrangiamento.", 'err');
    };
    c.addEventListener('dragover', e => e.preventDefault());
    c.addEventListener('drop', async e => {
      e.preventDefault();
      e.stopPropagation();
      const fl = e.dataTransfer.files[0];
      if (fl) {
        await ensure();
        try {
          setBuf(await ctx.decodeAudioData(await fl.arrayBuffer()), fl.name.replace(/\.[^.]+$/, ''));
        } catch (_) {
          status('File non leggibile.', 'err');
        }
      }
    });
    const rs = el('button', null, 'Rileva fette');
    rs.onclick = () => {
      p.slices = onsets(p._buf, p.sens);
      refresh();
    };
    return [
      bRow(
        [
          ['classico', 'Classico'],
          ['unico', 'One-shot'],
          ['fette', 'Fette'],
        ],
        () => p.mode,
        v => {
          p.mode = v;
          if (v === 'fette' && !p.slices.length) p.slices = onsets(p._buf, p.sens);
          ap();
        },
      ),
      c,
      row(
        lb,
        ur,
        f,
        el('span', 'sp'),
        el('span', 'plab', 'nota base'),
        pick(
          [...Array(61)].map((_, k) => [String(36 + k), NOTE(36 + k)]),
          () => p.root,
          v => {
            p.root = +v;
            ap();
          },
          'Nota base',
        ),
        tgl(
          'Loop',
          () => p.loop,
          v => {
            p.loop = v;
            ap();
          },
        ),
        tgl(
          'One-shot intonato',
          () => p.seg,
          v => {
            p.seg = v;
            ap();
          },
        ),
      ),
      kr(
        [
          { k: 'st', l: 'Inizio', min: 0, max: 1, f: pct },
          { k: 'en', l: 'Fine', min: 0, max: 1, f: pct },
          { k: 'ls', l: 'Loop da', min: 0, max: 1, f: pct },
          { k: 'le', l: 'Loop a', min: 0, max: 1, f: pct },
          { k: 'tune', l: 'Intonazione', min: -24, max: 24, step: 1, bi: 1, f: st },
          { k: 'att', l: 'Attacco', min: 0.001, max: 2, log: 1, f: ms2 },
          { k: 'dec', l: 'Decadimento', min: 0.01, max: 4, log: 1, f: ms2 },
          { k: 'sus', l: 'Sostegno', min: 0, max: 1, f: pct },
          { k: 'rel', l: 'Rilascio', min: 0.01, max: 5, log: 1, f: ms2 },
          { k: 'cut', l: 'Filtro', min: 200, max: 20000, log: 1, f: hz },
          { k: 'res', l: 'Risonanza', min: 0.1, max: 15, log: 1, f: x1 },
          { k: 'vol', l: 'Volume', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
      row(
        knob({ k: 'sens', l: 'Sensibilità fette', min: 0, max: 1, f: pct, c: col, sz: 's' }, p, () => {}),
        rs,
        el('div', 'hint', 'In modalità Fette, Do1 suona la fetta 1, Do#1 la fetta 2 e così via.'),
      ),
    ];
  },
};
/* Drum Machine: drum machine */
const PADS = [
  ['Cassa', 'kick'],
  ['Rullante', 'snare'],
  ['Battimani', 'clap'],
  ['Charleston', 'hat'],
  ['Charleston aperto', 'ohat'],
  ['Tom basso', 'tomL'],
  ['Tom medio', 'tomM'],
  ['Tom alto', 'tomH'],
  ['Rim', 'rim'],
  ['Campanaccio', 'bell'],
  ['Piatto', 'crash'],
  ['Ride', 'ride'],
  ['Shaker', 'shk'],
  ['808', 'b808'],
  ['Schiocco', 'snap'],
  ['Zap', 'zap'],
];
function drumHit(ac, dest, pd, when, v) {
  const tn = Math.pow(2, pd.tune / 12),
    dc = pd.dec,
    g = G(ac, 0),
    pan = ac.createStereoPanner();
  pan.pan.value = pd.pan;
  g.connect(pan);
  pan.connect(dest);
  const L = pd.lvl * v,
    srcs = [];
  if (pd._buf) {
    const s = ac.createBufferSource();
    s.buffer = pd._buf;
    s.playbackRate.value = tn;
    s.connect(g);
    g.gain.setValueAtTime(L, when);
    g.gain.setTargetAtTime(0, when + ((pd._buf.duration * dc) / tn) * 0.8, 0.05);
    s.start(when);
    return {
      stop() {
        try {
          s.stop();
        } catch (_) {}
      },
      end: when + pd._buf.duration / tn + 0.1,
    };
  }
  const env = (gg, a, len, pk) => {
      gg.gain.setValueAtTime(0, when);
      gg.gain.linearRampToValueAtTime(pk, when + a);
      gg.gain.exponentialRampToValueAtTime(0.0008, when + a + len);
    },
    os = (type, f) => {
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.value = f;
      srcs.push(o);
      return o;
    },
    nz = () => {
      const s = ac.createBufferSource();
      s.buffer = noiseBuf(ac);
      s.loop = true;
      srcs.push(s);
      return s;
    };
  const tone = pd.tone,
    k = pd.kind;
  let end = 0.5 * dc;
  if (k === 'kick' || k === 'b808' || k === 'tomL' || k === 'tomM' || k === 'tomH') {
    const base = { kick: 50, b808: 45, tomL: 95, tomM: 140, tomH: 200 }[k] * tn,
      o = os('sine', base),
      l = (k === 'b808' ? 1.8 : k === 'kick' ? 0.45 : 0.35) * dc;
    o.frequency.setValueAtTime(base * (k === 'b808' ? 2 : k === 'kick' ? 3.2 : 1.6), when);
    o.frequency.exponentialRampToValueAtTime(base, when + (k === 'b808' ? 0.06 : 0.05));
    const sh = k === 'b808' ? shaper(ac, colorCurve(0.3 + tone * 0.6, 0)) : null;
    let c = o;
    if (sh) {
      o.connect(sh);
      c = sh;
    }
    c.connect(g);
    env(g, 0.002, l, L);
    end = l;
    if (k === 'kick') {
      const cl = nz(),
        cf = BQ(ac, 'highpass', 2500 + tone * 4000, 0.7),
        cg = G(ac, 0);
      cl.connect(cf);
      cf.connect(cg);
      cg.connect(g);
      cg.gain.setValueAtTime(0.5 * tone + 0.1, when);
      cg.gain.exponentialRampToValueAtTime(0.001, when + 0.012);
    }
  } else if (k === 'snare' || k === 'clap' || k === 'snap' || k === 'rim') {
    const n = nz(),
      f = BQ(
        ac,
        k === 'rim' ? 'bandpass' : 'highpass',
        k === 'snare'
          ? 1200 + tone * 2000
          : k === 'clap'
            ? 900 + tone * 900
            : k === 'rim'
              ? 1700 * tn
              : 2000 + tone * 3000,
        k === 'clap' ? 1.2 : 0.8,
      ),
      ng = G(ac, 0);
    n.connect(f);
    f.connect(ng);
    ng.connect(g);
    g.gain.value = L;
    if (k === 'clap') {
      [0, 0.011, 0.022].forEach(t => {
        ng.gain.setValueAtTime(0.9, when + t);
        ng.gain.exponentialRampToValueAtTime(0.05, when + t + 0.01);
      });
      ng.gain.setValueAtTime(0.8, when + 0.033);
      ng.gain.exponentialRampToValueAtTime(0.001, when + 0.033 + 0.25 * dc);
      end = 0.3 * dc;
    } else {
      const l = (k === 'snare' ? 0.22 : k === 'rim' ? 0.03 : 0.08) * dc;
      ng.gain.setValueAtTime(k === 'rim' ? 0.4 : 0.9, when);
      ng.gain.exponentialRampToValueAtTime(0.001, when + l);
      end = l;
    }
    if (k === 'snare' || k === 'rim') {
      const o = os('triangle', (k === 'rim' ? 800 : 185) * tn),
        og = G(ac, 0);
      o.connect(og);
      og.connect(g);
      og.gain.setValueAtTime(k === 'rim' ? 0.6 : 0.7, when);
      og.gain.exponentialRampToValueAtTime(0.001, when + (k === 'rim' ? 0.03 : 0.1) * dc);
    }
  } else if (k === 'hat' || k === 'ohat' || k === 'crash' || k === 'ride' || k === 'shk') {
    const mix = G(ac, 0.15);
    [2, 3, 4.16, 5.43, 6.79, 8.21].forEach(r => {
      const o = os('square', 40 * r * tn * (k === 'ride' ? 1.3 : 1));
      o.connect(mix);
    });
    const n = nz(),
      ng = G(ac, k === 'shk' ? 1 : 0.5);
    n.connect(ng);
    const hp = BQ(ac, 'highpass', k === 'shk' ? 5000 : 7000 + tone * 3000, 0.7),
      bp = BQ(ac, 'bandpass', 10000, 0.6);
    (k === 'shk' ? ng : mix).connect(hp);
    if (k !== 'shk') ng.connect(hp);
    hp.connect(bp);
    bp.connect(g);
    const l = { hat: 0.06, ohat: 0.4, crash: 1.6, ride: 1.1, shk: 0.09 }[k] * dc;
    env(g, k === 'shk' ? 0.01 : 0.001, l, L * (k === 'crash' ? 0.8 : 1));
    end = l;
  } else if (k === 'bell') {
    const mix = G(ac, 0.5);
    [540, 800].forEach(f => {
      const o = os('square', f * tn);
      o.connect(mix);
    });
    const bp = BQ(ac, 'bandpass', 2600, 1.5);
    mix.connect(bp);
    bp.connect(g);
    env(g, 0.001, 0.35 * dc, L);
    end = 0.35 * dc;
  } else {
    const o = os('sawtooth', 2000 * tn),
      f = BQ(ac, 'lowpass', 3000 + tone * 6000, 4);
    o.frequency.setValueAtTime(3000 * tn, when);
    o.frequency.exponentialRampToValueAtTime(60, when + 0.15 * dc);
    o.connect(f);
    f.connect(g);
    env(g, 0.001, 0.18 * dc, L * 0.6);
    end = 0.18 * dc;
  }
  srcs.forEach(s => {
    s.start(when);
    s.stop(when + end + 0.1);
  });
  return {
    stop() {
      srcs.forEach(s => {
        try {
          s.stop();
        } catch (_) {}
      });
    },
    end: when + end + 0.1,
  };
}
const RITMI = {
  Pop: { 0: [0, 8], 1: [4, 12], 3: [0, 2, 4, 6, 8, 10, 12, 14] },
  'Hip hop': { 0: [0, 7, 10], 1: [4, 12], 3: [0, 2, 4, 6, 8, 10, 12, 14], 2: [12] },
  Trap: { 13: [0, 10], 1: [8], 3: [0, 2, 3, 4, 6, 8, 10, 11, 12, 13, 14, 15] },
  House: { 0: [0, 4, 8, 12], 2: [4, 12], 4: [2, 6, 10, 14], 3: [0, 4, 8, 12] },
  Rock: { 0: [0, 6, 8], 1: [4, 12], 11: [0, 2, 4, 6, 8, 10, 12, 14] },
  'Trap con rullate': { 13: [0, 7, 10], 1: [8], 3: [0, 2, 4, [6, 2], 8, 10, [11, 3], 12, [14, 4]], 4: [15] },
  Drill: { 13: [0, 6, 11], 1: [6, 14], 3: [0, [3, 2], 4, 7, 8, [10, 3], 12, [15, 2]], 8: [13] },
  Funk: { 0: [0, 3, 10], 1: [4, 12], 3: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 8: [7, 15] },
  Disco: { 0: [0, 4, 8, 12], 1: [4, 12], 4: [2, 6, 10, 14], 3: [0, 4, 8, 12] },
  'Reggae (one drop)': { 0: [8], 8: [8], 3: [0, 2, 4, 6, 8, 10, 12, 14] },
  Reggaeton: { 0: [0, 4, 8, 12], 1: [3, 6, 11, 14], 3: [0, 2, 4, 6, 8, 10, 12, 14] },
  'Bossa nova': { 0: [0, 3, 4, 8, 11, 12], 8: [0, 3, 6, 10, 13], 12: [0, 2, 4, 6, 8, 10, 12, 14] },
  'Drum & Bass': { 0: [0, 10], 1: [4, 12], 3: [0, 2, 4, 6, 8, 10, 12, 14] },
  'Shuffle / Blues': { 0: [0, 8], 1: [4, 12], 3: [0, 3, 4, 7, 8, 11, 12, 15] },
  'Jazz (ride)': { 0: [0], 11: [0, 4, 7, 8, 12, 15], 3: [4, 12] },
  Techno: { 0: [0, 4, 8, 12], 2: [4, 12], 4: [2, 6, 10, 14], 3: [1, 3, 5, 7, 9, 11, 13, 15] },
  Ballata: { 0: [0, 10], 1: [8], 3: [0, 4, 8, 12] },
  'Rock ¾ valzer': { 0: [0], 1: [4, 8], 3: [0, 4, 8] },
  Afrobeats: {
    0: [0, 3, 8, 11],
    2: [4, 12],
    8: [3, 6, 10, 13],
    12: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  },
  Amapiano: {
    0: [0, 4, 8, 12],
    2: [4, 12],
    12: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    8: [3, 7, 10, 14],
    13: [3, 6, 10],
  },
  Dancehall: { 0: [0, 3, 8, 11], 1: [4, 12], 3: [0, 2, 4, 6, 8, 10, 12, 14], 8: [3, 7, 14] },
  'Baile Funk': { 0: [0, 6, 10], 1: [3, 8, 12], 2: [8], 3: [0, 4, 8, 12] },
  'Jersey Club': { 0: [0, 4, 8, 10, 12], 2: [4, 12], 3: [0, 2, 4, 6, 8, 10, 12, 14] },
  'Metal (doppia cassa)': { 0: [0, 2, 4, 6, 8, 10, 12, 14], 1: [4, 12], 10: [0, 8], 11: [0, 4, 8, 12] },
  Trance: { 0: [0, 4, 8, 12], 2: [4, 12], 4: [2, 6, 10, 14], 3: [1, 3, 5, 7, 9, 11, 13, 15] },
  'Dubstep (half-time)': { 0: [0, 10], 1: [8], 2: [8], 3: [0, 2, 4, 6, 8, 10, 12, 14] },
  'Deep House': { 0: [0, 4, 8, 12], 2: [4, 12], 4: [2, 6, 10, 14], 8: [3, 11] },
  'Afro House': {
    0: [0, 4, 8, 12],
    2: [4, 12],
    12: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    5: [3, 10],
    6: [6, 13],
    7: [14],
  },
  Afrotrap: { 0: [0, 3, 6, 10], 2: [4, 12], 8: [0, 3, 6, 10, 12], 3: [0, 2, 4, 6, 8, 10, 12, 14] },
  'Afro Tech': { 0: [0, 4, 8, 12], 2: [4, 12], 4: [2, 6, 10, 14], 8: [3, 6, 10, 13], 5: [14] },
};
INST.tamburo = {
  n: 'Drum Machine',
  s: 'Drum machine a 16 pad con sequencer',
  sk: 'ta',
  w: 760,
  def: () => ({
    pads: PADS.map(([name, kind]) => ({ name, kind, tune: 0, dec: 1, tone: 0.5, lvl: 0.8, pan: 0 })),
    pat: PADS.map((_, k) =>
      Array(16)
        .fill(0)
        .map((_, s) =>
          (({ 0: [0, 8], 1: [4, 12], 3: [0, 2, 4, 6, 8, 10, 12, 14] })[k] || []).includes(s) ? 1 : 0,
        ),
    ),
    sw: 0,
    vol: 0.8,
    sel: 0,
    bars: 4,
  }),
  mk(ac, p, dest) {
    const vol = G(ac);
    vol.connect(dest);
    return {
      note: (w, n, v) => {
        const pd = p.pads[n - 36];
        return pd ? drumHit(ac, vol, pd, w, v) : { stop() {}, end: 0 };
      },
      set(p2) {
        p = p2;
        ST(vol.gain, p.vol, ac);
      },
      on(n, v) {
        const pd = p.pads[n - 36];
        if (pd) drumHit(ac, vol, pd, ac.currentTime + 0.003, v);
      },
      off() {},
      all() {},
    };
  },
  ui(p, ap, i) {
    const col = '#ff8c42',
      grid = el('div', 'pads'),
      hit = k => {
        ensure().then(() => E?.tr[i]?.inst?.on(36 + k, 0.9));
      };
    p.pads.forEach((pd, k) => {
      const b = el('button', 'pad');
      b.append(el('b', null, pd.name), el('span', null, NOTE(36 + k)));
      b.onpointerdown = () => {
        p.sel = k;
        hit(k);
        padUI();
        refresh();
      };
      reg(b, () => b.classList.toggle('on', p.sel === k));
      grid.append(b);
    });
    const pp = el('div', 'padp'),
      padUI = () => {
        const pd = p.pads[p.sel],
          f = el('input');
        f.type = 'file';
        f.accept = 'audio/*';
        f.className = 'hide';
        f.onchange = async () => {
          const fl = f.files[0];
          if (!fl) return;
          await ensure();
          try {
            pd._buf = await ctx.decodeAudioData(await fl.arrayBuffer());
            pd.name = fl.name.replace(/\.[^.]+$/, '').slice(0, 14);
            w0.rebuild();
            refresh();
          } catch (_) {
            status('File non leggibile.', 'err');
          }
        };
        const lb = el('button', null, 'Carica campione…');
        lb.onclick = () => f.click();
        const sy = el('button', null, 'Suono sintetico');
        sy.onclick = () => {
          pd._buf = null;
          pd.name = PADS[p.sel][0];
          w0.rebuild();
          refresh();
        };
        pp.replaceChildren(
          el('div', 'pgt', 'Pad ' + (p.sel + 1) + ' · ' + pd.name),
          kr(
            [
              { k: 'tune', l: 'Intonazione', min: -12, max: 12, bi: 1, f: st },
              { k: 'dec', l: 'Durata', min: 0.2, max: 3, log: 1, f: v => '×' + v.toFixed(2) },
              { k: 'tone', l: 'Tono', min: 0, max: 1, f: pct },
              { k: 'lvl', l: 'Livello', min: 0, max: 1, f: pct },
              { k: 'pan', l: 'Pan', min: -1, max: 1, bi: 1, f: panF },
            ].map(d => ({ ...d, c: col })),
            pd,
            () => {},
            'gr',
            's',
          ),
          row(lb, sy, f),
        );
      };
    const seq = el('div', 'seq');
    p.pads.forEach((pd, k) => {
      const r = el('div', 'sr');
      const lab = el('span', null, pd.name);
      lab.onclick = () => {
        p.sel = k;
        padUI();
        refresh();
      };
      r.append(lab);
      for (let s = 0; s < 16; s++) {
        const c = el('button', 'st' + (s % 4 === 0 ? ' b' : ''));
        c.setAttribute('aria-label', pd.name + ' passo ' + (s + 1));
        c.onclick = () => {
          p.pat[k][s] = p._rm ? (p.pat[k][s] + 1) % 5 : p.pat[k][s] ? 0 : 1;
          if (p.pat[k][s]) hit(k);
          refresh();
        };
        reg(c, () => {
          c.classList.toggle('on', !!p.pat[k][s]);
          c.textContent = p.pat[k][s] > 1 ? p.pat[k][s] + '×' : '';
        });
        r.append(c);
      }
      seq.append(r);
    });
    const mkR = el('button', 'acc', 'Crea regione nella traccia');
    mkR.onclick = () => patternRegion(i);
    const clr = el('button', null, 'Svuota'),
      rmB = tgl(
        'Rullate',
        () => p._rm,
        v => {
          p._rm = v;
          status(
            v
              ? 'Rullate: ogni clic su un passo aggiunge un colpo (1, 2, 3, 4 colpi, poi vuoto).'
              : 'Rullate spente.',
            'ok',
          );
        },
      );
    rmB.title = 'Charleston a raffica: più colpi nello stesso passo';
    clr.onclick = () => {
      p.pat.forEach(r => r.fill(0));
      refresh();
    };
    const top = el('div', 'dm');
    const left = el('div');
    left.append(grid, pp);
    top.append(left, seq);
    padUI();
    const w0 = { rebuild: () => wins['inst' + i]?.rebuild() };
    return [
      top,
      row(
        el('span', 'plab', 'Ritmo'),
        pick(
          [['', 'scegli…'], ...Object.keys(RITMI).map(k => [k, k])],
          () => '',
          v => {
            if (!v) return;
            p.pat.forEach(r => r.fill(0));
            Object.entries(RITMI[v]).forEach(([k, ss]) =>
              ss.forEach(s => {
                const [a, c] = Array.isArray(s) ? s : [s, 1];
                p.pat[k][a] = c;
              }),
            );
            refresh();
          },
          'Ritmo pronto',
        ),
        clr,
        rmB,
        knob({ k: 'sw', l: 'Swing', min: 0, max: 0.6, f: pct, c: col, sz: 's' }, p, () => {}),
        knob({ k: 'vol', l: 'Volume', min: 0, max: 1, f: pct, c: col, sz: 's' }, p, ap),
        el('span', 'sp'),
        pick(
          [
            [1, '1 battuta'],
            [2, '2 battute'],
            [4, '4 battute'],
            [8, '8 battute'],
          ],
          () => p.bars,
          v => (p.bars = +v),
          'Lunghezza regione',
        ),
        mkR,
      ),
    ];
  },
};
function patternRegion(i) {
  const t = tracks[i],
    p = t.inst,
    b = beat(),
    notes = [];
  for (let bar = 0; bar < p.bars; bar++)
    for (let s = 0; s < 16; s++)
      p.pat.forEach((r, k) => {
        if (r[s]) {
          const c = r[s],
            ts = ((bar * 16 + s) * b) / 4 + (s % 2 ? (p.sw * b) / 4 : 0);
          for (let j = 0; j < c; j++)
            notes.push({
              t: ts + (j * b) / 4 / c,
              d: b / 4 / c,
              n: 36 + k,
              v: c > 1 ? 0.55 + (0.4 * (j + 1)) / c : 0.9,
            });
        }
      });
  const r = { start: snapT(pos), len: p.bars * b * 4, notes, name: 'Ritmo ' + (t.regions.length + 1) };
  t.regions.push(r);
  selR = r;
  sel = i;
  renderAll();
  status('Regione creata alla posizione della testina.', 'ok');
}
