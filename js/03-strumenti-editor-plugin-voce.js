/* ---------- scheduling, live playing, recording ---------- */
let nsPos = 0,
  midiRec = null,
  kbdOn = false,
  kbdOct = 4;
const held = new Map();
function schedNotes(e, a, b, list, T) {
  tracks.forEach((t, i) => {
    const ins = e.tr[i]?.inst;
    if (!ins) return;
    t.regions.forEach(r => {
      if (!r.notes || r.start >= b || r.start + r.len <= a) return;
      r.notes.forEach(nt => {
        const at = r.start + nt.t;
        if (at < a || at >= b || nt.t >= r.len) return;
        const vc = ins.note(T(at), nt.n, nt.v, Math.max(0.02, Math.min(nt.d, r.len - nt.t)));
        if (vc) list.push(vc);
      });
    });
  });
}
const instTrack = () => {
  const a = tracks.findIndex(t => t.arm && t.inst);
  return a >= 0 ? a : tracks[sel]?.inst ? sel : -1;
};
async function noteOn(n, v = 0.85) {
  const ti = instTrack();
  if (ti < 0) {
    status('Seleziona o arma una traccia strumento per suonare.', 'err');
    return;
  }
  await ensure();
  E.tr[ti]?.inst?.on(n, v);
  held.set(n, ti);
  if (midiRec && recording && midiRec.t === tracks[ti]) midiRec.open[n] = { n, v, t: now() - recFrom };
  hiKey(n, true);
}
function noteOff(n) {
  const ti = held.get(n);
  held.delete(n);
  if (ti != null) E?.tr[ti]?.inst?.off(n);
  if (midiRec?.open[n]) {
    const o = midiRec.open[n];
    o.d = Math.max(0.03, now() - recFrom - o.t);
    midiRec.notes.push(o);
    delete midiRec.open[n];
  }
  hiKey(n, false);
}
function finishMidiRec() {
  const m = midiRec;
  midiRec = null;
  Object.values(m.open).forEach(o => {
    o.d = Math.max(0.03, pos - recFrom - o.t);
    m.notes.push(o);
  });
  if (!m.notes.length) {
    status('Nessuna nota registrata.', 'err');
    return;
  }
  const bar = beat() * 4,
    len = Math.max(bar, Math.ceil((pos - recFrom) / bar) * bar),
    ti = takeTrack(m.t)[0],
    t = tracks[ti],
    r = {
      start: recFrom,
      len,
      notes: m.notes.filter(x => x.t >= 0),
      name: 'Ripresa MIDI ' + (t.regions.length + 1),
    };
  t.regions.push(r);
  selR = r;
  sel = ti;
  renderAll();
}
function hiKey(n, on) {
  document.querySelectorAll('.kbd [data-n="' + n + '"]').forEach(k => k.classList.toggle('down', on));
}
const KMAP = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  o: 13,
  l: 14,
  p: 15,
};
function keyboardEl() {
  const k = el('div', 'kbd');
  let lo = 48;
  const build = () => {
    k.replaceChildren();
    const wh = [0, 2, 4, 5, 7, 9, 11];
    for (let n = lo; n < lo + 25; n++) {
      const isB = !wh.includes(n % 12),
        b = el('div', isB ? 'kb b' : 'kb w');
      b.dataset.n = n;
      if (n % 12 === 0) b.append(el('span', null, NOTE(n)));
      b.onpointerdown = ev => {
        ev.preventDefault();
        b.setPointerCapture(ev.pointerId);
        noteOn(n, clamp(0.5 + (ev.offsetY / b.clientHeight) * 0.5, 0.3, 1));
      };
      b.onpointerup = b.onpointercancel = () => noteOff(n);
      k.append(b);
    }
  };
  const nav = el('div', 'kbn'),
    dn = el('button', null, '◀ ottava'),
    up = el('button', null, 'ottava ▶');
  dn.onclick = () => {
    lo = Math.max(24, lo - 12);
    build();
  };
  up.onclick = () => {
    lo = Math.min(96, lo + 12);
    build();
  };
  nav.append(
    dn,
    el('span', 'plab', 'tastiera: clic sui tasti, oppure attiva «Tastiera» e usa A-W-S-E-D…'),
    up,
  );
  build();
  const w = el('div');
  w.append(nav, k);
  return w;
}
function openInst(i) {
  const t = tracks[i],
    p = t.inst,
    I = INST[p.k];
  shell('inst' + i, {
    n: I.n,
    sk: I.sk,
    w: I.w,
    title: I.n + ' · ' + t.name,
    pre: I.pre,
    onPre: n => {
      Object.assign(p, JSON.parse(JSON.stringify(I.pre[n])));
      E?.tr[i]?.inst?.set(p);
    },
    body: () => [nameRow(I.n, I.s), ...I.ui(p, () => E?.tr[i]?.inst?.set(p), i), keyboardEl()],
  });
}
/* ---------- controller MIDI esterni (Web MIDI) ---------- */
let midiAcc = null,
  midiSus = false;
const midiPorts = new Map(),
  midiHeld = new Map(),
  midiSusp = new Set();
function midiMsg(id, ev) {
  const [s, d1 = 0, d2 = 0] = ev.data,
    c = s & 0xf0;
  if (s >= 0xf0) return;
  let set = midiHeld.get(id);
  if (!set) midiHeld.set(id, (set = new Set()));
  if (c === 0x90 && d2 > 0) {
    midiSusp.delete(d1);
    set.add(d1);
    noteOn(d1, Math.max(0.05, d2 / 127));
  } else if (c === 0x80 || c === 0x90) {
    set.delete(d1);
    if (midiSus) midiSusp.add(d1);
    else noteOff(d1);
  } else if (c === 0xb0) {
    if (d1 === 64) {
      midiSus = d2 >= 64;
      if (!midiSus) {
        midiSusp.forEach(n => noteOff(n));
        midiSusp.clear();
      }
    } else if (d1 === 120 || d1 === 123) midiPanic();
  }
}
function midiPanic() {
  midiSus = false;
  midiSusp.clear();
  midiHeld.forEach(s => s.clear());
  [...held.keys()].forEach(n => noteOff(n));
}
function midiRelease(id) {
  const s = midiHeld.get(id);
  midiHeld.delete(id);
  s?.forEach(n => {
    midiSusp.delete(n);
    noteOff(n);
  });
}
function midiBind() {
  const names = [];
  midiAcc.inputs.forEach(inp => {
    if (inp.state !== 'connected') return;
    inp.onmidimessage = ev => midiMsg(inp.id, ev);
    names.push(inp.name || 'MIDI');
  });
  const b = $('#midiB');
  b.classList.toggle('on', names.length > 0);
  b.title = names.length ? 'MIDI collegati: ' + names.join(', ') : 'Collega un controller MIDI';
  return names;
}
async function midiInit() {
  if (!navigator.requestMIDIAccess) {
    status(
      'Questo browser non supporta i controller MIDI (Web MIDI): usa Chrome, Edge o Firefox. Puoi suonare con la tastiera del computer («Tastiera»).',
      'err',
    );
    return;
  }
  if (!midiAcc) {
    try {
      midiAcc = await navigator.requestMIDIAccess({ sysex: false });
    } catch (err) {
      status(
        (err?.name === 'SecurityError' || err?.name === 'NotAllowedError'
          ? 'Accesso MIDI negato: consentilo dalle impostazioni del sito.'
          : 'MIDI non disponibile (' + (err?.name || 'errore') + ').') +
          " Usa Chrome o Edge.",
        'err',
      );
      return;
    }
    midiAcc.inputs.forEach(p => p.state === 'connected' && midiPorts.set(p.id, p.name));
    midiAcc.onstatechange = ev => {
      const p = ev.port;
      if (!p || p.type !== 'input') return;
      if (p.state === 'disconnected' && midiPorts.has(p.id)) {
        midiPorts.delete(p.id);
        midiRelease(p.id);
        status('Controller MIDI scollegato: ' + (p.name || 'dispositivo') + '.', 'err');
      } else if (p.state === 'connected' && !midiPorts.has(p.id)) {
        midiPorts.set(p.id, p.name);
        status('Controller MIDI collegato: ' + (p.name || 'dispositivo') + '.', 'ok');
      }
      midiBind();
    };
  }
  const names = midiBind();
  status(
    names.length
      ? 'MIDI collegati: ' + names.join(', ') + '. Suona sulla traccia strumento selezionata o armata.'
      : 'Nessun controller MIDI trovato: collegalo, verrà rilevato automaticamente.',
    names.length ? 'ok' : 'err',
  );
}
/* ---------- piano roll ---------- */
function openRoll(i, r) {
  const t = tracks[i],
    isDr = t.inst?.k === 'tamburo',
    lo = isDr ? 36 : 24,
    hi = isDr ? 52 : 96,
    RHh = isDr ? 18 : 11,
    KW = isDr ? 92 : 40;
  let gsz = 0.25,
    selN = null;
  const body = () => {
    const wrap = el('div', 'roll'),
      c = el('canvas'),
      vc = el('canvas', 'vel');
    wrap.append(c);
    const H = (hi - lo) * RHh;
    c.style.height = H + 'px';
    const geo = () => {
        const W = c.clientWidth;
        return {
          W,
          X: s => KW + (s / r.len) * (W - KW - 6),
          S: x => ((x - KW) / (W - KW - 6)) * r.len,
          Y: n => (hi - 1 - n) * RHh,
          N: y => hi - 1 - Math.floor(y / RHh),
        };
      },
      b = () => beat(),
      G2 = () => b() * gsz;
    const paint = () => {
      const [g, W] = fit(c),
        q = geo();
      g.fillStyle = '#17181b';
      g.fillRect(0, 0, W, H);
      for (let n = lo; n < hi; n++) {
        const y = q.Y(n),
          bk = [1, 3, 6, 8, 10].includes(n % 12);
        g.fillStyle = bk && !isDr ? '#141517' : '#1b1c20';
        g.fillRect(KW, y, W - KW, RHh);
        g.fillStyle = '#0d0d0e';
        g.fillRect(KW, y + RHh - 1, W - KW, 1);
        g.fillStyle = isDr ? '#26272b' : bk ? '#222' : '#d9d9dc';
        g.fillRect(0, y, KW - 2, RHh - 1);
        g.fillStyle = isDr ? '#c7c7cb' : '#555';
        g.font = '500 ' + (isDr ? 10 : 8) + 'px Inter,sans-serif';
        if (isDr) g.fillText(t.inst.pads[n - 36]?.name || '', 4, y + RHh - 5);
        else if (n % 12 === 0) g.fillText(NOTE(n), 3, y + RHh - 2);
      }
      for (let s = 0; s <= r.len + 1e-6; s += G2()) {
        const x = Math.round(q.X(s)) + 0.5,
          isB = Math.abs(s / (b() * 4) - Math.round(s / (b() * 4))) < 1e-6,
          isQ = Math.abs(s / b() - Math.round(s / b())) < 1e-6;
        g.fillStyle = isB ? '#3a3b40' : isQ ? '#2a2b2f' : '#202125';
        g.fillRect(x, 0, 1, H);
      }
      r.notes.forEach(nt => {
        if (nt.n < lo || nt.n >= hi) return;
        const x = q.X(nt.t),
          w = Math.max(3, q.X(nt.t + nt.d) - x),
          y = q.Y(nt.n);
        g.fillStyle = nt === selN ? '#fff' : mix(t.color, 255, 0.25 - nt.v * 0.25);
        g.globalAlpha = 0.55 + nt.v * 0.45;
        g.fillRect(x + 0.5, y + 1, w - 1, RHh - 2);
        g.globalAlpha = 1;
        g.strokeStyle = '#000a';
        g.strokeRect(x + 0.5, y + 1.5, w - 1, RHh - 3);
      });
      const ph = now() - r.start;
      if (ph >= 0 && ph <= r.len) {
        g.fillStyle = '#fff';
        g.fillRect(Math.round(q.X(ph)), 0, 1, H);
      }
      const [v, VW, VH] = fit(vc);
      v.fillStyle = '#121315';
      v.fillRect(0, 0, VW, VH);
      v.fillStyle = '#ffffff60';
      v.font = '500 10px Inter,sans-serif';
      v.fillText('velocità', 4, 12);
      r.notes.forEach(nt => {
        const x = q.X(nt.t);
        v.fillStyle = nt === selN ? '#fff' : t.color;
        v.fillRect(x, VH - nt.v * (VH - 4), 3, nt.v * (VH - 4));
      });
    };
    live(c, () => {
      if (playing) paint();
    });
    reg(c, paint);
    let dr = null;
    const at = ev => {
        const rc = c.getBoundingClientRect();
        return [ev.clientX - rc.left, ev.clientY - rc.top];
      },
      find = (x, y) => {
        const q = geo();
        return [...r.notes].reverse().find(nt => {
          const x0 = q.X(nt.t),
            x1 = Math.max(x0 + 3, q.X(nt.t + nt.d)),
            y0 = q.Y(nt.n);
          return x >= x0 && x <= x1 && y >= y0 && y < y0 + RHh;
        });
      };
    const aud = n => {
      if (E?.tr[i]?.inst) {
        const v2 = E.tr[i].inst.note(ctx.currentTime + 0.01, n, 0.8, 0.2);
      }
    };
    c.addEventListener('pointerdown', async ev => {
      if (!ctx) await ensure();
      const [x, y] = at(ev),
        q = geo();
      if (x < KW) {
        aud(q.N(y));
        return;
      }
      const h2 = find(x, y);
      try {
        c.setPointerCapture(ev.pointerId);
      } catch (_) {}
      if (h2 && (ev.altKey || ev.button === 2)) {
        r.notes.splice(r.notes.indexOf(h2), 1);
        selN = null;
        paint();
        draw();
        return;
      }
      if (h2) {
        selN = h2;
        const x1 = q.X(h2.t + h2.d);
        dr = { nt: h2, mode: x > x1 - 6 ? 'len' : 'move', dx: q.S(x) - h2.t, n0: h2.n, y0: y };
      } else {
        const s = Math.floor(q.S(x) / G2()) * G2(),
          nt = {
            t: clamp(s, 0, r.len - G2()),
            d: isDr ? b() / 4 : G2(),
            n: clamp(q.N(y), lo, hi - 1),
            v: 0.85,
          };
        r.notes.push(nt);
        selN = nt;
        dr = { nt, mode: 'len' };
      }
      aud(selN.n);
      paint();
      draw();
    });
    c.addEventListener('pointermove', ev => {
      const [x, y] = at(ev),
        q = geo();
      if (!dr) {
        const h2 = find(x, y);
        c.style.cursor = h2 ? (x > q.X(h2.t + h2.d) - 6 ? 'ew-resize' : 'grab') : 'crosshair';
        return;
      }
      const nt = dr.nt;
      if (dr.mode === 'len') nt.d = Math.max(G2() / 2, Math.round((q.S(x) - nt.t) / G2()) * G2() || G2());
      else {
        nt.t = clamp(Math.round((q.S(x) - dr.dx) / G2()) * G2(), 0, r.len - nt.d / 4);
        const nn = clamp(q.N(y), lo, hi - 1);
        if (nn !== nt.n) {
          nt.n = nn;
          aud(nn);
        }
      }
      paint();
      draw();
    });
    c.addEventListener('pointerup', () => {
      dr = null;
    });
    c.addEventListener('contextmenu', ev => ev.preventDefault());
    c.addEventListener('dblclick', ev => {
      const [x, y] = at(ev),
        h2 = find(x, y);
      if (h2) {
        r.notes.splice(r.notes.indexOf(h2), 1);
        selN = null;
        paint();
        draw();
      }
    });
    vc.addEventListener('pointerdown', ev => {
      vc.setPointerCapture(ev.pointerId);
      const f = e2 => {
        const rc = vc.getBoundingClientRect(),
          q = geo(),
          x = e2.clientX - rc.left;
        let best = null,
          bd = 10;
        r.notes.forEach(nt => {
          const d = Math.abs(q.X(nt.t) - x);
          if (d < bd) {
            bd = d;
            best = nt;
          }
        });
        if (best) {
          best.v = clamp(1 - (e2.clientY - rc.top) / rc.height, 0.05, 1);
          selN = best;
          paint();
        }
      };
      f(ev);
      vc.onpointermove = f;
    });
    vc.addEventListener('pointerup', () => (vc.onpointermove = null));
    const qz = el('button', null, 'Quantizza');
    qz.onclick = () => {
      r.notes.forEach(nt => {
        nt.t = Math.round(nt.t / G2()) * G2();
      });
      paint();
      draw();
    };
    const ln = pick(
      [
        [1, '1 battuta'],
        [2, '2 battute'],
        [4, '4 battute'],
        [8, '8 battute'],
        [16, '16 battute'],
      ],
      () => Math.round(r.len / (b() * 4)),
      v => {
        r.len = +v * b() * 4;
        paint();
        draw();
      },
      'Lunghezza regione',
    );
    const gs = pick(
      [
        [1, 'griglia 1/4'],
        [0.5, '1/8'],
        [0.25, '1/16'],
        [0.125, '1/32'],
      ],
      () => gsz,
      v => {
        gsz = +v;
        paint();
      },
      'Griglia',
    );
    const nm = el('input', 'tname');
    nm.value = r.name;
    nm.setAttribute('aria-label', 'Nome regione');
    nm.oninput = () => {
      r.name = nm.value;
      draw();
    };
    setTimeout(() => {
      wrap.scrollTop = Math.max(0, (hi - 72) * RHh - wrap.clientHeight / 2);
      paint();
    }, 0);
    return [
      row(
        nm,
        gs,
        ln,
        qz,
        el('span', 'sp'),
        el('span', 'plab', 'clic aggiunge · trascina sposta · bordo destro allunga · doppio clic toglie'),
      ),
      wrap,
      vc,
    ];
  };
  shell('roll' + i + '_' + t.regions.indexOf(r), {
    n: 'Editor note',
    sk: 'pr',
    w: 780,
    title: 'Editor note · ' + t.name,
    body,
  });
}

