/* ===== Leviathan: lo strumento per creare suoni da zero =====
   Due onde per oscillatore, da scegliere, disegnare o ricavare da un suono; una sorgente audio
   (colpo, ciclo o nuvola di grani); filtro; due inviluppi, due LFO disegnabili e quattro macro
   collegabili a quasi tutto; effetti che restano dentro il suono. */
const LVN = 512,
  LVH = 256;
/* onde di partenza: ampiezza di ogni armonica */
const LVW = {
  seno: ['Seno', h => (h === 1 ? 1 : 0)],
  triangolo: ['Triangolo', h => (h % 2 ? (((h - 1) / 2) % 2 ? -1 : 1) / (h * h) : 0)],
  sega: ['Dente di sega', h => 1 / h],
  quadra: ['Quadra', h => (h % 2 ? 1 / h : 0)],
  impulso: ['Impulso stretto', h => Math.sin(h * Math.PI * 0.12) / h],
  organo: ['Organo', h => ({ 1: 1, 2: 0.8, 3: 0.5, 4: 0.6, 6: 0.3, 8: 0.4 })[h] || 0],
  vetro: ['Vetro', h => ({ 1: 1, 4: 0.5, 7: 0.35, 11: 0.25, 16: 0.12 })[h] || 0],
  voceA: ['Voce A', h => WTF.vocale(h, 0)],
  voceI: ['Voce I', h => WTF.vocale(h, 0.5)],
  voceU: ['Voce U', h => WTF.vocale(h, 1)],
  metallo: ['Metallo', h => WTF.metallo(h, 0.5)],
  digitale: ['Digitale', h => WTF.digitale(h, 0.15)],
  ruggito: ['Ruggito', h => WTF.ruggito(h, 0.3)],
};
const LV_LFO = {
  seno: ['Seno', x => Math.sin(2 * Math.PI * x)],
  triangolo: ['Triangolo', x => 1 - 4 * Math.abs(((x + 0.25) % 1) - 0.5)],
  sale: ['Sale', x => 2 * x - 1],
  scende: ['Scende', x => 1 - 2 * x],
  quadra: ['Acceso e spento', x => (x < 0.5 ? 1 : -1)],
  caso: ['A caso', x => ((hash1(Math.floor(x * 16) + 77) % 2000) / 1000 - 1) * 1],
};
const LV_SRC = [
  ['', '—'],
  ['e2', 'Inviluppo 2'],
  ['l1', 'LFO 1'],
  ['l2', 'LFO 2'],
  ['m1', 'Macro 1'],
  ['m2', 'Macro 2'],
  ['m3', 'Macro 3'],
  ['m4', 'Macro 4'],
  ['vel', 'Forza del tasto'],
  ['key', 'Altezza della nota'],
  ['rnd', 'A caso, per nota'],
];
const LV_DST = [
  ['', '—'],
  ['cut', 'Taglio del filtro'],
  ['res', 'Risonanza'],
  ['pitch', 'Nota (tutto)'],
  ['pitA', 'Nota oscillatore 1'],
  ['pitB', 'Nota oscillatore 2'],
  ['posA', 'Forma oscillatore 1'],
  ['posB', 'Forma oscillatore 2'],
  ['lvA', 'Livello oscillatore 1'],
  ['lvB', 'Livello oscillatore 2'],
  ['lvS', 'Livello suono caricato'],
  ['lvN', 'Livello rumore'],
  ['fm', 'FM'],
  ['amp', 'Volume'],
  ['pan', 'Sinistra e destra'],
  ['lf1', 'Velocità LFO 1'],
  ['lf2', 'Velocità LFO 2'],
];
const LV_FLT = [
  ['lp24', 'Passa basso 24 dB'],
  ['lp12', 'Passa basso 12 dB'],
  ['hp', 'Passa alto'],
  ['bp', 'Passa banda'],
  ['notch', 'Taglia banda'],
  ['voce', 'Vocale'],
];
const LV_DIV = [
  ['8', '2 battute'],
  ['4', '1 battuta'],
  ['2', '1/2'],
  ['1', '1/4'],
  ['0.75', '1/8 col punto'],
  ['0.5', '1/8'],
  ['0.3333', '1/8 terzina'],
  ['0.25', '1/16'],
  ['0.1667', '1/16 terzina'],
  ['0.125', '1/32'],
];
const lvO = x => ({
  on: 1,
  a: { k: 'sega' },
  b: { k: 'quadra' },
  pos: 0,
  oct: 0,
  semi: 0,
  fine: 0,
  uni: 1,
  det: 12,
  spr: 0.7,
  lvl: 0.7,
  ...x,
});
const lvL = x => ({ sh: 'seno', sync: 1, rate: 2, div: 1, once: 0, song: 0, ...x });
const lvDef = () => ({
  o: [lvO(), lvO({ on: 0, a: { k: 'quadra' }, b: { k: 'seno' }, lvl: 0.5 })],
  fm: 0,
  am: 0,
  sub: 0,
  noise: 0,
  smp: { on: 0, modo: 'nuvola', pos: 0.2, gr: 0.12, sp: 0.15, st: 0, key: 1, lvl: 0.7 },
  _smp: null,
  smpN: '',
  flt: { on: 1, type: 'lp24', cut: 3000, res: 2, drive: 0, kt: 0.3 },
  e1: { a: 0.005, d: 0.4, s: 0.8, r: 0.25 },
  e2: { a: 0.005, d: 0.4, s: 0.2, r: 0.3 },
  l: [lvL(), lvL({ sh: 'triangolo', sync: 0, rate: 0.3 })],
  mat: [{ s: 'e2', d: 'cut', a: 0.25 }],
  mac: [0, 0, 0, 0],
  macN: ['Macro 1', 'Macro 2', 'Macro 3', 'Macro 4'],
  glide: 0,
  solo: 0,
  vol: 0.7,
  fx: { dist: 0, cho: 0, eco: 0, ecoT: 0.75, ecoF: 0.35, spa: 0, spaL: 2 },
  arp: ARP0(),
});
const LVLIM = {
  top: { fm: [0, 1], am: [0, 1], sub: [0, 1], noise: [0, 1], glide: [0, 0.6], vol: [0, 2], solo: [0, 1] },
  o: {
    on: [0, 1],
    pos: [0, 1],
    oct: [-3, 3],
    semi: [-12, 12],
    fine: [-100, 100],
    uni: [1, 7],
    det: [0, 100],
    spr: [0, 1],
    lvl: [0, 1],
  },
  smp: { on: [0, 1], pos: [0, 1], gr: [0.02, 0.5], sp: [0, 1], st: [-24, 24], key: [0, 1], lvl: [0, 1] },
  flt: { on: [0, 1], cut: [30, 18000], res: [0.1, 20], drive: [0, 1], kt: [0, 1] },
  e: { a: [0.001, 8], d: [0.01, 8], s: [0, 1], r: [0.01, 8] },
  l: { sync: [0, 1], rate: [0.02, 30], div: [0.125, 8], once: [0, 1], song: [0, 1] },
  fx: { dist: [0, 1], cho: [0, 1], eco: [0, 1], ecoT: [0.125, 2], ecoF: [0, 0.9], spa: [0, 1], spaL: [0.3, 6] },
};
/* un file può contenere di tutto: qui ogni valore torna nei limiti, prima di arrivare all'audio */
const lvPunti = (d, n) =>
  Array.isArray(d) && d.length === n && d.every(isNum) ? d.map(x => clamp(x, -1, 1)) : null;
function lvOnda(w, d) {
  const p = lvPunti(w?.d, LVN);
  return p ? { d: p } : { k: Object.hasOwn(LVW, w?.k) ? w.k : d };
}
function lvFix(p) {
  const D = lvDef(),
    lim = (o, L, d, resta = []) => {
      const r = isObj(o) ? o : {};
      Object.keys(r).forEach(k => Object.hasOwn(L, k) || resta.includes(k) || delete r[k]);
      Object.keys(L).forEach(k => (r[k] = numIn(r[k], L[k], d[k])));
      return r;
    };
  Object.keys(LVLIM.top).forEach(k => (p[k] = numIn(p[k], LVLIM.top[k], D[k])));
  p.o = [0, 1].map(i => {
    const o = lim(p.o?.[i], LVLIM.o, D.o[i], ['a', 'b']);
    o.uni = Math.round(o.uni);
    o.a = lvOnda(o.a, D.o[i].a.k);
    o.b = lvOnda(o.b, D.o[i].b.k);
    return o;
  });
  p.smp = lim(p.smp, LVLIM.smp, D.smp, ['modo']);
  if (!['colpo', 'ciclo', 'nuvola'].includes(p.smp.modo)) p.smp.modo = 'nuvola';
  if (!(p._smp instanceof AudioBuffer)) p._smp = null;
  p.smpN = typeof p.smpN === 'string' ? p.smpN.slice(0, 60) : '';
  p.flt = lim(p.flt, LVLIM.flt, D.flt, ['type']);
  if (!LV_FLT.some(x => x[0] === p.flt.type)) p.flt.type = 'lp24';
  p.e1 = lim(p.e1, LVLIM.e, D.e1);
  p.e2 = lim(p.e2, LVLIM.e, D.e2);
  p.l = [0, 1].map(i => {
    const l = lim(p.l?.[i], LVLIM.l, D.l[i], ['sh', 'd']),
      d = lvPunti(l.d, 128);
    if (d) l.d = d;
    else delete l.d;
    if (!Object.hasOwn(LV_LFO, l.sh) && !(l.sh === 'mia' && d)) l.sh = 'seno';
    return l;
  });
  p.mat = (Array.isArray(p.mat) ? p.mat : [])
    .filter(isObj)
    .slice(0, 12)
    .map(m => ({
      s: LV_SRC.some(x => x[0] === m.s) ? m.s : '',
      d: LV_DST.some(x => x[0] === m.d) ? m.d : '',
      a: numIn(m.a, [-1, 1], 0),
    }));
  p.mac = [0, 1, 2, 3].map(i => numIn(p.mac?.[i], [0, 1], 0));
  p.macN = [0, 1, 2, 3].map(i =>
    typeof p.macN?.[i] === 'string' && p.macN[i] ? p.macN[i].slice(0, 24) : D.macN[i],
  );
  p.fx = lim(p.fx, LVLIM.fx, D.fx);
  const A = isObj(p.arp) ? p.arp : ARP0();
  p.arp = {
    on: A.on ? 1 : 0,
    mode: ['su', 'giù', 'su-giù', 'casuale', 'accordo'].includes(A.mode) ? A.mode : 'su',
    rate: numIn(A.rate, [0.125, 1], 0.25),
    oct: Math.round(numIn(A.oct, [1, 3], 1)),
    gate: numIn(A.gate, [0.1, 1], 0.7),
  };
  return p;
}

/* ---------- onde ---------- */
const LV_COS = Float64Array.from({ length: LVN }, (_, i) => Math.cos((2 * Math.PI * i) / LVN)),
  lvCache = new WeakMap(),
  lvK = new Map();
