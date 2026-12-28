/* ===== Scrivere musica: tastiera visibile, piano roll, Beat a passi ===== */

/* chiave che ritrova un pezzo dopo annulla/ripeti, che sostituisce le tracce con copie.
   Non va nel salvataggio né nella firma delle modifiche */
let ridN = 0;
const ridNew = () => 'r' + ++ridN;
const ridOf = r => r.rid || (r.rid = ridNew());
/* i pezzi copiati (duplica, taglia) partono con la chiave dell'originale: qui ne ricevono una nuova */
function ridAll() {
  const seen = new Set();
  tracks.forEach(t =>
    t.regions.forEach(r => {
      if (!r.rid || seen.has(r.rid)) r.rid = ridNew();
      seen.add(r.rid);
    }),
  );
}
function ridFind(id) {
  if (!id) return null;
  for (let i = 0; i < tracks.length; i++) {
    const r = tracks[i].regions.find(x => x.rid === id);
    if (r) return { i, t: tracks[i], r };
  }
  return null;
}
const isDrum = t => t?.inst?.k === 'tamburo';
const barLen = () => beat() * 4;
const barAt = t => Math.floor(t / barLen() + 1e-4) * barLen();

/* ---------- tastiera ---------- */
const KB = { hold: new Map(), sig: '' };
function kbSynth() {
  addTrack('sirena', true);
  status('Ho aggiunto una traccia synth per suonare. «Annulla» la toglie.', 'ok');
  return sel;
}
const kbNote = k => (isDrum(tracks[instTrack()]) ? 36 : kbdOct * 12 + 12) + KMAP[k];
/* la nota si spegne con il tasto che l'ha accesa, anche se nel frattempo cambiano ottava o traccia */
function kbKey(k, on) {
  if (on) {
    if (KB.hold.has(k)) return;
    const n = kbNote(k);
    KB.hold.set(k, n);
    noteOn(n);
  } else if (KB.hold.has(k)) {
    const n = KB.hold.get(k);
    KB.hold.delete(k);
    noteOff(n);
  }
}
const kbFree = () => [...KB.hold.keys()].forEach(k => kbKey(k, false));
function kbOct(d) {
  kbdOct = clamp(kbdOct + d, 1, 7);
  kbPanel();
  status('Ottava ' + kbdOct, 'ok');
}
const kbOpen = () => !$('#kbp').classList.contains('hide');
function kbShow(on) {
  $('#kbp').classList.toggle('hide', !on);
  document.body.classList.toggle('con-kb', on);
  kbdOn = on;
  if (!on) kbFree();
  $('#kbdB').classList.toggle('on', on);
  KB.sig = '';
  kbPanel();
  draw();
  cullAll();
  if (on)
    status(
      'Suona con il mouse o con le lettere A W S E D F… Z e X cambiano ottava. Le altre scorciatoie a lettera sono sospese.',
      'ok',
    );
}
function kbUse(i) {
  sel = i;
  if (tracks.some((t, j) => j !== i && t.arm && t.inst)) tracks.forEach((t, j) => (t.arm = j === i));
  renderAll();
}
function kbRec() {
  if (recording) {
    stop();
    return;
  }
  const i = instTrack() < 0 ? kbSynth() : instTrack();
  tracks.forEach((t, j) => (t.arm = j === i));
  sel = i;
  renderAll();
  record();
}
function kbPanel() {
  if (!kbOpen()) return;
  const P = $('#kbp'),
    ti = instTrack(),
    T = tracks[ti],
    dr = isDrum(T),
    W = P.clientWidth || innerWidth,
    nO = clamp(Math.floor(W / 238), 1, 7),
    base = kbdOct * 12 + 12,
    lo = clamp(base - 12 * Math.floor((nO - 1) / 2), 12, 120 - 12 * nO),
    sig = [
      ti,
      dr ? T.inst.pads.map(p => p.name).join() : lo + ':' + nO + ':' + base,
      tracks.map(t => (t.inst ? t.name : '')).join('|'),
      kbdOn,
    ].join('§');
  if (sig === KB.sig) return;
  KB.sig = sig;
  const who = el('select');
  who.setAttribute('aria-label', 'Traccia da suonare');
  if (ti < 0) who.add(new Option('synth nuovo (alla prima nota)', ''));
  tracks.forEach((t, i) => t.inst && who.add(new Option(t.name, i)));
  who.add(new Option('+ Nuovo synth', 'sirena'));
  who.add(new Option('+ Nuovo Leviathan (crea suoni)', 'leviatano'));
  who.add(new Option('+ Nuova Drum Machine', 'tamburo'));
  who.value = ti < 0 ? '' : String(ti);
  who.onchange = () => {
    if (INST[who.value]) {
      addTrack(who.value, true);
      kbUse(sel);
    } else if (who.value !== '') kbUse(+who.value);
    who.blur();
  };
  const bt = (l, f, al, c) => {
    const b = el('button', c || 'mini', l);
    b.onclick = () => {
      f();
      b.blur();
    };
    if (al) {
      b.title = al;
      b.setAttribute('aria-label', al);
    }
    return b;
  };
  const let1 = tgl(
    'Lettere del computer',
    () => kbdOn,
    v => {
      kbdOn = v;
      if (!v) kbFree();
    },
  );
  const top = row(
    el('b', null, 'Tastiera'),
    el('span', 'plab', 'suona'),
    who,
    ...(dr
      ? []
      : [
          bt('−', () => kbOct(-1), 'Ottava più bassa (Z)'),
          el('span', 'plab', 'ottava ' + kbdOct),
          bt('+', () => kbOct(1), 'Ottava più alta (X)'),
        ]),
    let1,
    bt('● Registra le note', kbRec, 'Registra ciò che suoni su questa traccia, dalla posizione del cursore', 'kbrec'),
    el('span', 'sp'),
    bt('×', () => kbShow(false), 'Chiudi la tastiera', 'ib'),
  );
  const K = el('div', 'kbd big' + (dr ? ' pads16' : '')),
    lett = Object.fromEntries(Object.entries(KMAP).map(([k, v]) => [v, k.toUpperCase()]));
  if (dr)
    T.inst.pads.forEach((p, k) => {
      const b = el('div', 'kb p');
      b.dataset.n = 36 + k;
      b.append(el('span', null, p.name), el('i', null, lett[k]));
      K.append(b);
    });
  else
    for (let n = lo; n < lo + nO * 12 + 1; n++) {
      const bl = [1, 3, 6, 8, 10].includes(n % 12),
        b = el('div', bl ? 'kb b' : 'kb w');
      b.dataset.n = n;
      if (lett[n - base]) b.append(el('i', null, lett[n - base]));
      if (n % 12 === 0) b.append(el('span', null, NOTE(n)));
      K.append(b);
    }
  let cur = null;
  const hit = ev => {
      const k = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('#kbp [data-n]');
      if (!k) return null;
      const q = k.getBoundingClientRect(),
        h = k.classList.contains('b') ? q.height * 0.62 : q.height;
      return [+k.dataset.n, clamp(0.45 + ((ev.clientY - q.top) / h) * 0.5, 0.3, 1)];
    },
    off = () => {
      if (cur != null) noteOff(cur);
      cur = null;
    };
  K.onpointerdown = ev => {
    if (ev.button) return;
    ev.preventDefault();
    const h = hit(ev);
    if (!h) return;
    try {
      K.setPointerCapture(ev.pointerId);
    } catch (_) {}
    cur = h[0];
    noteOn(cur, h[1]);
  };
  K.onpointermove = ev => {
    if (cur == null) return;
    const h = hit(ev);
    if (!h || h[0] === cur) return;
    noteOff(cur);
    cur = h[0];
    noteOn(cur, h[1]);
  };
  K.onpointerup = K.onpointercancel = off;
  P.replaceChildren(top, K);
}