/* ---------- region tools: pitch editing and restoration ---------- */
const wait = () => new Promise(r => setTimeout(r, 30));
function monoDown(buf, target) {
  const sr = buf.sampleRate,
    f = Math.max(1, Math.floor(sr / target)),
    L = buf.getChannelData(0),
    R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L,
    n = Math.floor(buf.length / f),
    x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < f; j++) {
      const k = i * f + j;
      s += L[k] + R[k];
    }
    x[i] = s / (2 * f);
  }
  return [x, sr / f];
}
function pitchTrack(buf) {
  const [x, rs] = monoDown(buf, 12000),
    W = 512,
    tmin = Math.floor(rs / 1100),
    tmax = Math.floor(rs / 65),
    hop = Math.round(rs * 0.01),
    fr = [],
    d = new Float32Array(tmax + 2);
  for (let s = 0; s + W + tmax < x.length; s += hop) {
    let e = 0;
    for (let j = 0; j < W; j++) e += x[s + j] * x[s + j];
    const rms = Math.sqrt(e / W);
    if (rms < 0.006) {
      fr.push({ t: s / rs, f: 0, rms });
      continue;
    }
    let run = 0,
      best = -1;
    d[0] = 1;
    for (let tau = 1; tau <= tmax; tau++) {
      let sum = 0;
      for (let j = 0; j < W; j++) {
        const df = x[s + j] - x[s + j + tau];
        sum += df * df;
      }
      run += sum;
      d[tau] = run ? (sum * tau) / run : 1;
    }
    for (let tau = tmin; tau < tmax; tau++)
      if (d[tau] < 0.15) {
        while (tau + 1 < tmax && d[tau + 1] < d[tau]) tau++;
        best = tau;
        break;
      }
    if (best < 1) {
      fr.push({ t: s / rs, f: 0, rms });
      continue;
    }
    const a = d[best - 1],
      b = d[best],
      c = d[best + 1],
      den = a + c - 2 * b,
      sh = den ? (0.5 * (a - c)) / den : 0;
    fr.push({ t: s / rs, f: rs / (best + sh), rms });
  }
  return { fr, hop: hop / rs };
}
const f2m = f => 69 + 12 * Math.log2(f / 440);
function segNotes(fr) {
  const out = [];
  let cur = null;
  const close = () => {
    if (cur && cur.end - cur.start >= 5) {
      const s = [...cur.ms].sort((a, b) => a - b);
      cur.c = s[s.length >> 1];
      cur.tg = Math.round(cur.c * 100) / 100;
      out.push(cur);
    }
    cur = null;
  };
  fr.forEach((q, k) => {
    const m = q.f ? f2m(q.f) : null;
    if (m != null && cur && k === cur.end + 1 && Math.abs(m - cur.mean) < 0.8) {
      cur.end = k;
      cur.ms.push(m);
      cur.mean += (m - cur.mean) / cur.ms.length;
    } else {
      close();
      if (m != null) cur = { start: k, end: k, ms: [m], mean: m };
    }
  });
  close();
  return out;
}
const SCALES = {
  maggiore: [0, 2, 4, 5, 7, 9, 11],
  minore: [0, 2, 3, 5, 7, 8, 10],
  cromatica: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  pentatonica: [0, 3, 5, 7, 10],
};
const snapScale = (m, key, sc) => {
  let best = Math.round(m),
    bd = 1e9;
  for (let n = Math.floor(m) - 3; n <= Math.ceil(m) + 3; n++) {
    if (!SCALES[sc].includes((((n - key) % 12) + 12) % 12)) continue;
    const d = Math.abs(n - m);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  return best;
};
function psola(buf, fr, hop, ratio) {
  const sr = buf.sampleRate,
    len = buf.length,
    ch = buf.numberOfChannels,
    src = [...Array(ch)].map((_, c) => buf.getChannelData(c)),
    acc = src.map(() => new Float32Array(len)),
    ws = new Float32Array(len);
  const fi = t => Math.min(fr.length - 1, Math.max(0, Math.round(t / hop))),
    f0 = t => (fr.length ? fr[fi(t)].f : 0),
    marks = [];
  for (let t = 0; t < len; ) {
    marks.push(t);
    const f = f0(t / sr);
    t += f ? sr / f : sr / 120;
  }
  let ts = 0,
    ai = 0;
  while (ts < len) {
    while (ai + 1 < marks.length && Math.abs(marks[ai + 1] - ts) <= Math.abs(marks[ai] - ts)) ai++;
    const ta = marks[ai],
      f = f0(ta / sr),
      P = f ? sr / f : sr / 120,
      r = f ? ratio[fi(ta / sr)] : 1,
      half = Math.max(8, Math.round(P)),
      a0 = Math.round(ta),
      d0 = Math.round(ts);
    for (let k = -half; k <= half; k++) {
      const si = a0 + k,
        di = d0 + k;
      if (si < 0 || si >= len || di < 0 || di >= len) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * k) / half);
      for (let c = 0; c < ch; c++) acc[c][di] += w * src[c][si];
      ws[di] += w;
    }
    ts += P / r;
  }
  const out = ctx.createBuffer(ch, len, sr);
  for (let c = 0; c < ch; c++) {
    const o = out.getChannelData(c),
      a = acc[c],
      s = src[c];
    for (let i = 0; i < len; i++) o[i] = ws[i] > 0.05 ? a[i] / ws[i] : s[i];
  }
  return out;
}
function setBuf(ti, r, b) {
  r.orig = r.orig || r.buf;
  r.buf = b;
  r.pk = peaks(b);
  draw();
  renderInsp();
}
function openTune(ti, r) {
  const st2v = { key: 0, scale: 'maggiore', amt: 1, drift: 0.3 },
    A = { fr: [], hop: 0.01, notes: [] };
  let ready = false,
    drag = null;
  const body = () => {
    const c = cvs(260),
      info = el('div', 'pinfo');
    info.textContent = "Analizzo l'intonazione della regione…";
    const lim = () => {
      let lo = 200,
        hi = 0;
      A.notes.forEach(n => {
        lo = Math.min(lo, n.c, n.tg);
        hi = Math.max(hi, n.c, n.tg);
      });
      if (hi < lo) {
        lo = 55;
        hi = 72;
      }
      return [Math.floor(lo) - 3, Math.ceil(hi) + 3];
    };
    const geo = () => {
      const W = c.clientWidth,
        H = c.clientHeight,
        [lo, hi] = lim(),
        D = r.buf.duration;
      return {
        W,
        H,
        lo,
        hi,
        X: t => 44 + (t / D) * (W - 52),
        Y: m => 8 + ((hi - m) / (hi - lo)) * (H - 16),
        M: y => hi - ((y - 8) / (H - 16)) * (hi - lo),
      };
    };
    const paint = () => {
      const [g, W, H] = fit(c),
        q = geo();
      g.fillStyle = '#14161b';
      g.fillRect(0, 0, W, H);
      g.font = '500 9px Inter,sans-serif';
      for (let n = Math.ceil(q.lo); n <= q.hi; n++) {
        const y = Math.round(q.Y(n)) + 0.5,
          inS = SCALES[st2v.scale].includes((((n - st2v.key) % 12) + 12) % 12);
        g.fillStyle = inS ? '#1c1f26' : '#16181d';
        g.fillRect(44, q.Y(n + 0.5), W - 52, q.Y(n - 0.5) - q.Y(n + 0.5));
        g.fillStyle = '#ffffff10';
        g.fillRect(44, y, W - 52, 1);
        g.fillStyle = inS ? '#ffffff90' : '#ffffff40';
        g.fillText(NOTE(n), 4, y + 3);
      }
      if (!ready) return;
      g.beginPath();
      let on = false;
      A.fr.forEach((f, k) => {
        if (!f.f) {
          on = false;
          return;
        }
        const x = q.X(k * A.hop),
          y = q.Y(f2m(f.f));
        on ? g.lineTo(x, y) : g.moveTo(x, y);
        on = true;
      });
      g.strokeStyle = '#ffffff55';
      g.lineWidth = 1;
      g.stroke();
      A.notes.forEach(n => {
        const x0 = q.X(n.start * A.hop),
          x1 = q.X(n.end * A.hop),
          y = q.Y(n.c),
          yt = q.Y(n.tg),
          hh = Math.max(6, (q.Y(0) - q.Y(1)) * 0.7);
        if (Math.abs(n.tg - n.c) > 0.05) {
          g.strokeStyle = '#7ad7ff';
          g.setLineDash([3, 3]);
          g.strokeRect(x0, y - hh / 2, x1 - x0, hh);
          g.setLineDash([]);
        }
        g.fillStyle = n === drag?.n ? '#ffffff' : '#ff9f43';
        rr2(g, x0, yt - hh / 2, Math.max(4, x1 - x0), hh, 4);
        g.fill();
        g.fillStyle = '#000a';
        g.font = '600 9px Inter,sans-serif';
        if (x1 - x0 > 28) g.fillText(NOTE(Math.round(n.tg)), x0 + 4, yt + 3);
      });
    };
    reg(c, paint);
    const hit = (x, y) => {
      const q = geo();
      return A.notes.find(
        n => x >= q.X(n.start * A.hop) && x <= q.X(n.end * A.hop) && Math.abs(y - q.Y(n.tg)) < 9,
      );
    };
    c.addEventListener('pointerdown', ev => {
      const rc = c.getBoundingClientRect(),
        n = hit(ev.clientX - rc.left, ev.clientY - rc.top);
      if (!n) return;
      c.setPointerCapture(ev.pointerId);
      drag = { n, y0: ev.clientY, t0: n.tg };
      paint();
    });
    c.addEventListener('pointermove', ev => {
      const rc = c.getBoundingClientRect();
      if (!drag) {
        c.style.cursor = hit(ev.clientX - rc.left, ev.clientY - rc.top) ? 'ns-resize' : 'default';
        return;
      }
      const q = geo(),
        dm = (drag.y0 - ev.clientY) / (q.Y(0) - q.Y(1));
      drag.n.tg = ev.altKey ? drag.t0 + dm : Math.round(drag.t0 + dm);
      paint();
      showTip(ev, NOTE(Math.round(drag.n.tg)) + (ev.altKey ? ' (libero)' : ''));
    });
    c.addEventListener('pointerup', () => {
      drag = null;
      tip.style.display = 'none';
      paint();
    });
    const ratios = () => {
      const R = new Float32Array(A.fr.length).fill(1);
      A.notes.forEach(n => {
        for (let k = n.start; k <= n.end; k++) {
          const f = A.fr[k].f;
          if (!f) continue;
          const m = f2m(f),
            nm =
              m + (n.tg - n.c) + (n.c - m) * st2v.drift * (Math.abs(n.tg - n.c) > 0.01 || st2v.drift ? 1 : 0);
          R[k] = Math.pow(2, (nm - m) / 12);
        }
      });
      const S = new Float32Array(R.length);
      for (let k = 0; k < R.length; k++) {
        let s = 0,
          c2 = 0;
        for (let j = k - 2; j <= k + 2; j++)
          if (j >= 0 && j < R.length) {
            s += R[j];
            c2++;
          }
        S[k] = s / c2;
      }
      return S;
    };
    const snapAll = el('button', null, 'Correggi alla scala');
    snapAll.onclick = () => {
      A.notes.forEach(n => {
        const t = snapScale(n.c, st2v.key, st2v.scale);
        n.tg = n.c + (t - n.c) * st2v.amt;
      });
      paint();
    };
    const reset = el('button', null, 'Azzera spostamenti');
    reset.onclick = () => {
      A.notes.forEach(n => (n.tg = n.c));
      paint();
    };
    const apply = el('button', 'acc', 'Applica alla regione');
    apply.onclick = async () => {
      if (!ready) return;
      apply.disabled = true;
      info.textContent = 'Ricalcolo la voce…';
      await wait();
      try {
        setBuf(ti, r, psola(r.orig || r.buf, A.fr, A.hop, ratios()));
        info.textContent =
          "Fatto. La regione ora suona con l'intonazione corretta; puoi tornare indietro con «Ripristina».";
        status('Intonazione applicata a ' + r.name + '.', 'ok');
      } catch (err) {
        info.textContent = 'Non riuscito: ' + err.message;
      }
      apply.disabled = false;
    };
    const undo = el('button', null, 'Ripristina originale');
    undo.onclick = () => {
      if (r.orig) {
        setBuf(ti, r, r.orig);
        r.orig = null;
        info.textContent = "Regione riportata all'originale.";
      }
    };
    (async () => {
      await wait();
      const src = r.orig || r.buf;
      if (src.duration > 240) {
        info.textContent = 'La regione è più lunga di 4 minuti: tagliala prima di correggerla.';
        return;
      }
      const t = pitchTrack(src);
      A.fr = t.fr;
      A.hop = t.hop;
      A.notes = segNotes(A.fr);
      ready = true;
      info.textContent = A.notes.length
        ? A.notes.length +
          ' note trovate. Trascinale in alto o in basso (Alt per spostamenti fini), oppure usa «Correggi alla scala».'
        : 'Nessuna nota intonata trovata: serve una voce o uno strumento monofonico.';
      paint();
    })();
    return [
      c,
      info,
      row(
        el('span', 'plab', 'Tonalità'),
        pick(
          [...Array(12)].map((_, k) => [String(k), NOTE(k + 60).replace(/\d+$/, '')]),
          () => st2v.key,
          v => {
            st2v.key = +v;
            paint();
          },
          'Tonalità',
        ),
        pick(
          Object.keys(SCALES).map(k => [k, k]),
          () => st2v.scale,
          v => {
            st2v.scale = v;
            paint();
          },
          'Scala',
        ),
        knob({ k: 'amt', l: 'Correzione', min: 0, max: 1, f: pct, c: '#ff9f43', sz: 's' }, st2v, () => {}),
        knob({ k: 'drift', l: 'Stabilità', min: 0, max: 1, f: pct, c: '#ff9f43', sz: 's' }, st2v, () => {}),
        snapAll,
        reset,
      ),
      row(el('span', 'sp'), undo, apply),
    ];
  };
  shell('tune' + ti + '_' + tracks[ti].regions.indexOf(r), {
    n: 'Intonatore',
    sk: 'in',
    w: 720,
    title: 'Intonatore · ' + r.name,
    body: () => [nameRow('Intonatore', "modifica l'intonazione nota per nota"), ...body()],
  });
}
function rr2(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
}
/* restoration */
function spectro(buf, cols) {
  const [x, rs] = monoDown(buf, 22050),
    N = 1024,
    re = new Float32Array(N),
    im = new Float32Array(N),
    C = Math.min(cols, Math.max(1, Math.floor(x.length / 256))),
    out = [];
  for (let c = 0; c < C; c++) {
    const s = Math.floor((c / C) * (x.length - N));
    for (let k = 0; k < N; k++) {
      re[k] = (x[s + k] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N));
      im[k] = 0;
    }
    fft(re, im);
    const col = new Float32Array(N / 2);
    for (let k = 0; k < N / 2; k++) col[k] = 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-12);
    out.push(col);
  }
  return { cols: out, sr: rs };
}
function denoise(x, red, sens) {
  const N = 2048,
    H = 512,
    n = x.length,
    out = new Float32Array(n),
    win = new Float32Array(N).map((_, k) => 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N)),
    nF = Math.floor((n - N) / H) + 1;
  if (nF < 8) return x;
  const en = [];
  for (let f = 0; f < nF; f++) {
    let e = 0;
    for (let k = 0; k < N; k += 4) e += x[f * H + k] * x[f * H + k];
    en.push([e, f]);
  }
  en.sort((a, b) => a[0] - b[0]);
  const q = en.slice(0, Math.max(4, Math.floor(nF * 0.1))),
    prof = new Float32Array(N / 2 + 1),
    re = new Float32Array(N),
    im = new Float32Array(N);
  q.forEach(([, f]) => {
    for (let k = 0; k < N; k++) {
      re[k] = x[f * H + k] * win[k];
      im[k] = 0;
    }
    fft(re, im);
    for (let k = 0; k <= N / 2; k++) prof[k] += Math.hypot(re[k], im[k]) / q.length;
  });
  const floor = dbg(-red),
    over = 1 + sens * 3,
    gs = new Float32Array(N / 2 + 1).fill(1);
  for (let f = 0; f < nF; f++) {
    for (let k = 0; k < N; k++) {
      re[k] = x[f * H + k] * win[k];
      im[k] = 0;
    }
    fft(re, im);
    for (let k = 0; k <= N / 2; k++) {
      const m = Math.hypot(re[k], im[k]),
        gk = m > 1e-12 ? Math.max(floor, 1 - (over * prof[k]) / m) : floor;
      gs[k] = 0.55 * gs[k] + 0.45 * gk;
      re[k] *= gs[k];
      im[k] *= gs[k];
      if (k && k < N / 2) {
        re[N - k] = re[k];
        im[N - k] = -im[k];
      }
    }
    for (let k = 0; k < N; k++) im[k] = -im[k];
    fft(re, im);
    for (let k = 0; k < N; k++) out[f * H + k] += ((re[k] / N) * win[k]) / 1.5;
  }
  const tail = (nF - 1) * H + N;
  for (let i = tail; i < n; i++) out[i] = x[i];
  for (let i = 0; i < Math.min(N, n); i++)
    if (i < H * 3) out[i] = out[i] * (i / (H * 3)) + x[i] * (1 - i / (H * 3));
  return out;
}
function dehum(x, sr, base, harm, depth) {
  let y = x;
  for (let h = 1; h <= harm; h++) {
    const f = base * h;
    if (f > sr / 2 - 100) break;
    y = runBQ(y, rbj('notch', f, sr, 20 + depth * 40));
  }
  return y;
}
function declick(x, sens) {
  const y = Float32Array.from(x),
    n = x.length,
    B = 2048,
    k = 40 - sens * 30;
  let fixed = 0;
  for (let b = 0; b < n; b += B) {
    let s = 0,
      c = 0;
    for (let i = Math.max(2, b); i < Math.min(n, b + B); i++) {
      s += Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]);
      c++;
    }
    const mad = s / Math.max(1, c) + 1e-6;
    for (let i = Math.max(2, b); i < Math.min(n, b + B); i++) {
      if (Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]) > k * mad) {
        const a = Math.max(0, i - 14),
          z = Math.min(n - 1, i + 14);
        for (let j = a + 1; j < z; j++) y[j] = y[a] + ((y[z] - y[a]) * (j - a)) / (z - a);
        fixed++;
        i = z;
      }
    }
  }
  return [y, fixed];
}
function openRestore(ti, r) {
  const S = {
    nz: true,
    red: 12,
    sens: 0.5,
    hum: false,
    hz: 50,
    harm: 4,
    hd: 0.5,
    clk: false,
    cs: 0.5,
    norm: false,
  };
  let sp = null;
  const body = () => {
    const c = cvs(190),
      info = el('div', 'pinfo');
    info.textContent =
      'Spettrogramma della regione: il rumore di fondo è la nebbia uniforme, il ronzio sono righe orizzontali in basso, i click sono righe verticali.';
    const paint = () => {
      const [g, W, H] = fit(c);
      g.fillStyle = '#08090b';
      g.fillRect(0, 0, W, H);
      if (!sp) return;
      const rows = Math.min(160, H - 18),
        cw = W / sp.cols.length,
        rh = (H - 18) / rows;
      for (let x = 0; x < sp.cols.length; x++) {
        const col = sp.cols[x];
        for (let y = 0; y < rows; y++) {
          const f = 30 * Math.pow(sp.sr / 2 / 30, (y + 0.5) / rows),
            bin = Math.min(col.length - 1, Math.round((f / (sp.sr / 2)) * col.length)),
            v = clamp((col[bin] + 40) / 70);
          if (v < 0.03) continue;
          g.fillStyle = `hsl(${260 - v * 220},90%,${10 + v * 55}%)`;
          g.fillRect(x * cw, H - 18 - (y + 1) * rh, cw + 0.6, rh + 0.6);
        }
      }
      g.fillStyle = '#ffffffa0';
      g.font = '500 10px Inter,sans-serif';
      [100, 1000, 10000].forEach(f => {
        const y = H - 18 - (Math.log(f / 30) / Math.log(sp.sr / 2 / 30)) * (H - 18);
        g.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), 4, y);
      });
      g.fillText('0 s', 4, H - 5);
      g.textAlign = 'right';
      g.fillText(r.buf.duration.toFixed(1) + ' s', W - 4, H - 5);
      g.textAlign = 'start';
    };
    reg(c, paint);
    const recompute = async () => {
      await wait();
      sp = spectro(r.buf, 360);
      paint();
    };
    recompute();
    const apply = el('button', 'acc', 'Applica alla regione');
    apply.onclick = async () => {
      apply.disabled = true;
      info.textContent = 'Elaboro… (qualche secondo per le regioni lunghe)';
      await wait();
      try {
        const src = r.orig || r.buf,
          sr = src.sampleRate,
          out = ctx.createBuffer(src.numberOfChannels, src.length, sr);
        let clicks = 0;
        for (let ch = 0; ch < src.numberOfChannels; ch++) {
          let x = src.getChannelData(ch);
          if (S.hum) x = dehum(x, sr, S.hz, S.harm, S.hd);
          if (S.clk) {
            const [y, f] = declick(x, S.cs);
            x = y;
            clicks += f;
          }
          if (S.nz) x = denoise(x, S.red, S.sens);
          out.getChannelData(ch).set(x);
        }
        if (S.norm) {
          let pk = 0;
          for (let ch = 0; ch < out.numberOfChannels; ch++) {
            const d = out.getChannelData(ch);
            for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
          }
          const g = pk ? dbg(-1) / pk : 1;
          for (let ch = 0; ch < out.numberOfChannels; ch++) {
            const d = out.getChannelData(ch);
            for (let i = 0; i < d.length; i++) d[i] *= g;
          }
        }
        setBuf(ti, r, out);
        await recompute();
        info.textContent =
          'Fatto' +
          (S.clk ? ': ' + clicks + ' click riparati' : '') +
          ". Confronta ascoltando; «Ripristina» torna all'originale.";
        status('Restauro applicato a ' + r.name + '.', 'ok');
      } catch (err) {
        info.textContent = 'Non riuscito: ' + err.message;
      }
      apply.disabled = false;
    };
    const undo = el('button', null, 'Ripristina originale');
    undo.onclick = async () => {
      if (r.orig) {
        setBuf(ti, r, r.orig);
        r.orig = null;
        await recompute();
        info.textContent = "Regione riportata all'originale.";
      }
    };
    return [
      c,
      info,
      grp(
        'Riduzione rumore',
        row(
          tgl(
            'Attiva',
            () => S.nz,
            v => (S.nz = v),
          ),
        ),
        kr(
          [
            { k: 'red', l: 'Riduzione', min: 3, max: 40, f: v => Math.round(v) + ' dB' },
            { k: 'sens', l: 'Sensibilità', min: 0, max: 1, f: pct },
          ].map(d => ({ ...d, c: '#b197fc' })),
          S,
          () => {},
          'gr',
          's',
        ),
      ),
      grp(
        'Ronzio elettrico',
        row(
          tgl(
            'Attiva',
            () => S.hum,
            v => (S.hum = v),
          ),
          bRow(
            [
              [50, '50 Hz (Europa)'],
              [60, '60 Hz (USA)'],
            ],
            () => S.hz,
            v => (S.hz = v),
            'mini',
          ),
        ),
        kr(
          [
            { k: 'harm', l: 'Armoniche', min: 1, max: 10, step: 1, f: v => String(v) },
            { k: 'hd', l: 'Profondità', min: 0, max: 1, f: pct },
          ].map(d => ({ ...d, c: '#b197fc' })),
          S,
          () => {},
          'gr',
          's',
        ),
      ),
      grp(
        'Click e scoppiettii',
        row(
          tgl(
            'Attiva',
            () => S.clk,
            v => (S.clk = v),
          ),
        ),
        kr([{ k: 'cs', l: 'Sensibilità', min: 0, max: 1, f: pct, c: '#b197fc' }], S, () => {}, 'gr', 's'),
      ),
      row(
        tgl(
          'Normalizza a -1 dB',
          () => S.norm,
          v => (S.norm = v),
        ),
        el('span', 'sp'),
        undo,
        apply,
      ),
    ];
  };
  shell('rest' + ti + '_' + tracks[ti].regions.indexOf(r), {
    n: 'Restauro',
    sk: 'rs',
    w: 700,
    title: 'Restauro · ' + r.name,
    body: () => [nameRow('Restauro', 'rumore, ronzio e click'), ...body()],
  });
}