let lvId = 0;
/* armoniche, disegno e numero di un'onda; il volume è portato a 1 così due onde si mescolano alla pari */
function lvDati(w) {
  const c = w.d ? lvCache.get(w.d) : lvK.get(w.k);
  if (c) return c;
  const re = new Float32Array(LVH),
    im = new Float32Array(LVH),
    y = new Float32Array(LVN);
  if (w.d)
    for (let h = 1; h < LVH; h++) {
      let a = 0,
        b = 0;
      for (let i = 0; i < LVN; i++) {
        a += w.d[i] * LV_COS[(h * i) % LVN];
        b += w.d[i] * LV_COS[(h * i + LVN - LVN / 4) % LVN];
      }
      re[h] = (a * 2) / LVN;
      im[h] = (b * 2) / LVN;
    }
  else for (let h = 1; h < LVH; h++) im[h] = LVW[w.k][1](h);
  let pk = 0;
  for (let i = 0; i < LVN; i++) {
    let s = 0;
    for (let h = 1; h < LVH; h++)
      if (re[h] || im[h])
        s += re[h] * LV_COS[(h * i) % LVN] + im[h] * LV_COS[(h * i + LVN - LVN / 4) % LVN];
    y[i] = s;
    pk = Math.max(pk, Math.abs(s));
  }
  const k = pk > 1e-6 ? 1 / pk : 0;
  [re, im, y].forEach(v => v.forEach((x, i) => (v[i] = x * k)));
  const o = { re, im, y, id: ++lvId };
  if (w.d) lvCache.set(w.d, o);
  else lvK.set(w.k, o);
  return o;
}
/* onda pronta per l'oscillatore; ogni PeriodicWave pesa circa mezzo mega, quindi se ne tengono 40 */
function lvWave(ac, a, b, pos) {
  const q = Math.round(clamp(pos) * 24) / 24,
    A = lvDati(a),
    B = q > 0 ? lvDati(b) : A,
    C = ac._lvw || (ac._lvw = new Map()),
    key = q === 0 ? A.id + '' : q === 1 ? B.id + '' : A.id + '|' + B.id + '|' + q;
  let w = C.get(key);
  if (w) {
    C.delete(key);
    C.set(key, w);
    return w;
  }
  const mix = k => A[k].map((x, i) => x * (1 - q) + B[k][i] * q);
  w = ac.createPeriodicWave(mix('re'), mix('im'));
  C.set(key, w);
  if (C.size > 40) C.delete(C.keys().next().value);
  return w;
}
/* un ciclo d'onda ricavato da un suono: si cerca la nota nel punto più forte e se ne misurano le armoniche */
function lvDaSuono(buf) {
  const sr = buf.sampleRate,
    x = mono16(buf),
    N = Math.min(x.length, Math.round(sr * 0.18));
  let best = 0,
    at = 0;
  for (let i = 0; i + N <= x.length; i += Math.max(1, N >> 2)) {
    let e = 0;
    for (let j = i; j < i + N; j += 4) e += x[j] * x[j];
    if (e > best) {
      best = e;
      at = i;
    }
  }
  if (N < 256 || best < 1e-7) return null;
  const w = x.subarray(at, at + N),
    lo = Math.floor(sr / 1000),
    hi = Math.min(Math.floor(sr / 40), N >> 1),
    M = N - hi,
    ac = new Float64Array(hi + 2);
  let mx = 0;
  for (let l = lo; l <= hi; l++) {
    let s = 0,
      e0 = 0,
      e1 = 0;
    for (let i = 0; i < M; i += 2) {
      s += w[i] * w[i + l];
      e0 += w[i] * w[i];
      e1 += w[i + l] * w[i + l];
    }
    ac[l] = s / Math.sqrt(e0 * e1 + 1e-12);
    mx = Math.max(mx, ac[l]);
  }
  /* il primo picco quasi alto come il massimo è la nota vera, non un suo multiplo */
  let L = lo;
  for (let l = lo + 1; l < hi; l++)
    if (ac[l] > mx * 0.92 && ac[l] >= ac[l - 1] && ac[l] >= ac[l + 1]) {
      L = l;
      break;
    }
  const den = ac[L - 1] - 2 * ac[L] + ac[L + 1],
    T = L + (Math.abs(den) > 1e-9 ? clamp((0.5 * (ac[L - 1] - ac[L + 1])) / den, -0.5, 0.5) : 0),
    P = Math.max(1, Math.min(8, Math.floor(N / T))),
    len = Math.floor(P * T),
    H = Math.min(120, Math.floor(T / 2) - 1),
    d = new Array(LVN).fill(0);
  for (let h = 1; h <= H; h++) {
    let a = 0,
      b = 0;
    for (let i = 0; i < len; i++) {
      const v = w[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / len)),
        f = (2 * Math.PI * h * i) / T;
      a += v * Math.cos(f);
      b += v * Math.sin(f);
    }
    for (let i = 0; i < LVN; i++)
      d[i] += a * LV_COS[(h * i) % LVN] + b * LV_COS[(h * i + LVN - LVN / 4) % LVN];
  }
  const pk = Math.max(...d.map(Math.abs));
  return pk > 0 ? { d: d.map(v => +(v / pk).toFixed(3)), nota: sr / T, chiara: mx } : null;
}
function mono16(b) {
  const a = b.getChannelData(0);
  if (b.numberOfChannels < 2) return a;
  const c = b.getChannelData(1),
    o = new Float32Array(a.length);
  for (let i = 0; i < o.length; i++) o[i] = (a[i] + c[i]) / 2;
  return o;
}
/* nuvola di grani: quattro secondi che girano senza giunta, uguali a ogni ascolto e nell'esportazione */
const lvNuvole = new WeakMap();
function lvCloud(buf, S) {
  const key = [S.pos, S.gr, S.sp].map(x => x.toFixed(3)).join();
  let C = lvNuvole.get(buf);
  if (!C) lvNuvole.set(buf, (C = new Map()));
  if (C.has(key)) return C.get(key);
  const sr = buf.sampleRate,
    N = sr * 4,
    g = Math.min(buf.length, Math.max(64, Math.round(S.gr * sr))),
    K = Math.ceil((N / g) * 5),
    o = new AudioBuffer({ numberOfChannels: 2, length: N, sampleRate: sr }),
    w = Float32Array.from({ length: g }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / g));
  let sd = 12345;
  const rnd = () => (hash1(sd++) % 1e6) / 1e6;
  let e = 0;
  for (let c = 0; c < 2; c++) {
    const x = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)),
      y = o.getChannelData(c),
      M = Math.max(0, x.length - g);
    for (let k = 0; k < K; k++) {
      const at = Math.floor(((k + rnd()) / K) * N),
        da = Math.floor(clamp(S.pos + (rnd() * 2 - 1) * S.sp * 0.5) * M);
      for (let i = 0; i < g; i++) y[(at + i) % N] += x[da + i] * w[i];
    }
    for (let i = 0; i < N; i++) e += y[i] * y[i];
  }
  const k = e > 1e-9 ? 0.25 / Math.sqrt(e / (2 * N)) : 0;
  for (let c = 0; c < 2; c++) {
    const y = o.getChannelData(c);
    for (let i = 0; i < N; i++) y[i] = Math.tanh(y[i] * k);
  }
  if (C.size >= 3) C.delete(C.keys().next().value);
  C.set(key, o);
  return o;
}
const lvForma = (l, x) =>
  l.sh === 'mia' && l.d
    ? l.d[Math.floor(x * 128) % 128] * (1 - ((x * 128) % 1)) +
      l.d[(Math.floor(x * 128) + 1) % 128] * ((x * 128) % 1)
    : LV_LFO[l.sh === 'mia' ? 'seno' : l.sh][1](x);
function lvLfoBuf(ac, l) {
  const C = ac._lvl || (ac._lvl = new Map()),
    key = l.sh === 'mia' ? l.d : l.sh;
  let b = C.get(key);
  if (!b) {
    b = ac.createBuffer(1, 2048, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < 2048; i++) d[i] = lvForma(l, i / 2048);
    C.set(key, b);
    if (C.size > 24) C.delete(C.keys().next().value);
  }
  return b;
}
const lvHz = l => (l.sync ? 1 / (l.div * beat()) : l.rate);
/* riverbero dello strumento: rumore che si spegne, più scuro verso la fine */
function lvIR(ac, len) {
  const C = ac._lvr || (ac._lvr = new Map()),
    L = Math.round(len * 4) / 4 || 0.25;
  if (C.has(L)) return C.get(L);
  const sr = ac.sampleRate,
    n = Math.ceil(L * sr),
    b = ac.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let y = 0,
      s = 991 + c * 7919;
    for (let i = 0; i < n; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      const t = i / n;
      y += (s / 2147483648 - y) * (0.75 - 0.6 * t);
      d[i] = y * Math.exp(-6.9 * t) * Math.min(1, i / (sr * 0.004));
    }
  }
  if (C.size >= 6) C.delete(C.keys().next().value);
  C.set(L, b);
  return b;
}

/* ---------- una nota ---------- */
const lvAmt = (d, a) => (/^pit/.test(d) ? a * Math.abs(a) : a);
/* se cambia questa firma la nota tenuta va fatta ripartire; il resto si aggiorna mentre suona */
const lvKey = P =>
  JSON.stringify([
    P.o.map(o => [!!o.on, o.uni]),
    P.fm > 0,
    P.am > 0,
    P.sub > 0,
    P.noise > 0,
    P.smp.on && P._smp ? P.smp.modo : 0,
    P.flt.on ? P.flt.type : 0,
    P.flt.drive > 0.01,
    P.mat.map(m => (m.s && m.d ? [m.s, m.d] : 0)),
    P.l.map(l => [l.sh, l.once, l.song]),
  ]);