/* ---------- piano roll ---------- */
const RSC = {
  maggiore: [0, 2, 4, 5, 7, 9, 11],
  minore: [0, 2, 3, 5, 7, 8, 10],
  'minore armonica': [0, 2, 3, 5, 7, 8, 11],
  'minore melodica': [0, 2, 3, 5, 7, 9, 11],
  dorica: [0, 2, 3, 5, 7, 9, 10],
  frigia: [0, 1, 3, 5, 7, 8, 10],
  lidia: [0, 2, 4, 6, 7, 9, 11],
  misolidia: [0, 2, 4, 5, 7, 9, 10],
  locria: [0, 1, 3, 5, 6, 8, 10],
  'pentatonica maggiore': [0, 2, 4, 7, 9],
  'pentatonica minore': [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
};
const NOMI12 = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const GRID = [
  [4, 'Battuta'],
  [1, '1/4'],
  [0.5, '1/8'],
  [0.25, '1/16'],
  [0.125, '1/32'],
  [0.0625, '1/64'],
  [1 / 3, '1/8 terzine'],
  [1 / 6, '1/16 terzine'],
  [0, 'Libera'],
];
const ROLL = {
  id: null,
  tool: 'penna',
  g: 0.25,
  acc: '',
  key: 0,
  sc: '',
  lock: false,
  gh: true,
  z: 72,
  rh: 15,
  d: 0.25,
  v: 0.85,
  sel: new Set(),
  clip: null,
  act: false,
  fol: true,
  ui: null,
};
try {
  const s = JSON.parse(localStorage.getItem('prt-roll') || '{}');
  if (GRID.some(x => x[0] === s.g)) ROLL.g = s.g;
  if (s.z >= 12 && s.z <= 400) ROLL.z = s.z;
  if (s.rh >= 8 && s.rh <= 30) ROLL.rh = s.rh;
  if (typeof s.gh === 'boolean') ROLL.gh = s.gh;
} catch (_) {}
const rollMem = () => {
  try {
    localStorage.setItem('prt-roll', JSON.stringify({ g: ROLL.g, z: ROLL.z, rh: ROLL.rh, gh: ROLL.gh }));
  } catch (_) {}
};
const rollReg = () => {
  const q = ridFind(ROLL.id);
  return q?.r.notes ? q : null;
};
const inSc = n => !ROLL.sc || RSC[ROLL.sc].includes((((n - ROLL.key) % 12) + 12) % 12);
function toSc(n) {
  if (!ROLL.lock || !ROLL.sc) return n;
  for (let d = 0; d < 7; d++) {
    if (inSc(n - d)) return n - d;
    if (inSc(n + d)) return n + d;
  }
  return n;
}
/* le note di un accordo a partire dalla nota premuta */
function rollChord(n) {
  if (!ROLL.acc) return [n];
  if (ROLL.acc !== '@') return QUAL[ROLL.acc === '#' ? '' : ROLL.acc].map(x => n + x);
  const o = [n];
  let m = n;
  while (o.length < 3) {
    let k = 0;
    while (k < 2) if (inSc(++m)) k++;
    o.push(m);
  }
  return o;
}
/* tonalità più probabile dalle note (profili di Krumhansl) */
function findKey(notes) {
  const h = Array(12).fill(0),
    MA = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    MI = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    cor = (P, k) => {
      const mp = P.reduce((a, b) => a + b) / 12,
        mh = h.reduce((a, b) => a + b) / 12;
      let a = 0,
        b = 0,
        c = 0;
      for (let i = 0; i < 12; i++) {
        const x = P[i] - mp,
          y = h[(i + k) % 12] - mh;
        a += x * y;
        b += x * x;
        c += y * y;
      }
      return a / Math.sqrt(b * c || 1);
    };
  notes.forEach(x => (h[((x.n % 12) + 12) % 12] += Math.min(2, x.d) + 0.05));
  let best = null;
  for (let k = 0; k < 12; k++)
    [
      ['maggiore', MA],
      ['minore', MI],
    ].forEach(([sc, P]) => {
      const s = cor(P, k);
      if (!best || s > best.s) best = { s, k, sc };
    });
  return best;
}
/* il pezzo si allunga da solo, a battute intere, quando una nota esce dalla fine */
function rollGrow(r) {
  const e = r.notes.reduce((m, x) => Math.max(m, x.t + x.d), 0),
    B = barLen();
  if (e <= r.len + 1e-3) return;
  const o = r.start + r.len;
  r.len = Math.ceil(e / B - 1e-3) * B;
  if (C.on && Math.abs(C.a - r.start) < 1e-3 && Math.abs(C.b - o) < 1e-3) C.b = r.start + r.len;
}
function rollGeo(q) {
  const U = ROLL.ui,
    b = beat(),
    dr = isDrum(q.t),
    lo = dr ? 36 : 12,
    hi = dr ? 52 : 121,
    rh = dr ? Math.max(20, ROLL.rh) : ROLL.rh,
    KW = dr ? 104 : 52,
    TOP = 20,
    sx = U.w.scrollLeft,
    sy = U.w.scrollTop,
    end = Math.max(
      q.r.len,
      q.r.notes.reduce((m, x) => Math.max(m, x.t + x.d), 0),
    );
  return {
    b,
    dr,
    lo,
    hi,
    rh,
    KW,
    TOP,
    tot: Math.ceil(end / b / 4 - 1e-3) * 4 + 8,
    X: t => KW + (t / b) * ROLL.z - sx,
    T: x => ((x - KW + sx) / ROLL.z) * b,
    Y: n => TOP + (hi - 1 - n) * rh - sy,
    N: y => clamp(hi - 1 - Math.floor((y - TOP + sy) / rh), lo, hi - 1),
    G: ROLL.g * b,
  };
}
const snapR = (t, G, f = Math.round) => (G > 0 ? f(t / G + (f === Math.floor ? 1e-4 : 0)) * G : t);
function rollSize() {
  const U = ROLL.ui,
    q = rollReg();
  if (!U || !q) return;
  const g = rollGeo(q);
  U.sp.style.width = Math.max(U.w.clientWidth, g.KW + g.tot * ROLL.z) + 'px';
  U.sp.style.height = g.TOP + (g.hi - g.lo) * g.rh + 'px';
  U.c.style.width = U.w.clientWidth + 'px';
  U.c.style.height = U.w.clientHeight + 'px';
  U.v.style.width = U.w.clientWidth + 'px';
}
function rollPaint() {
  const U = ROLL.ui;
  if (!U?.c.isConnected) return;
  const q = rollReg(),
    [g, W, H] = fit(U.c);
  if (!q) {
    g.fillStyle = '#17181b';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#c7c7cb';
    g.font = '500 13px Inter,sans-serif';
    g.fillText('Questo pezzo non c’è più. Fai doppio clic su un altro pezzo di note.', 20, 40);
    return;
  }
  const { t, r } = q,
    s = rollGeo(q),
    n0 = s.N(H),
    n1 = s.N(s.TOP);
  if (ROLL.sel.size) {
    const S = new Set(r.notes);
    ROLL.sel.forEach(x => S.has(x) || ROLL.sel.delete(x));
  }
  g.fillStyle = '#17181b';
  g.fillRect(0, 0, W, H);
  /* righe: le note della scala sono più chiare, la tonica ha un filo di colore */
  for (let n = n0; n <= n1; n++) {
    const y = s.Y(n),
      bk = [1, 3, 6, 8, 10].includes(n % 12);
    g.fillStyle = s.dr ? (n % 2 ? '#1b1c20' : '#1e1f24') : ROLL.sc ? (inSc(n) ? '#22242b' : '#131417') : bk ? '#16171a' : '#1e1f24';
    g.fillRect(s.KW, y, W, s.rh);
    if (ROLL.sc && !s.dr && (n - ROLL.key) % 12 === 0) {
      g.fillStyle = '#4d7fd126';
      g.fillRect(s.KW, y, W, s.rh);
    }
    g.fillStyle = '#0f1012';
    g.fillRect(s.KW, y + s.rh - 1, W, 1);
  }
  const xe = s.X(r.len),
    g1 = ROLL.g || 0.25,
    st1 = g1 * ROLL.z >= 7 ? g1 : ROLL.z >= 7 ? 1 : 4,
    k0 = Math.max(0, Math.floor(s.T(s.KW) / s.b / st1));
  for (let k = k0; ; k++) {
    const bt = k * st1,
      x = Math.round(s.X(bt * s.b)) + 0.5;
    if (x > W) break;
    const bar = Math.abs(bt / 4 - Math.round(bt / 4)) < 1e-6,
      q4 = Math.abs(bt - Math.round(bt)) < 1e-6;
    g.fillStyle = bar ? '#4a4c55' : q4 ? '#30323a' : '#26272d';
    g.fillRect(x, s.TOP, 1, H);
  }
  if (xe < W) {
    g.fillStyle = '#0009';
    g.fillRect(Math.max(s.KW, xe), s.TOP, W, H);
  }
  /* note delle altre tracce, in trasparenza */
  if (ROLL.gh && !s.dr)
    tracks.forEach(t2 => {
      if (!t2.inst || isDrum(t2) || t2.mute) return;
      t2.regions.forEach(r2 => {
        if (r2 === r || !r2.notes || r2.start > r.start + s.tot * s.b || r2.start + r2.len < r.start) return;
        g.fillStyle = safeCol(t2.color);
        g.globalAlpha = 0.24;
        r2.notes.forEach(x => {
          if (x.t >= r2.len) return;
          const x0 = s.X(r2.start + x.t - r.start),
            w = Math.max(3, (x.d / s.b) * ROLL.z);
          if (x0 > W || x0 + w < s.KW || x.n < n0 || x.n > n1) return;
          g.fillRect(x0, s.Y(x.n) + 2, w - 1, s.rh - 4);
        });
        g.globalAlpha = 1;
      });
    });
  g.font = '600 9px Inter,sans-serif';
  r.notes.forEach(x => {
    if (x.n < n0 || x.n > n1) return;
    const x0 = s.X(x.t),
      w = Math.max(4, (x.d / s.b) * ROLL.z);
    if (x0 > W || x0 + w < s.KW) return;
    const y = s.Y(x.n),
      on = ROLL.sel.has(x);
    g.globalAlpha = x.t >= r.len ? 0.35 : 1;
    g.fillStyle = on ? '#ffffff' : mix(safeCol(t.color), x.v > 0.5 ? 255 : 0, Math.abs(x.v - 0.5) * 0.5);
    g.fillRect(x0 + 0.5, y + 1, w - 1, s.rh - 2);
    g.strokeStyle = on ? safeCol(t.color) : '#000a';
    g.lineWidth = on ? 2 : 1;
    g.strokeRect(x0 + 1, y + 1.5, w - 2, s.rh - 3);
    if (w > 26 && s.rh >= 13 && !s.dr) {
      g.fillStyle = '#101113';
      g.fillText(NOTE(x.n), x0 + 5, y + s.rh / 2 + 3);
    }
    g.globalAlpha = 1;
  });
  g.lineWidth = 1;
  if (ROLL.box) {
    const [a, b2, c, d] = ROLL.box;
    g.fillStyle = '#4d7fd133';
    g.fillRect(Math.min(a, c), Math.min(b2, d), Math.abs(c - a), Math.abs(d - b2));
    g.strokeStyle = '#7ea6ec';
    g.strokeRect(Math.min(a, c) + 0.5, Math.min(b2, d) + 0.5, Math.abs(c - a), Math.abs(d - b2));
  }
  /* righello */
  g.fillStyle = '#2b2b2e';
  g.fillRect(0, 0, W, s.TOP);
  g.font = '500 11px Inter,sans-serif';
  for (let k = Math.max(0, Math.floor(s.T(s.KW) / s.b / 4)); ; k++) {
    const x = Math.round(s.X(k * 4 * s.b)) + 0.5;
    if (x > W) break;
    g.fillStyle = '#6d6d72';
    g.fillRect(x, 0, 1, s.TOP);
    g.fillStyle = k * 4 * s.b < r.len - 1e-3 ? '#dcdcdc' : '#77777c';
    g.fillText(String(k + 1), x + 4, 14);
  }
  const ph = s.X(now() - r.start);
  if (ph >= s.KW - 1 && ph < W) {
    g.fillStyle = '#fff';
    g.fillRect(Math.round(ph), 0, 1, H);
  }
  /* tasti */
  for (let n = n0; n <= n1; n++) {
    const y = s.Y(n),
      bk = [1, 3, 6, 8, 10].includes(n % 12);
    g.fillStyle = n === ROLL.kn ? '#4d7fd1' : s.dr ? '#26272b' : bk ? '#1c1c1f' : '#dcdce0';
    g.fillRect(0, y, s.KW - 2, s.rh - 1);
    if (s.dr) {
      g.fillStyle = '#d6d6da';
      g.font = '500 11px Inter,sans-serif';
      g.fillText((t.inst.pads[n - 36]?.name || '').slice(0, 17), 6, y + s.rh / 2 + 3.5);
    } else if (n % 12 === 0 || (s.rh >= 13 && !bk)) {
      g.fillStyle = n % 12 === 0 ? '#111' : '#77777c';
      g.font = (n % 12 === 0 ? '700' : '500') + ' 9px Inter,sans-serif';
      g.fillText(NOTE(n), s.KW - 28, y + s.rh / 2 + 3);
    }
  }
  g.fillStyle = '#0d0d0e';
  g.fillRect(s.KW - 2, 0, 2, H);
  g.fillStyle = '#2b2b2e';
  g.fillRect(0, 0, s.KW - 2, s.TOP);
  /* volume delle note */
  const [v, VW, VH] = fit(U.v);
  v.fillStyle = '#121315';
  v.fillRect(0, 0, VW, VH);
  r.notes.forEach(x => {
    const x0 = s.X(x.t),
      h = x.v * (VH - 6);
    if (x0 < s.KW - 3 || x0 > VW) return;
    v.fillStyle = ROLL.sel.has(x) ? '#fff' : safeCol(t.color);
    v.fillRect(x0, VH - h, 4, h);
    v.fillRect(x0 - 1, VH - h, 7, 2);
  });
  v.fillStyle = '#1d1d1f';
  v.fillRect(0, 0, s.KW - 2, VH);
  v.fillStyle = '#b9b9be';
  v.font = '500 11px Inter,sans-serif';
  v.fillText('Volume', 6, 16);
}
/* dopo una modifica: misure, disegno, arrangiamento */
function rollDone() {
  const q = rollReg();
  if (q) rollGrow(q.r);
  rollSize();
  rollPaint();
  draw();
  renderInsp();
}
const rollSel = r => (ROLL.sel.size ? r.notes.filter(x => ROLL.sel.has(x)) : r.notes);
function rollHear(n, v = 0.8) {
  const q = rollReg();
  if (!q) return;
  ensure().then(() => E?.tr[q.i]?.inst?.note(ctx.currentTime + 0.01, n, v, 0.22));
}
function rollPlay() {
  const q = rollReg();
  if (!q || recBusy()) return;
  const mine = C.on && Math.abs(C.a - q.r.start) < 1e-3 && Math.abs(C.b - q.r.start - q.r.len) < 1e-3;
  if (playing) {
    stop();
    if (mine) return;
  }
  C.a = q.r.start;
  C.b = q.r.start + q.r.len;
  C.on = true;
  $('#cyc').classList.add('on');
  pos = C.a;
  ROLL.fol = true;
  play().then(refresh);
}
/* accordi: note che partono insieme (entro 30 ms) */
function rollGroups(L) {
  const o = [];
  [...L]
    .sort((a, b) => a.t - b.t || a.n - b.n)
    .forEach(x => {
      const g = o[o.length - 1];
      if (g && x.t - g[0].t < 0.03) g.push(x);
      else o.push([x]);
    });
  return o;
}
const ROPS = {
  quant(r, L, G, k = 1) {
    L.forEach(x => (x.t = Math.max(0, x.t + (Math.round(x.t / G) * G - x.t) * k)));
  },
  quant5: (r, L, G) => ROPS.quant(r, L, G, 0.5),
  quantL(r, L, G) {
    ROPS.quant(r, L, G);
    L.forEach(x => (x.d = Math.max(G, Math.round(x.d / G) * G)));
  },
  human(r, L) {
    L.forEach(x => {
      x.t = Math.max(0, x.t + (Math.random() - 0.5) * 0.022);
      x.v = clamp(x.v + (Math.random() - 0.5) * 0.18, 0.1, 1);
    });
  },
  legato(r, L) {
    const g = rollGroups(L);
    g.forEach((c, i) => {
      const e = i + 1 < g.length ? g[i + 1][0].t : Math.max(r.len, c[0].t + c[0].d);
      c.forEach(x => (x.d = Math.max(0.03, e - x.t)));
    });
  },
  stacc: (r, L) => L.forEach(x => (x.d = Math.max(0.03, x.d / 2))),
  tempo(r, L, G, k) {
    const a = Math.min(...L.map(x => x.t));
    L.forEach(x => {
      x.t = a + (x.t - a) * k;
      x.d = Math.max(0.02, x.d * k);
    });
  },
  x2: (r, L, G) => ROPS.tempo(r, L, G, 2),
  x05: (r, L, G) => ROPS.tempo(r, L, G, 0.5),
  chop(r, L, G, up) {
    L.forEach(x => {
      const k = Math.min(256, Math.round(x.d / G));
      if (k < 2) return;
      const d = x.d / k,
        v = x.v;
      for (let j = 1; j < k; j++) {
        const y = { ...x, t: x.t + j * d, d, v: up ? clamp(v * (0.45 + (0.55 * j) / (k - 1))) : v };
        r.notes.push(y);
        if (ROLL.sel.size) ROLL.sel.add(y);
      }
      x.d = d;
      if (up) x.v = v * 0.45;
    });
  },
  roll: (r, L, G) => ROPS.chop(r, L, Math.min(G, beat() / 8), true),
  glue(r, L) {
    const by = {};
    L.forEach(x => (by[x.n] = by[x.n] || []).push(x));
    const via = new Set();
    Object.values(by).forEach(a => {
      a.sort((x, y) => x.t - y.t);
      let c = a[0];
      a.slice(1).forEach(x => {
        if (ROLL.sel.size || x.t <= c.t + c.d + 0.03) {
          c.d = Math.max(c.d, x.t + x.d - c.t);
          via.add(x);
        } else c = x;
      });
    });
    r.notes = r.notes.filter(x => !via.has(x));
  },
  up: (r, L) => L.every(x => x.n + 12 <= 120) && L.forEach(x => (x.n += 12)),
  down: (r, L) => L.every(x => x.n - 12 >= 12) && L.forEach(x => (x.n -= 12)),
  scale(r, L) {
    const l = ROLL.lock;
    ROLL.lock = true;
    L.forEach(x => (x.n = toSc(x.n)));
    ROLL.lock = l;
  },
  arp(r, L, G, m) {
    const via = new Set(),
      add = [];
    rollGroups(L).forEach(c => {
      if (c.length < 2) return;
      const p = c.map(x => x.n).sort((a, b) => (m === 'giu' ? b - a : a - b)),
        s = m === 'sugiu' && p.length > 2 ? p.concat(p.slice(1, -1).reverse()) : p,
        a = c[0].t,
        e = Math.max(...c.map(x => x.t + x.d)),
        k = Math.max(p.length, Math.round((e - a) / G));
      for (let j = 0; j < Math.min(k, 512); j++) add.push({ t: a + j * G, d: G * 0.95, n: s[j % s.length], v: c[0].v });
      c.forEach(x => via.add(x));
    });
    if (!add.length) return 'Servono accordi: almeno due note che partono insieme.';
    r.notes = r.notes.filter(x => !via.has(x)).concat(add);
    if (ROLL.sel.size) ROLL.sel = new Set(add);
  },
  arpU: (r, L, G) => ROPS.arp(r, L, G, 'su'),
  arpD: (r, L, G) => ROPS.arp(r, L, G, 'giu'),
  arpX: (r, L, G) => ROPS.arp(r, L, G, 'sugiu'),
  strum(r, L) {
    const g = rollGroups(L).filter(c => c.length > 1);
    if (!g.length) return 'Servono accordi: almeno due note che partono insieme.';
    g.forEach(c =>
      c.forEach((x, j) => {
        const o = j * 0.022;
        x.t += o;
        x.d = Math.max(0.05, x.d - o);
        x.v = clamp(x.v * (1 - j * 0.04), 0.1, 1);
      }),
    );
  },
  rev(r, L) {
    const a = Math.min(...L.map(x => x.t)),
      b = Math.max(...L.map(x => x.t + x.d));
    L.forEach(x => (x.t = Math.max(0, a + b - x.t - x.d)));
  },
  flip(r, L) {
    const n = L.map(x => x.n),
      s = Math.min(...n) + Math.max(...n);
    L.forEach(x => (x.n = toSc(s - x.n)));
  },
  same: (r, L) => L.forEach(x => (x.v = 0.85)),
  ramp(r, L, G, a, b) {
    const t0 = Math.min(...L.map(x => x.t)),
      t1 = Math.max(...L.map(x => x.t));
    L.forEach(x => (x.v = a + ((b - a) * (x.t - t0)) / (t1 - t0 || 1)));
  },
  cresc: (r, L, G) => ROPS.ramp(r, L, G, 0.3, 1),
  dimin: (r, L, G) => ROPS.ramp(r, L, G, 1, 0.3),
  rnd: (r, L) => L.forEach(x => (x.v = 0.45 + Math.random() * 0.5)),
};
function rollOp(k) {
  const q = rollReg();
  if (!q) return;
  const L = rollSel(q.r);
  if (!L.length) {
    status('Non ci sono note da modificare.', 'err');
    return;
  }
  const e = ROPS[k](q.r, L, (ROLL.g || 0.25) * beat());
  if (typeof e === 'string') status(e, 'err');
  rollDone();
}
function rollMenu(a) {
  const O = (l, k, s) => [l, s || '', () => rollOp(k)];
  popMenu(a, [
    [
      'Tempo',
      [
        O('Quantizza', 'quant', 'porta l’inizio delle note sulla griglia'),
        O('Quantizza a metà', 'quant5', 'più naturale'),
        O('Quantizza anche la durata', 'quantL'),
        O('Umanizza', 'human', 'piccole differenze di tempo e volume'),
        O('Lega le note', 'legato', 'ognuna dura fino alla successiva'),
        O('Note corte', 'stacc', 'metà durata'),
        O('Il doppio più lento', 'x2'),
        O('Il doppio più veloce', 'x05'),
      ],
    ],
    [
      'Note',
      [
        O('Spezzetta', 'chop', 'divide sulla griglia'),
        O('Rullata', 'roll', 'colpi veloci sempre più forti'),
        O('Unisci', 'glue', 'stessa nota, una sola lunga'),
        O('Un’ottava su', 'up'),
        O('Un’ottava giù', 'down'),
        O('Porta nella scala', 'scale', 'usa tonica e scala scelte'),
        O('Al contrario nel tempo', 'rev'),
        O('Capovolgi in altezza', 'flip'),
      ],
    ],
    [
      'Accordi',
      [
        O('Arpeggio in su', 'arpU', 'una nota per ogni passo della griglia'),
        O('Arpeggio in giù', 'arpD'),
        O('Arpeggio su e giù', 'arpX'),
        O('Strimpella', 'strum', 'come su una chitarra'),
      ],
    ],
    [
      'Volume',
      [
        O('Tutte uguali', 'same'),
        O('Crescendo', 'cresc'),
        O('Diminuendo', 'dimin'),
        O('Casuale', 'rnd'),
      ],
    ],
  ]);
}
function rollZoom(z, px) {
  const U = ROLL.ui,
    q = rollReg();
  if (!U || !q) return;
  const g = rollGeo(q),
    x = px ?? g.KW + (U.w.clientWidth - g.KW) / 2,
    bt = g.T(x) / g.b;
  ROLL.z = clamp(z, 12, 400);
  rollSize();
  U.w.scrollLeft = bt * ROLL.z - (x - g.KW);
  rollMem();
  rollPaint();
}
function rollFit() {
  const U = ROLL.ui,
    q = rollReg();
  if (!U || !q) return;
  const g = rollGeo(q),
    N = q.r.notes;
  ROLL.z = clamp((U.w.clientWidth - g.KW - 8) / Math.max(1, q.r.len / g.b), 12, 400);
  rollSize();
  U.w.scrollLeft = 0;
  if (!g.dr) {
    const c = N.length ? (Math.min(...N.map(x => x.n)) + Math.max(...N.map(x => x.n))) / 2 : 62;
    U.w.scrollTop = (g.hi - 1 - c) * g.rh - (U.w.clientHeight - g.TOP) / 2 + g.rh / 2;
  }
  rollMem();
  refresh();
}
function rollCopy(cut) {
  const q = rollReg();
  if (!q || !ROLL.sel.size) return false;
  const L = rollSel(q.r),
    b = beat(),
    /* si copia dall'inizio della battuta, così incollando la frase resta a tempo */
    a = barAt(Math.min(...L.map(x => x.t)));
  ROLL.clip = L.map(x => ({ ...x, t: (x.t - a) / b, d: x.d / b }));
  if (cut) {
    q.r.notes = q.r.notes.filter(x => !ROLL.sel.has(x));
    ROLL.sel.clear();
  }
  status(L.length + (L.length === 1 ? ' nota copiata.' : ' note copiate.'), 'ok');
  return true;
}
function rollPaste() {
  const q = rollReg();
  if (!q || !ROLL.clip?.length) return;
  const b = beat(),
    p = now() - q.r.start,
    a = p >= 0 && p < q.r.len ? barAt(p) : 0,
    N = ROLL.clip.map(x => ({ ...x, t: a + x.t * b, d: x.d * b }));
  q.r.notes.push(...N);
  ROLL.sel = new Set(N);
}
function rollDup() {
  const q = rollReg();
  if (!q || !ROLL.sel.size) return;
  const L = rollSel(q.r),
    G = (ROLL.g || 0.25) * beat(),
    a = snapR(Math.min(...L.map(x => x.t)), G, Math.floor),
    e = Math.max(...L.map(x => x.t + x.d)),
    B = barLen(),
    /* una frase che riempie quasi una battuta si ripete alla battuta dopo */
    w = Math.ceil((e - a) / G - 0.02) * G,
    sh = w > B * 0.75 ? Math.ceil(w / B - 1e-3) * B : w,
    N = L.map(x => ({ ...x, t: x.t + sh }));
  q.r.notes.push(...N);
  ROLL.sel = new Set(N);
}
/* scorciatoie del piano roll: true se il tasto è stato usato */
function rollKeyDown(e) {
  const q = rollReg();
  if (!q) return false;
  const k = e.key.toLowerCase(),
    m = e.metaKey || e.ctrlKey,
    G = (ROLL.g || 0.25) * beat(),
    L = ROLL.sel.size ? rollSel(q.r) : [];
  if (m) {
    if (e.altKey || e.shiftKey) return false;
    if (k === 'a') ROLL.sel = new Set(q.r.notes);
    else if (k === 'c' || k === 'x') {
      if (!rollCopy(k === 'x')) return false;
    } else if (k === 'v') rollPaste();
    else if (k === 'd' || k === 'b') rollDup();
    else return false;
    rollDone();
    return true;
  }
  if (k === 'delete' || k === 'backspace') {
    /* con il piano roll attivo Canc non deve mai eliminare il pezzo intero */
    if (L.length) {
      q.r.notes = q.r.notes.filter(x => !ROLL.sel.has(x));
      ROLL.sel.clear();
      rollDone();
    }
    return true;
  }
  if (k === 'escape' && ROLL.sel.size) {
    ROLL.sel.clear();
    rollPaint();
    return true;
  }
  if (/^arrow/.test(k) && L.length) {
    if (k === 'arrowup' || k === 'arrowdown') {
      const d = (k === 'arrowup' ? 1 : -1) * (e.shiftKey ? 12 : 1),
        g = rollGeo(q),
        N = L.map(x => {
          let n = x.n + d;
          if (ROLL.lock && ROLL.sc && !e.shiftKey) while (!inSc(n)) n += d;
          return n;
        });
      if (N.every(n => n >= g.lo && n < g.hi)) {
        L.forEach((x, i) => (x.n = N[i]));
        if (L.length < 6) L.forEach(x => rollHear(x.n, x.v));
      }
    } else {
      const d = Math.max(k === 'arrowright' ? G : -G, -Math.min(...L.map(x => x.t)));
      L.forEach(x => (x.t += d));
    }
    rollDone();
    return true;
  }
  if (!kbdOn && k === 'd') {
    rollDup();
    rollDone();
    return true;
  }
  /* S taglierebbe il pezzo nell'arrangiamento */
  return !kbdOn && k === 's';
}
document.addEventListener(
  'pointerdown',
  e => {
    /* un menu aperto dal piano roll non gli toglie le scorciatoie */
    if (!e.target.closest?.('.menu')) ROLL.act = !!wins.roll?.isConnected && wins.roll.contains(e.target);
  },
  true,
);
document.addEventListener(
  'keydown',
  e => {
    if (!ROLL.act || !wins.roll?.isConnected) return;
    if (e.target.closest?.('input:not([type=range]),select,textarea')) return;
    /* con Tab su un cursore di un'altra finestra le frecce muovono il cursore, non le note */
    if (e.target.type === 'range' && /^(Arrow|Home|End|Page)/.test(e.key)) return;
    if (rollKeyDown(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
function rollPointer(U) {
  const c = U.c;
  let D = null;
  const at = ev => {
      const q = c.getBoundingClientRect();
      return [ev.clientX - q.left, ev.clientY - q.top];
    },
    find = (q, g, x, y) => {
      if (x < g.KW || y < g.TOP) return null;
      const n = g.N(y);
      for (let j = q.r.notes.length - 1; j >= 0; j--) {
        const o = q.r.notes[j];
        if (o.n !== n) continue;
        const x0 = g.X(o.t);
        if (x >= x0 - 1 && x <= x0 + Math.max(5, (o.d / g.b) * ROLL.z)) return o;
      }
      return null;
    },
    onEdge = (g, o, x) => {
      const w = (o.d / g.b) * ROLL.z;
      return x > g.X(o.t) + w - Math.min(8, w * 0.35);
    },
    key = n => {
      const q = rollReg();
      if (!q || ROLL.kn === n) return;
      if (ROLL.kn != null) E?.tr[q.i]?.inst?.off(ROLL.kn);
      ROLL.kn = n;
      if (n != null) ensure().then(() => ROLL.kn === n && E?.tr[q.i]?.inst?.on(n, 0.8));
      rollPaint();
    },
    kill = (q, o) => {
      q.r.notes.splice(q.r.notes.indexOf(o), 1);
      ROLL.sel.delete(o);
    };
  c.addEventListener('pointerdown', ev => {
    const q = rollReg();
    if (!q) return;
    const [x, y] = at(ev),
      g = rollGeo(q);
    try {
      c.setPointerCapture(ev.pointerId);
    } catch (_) {}
    if (y < g.TOP) {
      D = { m: 'seek' };
      if (!recording) seek(q.r.start + Math.max(0, snapR(g.T(x), g.G)));
      rollPaint();
      return;
    }
    if (x < g.KW) {
      D = { m: 'key' };
      key(g.N(y));
      return;
    }
    const o = find(q, g, x, y),
      cm = ev.metaKey || ev.ctrlKey || ev.shiftKey;
    if (ev.button === 2 || ROLL.tool === 'gomma') {
      D = { m: 'del' };
      if (o) kill(q, o);
      rollPaint();
      return;
    }
    if (ev.button) return;
    if (ROLL.tool === 'lama' && o) {
      const t = snapR(g.T(x), g.G);
      if (t > o.t + 0.01 && t < o.t + o.d - 0.01) {
        const n = { ...o, t, d: o.t + o.d - t };
        o.d = t - o.t;
        q.r.notes.push(n);
        rollDone();
      }
      return;
    }
    if (o && cm) {
      ROLL.sel.has(o) ? ROLL.sel.delete(o) : ROLL.sel.add(o);
      rollPaint();
      return;
    }
    if (o) {
      if (!ROLL.sel.has(o)) ROLL.sel = new Set([o]);
      let L = rollSel(q.r),
        k = o;
      const len = onEdge(g, o, x);
      if (ev.altKey && !len) {
        /* Alt + trascina: lascia lì gli originali e sposta le copie */
        const N = L.map(n => ({ ...n }));
        k = N[L.indexOf(o)];
        q.r.notes.push(...N);
        ROLL.sel = new Set(N);
        L = N;
      }
      D = { m: len ? 'len' : 'mv', o: k, x0: g.T(x), n0: g.N(y), L: L.map(n => ({ n, t: n.t, d: n.d, p: n.n })) };
      ROLL.d = k.d / g.b;
      ROLL.v = k.v;
      rollHear(k.n, k.v);
      rollPaint();
      return;
    }
    if (ROLL.tool === 'freccia' || ROLL.tool === 'lama' || cm) {
      if (!cm) ROLL.sel.clear();
      D = { m: 'box', x, y, sx: U.w.scrollLeft, sy: U.w.scrollTop, base: new Set(ROLL.sel) };
      rollPaint();
      return;
    }
    const t = Math.max(0, snapR(g.T(x), g.G, Math.floor)),
      d = Math.max(ROLL.g, ROLL.d) * g.b,
      N = rollChord(toSc(g.N(y)))
        .filter(n => n >= g.lo && n < g.hi)
        .map(n => ({ t, d: g.dr ? g.b / 4 : d, n, v: ROLL.v }));
    if (g.dr) N.length = Math.min(1, N.length);
    q.r.notes.push(...N);
    ROLL.sel = new Set(N);
    D = { m: 'len', nu: true, neo: true, o: N[0], x0: g.T(x), L: N.map(n => ({ n, t: n.t, d: n.d, p: n.n })) };
    N.forEach(n => rollHear(n.n, n.v));
    rollPaint();
  });
  c.addEventListener('pointermove', ev => {
    const q = rollReg();
    if (!q) return;
    const [x, y] = at(ev),
      g = rollGeo(q);
    if (!D) {
      const o = find(q, g, x, y);
      c.style.cursor =
        x < g.KW || y < g.TOP
          ? 'pointer'
          : ROLL.tool === 'gomma'
            ? 'not-allowed'
            : ROLL.tool === 'lama'
              ? 'col-resize'
              : o
                ? onEdge(g, o, x)
                  ? 'ew-resize'
                  : 'grab'
                : ROLL.tool === 'freccia'
                  ? 'default'
                  : 'crosshair';
      return;
    }
    if (D.m === 'seek') {
      if (!playing) seek(q.r.start + Math.max(0, snapR(g.T(x), g.G)));
    } else if (D.m === 'key') key(g.N(y));
    else if (D.m === 'del') {
      const o = find(q, g, x, y);
      if (o) kill(q, o);
    } else if (D.m === 'box') {
      ROLL.box = [D.x - (U.w.scrollLeft - D.sx), D.y - (U.w.scrollTop - D.sy), x, y];
      const [a, b, a2, b2] = ROLL.box,
        t0 = g.T(Math.min(a, a2)),
        t1 = g.T(Math.max(a, a2)),
        n1 = g.N(Math.min(b, b2)),
        n0 = g.N(Math.max(b, b2));
      ROLL.sel = new Set(D.base);
      q.r.notes.forEach(o => o.t < t1 && o.t + o.d > t0 && o.n >= n0 && o.n <= n1 && ROLL.sel.add(o));
    } else {
      const G = ev.altKey && D.m === 'len' ? 0 : g.G,
        dx = g.T(x) - D.x0,
        k = D.L.find(e => e.n === D.o);
      if (D.m === 'len') {
        /* appena creata: un piccolo movimento della mano non deve cambiarne la durata */
        if (D.nu && Math.abs(dx / g.b) * ROLL.z < 6) return;
        D.nu = false;
        const e = k.t + k.d,
          /* una nota nuova finisce dove arriva il puntatore, una già scritta si allunga di quanto ci si sposta */
          p = D.neo ? Math.ceil(g.T(x) / (G || 1e-3) - 0.05) * (G || 1e-3) : e + dx,
          ne = G ? Math.max(k.t + G, Math.round(p / G) * G) : Math.max(k.t + 0.02, p),
          dd = ne - e;
        D.L.forEach(o => (o.n.d = Math.max(G ? Math.min(G, o.d) : 0.02, o.d + dd)));
        ROLL.d = k.n.d / g.b;
      } else {
        const lo = Math.min(...D.L.map(o => o.t)),
          dt = Math.max(-lo, snapR(k.t + dx, G) - k.t),
          ps = D.L.map(o => o.p),
          dn = clamp(g.N(y) - D.n0, g.lo - Math.min(...ps), g.hi - 1 - Math.max(...ps)),
          was = k.n.n;
        /* cambiando solo altezza il tempo non si tocca, anche se la nota era fuori griglia */
        const mv = Math.abs(dx) < G / 2 ? 0 : dt;
        D.L.forEach(o => {
          o.n.t = o.t + mv;
          o.n.n = dn ? toSc(o.p + dn) : o.p;
        });
        if (k.n.n !== was) rollHear(k.n.n, k.n.v);
      }
    }
    rollPaint();
  });
  const end = () => {
    if (!D) return;
    if (D.m === 'key') key(null);
    ROLL.box = null;
    D = null;
    rollDone();
    refresh();
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  c.addEventListener('contextmenu', ev => ev.preventDefault());
  /* volume: si disegna trascinando; con delle note scelte cambia solo quelle */
  let px = null;
  const vel = ev => {
    const q = rollReg();
    if (!q) return;
    const b = U.v.getBoundingClientRect(),
      g = rollGeo(q),
      x = ev.clientX - b.left,
      v = clamp(1 - (ev.clientY - b.top) / b.height, 0.05, 1),
      a = px == null ? x - 5 : Math.min(px, x) - 2,
      e = px == null ? x + 5 : Math.max(px, x) + 2;
    rollSel(q.r).forEach(o => {
      const X = g.X(o.t) + 2;
      if (X >= a && X <= e) o.v = v;
    });
    ROLL.v = v;
    px = x;
    rollPaint();
  };
  U.v.addEventListener('pointerdown', ev => {
    try {
      U.v.setPointerCapture(ev.pointerId);
    } catch (_) {}
    px = null;
    vel(ev);
    U.v.onpointermove = vel;
  });
  ['pointerup', 'pointercancel'].forEach(k =>
    U.v.addEventListener(k, () => {
      U.v.onpointermove = null;
      px = null;
    }),
  );
}
function openRoll(i, r) {
  ROLL.id = ridOf(r);
  ROLL.sel = new Set();
  ROLL.act = true;
  selR = r;
  sel = i;
  if (wins.roll?.isConnected) {
    wins.roll.rebuild();
    wins.roll.style.zIndex = ++zTop;
    refresh();
    return;
  }
  const body = () => {
    const U = (ROLL.ui = { w: el('div', 'rgw'), sp: el('div', 'rgs'), c: el('canvas'), v: el('canvas', 'rgv') });
    U.sp.append(U.c);
    U.w.append(U.sp);
    U.c.setAttribute('aria-label', 'Griglia delle note');
    U.v.setAttribute('aria-label', 'Volume delle note');
    const mem = f => v => {
      f(v);
      rollMem();
      rollPaint();
    };
    const tools = bRow(
      [
        ['penna', 'Disegna'],
        ['freccia', 'Seleziona'],
        ['lama', 'Taglia'],
        ['gomma', 'Cancella'],
      ],
      () => ROLL.tool,
      v => (ROLL.tool = v),
    );
    const gr = pick(
      GRID,
      () => ROLL.g,
      mem(v => {
        ROLL.g = +v;
        if (ROLL.g) ROLL.d = ROLL.g;
      }),
      'Griglia',
    );
    const ac = pick(
      [['', 'Nota singola'], ['@', 'Accordo della scala'], ['#', 'Maggiore']].concat(
        Object.keys(QUAL)
          .filter(k => k)
          .map(k => [k, QL[k]]),
      ),
      () => ROLL.acc,
      v => {
        ROLL.acc = v;
        if (v === '@' && !ROLL.sc) {
          ROLL.sc = 'maggiore';
          rollPaint();
        }
      },
      'Un clic scrive',
    );
    const ky = pick(
      NOMI12.map((n, k) => [k, n]),
      () => ROLL.key,
      mem(v => (ROLL.key = +v)),
      'Tonica',
    );
    const sc = pick(
      [['', 'nessuna scala']].concat(Object.keys(RSC).map(k => [k, k])),
      () => ROLL.sc,
      mem(v => (ROLL.sc = v)),
      'Scala',
    );
    const fk = el('button', null, 'Trova scala');
    fk.title = 'Ricava tonica e scala dalle note già scritte';
    fk.onclick = () => {
      const q = rollReg();
      if (!q) return;
      let N = isDrum(q.t) ? [] : q.r.notes;
      if (N.length < 5)
        N = tracks.filter(t => t.inst && !isDrum(t)).flatMap(t => t.regions.flatMap(x => x.notes || []));
      if (new Set(N.map(x => x.n % 12)).size < 3) {
        status('Servono almeno tre note diverse per capire la scala.', 'err');
        return;
      }
      const k = findKey(N);
      ROLL.key = k.k;
      ROLL.sc = k.sc;
      refresh();
      status('Scala più probabile: ' + NOMI12[k.k] + ' ' + k.sc + '.', 'ok');
    };
    const lk = tgl(
        'Solo note della scala',
        () => ROLL.lock && !!ROLL.sc,
        v => {
          ROLL.lock = v;
          if (v && !ROLL.sc) ROLL.sc = 'maggiore';
          rollPaint();
        },
      ),
      gh = tgl(
        'Altre tracce',
        () => ROLL.gh,
        mem(v => (ROLL.gh = v)),
      );
    gh.title = 'Mostra in trasparenza le note delle altre tracce';
    const pl = el('button', 'acc');
    pl.onclick = rollPlay;
    reg(pl, () => (pl.textContent = playing ? '■ Ferma' : '▶ Ascolta in ciclo'));
    const op = el('button', null, 'Modifica note ▾');
    op.title = 'Quantizza, arpeggia, spezzetta… Vale per le note scelte, o per tutte';
    op.onclick = () => rollMenu(op);
    const nb = el('input', 'num');
    nb.type = 'number';
    nb.min = 1;
    nb.max = 256;
    nb.setAttribute('aria-label', 'Lunghezza in battute');
    nb.onchange = () => {
      const q = rollReg();
      if (!q) return;
      q.r.len = clamp(Math.round(+nb.value) || 1, 1, 256) * barLen();
      rollSize();
      refresh();
      draw();
    };
    reg(nb, () => {
      const q = rollReg();
      if (q && document.activeElement !== nb) nb.value = +(q.r.len / barLen()).toFixed(2);
    });
    const nm = el('input', 'tname');
    nm.setAttribute('aria-label', 'Nome del pezzo');
    nm.oninput = () => {
      const q = rollReg();
      if (!q) return;
      q.r.name = nm.value;
      draw();
    };
    reg(nm, () => {
      const q = rollReg();
      if (q && document.activeElement !== nm) nm.value = q.r.name;
    });
    const zb = (l, f, al) => {
      const b = el('button', 'mini', l);
      b.title = al;
      b.setAttribute('aria-label', al);
      b.onclick = f;
      return b;
    };
    const hz = d => {
      ROLL.rh = clamp(ROLL.rh + d, 8, 30);
      rollMem();
      rollSize();
      rollPaint();
    };
    rollPointer(U);
    U.w.addEventListener(
      'wheel',
      ev => {
        ROLL.fol = false;
        if (!ev.ctrlKey && !ev.metaKey) return;
        ev.preventDefault();
        rollZoom(ROLL.z * Math.exp(-ev.deltaY * 0.01), ev.clientX - U.w.getBoundingClientRect().left);
      },
      { passive: false },
    );
    U.w.addEventListener('scroll', rollPaint);
    new ResizeObserver(() => {
      rollSize();
      rollPaint();
    }).observe(U.w);
    let was = false;
    live(U.c, () => {
      if (playing) {
        const q = rollReg();
        if (q && ROLL.fol) {
          const x = rollGeo(q).X(now() - q.r.start),
            t = now() - q.r.start;
          if (t >= 0 && t < q.r.len && (x > U.w.clientWidth - 12 || x < 40)) U.w.scrollLeft += x - 120;
        }
        rollPaint();
      } else if (was) rollPaint();
      if (was !== playing) {
        was = playing;
        if (playing) ROLL.fol = true;
        refresh();
      }
    });
    reg(U.c, () => {
      const q = rollReg(),
        h = wins.roll?.querySelector('.pwh b');
      if (h) h.textContent = 'Piano roll · ' + (q ? q.t.name : 'nessun pezzo');
      [ac, ky, sc, fk, lk].forEach(e => (e.hidden = !!q && isDrum(q.t)));
      rollSize();
      rollPaint();
    });
    setTimeout(rollFit, 0);
    return [
      row(
        tools,
        el('span', 'plab', 'griglia'),
        gr,
        ac,
        ky,
        sc,
        fk,
        lk,
        gh,
      ),
      row(
        pl,
        op,
        nm,
        nb,
        el('span', 'plab', 'battute'),
        el('span', 'sp'),
        el('span', 'plab', 'zoom'),
        zb('−', () => rollZoom(ROLL.z / 1.35), 'Riduci'),
        zb('+', () => rollZoom(ROLL.z * 1.35), 'Ingrandisci'),
        zb('Adatta', rollFit, 'Mostra tutto il pezzo'),
        zb('▴', () => hz(-2), 'Righe più basse'),
        zb('▾', () => hz(2), 'Righe più alte'),
      ),
      U.w,
      U.v,
      el(
        'p',
        'note',
        'Clic: scrive una nota, trascinando la allunghi. Tasto destro: la toglie. Maiusc + trascina: sceglie più note. Alt + trascina: le copia. Frecce: le spostano. Cmd/Ctrl + C, V, D: copia, incolla, ripeti.',
      ),
    ];
  };
  shell('roll', {
    n: 'Piano roll',
    sk: 'ro',
    w: Math.min(1120, innerWidth - 24),
    title: 'Piano roll · ' + tracks[i].name,
    body,
  });
}
/* pulsante in barra: apre il pezzo giusto senza doverlo cercare, e se non c'è lo crea */
function rollButton() {
  if (wins.roll?.isConnected) {
    wins.roll.remove();
    return;
  }
  if (selR?.notes && regTrack(selR) >= 0) {
    openRoll(regTrack(selR), selR);
    return;
  }
  let i = tracks[sel]?.inst ? sel : tracks.findIndex(t => t.inst && !isDrum(t));
  if (i < 0) i = kbSynth();
  const t = tracks[i],
    p = now();
  let r = t.regions.find(x => x.notes && p >= x.start && p < x.start + x.len) || t.regions.find(x => x.notes);
  if (!r) {
    r = { start: barAt(p), len: barLen() * 4, notes: [], name: 'Melodia ' + (t.regions.length + 1) };
    t.regions.push(r);
  }
  sel = i;
  selR = r;
  renderAll();
  openRoll(i, r);
}

/* ---------- Beat: griglia a passi su più suoni ----------
   Legge e scrive le note vere delle tracce: ciò che si fa qui si vede nel piano roll e viceversa */
const BT = { bar: 0, bars: 1, st: 4, sw: 0, mode: 'passi', all: false, pn: {}, rows: [], ui: null };
const BT_H = 32,
  BT_BASE = [0, 1, 2, 3, 4, 13];
const btA = () => BT.bar * barLen(),
  btL = () => BT.bars * barLen(),
  btS = () => beat() / BT.st,
  btN = () => BT.bars * 4 * BT.st;
/* tempo del passo s: con lo swing i passi pari si ritardano */
const btT = s => (s + (BT.st === 4 && s % 2 ? BT.sw * 0.5 : 0)) * btS();
/* note di una riga nell'intervallo visibile, con il loro passo. Un po' di tolleranza per quelle umanizzate */
function btCells(w) {
  const o = {},
    t = tracks[w.i];
  if (!t) return o;
  const a = btA(),
    S = btS(),
    N = btN();
  t.regions.forEach(r => {
    if (!r.notes || r.start > a + btL() || r.start + r.len < a) return;
    r.notes.forEach(x => {
      if (x.t >= r.len || (w.k != null && x.n !== 36 + w.k)) return;
      const s = Math.floor((r.start + x.t - a) / S + 0.12);
      if (s >= 0 && s < N) (o[s] = o[s] || []).push({ r, x });
    });
  });
  return o;
}
function btRows() {
  const L = [],
    D = tracks.map((t, i) => (isDrum(t) ? i : -1)).filter(i => i >= 0);
  (D.length ? D : [-1]).forEach(i =>
    PADS.forEach(([nm], k) => {
      const w = { i, k, name: i < 0 ? nm : tracks[i].inst.pads[k].name };
      if (BT.all || BT_BASE.includes(k) || (i >= 0 && (tracks[i].inst.pads[k]._buf || Object.keys(btCells(w)).length)))
        L.push(w);
    }),
  );
  tracks.forEach((t, i) => {
    if (t.inst && !isDrum(t)) L.push({ i, k: null, name: t.name });
  });
  return L;
}
/* altezza della nota di una riga melodica */
function btPitch(w) {
  const c = Object.values(btCells(w))[0];
  return c ? c[0].x.n : BT.pn[w.i] || (tracks[w.i].inst.k === 'ottocento' ? 36 : 60);
}
const btMulti = c => new Set(Object.values(c).flatMap(a => a.map(e => e.x.n))).size > 1;
/* pezzo in cui scrivere: quello che copre il punto, o uno allungato, o uno nuovo */
function btReg(t, at) {
  const a = btA(),
    b = a + btL(),
    R = t.regions,
    r = R.find(x => x.notes && at >= x.start - 1e-4 && at < x.start + x.len - 1e-4);
  if (r) return r;
  const end = Math.min(b, ...R.filter(x => x.start > at).map(x => x.start)),
    pr = R.filter(x => x.start + rl(x) <= at + 1e-3).sort((x, y) => y.start + rl(y) - x.start - rl(x))[0];
  if (pr?.notes && pr.start >= a - 1e-3) {
    pr.notes = pr.notes.filter(x => x.t < pr.len - 1e-6);
    pr.len = end - pr.start;
    return pr;
  }
  const s = Math.max(a, pr ? pr.start + rl(pr) : 0),
    n = { start: s, len: Math.max(btS(), end - s), notes: [], name: 'Beat ' + (R.length + 1) };
  R.push(n);
  return n;
}
/* la Drum Machine nasce al primo colpo, non all'apertura della finestra */
function btTrack(w) {
  if (w.i >= 0) return tracks[w.i];
  addTrack('tamburo', true);
  tracks[sel].inst.pat.forEach(r => r.fill(0));
  const i = sel;
  BT.rows.forEach(x => {
    if (x.i < 0) x.i = i;
  });
  return tracks[i];
}
function btSet(w, s, c, v = 0.85) {
  const t = btTrack(w),
    had = btCells(w)[s] || [],
    n = w.k != null ? 36 + w.k : had[0]?.x.n ?? btPitch(w);
  had.forEach(e => e.r.notes.splice(e.r.notes.indexOf(e.x), 1));
  if (!c) return;
  const at = btA() + btT(s),
    d = btS() / c;
  for (let j = 0; j < c; j++) {
    const r = btReg(t, at + j * d);
    r.notes.push({
      t: Math.max(0, at + j * d - r.start),
      d: c > 1 ? d : btS() * 0.96,
      n,
      v: c > 1 ? clamp(v * (0.6 + (0.4 * (j + 1)) / c)) : v,
    });
  }
}
function btHear(w, v = 0.85) {
  ensure().then(() => {
    if (w.i >= 0) E?.tr[w.i]?.inst?.note(ctx.currentTime + 0.01, w.k != null ? 36 + w.k : btPitch(w), v, 0.25);
    else {
      const p = PADS[w.k];
      drumHit(ctx, E.tr[0].in, { name: p[0], kind: p[1], tune: 0, dec: 1, tone: 0.5, lvl: 0.8, pan: 0 }, ctx.currentTime + 0.01, v);
    }
  });
}
function btPaint() {
  const U = BT.ui;
  if (!U?.c.isConnected) return;
  const N = btN(),
    W = Math.max(U.g.clientWidth - 224, N * (BT.st > 4 ? 13 : 22)),
    H = BT.rows.length * BT_H;
  U.c.style.width = W + 'px';
  U.c.style.height = H + 'px';
  U.cw = W / N;
  const [g] = fit(U.c),
    cw = U.cw;
  g.fillStyle = '#17181b';
  g.fillRect(0, 0, W, H);
  BT.rows.forEach((w, j) => {
    const y = j * BT_H,
      t = tracks[w.i],
      col = safeCol(t?.color || '#e8794a'),
      C1 = w.i >= 0 ? btCells(w) : {},
      many = w.k == null && btMulti(C1);
    for (let s = 0; s < N; s++) {
      const odd = Math.floor(s / BT.st) % 2,
        x = s * cw;
      g.fillStyle = odd ? '#26272d' : '#33353d';
      g.fillRect(x + 1.5, y + 3, cw - 3, BT_H - 6);
      const c = C1[s];
      if (!c || many) continue;
      const v = Math.max(...c.map(e => e.x.v)),
        h = BT.mode === 'volume' ? (BT_H - 6) * v : BT_H - 6;
      g.fillStyle = BT.mode === 'volume' ? col : mix(col, v > 0.6 ? 255 : 0, v > 0.6 ? (v - 0.6) * 0.5 : (0.6 - v) * 0.9);
      g.fillRect(x + 1.5, y + 3 + (BT_H - 6 - h), cw - 3, h);
      if (c.length > 1) {
        g.fillStyle = '#101113';
        for (let k = 1; k < c.length; k++) g.fillRect(x + 1.5 + ((cw - 3) * k) / c.length, y + 3, 1.5, BT_H - 6);
      }
    }
    if (many) {
      const L = Object.values(C1).flat(),
        ns = L.map(e => e.x.n),
        lo = Math.min(...ns),
        sp = Math.max(5, Math.max(...ns) - lo + 1);
      g.fillStyle = col;
      L.forEach(e => {
        const x = ((e.r.start + e.x.t - btA()) / btL()) * W;
        g.fillRect(x + 1, y + BT_H - 7 - ((e.x.n - lo) / sp) * (BT_H - 10), Math.max(3, (e.x.d / btL()) * W - 1), 3);
      });
    }
    g.fillStyle = '#0d0d0e';
    g.fillRect(0, y + BT_H - 1, W, 1);
  });
  for (let b = 1; b < BT.bars; b++) {
    g.fillStyle = '#7a7d88';
    g.fillRect(Math.round(b * 4 * BT.st * cw) - 0.5, 0, 1, H);
  }
}
function btDone() {
  btPaint();
  draw();
  renderInsp();
  if (ROLL.ui) rollPaint();
}
function btCycle() {
  C.a = btA();
  C.b = btA() + btL();
  C.on = true;
  $('#cyc').classList.add('on');
}
function btPlay() {
  if (recBusy()) return;
  if (playing) {
    stop();
    return;
  }
  btCycle();
  pos = C.a;
  play().then(refresh);
}
/* spostando o allungando l'intervallo durante l'ascolto, il ciclo lo segue */
function btMove(f) {
  const mine = C.on && Math.abs(C.a - btA()) < 1e-3 && Math.abs(C.b - btA() - btL()) < 1e-3;
  f();
  if (mine) {
    btCycle();
    if (playing) seek(C.a);
    else pos = C.a;
  }
  wins.beat?.rebuild();
  draw();
}
/* un altro file audio entra come colpo singolo */
function pickAudio(cb, many) {
  const f = el('input');
  f.type = 'file';
  f.accept = 'audio/*';
  f.multiple = !!many;
  f.onchange = async () => {
    await ensure();
    for (const fl of f.files) {
      try {
        cb(await ctx.decodeAudioData(await fl.arrayBuffer()), fl.name.replace(/\.[^.]+$/, ''));
      } catch (_) {
        status('File non leggibile: ' + fl.name, 'err');
      }
    }
  };
  f.click();
}
function addOneShot(b, name) {
  addTrack('stiva', true);
  const t = tracks[sel];
  t.name = name.slice(0, 40);
  Object.assign(t.inst, { _buf: b, name: name.slice(0, 40), mode: 'unico', seg: true, slices: [] });
  E?.tr[sel]?.inst?.set(t.inst);
  renderAll();
  wins.beat?.rebuild();
  return sel;
}
function btFill(w, k) {
  for (let s = 0; s < btN(); s += k) btSet(w, s, 1);
  btDone();
}
function btClear(w) {
  Object.values(btCells(w))
    .flat()
    .forEach(e => e.r.notes.splice(e.r.notes.indexOf(e.x), 1));
}
function btRowMenu(a, w) {
  const go = f => () => {
    f();
    wins.beat?.rebuild();
    btDone();
  };
  const L = [
    ['Un colpo ogni battito', 'cassa dritta', go(() => btFill(w, BT.st))],
    ['Riempi ogni 2 passi', 'charleston', go(() => btFill(w, Math.max(1, Math.round(BT.st / 2))))],
    ['Svuota la riga', '', go(() => btClear(w))],
  ];
  if (w.k != null)
    L.push(
      [
        'Carica un suono…',
        'un tuo file audio al posto di questo',
        () => {
          pickAudio((b, n) => {
            const t = btTrack(w),
              p = t.inst.pads[w.k];
            p._buf = b;
            p.name = n.slice(0, 14);
            E?.tr[w.i]?.inst?.set(t.inst);
            KB.sig = '';
            wins.beat?.rebuild();
            refresh();
            btHear(w);
          });
        },
      ],
      [
        'Suono iniziale',
        '',
        go(() => {
          if (w.i < 0) return;
          Object.assign(tracks[w.i].inst.pads[w.k], { _buf: null, name: PADS[w.k][0] });
        }),
      ],
    );
  else
    L.push([
      'Apri nel piano roll',
      'per scrivere note diverse',
      () => {
        const t = tracks[w.i],
          r = btReg(t, btA());
        renderAll();
        openRoll(w.i, r);
      },
    ]);
  if (w.i >= 0) L.push(['Apri lo strumento', INST[tracks[w.i].inst.k].n, () => openInst(w.i)]);
  popMenu(a, [[w.name, L]]);
}
function openSteps() {
  if (wins.beat?.isConnected) {
    wins.beat.remove();
    return;
  }
  /* si parte dal pezzo di note scelto, altrimenti dalla battuta del cursore */
  const r0 = selR?.notes && regTrack(selR) >= 0 ? selR : null;
  BT.bar = Math.round(barAt(r0 ? r0.start : now()) / barLen());
  BT.bars = r0 ? [1, 2, 4].find(k => k * barLen() >= r0.len - 1e-3) || 4 : BT.bars;
  const body = () => {
    BT.rows = btRows();
    const U = (BT.ui = { g: el('div', 'btg'), c: el('canvas'), ph: el('div', 'btph'), cw: 20 }),
      lab = el('div', 'btl'),
      mid = el('div', 'btc');
    BT.rows.forEach(w => {
      const d = el('div', 'btr'),
        b = el('button', 'btn1', w.name),
        v = el('input'),
        m = el('button', 'mini', '⋯');
      b.title = 'Ascolta «' + w.name + '»';
      b.style.borderLeftColor = safeCol(tracks[w.i]?.color || '#e8794a');
      b.onclick = () => {
        if (w.i >= 0 && sel !== w.i) {
          sel = w.i;
          selR = null;
          renderAll();
        }
        btHear(w);
      };
      v.type = 'range';
      v.min = 0;
      v.max = 1;
      v.step = 0.01;
      v.setAttribute('aria-label', 'Volume di ' + w.name);
      const src = () => (w.k == null ? tracks[w.i] : tracks[w.i]?.inst?.pads?.[w.k]);
      reg(v, () => (v.value = src()?.[w.k == null ? 'vol' : 'lvl'] ?? 0.8));
      v.oninput = () => {
        btTrack(w);
        src()[w.k == null ? 'vol' : 'lvl'] = +v.value;
        if (w.k == null) applyTrack(E, w.i);
        refresh();
      };
      m.title = 'Altro';
      m.setAttribute('aria-label', 'Altre azioni per ' + w.name);
      m.onclick = () => btRowMenu(m, w);
      if (w.k == null) {
        const p = pick(
          [...Array(73)].map((_, k) => [24 + k, NOTE(24 + k)]),
          () => btPitch(w),
          n => {
            const c = btCells(w);
            BT.pn[w.i] = +n;
            if (!btMulti(c)) Object.values(c).forEach(a => a.forEach(e => (e.x.n = +n)));
            btHear(w);
            btDone();
          },
          'Nota di ' + w.name,
        );
        d.append(b, p, v, m);
      } else d.append(b, v, m);
      lab.append(d);
    });
    U.c.setAttribute('aria-label', 'Griglia del beat: righe i suoni, colonne i passi');
    mid.append(U.c, U.ph);
    U.g.append(lab, mid);
    /* clic accende o spegne e trascinando si continua; tasto destro toglie; Alt aggiunge colpi nello stesso passo */
    let P = null;
    const cell = ev => {
        const q = U.c.getBoundingClientRect(),
          j = Math.floor((ev.clientY - q.top) / BT_H),
          s = Math.floor((ev.clientX - q.left) / U.cw);
        return j >= 0 && j < BT.rows.length && s >= 0 && s < btN()
          ? { j, s, w: BT.rows[j], v: clamp(1 - (ev.clientY - q.top - j * BT_H - 3) / (BT_H - 6), 0.08, 1) }
          : null;
      },
      vol = h => {
        const c = btCells(h.w)[h.s];
        if (!c) return;
        const m = Math.max(...c.map(e => e.x.v)) || 1;
        c.forEach(e => (e.x.v = clamp((e.x.v / m) * h.v, 0.05, 1)));
      };
    U.c.addEventListener('pointerdown', ev => {
      const h = cell(ev);
      if (!h || (ev.button && ev.button !== 2)) return;
      const C1 = h.w.i >= 0 ? btCells(h.w) : {},
        c = C1[h.s];
      if (h.w.k == null && btMulti(C1)) {
        const r = tracks[h.w.i].regions.find(x => x.notes && x.start < btA() + btL() && x.start + x.len > btA());
        if (r) {
          renderAll();
          openRoll(h.w.i, r);
        }
        return;
      }
      try {
        U.c.setPointerCapture(ev.pointerId);
      } catch (_) {}
      if (BT.mode === 'volume' && ev.button !== 2) {
        P = { vol: true, j: h.j };
        vol(h);
      } else if (ev.altKey) {
        btSet(h.w, h.s, c ? (c.length % 4) + 1 : 2, c ? Math.max(...c.map(e => e.x.v)) : 0.85);
        btHear(h.w);
      } else {
        P = { on: ev.button !== 2 && !c, j: h.j, s: h.s };
        btSet(h.w, h.s, P.on ? 1 : 0);
        if (P.on && !playing) btHear(h.w);
      }
      btPaint();
    });
    U.c.addEventListener('pointermove', ev => {
      if (!P) return;
      const h = cell(ev);
      if (!h || h.j !== P.j) return;
      if (P.vol) vol(h);
      else {
        if (h.s === P.s) return;
        /* movimenti veloci: si riempiono anche i passi saltati */
        const d = Math.sign(h.s - P.s);
        for (let s = P.s + d; s !== h.s + d; s += d)
          if (!!btCells(h.w)[s] !== P.on) btSet(h.w, s, P.on ? 1 : 0);
        P.s = h.s;
      }
      btPaint();
    });
    ['pointerup', 'pointercancel'].forEach(k =>
      U.c.addEventListener(k, () => {
        P = null;
        btDone();
        refresh();
      }),
    );
    U.c.addEventListener('contextmenu', ev => ev.preventDefault());
    live(U.c, () => {
      const t = now() - btA(),
        on = playing && t >= 0 && t < btL();
      U.ph.style.display = on ? 'block' : 'none';
      if (on) U.ph.style.transform = 'translateX(' + (t / btL()) * U.cw * btN() + 'px)';
      if (U.was !== playing) {
        U.was = playing;
        refresh();
      }
    });
    new ResizeObserver(btPaint).observe(U.g);
    /* tracce aggiunte, tolte o annullate: le righe si rifanno, ma non a metà di un trascinamento */
    const sg = L => L.map(w => w.i + ':' + w.k + ':' + w.name).join('|'),
      old = () => U.c.isConnected && !P && sg(btRows()) !== sg(BT.rows);
    reg(U.c, () => {
      if (old()) setTimeout(() => old() && wins.beat?.rebuild(), 0);
      btPaint();
    });
    const bt = (l, f, tt, c) => {
      const b = el('button', c || null, l);
      if (tt) b.title = tt;
      b.onclick = () => f(b);
      return b;
    };
    const pl = bt('', btPlay, 'Ascolta queste battute in ciclo', 'acc');
    reg(pl, () => (pl.textContent = playing ? '■ Ferma' : '▶ Ascolta in ciclo'));
    const nl = el('span', 'plab', 'battuta ' + (BT.bar + 1) + (BT.bars > 1 ? '–' + (BT.bar + BT.bars) : ''));
    const sw = el('input');
    sw.type = 'range';
    sw.min = 0;
    sw.max = 1;
    sw.step = 0.05;
    sw.value = BT.sw;
    sw.setAttribute('aria-label', 'Swing');
    sw.title = 'Swing: ritarda un passo sì e uno no';
    sw.oninput = () => {
      const o = BT.rows.filter(w => w.i >= 0).map(w => [w, btCells(w)]);
      BT.sw = +sw.value;
      o.forEach(([, c]) =>
        Object.entries(c).forEach(([s, a]) => {
          if (a.length > 1 || !(s % 2)) return;
          a.forEach(e => (e.x.t = Math.max(0, btA() + btT(+s) - e.r.start)));
        }),
      );
      btPaint();
    };
    const add = b =>
      popMenu(b, [
        [
          'Aggiungi un suono',
          [
            [
              'Carica file audio…',
              'uno o più suoni tuoi, una riga per ognuno',
              () => pickAudio(addOneShot, true),
            ],
            ...[
              ['leviatano', 'Leviathan'],
              ['ottocento', 'Basso 808'],
              ['sirena', 'Synth'],
              ['tamburo', 'Altra Drum Machine'],
            ].map(([k, l]) => [
              l,
              INST[k].s,
              () => {
                addTrack(k, true);
                if (k === 'tamburo') tracks[sel].inst.pat.forEach(r => r.fill(0));
                wins.beat?.rebuild();
              },
            ]),
            ['Libreria suoni…', 'bassi, pad, lead, cori già pronti', openLib],
            ['Scarica suoni…', SPACKS.length + ' strumenti campionati gratuiti', openStore],
          ],
        ],
      ]);
    const rit = b =>
      popMenu(b, [
        [
          'Ritmi pronti',
          Object.entries(RITMI).map(([n, R1]) => [
            n,
            '',
            () => {
              if (BT.st === 3) BT.st = 4;
              const w0 = { i: tracks.findIndex(isDrum), k: 0 };
              btTrack(w0);
              const i = w0.i < 0 ? sel : w0.i;
              PADS.forEach((_, k) => btClear({ i, k }));
              for (let q = 0; q < BT.bars; q++)
                Object.entries(R1).forEach(([k, ss]) =>
                  ss.forEach(x => {
                    const [s, c] = Array.isArray(x) ? x : [x, 1];
                    btSet({ i, k: +k }, (q * 16 + s) * (BT.st / 4), c);
                  }),
                );
              wins.beat?.rebuild();
              btDone();
              status('Ritmo «' + n + '» scritto: ogni colpo si può cambiare.', 'ok');
            },
          ]),
        ],
      ]);
    const dup = () => {
      const L = BT.rows
        .filter(w => w.i >= 0)
        .flatMap(w =>
          Object.values(btCells(w))
            .flat()
            .map(e => ({ t: tracks[w.i], at: e.r.start + e.x.t + btL(), x: e.x })),
        );
      if (!L.length) {
        status('Non c’è ancora niente da ripetere.', 'err');
        return;
      }
      btMove(() => {
        BT.bar += BT.bars;
        L.forEach(({ t, at, x }) => {
          const r = btReg(t, at),
            k = Math.max(0, at - r.start);
          if (!r.notes.some(y => y.n === x.n && Math.abs(y.t - k) < 0.02)) r.notes.push({ ...x, t: k });
        });
      });
      status('Copiato: ora vedi le battute dopo e puoi cambiarle.', 'ok');
    };
    const all = tgl(
      'Tutti i 16 suoni',
      () => BT.all,
      v => {
        BT.all = v;
        setTimeout(() => wins.beat?.rebuild(), 0);
      },
    );
    setTimeout(btPaint, 0);
    return [
      row(
        pl,
        bt('◀', () => btMove(() => (BT.bar = Math.max(0, BT.bar - BT.bars))), 'Battute prima', 'mini'),
        nl,
        bt('▶', () => btMove(() => (BT.bar += BT.bars)), 'Battute dopo', 'mini'),
        pick(
          [
            [1, '1 battuta'],
            [2, '2 battute'],
            [4, '4 battute'],
          ],
          () => BT.bars,
          v => btMove(() => (BT.bars = +v)),
          'Quante battute',
        ),
        pick(
          [
            [4, 'passi da 1/16'],
            [8, 'passi da 1/32'],
            [3, 'terzine'],
          ],
          () => BT.st,
          v => btMove(() => (BT.st = +v)),
          'Passi',
        ),
        el('span', 'plab', 'swing'),
        sw,
        el('span', 'sp'),
        bRow(
          [
            ['passi', 'Passi'],
            ['volume', 'Volume'],
          ],
          () => BT.mode,
          v => {
            BT.mode = v;
            btPaint();
          },
        ),
      ),
      row(
        bt('+ Suono', add, 'Aggiungi un suono tuo, uno strumento o qualcosa dalla libreria'),
        bt('Ritmi pronti ▾', rit, 'Parti da un ritmo e modificalo'),
        bt('Ripeti dopo', dup, 'Copia queste battute subito dopo e passa a quelle'),
        bt(
          'Svuota',
          () => {
            BT.rows.filter(w => w.i >= 0).forEach(btClear);
            btDone();
          },
          'Toglie i colpi da queste battute. «Annulla» li rimette',
        ),
        all,
      ),
      U.g,
      el(
        'p',
        'note',
        'Clic: accende o spegne un passo, trascinando continui. Alt + clic: 2, 3 o 4 colpi nello stesso passo. ⋯: carica un tuo suono al posto di quello.',
      ),
    ];
  };
  shell('beat', {
    n: 'Step sequencer',
    sk: 'ro',
    w: Math.min(1060, innerWidth - 24),
    title: 'Step sequencer',
    body,
  });
}

/* ---------- collegamenti ---------- */
{
  const sync = () => {
    $('#rollB').classList.toggle('on', !!wins.roll?.isConnected);
    $('#stepB').classList.toggle('on', !!wins.beat?.isConnected);
  };
  $('#kbdB').onclick = () => kbShow(!kbOpen());
  $('#rollB').onclick = rollButton;
  $('#stepB').onclick = openSteps;
  new MutationObserver(sync).observe(document.body, { childList: true });
  /* scelto un valore con il mouse, le scorciatoie devono tornare alla finestra e non al menu */
  let mouse = false;
  addEventListener('pointerdown', () => (mouse = true), true);
  addEventListener('keydown', () => (mouse = false), true);
  document.addEventListener('change', e => {
    if (mouse && e.target.tagName === 'SELECT' && e.target.closest('.sk-ro')) e.target.blur();
  });
  reg($('#kbp'), kbPanel);
  addEventListener('resize', kbPanel);
  /* cambiando finestra il tasto si rilascia fuori da qui: senza questo la nota resta accesa */
  addEventListener('blur', kbFree);
}