/* ===================== PRT plugin pack 2 ===================== */
/* ---------- shared helpers ---------- */
let _sy = false;
const songT0 = ac => (isOff(ac) ? 0 : playing || _sy ? t0 - p0 : ac.currentTime - pos);
const fcurve = (f, n = 4096) => {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = f((i / (n - 1)) * 2 - 1);
  return c;
};
const frac = x => x - Math.floor(x);
function rampBuf(ac) {
  if (ac._rmp) return ac._rmp;
  const n = ac.sampleRate,
    b = ac.createBuffer(1, n, ac.sampleRate),
    d = b.getChannelData(0);
  for (let k = 0; k < n; k++) d[k] = k / n;
  return (ac._rmp = b);
}
/* asymmetric envelope follower: max(fast, slow) of |x|, then mapped */
function det2(ac, src, tA, tR, f) {
  const r = shaper(ac, ABS),
    la = BQ(ac, 'lowpass', 1 / (2 * Math.PI * tA), 0.5),
    lr = BQ(ac, 'lowpass', 1 / (2 * Math.PI * tR), 0.5),
    sum = G(ac, 0.5),
    neg = G(ac, -1),
    dif = G(ac),
    ab = shaper(ac, ABS),
    m = shaper(ac, mapCurve(f));
  src.connect(r);
  r.connect(la);
  r.connect(lr);
  la.connect(sum);
  lr.connect(sum);
  la.connect(dif);
  lr.connect(neg);
  neg.connect(dif);
  dif.connect(ab);
  ab.connect(sum);
  sum.connect(m);
  return {
    m,
    nodes: [r, la, lr, sum, neg, dif, ab, m],
    tau: (a, b) => {
      ST(la.frequency, 1 / (2 * Math.PI * a), ac);
      ST(lr.frequency, 1 / (2 * Math.PI * b), ac);
    },
    map: f2 => {
      m.curve = mapCurve(f2);
    },
  };
}
/* pitch shifter with a continuously variable ratio (two crossfaded delay taps driven by one looping ramp) */
function vshift(ac, W = 0.04) {
  const i = G(ac),
    o = G(ac),
    src = ac.createBufferSource();
  src.buffer = rampBuf(ac);
  src.loop = true;
  src.playbackRate.value = 0;
  const tap = off => {
    const d = ac.createDelay(1),
      ph = shaper(
        ac,
        fcurve(x => (x < 0 ? 0 : frac(x + off) - 0.5)),
      ),
      mg = G(ac, 0),
      wn = shaper(
        ac,
        fcurve(x => (x < 0 ? 0 : Math.pow(Math.sin(Math.PI * frac(x + off)), 2))),
      ),
      g = G(ac, 0);
    d.delayTime.value = W / 2 + 0.003;
    src.connect(ph);
    ph.connect(mg);
    mg.connect(d.delayTime);
    src.connect(wn);
    wn.connect(g.gain);
    i.connect(d);
    d.connect(g);
    g.connect(o);
    return mg;
  };
  const A = tap(0),
    B = tap(0.5);
  src.start();
  return {
    i,
    o,
    set(ratio, tc = 0.03) {
      const r = ratio - 1;
      ST(src.playbackRate, Math.abs(r) / W, ac, tc);
      const m = r > 0 ? -W : W;
      ST(A.gain, m, ac, tc);
      ST(B.gain, m, ac, tc);
    },
    kill() {
      try {
        src.stop();
      } catch (_) {}
    },
  };
}
/* sidechain helper: connects another track's input to a node */
function scLink(ac, dst) {
  let cur = null;
  return {
    to(src) {
      if (src === cur) return;
      if (cur)
        try {
          cur.disconnect(dst);
        } catch (_) {}
      if (src) src.connect(dst);
      cur = src;
    },
    kill() {
      if (cur)
        try {
          cur.disconnect(dst);
        } catch (_) {}
    },
  };
}
const scPick = (p, h, lab = 'Sidechain') => [
  el('span', 'plab', lab),
  pick(
    [['-1', 'nessuna'], ...tracks.map((t2, k) => [String(k), t2.name]).filter(([k]) => +k !== h.sc)],
    () => p.sc,
    v => {
      p.sc = +v;
      h.rew ? h.rew() : 0;
      h.nd()?.set(p, E);
    },
    'Traccia di ' + lab.toLowerCase(),
  ),
];
const grBar = (g, x, y, w, h, db, max, col, lab) => {
  g.fillStyle = '#0a0c10';
  g.fillRect(x, y, w, h);
  const v = clamp(Math.abs(db) / max) * h;
  g.fillStyle = col;
  if (db < 0) g.fillRect(x, y, w, v);
  else g.fillRect(x, y + h - v, w, v);
  g.fillStyle = '#ffffffa0';
  g.font = '500 10px Inter,sans-serif';
  g.textAlign = 'center';
  g.fillText(lab, x + w / 2, y + h + 12);
  g.fillText((db > 0 ? '+' : '') + db.toFixed(1), x + w / 2, y - 4);
  g.textAlign = 'start';
};
const meanOf = an => {
  const b = an._b || (an._b = new Float32Array(an.fftSize));
  an.getFloatTimeDomainData(b);
  let s = 0;
  for (const v of b) s += v;
  return s / b.length;
};
const dbOf = v => 20 * Math.log10(Math.max(1e-5, v));
const beats = v =>
  v === 0.25
    ? '1/16'
    : v === 1 / 3
      ? '1/8 terz.'
      : v === 0.5
        ? '1/8'
        : v === 0.75
          ? '1/8 punt.'
          : v === 1
            ? '1/4'
            : v === 2
              ? '1/2'
              : v === 4
                ? '1 battuta'
                : v === 8
                  ? '2 battute'
                  : v + ' mov.';