function lvVoice(ac, P, out, n, v, when, dur, from) {
  const I = out._lv,
    src = [],
    dst = {},
    rows = [],
    stacca = [],
    add = (d, p, k) => p && (dst[d] || (dst[d] = [])).push([p, k]),
    usa = d => P.mat.some(m => m.s && m.d === d),
    avvia = (s, at = when, off) => {
      src.push([s, at, off]);
      return s;
    },
    cs = x => {
      const c = ac.createConstantSource();
      c.offset.value = x;
      return avvia(c);
    },
    mix = G(ac, 1),
    up = [],
    freq = (o, k = n) => m2f(k + o.oct * 12 + o.semi) * Math.pow(2, o.fine / 1200),
    serveB = P.fm > 0 || P.am > 0 || usa('fm');
  /* oscillatori */
  const osc = P.o.map((o, i) => {
    if (!o.on && !(i && serveB)) return null;
    const L = i ? 'B' : 'A',
      mov = usa('pos' + L),
      f = freq(o),
      U = o.uni,
      bus = G(ac, 1 / Math.sqrt(U)),
      og = G(ac, o.on ? o.lvl : 0),
      osc = [],
      mk = (w, u, dove) => {
        const s = ac.createOscillator(),
          x = U > 1 ? (u / (U - 1)) * 2 - 1 : 0;
        s.setPeriodicWave(w);
        s.detune.value = x * o.det;
        if (from != null && P.glide > 0) {
          s.frequency.setValueAtTime(freq(o, from), when);
          s.frequency.exponentialRampToValueAtTime(f, when + P.glide);
        } else s.frequency.value = f;
        if (U > 1 && o.spr > 0) {
          const pn = ac.createStereoPanner();
          pn.pan.value = x * o.spr;
          s.connect(pn);
          pn.connect(dove);
        } else s.connect(dove);
        add('pitch', s.detune, 2400);
        add('pit' + L, s.detune, 2400);
        osc.push([s, x]);
        /* le voci dell'unisono partono sfasate, altrimenti l'attacco sembra un raggio laser */
        avvia(s, when + (U > 1 ? ((u * 0.618) % 1) / f : 0));
      };
    if (mov) {
      const ga = G(ac, 0),
        gb = G(ac, 0),
        pc = cs(o.pos),
        sa = ac.createWaveShaper(),
        sb = ac.createWaveShaper();
      sa.curve = new Float32Array([1, 1, 0]);
      sb.curve = new Float32Array([0, 0, 1]);
      pc.connect(sa).connect(ga.gain);
      pc.connect(sb).connect(gb.gain);
      ga.connect(bus);
      gb.connect(bus);
      add('pos' + L, pc.offset, 1);
      for (let u = 0; u < U; u++) {
        mk(lvWave(ac, o.a, o.b, 0), u, ga);
        mk(lvWave(ac, o.a, o.b, 1), u, gb);
      }
      up.push(Q => ST(pc.offset, Q.o[i].pos, ac));
    } else {
      const w = lvWave(ac, o.a, o.b, o.pos);
      let ora = w;
      for (let u = 0; u < U; u++) mk(w, u, bus);
      up.push(Q => {
        const q = Q.o[i],
          w2 = lvWave(ac, q.a, q.b, q.pos);
        if (w2 !== ora) osc.forEach(([s]) => s.setPeriodicWave(w2));
        ora = w2;
      });
    }
    add('lv' + L, og.gain, 1);
    og.connect(mix);
    up.push(Q => {
      const q = Q.o[i];
      ST(og.gain, q.on ? q.lvl : 0, ac);
      osc.forEach(([s, x]) => {
        ST(s.detune, x * q.det, ac);
        ST(s.frequency, freq(q), ac);
      });
    });
    return { bus, og, osc, f };
  });
  const [A, B] = osc;
  if (B) B.bus.connect(B.og);
  if (A) {
    if (P.am > 0 && B) {
      const dry = G(ac, 1 - P.am),
        ring = G(ac, 0),
        wet = G(ac, P.am * 1.6);
      A.bus.connect(dry).connect(A.og);
      A.bus.connect(ring).connect(wet).connect(A.og);
      B.bus.connect(ring.gain);
      up.push(Q => {
        ST(dry.gain, 1 - Q.am, ac);
        ST(wet.gain, Q.am * 1.6, ac);
      });
    } else A.bus.connect(A.og);
    if (B && (P.fm > 0 || usa('fm'))) {
      const fg = G(ac, P.fm * P.fm * A.f * 6);
      B.bus.connect(fg);
      A.osc.forEach(([s]) => fg.connect(s.frequency));
      add('fm', fg.gain, A.f * 4);
      up.push(Q => ST(fg.gain, Q.fm * Q.fm * A.f * 6, ac));
    }
  }
  const giu = (liv, s, d, k) => {
    const g = G(ac, liv);
    s.connect(g);
    g.connect(mix);
    if (d) add(d, g.gain, k);
    return g;
  };
  if (P.sub > 0) {
    const s = ac.createOscillator();
    s.frequency.value = m2f(n - 12 + P.o[0].oct * 12);
    add('pitch', s.detune, 2400);
    const g = giu(P.sub * 0.8, avvia(s));
    up.push(Q => ST(g.gain, Q.sub * 0.8, ac));
  }
  const caso = hash1(Math.round((when - songT0(ac)) * 500) + n * 131);
  if (P.noise > 0 || usa('lvN')) {
    const s = ac.createBufferSource();
    s.buffer = noiseBuf(ac);
    s.loop = true;
    const g = giu(P.noise * 0.5, avvia(s, when, ((caso % 997) / 997) * s.buffer.duration), 'lvN', 0.5);
    up.push(Q => ST(g.gain, Q.noise * 0.5, ac));
  }
  if (P.smp.on && P._smp) {
    const S = P.smp,
      s = ac.createBufferSource(),
      rate = Q => Math.pow(2, ((Q.smp.key ? n - 60 : 0) + Q.smp.st) / 12);
    s.buffer = S.modo === 'nuvola' ? lvCloud(P._smp, S) : P._smp;
    s.loop = S.modo !== 'colpo';
    s.playbackRate.value = rate(P);
    add('pitch', s.detune, 2400);
    const da = S.modo === 'nuvola' ? ((caso % 991) / 991) * 4 : S.pos * s.buffer.duration * 0.98;
    if (S.modo === 'ciclo') {
      s.loopStart = da;
      s.loopEnd = s.buffer.duration;
    }
    const g = giu(S.lvl, avvia(s, when, da), 'lvS', 1);
    up.push(Q => {
      ST(g.gain, Q.smp.lvl, ac);
      ST(s.playbackRate, rate(Q), ac);
    });
  }
  /* saturazione, filtro, volume, posizione */
  let cur = mix;
  if (P.flt.drive > 0.01) {
    const w = shaper(ac, colorCurve(P.flt.drive, 0));
    cur.connect(w);
    cur = w;
    let d0 = P.flt.drive;
    up.push(Q => {
      if (Math.abs(Q.flt.drive - d0) < 0.01) return;
      d0 = Q.flt.drive;
      w.curve = colorCurve(d0, 0);
    });
  }
  const vg = G(ac, 0),
    F = P.flt,
    fr = Q => clamp(Q.flt.cut * Math.pow(2, ((n - 60) / 12) * Q.flt.kt), 20, 19000),
    filtro = (t, k, q, q0 = 0) => {
      const b = BQ(ac, t, clamp(fr(P) * k, 20, 19000), q0 + q * P.flt.res);
      add('cut', b.detune, 7200);
      add('res', b.Q, 15 * q);
      up.push(Q => {
        ST(b.frequency, clamp(fr(Q) * k, 20, 19000), ac);
        ST(b.Q, q0 + q * Q.flt.res, ac);
      });
      return b;
    };
  if (!F.on) cur.connect(vg);
  else if (F.type === 'voce') {
    /* tre risonanze come quelle della bocca: spostando il taglio la vocale cambia */
    [
      [0.7, 1],
      [1.3, 0.7],
      [2.6, 0.45],
    ].forEach(([k, l]) => {
      const b = filtro('bandpass', k, 1, 4),
        g = G(ac, l * 2);
      cur.connect(b);
      b.connect(g);
      g.connect(vg);
    });
  } else {
    const t = { lp24: 'lowpass', lp12: 'lowpass', hp: 'highpass', bp: 'bandpass', notch: 'notch' }[F.type],
      a = filtro(t, 1, 1);
    cur.connect(a);
    if (F.type === 'lp24') {
      const b = filtro(t, 1, 0.4);
      a.connect(b);
      b.connect(vg);
    } else if (F.type === 'bp') {
      /* una banda stretta lascia passare poco: si compensa */
      const g = G(ac, 3);
      a.connect(g);
      g.connect(vg);
    } else a.connect(vg);
  }
  let fine = vg;
  if (usa('amp')) {
    const g = G(ac, 1);
    add('amp', g.gain, 1);
    fine.connect(g);
    fine = g;
  }
  if (usa('pan')) {
    const p = ac.createStereoPanner();
    add('pan', p.pan, 1);
    fine.connect(p);
    fine = p;
  }
  fine.connect(out);
  /* sorgenti di movimento: si crea solo ciò che è collegato */
  const mod = {};
  let e2 = null;
  const sorg = s => {
    if (mod[s]) return mod[s];
    if (s[0] === 'm') return (mod[s] = I?.m[+s[1] - 1]);
    if (s === 'vel') return (mod[s] = cs(v));
    if (s === 'key') return (mod[s] = cs((n - 60) / 36));
    if (s === 'rnd') return (mod[s] = cs((hash1(caso) % 2001) / 1000 - 1));
    if (s === 'e2') {
      e2 = cs(0);
      e2.offset.setValueAtTime(0, when);
      e2.offset.linearRampToValueAtTime(1, when + P.e2.a);
      e2.offset.setTargetAtTime(P.e2.s, when + P.e2.a, Math.max(0.005, P.e2.d / 3));
      return (mod[s] = e2);
    }
    const k = +s[1] - 1,
      l = P.l[k],
      b = ac.createBufferSource(),
      un = (l.sh === 'caso' ? 1 / 16 : 1) * (2048 / ac.sampleRate),
      durata = 2048 / ac.sampleRate;
    b.buffer = lvLfoBuf(ac, l);
    b.loop = !l.once;
    b.playbackRate.value = lvHz(l) * un;
    add('lf' + (k + 1), b.playbackRate, lvHz(l) * un * 3);
    up.push(Q => ST(b.playbackRate, lvHz(Q.l[k]) * un, ac));
    const fase = l.song ? (((when - songT0(ac)) * lvHz(l) * (l.sh === 'caso' ? 1 / 16 : 1)) % 1 + 1) % 1 : 0;
    return (mod[s] = avvia(b, when, (l.sh === 'caso' && !l.song ? (caso % 16) / 16 : fase) * durata));
  };
  /* prima le sorgenti, così le velocità degli LFO esistono come destinazioni */
  P.mat.forEach(m => m.s && m.d && sorg(m.s));
  P.mat.forEach((m, r) => {
    if (!m.s || !m.d || !mod[m.s]) return;
    (dst[m.d] || []).forEach(([p, k]) => {
      const g = G(ac, lvAmt(m.d, m.a) * k);
      mod[m.s].connect(g);
      g.connect(p);
      rows.push([r, m.d, g, k]);
      if (m.s[0] === 'm') stacca.push([mod[m.s], g]);
    });
  });
  const E1 = P.e1,
    pk = 0.25 * v,
    amp = vg.gain;
  amp.setValueAtTime(0, when);
  amp.linearRampToValueAtTime(pk, when + E1.a);
  amp.setTargetAtTime(pk * E1.s, when + E1.a, Math.max(0.005, E1.d / 3));
  src.forEach(([s, at, off]) => (off == null ? s.start(at) : s.start(at, off)));
  let ended = false;
  const via = () => {
    stacca.forEach(([a, g]) => {
      try {
        a.disconnect(g);
      } catch (_) {}
    });
    stacca.length = 0;
    try {
      fine.disconnect();
    } catch (_) {}
  };
  const vc = {
    n,
    v,
    key: lvKey(P),
    end: Infinity,
    rel(at) {
      if (ended) return;
      ended = true;
      at = Math.max(at, when + 0.002);
      amp.cancelScheduledValues(at);
      amp.setValueAtTime(envAt(at - when, E1.a, E1.d, E1.s, pk), at);
      amp.setTargetAtTime(0, at, Math.max(0.004, E1.r / 4));
      if (e2) {
        e2.offset.cancelScheduledValues(at);
        e2.offset.setValueAtTime(envAt(at - when, P.e2.a, P.e2.d, P.e2.s, 1), at);
        e2.offset.setTargetAtTime(0, at, Math.max(0.004, P.e2.r / 3));
      }
      const stopAt = at + E1.r * 1.6 + 0.05;
      src.forEach(([s]) => {
        try {
          s.stop(stopAt);
        } catch (_) {}
      });
      /* un suono «colpo» può finire prima: si pulisce con una sorgente che dura quanto la nota */
      const t = ac.createConstantSource();
      t.onended = via;
      t.start(at);
      t.stop(stopAt);
      vc.end = stopAt;
    },
    /* i comandi girati mentre la nota suona si sentono subito */
    upd(Q) {
      if (ended) return true;
      if (lvKey(Q) !== vc.key) return false;
      up.forEach(f => f(Q));
      rows.forEach(([r, d, g, k]) => ST(g.gain, lvAmt(d, Q.mat[r].a) * k, ac));
      return true;
    },
    stop() {
      src.forEach(([s]) => {
        try {
          s.stop();
        } catch (_) {}
      });
      via();
      vc.end = 0;
    },
  };
  if (dur != null) vc.rel(when + dur);
  return vc;
}

