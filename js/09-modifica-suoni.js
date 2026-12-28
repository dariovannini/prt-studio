/* ===== Modificare un pezzo audio: durata, nota, volume, dissolvenze, tagli, fette =====
   r.ed = { src, t, p, m, rev, norm, g, fi, fo }: l'audio di partenza e i ritocchi scelti.
   Ogni ritocco riparte da src, quindi cambiarlo dieci volte non rovina il suono.
   Un taglio invece cambia il pezzo davvero: da lì in poi l'originale è quello tagliato. */
const ED0 = { t: 1, p: 0, m: 'musica', rev: false, norm: false, g: 0, fi: 0, fo: 0 },
  EDL = { t: [0.25, 4], p: [-24, 24], g: [-36, 24], fi: [0, 60], fo: [0, 60] },
  EDM = [
    ['musica', 'Musica e accordi'],
    ['voce', 'Voce o strumento solo'],
    ['batteria', 'Batteria'],
    ['nastro', 'Nastro (cambia anche la nota)'],
  ],
  /* durata massima di un pezzo ritoccato: oltre, la memoria del browser non basta */
  ED_MAX = 900;
/* ritocchi letti da un file: tutto nei limiti, oppure niente */
function edFix(ed) {
  if (!isObj(ed) || !(ed.src instanceof AudioBuffer)) return null;
  const o = { src: ed.src };
  Object.keys(ED0).forEach(k => {
    if (EDL[k]) o[k] = numIn(ed[k], EDL[k], ED0[k]);
    else if (k === 'm') o.m = EDM.some(x => x[0] === ed.m) ? ed.m : ED0.m;
    else o[k] = ed[k] === true;
  });
  return o;
}
const edSrc = r => r.ed?.src || r.buf;
/* il modo di partenza si indovina dal nome del suono; si può sempre cambiare */
const edMode = r =>
  /drum|batter|beat|kick|snare|hat|clap|perc|break|cassa|rullante|charl/i.test(r.name)
    ? 'batteria'
    : /voc|voce|cant|acap|rap\b|ripresa/i.test(r.name) && r.buf.numberOfChannels < 2
      ? 'voce'
      : 'musica';
function edOf(r) {
  const { src, ...e } = r.ed || { ...ED0, m: edMode(r) };
  return e;
}
const edSame = e => ['t', 'p', 'g', 'fi', 'fo'].every(k => Math.abs(e[k] - ED0[k]) < 1e-6) && !e.rev && !e.norm;

/* ---------- calcolo fuori dalla pagina, un lavoro per volta ----------
   Un lavoro nuovo sullo stesso pezzo butta via quello vecchio; pezzi diversi aspettano il turno. */
const AL = { w: null, src: null, n: 0, q: [], cur: null },
  SUPERATO = 'superato';