const KEYS = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
Object.assign(SCALES, {
  maggiore: [0, 2, 4, 5, 7, 9, 11],
  minore: [0, 2, 3, 5, 7, 8, 10],
  'minore armonica': [0, 2, 3, 5, 7, 8, 11],
  'pentatonica minore': [0, 3, 5, 7, 10],
  'pentatonica maggiore': [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
  dorica: [0, 2, 3, 5, 7, 9, 10],
  frigia: [0, 1, 3, 5, 7, 8, 10],
  cromatica: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
});
const maskOf = (k, s) => [...Array(12)].map((_, n) => SCALES[s].includes((n - k + 12) % 12));
function snapNote(m, mask) {
  let best = Math.round(m),
    bd = 1e9;
  for (let n = Math.floor(m) - 7; n <= Math.ceil(m) + 7; n++)
    if (mask[((n % 12) + 12) % 12]) {
      const d = Math.abs(n - m);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
  return best;
}
const YD = new Float32Array(2048);
function yinF(buf, sr, lo = 70, hi = 1100) {
  const N = buf.length,
    W = N >> 1,
    tmin = Math.max(2, Math.floor(sr / hi)),
    tmax = Math.min(W - 2, Math.ceil(sr / lo));
  let e = 0;
  for (let k = 0; k < N; k += 2) e += buf[k] * buf[k];
  if (Math.sqrt(e / (N / 2)) < 0.008) return 0;
  let run = 0;
  YD[0] = 1;
  for (let t = 1; t <= tmax; t++) {
    let s = 0;
    for (let k = 0; k < W; k += 2) {
      const v = buf[k] - buf[k + t];
      s += v * v;
    }
    run += s;
    YD[t] = run ? (s * t) / run : 1;
  }
  for (let t = tmin; t < tmax; t++)
    if (YD[t] < 0.15 && YD[t] <= YD[t + 1]) {
      const a = YD[t - 1],
        b = YD[t],
        c = YD[t + 1],
        den = a - 2 * b + c,
        x = den ? (0.5 * (a - c)) / den : 0;
      return sr / (t + clamp(x, -1, 1));
    }
  return 0;
}

/* ===== Parrot: real-time pitch correction ===== */
FX.sintonia = {
  n: 'Parrot',
  s: "Correzione dell'intonazione in tempo reale, da naturale a effetto trap",
  sk: 'sn',
  w: 600,
  tick: true,
  def: () => ({
    key: 9,
    scale: 'minore',
    mask: maskOf(9, 'minore'),
    speed: 20,
    amt: 1,
    tr: 0,
    mix: 1,
    out: 0,
  }),
  pre: {
    'Effetto trap (robotico)': { speed: 0, amt: 1, mix: 1 },
    'Pop naturale': { speed: 55, amt: 0.85, mix: 1 },
    'Correzione leggera': { speed: 160, amt: 0.6, mix: 1 },
    'Doppia corretta': { speed: 10, amt: 1, mix: 0.5 },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      an = ac.createAnalyser(),
      sh = vshift(ac, 0.04),
      wet = G(ac),
      dry = G(ac, 0),
      buf = new Float32Array(2048);
    an.fftSize = 2048;
    i.connect(an);
    i.connect(sh.i);
    sh.o.connect(wet);
    wet.connect(o);
    i.connect(dry);
    dry.connect(o);
    const nd = {
      i,
      o,
      cur: { f: 0, m: 0, t: 0 },
      set(q) {
        p = q;
        ST(wet.gain, p.mix * dbg(p.out), ac);
        ST(dry.gain, (1 - p.mix) * dbg(p.out), ac);
        if (!nd.cur.f) sh.set(Math.pow(2, p.tr / 12), 0.02);
      },
      tick() {
        an.getFloatTimeDomainData(buf);
        const f = yinF(buf, ac.sampleRate);
        if (!f) {
          nd.cur = { f: 0, m: nd.cur.m, t: nd.cur.t };
          return;
        }
        const m = 69 + 12 * Math.log2(f / 440),
          t = snapNote(m, p.mask),
          c = (t - m) * p.amt + p.tr;
        nd.cur = { f, m, t };
        sh.set(Math.pow(2, c / 12), Math.max(0.0015, p.speed / 1000 / 3));
      },
      kill: sh.kill,
    };
    return nd;
  },
  ui(p, ap, h) {
    const c = cvs(170),
      N = 220,
      H1 = new Float32Array(N).fill(NaN),
      H2 = new Float32Array(N).fill(NaN);
    let hi = 0,
      cy = 60;
    const col = '#7cf0c8';
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        cu = nd && p.on ? nd.cur : { f: 0 };
      hi = (hi + 1) % N;
      H1[hi] = cu.f ? cu.m : NaN;
      H2[hi] = cu.f ? cu.m + (cu.t - cu.m) * p.amt + p.tr : NaN;
      if (cu.f) cy += (cu.m - cy) * 0.08;
      g.fillStyle = '#08141a';
      g.fillRect(0, 0, W, H);
      const x0 = 42,
        sp = (H - 16) / 12,
        Y = m => H / 2 - (m - cy) * sp;
      g.font = '500 10px Inter,sans-serif';
      g.textBaseline = 'middle';
      for (let n = Math.floor(cy - 7); n <= Math.ceil(cy + 7); n++) {
        const y = Math.round(Y(n)) + 0.5;
        if (y < 0 || y > H) continue;
        const inS = p.mask[((n % 12) + 12) % 12];
        g.fillStyle = inS ? '#ffffff12' : '#ffffff04';
        g.fillRect(x0, y - sp / 2, W - x0, sp);
        g.fillStyle = inS ? '#cfeee4' : '#ffffff40';
        g.fillText(NOTE(n), 6, y);
      }
      [
        [H1, '#ffffff55', 1],
        [H2, col, 2],
      ].forEach(([A, cl, lw]) => {
        g.beginPath();
        let on = false;
        for (let k = 0; k < N; k++) {
          const v = A[(hi + 1 + k) % N],
            x = x0 + (k / (N - 1)) * (W - x0 - 8);
          if (isFinite(v)) {
            const y = Y(v);
            on ? g.lineTo(x, y) : g.moveTo(x, y);
            on = true;
          } else on = false;
        }
        g.strokeStyle = cl;
        g.lineWidth = lw;
        g.stroke();
      });
      g.lineWidth = 1;
      g.textAlign = 'right';
      g.font = '600 22px Inter,sans-serif';
      g.fillStyle = col;
      g.fillText(cu.f ? NOTE(cu.t + Math.round(p.tr)) : '—', W - 12, 22);
      g.font = '500 11px Inter,sans-serif';
      g.fillStyle = '#ffffffa0';
      g.fillText(
        cu.f
          ? 'cantata ' + cents(Math.round((cu.m - Math.round(cu.m)) * 100)) + ' da ' + NOTE(Math.round(cu.m))
          : 'in attesa di voce',
        W - 12,
        44,
      );
      g.textAlign = 'start';
      g.textBaseline = 'alphabetic';
    };
    live(c, paint);
    reg(c, paint);
    const keys = el('div', 'lbtn mini');
    KEYS.forEach((nm, k) => {
      const b = el('button', null, nm);
      b.title = 'Includi o escludi ' + nm;
      b.onclick = () => {
        p.mask[k] = !p.mask[k];
        refresh();
      };
      reg(b, () => b.classList.toggle('on', !!p.mask[k]));
      keys.append(b);
    });
    return [
      row(
        el('span', 'plab', 'Tonalità'),
        pick(
          KEYS.map((n, k) => [String(k), n]),
          () => p.key,
          v => {
            p.key = +v;
            p.mask = maskOf(p.key, p.scale);
            ap();
          },
          'Tonalità',
        ),
        el('span', 'plab', 'Scala'),
        pick(
          Object.keys(SCALES).map(s => [s, s]),
          () => p.scale,
          v => {
            p.scale = v;
            p.mask = maskOf(p.key, p.scale);
            ap();
          },
          'Scala',
        ),
      ),
      c,
      keys,
      kr(
        [
          {
            k: 'speed',
            l: 'Velocità',
            min: 0,
            max: 400,
            f: v => (v < 1 ? 'istantanea' : Math.round(v) + ' ms'),
            sz: 'l',
          },
          { k: 'amt', l: 'Forza', min: 0, max: 1, f: pct },
          { k: 'tr', l: 'Trasponi', min: -12, max: 12, step: 1, bi: 1, f: st },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
      el(
        'div',
        'hint',
        "Velocità 0 dà l'effetto robotico della trap; 40–80 ms una correzione pop naturale. Usala su una voce sola, senza riverbero prima.",
      ),
    ];
  },
};

/* ===== Vocal Strip: vocal chain (gate, peak compressor, optical leveler) ===== */
const golaSat = a => fcurve(x => x - (a * x * x * x) / 3 + a * 0.15 * x * x);
FX.gola = {
  n: 'Catena voce',
  s: 'Voce in primo piano: gate, compressore per i picchi e livellatore',
  sk: 'go',
  w: 560,
  def: () => ({ gate: -60, peak: 0.5, lev: 0.5, fast: '4', out: 0 }),
  pre: {
    'Rap in faccia': { gate: -55, peak: 0.75, lev: 0.6, fast: '8', out: 0 },
    'Pop morbido': { gate: -65, peak: 0.35, lev: 0.55, fast: '4', out: 0 },
    'Tutti i tasti': { gate: -50, peak: 0.9, lev: 0.4, fast: 'all', out: -2 },
    Parlato: { gate: -58, peak: 0.4, lev: 0.7, fast: '4', out: 0 },
    'Voce rock': { gate: -55, peak: 0.65, lev: 0.5, fast: '8', out: 0 },
    'Voce jazz / acustica': { gate: -68, peak: 0.25, lev: 0.45, fast: '4', out: 0 },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      gv = G(ac, 0),
      sm = BQ(ac, 'lowpass', 60, 0.5),
      c1 = ac.createDynamicsCompressor(),
      m1 = G(ac),
      sat = shaper(ac, golaSat(0.22), '2x'),
      c2 = ac.createDynamicsCompressor(),
      m2 = G(ac),
      og = G(ac);
    const d = det2(ac, i, 0.002, 0.12, () => 1);
    d.m.connect(sm);
    sm.connect(gv.gain);
    [i, gv, c1, m1, sat, c2, m2, og, o].reduce((a, b) => (a.connect(b), b));
    let fk = '';
    return {
      i,
      o,
      c1,
      c2,
      set(q) {
        p = q;
        d.map(l => (p.gate <= -89 ? 1 : clamp((l - p.gate + 3) / 6)));
        const R = p.fast === 'all' ? 20 : +p.fast,
          t1 = -p.peak * 34,
          t2 = -p.lev * 30;
        ST(c1.threshold, t1, ac);
        ST(c1.ratio, R, ac);
        ST(c1.knee, p.fast === 'all' ? 0 : 3, ac);
        ST(c1.attack, 0.0004, ac);
        ST(c1.release, p.fast === 'all' ? 0.04 : 0.07, ac);
        ST(m1.gain, dbg(-t1 * (1 - 1 / R) * 0.42), ac);
        ST(c2.threshold, t2, ac);
        ST(c2.ratio, 3, ac);
        ST(c2.knee, 12, ac);
        ST(c2.attack, 0.012, ac);
        ST(c2.release, 0.4, ac);
        ST(m2.gain, dbg(-t2 * 0.67 * 0.42), ac);
        if (fk !== p.fast) {
          fk = p.fast;
          sat.curve = golaSat(p.fast === 'all' ? 0.55 : 0.22);
        }
        ST(og.gain, dbg(p.out), ac);
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(110),
      col = '#ffcf6b';
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        a = nd && p.on ? nd.c1.reduction : 0,
        b = nd && p.on ? nd.c2.reduction : 0;
      g.fillStyle = '#17130b';
      g.fillRect(0, 0, W, H);
      const bw = (W - 60) / 2;
      [
        [a, 'Picchi (veloce)'],
        [b, 'Livello (ottico)'],
      ].forEach(([v, l], k) => {
        const x = 20 + k * (bw + 20),
          y = 26;
        g.fillStyle = '#0a0805';
        g.fillRect(x, y, bw, 22);
        g.fillStyle = k ? '#ff9f43' : col;
        g.fillRect(x + bw - clamp(-v / 20) * bw, y, clamp(-v / 20) * bw, 22);
        g.fillStyle = '#ffffffb0';
        g.font = '500 11px Inter,sans-serif';
        g.fillText(l, x, y - 8);
        g.textAlign = 'right';
        g.fillText(v.toFixed(1) + ' dB', x + bw, y - 8);
        g.textAlign = 'start';
        g.fillStyle = '#ffffff40';
        for (let d2 = 0; d2 <= 20; d2 += 5) {
          const xx = x + bw - (d2 / 20) * bw;
          g.fillRect(xx, y + 24, 1, 5);
          g.fillText(String(-d2), xx - 6, y + 40);
        }
      });
    };
    live(c, paint);
    reg(c, paint);
    return [
      c,
      bRow(
        [
          ['4', '4:1'],
          ['8', '8:1'],
          ['12', '12:1'],
          ['20', '20:1'],
          ['all', 'Tutti i tasti'],
        ],
        () => p.fast,
        v => {
          p.fast = v;
          ap();
        },
      ),
      kr(
        [
          { k: 'peak', l: 'Picchi', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'lev', l: 'Livello', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'gate', l: 'Gate', min: -90, max: -30, f: v => (v <= -89 ? 'spento' : Math.round(v) + ' dB') },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'am',
        's',
      ),
    ];
  },
};

/* ===== Breeze: air and sheen ===== */
FX.brezza = {
  n: 'Air EQ',
  s: 'Aria e brillantezza sulle alte frequenze',
  sk: 'br',
  w: 460,
  def: () => ({ mid: 0.3, high: 0.4, tone: 11000, mix: 1 }),
  pre: {
    'Voce pop': { mid: 0.35, high: 0.5, tone: 11000, mix: 1 },
    'Solo aria': { mid: 0, high: 0.6, tone: 14000, mix: 1 },
    Brillante: { mid: 0.6, high: 0.4, tone: 9000, mix: 1 },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      hs = BQ(ac, 'highshelf', 11000, null, 0),
      hp = BQ(ac, 'highpass', 3000, 0.7),
      hp2 = BQ(ac, 'highpass', 3000, 0.7),
      pre = G(ac, 1),
      ex = shaper(
        ac,
        fcurve(x => Math.tanh(3 * x) / Math.tanh(3)),
        '4x',
      ),
      hp3 = BQ(ac, 'highpass', 4500, 0.7),
      eg = G(ac, 0),
      wet = G(ac),
      dry = G(ac, 0);
    i.connect(hs);
    hs.connect(wet);
    i.connect(hp);
    hp.connect(hp2);
    hp2.connect(pre);
    pre.connect(ex);
    ex.connect(hp3);
    hp3.connect(eg);
    eg.connect(wet);
    wet.connect(o);
    i.connect(dry);
    dry.connect(o);
    const d = det(ac, hp2, 0.03, () => 0);
    d.m.connect(hs.gain);
    return {
      i,
      o,
      set(q) {
        p = q;
        ST(hs.frequency, p.tone, ac);
        ST(hs.gain, p.high * 10, ac);
        d.map(l => -clamp((l + 24) / 18) * p.high * 5);
        ST(pre.gain, 1 + p.mid * 5, ac);
        ST(eg.gain, (p.mid * 0.5) / (1 + p.mid * 2), ac);
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix, ac);
      },
    };
  },
  ui(p, ap) {
    const col = '#9fe7ff';
    return [
      el('div', 'pbig', 'Aria'),
      kr(
        [
          { k: 'mid', l: 'Aria media', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'high', l: 'Aria alta', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'tone', l: 'Frequenza', min: 6000, max: 18000, log: 1, f: hz },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'st',
        's',
      ),
      el('div', 'hint', 'Si abbassa da sola quando le alte sono già forti, così non diventa tagliente.'),
    ];
  },
};

/* ===== Twins: micro-pitch stereo doubler ===== */
const GSTY = [
  { n: 'Stretto', c: 6, d: 6 },
  { n: 'Medio', c: 11, d: 12 },
  { n: 'Largo', c: 17, d: 20 },
];
FX.gemelli = {
  n: 'Doubler',
  s: 'Raddoppio stereo con micro-intonazione, per doppie e ad-lib',
  sk: 'ge',
  w: 460,
  def: () => ({ style: 1, det: 0.5, focus: 200, mix: 0.5 }),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      hp = BQ(ac, 'highpass', 200, 0.7),
      pd = ac.createDelay(0.1),
      L = vshift(ac, 0.03),
      R = vshift(ac, 0.042),
      mg2 = ac.createChannelMerger(2),
      wet = G(ac),
      dry = G(ac);
    i.connect(hp);
    hp.connect(pd);
    pd.connect(L.i);
    pd.connect(R.i);
    const lm = G(ac),
      rm = G(ac);
    [lm, rm].forEach(x => {
      x.channelCount = 1;
      x.channelCountMode = 'explicit';
    });
    L.o.connect(lm);
    R.o.connect(rm);
    lm.connect(mg2, 0, 0);
    rm.connect(mg2, 0, 1);
    mg2.connect(wet);
    wet.connect(o);
    i.connect(dry);
    dry.connect(o);
    return {
      i,
      o,
      set(q) {
        p = q;
        const S = GSTY[p.style],
          c2 = S.c * (0.4 + p.det * 1.2);
        L.set(Math.pow(2, -c2 / 1200), 0.05);
        R.set(Math.pow(2, c2 / 1200), 0.05);
        ST(pd.delayTime, (S.d / 1000) * (0.5 + p.det), ac);
        ST(hp.frequency, p.focus, ac);
        ST(wet.gain, p.mix * 1.2, ac);
        ST(dry.gain, 1 - p.mix * 0.3, ac);
      },
      kill() {
        L.kill();
        R.kill();
      },
    };
  },
  ui(p, ap) {
    const col = '#c9a7ff';
    return [
      bRow(
        GSTY.map((s, k) => [k, s.n]),
        () => p.style,
        v => {
          p.style = v;
          ap();
        },
      ),
      kr(
        [
          { k: 'det', l: 'Intonazione', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'focus', l: 'Bassi al centro', min: 20, max: 800, log: 1, f: hz },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
    ];
  },
};

/* ===== De-esser: de-esser ===== */
FX.sibilo = {
  n: 'De-esser',
  s: 'De-esser: doma le S taglienti',
  sk: 'sb',
  w: 520,
  def: () => ({ f: 6500, thr: -32, rng: 8, mode: 'banda', listen: false }),
  pre: {
    'Voce maschile': { f: 5500, thr: -32, rng: 8, mode: 'banda' },
    'Voce femminile': { f: 7500, thr: -32, rng: 8, mode: 'banda' },
    'Bus voci': { f: 6500, thr: -28, rng: 6, mode: 'larga' },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      dh = BQ(ac, 'highpass', 4000, 0.7),
      db = BQ(ac, 'bandpass', 6500, 1.2),
      pk = BQ(ac, 'peaking', 6500, 1.4, 0),
      shf = BQ(ac, 'highshelf', 5000, null, 0),
      ga = G(ac, 1),
      gb = G(ac, 0),
      lg = G(ac, 0),
      mg2 = G(ac, 1),
      gan = ac.createAnalyser();
    gan.fftSize = 256;
    i.connect(dh);
    dh.connect(db);
    const d = det2(ac, db, 0.0015, 0.07, () => 0);
    d.m.connect(ga);
    d.m.connect(gb);
    ga.connect(pk.gain);
    gb.connect(shf.gain);
    d.m.connect(gan);
    i.connect(pk);
    pk.connect(shf);
    shf.connect(mg2);
    mg2.connect(o);
    db.connect(lg);
    lg.connect(o);
    return {
      i,
      o,
      gan,
      set(q) {
        p = q;
        [db, pk].forEach(x => ST(x.frequency, p.f, ac));
        ST(dh.frequency, p.f * 0.6, ac);
        ST(shf.frequency, p.f * 0.8, ac);
        d.map(l => (l > p.thr ? -Math.min(p.rng, (l - p.thr) * 1.4) : 0));
        ST(ga.gain, p.mode === 'banda' ? 1 : 0, ac);
        ST(gb.gain, p.mode === 'banda' ? 0 : 1, ac);
        ST(lg.gain, p.listen ? 1 : 0, ac);
        ST(mg2.gain, p.listen ? 0 : 1, ac);
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(90),
      col = '#ff8fb1',
      hist = new Float32Array(160);
    let k0 = 0;
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        v = nd && p.on ? Math.min(0, meanOf(nd.gan)) : 0;
      hist[(k0 = (k0 + 1) % 160)] = v;
      g.fillStyle = '#1a0e13';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffffff14';
      for (let d2 = 3; d2 <= 12; d2 += 3) {
        const y = Math.round(6 + (d2 / 12) * (H - 12)) + 0.5;
        g.fillRect(0, y, W, 1);
      }
      g.beginPath();
      g.moveTo(0, 6);
      for (let k = 0; k < 160; k++) {
        const vv = hist[(k0 + 1 + k) % 160];
        g.lineTo((k / 159) * W, 6 + clamp(-vv / 12) * (H - 12));
      }
      g.lineTo(W, 6);
      g.fillStyle = col + '88';
      g.fill();
      g.fillStyle = '#ffffffc0';
      g.font = '600 12px Inter,sans-serif';
      g.fillText('riduzione ' + v.toFixed(1) + ' dB', 8, H - 8);
    };
    live(c, paint);
    reg(c, paint);
    return [
      c,
      row(
        bRow(
          [
            ['banda', 'Banda'],
            ['larga', 'Larga'],
          ],
          () => p.mode,
          v => {
            p.mode = v;
            ap();
          },
        ),
        tgl(
          'Ascolta le S',
          () => p.listen,
          v => {
            p.listen = v;
            ap();
          },
        ),
      ),
      kr(
        [
          { k: 'f', l: 'Frequenza', min: 2500, max: 12000, log: 1, f: hz },
          { k: 'thr', l: 'Soglia', min: -60, max: 0, f: dB, sz: 'l' },
          { k: 'rng', l: 'Massimo', min: 1, max: 18, f: v => '-' + v.toFixed(0) + ' dB' },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
    ];
  },
};

/* ===== Helm: vocal rider ===== */
FX.timone = {
  n: 'Vocal Rider',
  s: 'Livellatore automatico: tiene costante il volume della voce',
  sk: 'tm',
  w: 520,
  def: () => ({ tgt: -16, rng: 8, spd: 0.5, floor: -48, out: 0 }),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      vca = G(ac, 0),
      sm = BQ(ac, 'lowpass', 8, 0.5),
      og = G(ac),
      gan = ac.createAnalyser();
    gan.fftSize = 512;
    const d = det(ac, i, 0.2, () => 1);
    d.m.connect(sm);
    sm.connect(vca.gain);
    sm.connect(gan);
    i.connect(vca);
    vca.connect(og);
    og.connect(o);
    return {
      i,
      o,
      gan,
      set(q) {
        p = q;
        d.tau(0.03 + (1 - p.spd) * 0.5);
        ST(sm.frequency, 2 + p.spd * 10, ac);
        d.map(l => (l < p.floor ? 1 : dbg(clamp(p.tgt - l, -p.rng, p.rng))));
        ST(og.gain, dbg(p.out), ac);
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(130),
      col = '#6be3ff',
      N = 200,
      hist = new Float32Array(N);
    let k0 = 0;
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        v = nd && p.on ? clamp(dbOf(meanOf(nd.gan)), -p.rng, p.rng) : 0;
      hist[(k0 = (k0 + 1) % N)] = v;
      g.fillStyle = '#0b1418';
      g.fillRect(0, 0, W, H);
      const Y = d2 => H / 2 - (d2 / Math.max(1, p.rng)) * (H / 2 - 10);
      g.fillStyle = '#ffffff18';
      g.fillRect(0, Math.round(Y(0)), W - 70, 1);
      g.beginPath();
      for (let k = 0; k < N; k++) {
        const x = (k / (N - 1)) * (W - 80),
          y = Y(hist[(k0 + 1 + k) % N]);
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.stroke();
      g.lineWidth = 1;
      const fx = W - 46;
      g.fillStyle = '#000';
      g.fillRect(fx + 10, 8, 6, H - 16);
      g.fillStyle = '#d9dde3';
      g.fillRect(fx, Y(v) - 7, 26, 14);
      g.fillStyle = '#111';
      g.fillRect(fx, Y(v) - 0.5, 26, 1);
      g.fillStyle = '#ffffffb0';
      g.font = '500 10px Inter,sans-serif';
      g.fillText((v > 0 ? '+' : '') + v.toFixed(1), fx - 2, H - 2);
    };
    live(c, paint);
    reg(c, paint);
    return [
      c,
      kr(
        [
          { k: 'tgt', l: 'Livello voluto', min: -40, max: -4, f: dB, sz: 'l' },
          { k: 'rng', l: 'Escursione', min: 1, max: 18, f: v => '±' + v.toFixed(0) + ' dB' },
          { k: 'spd', l: 'Velocità', min: 0, max: 1, f: pct },
          { k: 'floor', l: 'Ignora sotto', min: -80, max: -20, f: dB },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'st',
        's',
      ),
      el(
        'div',
        'hint',
        'Mettilo prima del compressore: alza le parti piano e abbassa quelle forti, senza toccare i silenzi.',
      ),
    ];
  },
};

/* ===== Medusa: gate / expander ===== */
FX.cancello = {
  n: 'Medusa',
  s: 'Noise gate ed expander con filtri sul rilevatore',
  sk: 'cn',
  w: 540,
  def: () => ({ thr: -45, rng: -60, ratio: 10, att: 1, rel: 120, hp: 80, lp: 12000, listen: false }),
  pre: {
    'Voce: togli i rientri': { thr: -48, rng: -25, ratio: 4, att: 2, rel: 150, hp: 120, lp: 10000 },
    'Rullante secco': { thr: -30, rng: -80, ratio: 20, att: 0.5, rel: 60, hp: 200, lp: 8000 },
    'Expander dolce': { thr: -50, rng: -12, ratio: 2, att: 5, rel: 200, hp: 60, lp: 16000 },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      hp = BQ(ac, 'highpass', 80, 0.7),
      lp = BQ(ac, 'lowpass', 12000, 0.7),
      vca = G(ac, 0),
      sm = BQ(ac, 'lowpass', 300, 0.5),
      lg = G(ac, 0),
      mg2 = G(ac),
      gan = ac.createAnalyser();
    gan.fftSize = 256;
    i.connect(hp);
    hp.connect(lp);
    const d = det2(ac, lp, 0.001, 0.1, () => 1);
    d.m.connect(sm);
    sm.connect(vca.gain);
    sm.connect(gan);
    i.connect(vca);
    vca.connect(mg2);
    mg2.connect(o);
    lp.connect(lg);
    lg.connect(o);
    return {
      i,
      o,
      gan,
      set(q) {
        p = q;
        ST(hp.frequency, p.hp, ac);
        ST(lp.frequency, p.lp, ac);
        d.tau(p.att / 1000, p.rel / 1000);
        d.map(l => (l >= p.thr ? 1 : dbg(Math.max(p.rng, (l - p.thr) * (p.ratio - 1)))));
        ST(lg.gain, p.listen ? 1 : 0, ac);
        ST(mg2.gain, p.listen ? 0 : 1, ac);
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(130),
      col = '#9be36b';
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        gr = nd && p.on ? dbOf(meanOf(nd.gan)) : 0;
      g.fillStyle = '#10160c';
      g.fillRect(0, 0, W, H);
      const s = H - 20,
        x0 = 10,
        y0 = 8,
        X = v => x0 + ((v + 80) / 80) * s,
        Yv = v => y0 + s - ((v + 80) / 80) * s;
      g.strokeStyle = '#ffffff14';
      for (let v = -80; v <= 0; v += 20) {
        g.beginPath();
        g.moveTo(X(v) + 0.5, y0);
        g.lineTo(X(v) + 0.5, y0 + s);
        g.moveTo(x0, Yv(v) + 0.5);
        g.lineTo(x0 + s, Yv(v) + 0.5);
        g.stroke();
      }
      g.beginPath();
      for (let v = -80; v <= 0; v++) {
        const o2 = v >= p.thr ? v : v + Math.max(p.rng, (v - p.thr) * (p.ratio - 1));
        v === -80 ? g.moveTo(X(v), Yv(Math.max(-80, o2))) : g.lineTo(X(v), Yv(Math.max(-80, o2)));
      }
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.stroke();
      g.lineWidth = 1;
      const bx = x0 + s + 30,
        bw = W - bx - 14;
      g.fillStyle = '#070a05';
      g.fillRect(bx, y0, bw, s);
      g.fillStyle = gr > -1 ? col : '#ff7b5c';
      g.fillRect(bx, y0, bw, clamp(-gr / 60) * s);
      g.fillStyle = '#ffffffc0';
      g.font = '600 13px Inter,sans-serif';
      g.fillText(gr > -1 ? 'aperto' : 'chiuso ' + gr.toFixed(0) + ' dB', bx + 8, y0 + s - 8);
    };
    live(c, paint);
    reg(c, paint);
    return [
      c,
      row(
        tgl(
          'Ascolta il rilevatore',
          () => p.listen,
          v => {
            p.listen = v;
            ap();
          },
        ),
      ),
      kr(
        [
          { k: 'thr', l: 'Soglia', min: -80, max: 0, f: dB, sz: 'l' },
          { k: 'rng', l: 'Profondità', min: -90, max: 0, f: dB },
          { k: 'ratio', l: 'Rapporto', min: 1.2, max: 40, log: 1, f: v => '1:' + v.toFixed(1) },
          { k: 'att', l: 'Attacco', min: 0.1, max: 50, log: 1, f: v => v.toFixed(1) + ' ms' },
          { k: 'rel', l: 'Rilascio', min: 10, max: 1500, log: 1, f: ms },
          { k: 'hp', l: 'Filtro basso', min: 20, max: 2000, log: 1, f: hz },
          { k: 'lp', l: 'Filtro alto', min: 1000, max: 20000, log: 1, f: hz },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
    ];
  },
};

/* ===== Punch: transient shaper ===== */
FX.colpo = {
  n: 'Transient Shaper',
  s: 'Modellatore di transienti: più o meno attacco e coda',
  sk: 'cp',
  w: 460,
  def: () => ({ att: 0.3, sus: 0, spd: 0.5, out: 0, mix: 1 }),
  pre: {
    'Cassa che picchia': { att: 0.6, sus: -0.2, spd: 0.4, out: 0, mix: 1 },
    'Rullante lungo': { att: 0.2, sus: 0.5, spd: 0.6, out: 0, mix: 1 },
    'Batteria asciutta': { att: 0.1, sus: -0.7, spd: 0.5, out: 0, mix: 1 },
    'Charleston morbido': { att: -0.5, sus: 0, spd: 0.3, out: 0, mix: 1 },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      vca = G(ac, 0),
      dl = ac.createDelay(0.01),
      r = shaper(ac, ABS),
      lf = BQ(ac, 'lowpass', 250, 0.5),
      ls = BQ(ac, 'lowpass', 4, 0.5),
      toDb = () =>
        shaper(
          ac,
          mapCurve(l => clamp(l / 100, -1, 0)),
        ),
      df = toDb(),
      ds = toDb(),
      neg = G(ac, -1),
      sum = G(ac),
      cv = shaper(
        ac,
        fcurve(() => 1),
      ),
      sm = BQ(ac, 'lowpass', 400, 0.5),
      og = G(ac),
      wet = G(ac),
      dry = G(ac, 0),
      gan = ac.createAnalyser();
    gan.fftSize = 256;
    i.connect(r);
    r.connect(lf);
    r.connect(ls);
    lf.connect(df);
    ls.connect(ds);
    df.connect(sum);
    ds.connect(neg);
    neg.connect(sum);
    sum.connect(cv);
    cv.connect(sm);
    sm.connect(vca.gain);
    sm.connect(gan);
    dl.delayTime.value = 0.0015;
    i.connect(dl);
    dl.connect(vca);
    vca.connect(og);
    og.connect(wet);
    wet.connect(o);
    i.connect(dry);
    dry.connect(o);
    return {
      i,
      o,
      gan,
      set(q) {
        p = q;
        ST(ls.frequency, 1 / (2 * Math.PI * (0.02 + p.spd * 0.13)), ac);
        cv.curve = fcurve(x => {
          const d2 = x * 100;
          return dbg(clamp(d2 > 0 ? p.att * 1.1 * d2 : p.sus * 1.6 * -d2, -24, 24));
        });
        ST(og.gain, dbg(p.out), ac);
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix, ac);
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(80),
      col = '#ff6b6b',
      N = 160,
      hist = new Float32Array(N);
    let k0 = 0;
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd(),
        v = nd && p.on ? dbOf(meanOf(nd.gan)) : 0;
      hist[(k0 = (k0 + 1) % N)] = v;
      g.fillStyle = '#1a0c0c';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffffff18';
      g.fillRect(0, H / 2, W, 1);
      g.beginPath();
      g.moveTo(0, H / 2);
      for (let k = 0; k < N; k++)
        g.lineTo((k / (N - 1)) * W, H / 2 - clamp(hist[(k0 + 1 + k) % N] / 12, -1, 1) * (H / 2 - 4));
      g.lineTo(W, H / 2);
      g.fillStyle = col + '99';
      g.fill();
    };
    live(c, paint);
    reg(c, paint);
    return [
      c,
      kr(
        [
          {
            k: 'att',
            l: 'Attacco',
            min: -1,
            max: 1,
            bi: 1,
            f: v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%',
            sz: 'l',
          },
          {
            k: 'sus',
            l: 'Coda',
            min: -1,
            max: 1,
            bi: 1,
            f: v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%',
            sz: 'l',
          },
          { k: 'spd', l: 'Durata colpo', min: 0, max: 1, f: pct },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
    ];
  },
};

/* ===== Seabed: sub-bass harmonics ===== */
FX.fondale = {
  n: 'Armoniche sub',
  s: 'Armoniche dei sub: la 808 si sente anche dal telefono',
  sk: 'fd',
  w: 500,
  def: () => ({ f: 60, harm: 0.5, odd: 0.4, sub: 0, focus: 4, out: 0 }),
  pre: {
    '808 da telefono': { f: 55, harm: 0.7, odd: 0.35, sub: 0, focus: 4, out: 0 },
    'Cassa presente': { f: 70, harm: 0.4, odd: 0.6, sub: 1, focus: 3, out: 0 },
    'Basso caldo': { f: 90, harm: 0.35, odd: 0.2, sub: -1, focus: 5, out: 0 },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      subS = BQ(ac, 'lowshelf', 60, null, 0),
      l1 = BQ(ac, 'lowpass', 90, 0.707),
      l2 = BQ(ac, 'lowpass', 90, 0.707),
      pre = G(ac, 4),
      sh = shaper(
        ac,
        fcurve(x => x),
        '4x',
      ),
      h1 = BQ(ac, 'highpass', 100, 0.707),
      h1b = BQ(ac, 'highpass', 100, 0.707),
      h2 = BQ(ac, 'lowpass', 300, 0.707),
      hg = G(ac, 0),
      og = G(ac);
    i.connect(subS);
    subS.connect(og);
    [i, l1, l2, pre, sh, h1, h1b, h2, hg, og].reduce((a, b) => (a.connect(b), b));
    og.connect(o);
    let ck = '';
    return {
      i,
      o,
      set(q) {
        p = q;
        [l1, l2].forEach(x => ST(x.frequency, p.f * 1.6, ac));
        [h1, h1b].forEach(x => ST(x.frequency, p.f * 1.7, ac));
        ST(h2.frequency, p.f * p.focus, ac);
        ST(subS.frequency, p.f, ac);
        ST(subS.gain, p.sub * 4, ac);
        ST(hg.gain, p.harm * 1.6, ac);
        ST(og.gain, dbg(p.out), ac);
        const k = p.odd.toFixed(2);
        if (k !== ck) {
          ck = k;
          sh.curve = fcurve(
            x => (1 - p.odd) * (Math.abs(x) * 1.3) + (p.odd * Math.tanh(3 * x)) / Math.tanh(3),
          );
        }
      },
    };
  },
  ui(p, ap) {
    const c = cvs(110),
      col = '#ffb03b';
    const paint = () => {
      const [g, W, H] = fit(c);
      g.fillStyle = '#16110a';
      g.fillRect(0, 0, W, H);
      freqGrid(g, 10, W - 10, 6, H - 20, true);
      const f = x => (1 - p.odd) * Math.abs(x) * 1.3 + (p.odd * Math.tanh(3 * x)) / Math.tanh(3),
        N = 64,
        hs = [];
      for (let k = 1; k <= 6; k++) {
        let re = 0,
          im = 0;
        for (let j = 0; j < N; j++) {
          const ph = (2 * Math.PI * j) / N,
            v = f(Math.sin(ph) * 0.8);
          re += v * Math.cos(k * ph);
          im += v * Math.sin(k * ph);
        }
        hs.push(Math.hypot(re, im));
      }
      const h0 = Math.max(...hs.slice(1), 1e-6);
      g.fillStyle = '#ffe0b0';
      const x1 = fX(p.f, 10, W - 10);
      g.fillRect(x1 - 3, H - 20 - (H - 34), 6, H - 34);
      g.fillStyle = '#ffffffa0';
      g.font = '500 10px Inter,sans-serif';
      g.fillText('sub', x1 + 5, 16);
      hs.forEach((v, k) => {
        if (!k) return;
        const fr = p.f * (k + 1);
        if (fr > p.f * p.focus * 1.2) return;
        const x = fX(fr, 10, W - 10),
          hh = clamp(v / h0) * p.harm * (H - 34);
        g.fillStyle = col;
        g.fillRect(x - 3, H - 20 - hh, 6, hh);
      });
    };
    reg(c, paint);
    return [
      c,
      kr(
        [
          { k: 'f', l: 'Frequenza sub', min: 30, max: 120, log: 1, f: hz, sz: 'l' },
          { k: 'harm', l: 'Armoniche', min: 0, max: 1, f: pct, sz: 'l' },
          {
            k: 'odd',
            l: 'Carattere',
            min: 0,
            max: 1,
            f: v => (v < 0.35 ? 'caldo' : v > 0.65 ? 'duro' : 'misto'),
          },
          { k: 'focus', l: 'Estensione', min: 2.5, max: 8, f: v => '×' + v.toFixed(1) },
          { k: 'sub', l: 'Sub originale', min: -3, max: 1.5, bi: 1, f: v => dB(v * 4) },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'am',
        's',
      ),
    ];
  },
};

/* 3-band Linkwitz-Riley crossover */
function xo3(ac, src) {
  const two = t => [BQ(ac, t, 100, 0.707), BQ(ac, t, 100, 0.707)],
    L = two('lowpass'),
    H = two('highpass'),
    M = two('lowpass'),
    T = two('highpass'),
    ch = (a, arr) => {
      a.connect(arr[0]);
      arr[0].connect(arr[1]);
      return arr[1];
    };
  const lo = ch(src, L),
    rest = ch(src, H),
    mid = ch(rest, M),
    hi = ch(rest, T);
  return {
    b: [lo, mid, hi],
    set(f1, f2) {
      [...L, ...H].forEach(x => ST(x.frequency, f1, ac));
      [...M, ...T].forEach(x => ST(x.frequency, f2, ac));
    },
  };
}
const BNAME = ['Bassi', 'Medi', 'Alti'];

/* ===== Hurricane: upward + downward multiband compression ===== */
const UTH = [
  [-40.8, -35.5],
  [-41.8, -30.2],
  [-40.8, -33.8],
];
FX.uragano = {
  n: 'Compressore multibanda',
  s: "Compressione multibanda verso l'alto e verso il basso",
  sk: 'ur',
  w: 600,
  def: () => ({
    depth: 0.6,
    time: 1,
    up: 1,
    down: 1,
    inp: 0,
    out: 0,
    lo: 0,
    mid: 0,
    hi: 0,
    f1: 88,
    f2: 2500,
  }),
  pre: {
    'Sintetizzatori incollati': {
      depth: 0.5,
      time: 1,
      up: 1,
      down: 1,
      inp: 0,
      out: 0,
      lo: 0,
      mid: 0,
      hi: 0,
      f1: 88,
      f2: 2500,
    },
    'Voce iperpresente': {
      depth: 0.35,
      time: 0.7,
      up: 0.8,
      down: 1,
      inp: 0,
      out: -1,
      lo: -2,
      mid: 0,
      hi: 1,
      f1: 150,
      f2: 3000,
    },
    'Bus batteria': {
      depth: 0.4,
      time: 0.6,
      up: 0.6,
      down: 1,
      inp: 0,
      out: -1,
      lo: 0,
      mid: -1,
      hi: 1,
      f1: 100,
      f2: 3500,
    },
    'Tutto al massimo': {
      depth: 1,
      time: 1,
      up: 1,
      down: 1,
      inp: 0,
      out: -3,
      lo: 0,
      mid: 0,
      hi: 0,
      f1: 88,
      f2: 2500,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      inG = G(ac),
      dry = G(ac, 0),
      wet = G(ac),
      og = G(ac);
    i.connect(inG);
    const X = xo3(ac, inG);
    const B = X.b.map(src => {
      const vca = G(ac, 0),
        bg = G(ac),
        gan = ac.createAnalyser();
      gan.fftSize = 256;
      const d = det2(ac, src, 0.002, 0.03, () => 1);
      d.m.connect(vca.gain);
      d.m.connect(gan);
      src.connect(vca);
      vca.connect(bg);
      bg.connect(wet);
      return { bg, d, gan };
    });
    wet.connect(og);
    inG.connect(dry);
    dry.connect(og);
    og.connect(o);
    return {
      i,
      o,
      B,
      set(q) {
        p = q;
        X.set(p.f1, p.f2);
        const taus = [0.1, 0.05, 0.025];
        B.forEach((b, k) => {
          b.d.tau(0.002, taus[k] * p.time);
          const [tu, td] = UTH[k];
          b.d.map(l => {
            let g = 0;
            if (l > td) g = -(l - td) * (1 - 1 / 66) * p.down;
            else if (l < tu) g = Math.min(30, (tu - l) * 0.75) * p.up * clamp((l + 80) / 20);
            return dbg(clamp(g, -40, 30));
          });
          ST(b.bg.gain, dbg([p.lo, p.mid, p.hi][k]), ac);
        });
        ST(inG.gain, dbg(p.inp), ac);
        ST(wet.gain, p.depth, ac);
        ST(dry.gain, 1 - p.depth, ac);
        ST(og.gain, dbg(p.out), ac);
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(130),
      col = '#ff5fa2';
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd();
      g.fillStyle = '#160a12';
      g.fillRect(0, 0, W, H);
      const bw = (W - 80) / 3;
      [0, 1, 2].forEach(k => {
        const v = nd && p.on ? clamp(dbOf(meanOf(nd.B[k].gan)) * p.depth, -24, 24) : 0,
          x = 20 + k * (bw + 20),
          y0 = 18,
          hh = H - 44,
          mid = y0 + hh / 2;
        g.fillStyle = '#0a0509';
        g.fillRect(x, y0, bw, hh);
        g.fillStyle = '#ffffff22';
        g.fillRect(x, mid, bw, 1);
        const v2 = ((v / 24) * hh) / 2;
        g.fillStyle = v > 0 ? '#6be3ff' : col;
        v > 0 ? g.fillRect(x, mid - v2, bw, v2) : g.fillRect(x, mid, bw, -v2);
        g.fillStyle = '#ffffffb0';
        g.font = '500 11px Inter,sans-serif';
        g.textAlign = 'center';
        g.fillText(BNAME[k] + '  ' + (v > 0 ? '+' : '') + v.toFixed(1) + ' dB', x + bw / 2, H - 8);
        g.textAlign = 'start';
      });
    };
    live(c, paint);
    reg(c, paint);
    return [
      c,
      kr(
        [
          { k: 'depth', l: 'Profondità', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'time', l: 'Tempo', min: 0.2, max: 3, log: 1, f: v => '×' + v.toFixed(2) },
          { k: 'up', l: "Verso l'alto", min: 0, max: 1, f: pct },
          { k: 'down', l: 'Verso il basso', min: 0, max: 1, f: pct },
          { k: 'inp', l: 'Ingresso', min: -12, max: 12, bi: 1, f: dB },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
      kr(
        [
          { k: 'lo', l: 'Bassi', min: -12, max: 12, bi: 1, f: dB },
          { k: 'mid', l: 'Medi', min: -12, max: 12, bi: 1, f: dB },
          { k: 'hi', l: 'Alti', min: -12, max: 12, bi: 1, f: dB },
          { k: 'f1', l: 'Incrocio basso', min: 40, max: 400, log: 1, f: hz },
          { k: 'f2', l: 'Incrocio alto', min: 1000, max: 8000, log: 1, f: hz },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
    ];
  },
};

/* ===== Cleaver: soft clipper ===== */
const CLIPS = {
  morbido: { n: 'Morbido' },
  duro: { n: 'Duro' },
  valvola: { n: 'Valvola' },
  nastro: { n: 'Nastro' },
};
const clipF = (v, shape, k) => {
  const a = Math.abs(v),
    s = Math.sign(v);
  if (shape === 'duro') return s * Math.min(1, a);
  if (shape === 'valvola') return clamp(Math.tanh(1.6 * (v + 0.12 * v * v)) / Math.tanh(1.6), -1, 1);
  if (shape === 'nastro') return Math.tanh(1.8 * v);
  const t = 1 - k;
  return a <= t ? v : s * (t + (1 - t) * Math.tanh((a - t) / Math.max(1 - t, 1e-3)));
};
FX.mannaia = {
  n: 'Soft Clipper',
  s: 'Soft clipper: cassa e 808 forti senza schiacciarli',
  sk: 'mn',
  w: 500,
  def: () => ({ inp: 3, ceil: -0.3, soft: 0.5, shape: 'morbido', out: 0 }),
  pre: {
    'Bus batteria trap': { inp: 4, ceil: -0.3, soft: 0.4, shape: 'morbido', out: 0 },
    'Master forte': { inp: 2, ceil: -0.3, soft: 0.6, shape: 'morbido', out: 0 },
    '808 aggressiva': { inp: 6, ceil: -1, soft: 0.2, shape: 'duro', out: 0 },
    'Colore valvolare': { inp: 3, ceil: -0.5, soft: 0.7, shape: 'valvola', out: 0 },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      inG = G(ac),
      sh = shaper(
        ac,
        fcurve(x => x),
        '4x',
      ),
      post = G(ac),
      an = ac.createAnalyser();
    an.fftSize = 1024;
    i.connect(inG);
    inG.connect(an);
    inG.connect(sh);
    sh.connect(post);
    post.connect(o);
    let ck = '';
    return {
      i,
      o,
      an,
      set(q) {
        p = q;
        const c = dbg(p.ceil);
        ST(inG.gain, dbg(p.inp) / 4, ac);
        ST(post.gain, dbg(p.out), ac);
        const k = [p.shape, p.soft, p.ceil].join();
        if (k !== ck) {
          ck = k;
          sh.curve = fcurve(x => clipF((x * 4) / c, p.shape, p.soft) * c, 8192);
        }
      },
    };
  },
  ui(p, ap, h) {
    const c = cvs(140),
      col = '#ff3b3b';
    let pk = 0;
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd();
      g.fillStyle = '#140707';
      g.fillRect(0, 0, W, H);
      const s = H - 16,
        x0 = 8,
        y0 = 8,
        X = v => x0 + ((v + 2) / 4) * s,
        Y = v => y0 + s - ((v + 2) / 4) * s,
        cl = dbg(p.ceil);
      g.strokeStyle = '#ffffff14';
      g.strokeRect(x0 + 0.5, y0 + 0.5, s, s);
      g.beginPath();
      g.moveTo(X(-2), Y(-2));
      g.lineTo(X(2), Y(2));
      g.stroke();
      g.beginPath();
      for (let k = 0; k <= 200; k++) {
        const v = -2 + k / 50;
        k
          ? g.lineTo(X(v), Y(clipF(v / cl, p.shape, p.soft) * cl))
          : g.moveTo(X(v), Y(clipF(v / cl, p.shape, p.soft) * cl));
      }
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.stroke();
      g.lineWidth = 1;
      let m = 0;
      if (nd && p.on) {
        const b = nd.an._b || (nd.an._b = new Float32Array(1024));
        nd.an.getFloatTimeDomainData(b);
        for (const v of b) m = Math.max(m, Math.abs(v * 4));
      }
      pk = Math.max(m, pk * 0.94);
      const over = Math.max(0, dbOf(pk) - p.ceil);
      const bx = x0 + s + 30,
        bw = W - bx - 14;
      g.fillStyle = '#000';
      g.fillRect(bx, y0, bw, s);
      g.fillStyle = over > 3 ? '#ff3b3b' : over > 0 ? '#ffb03b' : '#3fe08a';
      g.fillRect(bx, y0 + s - clamp((dbOf(pk) + 30) / 36) * s, bw, clamp((dbOf(pk) + 30) / 36) * s);
      g.fillStyle = '#fff';
      g.font = '600 13px Inter,sans-serif';
      g.fillText(over > 0 ? 'taglio ' + over.toFixed(1) + ' dB' : 'pulito', bx + 8, y0 + 18);
    };
    live(c, paint);
    reg(c, paint);
    return [
      bRow(
        Object.entries(CLIPS).map(([k, v]) => [k, v.n]),
        () => p.shape,
        v => {
          p.shape = v;
          ap();
        },
      ),
      c,
      kr(
        [
          { k: 'inp', l: 'Spinta', min: -6, max: 18, bi: 1, f: dB, sz: 'l' },
          { k: 'ceil', l: 'Tetto', min: -12, max: 0, f: dB },
          { k: 'soft', l: 'Morbidezza', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -12, max: 6, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
      el(
        'div',
        'hint',
        'Mettilo sul bus della batteria o sul master, prima del limiter: taglia i picchi brevi di cassa e 808 senza far pompare il mix.',
      ),
    ];
  },
};

/* ===== Forge: multiband saturation and bass splitter ===== */
const fb0 = (model, drive, mono) => ({ model, drive, lvl: 0, mute: false, mono });
FX.forgia = {
  n: 'Saturazione multibanda',
  s: 'Saturazione a 3 bande e divisore dei bassi',
  sk: 'fg',
  w: 660,
  def: () => ({
    f1: 120,
    f2: 2500,
    b: [fb0('valvola', 6, true), fb0('nastro', 4, false), fb0('bagliore', 2, false)],
    mix: 1,
    out: 0,
  }),
  pre: {
    '808 drill e phonk': {
      f1: 110,
      f2: 1800,
      b: [fb0('valvola', 3, true), fb0('transistor', 18, false), fb0('bagliore', 4, false)],
      mix: 1,
      out: -2,
    },
    'Basso UKG caldo': {
      f1: 150,
      f2: 3000,
      b: [fb0('nastro', 4, true), fb0('trasformatore', 10, false), fb0('bagliore', 2, false)],
      mix: 1,
      out: 0,
    },
    'Batteria grime': {
      f1: 200,
      f2: 4000,
      b: [fb0('trasformatore', 6, false), fb0('fuzz', 12, false), fb0('nastro', 6, false)],
      mix: 0.7,
      out: -2,
    },
    'Bus voci': {
      f1: 250,
      f2: 5000,
      b: [fb0('valvola', 2, false), fb0('valvola', 6, false), fb0('bagliore', 6, false)],
      mix: 0.6,
      out: 0,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      dry = G(ac, 0),
      wet = G(ac),
      og = G(ac),
      X = xo3(ac, i);
    const B = X.b.map(src => {
      const pre = G(ac),
        sh = shaper(ac, fornCurve('valvola'), '4x'),
        post = G(ac),
        st = G(ac),
        mn = G(ac, 0);
      mn.channelCount = 1;
      mn.channelCountMode = 'explicit';
      src.connect(pre);
      pre.connect(sh);
      sh.connect(post);
      post.connect(st);
      post.connect(mn);
      st.connect(wet);
      mn.connect(wet);
      return { pre, sh, post, st, mn, m: '' };
    });
    wet.connect(og);
    i.connect(dry);
    dry.connect(og);
    og.connect(o);
    return {
      i,
      o,
      set(q) {
        p = q;
        X.set(p.f1, p.f2);
        B.forEach((b, k) => {
          const P = p.b[k];
          if (b.m !== P.model) {
            b.m = P.model;
            b.sh.curve = fornCurve(P.model);
          }
          ST(b.pre.gain, dbg(P.drive) / 4, ac);
          ST(b.post.gain, P.mute ? 0 : (dbg(P.lvl - P.drive * 0.8) * 4) / 4, ac);
          ST(b.st.gain, P.mono ? 0 : 1, ac);
          ST(b.mn.gain, P.mono ? 1 : 0, ac);
        });
        ST(wet.gain, p.mix, ac);
        ST(dry.gain, 1 - p.mix, ac);
        ST(og.gain, dbg(p.out), ac);
      },
    };
  },
  ui(p, ap) {
    const col = '#ff8a3d',
      cols = el('div', 'g3');
    p.b.forEach((P, k) => {
      cols.append(
        grp(
          BNAME[k],
          pick(
            Object.entries(FMOD).map(([m, v]) => [m, v.n]),
            () => P.model,
            v => {
              P.model = v;
              ap();
            },
            'Modello ' + BNAME[k],
          ),
          kr(
            [
              { k: 'drive', l: 'Spinta', min: 0, max: 36, f: dB },
              { k: 'lvl', l: 'Livello', min: -18, max: 12, bi: 1, f: dB },
            ].map(d => ({ ...d, c: col })),
            P,
            ap,
            'am',
            's',
          ),
          row(
            tgl(
              'Mono',
              () => P.mono,
              v => {
                P.mono = v;
                ap();
              },
            ),
            tgl(
              'Muto',
              () => P.mute,
              v => {
                P.mute = v;
                ap();
              },
            ),
          ),
        ),
      );
    });
    return [
      cols,
      kr(
        [
          { k: 'f1', l: 'Incrocio basso', min: 40, max: 500, log: 1, f: hz },
          { k: 'f2', l: 'Incrocio alto', min: 800, max: 8000, log: 1, f: hz },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -18, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'am',
        's',
      ),
      el(
        'div',
        'hint',
        'Per 808 e bassi: tieni pulita e mono la banda bassa e satura i medi, così il basso si sente anche sugli altoparlanti piccoli.',
      ),
    ];
  },
};

/* ===== Clearway: spectral ducker ===== */
const VB = 16,
  VF = [...Array(VB)].map((_, k) => 60 * Math.pow(14000 / 60, k / (VB - 1)));
FX.varco = {
  n: 'Ducker spettrale',
  s: 'Fa spazio alla voce abbassando solo le frequenze che si scontrano',
  sk: 'vc',
  w: 620,
  def: () => ({ sc: -1, amt: 0.6, thr: -42, att: 10, rel: 160, lo: 150, hi: 10000 }),
  pre: {
    'Spazio alla voce': { amt: 0.6, thr: -42, att: 10, rel: 160, lo: 200, hi: 8000 },
    'Cassa sul basso': { amt: 0.8, thr: -38, att: 3, rel: 90, lo: 40, hi: 300 },
    Leggero: { amt: 0.35, thr: -45, att: 15, rel: 220, lo: 150, hi: 12000 },
  },
  mk(ac, p, e) {
    const i = st2(ac),
      o = G(ac),
      scIn = G(ac);
    let cur = i;
    const B = VF.map(f => {
      const pk = BQ(ac, 'peaking', f, 2.2, 0),
        bp = BQ(ac, 'bandpass', f, 2.2),
        gan = ac.createAnalyser();
      gan.fftSize = 32;
      scIn.connect(bp);
      const d = det(ac, bp, 0.05, () => 0);
      d.m.connect(pk.gain);
      d.m.connect(gan);
      cur.connect(pk);
      cur = pk;
      return { f, d, gan };
    });
    cur.connect(o);
    const L = scLink(ac, scIn);
    return {
      i,
      o,
      B,
      set(q, e2) {
        p = q;
        const en = e2 || e;
        L.to(p.sc >= 0 && en?.tr[p.sc] ? en.tr[p.sc].in : null);
        B.forEach(b => {
          const act = b.f >= p.lo && b.f <= p.hi;
          b.d.tau((Math.sqrt(p.att * p.rel) / 1000) * 0.7);
          b.d.map(l => (act && l > p.thr ? -Math.min(24 * p.amt, (l - p.thr) * p.amt * 1.2) : 0));
        });
      },
      kill: L.kill,
    };
  },
  ui(p, ap, h) {
    const c = cvs(140),
      col = '#5fd4ff';
    const paint = () => {
      const [g, W, H] = fit(c),
        nd = h.nd();
      g.fillStyle = '#09141a';
      g.fillRect(0, 0, W, H);
      freqGrid(g, 10, W - 10, 6, H - 20, true);
      VF.forEach((f, k) => {
        const x = fX(f, 10, W - 10),
          v = nd && p.on ? Math.min(0, meanOf(nd.B[k].gan)) : 0,
          act = f >= p.lo && f <= p.hi,
          hh = clamp(-v / 24) * (H - 30);
        g.fillStyle = act ? '#ffffff10' : '#00000040';
        g.fillRect(x - 7, 6, 14, H - 26);
        g.fillStyle = col;
        g.fillRect(x - 6, 6, 12, hh);
      });
      if (p.sc < 0) {
        g.fillStyle = '#ffffffc0';
        g.font = '500 12px Inter,sans-serif';
        g.fillText('Scegli la traccia che deve passare davanti (es. la voce).', 20, H / 2);
      }
    };
    live(c, paint);
    reg(c, paint);
    return [
      row(...scPick(p, h, 'Fai spazio a')),
      c,
      kr(
        [
          { k: 'amt', l: 'Quantità', min: 0, max: 1, f: pct, sz: 'l' },
          { k: 'thr', l: 'Sensibilità', min: -70, max: -10, f: dB },
          { k: 'att', l: 'Attacco', min: 1, max: 100, log: 1, f: v => v.toFixed(0) + ' ms' },
          { k: 'rel', l: 'Rilascio', min: 20, max: 1000, log: 1, f: ms },
          { k: 'lo', l: 'Da', min: 40, max: 2000, log: 1, f: hz },
          { k: 'hi', l: 'A', min: 500, max: 16000, log: 1, f: hz },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'st',
        's',
      ),
    ];
  },
};

/* ===== Galleon: 3-band stereo imager with mono bass ===== */
FX.orizzonte = {
  n: 'Galleon',
  alt: 'Stereo Imager',
  s: 'Immagine stereo a 3 bande con bassi in mono',
  sk: 'oz',
  w: 560,
  def: () => ({ w: [1, 1.2, 1.3], f1: 250, f2: 4000, mono: 120, monoOn: true, haas: 0, out: 0 }),
  pre: {
    'Ritornello largo': { w: [1, 1.4, 1.6], f1: 250, f2: 4000, mono: 130, monoOn: true, haas: 0.2, out: 0 },
    'Doppie voci': { w: [1, 1.5, 1.5], f1: 300, f2: 5000, mono: 150, monoOn: true, haas: 0, out: 0 },
    'Master sicuro': { w: [0.9, 1.1, 1.2], f1: 200, f2: 5000, mono: 120, monoOn: true, haas: 0, out: 0 },
    'Synth mono in stereo': {
      w: [1, 1.3, 1.5],
      f1: 250,
      f2: 4000,
      mono: 150,
      monoOn: true,
      haas: 0.6,
      out: 0,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      sp = ac.createChannelSplitter(2),
      Mg = G(ac, 0.5),
      Sg = G(ac, 0.5),
      inv = G(ac, -0.5),
      mh = [BQ(ac, 'highpass', 120, 0.707), BQ(ac, 'highpass', 120, 0.707)],
      Ssum = G(ac),
      hh = BQ(ac, 'highpass', 300, 0.7),
      hd = ac.createDelay(0.05),
      hg = G(ac, 0),
      L = G(ac),
      R = G(ac),
      nS = G(ac, -1),
      mg2 = ac.createChannelMerger(2),
      og = G(ac);
    i.connect(sp);
    sp.connect(Mg, 0);
    sp.connect(Mg, 1);
    sp.connect(Sg, 0);
    sp.connect(inv, 1);
    inv.connect(Sg);
    Sg.connect(mh[0]);
    mh[0].connect(mh[1]);
    const X = xo3(ac, mh[1]),
      wg = X.b.map(b => {
        const g = G(ac);
        b.connect(g);
        g.connect(Ssum);
        return g;
      });
    hd.delayTime.value = 0.014;
    Mg.connect(hh);
    hh.connect(hd);
    hd.connect(hg);
    hg.connect(Ssum);
    Mg.connect(L);
    Mg.connect(R);
    Ssum.connect(L);
    Ssum.connect(nS);
    nS.connect(R);
    L.connect(mg2, 0, 0);
    R.connect(mg2, 0, 1);
    mg2.connect(og);
    og.connect(o);
    return {
      i,
      o,
      set(q) {
        p = q;
        X.set(p.f1, p.f2);
        wg.forEach((g, k) => ST(g.gain, p.w[k], ac));
        mh.forEach(b => ST(b.frequency, p.monoOn ? p.mono : 10, ac));
        ST(hg.gain, p.haas * 0.45, ac);
        ST(og.gain, dbg(p.out), ac);
      },
    };
  },
  ui(p, ap) {
    const c = cvs(120),
      col = '#8ab4ff';
    const paint = () => {
      const [g, W, H] = fit(c);
      g.fillStyle = '#0c1020';
      g.fillRect(0, 0, W, H);
      freqGrid(g, 10, W - 10, 6, H - 20, true);
      const X = f => fX(f, 10, W - 10),
        ed = [20, p.f1, p.f2, 20000],
        mid = (H - 20) / 2 + 3;
      if (p.monoOn) {
        g.fillStyle = '#ffffff14';
        g.fillRect(10, 6, X(p.mono) - 10, H - 26);
        g.fillStyle = '#ffffff90';
        g.font = '500 10px Inter,sans-serif';
        g.fillText('mono', 14, 18);
      }
      [0, 1, 2].forEach(k => {
        const x0 = Math.max(X(ed[k]), p.monoOn && k === 0 ? X(p.mono) : 0),
          x1 = X(ed[k + 1]),
          hh = (clamp(p.w[k] / 2) * (H - 34)) / 2;
        if (x1 > x0) {
          g.fillStyle = col + '55';
          g.fillRect(x0, mid - hh, x1 - x0, hh * 2);
          g.strokeStyle = col;
          g.strokeRect(x0 + 0.5, mid - hh + 0.5, x1 - x0 - 1, hh * 2 - 1);
        }
      });
    };
    reg(c, paint);
    const wk = [0, 1, 2].map(k =>
      knob({ k, l: 'Ampiezza ' + BNAME[k].toLowerCase(), min: 0, max: 2, f: pct, c: col, sz: 's' }, p.w, ap),
    );
    return [
      c,
      row(...wk),
      row(
        tgl(
          'Bassi in mono',
          () => p.monoOn,
          v => {
            p.monoOn = v;
            ap();
          },
        ),
      ),
      kr(
        [
          { k: 'mono', l: 'Mono sotto', min: 40, max: 300, log: 1, f: hz },
          { k: 'f1', l: 'Incrocio basso', min: 80, max: 800, log: 1, f: hz },
          { k: 'f2', l: 'Incrocio alto', min: 1500, max: 10000, log: 1, f: hz },
          { k: 'haas', l: 'Allarga mono', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -12, max: 6, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'st',
        's',
      ),
    ];
  },
};

/* ===== Radio: telephone / radio ===== */
const RADIO = {
  telefono: { n: 'Telefono', lo: 400, hi: 3000, drive: 0.4, bits: 10, noise: 0.015 },
  radio: { n: 'Radio AM', lo: 250, hi: 4500, drive: 0.25, bits: 12, noise: 0.05 },
  megafono: { n: 'Megafono', lo: 700, hi: 2800, drive: 0.85, bits: 16, noise: 0 },
  walkie: { n: 'Walkie-talkie', lo: 600, hi: 2600, drive: 0.6, bits: 7, noise: 0.07 },
  grammofono: { n: 'Grammofono', lo: 300, hi: 5000, drive: 0.2, bits: 16, noise: 0.09 },
};
FX.radiolina = {
  n: 'Telefono e radio',
  s: 'Voce da telefono, radio, megafono, walkie-talkie',
  sk: 'ra',
  w: 520,
  def: () => ({ type: 'telefono', ...RADIO.telefono, mix: 1, out: 0 }),
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      h1 = BQ(ac, 'highpass', 400, 0.9),
      h2 = BQ(ac, 'highpass', 400, 0.7),
      l1 = BQ(ac, 'lowpass', 3000, 0.9),
      l2 = BQ(ac, 'lowpass', 3000, 0.7),
      pre = G(ac),
      ds = shaper(ac, colorCurve(0.4, 1), '2x'),
      bt = shaper(
        ac,
        fcurve(x => x),
      ),
      pk = BQ(ac, 'peaking', 1500, 1, 5),
      post = G(ac),
      ns = ac.createBufferSource(),
      nb2 = BQ(ac, 'bandpass', 2000, 0.5),
      ng = G(ac, 0),
      wet = G(ac),
      dry = G(ac, 0);
    h1.channelCount = 1;
    h1.channelCountMode = 'explicit';
    ns.buffer = noiseBuf(ac);
    ns.loop = true;
    ns.start();
    ns.connect(nb2);
    nb2.connect(ng);
    ng.connect(post);
    [i, h1, h2, l1, l2, pre, ds, bt, pk, post, wet, o].reduce((a, b) => (a.connect(b), b));
    i.connect(dry);
    dry.connect(o);
    let k0 = '';
    return {
      i,
      o,
      set(q) {
        p = q;
        [h1, h2].forEach(x => ST(x.frequency, p.lo, ac));
        [l1, l2].forEach(x => ST(x.frequency, p.hi, ac));
        ST(pk.frequency, Math.sqrt(p.lo * p.hi), ac);
        ST(pre.gain, 1 + p.drive * 3, ac);
        ST(post.gain, 1 / (1 + p.drive * 1.5), ac);
        ST(ng.gain, p.noise, ac);
        ST(wet.gain, p.mix * dbg(p.out), ac);
        ST(dry.gain, (1 - p.mix) * dbg(p.out), ac);
        const k = p.drive.toFixed(2) + '|' + Math.round(p.bits);
        if (k !== k0) {
          k0 = k;
          ds.curve = colorCurve(p.drive, 1);
          const q2 = Math.pow(2, Math.round(p.bits) - 1);
          bt.curve = fcurve(x => Math.round(x * q2) / q2, 8192);
        }
      },
      kill() {
        try {
          ns.stop();
        } catch (_) {}
      },
    };
  },
  ui(p, ap) {
    const col = '#ffd166';
    return [
      bRow(
        Object.entries(RADIO).map(([k, v]) => [k, v.n]),
        () => p.type,
        v => {
          Object.assign(p, { type: v, ...RADIO[v] });
          delete p.n;
          ap();
        },
      ),
      el('div', 'amp-face'),
      kr(
        [
          { k: 'lo', l: 'Taglio basso', min: 100, max: 1500, log: 1, f: hz },
          { k: 'hi', l: 'Taglio alto', min: 1500, max: 8000, log: 1, f: hz },
          { k: 'drive', l: 'Distorsione', min: 0, max: 1, f: pct },
          { k: 'bits', l: 'Bit', min: 4, max: 16, step: 1, f: v => Math.round(v) + ' bit' },
          { k: 'noise', l: 'Fruscio', min: 0, max: 0.2, f: v => pct(v * 5) },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
          { k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'au',
        's',
      ),
    ];
  },
};

/* ===== Tempest: lo-fi colour (noise, wobble, distortion, digital, space, magnetic) ===== */
function crackle(ac, kind) {
  const key = '_cr_' + kind;
  if (ac[key]) return ac[key];
  const sr = ac.sampleRate,
    n = sr * 4,
    b = ac.createBuffer(2, n, sr),
    r = rnd(kind.length * 7 + 3);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0,
      hum = 0;
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1;
      lp = lp * 0.6 + w * 0.4;
      let v = kind === 'nastro' ? lp * 0.05 : kind === 'vinile' ? lp * 0.012 : 0;
      if (kind === 'vinile' && r() < 14 / sr) {
        const a = (r() * 0.8 + 0.2) * (r() < 0.1 ? 1 : 0.4);
        for (let j = 0; j < 30 && k + j < n; j++) d[k + j] += a * Math.exp(-j / 4) * (j % 2 ? -1 : 1);
      }
      if (kind === 'ronzio')
        v =
          0.03 * Math.sin((2 * Math.PI * 50 * k) / sr) +
          0.012 * Math.sin((2 * Math.PI * 150 * k) / sr) +
          lp * 0.006;
      if (kind === 'vinile')
        v += 0.01 * Math.sin((2 * Math.PI * 0.55 * k) / sr) * Math.sin((2 * Math.PI * 30 * k) / sr);
      d[k] += v;
    }
  }
  return (ac[key] = b);
}
function smallRoom(ac) {
  if (ac._sroom) return ac._sroom;
  const sr = ac.sampleRate,
    n = Math.round(sr * 0.7),
    b = ac.createBuffer(2, n, sr),
    r = rnd(42);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let k = 0; k < n; k++) {
      lp = lp * 0.55 + (r() * 2 - 1) * 0.45;
      d[k] = lp * Math.exp(-k / (sr * 0.16)) * 0.5;
    }
  }
  return (ac._sroom = b);
}
const PMOD = [
  ['rum', 'Rumore'],
  ['osc', 'Oscillazione'],
  ['dist', 'Distorsione'],
  ['digi', 'Digitale'],
  ['spazio', 'Spazio'],
  ['magn', 'Magnetico'],
];
FX.polvere = {
  n: 'Tempest',
  s: 'Colore vintage: vinile, nastro, oscillazioni, lo-fi',
  sk: 'po',
  w: 640,
  def: () => ({
    mag: 1,
    mods: { rum: 1, osc: 1, dist: 1, digi: 0, spazio: 1, magn: 1 },
    rum: 0.35,
    ntype: 'vinile',
    osc: 0.35,
    oscR: 0.5,
    dist: 0.25,
    digi: 0.3,
    spazio: 0.2,
    magn: 0.3,
    tone: 0,
    out: 0,
  }),
  pre: {
    'Melodia trap sporca': {
      mag: 1,
      mods: { rum: 1, osc: 1, dist: 1, digi: 0, spazio: 1, magn: 1 },
      rum: 0.4,
      ntype: 'vinile',
      osc: 0.45,
      oscR: 0.4,
      dist: 0.3,
      digi: 0.2,
      spazio: 0.25,
      magn: 0.35,
      tone: -0.3,
      out: 0,
    },
    Cassetta: {
      mag: 1,
      mods: { rum: 1, osc: 1, dist: 1, digi: 0, spazio: 0, magn: 1 },
      rum: 0.5,
      ntype: 'nastro',
      osc: 0.3,
      oscR: 0.7,
      dist: 0.3,
      digi: 0,
      spazio: 0,
      magn: 0.5,
      tone: -0.4,
      out: 0,
    },
    'Lo-fi digitale': {
      mag: 1,
      mods: { rum: 0, osc: 0, dist: 1, digi: 1, spazio: 1, magn: 0 },
      rum: 0,
      ntype: 'vinile',
      osc: 0,
      oscR: 0.5,
      dist: 0.2,
      digi: 0.7,
      spazio: 0.3,
      magn: 0,
      tone: -0.2,
      out: 0,
    },
    'Solo vinile': {
      mag: 1,
      mods: { rum: 1, osc: 1, dist: 0, digi: 0, spazio: 0, magn: 0 },
      rum: 0.5,
      ntype: 'vinile',
      osc: 0.15,
      oscR: 0.3,
      dist: 0,
      digi: 0,
      spazio: 0,
      magn: 0,
      tone: 0,
      out: 0,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      dl = ac.createDelay(0.1),
      l1 = ac.createOscillator(),
      l2 = ac.createOscillator(),
      g1 = G(ac, 0),
      g2 = G(ac, 0),
      ds = shaper(ac, colorCurve(0, 1), '2x'),
      bt = shaper(
        ac,
        fcurve(x => x),
      ),
      dlp = BQ(ac, 'lowpass', 20000, 0.7),
      mlp = BQ(ac, 'lowpass', 20000, 0.6),
      mvc = G(ac, 1),
      ml = ac.createOscillator(),
      mg3 = G(ac, 0),
      cv = ac.createConvolver(),
      sw = G(ac, 0),
      ts = BQ(ac, 'lowshelf', 300, null, 0),
      th = BQ(ac, 'highshelf', 3000, null, 0),
      og = G(ac),
      ng = G(ac, 0);
    let ns = ac.createBufferSource();
    dl.delayTime.value = 0.012;
    l1.frequency.value = 0.6;
    l2.frequency.value = 7;
    l1.connect(g1);
    l2.connect(g2);
    g1.connect(dl.delayTime);
    g2.connect(dl.delayTime);
    ml.frequency.value = 0.23;
    ml.connect(mg3);
    mg3.connect(mvc.gain);
    [l1, l2, ml].forEach(x => x.start());
    cv.buffer = smallRoom(ac);
    [i, dl, ds, bt, dlp, mlp, mvc, ts].reduce((a, b) => (a.connect(b), b));
    mvc.connect(cv);
    cv.connect(sw);
    sw.connect(ts);
    ts.connect(th);
    th.connect(og);
    og.connect(o);
    ns.loop = true;
    let nk = '',
      k0 = '';
    ns.connect(ng);
    ng.connect(th);
    return {
      i,
      o,
      set(q) {
        p = q;
        const M = p.mods,
          a = (k, v) => (M[k] ? v * p.mag : 0);
        if (p.ntype !== nk) {
          nk = p.ntype;
          try {
            ns.stop();
          } catch (_) {}
          ns.disconnect();
          const s2 = ac.createBufferSource();
          s2.buffer = crackle(ac, nk);
          s2.loop = true;
          s2.connect(ng);
          s2.start();
          ns = s2;
        }
        ST(ng.gain, a('rum', p.rum) * 1.2, ac);
        ST(g1.gain, a('osc', p.osc) * 0.006, ac);
        ST(g2.gain, a('osc', p.osc) * 0.0006, ac);
        ST(l1.frequency, 0.2 + p.oscR * 1.6, ac);
        const dk = [a('dist', p.dist), a('digi', p.digi)].map(v => v.toFixed(2)).join();
        if (dk !== k0) {
          k0 = dk;
          ds.curve = colorCurve(a('dist', p.dist) * 1.2, 1);
          const bits = Math.round(16 - a('digi', p.digi) * 11),
            q2 = Math.pow(2, bits - 1);
          bt.curve = a('digi', p.digi) > 0 ? fcurve(x => Math.round(x * q2) / q2, 8192) : fcurve(x => x);
        }
        ST(dlp.frequency, a('digi', p.digi) > 0 ? 20000 * Math.pow(0.2, a('digi', p.digi)) : 20000, ac);
        ST(mlp.frequency, 20000 * Math.pow(0.3, a('magn', p.magn)), ac);
        ST(mg3.gain, a('magn', p.magn) * 0.12, ac);
        ST(mvc.gain, 1 - a('magn', p.magn) * 0.12, ac);
        ST(sw.gain, a('spazio', p.spazio) * 1.4, ac);
        ST(ts.gain, -p.tone * 6, ac);
        ST(th.gain, p.tone * 6, ac);
        ST(og.gain, dbg(p.out), ac);
      },
      kill() {
        [l1, l2, ml, ns].forEach(x => {
          try {
            x.stop();
          } catch (_) {}
        });
      },
    };
  },
  ui(p, ap) {
    const col = '#e8b86b',
      mods = el('div', 'g3');
    PMOD.forEach(([k, l]) => {
      const extra =
        k === 'rum'
          ? [
              bRow(
                [
                  ['vinile', 'Vinile'],
                  ['nastro', 'Nastro'],
                  ['ronzio', 'Ronzio'],
                ],
                () => p.ntype,
                v => {
                  p.ntype = v;
                  ap();
                },
                'mini',
              ),
            ]
          : k === 'osc'
            ? [knob({ k: 'oscR', l: 'Velocità', min: 0, max: 1, f: pct, c: col, sz: 's', skin: 'am' }, p, ap)]
            : [];
      mods.append(
        grp(
          l,
          row(
            tgl(
              'Attivo',
              () => p.mods[k],
              v => {
                p.mods[k] = v ? 1 : 0;
                ap();
              },
            ),
          ),
          row(
            knob({ k, l: 'Quantità', min: 0, max: 1, f: pct, c: col, sz: 's', skin: 'am' }, p, ap),
            ...extra,
          ),
        ),
      );
    });
    return [
      row(
        knob({ k: 'mag', l: 'Intensità', min: 0, max: 1.5, f: pct, c: col, sz: 'l', skin: 'am' }, p, ap),
        knob(
          {
            k: 'tone',
            l: 'Tono',
            min: -1,
            max: 1,
            bi: 1,
            f: v => (v < -0.1 ? 'scuro' : v > 0.1 ? 'chiaro' : 'neutro'),
            c: col,
            skin: 'am',
          },
          p,
          ap,
        ),
        knob({ k: 'out', l: 'Uscita', min: -12, max: 12, bi: 1, f: dB, c: col, skin: 'am' }, p, ap),
      ),
      mods,
    ];
  },
};

/* ===== Cliff: dub delay ===== */
FX.scogliera = {
  n: 'Delay dub',
  s: 'Delay dub: ripetizioni scure che salgono, filtro e lancio',
  sk: 'sg',
  w: 600,
  def: () => ({
    div: 0.75,
    fb: 0.65,
    mix: 0.35,
    filt: 1800,
    res: 2,
    sat: 0.4,
    mod: 0.3,
    spring: 0.3,
    freeze: false,
    throwM: false,
  }),
  pre: {
    'Lancio sugli ad-lib': {
      div: 0.75,
      fb: 0.6,
      mix: 0.5,
      filt: 1500,
      res: 3,
      sat: 0.5,
      mod: 0.3,
      spring: 0.3,
      freeze: false,
      throwM: true,
    },
    'Grime scuro': {
      div: 0.5,
      fb: 0.7,
      mix: 0.35,
      filt: 900,
      res: 4,
      sat: 0.6,
      mod: 0.2,
      spring: 0.1,
      freeze: false,
      throwM: false,
    },
    'Garage in levare': {
      div: 1.5,
      fb: 0.45,
      mix: 0.3,
      filt: 3000,
      res: 1.5,
      sat: 0.3,
      mod: 0.15,
      spring: 0.4,
      freeze: false,
      throwM: false,
    },
    Autooscillazione: {
      div: 0.75,
      fb: 1.02,
      mix: 0.45,
      filt: 1200,
      res: 6,
      sat: 0.8,
      mod: 0.4,
      spring: 0.2,
      freeze: false,
      throwM: false,
    },
  },
  mk(ac, p) {
    const i = st2(ac),
      o = G(ac),
      send = G(ac),
      dl = ac.createDelay(4),
      hp = BQ(ac, 'highpass', 180, 0.7),
      lp = BQ(ac, 'lowpass', 1800, 2),
      sat = shaper(
        ac,
        fcurve(x => Math.tanh(x * 1.5) / Math.tanh(1.5)),
        '2x',
      ),
      aps = [600, 1300, 2300, 3700].map(f => BQ(ac, 'allpass', f, 0.5)),
      spr = G(ac, 0),
      dir = G(ac, 1),
      fbG = G(ac, 0.6),
      wet = G(ac),
      dry = G(ac),
      lfo = ac.createOscillator(),
      lg = G(ac, 0);
    i.connect(dry);
    dry.connect(o);
    i.connect(send);
    send.connect(dl);
    dl.connect(hp);
    hp.connect(lp);
    lp.connect(sat);
    let c2 = sat;
    aps.forEach(a => {
      c2.connect(a);
      c2 = a;
    });
    c2.connect(spr);
    sat.connect(dir);
    const mix = G(ac);
    spr.connect(mix);
    dir.connect(mix);
    mix.connect(fbG);
    fbG.connect(dl);
    mix.connect(wet);
    wet.connect(o);
    lfo.frequency.value = 0.4;
    lfo.connect(lg);
    lg.connect(dl.delayTime);
    lfo.start();
    const nd = {
      i,
      o,
      send,
      thr: false,
      set(q) {
        p = q;
        ST(dl.delayTime, Math.min(3.9, beat() * p.div), ac, 0.08);
        ST(fbG.gain, p.freeze ? 1 : Math.min(1.1, p.fb), ac);
        ST(lp.frequency, p.filt, ac);
        ST(lp.Q, p.res, ac);
        sat.curve = fcurve(x => Math.tanh(x * (1 + p.sat * 3)) / Math.tanh(1 + p.sat * 3));
        ST(spr.gain, p.spring, ac);
        ST(dir.gain, 1 - p.spring * 0.6, ac);
        ST(lg.gain, p.mod * 0.003, ac);
        ST(wet.gain, p.mix, ac);
        ST(send.gain, p.freeze || (p.throwM && !nd.thr) ? 0 : 1, ac);
      },
      kill() {
        try {
          lfo.stop();
        } catch (_) {}
      },
    };
    return nd;
  },
  ui(p, ap, h) {
    const col = '#3fd68f',
      th = el('button', 'acc', 'Tieni premuto per lanciare');
    th.onpointerdown = ev => {
      th.setPointerCapture(ev.pointerId);
      const nd = h.nd();
      if (nd) {
        nd.thr = true;
        nd.set(p);
      }
    };
    th.onpointerup = th.onpointercancel = () => {
      const nd = h.nd();
      if (nd) {
        nd.thr = false;
        nd.set(p);
      }
    };
    return [
      bRow(
        [
          [0.25, '1/16'],
          [0.5, '1/8'],
          [0.75, '1/8 punt.'],
          [1, '1/4'],
          [1.5, '1/4 punt.'],
          [2 / 3, '1/4 terz.'],
        ],
        () => p.div,
        v => {
          p.div = v;
          ap();
        },
      ),
      kr(
        [
          { k: 'fb', l: 'Ripetizioni', min: 0, max: 1.1, f: pct, sz: 'l' },
          { k: 'filt', l: 'Filtro', min: 200, max: 8000, log: 1, f: hz, sz: 'l' },
          { k: 'res', l: 'Risonanza', min: 0.5, max: 12, log: 1, f: x1 },
          { k: 'sat', l: 'Saturazione', min: 0, max: 1, f: pct },
          { k: 'spring', l: 'Molla', min: 0, max: 1, f: pct },
          { k: 'mod', l: 'Usura', min: 0, max: 1, f: pct },
          { k: 'mix', l: 'Mix', min: 0, max: 1, f: pct },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
        's',
      ),
      row(
        tgl(
          'Modo lancio',
          () => p.throwM,
          v => {
            p.throwM = v;
            ap();
          },
        ),
        th,
        tgl(
          'Congela',
          () => p.freeze,
          v => {
            p.freeze = v;
            ap();
          },
        ),
      ),
      el(
        'div',
        'hint',
        "In modo lancio il delay riceve la voce solo mentre tieni premuto: perfetto per mandare in eco l'ultima parola. Sopra il 100% le ripetizioni crescono da sole.",
      ),
    ];
  },
};