/* ---------- lo strumento: note, macro, effetti ---------- */
/* i valori si controllano una volta sola: rifarlo a ogni esportazione staccherebbe le manopole della finestra aperta */
const lvVisti = new WeakSet();
function lvInst(ac, p, dest) {
  if (!lvVisti.has(p)) {
    lvFix(p);
    lvVisti.add(p);
  }
  /* sempre due canali: se il conto cambia quando una nota finisce, Chrome svuota la memoria dell'eco */
  const due = n => {
      n.channelCount = 2;
      n.channelCountMode = 'explicit';
      return n;
    },
    out = st2(ac),
    ws = ac.createWaveShaper(),
    c1 = G(ac),
    c2 = G(ac),
    vol = G(ac, p.vol),
    m = p.mac.map(x => {
      const c = ac.createConstantSource();
      c.offset.value = x;
      c.start();
      return c;
    }),
    live3 = new Map();
  ws.oversample = '2x';
  out._lv = { m };
  out.connect(ws);
  ws.connect(c1);
  c1.connect(c2);
  c2.connect(vol);
  vol.connect(dest);
  let cho = null,
    eco = null,
    spa = null,
    dist = -1,
    last = null;
  const arpL = arpLive(ac, () => p, out),
    tempo = () => {
      const t = Math.min(2, p.fx.ecoT * beat());
      if (eco && Math.abs(eco.t - t) > 1e-4) {
        eco.t = t;
        eco.d.forEach(d => ST(d.delayTime, t, ac, 0.05));
      }
    },
    effetti = () => {
      const X = p.fx;
      if (Math.abs(X.dist - dist) > 0.004) {
        dist = X.dist;
        ws.curve = dist > 0.01 ? colorCurve(dist, 0) : null;
      }
      if (X.cho > 0 && !cho) {
        const mg = ac.createChannelMerger(2),
          lfo = ac.createOscillator(),
          lg = G(ac, 0.0025),
          ln = G(ac, -0.0025),
          w = G(ac, 0);
        lfo.frequency.value = 0.55;
        lfo.connect(lg);
        lfo.connect(ln);
        [
          [0.012, lg],
          [0.017, ln],
        ].forEach(([t, g], i) => {
          const d = due(ac.createDelay(0.05));
          d.delayTime.value = t;
          g.connect(d.delayTime);
          ws.connect(d);
          d.connect(mg, 0, i);
        });
        mg.connect(w);
        w.connect(c1);
        lfo.start();
        cho = w;
      }
      if (cho) ST(cho.gain, X.cho * 0.8, ac);
      if (X.eco > 0 && !eco) {
        /* rimbalzo sinistra-destra con un solo ritardo stereo: con due ritardi in anello Chrome cambia
           l'ordine di calcolo da una volta all'altra e due esportazioni non vengono uguali */
        const d = [due(ac.createDelay(2))],
          fb = G(ac, 0),
          w = G(ac, 0),
          lp = BQ(ac, 'lowpass', 5000, 0.5),
          sp = ac.createChannelSplitter(2),
          mg = ac.createChannelMerger(2);
        c1.connect(lp);
        lp.connect(mg, 0, 0);
        mg.connect(d[0]);
        d[0].connect(sp);
        sp.connect(mg, 0, 1);
        sp.connect(fb, 1);
        fb.connect(mg, 0, 0);
        d[0].connect(w);
        w.connect(c2);
        const t = Math.min(2, X.ecoT * beat());
        d[0].delayTime.value = t;
        eco = { d, fb, w, t };
      }
      if (eco) {
        ST(eco.w.gain, X.eco * 0.8, ac);
        ST(eco.fb.gain, X.ecoF * X.ecoF, ac);
        tempo();
      }
      if (X.spa > 0 && !spa) {
        const w = G(ac, 0),
          cv = ac.createConvolver();
        cv.connect(w);
        w.connect(vol);
        spa = { w, cv, len: 0, on: false };
      }
      if (spa) {
        const L = Math.round(X.spaL * 4) / 4;
        if (X.spa > 0 && L !== spa.len) {
          spa.cv.buffer = lvIR(ac, L);
          spa.len = L;
        }
        if (X.spa > 0 !== spa.on) {
          spa.on = X.spa > 0;
          spa.on ? c2.connect(spa.cv) : c2.disconnect(spa.cv);
        }
        ST(spa.w.gain, X.spa * 1.4, ac);
      }
    };
  return {
    mac: m,
    note(w, n, v, d) {
      tempo();
      return p.arp?.on ? arpNote(ac, p, out, n, v, w, d) : lvVoice(ac, p, out, n, v, w, d, null);
    },
    set(p2) {
      p = p2;
      ST(vol.gain, p.vol, ac);
      /* una macro automatizzata la muove la curva, non la manopola */
      const T = tracks.find(t => t.inst === p);
      p.mac.forEach((x, i) => T && isA(T, 'mac' + (i + 1)) ? 0 : ST(m[i].offset, x, ac));
      effetti();
      live3.forEach((vc, n) => {
        if (vc.upd(p)) return;
        vc.rel(ac.currentTime);
        live3.set(n, lvVoice(ac, p, out, n, vc.v, ac.currentTime + 0.005, null, null));
      });
    },
    on(n, v) {
      tempo();
      if (p.arp?.on) {
        arpL.on(n, v);
        return null;
      }
      live3.get(n)?.rel(ac.currentTime);
      live3.delete(n);
      if (live3.size >= 12) {
        const f = live3.keys().next().value;
        live3.get(f).rel(ac.currentTime);
        live3.delete(f);
      }
      const vc = lvVoice(ac, p, out, n, v, ac.currentTime + 0.005, null, p.glide > 0 ? last : null);
      last = n;
      live3.set(n, vc);
      return vc;
    },
    off(n) {
      if (arpL.has(n)) {
        arpL.off(n);
        return;
      }
      live3.get(n)?.rel(ac.currentTime);
      live3.delete(n);
    },
    all() {
      arpL.all();
      live3.forEach(vc => vc.rel(ac.currentTime));
      live3.clear();
    },
  };
}

/* ---------- suoni pronti, da usare o da smontare ---------- */
const lv = x => {
  const d = lvDef();
  delete d.arp;
  return { ...deep(d, x), arp: { ...ARP0(), ...x.arp } };
};
const LV_PRE = {
  'Basso wobble': lv({
    o: [
      lvO({ a: { k: 'sega' }, b: { k: 'ruggito' }, pos: 0.4, oct: -1, uni: 3, det: 14, spr: 0.3 }),
      lvO({ a: { k: 'quadra' }, oct: -2, lvl: 0.5 }),
    ],
    sub: 0.5,
    flt: { type: 'lp24', cut: 220, res: 7, drive: 0.5, kt: 0.2 },
    e1: { a: 0.004, d: 0.3, s: 1, r: 0.12 },
    l: [lvL({ sh: 'seno', div: 0.5, song: 1 }), lvL({ sh: 'scende', div: 4, song: 1 })],
    mat: [
      { s: 'l1', d: 'cut', a: 0.42 },
      { s: 'm1', d: 'lf1', a: 0.7 },
      { s: 'm2', d: 'cut', a: 0.4 },
      { s: 'm3', d: 'fm', a: 0.5 },
    ],
    macN: ['Più veloce', 'Più aperto', 'Più cattivo', 'Macro 4'],
    fx: { dist: 0.35 },
    vol: 0.14,
  }),
  'Basso parlante': lv({
    o: [
      lvO({ a: { k: 'sega' }, oct: -1, uni: 2, det: 10, spr: 0.2 }),
      lvO({ a: { k: 'ruggito' }, oct: -1, lvl: 0.5 }),
    ],
    flt: { type: 'voce', cut: 900, res: 3, drive: 0.6, kt: 0 },
    sub: 0.6,
    e1: { a: 0.004, d: 0.3, s: 0.9, r: 0.1 },
    l: [lvL({ sh: 'triangolo', div: 1, song: 1 }), lvL()],
    mat: [
      { s: 'l1', d: 'cut', a: 0.16 },
      { s: 'm1', d: 'cut', a: 0.25 },
      { s: 'm2', d: 'lf1', a: 0.6 },
    ],
    macN: ['Vocale', 'Più veloce', 'Macro 3', 'Macro 4'],
    fx: { dist: 0.25 },
    vol: 0.57,
  }),
  'Basso reese largo': lv({
    o: [
      lvO({ a: { k: 'sega' }, oct: -1, uni: 5, det: 32, spr: 0.6 }),
      lvO({ a: { k: 'sega' }, oct: -1, fine: 9, uni: 2, det: 20, spr: 0.4, lvl: 0.5 }),
    ],
    sub: 0.7,
    flt: { type: 'lp24', cut: 520, res: 1.5, drive: 0.4, kt: 0.3 },
    e1: { a: 0.01, d: 0.4, s: 0.9, r: 0.2 },
    mat: [
      { s: 'l2', d: 'cut', a: 0.08 },
      { s: 'm1', d: 'cut', a: 0.5 },
    ],
    macN: ['Più aperto', 'Macro 2', 'Macro 3', 'Macro 4'],
    vol: 0.57,
  }),
  'Lead graffio FM': lv({
    o: [
      lvO({ a: { k: 'seno' }, b: { k: 'sega' }, pos: 0.2, uni: 3, det: 9, spr: 0.4 }),
      lvO({ on: 0, a: { k: 'seno' }, oct: 1 }),
    ],
    fm: 0.45,
    flt: { type: 'lp12', cut: 5200, res: 1.5, drive: 0.3, kt: 0.5 },
    e2: { a: 0.003, d: 0.5, s: 0.35, r: 0.3 },
    glide: 0.05,
    mat: [
      { s: 'e2', d: 'fm', a: 0.4 },
      { s: 'l2', d: 'pitch', a: 0.08 },
      { s: 'm1', d: 'fm', a: 0.8 },
      { s: 'm2', d: 'posA', a: 1 },
    ],
    l: [lvL(), lvL({ sh: 'seno', sync: 0, rate: 5.2 })],
    macN: ['Graffio', 'Più brillante', 'Macro 3', 'Macro 4'],
    fx: { eco: 0.25, spa: 0.12 },
    vol: 0.39,
  }),
  'Lead rave': lv({
    o: [
      lvO({ a: { k: 'sega' }, b: { k: 'impulso' }, pos: 0.5, uni: 7, det: 38, spr: 0.9 }),
      lvO({ a: { k: 'quadra' }, oct: -1, uni: 3, det: 18, lvl: 0.45 }),
    ],
    flt: { type: 'lp12', cut: 7000, res: 1, drive: 0.2, kt: 0.3 },
    e1: { a: 0.004, d: 0.3, s: 0.85, r: 0.18 },
    e2: { a: 0.001, d: 0.14, s: 0, r: 0.1 },
    mat: [
      { s: 'e2', d: 'pitch', a: 0.45 },
      { s: 'm1', d: 'pitch', a: 0.7 },
      { s: 'm2', d: 'cut', a: -0.6 },
    ],
    macN: ['Sirena', 'Chiudi', 'Macro 3', 'Macro 4'],
    fx: { cho: 0.3, spa: 0.2 },
    vol: 0.46,
  }),
  'Pluck cristallo': lv({
    o: [
      lvO({ a: { k: 'vetro' }, uni: 2, det: 6, spr: 0.6 }),
      lvO({ a: { k: 'triangolo' }, oct: 1, lvl: 0.35 }),
    ],
    flt: { type: 'lp12', cut: 1400, res: 2, kt: 0.6 },
    e1: { a: 0.002, d: 0.5, s: 0, r: 0.5 },
    e2: { a: 0.001, d: 0.22, s: 0, r: 0.2 },
    mat: [
      { s: 'e2', d: 'cut', a: 0.5 },
      { s: 'vel', d: 'cut', a: 0.12 },
      { s: 'rnd', d: 'pan', a: 0.35 },
      { s: 'm1', d: 'cut', a: 0.4 },
    ],
    macN: ['Più brillante', 'Macro 2', 'Macro 3', 'Macro 4'],
    fx: { eco: 0.35, ecoF: 0.55, spa: 0.25, spaL: 2.5 },
    vol: 1.15,
  }),
  'Organo house': lv({
    o: [
      lvO({ a: { k: 'organo' }, lvl: 0.8 }),
      lvO({ a: { k: 'seno' }, oct: 2, lvl: 0.18 }),
    ],
    flt: { type: 'lp12', cut: 2600, res: 1, kt: 0.4 },
    e1: { a: 0.002, d: 0.25, s: 0.35, r: 0.09 },
    e2: { a: 0.001, d: 0.06, s: 0, r: 0.05 },
    mat: [
      { s: 'e2', d: 'lvB', a: 0.7 },
      { s: 'm1', d: 'cut', a: 0.45 },
    ],
    macN: ['Più aperto', 'Macro 2', 'Macro 3', 'Macro 4'],
    fx: { cho: 0.15, spa: 0.1 },
    vol: 0.51,
  }),
  'Campana di vetro': lv({
    o: [
      lvO({ a: { k: 'seno' }, lvl: 0.8 }),
      lvO({ on: 0, a: { k: 'seno' }, oct: 1, semi: 9, fine: 20 }),
    ],
    fm: 0.4,
    flt: { on: 0 },
    e1: { a: 0.002, d: 2.4, s: 0, r: 1.8 },
    e2: { a: 0.001, d: 1.1, s: 0.05, r: 1 },
    mat: [
      { s: 'e2', d: 'fm', a: 0.55 },
      { s: 'vel', d: 'fm', a: 0.2 },
      { s: 'm1', d: 'fm', a: 0.6 },
    ],
    macN: ['Metallo', 'Macro 2', 'Macro 3', 'Macro 4'],
    fx: { spa: 0.3, spaL: 3.5 },
    vol: 0.51,
  }),
  'Pad marea': lv({
    o: [
      lvO({ a: { k: 'triangolo' }, b: { k: 'voceA' }, pos: 0.4, uni: 5, det: 16, spr: 1 }),
      lvO({ a: { k: 'voceU' }, b: { k: 'vetro' }, pos: 0.3, oct: 1, uni: 3, det: 12, spr: 0.8, lvl: 0.35 }),
    ],
    noise: 0.03,
    flt: { type: 'lp12', cut: 2400, res: 1, kt: 0.3 },
    e1: { a: 1.4, d: 1, s: 0.9, r: 2.6 },
    l: [lvL({ sh: 'seno', sync: 0, rate: 0.13 }), lvL({ sh: 'triangolo', sync: 0, rate: 0.21 })],
    mat: [
      { s: 'l1', d: 'posA', a: 0.4 },
      { s: 'l2', d: 'posB', a: 0.4 },
      { s: 'l2', d: 'cut', a: 0.09 },
      { s: 'm1', d: 'cut', a: 0.45 },
      { s: 'm2', d: 'posA', a: 0.8 },
    ],
    macN: ['Più aperto', 'Voce', 'Macro 3', 'Macro 4'],
    fx: { cho: 0.4, spa: 0.4, spaL: 4 },
    vol: 0.99,
  }),
  'Archi lenti': lv({
    o: [
      lvO({ a: { k: 'sega' }, uni: 7, det: 17, spr: 0.9 }),
      lvO({ a: { k: 'sega' }, oct: -1, uni: 3, det: 11, spr: 0.6, lvl: 0.4 }),
    ],
    flt: { type: 'lp12', cut: 2900, res: 0.7, kt: 0.35 },
    e1: { a: 0.45, d: 0.8, s: 0.9, r: 0.9 },
    e2: { a: 0.7, d: 1, s: 0.8, r: 0.8 },
    l: [lvL({ sh: 'seno', sync: 0, rate: 5.1 }), lvL()],
    mat: [
      { s: 'e2', d: 'cut', a: 0.1 },
      { s: 'l1', d: 'pitch', a: 0.055 },
      { s: 'vel', d: 'cut', a: 0.12 },
      { s: 'm1', d: 'cut', a: 0.35 },
    ],
    macN: ['Più intensi', 'Macro 2', 'Macro 3', 'Macro 4'],
    fx: { cho: 0.25, spa: 0.3, spaL: 2.75 },
    vol: 0.71,
  }),
  'Arpeggio neon': lv({
    o: [
      lvO({ a: { k: 'quadra' }, b: { k: 'impulso' }, pos: 0.3, uni: 2, det: 10, spr: 0.8 }),
      lvO({ a: { k: 'sega' }, oct: 1, lvl: 0.25 }),
    ],
    flt: { type: 'lp24', cut: 1100, res: 4, kt: 0.5 },
    e1: { a: 0.002, d: 0.25, s: 0.2, r: 0.15 },
    e2: { a: 0.001, d: 0.16, s: 0, r: 0.1 },
    l: [lvL({ sh: 'triangolo', div: 8, song: 1 }), lvL()],
    mat: [
      { s: 'e2', d: 'cut', a: 0.35 },
      { s: 'l1', d: 'cut', a: 0.18 },
      { s: 'l1', d: 'posA', a: 0.3 },
      { s: 'm1', d: 'cut', a: 0.4 },
    ],
    macN: ['Più aperto', 'Macro 2', 'Macro 3', 'Macro 4'],
    fx: { eco: 0.35, ecoF: 0.5, spa: 0.15 },
    arp: { on: 1, mode: 'su-giù', rate: 0.25, oct: 2, gate: 0.6 },
    vol: 1.1,
  }),
  'Salita (riser)': lv({
    solo: 1,
    o: [
      lvO({ a: { k: 'sega' }, uni: 5, det: 30, spr: 1, lvl: 0.4 }),
      lvO({ on: 0 }),
    ],
    noise: 0.5,
    flt: { type: 'bp', cut: 350, res: 1.6, kt: 0 },
    e1: { a: 3.5, d: 1, s: 1, r: 0.25 },
    e2: { a: 4, d: 1, s: 1, r: 0.2 },
    l: [lvL({ sh: 'quadra', div: 0.25, song: 1 }), lvL()],
    mat: [
      { s: 'e2', d: 'cut', a: 0.65 },
      { s: 'e2', d: 'pitch', a: 0.7 },
      { s: 'm1', d: 'cut', a: 0.3 },
    ],
    macN: ['Più acuta', 'Macro 2', 'Macro 3', 'Macro 4'],
    fx: { spa: 0.35, spaL: 3 },
    vol: 1.09,
  }),
  'Discesa (downlifter)': lv({
    solo: 1,
    o: [
      lvO({ a: { k: 'sega' }, uni: 5, det: 40, spr: 1, lvl: 0.8 }),
      lvO({ on: 0 }),
    ],
    noise: 1,
    flt: { type: 'lp12', cut: 180, res: 1.4, kt: 0 },
    e1: { a: 0.01, d: 3.5, s: 0.05, r: 1 },
    e2: { a: 0.005, d: 3.2, s: 0, r: 0.8 },
    mat: [
      { s: 'e2', d: 'cut', a: 0.85 },
      { s: 'e2', d: 'pitch', a: 0.8 },
    ],
    fx: { eco: 0.2, spa: 0.45, spaL: 4 },
    vol: 1.1,
  }),
  'Impatto profondo': lv({
    solo: 1,
    o: [
      lvO({ a: { k: 'seno' }, oct: -2, lvl: 1 }),
      lvO({ on: 0 }),
    ],
    noise: 0.35,
    flt: { type: 'lp12', cut: 300, res: 0.7, drive: 0.4, kt: 0 },
    e1: { a: 0.001, d: 2.2, s: 0, r: 1.5 },
    e2: { a: 0.001, d: 0.16, s: 0, r: 0.1 },
    mat: [
      { s: 'e2', d: 'pitch', a: 0.75 },
      { s: 'e2', d: 'cut', a: 0.7 },
    ],
    fx: { dist: 0.3, spa: 0.5, spaL: 5 },
    vol: 0.19,
  }),
  Laser: lv({
    solo: 1,
    o: [
      lvO({ a: { k: 'quadra' }, oct: 1, uni: 2, det: 14 }),
      lvO({ on: 0 }),
    ],
    flt: { type: 'lp12', cut: 6000, res: 3 },
    e1: { a: 0.001, d: 0.35, s: 0, r: 0.2 },
    e2: { a: 0.001, d: 0.2, s: 0, r: 0.15 },
    mat: [
      { s: 'e2', d: 'pitch', a: 1 },
      { s: 'e2', d: 'cut', a: 0.2 },
    ],
    fx: { eco: 0.4, ecoT: 0.25, ecoF: 0.6, spa: 0.15 },
    vol: 1.53,
  }),
};