function alSpegni() {
  AL.w?.terminate();
  AL.w = null;
  AL.src = null;
}
function alNext() {
  if (AL.cur || !AL.q.length) return;
  const J = (AL.cur = AL.q.shift());
  try {
    if (!AL.w) {
      AL.w = new Worker('lib/allunga-worker.js');
      AL.w.onmessage = ({ data }) => {
        const c = AL.cur;
        if (!c || data.id !== c.id) return;
        if (data.k != null) {
          c.dice?.(data.k);
          return;
        }
        AL.cur = null;
        if (data.err) c.no(new Error(data.err));
        else c.si(data.ch);
        alNext();
      };
      AL.w.onerror = e => {
        const c = AL.cur;
        AL.cur = null;
        alSpegni();
        c?.no(new Error(e.message || 'il calcolo non è partito'));
        alNext();
      };
    }
    const m = { id: J.id, e: J.e };
    if (AL.src !== J.src)
      m.src = { sr: J.src.sampleRate, ch: [...Array(J.src.numberOfChannels)].map((_, c) => J.src.getChannelData(c)) };
    AL.w.postMessage(m);
    AL.src = J.src;
  } catch (e) {
    AL.cur = null;
    alSpegni();
    J.no(e);
    alNext();
  }
}
/* toglie i lavori di un pezzo, o tutti (annulla, progetto nuovo) */
function alStop(chi) {
  const via = j => !chi || j.chi === chi;
  AL.q = AL.q.filter(j => !via(j) || (j.no(SUPERATO), false));
  if (AL.cur && via(AL.cur)) {
    const c = AL.cur;
    AL.cur = null;
    alSpegni();
    c.no(SUPERATO);
    alNext();
  }
}
function allunga(chi, src, e, dice) {
  alStop(chi);
  return new Promise((si, no) => {
    AL.q.push({ id: ++AL.n, chi, src, e, dice, si, no });
    alNext();
  }).then(ch => {
    const b = new AudioBuffer({ numberOfChannels: ch.length, length: ch[0].length, sampleRate: src.sampleRate });
    ch.forEach((d, c) => b.copyToChannel(d, c));
    return b;
  });
}
/* mette un audio nuovo nel pezzo; ed = ritocchi da ricordare, oppure niente se il pezzo è cambiato davvero */
function edPut(r, b, ed) {
  r.buf = b;
  r.pk = peaks(b);
  delete r.cut;
  delete r.orig;
  if (ed) r.ed = ed;
  else delete r.ed;
  if (playing && !recording) seek(now());
  draw();
  renderInsp();
  histCheck();
  if (ED.rid === r.rid) edFresh();
}
/* calcola e applica: true se il pezzo è stato cambiato */
async function edApply(r, e, dice) {
  const src = edSrc(r),
    rid = ridOf(r),
    gen = projGen;
  if (src.duration * e.t > ED_MAX) {
    status('Troppo lungo: un pezzo può durare al massimo ' + ED_MAX / 60 + ' minuti.', 'err');
    return false;
  }
  let b;
  if (edSame(e)) {
    /* tutto a zero: si rimette l'originale senza calcoli; un lavoro in corso non serve più */
    alStop(rid);
    b = src;
  } else {
    try {
      b = await allunga(rid, src, e, dice);
    } catch (err) {
      if (err !== SUPERATO) status('Ritocco non riuscito: ' + err.message, 'err');
      return false;
    }
  }
  const q = gen === projGen && ridFind(rid);
  if (!q || edSrc(q.r) !== src || q.r.cut) {
    if (q) status('Il pezzo è cambiato durante il calcolo: ritocco non applicato.', 'err');
    return false;
  }
  edPut(q.r, b, b === src ? null : { src, ...e });
  return true;
}
/* bordi puliti: pochi millesimi di salita e discesa, così un taglio non schiocca */
function edBordi(b, a, z) {
  const n = Math.min(b.length >> 1, Math.round(b.sampleRate * 0.002));
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) {
      if (a) d[i] *= i / n;
      if (z) d[b.length - 1 - i] *= i / n;
    }
  }
  return b;
}