/* ---------- «Sorpresa»: un suono nuovo a caso, ma con regole da musicista ---------- */
const LV_TIPI = [
  ['basso', 'Basso', 'grave, corto o lungo'],
  ['lead', 'Lead', 'per la melodia'],
  ['pluck', 'Pizzicato', 'corto, per arpeggi e riff'],
  ['pad', 'Pad', 'lento e largo, per gli accordi'],
  ['effetto', 'Effetto', 'salite, colpi, stranezze'],
];
function lvSorpresa(tipo) {
  const r = Math.random,
    tra = (a, b) => a + r() * (b - a),
    log = (a, b) => a * Math.pow(b / a, r()),
    uno = a => a[Math.floor(r() * a.length)],
    forse = (p, x, y = 0) => (r() < p ? x : y),
    onda = () => ({ k: uno(Object.keys(LVW)) }),
    T = tipo || uno(LV_TIPI)[0],
    corto = T === 'pluck' || (T === 'basso' && r() < 0.5),
    lungo = T === 'pad',
    o = [
      lvO({
        a: onda(),
        b: onda(),
        pos: r(),
        oct: T === 'basso' ? uno([-2, -1, -1]) : 0,
        uni: T === 'basso' ? uno([1, 2, 3]) : uno([1, 2, 3, 5, 7]),
        det: tra(5, 32),
        spr: T === 'basso' ? tra(0, 0.4) : tra(0.4, 1),
      }),
      lvO({
        on: forse(0.65, 1),
        a: onda(),
        b: onda(),
        pos: r(),
        oct: T === 'basso' ? uno([-1, -1, 0]) : uno([-1, 0, 0, 1]),
        semi: T === 'effetto' ? Math.round(tra(-12, 12)) : uno([0, 0, 0, 0, 7]),
        fine: tra(-9, 9),
        uni: uno([1, 1, 2, 3]),
        det: tra(4, 24),
        lvl: tra(0.2, 0.6),
      }),
    ],
    mat = [{ s: 'e2', d: 'cut', a: forse(0.85, tra(0.1, 0.55), tra(-0.4, 0)) }];
  if (r() < 0.6) mat.push({ s: 'l1', d: uno(['cut', 'posA', 'posB', 'fm', 'amp', 'pan']), a: tra(0.08, 0.45) });
  if (r() < 0.5) mat.push({ s: 'l2', d: uno(['posA', 'posB', 'cut', 'lvB', 'pan']), a: tra(0.05, 0.35) });
  if (T === 'effetto') mat.push({ s: uno(['e2', 'l1']), d: 'pitch', a: tra(-0.9, 0.9) });
  else if (r() < 0.3) mat.push({ s: 'l2', d: 'pitch', a: 0.06 });
  mat.push({ s: 'm1', d: 'cut', a: 0.45 }, { s: 'm2', d: 'posA', a: 0.8 }, { s: 'm3', d: 'fm', a: 0.5 });
  return lv({
    solo: T === 'effetto' ? 1 : 0,
    o,
    fm: forse(0.35, tra(0.08, 0.5)),
    am: forse(T === 'effetto' ? 0.4 : 0.1, tra(0.2, 0.8)),
    sub: T === 'basso' ? tra(0.3, 0.8) : forse(0.2, 0.3),
    noise: T === 'effetto' ? tra(0, 0.5) : forse(0.3, tra(0.01, 0.08)),
    flt: {
      type: T === 'basso' ? uno(['lp24', 'lp24', 'lp12', 'voce']) : uno(['lp24', 'lp12', 'lp12', 'bp', 'voce', 'hp']),
      cut: T === 'basso' ? log(180, 1200) : log(600, 7000),
      res: log(0.7, 7),
      drive: forse(0.6, tra(0.1, 0.7)),
      kt: T === 'basso' ? tra(0, 0.4) : tra(0.2, 0.7),
    },
    e1: {
      a: lungo ? tra(0.4, 1.8) : T === 'effetto' ? log(0.002, 2) : log(0.002, 0.03),
      d: corto ? log(0.12, 0.7) : tra(0.3, 1.5),
      s: corto ? 0 : tra(0.5, 1),
      r: lungo ? tra(1, 3) : corto ? tra(0.1, 0.5) : tra(0.08, 0.4),
    },
    e2: {
      a: lungo ? tra(0.3, 2) : T === 'effetto' ? log(0.002, 3) : log(0.001, 0.05),
      d: log(0.08, lungo ? 3 : 1.2),
      s: tra(0, 0.5),
      r: tra(0.1, 1),
    },
    l: [
      lvL({ sh: uno(Object.keys(LV_LFO)), div: +uno(LV_DIV)[0], song: forse(0.7, 1) }),
      lvL({ sh: uno(['seno', 'triangolo']), sync: 0, rate: log(0.08, 6) }),
    ],
    mat,
    macN: ['Più aperto', 'Forma', 'Graffio', 'Macro 4'],
    fx: {
      dist: forse(0.35, tra(0.1, 0.5)),
      cho: forse(0.4, tra(0.1, 0.5)),
      eco: T === 'basso' ? 0 : forse(0.5, tra(0.1, 0.4)),
      ecoT: uno([0.25, 0.5, 0.75]),
      ecoF: tra(0.2, 0.6),
      spa: T === 'basso' ? 0 : lungo ? tra(0.2, 0.5) : forse(0.6, tra(0.08, 0.35)),
      spaL: lungo ? tra(2.5, 5) : tra(1, 3),
    },
  });
}
/* «Varia»: lo stesso suono con piccoli spostamenti */
function lvVaria(p) {
  const n = (x, [a, b], k = 0.12) => clamp(x + (Math.random() * 2 - 1) * (b - a) * k, a, b),
    lg = (x, [a, b], k = 0.35) => clamp(x * Math.exp((Math.random() * 2 - 1) * k), a, b);
  p.o.forEach(o => {
    o.pos = n(o.pos, [0, 1], 0.25);
    o.det = n(o.det, [0, 60]);
    o.lvl = n(o.lvl, [0.1, 1]);
  });
  if (p.fm) p.fm = n(p.fm, [0.02, 1]);
  p.flt.cut = lg(p.flt.cut, LVLIM.flt.cut, 0.6);
  p.flt.res = lg(p.flt.res, [0.3, 12]);
  ['e1', 'e2'].forEach(e => {
    p[e].a = lg(p[e].a, LVLIM.e.a);
    p[e].d = lg(p[e].d, LVLIM.e.d);
    p[e].r = lg(p[e].r, [0.03, 6]);
  });
  p.mat.forEach(m => m.s && m.s[0] !== 'm' && !/^pit/.test(m.d) && (m.a = n(m.a, [-1, 1], 0.08)));
  p.fx.spa && (p.fx.spa = n(p.fx.spa, [0.03, 0.8]));
  p.fx.eco && (p.fx.eco = n(p.fx.eco, [0.03, 0.7]));
}

/* ---------- suonare uno strumento fuori dal progetto ---------- */
const SU_NOTE = { ottocento: 36, coro: 60 },
  suNota = p => SU_NOTE[p.k] || (p.o?.[0]?.oct < 0 && !p.solo ? 48 : 60);
async function suonoRender(p, n, hold = 2) {
  const q = deepCopy(p);
  if (q.arp) q.arp.on = 0;
  const coda = Math.min(
      12,
      (q.e1 || q.ae || { r: 1.5 }).r * 1.6 + (q.fx?.eco ? 2.5 : 0) + (q.fx?.spa ? q.fx.spaL : 0) + 0.3,
    ),
    sr = ctx?.sampleRate || 48000,
    oc = new OfflineAudioContext(2, Math.ceil((hold + coda) * sr), sr),
    I = INST[p.k].mk(oc, q, oc.destination, { ac: oc });
  I.set(q);
  I.note(0.005, n, 0.9, hold);
  const b = await oc.startRendering();
  /* silenzio in fondo via, livello a −1 dB */
  let pk = 0,
    fine = 0;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]);
      if (v > pk) pk = v;
      if (v > 0.0004 && i > fine) fine = i;
    }
  }
  if (pk < 1e-4) return null;
  const o = sliceBuf(b, 0, Math.min(b.duration, fine / sr + 0.02));
  for (let c = 0; c < o.numberOfChannels; c++) {
    const d = o.getChannelData(c),
      f = Math.min(d.length, Math.round(sr * 0.01));
    for (let i = 0; i < d.length; i++) d[i] *= 0.891 / pk;
    for (let i = 0; i < f; i++) d[d.length - 1 - i] *= i / f;
  }
  return o;
}
/* porta un suono a un volume simile a quello degli altri strumenti (circa −21 dB, picchi sotto −8) */
async function lvLivella(p) {
  const q = deepCopy(p);
  q.arp.on = 0;
  q.vol = 0.7;
  const sr = 44100,
    d = p.solo ? 4 : 1.2 + Math.min(1.2, p.e1.a),
    oc = new OfflineAudioContext(2, Math.ceil(d * sr), sr),
    I = lvInst(oc, q, oc.destination);
  I.set(q);
  (p.solo ? [60] : suNota({ ...p, k: 'leviatano' }) < 60 ? [36] : [60, 64, 67]).forEach(n => I.note(0.005, n, 0.8, d));
  const b = await oc.startRendering();
  let pk = 0,
    mx = 0;
  for (let i = 0; i + 4410 < b.length; i += 2205) {
    let e = 0;
    for (let c = 0; c < 2; c++) {
      const x = b.getChannelData(c);
      for (let j = i; j < i + 4410; j++) {
        e += x[j] * x[j];
        const v = Math.abs(x[j]);
        if (v > pk) pk = v;
      }
    }
    mx = Math.max(mx, e / 8820);
  }
  const rms = Math.sqrt(mx),
    v = 0.7 * Math.min(0.089 / rms, 0.4 / pk);
  /* troppo debole per essere portato a volume: chi chiama ne prova un altro */
  if (!(rms > 1e-5) || v > 2) return 0;
  p.vol = Math.max(0.02, v);
  return rms;
}