/* ---------- finestra ---------- */
const ED = { rid: null, ui: null, e: null, a: 0, b: 0, va: 0, vb: 1, loop: true, sn: null, act: false, calc: 0 };
const edReg = () => ridFind(ED.rid);
function edStop() {
  const s = ED.sn;
  ED.sn = null;
  if (s) {
    s.onended = null;
    try {
      s.stop();
    } catch (_) {}
    s.disconnect();
  }
}
/* ascolta la parte scelta, o tutto, passando dagli effetti della sua traccia */
async function edPlay() {
  if (ED.sn) {
    edStop();
    refresh();
    return;
  }
  await ensure();
  const q = edReg();
  if (!q || !E?.tr[q.i]) return;
  if (playing && !recording) stop();
  const s = ctx.createBufferSource(),
    [a, b] = edSel(q.r) || [0, q.r.buf.duration];
  s.buffer = q.r.buf;
  s.connect(E.tr[q.i].in);
  if (ED.loop) {
    s.loop = true;
    s.loopStart = a;
    s.loopEnd = b;
    s.start(ctx.currentTime + 0.02, a);
  } else s.start(ctx.currentTime + 0.02, a, b - a);
  s.t0 = ctx.currentTime + 0.02;
  s.a = a;
  s.b = b;
  s.onended = () => {
    if (ED.sn === s) {
      ED.sn = null;
      refresh();
    }
  };
  ED.sn = s;
  refresh();
}
const edSel = r => {
  const d = r.buf.duration,
    a = clamp(Math.min(ED.a, ED.b), 0, d),
    b = clamp(Math.max(ED.a, ED.b), 0, d);
  return b - a > 0.002 ? [a, b] : null;
};
/* dopo un ritocco o un taglio: forma d'onda, numeri e ascolto ripartono dal suono nuovo */
function edFresh() {
  const q = edReg();
  if (!q) return;
  ED.e = edOf(q.r);
  const d = q.r.buf.duration;
  if (ED.dur && Math.abs(ED.dur - d) > 1e-4) {
    const k = d / ED.dur;
    ['a', 'b', 'va', 'vb'].forEach(x => (ED[x] *= k));
  }
  ED.dur = d;
  if (ED.sn) {
    edStop();
    edPlay();
  }
  refresh();
}
async function edGo(cambia) {
  const q = edReg();
  if (!q) return;
  const n = ++ED.calc;
  ED.e = { ...ED.e, ...cambia };
  ED.stato = 'Calcolo…';
  refresh();
  await edApply(q.r, { ...ED.e }, k => {
    if (n !== ED.calc) return;
    ED.stato = 'Calcolo… ' + Math.round(k * 100) + '%';
    refresh();
  });
  if (n !== ED.calc) return;
  ED.stato = '';
  const w = edReg();
  if (w) ED.e = edOf(w.r);
  refresh();
}
/* i tagli lavorano su quello che si vede e si sente */
function edTaglia(cosa) {
  const q = edReg();
  if (!q) return;
  const s = edSel(q.r),
    b = q.r.buf,
    D = b.duration;
  if (!s) {
    status('Prima scegli una parte: trascina sulla forma d’onda.', 'err');
    return;
  }
  const [a, z] = s;
  let o;
  if (cosa === 'tieni') {
    o = edBordi(sliceBuf(b, a, z), a > 0.001, z < D - 0.001);
    q.r.start += a;
  } else if (cosa === 'togli') {
    if (z - a > D - 0.01) {
      status('Così non resterebbe niente: per eliminare il pezzo usa Canc nelle tracce.', 'err');
      return;
    }
    const x = edBordi(sliceBuf(b, 0, a), false, a > 0.001),
      y = edBordi(sliceBuf(b, z, D), z < D - 0.001, false),
      nx = a > 0.0005 ? x.length : 0,
      ny = z < D - 0.0005 ? y.length : 0;
    o = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: nx + ny, sampleRate: b.sampleRate });
    for (let c = 0; c < b.numberOfChannels; c++) {
      if (nx) o.copyToChannel(x.getChannelData(c), c, 0);
      if (ny) o.copyToChannel(y.getChannelData(c), c, nx);
    }
  } else {
    o = sliceBuf(b, 0, D);
    const sr = b.sampleRate,
      i0 = Math.round(a * sr),
      i1 = Math.min(o.length, Math.round(z * sr)),
      n = Math.min((i1 - i0) >> 1, Math.round(sr * 0.002));
    for (let c = 0; c < o.numberOfChannels; c++) {
      const d = o.getChannelData(c);
      for (let i = i0; i < i1; i++) {
        const k = i - i0 < n ? 1 - (i - i0) / n : i1 - i <= n ? 1 - (i1 - i) / n : 0;
        d[i] *= k;
      }
    }
  }
  edStop();
  if (cosa !== 'zitto') ED.a = ED.b = ED.va = 0;
  ED.dur = 0;
  if (cosa !== 'zitto') ED.vb = o.duration;
  edPut(q.r, o, null);
  status(
    { tieni: 'Tenuta solo la parte scelta.', togli: 'Parte tolta.', zitto: 'Parte resa muta.' }[cosa] +
      ' «Annulla» la rimette.',
    'ok',
  );
}
/* divide il pezzo in tanti pezzi, ognuno al suo posto */
function edFette(come) {
  const q = edReg();
  if (!q) return;
  const { r, t } = q,
    b = r.buf,
    D = b.duration,
    g = come === 'battute' ? barLen() : come === 'battiti' ? beat() : 0,
    P = g
      ? [...Array(Math.ceil((r.start + D) / g) + 1)].map((_, k) => k * g - r.start)
      : onsets(b, 0.6, 400).slice(1);
  const L = [0, ...P.filter(x => x > 0.02 && x < D - 0.02), D];
  if (L.length < 3) {
    status('Non trovo punti dove dividere questo suono.', 'err');
    return;
  }
  if (L.length > 401) {
    status('Verrebbero più di 400 fette: scegline di più lunghe.', 'err');
    return;
  }
  const N = L.slice(0, -1).map((a, i) => {
    const o = edBordi(sliceBuf(b, a, L[i + 1]), i > 0 && !!g, i < L.length - 2);
    return { start: r.start + a, buf: o, pk: peaks(o), name: (r.name + ' ' + (i + 1)).slice(0, 80) };
  });
  t.regions.splice(t.regions.indexOf(r), 1, ...N);
  selR = N[0];
  sel = q.i;
  wins.snd?.remove();
  if (playing && !recording) seek(now());
  renderAll();
  histCheck();
  status('Diviso in ' + N.length + ' fette: ora si spostano, si tolgono e si ritoccano una per una.', 'ok');
}
function edSampler(modo) {
  const q = edReg();
  if (!q) return;
  const s = edSel(q.r),
    b = s ? edBordi(sliceBuf(q.r.buf, ...s), s[0] > 0.001, true) : q.r.buf,
    nome = q.r.name.slice(0, 40);
  if (modo === 'colpo') {
    addOneShot(b, nome);
    status('«' + nome + '» è una riga nuova dello step sequencer.', 'ok');
    if (!wins.beat?.isConnected) openSteps();
    return;
  }
  addTrack('stiva', true);
  const t = tracks[sel];
  t.name = nome;
  Object.assign(t.inst, { _buf: b, name: nome, mode: modo, slices: onsets(b, 0.5), sens: 0.5, st: 0, en: 1, loop: false });
  if (modo === 'classico') Object.assign(t.inst, { sus: 1, rel: 0.2 });
  E?.tr[sel]?.inst?.set(t.inst);
  renderAll();
  openInst(sel);
  status(
    modo === 'fette'
      ? 'Ogni fetta ha il suo tasto, a partire dal Do2. Apri «Tastiera» per suonarle.'
      : 'Ora lo suoni con la tastiera: il Do4 è la nota di partenza.',
    'ok',
  );
}
/* quante battute potrebbe durare il suono: quella che cambia meno la velocità */
function edBattute(src) {
  const n = src.duration / barLen();
  return [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64].reduce((m, x) =>
    Math.abs(Math.log(x / n)) < Math.abs(Math.log(m / n)) ? x : m,
  );
}
const edNomeB = x => (x === 0.25 ? '1 battito' : x === 0.5 ? '2 battiti' : x === 1 ? '1 battuta' : x + ' battute');
function edWave() {
  const U = ED.ui,
    q = edReg();
  if (!U?.c.isConnected) return;
  const [g, W, H] = fit(U.c);
  g.fillStyle = '#101113';
  g.fillRect(0, 0, W, H);
  if (!q) return;
  const { r, t } = q,
    b = r.buf,
    D = b.duration;
  ED.vb = clamp(ED.vb, 0.01, D);
  ED.va = clamp(ED.va, 0, ED.vb - 0.005);
  const v0 = ED.va,
    v = ED.vb - ED.va,
    X = s => ((s - v0) / v) * W,
    bt = beat(),
    TOP = 16;
  /* battiti del progetto sotto il suono: si vede se sta a tempo */
  const passo = (bt / v) * W > 9 ? bt : bt * 4;
  if ((passo / v) * W > 5)
    for (let s = Math.ceil((r.start + v0) / passo - 1e-6) * passo; s < r.start + ED.vb; s += passo) {
      const x = Math.round(X(s - r.start)),
        bar = Math.abs(s / (bt * 4) - Math.round(s / (bt * 4))) < 1e-4;
      g.fillStyle = bar ? '#4a4d57' : '#24262c';
      g.fillRect(x, bar ? 0 : TOP, 1, H);
      if (bar) {
        g.fillStyle = '#a9adb8';
        g.font = '500 10px Inter,sans-serif';
        g.fillText(String(Math.round(s / (bt * 4)) + 1), x + 3, 11);
      }
    }
  const s = edSel(r);
  if (s) {
    g.fillStyle = '#7fb0ff2e';
    g.fillRect(X(s[0]), TOP, X(s[1]) - X(s[0]), H - TOP);
  }
  const C = b.numberOfChannels,
    hh = (H - TOP) / C,
    sr = b.sampleRate,
    per = (v / W) * sr;
  for (let c = 0; c < C; c++) {
    const d = b.getChannelData(c),
      mid = TOP + hh * (c + 0.5),
      amp = hh / 2 - 3;
    g.fillStyle = '#2b2e36';
    g.fillRect(0, Math.round(mid), W, 1);
    g.fillStyle = safeCol(t.color);
    const st = Math.max(1, Math.floor(per / 48));
    for (let x = 0; x < W; x++) {
      const i0 = Math.floor((v0 / v) * W * per + x * per),
        i1 = Math.min(d.length, Math.max(i0 + 1, Math.floor(i0 + per)));
      let lo = 1,
        hi = -1;
      for (let i = i0; i < i1; i += st) {
        if (d[i] < lo) lo = d[i];
        if (d[i] > hi) hi = d[i];
      }
      if (hi < lo) continue;
      const y0 = mid - Math.min(1, hi) * amp,
        y1 = mid - Math.max(-1, lo) * amp;
      g.fillRect(x, y0, 1, Math.max(1, y1 - y0));
    }
  }
  /* dissolvenze */
  g.strokeStyle = '#ffd86b';
  g.beginPath();
  if (ED.e.fi) {
    g.moveTo(X(0), H);
    g.lineTo(X(Math.min(D, ED.e.fi)), TOP);
  }
  if (ED.e.fo) {
    g.moveTo(X(Math.max(0, D - ED.e.fo)), TOP);
    g.lineTo(X(D), H);
  }
  g.stroke();
  if (s) {
    g.fillStyle = '#9cc2ff';
    g.fillRect(X(s[0]), TOP, 1, H);
    g.fillRect(X(s[1]), TOP, 1, H);
  }
}
function edPointer(c) {
  let G = null;
  const at = ev => {
    const q = c.getBoundingClientRect();
    return ED.va + ((ev.clientX - q.left) / q.width) * (ED.vb - ED.va);
  };
  c.addEventListener('pointerdown', ev => {
    if (ev.button) return;
    const q = edReg();
    if (!q) return;
    const s = at(ev),
      px = ((ED.vb - ED.va) / c.clientWidth) * 7,
      o = edSel(q.r);
    c.setPointerCapture(ev.pointerId);
    /* vicino a un bordo della scelta si sposta quel bordo, altrimenti se ne comincia una nuova */
    if (o && Math.abs(s - o[0]) < px) [ED.a, ED.b] = [o[1], s];
    else if (o && Math.abs(s - o[1]) < px) [ED.a, ED.b] = [o[0], s];
    else if (o && ev.shiftKey) [ED.a, ED.b] = [Math.abs(s - o[0]) < Math.abs(s - o[1]) ? o[1] : o[0], s];
    else ED.a = ED.b = s;
    G = true;
    edWave();
  });
  c.addEventListener('pointermove', ev => {
    if (!G) return;
    const q = edReg();
    if (!q) return;
    ED.b = clamp(at(ev), 0, q.r.buf.duration);
    edWave();
  });
  ['pointerup', 'pointercancel'].forEach(k =>
    c.addEventListener(k, () => {
      if (!G) return;
      G = null;
      if (ED.sn) {
        edStop();
        edPlay();
      }
      refresh();
    }),
  );
  c.addEventListener('dblclick', () => {
    const q = edReg();
    if (!q) return;
    ED.a = 0;
    ED.b = q.r.buf.duration;
    refresh();
  });
  c.addEventListener(
    'wheel',
    ev => {
      ev.preventDefault();
      const q = edReg();
      if (!q) return;
      const D = q.r.buf.duration,
        v = ED.vb - ED.va;
      if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY) || ev.shiftKey) {
        const d = clamp((((ev.deltaX || ev.deltaY) / c.clientWidth) * v), -ED.va, D - ED.vb);
        ED.va += d;
        ED.vb += d;
      } else {
        const s = at(ev),
          n = clamp(v * Math.exp(ev.deltaY * 0.004), Math.min(D, 0.01), D),
          a = clamp(s - ((s - ED.va) / v) * n, 0, D - n);
        ED.va = a;
        ED.vb = a + n;
      }
      edWave();
    },
    { passive: false },
  );
}
function openSound(ti, r) {
  if (!r?.buf) return;
  ensure();
  ridAll();
  const nuovo = ED.rid !== r.rid;
  ED.rid = r.rid;
  if (nuovo || !wins.snd?.isConnected) {
    edStop();
    ED.e = edOf(r);
    ED.a = ED.b = ED.va = 0;
    ED.vb = ED.dur = r.buf.duration;
    ED.stato = '';
    ED.calc++;
  }
  const body = () => {
    const c = cvs(190),
      ph = el('div', 'btph'),
      box = el('div', 'btc'),
      B = (l, f, tt, cl) => {
        const b = el('button', cl || null, l);
        if (tt) b.title = tt;
        b.onclick = () => f(b);
        return b;
      };
    ED.ui = { c };
    c.setAttribute('aria-label', 'Forma d’onda: trascina per scegliere una parte');
    c.style.cursor = 'text';
    c.style.touchAction = 'none';
    box.style.flex = '0 0 auto';
    box.append(c, ph);
    edPointer(c);
    reg(c, () => {
      if (!edReg()) {
        /* pezzo eliminato, oppure altro progetto */
        setTimeout(() => !edReg() && wins.snd?.remove(), 0);
        return;
      }
      edWave();
    });
    new ResizeObserver(edWave).observe(c);
    live(c, () => {
      const s = ED.sn;
      ph.style.display = s ? 'block' : 'none';
      if (!s) return;
      const p = Math.max(0, ctx.currentTime - s.t0),
        x = s.a + (s.loop ? p % (s.b - s.a) : Math.min(p, s.b - s.a));
      ph.style.transform = 'translateX(' + ((x - ED.va) / (ED.vb - ED.va)) * c.clientWidth + 'px)';
    });
    const pl = B('', edPlay, 'Barra spaziatrice', 'acc');
    reg(pl, () => (pl.textContent = ED.sn ? '■ Ferma' : '▶ Ascolta'));
    const info = el('span', 'plab');
    reg(info, () => {
      const q = edReg();
      if (!q) return;
      const s = edSel(q.r),
        D = q.r.buf.duration;
      info.textContent =
        ED.stato ||
        (s ? 'scelti ' + (s[1] - s[0]).toFixed(3) + ' s di ' : '') +
          D.toFixed(2) +
          ' s · ' +
          (D / barLen()).toFixed(2).replace('.', ',') +
          ' battute · ' +
          (q.r.buf.numberOfChannels > 1 ? 'stereo' : 'mono');
    });
    /* cursore e numero insieme: mentre si trascina cambia il numero, al rilascio si calcola */
    const num = (k, l, min, max, step, vedi, dai, uni) => {
      const s = el('input'),
        n = el('input', 'num'),
        d = el('label', 'edn');
      s.type = 'range';
      n.type = 'number';
      [s, n].forEach(x => {
        x.min = min;
        x.max = max;
        x.step = step;
        x.setAttribute('aria-label', l + (uni ? ' (' + uni + ')' : ''));
      });
      const va = x => edGo({ [k]: clamp(dai(clamp(x, min, max)), ...EDL[k]) });
      let tocco = false;
      s.oninput = () => {
        tocco = true;
        n.value = s.value;
      };
      s.onchange = () => {
        tocco = false;
        va(+s.value);
      };
      n.onchange = () => (isFinite(parseFloat(n.value)) ? va(parseFloat(n.value)) : refresh());
      s.ondblclick = () => va(vedi(ED0[k]));
      s.title = 'Doppio clic: valore iniziale';
      reg(s, () => {
        if (tocco) return;
        s.value = vedi(ED.e[k]);
        if (document.activeElement !== n) n.value = +vedi(ED.e[k]).toFixed(2);
        s.disabled = n.disabled = k === 'p' && ED.e.m === 'nastro';
      });
      d.append(el('span', 'plab', l), s, n, el('span', 'plab', uni || ''));
      return d;
    };
    const tempo = B(
      'Adatta alle battute ▾',
      b => {
        const q = edReg(),
          src = edSrc(q.r),
          giusta = edBattute(src);
        popMenu(b, [
          [
            'Quante battute deve durare',
            [0.25, 0.5, 1, 2, 4, 8, 16, 32]
              .map(x => [x, (x * barLen()) / src.duration])
              .filter(([, t]) => t >= EDL.t[0] && t <= EDL.t[1])
              .map(([x, t]) => [
                edNomeB(x) + (x === giusta ? ' · la più vicina' : ''),
                Math.round(t * 100) + '% della durata originale',
                () => edGo({ t }),
              ]),
          ],
        ]);
      },
      'Allunga o accorcia il suono perché duri un numero intero di battute del progetto',
    );
    const orig = B(
      'Torna all’originale',
      () => edGo({ ...ED0, m: ED.e.m }),
      'Toglie durata, nota, volume e dissolvenze. I tagli si annullano con «Annulla»',
    );
    reg(orig, () => (orig.disabled = edSame(ED.e)));
    return [
      row(
        pl,
        tgl(
          'In ciclo',
          () => ED.loop,
          v => {
            ED.loop = v;
            if (ED.sn) {
              edStop();
              edPlay();
            }
          },
        ),
        info,
        el('span', 'sp'),
        B(
          'Ingrandisci la parte',
          () => {
            const s = edSel(edReg().r);
            if (s) [ED.va, ED.vb] = s;
            edWave();
          },
          'Anche con la rotella del mouse',
        ),
        B('Tutto', () => {
          ED.va = 0;
          ED.vb = edReg().r.buf.duration;
          edWave();
        }),
      ),
      box,
      row(
        el('span', 'plab edl', 'Parte scelta'),
        B('Tieni solo questa', () => edTaglia('tieni')),
        B('Togli', () => edTaglia('togli'), 'Canc'),
        B('Rendi muta', () => edTaglia('zitto')),
        B('Dividi in fette ▾', b =>
          popMenu(b, [
            [
              'Dove dividere il suono',
              [
                ['Sui colpi', 'a ogni attacco: batteria, loop', () => edFette('colpi')],
                ['A ogni battito', '', () => edFette('battiti')],
                ['A ogni battuta', '', () => edFette('battute')],
              ],
            ],
          ]),
        ),
        B(
          'Suonalo ▾',
          b =>
            popMenu(b, [
              [
                'La parte scelta, o tutto, diventa uno strumento',
                [
                  ['Nello step sequencer', 'un colpo per ogni passo acceso', () => edSampler('colpo')],
                  ['Sulla tastiera', 'una melodia con questo suono', () => edSampler('classico')],
                  ['A fette sui tasti', 'ogni colpo su un tasto diverso', () => edSampler('fette')],
                ],
              ],
            ]),
          'Trasforma il suono in uno strumento',
        ),
      ),
      row(
        el('span', 'plab edl', 'Durata'),
        num('t', 'Durata', 25, 400, 1, t => t * 100, v => v / 100, '%'),
        pick(
          EDM,
          () => ED.e.m,
          m => (edSame(ED.e) ? (ED.e.m = m) : edGo({ m })),
          'Tipo di suono',
        ),
        tempo,
      ),
      row(
        el('span', 'plab edl', 'Nota'),
        num('p', 'Nota', -24, 24, 1, p => p, v => v, 'semitoni'),
        B('−12', () => edGo({ p: clamp(ED.e.p - 12, ...EDL.p) }), 'Un’ottava sotto', 'mini'),
        B('+12', () => edGo({ p: clamp(ED.e.p + 12, ...EDL.p) }), 'Un’ottava sopra', 'mini'),
        el('span', 'sp'),
        el('span', 'plab', 'numero con la virgola = nota di mezzo'),
      ),
      row(
        el('span', 'plab edl', 'Volume'),
        num('g', 'Volume', -36, 24, 0.5, g => g, v => v, 'dB'),
        tgl('Al massimo', () => ED.e.norm, norm => edGo({ norm })),
        tgl('Al contrario', () => ED.e.rev, rev => edGo({ rev })),
      ),
      row(
        el('span', 'plab edl', 'Dissolvenze'),
        num('fi', 'Entrata', 0, 10, 0.01, v => v, v => v, 's'),
        num('fo', 'Uscita', 0, 10, 0.01, v => v, v => v, 's'),
        el('span', 'sp'),
        orig,
      ),
      el(
        'p',
        'note',
        'Trascina sulla forma d’onda per scegliere una parte. Nelle tracce puoi allungare un suono anche senza questa finestra: tieni premuto Maiusc e trascina il suo bordo destro.',
      ),
    ];
  };
  if (wins.snd?.isConnected) {
    wins.snd.querySelector('.pwh b').textContent = 'Modifica suono · ' + r.name;
    wins.snd.style.zIndex = ++zTop;
    refresh();
    return;
  }
  shell('snd', {
    n: 'Modifica suono',
    sk: 'ro',
    w: Math.min(860, innerWidth - 24),
    title: 'Modifica suono · ' + r.name,
    body,
    close: edStop,
  });
  ED.act = true;
}
/* spazio e Canc valgono per la finestra solo se l'ultimo clic è stato lì dentro */
document.addEventListener(
  'pointerdown',
  e => {
    if (!e.target.closest?.('.menu')) ED.act = !!wins.snd?.isConnected && wins.snd.contains(e.target);
  },
  true,
);
document.addEventListener(
  'keydown',
  e => {
    if (!ED.act || !wins.snd?.isConnected || e.target.closest?.('input:not([type=range]),select,textarea')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') edPlay();
    else if (e.key === 'Delete' || e.key === 'Backspace') edTaglia('togli');
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true,
);
/* chiusa in qualunque modo, l'ascolto si ferma */
new MutationObserver(() => {
  if (!wins.snd?.isConnected && ED.sn) edStop();
}).observe(document.body, { childList: true });