/* ---------- finestra ---------- */
let LVT = 'suono';
const LV_COL = '#5fe3c4';
/* riquadro in cui si disegna con il mouse o con il dito; dai() restituisce i punti, metti() li riceve alla fine */
function lvDis(dai, metti, h, nome, attivo = () => true) {
  const c = cvs(h);
  let T = null,
    pr = null;
  const paint = () => {
      const [g, W, H] = fit(c),
        y = T || dai(),
        N = y.length;
      g.fillStyle = '#071318';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffffff1f';
      g.fillRect(0, H / 2, W, 1);
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const Y = H / 2 - y[i % N] * (H / 2 - 4);
        i ? g.lineTo((i / N) * W, Y) : g.moveTo(0, Y);
      }
      g.strokeStyle = attivo() ? LV_COL : '#5a6a6c';
      g.lineWidth = 1.8;
      g.stroke();
      g.lineWidth = 1;
    },
    punto = ev => {
      const r = c.getBoundingClientRect(),
        N = T.length,
        x = clamp(Math.floor(((ev.clientX - r.left) / r.width) * N), 0, N - 1),
        v = clamp(1 - (2 * (ev.clientY - r.top - 4)) / Math.max(1, r.height - 8), -1, 1),
        [x0, v0] = pr || [x, v],
        a = Math.min(x0, x),
        b = Math.max(x0, x);
      for (let i = a; i <= b; i++) T[i] = a === b ? v : v0 + ((v - v0) * (i - x0)) / (x - x0);
      pr = [x, v];
      paint();
    };
  c.style.touchAction = 'none';
  c.style.cursor = 'crosshair';
  c.setAttribute('aria-label', nome);
  c.title = 'Disegna qui la forma';
  c.addEventListener('pointerdown', ev => {
    if (ev.button) return;
    T = Array.from(dai());
    pr = null;
    c.setPointerCapture(ev.pointerId);
    punto(ev);
  });
  c.addEventListener('pointermove', ev => T && punto(ev));
  ['pointerup', 'pointercancel'].forEach(k =>
    c.addEventListener(k, () => {
      if (!T) return;
      const d = T.map(x => +x.toFixed(3));
      T = pr = null;
      metti(d);
      refresh();
    }),
  );
  reg(c, paint);
  new ResizeObserver(() => !T && paint()).observe(c);
  return c;
}
const lvBtn = (l, f, tt, cl) => {
  const b = el('button', cl || null, l);
  if (tt) b.title = tt;
  b.onclick = () => f(b);
  return b;
};
/* un suono da un file, oppure dal pezzo scelto nelle tracce */
function lvPrendi(anchor, cb) {
  const r = selR?.buf ? selR : null;
  popMenu(anchor, [
    [
      '',
      [
        ['Da un file audio…', 'un suono qualsiasi del computer', () => pickAudio(cb)],
        ...(r ? [['Dal pezzo scelto nelle tracce', r.name, () => cb(r.buf, r.name)]] : []),
      ],
    ],
  ]);
}
function lvUi(p, ap, i) {
  lvFix(p);
  const kn = (d, o) => kr(d.map(x => ({ c: LV_COL, ...x })), o, ap, 'gr', 's'),
    rifai = () => {
      wins['inst' + i]?.rebuild();
      refresh();
    },
    cambia = q => {
      Object.assign(p, JSON.parse(JSON.stringify(q)));
      ap();
      rifai();
      histCheck();
    },
    perc = v => Math.round(v * 100) + '%',
    onda = (o, k, l) => {
      const metti = w => {
          o[k] = w;
          ap();
        },
        d = el('div', 'lvo');
      d.append(
        el('span', 'plab', l),
        lvDis(
          () => lvDati(o[k]).y,
          d => metti({ d }),
          76,
          l + ': disegna la forma d’onda',
          () => o.on,
        ),
        row(
          pick(
            [...Object.entries(LVW).map(([v, x]) => [v, x[0]]), ['mia', 'Disegnata']],
            () => (o[k].d ? 'mia' : o[k].k),
            v =>
              metti(v === 'mia' ? { d: Array.from(lvDati(o[k]).y, x => +x.toFixed(3)) } : { k: v }),
            l,
          ),
          lvBtn(
            'Da un suono…',
            b =>
              lvPrendi(b, (buf, nome) => {
                const w = lvDaSuono(buf);
                if (!w) {
                  status('«' + nome + '» è troppo corto o muto.', 'err');
                  return;
                }
                metti({ d: w.d });
                refresh();
                histCheck();
                status(
                  w.chiara > 0.6
                    ? 'Onda ricavata da «' + nome + '» (nota ' + NOTE(Math.round(69 + 12 * Math.log2(w.nota / 440))) + ').'
                    : '«' + nome + '» non ha una nota chiara: ne ho preso un frammento.',
                  'ok',
                );
              }),
            'Ricava l’onda da una voce, uno strumento, un rumore',
          ),
          lvBtn(
            'Leviga',
            () => {
              const y = lvDati(o[k]).y,
                N = y.length;
              let z = Array.from(y);
              for (let g = 0; g < 6; g++) z = z.map((_, j) => (z[(j + N - 2) % N] + z[j] * 2 + z[(j + 2) % N]) / 4);
              metti({ d: z.map(x => +x.toFixed(3)) });
              refresh();
            },
            'Toglie gli spigoli: suono più morbido',
          ),
        ),
      );
      return d;
    },
    osc = (o, k) => {
      const w = el('div', 'g2');
      w.append(onda(o, 'a', 'Onda di partenza'), onda(o, 'b', 'Onda di arrivo'));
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
        ),
        w,
        kn(
          [
            { k: 'pos', l: 'Forma', min: 0, max: 1, f: perc },
            { k: 'lvl', l: 'Livello', min: 0, max: 1, f: perc },
            { k: 'oct', l: 'Ottava', min: -3, max: 3, step: 1, bi: 1, f: v => (v > 0 ? '+' : '') + v },
            { k: 'semi', l: 'Semitoni', min: -12, max: 12, step: 1, bi: 1, f: st },
            { k: 'fine', l: 'Fine', min: -100, max: 100, bi: 1, f: cents },
            { k: 'uni', l: 'Unisono', min: 1, max: 7, step: 1, f: v => v + (v > 1 ? ' voci' : ' voce') },
            { k: 'det', l: 'Detune', min: 0, max: 100, f: cents },
            { k: 'spr', l: 'Apertura', min: 0, max: 1, f: perc },
          ],
          o,
        ),
      );
    },
    ADSR = [
      { k: 'a', l: 'Attacco', min: 0.001, max: 8, log: 1, f: ms2 },
      { k: 'd', l: 'Decadimento', min: 0.01, max: 8, log: 1, f: ms2 },
      { k: 's', l: 'Sostegno', min: 0, max: 1, f: perc },
      { k: 'r', l: 'Rilascio', min: 0.01, max: 8, log: 1, f: ms2 },
    ];
  const T = {
    suono: () => {
      const g = el('div', 'g2');
      g.append(...p.o.map(osc));
      const S = p.smp,
        nome = el('span', 'plab');
      reg(nome, () => (nome.textContent = p._smp ? p.smpN + ' · ' + p._smp.duration.toFixed(1) + ' s' : 'nessun suono'));
      return [
        g,
        kn(
          [
            { k: 'fm', l: 'FM 2 → 1', min: 0, max: 1, f: perc },
            { k: 'am', l: 'Anello 1 × 2', min: 0, max: 1, f: perc },
            { k: 'sub', l: 'Sub', min: 0, max: 1, f: perc },
            { k: 'noise', l: 'Rumore', min: 0, max: 1, f: perc },
          ],
          p,
        ),
        grp(
          'Suono caricato',
          row(
            tgl(
              'Attivo',
              () => S.on,
              v => {
                S.on = v ? 1 : 0;
                ap();
              },
            ),
            lvBtn('Carica un suono…', b =>
              lvPrendi(b, (buf, n) => {
                p._smp = buf.duration > 60 ? sliceBuf(buf, 0, 60) : buf;
                p.smpN = n.slice(0, 60);
                S.on = 1;
                ap();
                refresh();
                histCheck();
                status(
                  '«' + n + '» è dentro il tuo suono' + (buf.duration > 60 ? ' (i primi 60 secondi).' : '.'),
                  'ok',
                );
              }),
            ),
            pick(
              [
                ['nuvola', 'Nuvola di grani'],
                ['ciclo', 'In ciclo'],
                ['colpo', 'Una volta'],
              ],
              () => S.modo,
              v => {
                S.modo = v;
                ap();
              },
              'Come suona il suono caricato',
            ),
            tgl(
              'Segue i tasti',
              () => S.key,
              v => {
                S.key = v ? 1 : 0;
                ap();
              },
            ),
            nome,
          ),
          kn(
            [
              { k: 'pos', l: 'Punto', min: 0, max: 1, f: perc },
              { k: 'gr', l: 'Grani', min: 0.02, max: 0.5, log: 1, f: ms2 },
              { k: 'sp', l: 'Sparsi', min: 0, max: 1, f: perc },
              { k: 'st', l: 'Nota', min: -24, max: 24, step: 1, bi: 1, f: st },
              { k: 'lvl', l: 'Livello', min: 0, max: 1, f: perc },
            ],
            S,
          ),
        ),
      ];
    },
    filtro: () => {
      const g = el('div', 'g2');
      g.append(
        grp('Inviluppo volume', kn(ADSR, p.e1)),
        grp('Inviluppo 2 (si collega in «Movimento»)', kn(ADSR, p.e2)),
      );
      return [
        grp(
          'Filtro',
          row(
            tgl(
              'Attivo',
              () => p.flt.on,
              v => {
                p.flt.on = v ? 1 : 0;
                ap();
              },
            ),
            pick(
              LV_FLT,
              () => p.flt.type,
              v => {
                p.flt.type = v;
                ap();
              },
              'Tipo di filtro',
            ),
          ),
          kn(
            [
              { k: 'cut', l: 'Taglio', min: 30, max: 18000, log: 1, f: hz },
              { k: 'res', l: 'Risonanza', min: 0.1, max: 20, log: 1, f: x1 },
              { k: 'drive', l: 'Drive', min: 0, max: 1, f: perc },
              { k: 'kt', l: 'Segue i tasti', min: 0, max: 1, f: perc },
            ],
            p.flt,
          ),
        ),
        g,
        kn(
          [
            { k: 'glide', l: 'Glide', min: 0, max: 0.6, f: ms2 },
            { k: 'vol', l: 'Volume', min: 0, max: 2, f: perc },
          ],
          p,
        ),
      ];
    },
    movimento: () => {
      const g = el('div', 'g2');
      g.append(
        ...p.l.map((l, k) => {
          const vel = pick(
              LV_DIV,
              () => LV_DIV.reduce((m, x) => (Math.abs(+x[0] - l.div) < Math.abs(+m[0] - l.div) ? x : m))[0],
              v => {
                l.div = +v;
                ap();
              },
              'Velocità LFO ' + (k + 1),
            ),
            man = kn([{ k: 'rate', l: 'Velocità', min: 0.02, max: 30, log: 1, f: v => v.toFixed(2) + ' Hz' }], l);
          reg(vel, () => {
            vel.style.display = l.sync ? '' : 'none';
            man.style.display = l.sync ? 'none' : '';
          });
          return grp(
            'LFO ' + (k + 1),
            lvDis(
              () => Float32Array.from({ length: 128 }, (_, j) => lvForma(l, j / 128)),
              d => {
                l.d = d;
                l.sh = 'mia';
                ap();
              },
              70,
              'LFO ' + (k + 1) + ': disegna il movimento',
            ),
            row(
              pick(
                [...Object.entries(LV_LFO).map(([v, x]) => [v, x[0]]), ['mia', 'Disegnato']],
                () => l.sh,
                v => {
                  if (v === 'mia' && !l.d)
                    l.d = Array.from({ length: 128 }, (_, j) => +lvForma(l, j / 128).toFixed(3));
                  l.sh = v;
                  ap();
                },
                'Forma LFO ' + (k + 1),
              ),
              tgl(
                'A tempo',
                () => l.sync,
                v => {
                  l.sync = v ? 1 : 0;
                  ap();
                },
              ),
              vel,
              tgl(
                'Segue il brano',
                () => l.song,
                v => {
                  l.song = v ? 1 : 0;
                  ap();
                },
              ),
              tgl(
                'Una volta sola',
                () => l.once,
                v => {
                  l.once = v ? 1 : 0;
                  ap();
                },
              ),
            ),
            man,
          );
        }),
      );
      const righe = p.mat.map((m, r) => {
        const s = el('input'),
          n = el('span', 'plab lvn');
        s.type = 'range';
        s.min = -100;
        s.max = 100;
        s.setAttribute('aria-label', 'Quantità del collegamento ' + (r + 1));
        s.oninput = () => {
          m.a = +s.value / 100;
          ap();
          n.textContent = (m.a > 0 ? '+' : '') + s.value + '%';
        };
        s.ondblclick = () => {
          m.a = 0;
          ap();
          refresh();
        };
        reg(s, () => {
          s.value = Math.round(m.a * 100);
          n.textContent = (m.a > 0 ? '+' : '') + s.value + '%';
        });
        return row(
          pick(
            LV_SRC.map(([v, l]) => [v, v[0] === 'm' && v ? p.macN[+v[1] - 1] : l]),
            () => m.s,
            v => {
              m.s = v;
              ap();
            },
            'Sorgente ' + (r + 1),
          ),
          el('span', 'plab', '→'),
          pick(
            LV_DST,
            () => m.d,
            v => {
              m.d = v;
              ap();
            },
            'Destinazione ' + (r + 1),
          ),
          s,
          n,
          lvBtn(
            '×',
            () => {
              p.mat = p.mat.filter(x => x !== m);
              ap();
              rifai();
              histCheck();
            },
            'Togli il collegamento',
            'ib',
          ),
        );
      });
      const piu = lvBtn('+ Collegamento', () => {
        p.mat = [...p.mat, { s: 'l1', d: 'cut', a: 0.2 }];
        ap();
        rifai();
        histCheck();
      });
      piu.disabled = p.mat.length >= 12;
      return [g, grp('Collegamenti: chi muove che cosa', ...righe, row(piu))];
    },
    effetti: () => [
      grp(
        'Effetti dentro il suono',
        kn(
          [
            { k: 'dist', l: 'Distorsione', min: 0, max: 1, f: perc },
            { k: 'cho', l: 'Coro', min: 0, max: 1, f: perc },
            { k: 'eco', l: 'Eco', min: 0, max: 1, f: perc },
            { k: 'ecoF', l: 'Ripetizioni', min: 0, max: 0.9, f: perc },
            { k: 'spa', l: 'Riverbero', min: 0, max: 1, f: perc },
            { k: 'spaL', l: 'Coda', min: 0.3, max: 6, f: ms2 },
          ],
          p.fx,
        ),
        row(
          el('span', 'plab', 'Tempo dell’eco'),
          pick(
            LV_DIV.slice(2),
            () => LV_DIV.reduce((m, x) => (Math.abs(+x[0] - p.fx.ecoT) < Math.abs(+m[0] - p.fx.ecoT) ? x : m))[0],
            v => {
              p.fx.ecoT = +v;
              ap();
            },
            'Tempo dell’eco',
          ),
        ),
      ),
      arpGrp(p, ap, LV_COL, 'gr'),
    ],
  };
  const tabs = el('div', 'lvt');
  [
    ['suono', 'Suono'],
    ['filtro', 'Filtro e volume'],
    ['movimento', 'Movimento'],
    ['effetti', 'Effetti e arpeggio'],
  ].forEach(([k, l]) => {
    const b = lvBtn(l, () => {
      LVT = k;
      rifai();
    });
    b.classList.toggle('on', LVT === k);
    b.setAttribute('aria-pressed', LVT === k);
    tabs.append(b);
  });
  const mac = el('div', 'lvm');
  p.mac.forEach((_, k) => {
    const d = el('div'),
      n = el('input', 'tname');
    n.value = p.macN[k];
    n.maxLength = 24;
    n.setAttribute('aria-label', 'Nome della macro ' + (k + 1));
    n.title = 'Nome della macro: si collega in «Movimento»';
    n.onchange = () => {
      p.macN[k] = n.value.trim() || 'Macro ' + (k + 1);
      rifai();
    };
    d.append(kr([{ k: String(k), l: ' ', min: 0, max: 1, f: perc, c: '#ffd86b' }], p.mac, ap, 'gr', 's'), n);
    mac.append(d);
  });
  return [
    row(
      lvBtn(
        'Sorpresa ▾',
        b =>
          popMenu(b, [
            [
              'Inventa un suono nuovo',
              [
                ['Qualsiasi', '', () => nuovo()],
                ...LV_TIPI.map(([k, l, s]) => [l, s, () => nuovo(k)]),
              ],
            ],
          ]),
        'Inventa un suono nuovo a caso',
        'acc',
      ),
      lvBtn(
        'Varia un po’',
        () => {
          lvVaria(p);
          ap();
          rifai();
          histCheck();
        },
        'Piccoli cambi al suono di adesso',
      ),
      lvBtn('▶ Ascolta', () => libPlay('leviatano', '', p)),
      el('span', 'sp'),
      lvBtn('Ricomincia', () => cambia(lvDef()), 'Torna al suono di partenza'),
    ),
    mac,
    tabs,
    ...T[LVT](),
  ];
  async function nuovo(tipo) {
    const q = lvSorpresa(tipo),
      gen = projGen;
    try {
      /* un miscuglio può uscire muto: allora se ne prova un altro */
      for (let g = 0; g < 4 && !(await lvLivella(q)); g++) Object.assign(q, lvSorpresa(tipo));
    } catch (_) {}
    if (gen !== projGen || tracks[i]?.inst !== p) return;
    cambia(q);
    libPlay('leviatano', '', p);
    status('Suono nuovo. «Annulla» riporta quello di prima, «Salva suono» lo tiene.', 'ok');
  }
}
/* rotella di modulazione della tastiera MIDI: muove la prima macro */
function lvRuota(x) {
  const i = instTrack(),
    p = tracks[i]?.inst;
  if (p?.k !== 'leviatano') return;
  p.mac[0] = clamp(x);
  E?.tr[i]?.inst?.set(p);
  refresh();
}

/* ---------- «I miei suoni»: restano in questo browser, per tutti i progetti ---------- */
const MIEI = { list: [], db: null },
  MI_CAT = ['Bassi', 'Lead', 'Pad e atmosfere', 'Tasti e campane', 'Arpeggi', 'Effetti', 'Batterie', 'Altro'],
  /* gli strumenti che si possono salvare e trasformare in audio */
  MI_OK = ['leviatano', 'sirena', 'galeone', 'ottocento', 'stiva', 'coro'];
const miDb = () =>
  MIEI.db ||
  (MIEI.db = new Promise((ok, no) => {
    const r = indexedDB.open('prt-miei-suoni', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('s', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => {
      MIEI.db = null;
      no(r.error);
    };
  }));
async function miTx(modo, f) {
  const db = await miDb();
  return new Promise((ok, no) => {
    const t = db.transaction('s', modo),
      r = f(t.objectStore('s'));
    t.oncomplete = () => ok(r?.result);
    t.onerror = t.onabort = () => no(t.error || new Error('archivio non disponibile'));
  });
}
const miChiudi = x => {
    if (x instanceof AudioBuffer)
      return { __ab: x.sampleRate, ch: [...Array(x.numberOfChannels)].map((_, c) => x.getChannelData(c).slice()) };
    if (x == null || typeof x !== 'object' || ArrayBuffer.isView(x)) return typeof x === 'function' ? undefined : x;
    if (Array.isArray(x)) return x.map(miChiudi);
    return Object.fromEntries(
      Object.entries(x)
        .filter(([, v]) => typeof v !== 'function')
        .map(([k, v]) => [k, miChiudi(v)]),
    );
  },
  miApri = x => {
    if (x == null || typeof x !== 'object' || ArrayBuffer.isView(x)) return x;
    if (Array.isArray(x)) return x.map(miApri);
    if (x.__ab) {
      const b = new AudioBuffer({ numberOfChannels: x.ch.length, length: x.ch[0].length, sampleRate: x.__ab });
      x.ch.forEach((d, c) => b.copyToChannel(d, c));
      return b;
    }
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, miApri(v)]));
  };
async function miCarica() {
  try {
    MIEI.list = ((await miTx('readonly', s => s.getAll())) || [])
      .filter(x => INST[x.k])
      .sort((a, b) => a.nome.localeCompare(b.nome));
  } catch (_) {
    MIEI.list = [];
  }
  wins.lib?.rebuild();
}
async function miSalva(k, p, nome, cat, id) {
  const r = { id: id || Date.now() + '-' + Math.random().toString(36).slice(2, 8), k, nome, cat, t: Date.now(), p };
  try {
    await miTx('readwrite', s => s.put(r));
  } catch (e) {
    status('Suono non salvato: ' + (e?.name === 'QuotaExceededError' ? 'spazio del browser finito.' : e.message), 'err');
    return false;
  }
  await miCarica();
  return true;
}
function openSalva(k, p, nome, cat, id) {
  wins.salvas?.remove();
  shell('salvas', {
    n: 'Salva suono',
    sk: 'ro',
    w: 400,
    title: id ? 'Rinomina suono' : 'Salva nei miei suoni',
    body: () => {
      const n = el('input'),
        c = el('select'),
        ok = el('button', 'acc'),
        gia = () => MIEI.list.find(x => x.nome.toLowerCase() === n.value.trim().toLowerCase() && x.id !== id),
        et = () => {
          ok.textContent = gia() ? 'Sostituisci quello che ha già questo nome' : 'Salva';
          ok.disabled = !n.value.trim();
        };
      n.type = 'text';
      n.value = nome;
      n.maxLength = 40;
      n.setAttribute('aria-label', 'Nome del suono');
      n.oninput = et;
      n.onkeydown = e => e.key === 'Enter' && ok.click();
      MI_CAT.forEach(x => c.add(new Option(x, x)));
      c.value = MI_CAT.includes(cat) ? cat : 'Altro';
      c.setAttribute('aria-label', 'Categoria');
      ok.onclick = async () => {
        const v = n.value.trim();
        if (!v) return;
        ok.disabled = true;
        const g = gia();
        const { k: _, ...q } = p;
        if (await miSalva(k, miChiudi(q), v, c.value, g ? g.id : id)) {
          if (g && id) await miElimina(id, true);
          wins.salvas?.remove();
          status('«' + v + '» è nei tuoi suoni: lo trovi in «Libreria suoni», in ogni progetto.', 'ok');
        } else ok.disabled = false;
      };
      et();
      setTimeout(() => n.select(), 30);
      return [
        row(n, c),
        row(ok),
        el('p', 'note', 'I tuoi suoni restano in questo browser. Per portarli su un altro computer usa «Scarica per condividere» nella libreria.'),
      ];
    },
  });
}
async function miElimina(id, zitto) {
  const x = MIEI.list.find(r => r.id === id);
  try {
    await miTx('readwrite', s => s.delete(id));
  } catch (e) {
    status('Suono non eliminato: ' + e.message, 'err');
    return;
  }
  await miCarica();
  if (!zitto) status('«' + x?.nome + '» eliminato dai tuoi suoni.', 'ok');
}
function miScarica(b, nome) {
  const a = el('a');
  a.href = URL.createObjectURL(b);
  a.download = nome.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'suono';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/* file da condividere: solo Leviathan, perché ogni suo valore viene ricontrollato quando si apre */
const f32b64 = d => {
    const i = new Int16Array(d.length);
    for (let k = 0; k < d.length; k++) i[k] = Math.round(clamp(d[k], -1, 1) * 32767);
    const u = new Uint8Array(i.buffer);
    let s = '';
    for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768));
    return btoa(s);
  },
  /* non oltre `max` campioni: 4 caratteri sono 3 byte, un campione 2 byte */
  b64f32 = (t, max) => {
    const s = atob(t.slice(0, Math.ceil((max * 2) / 3) * 4)),
      u = new Uint8Array(s.length & ~1);
    for (let k = 0; k < u.length; k++) u[k] = s.charCodeAt(k);
    return Float32Array.from(new Int16Array(u.buffer), x => x / 32767);
  };
function miEsporta(x) {
  const { _smp, ...p } = x.p,
    o = { tipo: 'prt-suono', v: 1, nome: x.nome, cat: x.cat, p };
  if (_smp) o.audio = { sr: _smp.__ab, ch: _smp.ch.map(f32b64) };
  miScarica(new Blob([JSON.stringify(o)], { type: 'application/json' }), x.nome + '.prtsuono');
}
async function miImporta(f) {
  try {
    if (f.size > 40e6) throw new Error('file troppo grande');
    const o = JSON.parse(await f.text());
    if (o?.tipo !== 'prt-suono' || !isObj(o.p)) throw new Error('non è un suono di PRT Studio');
    const p = JSON.parse(JSON.stringify(o.p));
    delete p._smp;
    if (isObj(o.audio) && Array.isArray(o.audio.ch) && o.audio.ch.length) {
      const sr = numIn(o.audio.sr, [8000, 192000], 48000),
        ch = o.audio.ch.slice(0, 2).map(t => b64f32(t, sr * 60)),
        n = Math.min(ch[0].length, sr * 60);
      if (n > 0 && ch.every(c => c.length === ch[0].length)) {
        p._smp = new AudioBuffer({ numberOfChannels: ch.length, length: n, sampleRate: sr });
        ch.forEach((c, i) => p._smp.copyToChannel(c.subarray(0, n), i));
      }
    }
    lvFix(p);
    const q = Object.fromEntries(Object.keys(lvDef()).map(k => [k, p[k]])),
      nome = (typeof o.nome === 'string' && o.nome.trim() ? o.nome.trim() : 'Suono').slice(0, 40);
    if (await miSalva('leviatano', miChiudi(q), nome, MI_CAT.includes(o.cat) ? o.cat : 'Altro'))
      status('«' + nome + '» aggiunto ai tuoi suoni.', 'ok');
  } catch (e) {
    status('«' + f.name + '» non si apre: ' + (e instanceof SyntaxError ? 'il file è rovinato' : e.message) + '.', 'err');
  }
}
/* sezione in cima alla libreria */
function miSezione(q) {
  const its = MIEI.list.filter(x => (x.nome + ' ' + x.cat + ' miei ' + INST[x.k].n).toLowerCase().includes(q.toLowerCase()));
  if (!its.length && q) return null;
  const sec = el('div', 'libc'),
    gr = el('div', 'libg');
  sec.append(el('div', 'pgt', 'I miei suoni · ' + its.length));
  its.forEach(x => {
    const it = el('div', 'libi'),
      pl = lvBtn('▶', () => libPlay(x.k, '', miApri(x.p)), 'Ascolta', 'ib libp'),
      ad = el('button', 'libn'),
      mn = lvBtn(
        '⋯',
        b =>
          popMenu(b, [
            [
              x.nome,
              [
                ['Rinomina…', '', () => openSalva(x.k, miApri(x.p), x.nome, x.cat, x.id)],
                ...(x.k === 'leviatano'
                  ? [['Scarica per condividere', 'un file da mandare a chi vuoi', () => miEsporta(x)]]
                  : []),
                [
                  'Elimina…',
                  '',
                  () =>
                    popMenu(b, [
                      [
                        'Eliminare «' + x.nome + '»? Non si può annullare.',
                        [
                          ['Elimina', '', () => miElimina(x.id)],
                          ['Tienilo', '', () => {}],
                        ],
                      ],
                    ]),
                ],
              ],
            ],
          ]),
        'Rinomina, scarica, elimina',
        'ib libp',
      );
    pl.setAttribute('aria-label', 'Ascolta ' + x.nome);
    mn.setAttribute('aria-label', 'Altro su ' + x.nome);
    ad.append(el('b', null, x.nome), el('span', null, x.cat + ' · ' + INST[x.k].n));
    ad.title = 'Aggiungi come nuova traccia';
    ad.onclick = () => libAdd(x.k, x.nome, miApri(x.p));
    it.append(pl, ad, mn);
    gr.append(it);
  });
  if (!its.length)
    gr.append(el('div', 'hint', 'Ancora vuoto: apri uno strumento, crea il tuo suono e premi «Salva suono…».'));
  sec.append(gr);
  return sec;
}
/* pulsanti comuni a tutti gli strumenti */
function suonoRow(i) {
  const t = tracks[i],
    p = t.inst;
  if (!MI_OK.includes(p.k)) return [];
  const fai = dove => async () => {
    const nome = t.name.slice(0, 40);
    status('Preparo l’audio di «' + nome + '»…');
    let b = null;
    const gen = projGen;
    try {
      await ensure();
      b = await suonoRender(p, suNota(p));
    } catch (e) {
      console.error(e);
    }
    if (gen !== projGen) return;
    if (!b) {
      status('Questo suono è muto: controlla livelli e filtro.', 'err');
      return;
    }
    if (dove === 'wav') miScarica(new Blob([wav(b)], { type: 'audio/wav' }), nome + '.wav');
    else if (dove === 'passi') {
      addOneShot(b, nome);
      if (!wins.beat?.isConnected) openSteps();
    } else {
      addTrack(null);
      tracks[sel].name = (nome + ' audio').slice(0, 40);
      addRegion(sel, b, pos, nome);
      renderAll();
    }
    histCheck();
    status(
      {
        wav: '«' + nome + '.wav» scaricato: vale in qualsiasi programma.',
        passi: '«' + nome + '» è una riga nuova dello step sequencer.',
        traccia: '«' + nome + '» è un pezzo audio: doppio clic per tagliarlo o allungarlo.',
      }[dove],
      'ok',
    );
  };
  return [
    row(
      lvBtn(
        'Salva suono…',
        () => openSalva(p.k, p, t.name, p.k === 'ottocento' || p.o?.[0]?.oct < 0 ? 'Bassi' : 'Altro'),
        'Lo ritrovi in «Libreria suoni», in ogni progetto',
      ),
      lvBtn(
        'Trasforma in audio ▾',
        b =>
          popMenu(b, [
            [
              'Una nota di questo suono diventa un file audio',
              [
                ['Nelle tracce, al cursore', 'da tagliare, allungare, rovesciare', fai('traccia')],
                ['Nello step sequencer', 'un colpo per ogni passo', fai('passi')],
                ['Scarica WAV', 'per usarlo dove vuoi', fai('wav')],
              ],
            ],
          ]),
        'Usa il suono come campione',
      ),
    ),
  ];
}

INST.leviatano = {
  n: 'Leviathan',
  s: 'Crea suoni tuoi da zero: onde disegnate, campioni, movimento ed effetti',
  sk: 'lv',
  w: 860,
  def: lvDef,
  pre: LV_PRE,
  mk: lvInst,
  ui: lvUi,
};
LIB.unshift([
  'Suoni nuovi con Leviathan',
  Object.keys(LV_PRE).map(n => ['leviatano', n]),
]);
miCarica();
