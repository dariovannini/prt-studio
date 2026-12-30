/* ---------- AI Beat: eventi, anteprima con lookahead, progetto ---------- */
function beatEvents(B, sd) {
  const ev = [],
    L = B.lanes;
  if (!L) return ev;
  const N = B.steps,
    anySolo = LANES.some(([k]) => B.solo[k]),
    live = k => !B.mute[k] && (!anySolo || B.solo[k]),
    tw = s => s * sd + (s % 2 ? B.swing * sd : 0);
  const DN = { kick: 36, snare: 38, clap: 39, perc: B.percN || 37, ohat: 46 };
  for (let s = 0; s < N; s++) {
    Object.entries(DN).forEach(([k, n]) => {
      if (live(k) && L[k][s]) ev.push({ t: tw(s), part: 'drums', n, v: L[k][s], d: sd });
    });
    if (live('hat') && L.hat[s]) {
      const r = L.roll[s] || 1;
      for (let j = 0; j < r; j++)
        ev.push({
          t: tw(s) + (j * sd) / r,
          part: 'drums',
          n: 42,
          v: r > 1 ? L.hat[s] * (0.55 + (0.45 * (j + 1)) / r) : L.hat[s],
          d: sd / r,
        });
    }
    if (live('mel') && L.mel[s])
      L.mel[s].ns.forEach(n => ev.push({ t: tw(s), part: 'keys', n, v: 0.85, d: L.mel[s].l * sd * 0.95 }));
    if (L.lead && live('lead') && L.lead[s])
      ev.push({ t: tw(s), part: 'lead', n: L.lead[s].n, v: 0.9, d: L.lead[s].l * sd * 0.92 });
  }
  if (live('bass')) {
    const bs = [];
    for (let s = 0; s < N; s++) if (L.bass[s]) bs.push(s);
    bs.forEach((s, i) => {
      const c = L.bass[s],
        nx = bs[(i + 1) % bs.length],
        nc = L.bass[nx];
      let d = c.l * sd;
      if (nc?.s && bs.length > 1) {
        const gap = ((nx - s + N) % N || N) * sd;
        d = gap + sd * 0.6;
      }
      ev.push({ t: tw(s), part: 'bass', n: c.n, v: 0.95, d });
    });
  }
  return ev.sort((a, b) => a.t - b.t);
}
const BPARTS = [
  ['drums', 'Beat · Batteria'],
  ['bass', 'Beat · Basso'],
  ['keys', 'Beat · Accordi'],
  ['lead', 'Beat · Melodia'],
];
const beatTi = part => tracks.findIndex(t => t.inst?.k === 'arrembaggio' && t.inst.part === part);
function ensureBeatTracks() {
  let made = 0;
  BPARTS.forEach(([part, name]) => {
    if (beatTi(part) >= 0) return;
    const t = newTrack(name);
    t.inst = { k: 'arrembaggio', ...ARR_DEF(), part };
    if (part === 'keys') t.vol = 0.6;
    if (part === 'lead') {
      t.vol = 0.62;
      t.inst.wave = BEAT.lwave || 'pluck';
    }
    if (part === 'bass') t.vol = 0.74;
    tracks.push(t);
    if (E) {
      addChain(E, t);
      wireFx(E, tracks.length - 1);
    }
    made++;
  });
  if (made) renderAll();
  return made;
}
function syncBeatSound() {
  const k = beatTi('keys'),
    b = beatTi('bass'),
    l = beatTi('lead');
  if (k >= 0) {
    tracks[k].inst.wave = BEAT.wave;
    E?.tr[k]?.inst?.set(tracks[k].inst);
  }
  if (l >= 0) {
    tracks[l].inst.wave = BEAT.lwave || 'pluck';
    E?.tr[l]?.inst?.set(tracks[l].inst);
  }
  {
    const d = beatTi('drums');
    if (d >= 0) {
      tracks[d].inst.kit = BEAT.kit || '';
      tracks[d].inst.kick = BEAT.kick || '';
      E?.tr[d]?.inst?.set(tracks[d].inst);
    }
  }
  if (b >= 0) {
    tracks[b].inst.glide = BEAT.glide;
    tracks[b].inst.btype = BEAT.btype || '808';
    E?.tr[b]?.inst?.set(tracks[b].inst);
  }
}
const BS = { on: false, iv: 0, ev: [], i: 0, ls: 0, L: 1, dirty: true, raf: 0, cols: [] };
function bsBuild() {
  const sd = 60 / BEAT.bpm / 4,
    L = BEAT.steps * sd,
    now0 = ctx.currentTime;
  if (BS.on && BS.L > 0) {
    const ph = ((((now0 - BS.ls) / BS.L) % 1) + 1) % 1;
    BS.ls = now0 - ph * L;
  }
  BS.L = L;
  BS.ev = beatEvents(BEAT, sd);
  const rel = now0 + 0.02 - BS.ls;
  BS.i = BS.ev.findIndex(e => e.t >= rel);
  if (BS.i < 0) BS.i = BS.ev.length;
  BS.dirty = false;
}
function bsTick() {
  if (!BS.on) return;
  if (playing) {
    beatStop();
    return;
  }
  if (BS.dirty) bsBuild();
  const la = ctx.currentTime + 0.12;
  if (!BS.ev.length) {
    while (BS.ls + BS.L < la) BS.ls += BS.L;
    return;
  }
  for (let g = 0; g < 2000; g++) {
    if (BS.i >= BS.ev.length) {
      BS.ls += BS.L;
      BS.i = 0;
    }
    const e = BS.ev[BS.i],
      at = BS.ls + e.t;
    if (at > la) break;
    if (at >= ctx.currentTime - 0.005) {
      const ti = beatTi(e.part);
      E?.tr[ti]?.inst?.note(at, e.n, e.v, e.d);
    }
    BS.i++;
  }
}
function bsUI() {
  if (!BS.on) {
    BS.cols.flat().forEach(c => c.classList.remove('ph'));
    return;
  }
  const sd = BS.L / BEAT.steps,
    ph = (((ctx.currentTime - (ctx.outputLatency || 0) - BS.ls) % BS.L) + BS.L) % BS.L,
    s = Math.floor(ph / sd);
  if (BS.cur !== s) {
    BS.cols[BS.cur]?.forEach(c => c.classList.remove('ph'));
    BS.cols[s]?.forEach(c => c.classList.add('ph'));
    BS.cur = s;
  }
  BS.raf = requestAnimationFrame(bsUI);
}
async function beatStart() {
  if (!BEAT.lanes) return;
  await ensure();
  if (recNo('ascoltare il beat')) return;
  if (playing) stop();
  ensureBeatTracks();
  syncBeatSound();
  setBpm(BEAT.bpm);
  BS.on = false;
  BS.ls = ctx.currentTime + 0.08;
  BS.dirty = true;
  bsBuild();
  BS.on = true;
  clearInterval(BS.iv);
  BS.iv = setInterval(bsTick, 25);
  bsTick();
  cancelAnimationFrame(BS.raf);
  BS.cur = -1;
  bsUI();
  refresh();
}
function beatStop() {
  BS.on = false;
  clearInterval(BS.iv);
  cancelAnimationFrame(BS.raf);
  bsUI();
  refresh();
}
function putBeat(bars) {
  ensureBeatTracks();
  syncBeatSound();
  setBpm(BEAT.bpm);
  const b = beat(),
    sd = b / 4,
    L = BEAT.steps * sd,
    len = bars * 4 * b,
    reps = Math.max(1, Math.round(len / L)),
    start = Math.floor(pos / (4 * b) + 1e-6) * 4 * b,
    ev = beatEvents(BEAT, sd);
  BPARTS.forEach(([part]) => {
    const t = tracks[beatTi(part)];
    t.regions = t.regions.filter(r => !(r.ai && r.start < start + len && r.start + r.len > start));
    const notes = [];
    for (let k = 0; k < reps; k++)
      ev.forEach(e => {
        if (e.part === part) notes.push({ t: e.t + k * L, d: e.d, n: e.n, v: e.v });
      });
    t.regions.push({ start, len, notes, name: 'AI Beat · ' + BEAT.genre, ai: true });
  });
  if (CHT.list.length) chordFollow();
  renderAll();
  status(
    'Beat nel progetto: ' +
      bars +
      ' battute da ' +
      (Math.floor(start / (4 * b)) + 1) +
      ', sulle tracce «Beat · Batteria», «Beat · Basso», «Beat · Accordi» e «Beat · Melodia» (passano dagli effetti della loro catena).',
    'ok',
  );
  return { start, len };
}
async function recOnBeat() {
  if (!BEAT.lanes) return;
  beatStop();
  const { start } = putBeat(BEAT.bars);
  /* la voce va sul canale con l'icona o il nome giusto, poi su quello armato; se non c'è se ne aggiunge uno */
  const audio = f => tracks.findIndex(t => !t.inst && f(t));
  let vi = audio(t => t.icon === 'voce' || /^voce/i.test(t.name));
  if (vi < 0) vi = audio(t => t.arm);
  if (vi < 0) {
    const t = newTrack(nomeCanale());
    t.icon = 'voce';
    tracks.push(t);
    if (E) {
      addChain(E, t);
      wireFx(E, tracks.length - 1);
    }
    vi = tracks.length - 1;
  }
  tracks.forEach(x => (x.arm = false));
  tracks[vi].arm = true;
  sel = vi;
  selR = null;
  pos = start;
  renderAll();
  if (inSrc) wireInput();
  await record();
}
async function exportBeat() {
  if (!BEAT.lanes) return;
  beatStop();
  if (!tracks.some(t => t.regions.some(r => r.ai))) putBeat(BEAT.bars);
  await exportMix();
}
/* piu e chiedi: come in runPrompt */
async function beatGenerate(btn, kind, { piu = null, chiedi = true } = {}) {
  if (BEAT.busy) return;
  BEAT.busy = true;
  if (btn) btn.disabled = true;
  OA.scelte.beat = null;
  const gen0 = projGen;
  try {
    if (kind === 'var' && BEAT.lanes) {
      beatVariation();
      BEAT.src = 'Variazione locale';
    } else {
      let oa = null,
        oaE = '';
      const frase = String(BEAT.prompt || '').trim();
      if (piu) oa = { txt: frase + ', ' + piu, add: [piu] };
      else if (piu === null && aiMode() === 'aperto' && frase) {
        const gen = projGen;
        status("L'IA open source legge la frase…");
        try {
          oa = await oaCapisci('beat', frase);
        } catch (e) {
          oaE = llmErr(e);
        }
        if (gen !== projGen) {
          status('Beat non generato: nel frattempo hai aperto un altro progetto.', 'err');
          return;
        }
        /* con una traccia di riferimento il genere lo dà lei */
        if (oa?.opz && chiedi && !(REF.use && REF.a)) {
          OA.scelte.beat = { ...oa, frase };
          status('Scegli il genere con i pulsanti sotto la frase: non ho ancora cambiato niente.');
          return;
        }
      }
      const o = parseBeatPrompt(oa ? oa.txt : BEAT.prompt, BEAT);
      const useRef = REF.use && REF.a;
      if (useRef) {
        refApply(BEAT, o);
        o.ref = REF.a;
      }
      BEAT._dark = o.dark;
      BEAT.seed = (Math.random() * 1e9) | 0;
      BEAT.src = useRef ? 'Motore locale · reference «' + REF.name + '»' : 'Motore locale';
      if (oa)
        BEAT.src =
          BEAT.src.replace('Motore locale', 'IA open source') + (oa.add.length ? ' · ' + oa.add.join(', ') : '');
      else if (oaE) BEAT.src += ' (IA open source non disponibile: ' + oaE + ')';
      if (aiKey()) {
        status('Chiedo il pattern a ' + aiLabel() + '…');
        try {
          const j = await llmJSON(
            BEAT_SYS(),
            JSON.stringify({
              richiesta: BEAT.prompt || 'beat ' + BEAT.genre,
              genere: BEAT.genre,
              bpm: BEAT.bpm,
              tonalita: { key: BEAT.key, nome: KEYN[BEAT.key], scala: BEAT.scale },
              passi: BEAT.steps,
              suono_melodia: BEAT.wave,
              riferimento: useRef
                ? {
                    file: REF.name,
                    bpm: REF.a.bpm,
                    tonalita: KEYN[REF.a.key] + ' ' + REF.a.scale,
                    genere_stimato: REF.a.genre,
                    kick: REF.a.kick.map((v, i) => (v ? i : -1)).filter(i => i >= 0),
                    snare: REF.a.snare.map((v, i) => (v ? i : -1)).filter(i => i >= 0),
                    hat: REF.a.hat.map((v, i) => (v ? i : -1)).filter(i => i >= 0),
                    densita: +REF.a.dens.toFixed(2),
                    brillantezza: +REF.a.bright.toFixed(2),
                  }
                : undefined,
            }),
          );
          if (gen0 !== projGen) {
            status('Beat non generato: nel frattempo hai aperto un altro progetto.', 'err');
            return;
          }
          applyBeatJSON(j);
          BEAT.src = aiLabel() + (useRef ? ' · reference «' + REF.name + '»' : '');
        } catch (e) {
          if (gen0 !== projGen) {
            status('Beat non generato: nel frattempo hai aperto un altro progetto.', 'err');
            return;
          }
          genLocal(BEAT, o);
          BEAT.src = 'Motore locale (' + aiLabel() + ' non disponibile: ' + llmErr(e) + ')';
        }
      } else {
        genLocal(BEAT, o);
        BEAT.note = '';
      }
    }
    BS.dirty = true;
    wins.aibeat?.rebuild();
    await beatStart();
    status(
      'Beat ' +
        BEAT.genre +
        ' · ' +
        BEAT.bpm +
        ' BPM · ' +
        KEYN[BEAT.key] +
        ' ' +
        BEAT.scale +
        ' (' +
        BEAT.src +
        '). Modifica la griglia, poi «Metti nel progetto».',
      'ok',
    );
  } catch (e) {
    status('Generazione non riuscita: ' + (e?.message || e), 'err');
  } finally {
    BEAT.busy = false;
    if (btn) btn.disabled = false;
    wins.aibeat?.rebuild();
    if (OA.scelte.beat) wins.aibeat?.querySelector('.oascelte button')?.focus();
  }
}

/* ---------- AI Beat: traccia di riferimento (BPM, tonalità, groove di batteria, campionamento) ---------- */
const REF = { buf: null, name: '', a: null, use: true, busy: false, bar: 1, len: 2, src: null };
async function refGroove(buf, bpm) {
  const sr = 22050,
    t0 = buf.duration > 80 ? Math.min(buf.duration - 60, buf.duration * 0.25) : 0,
    dur = Math.min(60, buf.duration - t0),
    len = Math.max(sr, Math.floor(dur * sr));
  const oc = new OfflineAudioContext(3, len, sr),
    src = oc.createBufferSource(),
    mg = oc.createChannelMerger(3),
    g = oc.createGain();
  src.buffer = buf;
  src.connect(g);
  [
    ['lowpass', 120, 0.7],
    ['bandpass', 1800, 0.9],
    ['highpass', 7500, 0.7],
  ].forEach(([t, f, q], i) => {
    const b = oc.createBiquadFilter();
    b.type = t;
    b.frequency.value = f;
    b.Q.value = q;
    g.connect(b);
    b.connect(mg, 0, i);
  });
  mg.connect(oc.destination);
  src.start(0, t0, dur);
  const R = await oc.startRendering(),
    hop = 128,
    fps = sr / hop,
    nF = Math.floor(len / hop);
  const ons = [0, 1, 2].map(c => {
    const d = R.getChannelData(c),
      e = new Float32Array(nF),
      o = new Float32Array(nF);
    for (let f = 0; f < nF; f++) {
      let s = 0;
      for (let j = f * hop, k = j + hop; j < k; j++) s += d[j] * d[j];
      e[f] = Math.sqrt(s / hop);
    }
    for (let f = 2; f < nF; f++) o[f] = Math.max(0, e[f] - Math.max(e[f - 1], e[f - 2]));
    return o;
  });
  const all = new Float32Array(nF);
  ons.forEach(o => o.forEach((v, f) => (all[f] += v)));
  const sp = (fps * 60) / bpm / 4,
    pk = (o, x) => {
      const i = Math.round(x);
      return Math.max(o[i] || 0, o[i - 1] || 0, o[i + 1] || 0);
    };
  /* fase della griglia: il battito che allinea meglio gli attacchi; poi il primo tempo della battuta dove la cassa pesa di più */
  let ph = 0,
    bs = -1;
  for (let p = 0; p < 4 * sp; p += 0.5) {
    let s = 0;
    for (let x = p; x < nF; x += 4 * sp) s += pk(all, x) + 0.5 * pk(all, x + 2 * sp);
    if (s > bs) {
      bs = s;
      ph = p;
    }
  }
  let db = 0,
    bk = -1;
  for (let q = 0; q < 4; q++) {
    let s = 0;
    for (let x = ph + q * 4 * sp; x < nF; x += 16 * sp) s += pk(ons[0], x);
    if (s > bk) {
      bk = s;
      db = q;
    }
  }
  ph += db * 4 * sp;
  if (ph >= 16 * sp) ph -= 16 * sp;
  /* per ogni passo della battuta: in quante battute c'è un attacco forte in quella banda (soglia dai colpi più forti del brano) */
  const lane = (o, q) => {
    const v = [];
    for (let x = ph; x < nF; x += sp) v.push(pk(o, x));
    const top = [...v].sort((x, y) => y - x),
      tm =
        top.slice(0, Math.max(4, Math.round(v.length * 0.08))).reduce((x, y) => x + y, 0) /
        Math.max(4, Math.round(v.length * 0.08)),
      thr = tm * q;
    const h = new Float32Array(32),
      c = new Float32Array(32);
    v.forEach((x, i) => {
      h[i % 32] += x >= thr ? 1 : 0;
      c[i % 32]++;
    });
    const m = new Float32Array(32);
    v.forEach((x, i) => (m[i % 32] += x / tm));
    const r = [...h].map((x, i) => {
      const f = c[i] ? x / c[i] : 0;
      return f >= 0.45 ? +(0.5 + 0.5 * f).toFixed(2) : 0;
    });
    r.m = [...m].map((x, i) => (c[i] ? x / c[i] : 0));
    return r;
  };
  const kick = lane(ons[0], 0.3),
    snare = lane(ons[1], 0.35),
    hat = lane(ons[2], 0.3);
  kick.forEach((v, i) => {
    if (v && snare[i] && snare.m[i] < 1.1 * kick.m[i]) snare[i] = 0;
  });
  const bright =
    ons[2].reduce((x, y) => x + y, 0) /
    Math.max(
      1e-9,
      all.reduce((x, y) => x + y, 0),
    );
  return {
    kick,
    snare,
    hat,
    t1: t0 + ph / fps,
    dens: (kick.filter(x => x).length + snare.filter(x => x).length + hat.filter(x => x).length) / 32,
    bright,
  };
}
function refGenre(a) {
  const K = a.kick,
    S = a.snare,
    b = a.bpm,
    hit = (L, s) => L[s] || L[s + 16],
    four = [0, 4, 8, 12].every(s => hit(K, s)),
    back = hit(S, 4) && hit(S, 12),
    half = hit(S, 8) && !back,
    dem = [3, 6, 11, 14].filter(s => hit(S, s)).length >= 3;
  if (b >= 165) return 'Drum & Bass';
  if (dem && b < 112) return 'Reggaeton';
  if (four)
    return b <= 117
      ? 'Disco'
      : b <= 123
        ? 'Deep House'
        : b <= 127
          ? 'Tech House'
          : b <= 135
            ? 'Techno'
            : 'Trance';
  if (half)
    return b >= 152 ? 'Rage' : b >= 134 ? 'Trap' : b >= 124 ? 'Phonk' : b >= 100 ? 'Afrotrap' : 'Hip-Hop';
  if (back)
    return b < 76
      ? 'Ballata'
      : b <= 100
        ? 'Hip-Hop'
        : b <= 112
          ? 'Afrobeats'
          : b <= 128
            ? 'Pop'
            : b <= 136
              ? 'UK Garage / 2-Step'
              : 'Rock';
  return Object.keys(GEN).reduce(
    (x, k) => (Math.abs(GEN[k].bpm - b) < Math.abs(GEN[x].bpm - b) ? k : x),
    'Pop',
  );
}
async function refLoadBuf(buf, name) {
  REF.busy = true;
  refStop();
  wins.aibeat?.rebuild();
  status('Analizzo la traccia di riferimento «' + name + '»…');
  try {
    await new Promise(r => setTimeout(r, 30));
    const bpm = Math.round(clamp(estBpm(buf), 60, 200)),
      k = await estKey(buf),
      gr = await refGroove(buf, bpm);
    REF.buf = buf;
    REF.name = name;
    REF.a = {
      bpm,
      key: k.key,
      scale: k.scale === 'maggiore' ? 'maggiore' : 'minore',
      ...gr,
      dur: buf.duration,
    };
    REF.a.genre = refGenre(REF.a);
    REF.bar = 1;
    REF.use = true;
    status(
      'Reference «' +
        name +
        '»: ' +
        bpm +
        ' BPM, ' +
        KEYN[REF.a.key] +
        ' ' +
        REF.a.scale +
        ', genere vicino ' +
        REF.a.genre +
        '. Premi «Genera dal reference».',
      'ok',
    );
  } catch (e) {
    status('Analisi non riuscita: ' + (e?.message || e), 'err');
  } finally {
    REF.busy = false;
    wins.aibeat?.rebuild();
  }
}
async function refLoad(f) {
  await ensure();
  try {
    const b = await ctx.decodeAudioData(await f.arrayBuffer());
    await refLoadBuf(b, f.name.replace(/\.[^.]+$/, ''));
  } catch (_) {
    status('Formato non leggibile: ' + f.name + '. Usa mp3, wav, m4a, ogg o flac.', 'err');
  }
}
function refStop() {
  try {
    REF.src?.stop();
  } catch (_) {}
  REF.src = null;
  wins.aibeat && refUI();
}
async function refPlay(part) {
  if (REF.src) {
    refStop();
    return;
  }
  if (!REF.buf) return;
  await ensure();
  beatStop();
  const s = ctx.createBufferSource(),
    g = ctx.createGain();
  g.gain.value = 0.8;
  s.buffer = REF.buf;
  s.connect(g);
  g.connect(liveOut());
  const bar = 240 / REF.a.bpm,
    from = part ? REF.a.t1 + (REF.bar - 1) * bar : 0;
  if (part) {
    s.loop = true;
    s.loopStart = from;
    s.loopEnd = Math.min(REF.buf.duration, from + REF.len * bar);
  }
  s.start(ctx.currentTime + 0.03, from);
  s.onended = () => {
    if (REF.src === s) {
      REF.src = null;
      refUI();
    }
  };
  REF.src = s;
  REF.part = !!part;
  refUI();
}
let refUI = () => {};
function refSlice() {
  const a = REF.a,
    bar = 240 / a.bpm,
    sr = REF.buf.sampleRate,
    from = Math.max(0, Math.round((a.t1 + (REF.bar - 1) * bar) * sr)),
    n = Math.min(REF.buf.length - from, Math.round(REF.len * bar * sr));
  if (n < sr * 0.2) throw new Error('il pezzo scelto è oltre la fine del file');
  const out = ctx.createBuffer(REF.buf.numberOfChannels, n, sr),
    fd = Math.min(64, n >> 3);
  for (let c = 0; c < out.numberOfChannels; c++) {
    const d = REF.buf.getChannelData(c).subarray(from, from + n),
      o = out.getChannelData(c);
    o.set(d);
    for (let i = 0; i < fd; i++) {
      o[i] *= i / fd;
      o[n - 1 - i] *= i / fd;
    }
  }
  return out;
}
async function refSample() {
  if (!REF.a) return;
  await ensure();
  refStop();
  beatStop();
  try {
    const a = REF.a,
      buf = refSlice();
    setBpm(a.bpm);
    BEAT.bpm = a.bpm;
    BS.dirty = true;
    const b = beat(),
      barL = 4 * b,
      start = Math.floor(pos / barL + 1e-6) * barL,
      reps = Math.max(1, Math.ceil(BEAT.bars / REF.len));
    const nm = 'Sample · ' + REF.name.slice(0, 24);
    let ti = tracks.findIndex(t => !t.inst && t.name === nm);
    if (ti < 0) {
      const t = newTrack(nm);
      t.vol = 0.7;
      tracks.push(t);
      if (E) {
        addChain(E, t);
        wireFx(E, tracks.length - 1);
      }
      ti = tracks.length - 1;
    }
    const pk = peaks(buf);
    for (let k = 0; k < reps; k++)
      tracks[ti].regions.push({
        buf,
        start: start + k * REF.len * barL,
        name:
          REF.name.slice(0, 18) + ' · batt. ' + REF.bar + (REF.len > 1 ? '-' + (REF.bar + REF.len - 1) : ''),
        pk,
      });
    sel = ti;
    renderAll();
    status(
      'Campione di ' +
        REF.len +
        ' battute (dalla battuta ' +
        REF.bar +
        ') ripetuto ' +
        reps +
        ' volte sulla traccia «' +
        nm +
        '». BPM del progetto impostato a ' +
        a.bpm +
        ' per restare a tempo.',
      'ok',
    );
  } catch (e) {
    status('Campionamento non riuscito: ' + (e?.message || e), 'err');
  }
}
function refApply(B, o) {
  const a = REF.a,
    t = ' ' + (B.prompt || '').toLowerCase() + ' ';
  if (!a) return;
  if (!detectGenre(t)) setGenre(B, a.genre);
  if (!/\d{2,3}\s*bpm/.test(t)) B.bpm = a.bpm;
  if (!parseKey(t)) {
    B.key = a.key;
    B.scale = a.scale;
  }
}
function refBox() {
  const box = el('div', 'refb'),
    a = REF.a,
    mk = (l, f, cls) => {
      const b = el('button', cls || null, l);
      b.onclick = f;
      return b;
    };
  const fi = el('input');
  fi.type = 'file';
  fi.accept = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.aif,.aiff';
  fi.style.display = 'none';
  fi.onchange = () => {
    if (fi.files[0]) refLoad(fi.files[0]);
    fi.value = '';
  };
  const up = mk(
    REF.busy ? 'Analizzo…' : a ? 'Cambia reference' : 'Carica traccia di riferimento',
    () => fi.click(),
    a ? null : 'acc',
  );
  up.disabled = REF.busy;
  box.append(
    el('h3', null, 'Reference · beat, strumentali e campioni da cui partire'),
    row(up, fi, el('span', 'note', 'oppure trascina qui il file (mp3, wav, m4a, ogg, flac)')),
  );
  box.ondragover = e => {
    e.preventDefault();
    e.stopPropagation();
    box.classList.add('drag');
  };
  box.ondragleave = () => box.classList.remove('drag');
  box.ondrop = e => {
    e.preventDefault();
    e.stopPropagation();
    box.classList.remove('drag');
    const f = [...(e.dataTransfer?.files || [])].find(
      f => /^audio\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg|flac|aiff?)$/i.test(f.name),
    );
    if (f) refLoad(f);
    else status('Trascina un file audio (mp3, wav, m4a…).', 'err');
  };
  if (!a) {
    box.append(
      el(
        'p',
        'note',
        'Trascina qui un beat, uno strumentale o un campione. AI Beat ne ricava BPM, tonalità e groove di batteria e li segue quando genera; puoi anche campionarne un pezzo a tempo nel progetto. Usa audio di cui hai i diritti o che puoi campionare.',
      ),
    );
    return box;
  }
  const g = (L, c) => L.map((v, i) => (i && i % 16 === 0 ? ' ' : '') + (v ? c : i % 4 ? '·' : '|')).join('');
  box.append(
    el(
      'p',
      'note',
      '«' +
        REF.name +
        '» · ' +
        Math.floor(a.dur / 60) +
        ':' +
        String(Math.round(a.dur % 60)).padStart(2, '0') +
        ' · ' +
        a.bpm +
        ' BPM · ' +
        KEYN[a.key] +
        ' ' +
        a.scale +
        ' · genere vicino: ' +
        a.genre +
        ' (stima)',
    ),
    el(
      'div',
      'refg',
      'Cassa     ' + g(a.kick, '●') + '\nRullante  ' + g(a.snare, '●') + '\nHi-hat    ' + g(a.hat, '●'),
    ),
  );
  const cb = el('input');
  cb.type = 'checkbox';
  cb.checked = REF.use;
  cb.onchange = () => (REF.use = cb.checked);
  const lb = el('label', 'aichk');
  lb.append(cb, document.createTextNode(' Segui il reference quando genero (tempo, tonalità, groove)'));
  const pl = mk('', () => refPlay(false)),
    gen = mk(
      'Genera dal reference',
      () => {
        REF.use = true;
        beatGenerate(gen, 'new');
      },
      'acc',
    ),
    ap = mk('Usa solo BPM e tonalità', () => {
      const B = BEAT;
      B.bpm = a.bpm;
      B.key = a.key;
      B.scale = a.scale;
      BS.dirty = true;
      wins.aibeat?.rebuild();
      status('AI Beat: ' + a.bpm + ' BPM, ' + KEYN[a.key] + ' ' + a.scale + ' dal reference.', 'ok');
    });
  const nb = Math.max(1, Math.floor((a.dur - a.t1) / (240 / a.bpm))),
    bI = el('input');
  bI.type = 'number';
  bI.min = 1;
  bI.max = nb;
  bI.value = REF.bar;
  bI.style.width = '56px';
  bI.setAttribute('aria-label', 'Battuta di partenza del campione');
  bI.onchange = () => {
    REF.bar = Math.round(clamp(+bI.value || 1, 1, nb));
    bI.value = REF.bar;
    if (REF.src && REF.part) {
      refStop();
      refPlay(true);
    }
  };
  const lS = pick(
      [
        [1, '1 battuta'],
        [2, '2 battute'],
        [4, '4 battute'],
        [8, '8 battute'],
      ],
      () => REF.len,
      v => {
        REF.len = +v;
        if (REF.src && REF.part) {
          refStop();
          refPlay(true);
        }
      },
      'Lunghezza del campione',
    ),
    pp = mk('', () => refPlay(true)),
    sm = mk('Metti come sample nel progetto', refSample);
  refUI = () => {
    pl.textContent = REF.src && !REF.part ? '■ Ferma' : '▶ Ascolta reference';
    pp.textContent = REF.src && REF.part ? '■ Ferma' : '▶ Ascolta il pezzo';
  };
  refUI();
  box.append(
    row(pl, gen, ap, lb),
    row(
      el('span', 'plab', 'Campiona'),
      el('span', 'note', 'da battuta'),
      bI,
      el('span', 'note', 'di ' + nb),
      lS,
      pp,
      sm,
    ),
    el(
      'p',
      'note',
      'Il campione parte dal primo tempo trovato nel file e si ripete a tempo per la lunghezza del beat; il BPM del progetto viene allineato al reference. Usa audio di cui hai i diritti o che puoi campionare.',
    ),
  );
  return box;
}

/* ---------- AI Beat: finestra e step sequencer ---------- */
function openBeat() {
  shell('aibeat', {
    n: 'AI Beat',
    sk: 'ai',
    w: 900,
    title: 'AI Beat · Generatore di beat e step sequencer',
    close: () => {
      beatStop();
      refStop();
      tabOn();
    },
    body: beatBody,
  });
  tabOn();
}
function beatCell(k, s) {
  const L = BEAT.lanes,
    c = el('button', 'bc' + (s % 4 === 0 && s ? ' q' : '') + ((s >> 2) & 1 ? ' alt' : ''));
  c.setAttribute('aria-label', k + ' passo ' + (s + 1));
  if (!L[k]) L[k] = Array(BEAT.steps).fill(null);
  const paint = () => {
    const v = L[k][s];
    c.classList.toggle('on', !!v);
    c.classList.toggle('hot', (k === 'bass' || k === 'mel' || k === 'lead') && !!v);
    c.style.opacity = v && typeof v === 'number' ? 0.45 + 0.55 * v : '';
    c.textContent =
      k === 'hat' && v && L.roll[s] > 1
        ? String(L.roll[s])
        : k === 'bass' && v
          ? (v.s ? '~' : '') + KEYN[((v.n % 12) + 12) % 12].replace('#', '♯').slice(0, v.s ? 2 : 3)
          : k === 'mel' && v
            ? '♪'
            : k === 'lead' && v
              ? KEYN[((v.n % 12) + 12) % 12].replace('#', '♯').slice(0, 3)
              : '';
  };
  c.onclick = () => {
    const cs = chordAt(BEAT, s);
    if (k === 'hat') {
      const v = L.hat[s];
      if (!v) {
        L.hat[s] = 0.8;
        L.roll[s] = 1;
      } else if (L.roll[s] < 4) L.roll[s] = L.roll[s] === 1 ? 2 : L.roll[s] + 1;
      else {
        L.hat[s] = 0;
        L.roll[s] = 1;
      }
    } else if (k === 'bass') {
      const v = L.bass[s];
      if (!v) L.bass[s] = { n: scDeg(BEAT, cs, 1), l: 2, s: false };
      else if (!v.s) v.s = true;
      else L.bass[s] = null;
    } else if (k === 'mel') {
      L.mel[s] = L.mel[s]
        ? null
        : {
            ns: ['pad', 'keys', 'organ', 'piano', 'guitar'].includes(BEAT.wave)
              ? triad(BEAT, cs, 4)
              : [scDeg(BEAT, cs, 4)],
            l: BEAT.wave === 'pad' ? 4 : 1,
          };
    } else if (k === 'lead') {
      const v = L.lead[s],
        up = v
          ? (() => {
              const sc = SCALES[BEAT.scale] || SCALES.minore;
              let n = v.n + 1;
              while (n < v.n + 13 && !sc.includes((((n - BEAT.key) % 12) + 12) % 12)) n++;
              return n;
            })()
          : 0;
      L.lead[s] = !v
        ? { n: scDeg(BEAT, cs, 5), l: 2 }
        : up <= scDeg(BEAT, cs + 7, 5)
          ? { ...v, n: up }
          : null;
    } else L[k][s] = L[k][s] ? 0 : 0.9;
    paint();
    BS.dirty = true;
    if (!BS.on) {
      const part = k === 'bass' ? 'bass' : k === 'mel' ? 'keys' : k === 'lead' ? 'lead' : 'drums',
        ti = beatTi(part);
      if (ti >= 0 && E) {
        const n =
          k === 'lead'
            ? L.lead[s]?.n
            : { kick: 36, snare: 38, clap: 39, perc: BEAT.percN, hat: 42, ohat: 46 }[k];
        if (n && L[k][s]) E.tr[ti].inst.on(n, 0.9);
      }
    }
  };
  paint();
  return c;
}
function beatBody() {
  const root = el('div', 'ai'),
    B = BEAT,
    ml = el('span', 'note');
  reg(ml, () => (ml.textContent = 'Motore: ' + aiLabel()));
  const gear = el('button', null, 'Impostazioni IA');
  gear.onclick = openAISet;
  root.append(
    nameRow(
      'AI Beat',
      'Beat, strumentali e melodie per 44 generi, con synth Web Audio che suonano dentro i 5 motori FX delle loro tracce',
    ),
    row(el('span', 'sp'), ml, gear),
  );
  const gS = pick(
    Object.keys(GEN).map(k => [k, k]),
    () => B.genre,
    v => {
      setGenre(B, v);
      syncBeatSound();
      wins.aibeat?.rebuild();
    },
    'Genere',
  );
  const kS = pick(
    KEYN.map((n, i) => [i, n]),
    () => B.key,
    v => {
      const d = ((+v - B.key + 18) % 12) - 6;
      B.key = +v;
      if (B.lanes) {
        B.lanes.bass.forEach(c => {
          if (c) c.n += d;
        });
        B.lanes.mel.forEach(c => {
          if (c) c.ns = c.ns.map(n => n + d);
        });
        B.lanes.lead?.forEach(c => {
          if (c) c.n += d;
        });
        BS.dirty = true;
        wins.aibeat?.rebuild();
      }
    },
    'Tonalità',
  );
  const sS = pick(
    [
      ['minore', 'minore'],
      ['maggiore', 'maggiore'],
    ],
    () => B.scale,
    v => (B.scale = v),
    'Scala',
  );
  const bI = el('input');
  bI.type = 'number';
  bI.min = 60;
  bI.max = 200;
  bI.value = B.bpm;
  bI.setAttribute('aria-label', 'BPM del beat');
  bI.style.width = '62px';
  bI.onchange = () => {
    B.bpm = Math.round(clamp(+bI.value || B.bpm, 60, 200));
    bI.value = B.bpm;
    BS.dirty = true;
    if (BS.on || beatTi('drums') >= 0) setBpm(B.bpm);
  };
  const stS = pick(
    [
      [16, '16 passi'],
      [32, '32 passi'],
    ],
    () => B.steps,
    v => {
      v = +v;
      if (B.lanes && v !== B.steps) {
        Object.keys(B.lanes).forEach(k => {
          const a = B.lanes[k];
          B.lanes[k] =
            v < a.length
              ? a.slice(0, v)
              : [...a, ...a.map(x => (x && typeof x === 'object' ? JSON.parse(JSON.stringify(x)) : x))];
        });
        BS.dirty = true;
      }
      B.steps = v;
      wins.aibeat?.rebuild();
    },
    'Passi',
  );
  const wS = pick(
    allWaves(),
    () => B.wave,
    v => {
      B.wave = v;
      syncBeatSound();
    },
    'Suono della melodia',
  );
  const lS = pick(
      allWaves(),
      () => B.lwave || 'pluck',
      v => {
        B.lwave = v;
        syncBeatSound();
      },
      'Suono della linea melodica',
    ),
    btS = pick(
      allBass(),
      () => B.btype || '808',
      v => {
        B.btype = v;
        syncBeatSound();
      },
      'Tipo di basso',
    ),
    arS = pick(
      ARRS,
      () => B.arr || 'full',
      v => {
        B.arr = v;
      },
      'Arrangiamento',
    ),
    mmS = pick(
      MMODES,
      () => B.mmode || 'both',
      v => {
        B.mmode = v;
      },
      'Parti melodiche',
    );
  root.append(
    row(
      el('span', 'plab', 'Genere'),
      gS,
      el('span', 'plab', 'Tonalità'),
      kS,
      sS,
      el('span', 'plab', 'BPM'),
      bI,
      stS,
    ),
    row(el('span', 'plab', 'Crea'), arS, mmS),
    row(
      el('span', 'plab', 'Accordi'),
      wS,
      el('span', 'plab', 'Melodia'),
      lS,
      el('span', 'plab', 'Basso'),
      btS,
    ),
    row(
      el('span', 'plab', 'Batteria'),
      pick(
        allKits(),
        () => B.kit || '',
        v => {
          B.kit = v;
          syncBeatSound();
        },
        'Kit di batteria',
      ),
      el('span', 'plab', 'Cassa'),
      pick(
        allKicks(),
        () => B.kick || '',
        v => {
          B.kick = v;
          syncBeatSound();
        },
        'Cassa',
      ),
      (() => {
        const b = el('button', null, 'Altri suoni…');
        b.title = 'Scarica strumenti campionati veri';
        b.onclick = openStore;
        return b;
      })(),
    ),
  );
  const inp = el('input', 'pin');
  inp.type = 'text';
  inp.value = B.prompt;
  inp.placeholder = 'es. Ballata pop al piano in Do maggiore, 72 bpm';
  inp.setAttribute('aria-label', 'Descrivi il beat');
  inp.oninput = () => (B.prompt = inp.value);
  const gen = el('button', 'acc', B.lanes ? 'Rigenera' : 'Genera');
  gen.onclick = () => beatGenerate(gen, 'new');
  inp.onkeydown = e => {
    if (e.key === 'Enter') beatGenerate(gen, 'new');
  };
  const vr = el('button', null, 'Variazione');
  vr.disabled = !B.lanes;
  vr.onclick = () => beatGenerate(vr, 'var');
  root.append(
    row(inp, gen, vr),
    ...oaDomanda('beat', (frase, piu) => {
      B.prompt = inp.value = frase;
      beatGenerate(gen, 'new', { piu });
    }),
    refBox(),
  );
  BS.cols = [];
  if (B.lanes) {
    const grid = el('div', 'bgrid'),
      N = B.steps;
    for (let s = 0; s < N; s++) BS.cols.push([]);
    LANES.forEach(([k, l]) => {
      const r = el('div', 'bl');
      const lab = el('span', null, l),
        m = el('button', 'ms', 'M'),
        so = el('button', 'ms s', 'S');
      m.title = 'Muto';
      so.title = 'Solo';
      m.setAttribute('aria-label', 'Muto ' + l);
      so.setAttribute('aria-label', 'Solo ' + l);
      m.onclick = () => {
        B.mute[k] = !B.mute[k];
        BS.dirty = true;
        refresh();
      };
      so.onclick = () => {
        B.solo[k] = !B.solo[k];
        BS.dirty = true;
        refresh();
      };
      reg(m, () => {
        m.classList.toggle('on', !!B.mute[k]);
        r.classList.toggle('mut', !!B.mute[k]);
      });
      reg(so, () => so.classList.toggle('on', !!B.solo[k]));
      r.append(lab, m, so);
      for (let s = 0; s < N; s++) {
        const c = beatCell(k, s);
        BS.cols[s].push(c);
        r.append(c);
      }
      grid.append(r);
    });
    root.append(
      grid,
      el(
        'p',
        'note',
        'Clic su un passo per accenderlo. Hi-hat: clic ripetuti = rullata da 2, 3 (terzina) e 4 colpi. Basso: secondo clic = slide (~) dalla nota prima. Linea: ogni clic alza la nota di un grado della scala. ' +
          (B.note ? 'Nota del modello: ' + B.note : ''),
      ),
    );
    const pl = el('button', 'acc');
    reg(pl, () => {
      pl.textContent = BS.on ? '■ Ferma loop' : '▶ Ascolta in loop';
    });
    pl.onclick = () => (BS.on ? beatStop() : beatStart());
    const bars = pick(
      [
        [4, '4 battute'],
        [8, '8 battute'],
        [16, '16 battute'],
        [32, '32 battute'],
      ],
      () => B.bars,
      v => (B.bars = +v),
      'Lunghezza nel progetto',
    );
    const put = el('button', null, 'Metti nel progetto');
    put.onclick = () => {
      beatStop();
      putBeat(B.bars);
    };
    const rec = el('button', null, '● Registra voce sul beat');
    rec.onclick = recOnBeat;
    const ex = el('button', null, 'Esporta mix .wav');
    ex.onclick = exportBeat;
    root.append(row(pl, el('span', 'sp'), bars, put, rec, ex));
    const di = beatTi('drums'),
      bi2 = beatTi('bass');
    if (di >= 0 && bi2 >= 0) {
      const col = '#5b8de0',
        ap = i => () => E?.tr[i]?.inst?.set(tracks[i].inst);
      root.append(
        el('h3', null, 'Suoni'),
        row(
          kr(
            [
              { k: 'kdrive', l: 'Saturazione cassa', min: 0, max: 1, f: pct },
              { k: 'kdec', l: 'Coda cassa', min: 0.15, max: 1.2, f: v => v.toFixed(2) + ' s' },
            ].map(d => ({ ...d, c: col, sz: 's' })),
            tracks[di].inst,
            ap(di),
            'gr',
            's',
          ),
          kr(
            [
              { k: 'dec', l: 'Decay basso', min: 0.2, max: 3, f: v => v.toFixed(2) + ' s' },
              { k: 'glide', l: 'Glide', min: 0.01, max: 0.3, f: v => Math.round(v * 1000) + ' ms' },
              { k: 'bdrive', l: 'Distorsione basso', min: 0, max: 1, f: pct },
            ].map(d => ({ ...d, c: col, sz: 's' })),
            tracks[bi2].inst,
            () => {
              B.glide = tracks[bi2].inst.glide;
              ap(bi2)();
            },
            'gr',
            's',
          ),
          kr(
            [{ k: 'swing', l: 'Swing', min: 0, max: 0.5, f: pct, c: col, sz: 's' }],
            B,
            () => (BS.dirty = true),
            'gr',
            's',
          ),
        ),
      );
    }
    root.append(
      el(
        'p',
        'note',
        'Generato da: ' +
          B.src +
          ' · ' +
          B.genre +
          ' · ' +
          B.bpm +
          ' BPM · ' +
          KEYN[B.key] +
          ' ' +
          B.scale +
          '. Per gli effetti apri le tracce «Beat · …» nel mixer: ogni parte passa dalla sua catena dei 5 motori.',
      ),
    );
  } else
    root.append(
      el(
        'p',
        'note',
        'Scegli genere, tonalità e BPM (si impostano da soli col genere) oppure descrivi il beat a parole, poi premi Genera. Nasce un pattern a ' +
          B.steps +
          ' passi che parte subito in loop.',
      ),
    );
  return [root];
}

/* ---------- barra dei motori e dei moduli IA ---------- */
{
  const nav = $('#aibar'),
    sep = $('#aiSep'),
    SHORT = [
      '1 · Pitch & Auto-Tune',
      '2 · Time & Buffer',
      '3 · Saturation',
      '4 · Dynamics',
      '5 · Filter · Space',
    ];
  ENGINES.forEach(([h, ks], i) => {
    const b = el('button', 'aeng', SHORT[i] || h);
    b.title = h + ': aggiungi un plugin alla traccia selezionata';
    b.onclick = ev => {
      ev.stopPropagation();
      popMenu(b, [
        [
          h.replace(/^\d · /, '') + ' → ' + (tracks[sel]?.name || ''),
          ks.map(k => [FX[k].n, FX[k].s, () => addFx(sel, k)]),
        ],
      ]);
    };
    nav.insertBefore(b, sep);
  });
  $('#aiMixB').onclick = () => {
    if (wins.aimix?.isConnected) {
      wins.aimix.remove();
      tabOn();
    } else openMix();
  };
  $('#aiBeatB').onclick = () => {
    if (wins.aibeat?.isConnected) {
      wins.aibeat.remove();
      beatStop();
      tabOn();
    } else openBeat();
  };
  $('#aiSetB').onclick = openAISet;
  $('#aiChatB').onclick = () => openChat();
  $('#autB').onclick = () => autoToggle();
  $('#chdB').onclick = openChords;
  const ml = $('#aiModeL');
  reg(ml, () => (ml.textContent = 'IA: ' + aiLabel()));
}

/* sempre #rrggbb, perché mix() legge sei cifre: #rgb si allarga, la trasparenza si toglie */
function safeCol(c) {
  const h = /^#([0-9a-f]+)$/i.exec(String(c || ''))?.[1] || '';
  if (h.length === 6 || h.length === 8) return '#' + h.slice(0, 6);
  if (h.length === 3 || h.length === 4) return '#' + [...h.slice(0, 3)].map(x => x + x).join('');
  return '#8d8d92';
}
const iconPath = (t, i) =>
  t.icon && ICONS.some(x => x[0] === t.icon)
    ? ICON[t.icon]
    : t.inst
      ? ICON.key
      : i === 0 || /voce|vox/i.test(t.name)
        ? ICON.voce
        : ICON.audio;
/* ---------- canali: rinomina, colore, icona, note, ordine ---------- */
Object.assign(ICON, {
  chitarra:
    'M11 1l4 4-1 1-1-.5-3 3 .3 1.2a3.5 3.5 0 0 1-1 3.2C7 15 3.5 14.5 2 13S1 9 2.9 7.7a3.5 3.5 0 0 1 3.2-1l1.2.3 3-3L10 3zM5 9.5a1.5 1.5 0 1 0 1.5 1.5A1.5 1.5 0 0 0 5 9.5z',
  batteria:
    'M2 5c0-1.7 2.7-3 6-3s6 1.3 6 3v6c0 1.7-2.7 3-6 3s-6-1.3-6-3zm1.5 0c0 .8 2 1.6 4.5 1.6s4.5-.8 4.5-1.6S10.5 3.4 8 3.4 3.5 4.2 3.5 5z',
  basso: 'M6 2h8v2.5H7.5V12A2.5 2.5 0 1 1 6 9.7z',
  synth: 'M1 9.5V8h2.2L5 3l3 9 2.2-6 1.4 3.5H15V11h-4.4l-.4-1-2.2 6-3-9-.8 2.5z',
  fx: 'M8 1l2 4.6 5 .5-3.8 3.3 1.1 4.9L8 11.8 3.7 14.3l1.1-4.9L1 6.1l5-.5z',
  cuffie: 'M8 2a6 6 0 0 0-6 6v5h3V9H3.5V8a4.5 4.5 0 0 1 9 0v1H11v4h3V8a6 6 0 0 0-6-6z',
});
const ICONS = [
  ['', 'Automatica'],
  ['voce', 'Voce'],
  ['audio', 'Audio'],
  ['chitarra', 'Chitarra'],
  ['batteria', 'Batteria'],
  ['basso', 'Basso'],
  ['key', 'Tastiera'],
  ['synth', 'Synth'],
  ['fx', 'Effetti'],
  ['cuffie', 'Ascolto'],
];
const PAL = [
  '#e2574c',
  '#ff2a2a',
  '#e8794a',
  '#f0b53c',
  '#d7d94a',
  '#8fd14f',
  '#5cc46a',
  '#3fc5b5',
  '#4aa3df',
  '#4d7fd1',
  '#7a6ff0',
  '#a879e6',
  '#e46aa5',
  '#bfbfbf',
  '#8d8d92',
  '#ffffff',
];
const KEEPW = new Set([
  'snd',
  'aimix',
  'aibeat',
  'aiset',
  'proj',
  'chan',
  'chat',
  'chords',
  'chord',
  'stems',
  'a2m',
  'roll',
  'beat',
]);
function closePlugWins() {
  Object.entries(wins).forEach(([k, w]) => {
    if (!KEEPW.has(k)) w?.remove?.();
  });
}
function rebuildEngine() {
  if (!ctx || !E) return;
  if (playing) stop();
  try {
    E.out.disconnect();
  } catch (_) {}
  try {
    E.lfo.stop();
  } catch (_) {}
  eachFx(E, nd => {
    try {
      nd.kill?.();
    } catch (_) {}
  });
  E.tr.forEach(n => {
    try {
      n.inst?.all?.();
      n.inst?.kill?.();
    } catch (_) {}
  });
  E = buildEngine(ctx, true);
  E.conv.buffer = makeIR(ctx);
  applyAll(E);
  if (inSrc) wireInput();
}
function deepCopy(x) {
  if (x == null || typeof x !== 'object') return typeof x === 'function' ? undefined : x;
  if (typeof AudioBuffer !== 'undefined' && x instanceof AudioBuffer) return x;
  if (ArrayBuffer.isView(x)) return x.slice();
  if (Array.isArray(x)) return x.map(deepCopy);
  const o = {};
  Object.keys(x).forEach(k => {
    const v = deepCopy(x[k]);
    if (v !== undefined) o[k] = v;
  });
  return o;
}
const chRefresh = () => {
  $('#iStr').dataset.k = '';
  renderHeads();
  renderMix();
  renderInsp();
  refresh();
  draw();
};
function moveTrack(i, d) {
  const j = i + d;
  if (j < 0 || j >= tracks.length || recNo('spostare un canale')) return;
  [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
  closePlugWins();
  rebuildEngine();
  sel = j;
  renderAll();
  status('«' + tracks[j].name + '» spostato in posizione ' + (j + 1) + '.', 'ok');
}
function dupTrack(i) {
  if (recNo('duplicare un canale')) return;
  const c = deepCopy(tracks[i]);
  c.name = tracks[i].name + ' copia';
  c.arm = false;
  c.solo = false;
  c.fx.forEach(p => (p.id = nid()));
  tracks.splice(i + 1, 0, c);
  closePlugWins();
  rebuildEngine();
  sel = i + 1;
  selR = null;
  renderAll();
  status('Canale duplicato: «' + c.name + '».', 'ok');
}
function delTrack(i) {
  if (tracks.length <= 1) {
    status('Il progetto deve avere almeno un canale.', 'err');
    return;
  }
  if (recNo('eliminare un canale')) return;
  const n = tracks[i].name;
  tracks.splice(i, 1);
  closePlugWins();
  wins.chan?.remove();
  rebuildEngine();
  sel = Math.min(i, tracks.length - 1);
  selR = null;
  renderAll();
  status('Canale «' + n + '» eliminato.', 'ok');
}
/* i = numero della traccia, oppure rev, dly o mst per i tre canali fissi del mixer */
function inlineRename(host, i) {
  const t = tracks[i],
    inp = el('input', 'rnm');
  inp.value = t ? t.name : busName(i);
  inp.maxLength = 40;
  inp.setAttribute('aria-label', 'Nome del canale');
  host.replaceChildren(inp);
  inp.focus();
  inp.select();
  let done = false;
  const end = ok => {
    if (done) return;
    done = true;
    const v = inp.value.trim().slice(0, 40);
    if (ok && t && v) t.name = v;
    if (ok && !t) {
      /* vuoto = torna il nome di partenza */
      if (v && v !== BUS[i].name) M.nomi[i] = v;
      else delete M.nomi[i];
    }
    chRefresh();
  };
  inp.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') end(true);
    if (e.key === 'Escape') end(false);
  };
  inp.onblur = () => end(true);
  inp.onclick = e => e.stopPropagation();
}
function chanMenu(ev, i) {
  const t = tracks[i];
  popMenu(ev.currentTarget, [
    [
      'Canale · ' + t.name,
      [
        ['Rinomina…', 'cambia il nome del canale', () => openChan(i, 'name')],
        ['Personalizza…', 'colore, icona e note', () => openChan(i)],
        ['Duplica', 'copia canale, plugin e regioni', () => dupTrack(i)],
        ...(hasAuto(t)
          ? [
              [
                'Cancella automazione',
                'rimuove tutte le curve del canale',
                () => {
                  delete t.auto;
                  autoChanged(i);
                  applyTrack(E, i);
                },
              ],
            ]
          : []),
        ...(t.inst && t.inst.part !== 'drums' && t.inst.k !== 'tamburo'
          ? [
              [
                follows(t) ? 'Non seguire gli accordi' : 'Segui la traccia accordi',
                'basso, accordi e melodia si adattano alla traccia accordi',
                () => {
                  t.follow = !follows(t);
                  chordFollow();
                  draw();
                  wins.chords?.rebuild();
                },
              ],
            ]
          : []),
        ['Sposta su', '', () => moveTrack(i, -1)],
        ['Sposta giù', '', () => moveTrack(i, 1)],
        ['Elimina canale…', 'chiede conferma', () => openChan(i, 'del')],
      ],
    ],
  ]);
}
function openChan(i, focus) {
  const t = tracks[i];
  if (!t) return;
  wins.chan?.remove();
  let delArm = false,
    delT = 0;
  const w = shell('chan', {
    n: 'Canale',
    sk: 'ai',
    w: 440,
    title: 'Canale · ' + t.name,
    body: () => {
      const root = el('div', 'ai'),
        ti = () => tracks.indexOf(t);
      if (ti() < 0) return [el('p', 'note', 'Questo canale non esiste più.')];
      const nm = el('input', 'pin');
      nm.type = 'text';
      nm.value = t.name;
      nm.maxLength = 40;
      nm.setAttribute('aria-label', 'Nome del canale');
      nm.oninput = () => {
        t.name = nm.value.slice(0, 40) || 'Senza nome';
        const b = wins.chan?.querySelector('.pwh b');
        if (b) b.textContent = 'Canale · ' + t.name;
        chRefresh();
      };
      root.append(
        nameRow('Canale ' + (ti() + 1), t.inst ? 'Strumento: ' + INST[t.inst.k].n : 'Traccia audio'),
        row(el('span', 'plab', 'Nome'), nm),
      );
      const sw = el('div', 'swat');
      PAL.forEach(c => {
        const b = el('button');
        b.style.background = c;
        b.title = c;
        b.setAttribute('aria-label', 'Colore ' + c);
        b.onclick = () => {
          t.color = c;
          chRefresh();
        };
        reg(b, () => b.classList.toggle('on', t.color.toLowerCase() === c));
        sw.append(b);
      });
      const cp = el('input');
      cp.type = 'color';
      cp.value = /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#888888';
      cp.setAttribute('aria-label', 'Colore personalizzato');
      cp.oninput = () => {
        t.color = cp.value;
        chRefresh();
      };
      sw.append(cp);
      root.append(el('h3', null, 'Colore'), sw);
      const ig = el('div', 'icg');
      ICONS.forEach(([k, l]) => {
        const b = el('button');
        b.title = l;
        b.setAttribute('aria-label', 'Icona ' + l);
        b.innerHTML = k ? '<svg viewBox="0 0 16 16"><path d="' + ICON[k] + '"/></svg>' : '<span>Auto</span>';
        b.onclick = () => {
          t.icon = k;
          chRefresh();
        };
        reg(b, () => b.classList.toggle('on', (t.icon || '') === k));
        ig.append(b);
      });
      root.append(el('h3', null, 'Icona'), ig);
      const no = el('textarea', 'cnote');
      no.rows = 2;
      no.maxLength = 300;
      no.value = t.note || '';
      no.placeholder = 'Note sul canale (microfono usato, take migliore, cose da fare…)';
      no.setAttribute('aria-label', 'Note del canale');
      no.oninput = () => {
        t.note = no.value;
        renderHeads();
      };
      root.append(el('h3', null, 'Note'), no);
      const up = el('button', null, '↑ Sposta su'),
        dn = el('button', null, '↓ Sposta giù'),
        du = el('button', null, 'Duplica'),
        de = el('button', 'del', 'Elimina canale');
      up.disabled = ti() === 0;
      dn.disabled = ti() === tracks.length - 1;
      up.onclick = () => {
        moveTrack(ti(), -1);
        wins.chan?.rebuild();
      };
      dn.onclick = () => {
        moveTrack(ti(), 1);
        wins.chan?.rebuild();
      };
      du.onclick = () => {
        dupTrack(ti());
        wins.chan?.remove();
      };
      const arm = () => {
        delArm = true;
        de.textContent = 'Conferma: elimina «' + t.name + '» con le sue regioni';
        de.classList.add('arm');
        clearTimeout(delT);
        delT = setTimeout(() => {
          delArm = false;
          de.textContent = 'Elimina canale';
          de.classList.remove('arm');
        }, 5000);
      };
      de.onclick = () => {
        if (!delArm) {
          arm();
          return;
        }
        clearTimeout(delT);
        delTrack(ti());
      };
      root.append(el('h3', null, 'Ordine e azioni'), row(up, dn, du, el('span', 'sp'), de));
      if (focus === 'del') setTimeout(arm, 0);
      if (focus === 'name')
        setTimeout(() => {
          nm.focus();
          nm.select();
        }, 30);
      return [root];
    },
  });
  return w;
}

/* ---------- progetti: nuovo, apri, salva (file e browser) ---------- */
const R0 = deepCopy(R),
  D0 = deepCopy(D),
  BEAT0 = deepCopy(BEAT);
const PROJ = { name: 'Senza titolo', id: null, sig: null, saved: null };
/* cambia a ogni progetto aperto: i lavori lunghi (stem, audio in MIDI) non scrivono nel progetto sbagliato */
let projGen = 0;
function projChange() {
  projGen++;
  ML.job?.kill();
  alStop();
}
function snapState() {
  const bufs = [],
    seen = new Map(),
    walk = x => {
      if (x == null || typeof x !== 'object') return typeof x === 'function' ? undefined : x;
      if (typeof AudioBuffer !== 'undefined' && x instanceof AudioBuffer) {
        if (!seen.has(x)) {
          seen.set(x, bufs.length);
          bufs.push(x);
        }
        return { __b: seen.get(x) };
      }
      if (ArrayBuffer.isView(x)) return { __ta: x.constructor.name, d: Array.from(x) };
      if (Array.isArray(x)) return x.map(walk);
      const o = {};
      Object.keys(x).forEach(k => {
        if (k === 'pk' || k === 'busy' || k === 'rid') return;
        const v = walk(x[k]);
        if (v !== undefined) o[k] = v;
      });
      return o;
    };
  const state = walk({
    v: 1,
    name: PROJ.name,
    bpm: +$('#bpm').value,
    tracks,
    R,
    D,
    M: { bus: M.bus, fx: M.fx, nomi: { ...M.nomi } },
    C,
    BEAT,
    CH: CHT.list,
    snap: $('#snap').value,
    zoom: pps,
  });
  return { state, bufs };
}
const projSig = () => {
  try {
    const { state, bufs } = snapState(),
      j = JSON.stringify(state);
    let h = 7;
    for (let i = 0; i < j.length; i++) h = (h * 31 + j.charCodeAt(i)) | 0;
    return j.length + ':' + bufs.length + ':' + h;
  } catch (_) {
    return 'x';
  }
};
const projDirty = () => PROJ.sig !== projSig();
function reviveState(state, getBuf) {
  const walk = x => {
    if (x == null || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.map(walk);
    if ('__b' in x) return Number.isInteger(x.__b) ? getBuf(x.__b) : null;
    if ('__ta' in x) {
      const T =
        [Float64Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Int8Array].find(
          c => c.name === x.__ta,
        ) || Float32Array;
      /* solo elenchi veri: con {length: …} poche lettere riserverebbero megabyte */
      return T.from(Array.isArray(x.d) ? x.d : []);
    }
    const o = {};
    Object.keys(x).forEach(k => {
      if (k !== '__proto__') o[k] = walk(x[k]);
    });
    return o;
  };
  return walk(state);
}
async function resetAll() {
  await ensure().catch(() => {});
  if (playing) stop();
  if (typeof beatStop === 'function') beatStop();
  Object.values(wins).forEach(w => w?.remove?.());
  closeMenu?.();
  tracks.length = 0;
  Object.keys(R).forEach(k => delete R[k]);
  Object.assign(R, deepCopy(R0));
  Object.keys(D).forEach(k => delete D[k]);
  Object.assign(D, deepCopy(D0));
  M.bus = 0.79;
  M.nomi = {};
  M.fx.length = 0;
  Object.assign(C, { on: false, a: 0, b: 0 });
  Object.keys(BEAT).forEach(k => delete BEAT[k]);
  Object.assign(BEAT, deepCopy(BEAT0));
  BEAT.mute = {};
  BEAT.solo = {};
  if (typeof AIMIX !== 'undefined')
    Object.assign(AIMIX, { met: null, ana: [], key: '', pre: [], preSrc: '', sc: null, last: null });
  OA.scelte.mix = OA.scelte.beat = null;
  UNDO = null;
  pos = 0;
  sel = 0;
  selR = null;
  CHT.list = [];
  CHT.show = false;
  CHT.selC = null;
  CHAT.undo = null;
  $('#cyc').classList.remove('on');
}
function finishLoad() {
  if (!tracks.length) tracks.push(emptyTrack());
  tracks.forEach(t =>
    t.regions.forEach(r => {
      if (r.buf && !r.pk) r.pk = peaks(r.buf);
    }),
  );
  if (ctx && E) rebuildEngine();
  else if (ctx) {
    E = buildEngine(ctx, true);
    E.conv.buffer = makeIR(ctx);
    applyAll(E);
  }
  regenIR();
  $('#bpm').onchange();
  $('#cyc').classList.toggle('on', !!C.on);
  renderAll();
  projTitle();
}
const projTitle = () => {
  document.title = PROJ.name + ' — PRT STUDIO';
  const b = $('#projB');
  if (b) b.textContent = 'Progetto: ' + PROJ.name;
};
/* progetto vuoto: un solo canale audio, «Canale 1», senza audio e già armato. È anche quello che si trova aprendo l'app */
function emptyTrack() {
  const v = newTrack(nomeCanale());
  v.arm = true;
  v.icon = 'voce';
  return v;
}
async function newProject(kind) {
  if (recBusy()) {
    status('Ferma la registrazione prima di aprire un altro progetto.', 'err');
    return;
  }
  projChange();
  await resetAll();
  PROJ.name = kind === 'esempio' ? 'Esempio' : 'Senza titolo';
  PROJ.id = null;
  $('#bpm').value = kind === 'beat' ? 140 : 96;
  if (kind === 'esempio') {
    ['Voce', 'Chitarra', 'Batteria', 'Pad'].forEach(n => tracks.push(newTrack(n)));
    tracks[0].arm = true;
    Object.assign(tracks[0], { rev: 0.25, dly: 0.15 });
    tracks[3].rev = 0.35;
    tracks[2].rev = 0.08;
    tracks[2].vol = 0.75;
    Object.assign(tracks[2].cp, { on: true, thr: -20, ratio: 4, mk: 3 });
    Object.assign(tracks[3].eq, { hp: 120, mid: -2, mf: 600 });
  } else tracks.push(emptyTrack());
  finishLoad();
  if (kind === 'esempio') {
    const gen = projGen;
    await demo();
    if (gen !== projGen) return;
  }
  if (kind === 'beat') {
    ensureBeatTracks();
    renderAll();
    openBeat();
  }
  PROJ.sig = projSig();
  PROJ.saved = null;
  status(
    kind === 'esempio'
      ? "Progetto d'esempio caricato."
      : kind === 'beat'
        ? 'Nuovo progetto voce + beat: genera il beat in AI Beat, poi registra la voce.'
        : 'Nuovo progetto vuoto, con «Canale 1» pronto per registrare.',
    'ok',
  );
}
/* nomi come «constructor» in un file rovinato non devono sembrare plugin o strumenti */
[FX, INST, IN_ENGINE, GEN, SCALES, SMP, SMPM, SDL, KTRIM, KCH, FRASI, VOW, WTF].forEach(o =>
  Object.setPrototypeOf(o, null),
);
/* se il progetto nuovo non si apre, torna quello che era aperto */
async function loadProject(state, getBuf) {
  if (recBusy()) throw new Error('ferma prima la registrazione');
  const st = reviveState(state, getBuf);
  if (!st || !Array.isArray(st.tracks) || (st.tracks.length && !st.tracks.some(isObj)))
    throw new Error('file di progetto non valido');
  const old = snapState(),
    info = { ...PROJ },
    hist = { u: [...HIST.u], r: [...HIST.r], cur: HIST.cur, sig: HIST.sig },
    pari = hist.sig === histSer();
  try {
    await applyState(st);
    projChange();
  } catch (e) {
    await applyState(reviveState(old.state, i => old.bufs[i]));
    Object.assign(PROJ, info);
    /* anche Annulla e Ripeti tornano com'erano */
    Object.assign(HIST, hist);
    if (pari) HIST.sig = histSer();
    histBtns();
    projTitle();
    throw e;
  }
}
/* ---------- file rovinati: ogni numero nei limiti dei comandi, ogni valore del tipo giusto.
   Un progetto sano esce uguale a come è entrato. ---------- */
const FREQ = [10, 20000],
  GAIN = [-18, 18],
  DAY = 86400,
  PLIM = {
    tr: { vol: [0, 1], pan: [-1, 1], rev: [0, 1], dly: [0, 1] },
    eq: { hp: FREQ, lf: FREQ, lo: GAIN, mf: FREQ, mid: GAIN, q: [0.05, 20], hf: FREQ, hi: GAIN },
    cp: { thr: [-100, 0], ratio: [1, 20], att: [0, 1000], rel: [0, 1000], knee: [0, 40], mk: [0, 24] },
    sat: { drive: [0, 1], out: [-24, 6] },
    R: {
      decay: [0.1, 30],
      pre: [0, 1000],
      size: [0, 1],
      damp: [0, 1],
      lo: FREQ,
      hi: FREQ,
      ret: [0, 1.5],
      bus: [0, 1],
    },
    D: {
      div: [0.01, 8],
      ms: [1, 4000],
      fb: [0, 0.95],
      tone: FREQ,
      wob: [0, 1],
      ret: [0, 1.5],
      bus: [0, 1],
    },
    beat: {
      key: [0, 11],
      bpm: [40, 240],
      swing: [0, 1],
      seed: [0, 1e12],
      bars: [1, 64],
      percN: [0, 127],
      glide: [0, 2],
    },
  };
/* limiti dei parametri degli strumenti nel file (larghi: un progetto sano resta uguale) */
const PLIM_INST = Object.assign(Object.create(null), {
  arrembaggio: {
    vol: [0, 2],
    kdrive: [0, 1],
    kdec: [0.01, 5],
    hdec: [0.1, 5],
    dec: [0.01, 10],
    glide: [0, 2],
    bdrive: [0, 1],
    punch: [0, 48],
    cut: [20, 20000],
    rel: [0, 10],
  },
  campionatore: { vol: [0, 2], rel: [0, 10], tune: [-48, 48] },
});
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x),
  isNum = v => typeof v === 'number' && isFinite(v),
  numIn = (v, [a, b], d) => (isNum(v) ? clamp(v, a, b) : d);
/* gli altri strumenti hanno parametri annidati: stesso tipo del predefinito e limiti più larghi dei
   comandi. Unisono e passo dell'arpeggio senza limiti bloccavano la pagina alla prima nota.
   Leviathan ha già lvFix. */
const LIM_VOCI = Object.create(null);
[
  [[0, 1], 'on pos pos2 pw spr s sus st en ls le gate amt sens sw'],
  [[0, 2], 'vol lvl sub noise fm cho drive drift click breath vib kt'],
  [[0, 30], 'a d r att dec rel pdec glide mov'],
  [[-48, 48], 'semi tune punch slope'],
  [FREQ, 'cut'],
  [[0, 20000], 'tone'],
  [[0, 127], 'root key'],
  [[1, 16], 'uni'],
  [[-6, 6], 'oct'],
  [[-200, 200], 'fine det'],
  [[-8, 8], 'env'],
  [[0.01, 40], 'res'],
  [[0.05, 60], 'rate'],
  [[0.2, 4], 'form'],
  [[-1, 1], 'pan'],
  [[0, 15], 'sel'],
  [[1, 64], 'bars'],
].forEach(([l, ks]) => ks.split(' ').forEach(k => (LIM_VOCI[k] = l)));
function fixVoci(v, d, k) {
  if (Array.isArray(d)) {
    if (!Array.isArray(v)) return d;
    return d.length && typeof d[0] === 'object' ? d.map((x, i) => fixVoci(v[i], x)) : v.filter(isNum);
  }
  if (isObj(d)) {
    if (!isObj(v)) return d;
    const o = { ...v };
    Object.keys(d).forEach(a => (o[a] = fixVoci(o[a], d[a], a)));
    if ('wt' in o && !WTF[o.wt]) o.wt = d.wt || 'base';
    return o;
  }
  if (typeof d === 'number') return typeof v === 'boolean' ? v : numIn(v, LIM_VOCI[k] || [-1e4, 1e4], d);
  return typeof v === typeof d ? v : d;
}
/* i valori del file sopra quelli predefiniti: numeri nei limiti, il resto solo se del tipo giusto */
function fixPart(v, def, lim) {
  const o = { ...def, ...(isObj(v) ? v : {}) };
  Object.keys(def).forEach(k => {
    if (lim[k]) o[k] = numIn(o[k], lim[k], def[k]);
    else if (def[k] !== null && typeof o[k] !== typeof def[k]) o[k] = def[k];
  });
  return o;
}
const fixFx = a => {
  const ids = new Set();
  return (Array.isArray(a) ? a : [])
    .filter(p => isObj(p) && typeof p.k === 'string' && FX[p.k])
    .map(p => {
      if (typeof p.id !== 'string' || ids.has(p.id)) p.id = nid();
      ids.add(p.id);
      if (typeof p.on !== 'boolean') p.on = !!p.on && p.on !== 'false';
      return p;
    });
};
function fixRegion(r) {
  if (!isObj(r)) return null;
  const midi = Array.isArray(r.notes);
  if (!midi && !(r.buf instanceof AudioBuffer)) return null;
  r.start = numIn(r.start, [0, DAY], 0);
  if (typeof r.name !== 'string') r.name = 'Regione';
  if (midi) {
    const fixN = a =>
      a
        .filter(x => isObj(x) && isNum(x.t) && isNum(x.n))
        .map(x => ({
          ...x,
          t: clamp(x.t, -DAY, DAY),
          n: clamp(x.n, 0, 127),
          d: numIn(x.d, [0.001, DAY], 0.1),
          v: numIn(x.v, [0, 1], 0.85),
        }));
    r.notes = fixN(r.notes);
    if (Array.isArray(r.co)) r.co = fixN(r.co);
    else {
      delete r.co;
      delete r.cs;
    }
    r.len = numIn(r.len, [0.001, DAY], r.notes.reduce((m, x) => Math.max(m, x.t + x.d), 1));
    delete r.cut;
    regBase(r);
    return r;
  }
  r.ed = edFix(r.ed);
  if (!r.ed) delete r.ed;
  if (r.orig && !(r.orig instanceof AudioBuffer)) delete r.orig;
  if (
    r.cut &&
    !(isNum(r.cut.a) && isNum(r.cut.b) && r.cut.a > -0.01 && r.cut.b > r.cut.a && r.cut.b < r.buf.duration + 0.05)
  )
    delete r.cut;
  if (r.cut) {
    r.cut.a = Math.max(0, r.cut.a);
    if (!(r.cut.b > r.cut.a)) delete r.cut;
  }
  cutApply(r);
  return r;
}
function fixTrack(t) {
  const d = newTrack('Traccia'),
    n = { ...d, ...t };
  Object.keys(PLIM.tr).forEach(k => (n[k] = numIn(n[k], PLIM.tr[k], d[k])));
  ['mute', 'solo', 'arm'].forEach(k => (n[k] = n[k] === true));
  ['eq', 'cp', 'sat'].forEach(k => (n[k] = fixPart(n[k], d[k], PLIM[k])));
  if (typeof n.follow !== 'boolean') delete n.follow;
  n.name = (typeof n.name === 'string' && n.name ? n.name : 'Traccia').slice(0, 40);
  n.color = safeCol(n.color);
  if (n.icon && !ICONS.some(x => x[0] === n.icon)) n.icon = '';
  n.regions = (Array.isArray(n.regions) ? n.regions : []).map(fixRegion).filter(Boolean);
  n.fx = fixFx(n.fx);
  if (!isObj(n.inst) || typeof n.inst.k !== 'string' || !INST[n.inst.k]) n.inst = null;
  if (n.inst && PLIM_INST[n.inst.k]) n.inst = fixPart(n.inst, INST[n.inst.k].def(), PLIM_INST[n.inst.k]);
  else if (n.inst && n.inst.k !== 'leviatano') n.inst = fixVoci(n.inst, INST[n.inst.k].def());
  if (n.inst?.k === 'arrembaggio')
    ['kit', 'kick'].forEach(k => typeof n.inst[k] !== 'string' && delete n.inst[k]);
  autoSanitize(n);
  return n;
}
/* griglie di AI Beat: 16 o 32 passi, tutte le corsie lunghe uguali */
function fixLanes(L, N) {
  const o = blankLanes(N),
    note = c => (isObj(c) && isNum(c.n) ? { ...c, n: Math.round(clamp(c.n, 0, 127)), l: numIn(c.l, [0.25, 32], 1) } : null),
    chord = c => {
      const ns = Array.isArray(c?.ns) ? c.ns.filter(isNum).slice(0, 12) : [];
      return ns.length ? { ...c, ns: ns.map(x => clamp(x, 0, 127)), l: numIn(c.l, [0.25, 32], 1) } : null;
    };
  Object.keys(o).forEach(k => {
    const a = Array.isArray(L[k]) ? L[k] : [];
    for (let i = 0; i < N; i++)
      o[k][i] =
        k === 'bass' || k === 'lead'
          ? note(a[i])
          : k === 'mel'
            ? chord(a[i])
            : k === 'roll'
              ? Math.round(numIn(a[i], [1, 4], 1))
              : numIn(a[i], [0, 1], 0);
  });
  return o;
}
function fixBeat(v) {
  const d = deepCopy(BEAT0),
    o = fixPart(v, { ...d, mute: {}, solo: {} }, PLIM.beat),
    n = o.lanes?.kick?.length;
  if (!GEN[o.genre]) o.genre = d.genre;
  if (!SCALES[o.scale]) o.scale = d.scale;
  o.key = Math.round(o.key);
  o.percN = Math.round(o.percN);
  if (o.steps !== 16 && o.steps !== 32) o.steps = n === 16 ? 16 : 32;
  o.lanes = isObj(o.lanes) ? fixLanes(o.lanes, o.steps) : null;
  o.prog = Array.isArray(o.prog) && o.prog.length && o.prog.length <= 64 && o.prog.every(x => Number.isInteger(x) && Math.abs(x) <= 64) ? o.prog : null;
  ['mute', 'solo'].forEach(k => {
    if (!isObj(o[k])) o[k] = {};
  });
  o.busy = false;
  return o;
}
/* pezzi illeggibili saltati nell'ultima apertura */
let fileLost = 0;
const lostMsg = () =>
  fileLost
    ? ' Attenzione: ' +
      (fileLost === 1 ? 'una parte rovinata del file è stata saltata.' : fileLost + ' parti rovinate del file sono state saltate.')
    : '';
/* gli errori interni del browser non dicono niente a chi apre un file rovinato */
const fileErr = e =>
  e instanceof TypeError || e instanceof SyntaxError || e instanceof RangeError || e instanceof DOMException
    ? 'è rovinato o incompleto'
    : e?.message || e;
async function applyState(st) {
  await resetAll();
  fileLost = 0;
  const count = a => (Array.isArray(a) ? a.length : 0);
  st.tracks.forEach(t => {
    if (!isObj(t)) {
      fileLost++;
      return;
    }
    const n = fixTrack(t);
    fileLost += count(t.regions) - n.regions.length + count(t.fx) - n.fx.length;
    tracks.push(n);
  });
  Object.assign(R, fixPart(st.R, R0, PLIM.R));
  if (!['sala', 'plate', 'stanza', 'infinito'].includes(R.type)) R.type = R0.type;
  Object.assign(D, fixPart(st.D, D0, PLIM.D));
  M.bus = numIn(st.M?.bus, [0, 1], 0.79);
  ['rev', 'dly', 'mst'].forEach(k => {
    const n = st.M?.nomi?.[k];
    if (typeof n === 'string' && n.trim()) M.nomi[k] = n.trim().slice(0, 40);
  });
  fixFx(st.M?.fx).forEach(p => M.fx.push(p));
  fileLost += count(st.M?.fx) - M.fx.length;
  {
    const a = numIn(st.C?.a, [0, DAY], 0),
      b = numIn(st.C?.b, [0, DAY], 0);
    Object.assign(C, { on: st.C?.on === true && b - a >= CYC_MIN, a: Math.min(a, b), b: Math.max(a, b) });
  }
  if (isObj(st.BEAT)) Object.assign(BEAT, fixBeat(st.BEAT));
  CHT.list = (Array.isArray(st.CH) ? st.CH : [])
    .filter(c => c && QUAL[c.q] != null && isNum(c.b) && c.r >= 0 && c.r < 12)
    .map(c => ({ b: Math.max(0, +c.b), r: c.r | 0, q: c.q }));
  chSort();
  CHT.show = CHT.list.length > 0;
  $('#bpm').value = clamp(+st.bpm || 96, 40, 240);
  if ([...$('#snap').options].some(o => o.value === st.snap)) $('#snap').value = st.snap;
  PROJ.name = (typeof st.name === 'string' && st.name ? st.name : 'Senza titolo').slice(0, 60);
  finishLoad();
  if (isNum(st.zoom)) setZoom(clamp(st.zoom, 6, 300));
  PROJ.sig = projSig();
  histReset();
}
const b64 = u8 => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000)
    s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = s => {
  const bin = atob(s),
    u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};
const fname = n =>
  (n || 'progetto')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .trim()
    .slice(0, 60) || 'progetto';
/* audio dei progetti: PCM 16 bit (metà del Float32), con limitazione sicura a [-1, 1] */
function encPCM16(d) {
  const n = d.length,
    o = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const v = d[i];
    o[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
  }
  return o;
}
function decPCM16(a, len) {
  const o = new Float32Array(len),
    n = Math.min(len, a.length);
  for (let i = 0; i < n; i++) {
    const v = a[i];
    o[i] = v < 0 ? v / 32768 : v / 32767;
  }
  return o;
}
function packBufs(bufs, raw) {
  return bufs.map(b => ({
    encoding: raw ? 'pcm16' : 'pcm16_b64',
    sampleRate: b.sampleRate,
    length: b.length,
    ch: [...Array(b.numberOfChannels)].map((_, c) => {
      const q = encPCM16(b.getChannelData(c));
      return raw ? q : b64(new Uint8Array(q.buffer));
    }),
  }));
}
function unpackBuf(b) {
  if (!isObj(b)) return null;
  const sr = +(b.sampleRate ?? b.sr) || 44100,
    chs = Array.isArray(b.ch) && b.ch.length ? b.ch : [null],
    /* la durata dichiarata non può superare l'audio presente nel file */
    has = Math.max(
      ...chs.map(x =>
        x == null ? 0 : typeof x === 'string' ? Math.ceil((x.length * 0.75) / (b.encoding ? 2 : 4)) : Array.isArray(x) || ArrayBuffer.isView(x) ? x.length : 0,
      ),
    ),
    len = Math.max(1, Math.min(+(b.length ?? b.len) || 1, has || 1)),
    ab = ctx.createBuffer(chs.length, len, sr);
  chs.forEach((x, c) => {
    if (x == null || !(typeof x === 'string' || Array.isArray(x) || ArrayBuffer.isView(x))) return;
    let f;
    if (b.encoding === 'pcm16_b64') {
      const u = unb64(x);
      f = decPCM16(new Int16Array(u.buffer, 0, u.length >> 1), len);
    } else if (b.encoding === 'pcm16')
      f = decPCM16(ArrayBuffer.isView(x) ? x : Int16Array.from(x.slice(0, len), Number), len);
    else if (b.encoding)
      throw new Error('codifica audio sconosciuta «' + String(b.encoding).slice(0, 20) + '»');
    else if (typeof x === 'string') {
      const u = unb64(x);
      f = new Float32Array(u.buffer, 0, Math.min(len, u.length >> 2));
    } else f = x instanceof Float32Array ? x : new Float32Array(x);
    ab.copyToChannel(f.length > len ? f.subarray(0, len) : f, c);
    if (!b.encoding) {
      const d = ab.getChannelData(c);
      for (let i = 0; i < d.length; i++) if (!Number.isFinite(d[i])) d[i] = 0;
    }
  });
  return ab;
}
async function saveFile() {
  try {
    const { state, bufs } = snapState(),
      out = {
        format: 'prt-studio',
        version: 2,
        saved: new Date().toISOString(),
        state,
        buffers: packBufs(bufs, false),
      };
    const blob = new Blob([JSON.stringify(out)], { type: 'application/json' }),
      name = fname(PROJ.name) + '.prtstudio';
    status('Preparo il file del progetto (' + (blob.size / 1048576).toFixed(1) + ' MB)…');
    if (DL) await DL.save({ filename: name, data: blob });
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    PROJ.sig = projSig();
    PROJ.saved = new Date();
    autoDone();
    status('Progetto salvato nel file «' + name + '».', 'ok');
    wins.proj?.rebuild();
  } catch (e) {
    status(
      e?.code === 'declined'
        ? 'Salvataggio annullato.'
        : 'Salvataggio non riuscito: ' + (e?.message || e?.code || e),
      'err',
    );
  }
}
async function openFile(f) {
  if (!f) return;
  try {
    status('Apro «' + f.name + '»…');
    const j = JSON.parse(await f.text());
    if (j?.format !== 'prt-studio' || !j.state) throw new Error('non è un progetto PRT STUDIO');
    await ensure();
    const bufs = (j.buffers || []).map(unpackBuf);
    await loadProject(j.state, i => bufs[i] || null);
    PROJ.id = null;
    status(
      'Progetto «' + PROJ.name + '» aperto: ' + tracks.length + ' canali.' + lostMsg(),
      fileLost ? 'warn' : 'ok',
    );
  } catch (e) {
    status('Non riesco ad aprire il file: ' + fileErr(e), 'err');
  }
}
/* archivio nel browser (IndexedDB): se la vista non lo permette, resta il file */
let IDBP = null;
const idb = () =>
  IDBP ||
  (IDBP = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('prt-studio', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('meta', { keyPath: 'id' });
        d.createObjectStore('dati', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('bloccato'));
    } catch (e) {
      rej(e);
    }
  }));
const idbReq = r =>
  new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
let IDB_OK = null;
idb().then(
  () => {
    IDB_OK = true;
    wins.proj?.rebuild();
  },
  () => {
    IDB_OK = false;
    wins.proj?.rebuild();
  },
);
async function idbList() {
  const d = await idb();
  return (await idbReq(d.transaction('meta').objectStore('meta').getAll()))
    .filter(p => p.id !== AUTO_ID)
    .sort((a, b) => b.saved - a.saved);
}
async function saveBrowser() {
  try {
    const d = await idb(),
      { state, bufs } = snapState(),
      id = PROJ.id || 'p' + Date.now().toString(36),
      size = bufs.reduce((a, b) => a + b.length * b.numberOfChannels * 2, 0),
      saved = Date.now();
    const tx = d.transaction(['meta', 'dati'], 'readwrite');
    tx.objectStore('meta').put({ id, name: PROJ.name, saved, size, tracks: tracks.length });
    tx.objectStore('dati').put({ id, state, bufs: packBufs(bufs, true) });
    await new Promise((res, rej) => {
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error || new Error('spazio insufficiente'));
    });
    PROJ.id = id;
    PROJ.sig = projSig();
    PROJ.saved = new Date(saved);
    autoDone();
    status('Progetto «' + PROJ.name + '» salvato in questo browser.', 'ok');
    wins.proj?.rebuild();
  } catch (e) {
    status('Salvataggio nel browser non riuscito (' + (e?.message || e) + '): usa «Salva su file».', 'err');
  }
}
async function openBrowser(id) {
  try {
    await ensure();
    const d = await idb(),
      rec = await idbReq(d.transaction('dati').objectStore('dati').get(id));
    if (!rec) throw new Error('progetto non trovato');
    const bufs = (rec.bufs || []).map(unpackBuf);
    await loadProject(rec.state, i => bufs[i] || null);
    PROJ.id = id;
    PROJ.sig = projSig();
    status('Progetto «' + PROJ.name + '» aperto.' + lostMsg(), fileLost ? 'warn' : 'ok');
  } catch (e) {
    status('Non riesco ad aprire il progetto: ' + fileErr(e), 'err');
  }
}
async function delBrowser(id) {
  const d = await idb(),
    tx = d.transaction(['meta', 'dati'], 'readwrite');
  tx.objectStore('meta').delete(id);
  tx.objectStore('dati').delete(id);
  await new Promise(r => (tx.oncomplete = r));
  if (PROJ.id === id) PROJ.id = null;
  wins.proj?.rebuild();
}
/* salvataggio automatico: una copia di recupero nel browser (id «__auto»), separata dai salvataggi manuali.
   Non scrive mentre si registra o si suona; si sospende finché la copia trovata all'avvio non viene ripristinata o scartata. */
const AUTO_ID = '__auto',
  lsGet = (k, d) => {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : v;
    } catch (_) {
      return d;
    }
  },
  lsSet = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (_) {}
  };
const AUTO = {
  min: [0, 1, 2, 5, 10].includes(+lsGet('prt-auto-min', 2)) ? +lsGet('prt-auto-min', 2) : 2,
  sig: null,
  at: null,
  last: Date.now(),
  busy: false,
  found: null,
  detto: false,
  err: '',
};
const hhmm = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
function autoBadge() {
  const b = $('#autoS');
  if (!b) return;
  let t = '',
    k = '';
  if (IDB_OK === false || !AUTO.min) {
    t = IDB_OK === false ? '' : 'Auto spento';
  } else if (AUTO.found) {
    t = 'Salvataggio fermo';
    k = 'warn';
  } else if (AUTO.err) {
    t = 'Auto non riuscito';
    k = 'err';
  } else if (AUTO.busy) t = 'Salvo…';
  else if (AUTO.at) t = 'Auto ' + hhmm(AUTO.at);
  else t = 'Auto ogni ' + AUTO.min + ' min';
  b.textContent = t;
  b.className = 'autos' + (k ? ' ' + k : '');
  b.hidden = !t;
  b.title = AUTO.found
    ? (AUTO.min ? 'Il salvataggio automatico è fermo: ' : 'Il salvataggio automatico è spento: ') +
      "c'è una copia da recuperare. Clic per ripristinarla o scartarla."
    : AUTO.err
      ? 'Ultimo errore: ' + AUTO.err
      : 'Copia di recupero in questo browser' + (AUTO.at ? ', ultima alle ' + hhmm(AUTO.at) : '');
}
async function autoSave() {
  /* finché PROJ.sig è vuoto l'app si sta aprendo: salvare adesso lascerebbe una copia di un progetto vuoto */
  if (!IDB_OK || !AUTO.min || AUTO.busy || PROJ.sig == null) return false;
  if (recording || playing || (typeof BS !== 'undefined' && BS.on)) return false;
  AUTO.last = Date.now();
  if (AUTO.found) {
    if (!AUTO.detto && projDirty()) {
      AUTO.detto = true;
      status(
        'Queste modifiche non hanno una copia automatica: il salvataggio è fermo. Apri «Progetto» e scegli «Ripristina» o «Scarta», oppure salva a mano.',
        'warn',
      );
    }
    return false;
  }
  const sig = projSig();
  if (sig === PROJ.sig || sig === AUTO.sig) return false;
  AUTO.busy = true;
  autoBadge();
  try {
    const d = await idb(),
      { state, bufs } = snapState(),
      saved = Date.now(),
      size = bufs.reduce((a, b) => a + b.length * b.numberOfChannels * 2, 0);
    const tx = d.transaction(['meta', 'dati'], 'readwrite');
    tx.objectStore('meta').put({
      id: AUTO_ID,
      name: PROJ.name,
      pid: PROJ.id,
      saved,
      size,
      tracks: tracks.length,
    });
    tx.objectStore('dati').put({ id: AUTO_ID, state, bufs: packBufs(bufs, true) });
    await new Promise((res, rej) => {
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error || new Error('spazio insufficiente'));
    });
    AUTO.sig = sig;
    AUTO.at = saved;
    AUTO.err = '';
    return true;
  } catch (e) {
    AUTO.err = String(e?.message || e).slice(0, 80);
    status('Salvataggio automatico non riuscito (' + AUTO.err + '): salva a mano o su file.', 'err');
    return false;
  } finally {
    AUTO.busy = false;
    autoBadge();
    if (wins.proj?.isConnected && !wins.proj.contains(document.activeElement)) wins.proj.rebuild();
  }
}
/* dopo un salvataggio a mano la copia automatica non serve più, salvo quella trovata all'avvio:
   può essere un altro lavoro e la toglie solo chi la ripristina o la scarta */
const autoDone = () => (AUTO.found ? autoBadge() : autoClear());
async function autoClear() {
  AUTO.sig = null;
  AUTO.at = null;
  AUTO.err = '';
  AUTO.found = null;
  autoBadge();
  if (!IDB_OK) return;
  try {
    const d = await idb(),
      tx = d.transaction(['meta', 'dati'], 'readwrite');
    tx.objectStore('meta').delete(AUTO_ID);
    tx.objectStore('dati').delete(AUTO_ID);
    await new Promise(r => {
      tx.oncomplete = r;
      tx.onerror = r;
    });
  } catch (_) {}
}
async function autoRestore() {
  try {
    await ensure();
    const d = await idb(),
      rec = await idbReq(d.transaction('dati').objectStore('dati').get(AUTO_ID)),
      meta = AUTO.found || {};
    if (!rec) throw new Error('copia non trovata');
    const bufs = (rec.bufs || []).map(unpackBuf);
    await loadProject(rec.state, i => bufs[i] || null);
    PROJ.id = meta.pid || null;
    PROJ.sig = 'recuperato';
    PROJ.saved = null;
    AUTO.found = null;
    AUTO.sig = projSig();
    AUTO.at = meta.saved || null;
    autoBadge();
    status(
      'Recuperato «' +
        PROJ.name +
        '» dalla copia automatica' +
        (meta.saved ? ' delle ' + hhmm(meta.saved) : '') +
        '. Salvalo per tenerlo.' +
        lostMsg(),
      fileLost ? 'warn' : 'ok',
    );
    wins.proj?.rebuild();
  } catch (e) {
    status('Non riesco a recuperare la copia: ' + fileErr(e), 'err');
  }
}
function autoSection() {
  const S = el('div', 'sec');
  S.append(el('h3', null, 'Salvataggio automatico'));
  if (IDB_OK === false) {
    S.append(
      el(
        'p',
        'note',
        'Questa vista non permette di salvare nel browser, quindi niente copia automatica: salva su file.',
      ),
    );
    return S;
  }
  if (AUTO.found) {
    const f = AUTO.found,
      box = el('div', 'pit cur'),
      info = el('div');
    info.append(
      el('b', null, 'Copia di recupero: «' + f.name + '»'),
      el(
        'span',
        null,
        new Date(f.saved).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) +
          ' · ' +
          f.tracks +
          ' canali · ' +
          (f.size / 1048576).toFixed(1) +
          ' MB audio',
      ),
    );
    const r = guardBtn('Ripristina', 'acc', autoRestore, projDirty),
      x = el('button', 'del', 'Scarta');
    let arm = false;
    x.onclick = () => {
      if (!arm) {
        arm = true;
        x.textContent = 'Conferma';
        x.classList.add('arm');
        setTimeout(() => {
          arm = false;
          x.textContent = 'Scarta';
          x.classList.remove('arm');
        }, 4000);
        return;
      }
      autoClear().then(() => {
        status('Copia automatica scartata.', 'ok');
        wins.proj?.rebuild();
      });
    };
    box.append(info, r, x);
    if (AUTO.min)
      S.append(
        el(
          'p',
          'note warn',
          'Il salvataggio automatico è fermo: quello che fai adesso non ha una copia. Riparte appena scegli «Ripristina» o «Scarta».',
        ),
      );
    S.append(
      box,
      el(
        'p',
        'note',
        "Trovata all'avvio: era il lavoro aperto l'ultima volta, non salvato a mano. «Ripristina» lo apre al posto del progetto attuale, «Scarta» lo elimina.",
      ),
    );
  }
  const sel = el('select');
  sel.setAttribute('aria-label', 'Intervallo del salvataggio automatico');
  [
    [0, 'Spento'],
    [1, 'Ogni minuto'],
    [2, 'Ogni 2 minuti'],
    [5, 'Ogni 5 minuti'],
    [10, 'Ogni 10 minuti'],
  ].forEach(([v, l]) => sel.add(new Option(l, v)));
  sel.value = AUTO.min;
  sel.onchange = () => {
    AUTO.min = +sel.value;
    lsSet('prt-auto-min', AUTO.min);
    AUTO.last = Date.now();
    autoBadge();
    wins.proj?.rebuild();
  };
  S.append(
    row(el('span', 'plab', 'Intervallo'), sel),
    el(
      'p',
      'note',
      !AUTO.min
        ? 'Spento: salvi solo tu, a mano o su file.'
        : (AUTO.found ? 'Quando riparte, ogni ' : 'Ogni ') +
            (AUTO.min === 1 ? 'minuto' : AUTO.min + ' minuti') +
            ' tiene una copia di recupero in questo browser, solo se ci sono modifiche e mai mentre registri o suoni. Non sostituisce i tuoi salvataggi: quando salvi a mano la copia viene tolta.' +
            (AUTO.at ? ' Ultima copia: ' + hhmm(AUTO.at) + '.' : ''),
    ),
  );
  return S;
}
setInterval(() => {
  if (AUTO.min && Date.now() - AUTO.last >= AUTO.min * 60000) autoSave();
}, 10000);
addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && AUTO.min) autoSave();
});
addEventListener('beforeunload', e => {
  if (recBusy() || (projDirty() && !(AUTO.sig && AUTO.sig === projSig()))) {
    e.preventDefault();
    e.returnValue = '';
  }
});
idb().then(
  async d => {
    const m = await idbReq(d.transaction('meta').objectStore('meta').get(AUTO_ID));
    if (m) {
      AUTO.found = m;
      status(
        (AUTO.min ? "Salvataggio automatico fermo: c'è una copia di «" : "C'è una copia automatica di «") +
          m.name +
          '» del ' +
          new Date(m.saved).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) +
          '. Apri «Progetto» e scegli «Ripristina» o «Scarta».',
        'warn',
      );
      setTimeout(() => {
        if (PROJ.sig == null) PROJ.sig = projSig();
      }, 2800);
    }
    autoBadge();
  },
  () => autoBadge(),
);
/* pulsante che chiede conferma se ci sono modifiche non salvate */
function guardBtn(label, cls, fn, needs) {
  const b = el('button', cls, label);
  let armed = false,
    tm = 0;
  b.onclick = async () => {
    if (needs() && !armed) {
      armed = true;
      b.textContent = 'Conferma: perdi le modifiche';
      b.classList.add('arm');
      tm = setTimeout(() => {
        armed = false;
        b.textContent = label;
        b.classList.remove('arm');
      }, 5000);
      return;
    }
    clearTimeout(tm);
    armed = false;
    await fn();
  };
  return b;
}
function openProj() {
  shell('proj', {
    n: 'Progetti',
    sk: 'ai',
    w: 560,
    title: 'Progetti',
    body: () => {
      const root = el('div', 'ai'),
        dirty = projDirty();
      const nm = el('input', 'pin');
      nm.type = 'text';
      nm.value = PROJ.name;
      nm.maxLength = 60;
      nm.setAttribute('aria-label', 'Nome del progetto');
      nm.oninput = () => {
        PROJ.name = nm.value.trim() || 'Senza titolo';
        projTitle();
      };
      root.append(
        nameRow('Progetti', 'Crea, apri e salva i tuoi lavori'),
        row(el('span', 'plab', 'Nome'), nm),
        el(
          'p',
          'note',
          (dirty ? 'Modifiche non salvate. ' : 'Nessuna modifica da salvare. ') +
            (PROJ.saved
              ? 'Ultimo salvataggio: ' +
                PROJ.saved.toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) +
                '.'
              : ''),
        ),
      );
      const N = el('div', 'sec');
      N.append(
        el('h3', null, 'Nuovo progetto'),
        row(
          guardBtn('Vuoto', 'acc', () => newProject('vuoto'), projDirty),
          guardBtn('Voce + beat', null, () => newProject('beat'), projDirty),
          guardBtn('Esempio', null, () => newProject('esempio'), projDirty),
        ),
        el(
          'p',
          'note',
          '«Vuoto» parte con «Canale 1» pronto per registrare; «Voce + beat» aggiunge le tracce di AI Beat; «Esempio» ricarica il brano dimostrativo.',
        ),
      );
      const Fs = el('div', 'sec'),
        fi = el('input');
      fi.type = 'file';
      fi.accept = '.prtstudio,.json,application/json';
      fi.className = 'hide';
      fi.onchange = () => {
        const f = fi.files[0];
        fi.value = '';
        if (f) openFile(f);
      };
      const sv = el('button', 'acc', 'Salva su file');
      sv.onclick = saveFile;
      const op = guardBtn('Apri file…', null, () => fi.click(), projDirty);
      Fs.append(
        el('h3', null, 'File (.prtstudio)'),
        row(sv, op, fi),
        el(
          'p',
          'note',
          "Il file contiene tutto: canali, plugin, regioni MIDI, beat e audio registrato in qualità piena.",
        ),
      );
      const Bw = el('div', 'sec');
      Bw.append(el('h3', null, 'In questo browser'));
      if (IDB_OK === false)
        Bw.append(el('p', 'note', 'Questa vista non permette di salvare nel browser: usa «Salva su file».'));
      else if (IDB_OK === null) Bw.append(el('p', 'note', 'Controllo lo spazio del browser…'));
      else {
        const sb = el('button', 'acc', PROJ.id ? 'Salva (aggiorna)' : 'Salva nel browser');
        sb.onclick = saveBrowser;
        Bw.append(row(sb, el('span', 'note', 'Scorciatoia: ⌘S / Ctrl+S')));
        const ul = el('div', 'plist');
        Bw.append(ul);
        idbList()
          .then(L => {
            if (!L.length) {
              ul.append(el('p', 'note', 'Nessun progetto salvato qui.'));
              return;
            }
            L.forEach(p => {
              const r = el('div', 'pit' + (p.id === PROJ.id ? ' cur' : '')),
                info = el('div');
              info.append(
                el('b', null, p.name),
                el(
                  'span',
                  null,
                  new Date(p.saved).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) +
                    ' · ' +
                    p.tracks +
                    ' canali · ' +
                    (p.size / 1048576).toFixed(1) +
                    ' MB audio',
                ),
              );
              const o = guardBtn('Apri', null, () => openBrowser(p.id), projDirty);
              const x = el('button', 'del', 'Elimina');
              let arm = false;
              x.onclick = () => {
                if (!arm) {
                  arm = true;
                  x.textContent = 'Conferma';
                  x.classList.add('arm');
                  setTimeout(() => {
                    arm = false;
                    x.textContent = 'Elimina';
                    x.classList.remove('arm');
                  }, 4000);
                  return;
                }
                delBrowser(p.id);
              };
              r.append(info, o, x);
              ul.append(r);
            });
          })
          .catch(() => ul.append(el('p', 'note', 'Elenco non disponibile.')));
      }
      if (AUTO.found) root.append(autoSection(), N, Fs, Bw);
      else root.append(N, Fs, Bw, autoSection());
      return [root];
    },
  });
}
{
  const atb = document.querySelector('.atb'),
    pb = el('button', 'projb', 'Progetto: ' + PROJ.name);
  pb.id = 'projB';
  pb.title = 'Nuovo, apri e salva progetti';
  pb.onclick = () => {
    if (wins.proj?.isConnected) wins.proj.remove();
    else openProj();
  };
  const ab = el('button', 'autos');
  ab.id = 'autoS';
  ab.type = 'button';
  ab.onclick = () => {
    if (!wins.proj?.isConnected) openProj();
  };
  atb.prepend(pb);
  pb.after(ab);
  projTitle();
  autoBadge();
  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (IDB_OK) saveBrowser();
      else saveFile();
    }
  });
  setTimeout(() => {
    PROJ.sig = projSig();
  }, 2500);
}

/* ---------- wiring ---------- */
tracks.push(emptyTrack());
$('#play').onclick = play;
$('#stop').onclick = stop;
$('#rec').onclick = record;
$('#rew').onclick = () => seek(C.on ? C.a : 0);
$('#cyc').onclick = () => {
  C.on = !C.on;
  if (C.b <= C.a) {
    C.a = 0;
    C.b = beat() * 16;
  }
  $('#cyc').classList.toggle('on', C.on);
  draw();
};
$('#metro').onclick = e => {
  metro = !metro;
  e.currentTarget.classList.toggle('on', metro);
  if (playing) nextBeat = Math.ceil(now() / beat()) * beat();
};
$('#mon').onclick = async e => {
  const bt = e.currentTarget;
  autoMon = false;
  mon = !mon;
  monOff = !mon;
  try {
    localStorage.setItem('prt-mon-off', monOff ? '1' : '0');
  } catch (_) {}
  bt.classList.toggle('on', mon);
  if (mon && !stream && !(await openInput())) {
    mon = false;
    bt.classList.remove('on');
    return;
  }
  if (ctx) wireInput();
  if (mon)
    status(
      'Ascolto attivo (latenza ~' +
        Math.round(recLat() * 1000) +
        ' ms): usa le cuffie per evitare fischi. Si spegne da solo se rileva un ritorno.',
      'ok',
    );
};
$('#mic').onclick = openInput;
$('#monVol').oninput = e => setMonVol(e.target.value);
$('#monVol').ondblclick = () => setMonVol(1);
setMonVol(monVol);
$('#inDev').onchange = () => stream && openInput();
if (['L', 'R', 'st'].includes(lsGet('prt-inch', ''))) $('#inCh').value = lsGet('prt-inch', '');
$('#inCh').onchange = e => setInCh(e.target.value);
$('#outDev').onchange = () => (ctx ? setOut() : 0);
$('#outCh').onchange = e => setOutCh(e.target.value);
$('#impB').onclick = () => $('#imp').click();
$('#imp').onchange = e => {
  importFiles([...e.target.files]);
  e.target.value = '';
};
$('#exp').onclick = () => exportMix('wav');
$('#expM').onclick = () => exportMix('mp3');
/* tempo cambiato dall'utente: pezzi, note, ciclo e automazione restano sulle stesse battute.
   L'audio cambia posto ma non durata. Aprendo un progetto o annullando non si sposta niente */
let bpmWas = +$('#bpm').value || 96;
function tempoFollow(k) {
  const was = playing,
    p = now() * k,
    seenCo = new Set();
  if (was) stop();
  tracks.forEach(t => {
    t.regions.forEach(r => {
      r.start *= k;
      if (!r.notes) return;
      const coOk = r.co && r.cs === nsig(r.notes);
      r.len *= k;
      r.notes.forEach(x => {
        x.t *= k;
        x.d *= k;
      });
      if (r.co && !seenCo.has(r.co)) {
        seenCo.add(r.co);
        r.co.forEach(x => {
          x.t *= k;
          x.d *= k;
        });
      }
      if (coOk) r.cs = nsig(r.notes);
    });
    Object.values(t.auto || {}).forEach(P => Array.isArray(P) && P.forEach(x => (x.t *= k)));
  });
  C.a *= k;
  C.b *= k;
  pos = p;
  if (was) play();
}
$('#bpm').onchange = ev => {
  const f = $('#bpm');
  if (ev) {
    if (recBusy()) {
      f.value = bpmWas;
      status('Ferma la registrazione prima di cambiare il tempo.', 'err');
      return;
    }
    f.value = clamp(+f.value || bpmWas, 40, 240);
    if (+f.value !== bpmWas) tempoFollow(bpmWas / +f.value);
  }
  bpmWas = +f.value || 96;
  applyDly(E);
  draw();
  renderInsp();
  if (E) {
    tracks.forEach((_, i) => wireFx(E, i));
    wireM(E);
  }
};
$('#zoom').oninput = e => setZoom(e.target.value);
/* «chiuso»: trascinato fino in fondo. Del mixer resta la riga del titolo, del pannello laterale niente;
   il pulsante in alto li riapre alla misura di prima (LAY.apri, nel blocco del layout) */
const LAY = {
  aperto: p => !p.classList.contains('hide') && !p.classList.contains('chiuso'),
  pulsanti() {
    const i = $('#insp');
    $('#vIns').classList.toggle('on', innerWidth <= 1000 ? i.classList.contains('force') : LAY.aperto(i));
    $('#vMix').classList.toggle('on', LAY.aperto($('#mixp')));
  },
  scambia(p, k) {
    const era = LAY.aperto(p);
    p.classList.toggle('hide', era);
    if (!era) LAY.apri(k);
  },
};
$('#vIns').onclick = () => {
  const i = $('#insp');
  if (innerWidth <= 1000) i.classList.toggle('force');
  else LAY.scambia(i, 'ins');
  LAY.pulsanti();
  draw();
  cullAll();
};
$('#vMix').onclick = () => {
  LAY.scambia($('#mixp'), 'mix');
  LAY.pulsanti();
  draw();
  cullAll();
};
/* zitto: senza aprire la finestra dello strumento */
const addTrack = (k, zitto) => {
  const t = newTrack(
    k ? INST[k].n + ' ' + (tracks.filter(x => x.inst?.k === k).length + 1) : nomeCanale(),
  );
  if (k) t.inst = { k, ...JSON.parse(JSON.stringify(INST[k].def())) };
  tracks.push(t);
  if (E) {
    addChain(E, t);
    wireFx(E, tracks.length - 1);
  }
  sel = tracks.length - 1;
  selR = null;
  renderAll();
  if (k && !zitto) openInst(sel);
};
$('#addT').onclick = ev =>
  popMenu(ev.currentTarget, [
    [
      '',
      [
        ['Libreria suoni…', 'bassi, 808, pad, lead, cori e batterie pronti da ascoltare', openLib],
        [
          'Scarica suoni…',
          'pianoforti, chitarre, archi, fiati, cori: ' + SPACKS.length + ' strumenti campionati',
          openStore,
        ],
      ],
    ],
    [
      'Nuova traccia',
      [
        ['Audio', 'voce, chitarra, file audio', () => addTrack(null)],
        ...['leviatano', ...Object.keys(INST).filter(k => k !== 'leviatano')].map(k => [
          INST[k].n,
          INST[k].s,
          () => addTrack(k),
        ]),
      ],
    ],
  ]);
$('#midiB').onclick = midiInit;
$('#arr').addEventListener('dragover', e => e.preventDefault());
$('#arr').addEventListener('drop', e => {
  e.preventDefault();
  importFiles([...e.dataTransfer.files]);
});
document.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  if (k in KMAP) kbKey(k, false);
});
document.addEventListener('keydown', e => {
  if (e.target.closest('input,select,textarea,.dial,.ft') || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (kbdOn && e.code !== 'Space' && e.key !== 'Escape') {
    if (k in KMAP) {
      e.preventDefault();
      if (!e.repeat) kbKey(k, true);
      return;
    }
    if (k === 'z' || k === 'x') {
      kbOct(k === 'z' ? -1 : 1);
      return;
    }
    if (k.length === 1) return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    playing ? stop() : play();
  } else if (k === 'r') record();
  else if (k === 'c') $('#cyc').click();
  else if (k === 'k') $('#metro').click();
  else if (k === 'x') $('#vMix').click();
  else if (k === 'i') $('#vIns').click();
  else if (k === 'a') autoToggle();
  else if (e.key === 'Home' || e.key === 'Enter') seek(C.on ? C.a : 0);
  else if (e.key === 'Escape') {
    const top = [...document.querySelectorAll('.pw')].sort((a, b) => b.style.zIndex - a.style.zIndex)[0];
    top?.remove();
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && selR) regDel();
  else if (k === 's') regSplit();
  else if (k === 'd') regDup();
});
addEventListener('keydown', e => {
  if (e.key === 'Escape') closeMenu();
});
if (innerWidth <= 1000) $('#vIns').classList.remove('on');
if (innerWidth <= 760) {
  $('#mixp').classList.add('hide');
  $('#vMix').classList.remove('on');
}
const inMet = { c: $('#inMeter'), an: () => (inAn ? [inAn] : null) },
  scrivi = (e, t) => e.textContent !== t && (e.textContent = t);
let giro = false;
(function loop() {
  if (playing) {
    /* registrazione e automazione cambiano mentre suona; il resto si ridisegna solo per sicurezza, una volta al secondo */
    performance.now() - drawAt > (recording || AUT.on ? 60 : 1000) ? draw() : drawHead();
    const s = lanes.scrollLeft,
      x = now() * pps;
    if (!followOff && (x > s + lanes.clientWidth * 0.85 || x < s)) {
      lanes.scrollLeft = x - lanes.clientWidth * 0.15;
      autoSL = lanes.scrollLeft;
    }
  }
  const t = Math.max(0, now()),
    b = beat(),
    q = t / b;
  scrivi(
    $('#tBar'),
    Math.floor(q / 4) + 1 + ' . ' + ((Math.floor(q) % 4) + 1) + ' . ' + ((Math.floor(q * 4) % 4) + 1),
  );
  scrivi(
    $('#tClk'),
    String(Math.floor(t / 3600)).padStart(2, '0') +
      ':' +
      String(Math.floor(t / 60) % 60).padStart(2, '0') +
      ':' +
      (t % 60).toFixed(1).padStart(4, '0'),
  );
  /* con molte tracce i misuratori si aggiornano un fotogramma sì e uno no: 30 volte al secondo bastano */
  giro = !giro;
  if (giro || meters.length < 24) meters = meters.filter(drawMeter);
  drawMeter(inMet);
  liveDraw = liveDraw.filter(c => c.isConnected);
  if (E) {
    tickAll(E);
    liveDraw.forEach(c => c.live());
  }
  requestAnimationFrame(loop);
})();
renderAll();
/* ---------- Layout modificabile: inspector, intestazioni, altezza tracce, mixer, larghezza canali (salvato nel browser) ---------- */
{
  const DEF = { ins: 236, hd: 232, mix: 0, th: 64, st: 96 };
  let L = { ...DEF };
  try {
    Object.assign(L, JSON.parse(localStorage.getItem('prt-layout') || '{}'));
  } catch (_) {}
  const R = document.documentElement.style,
    clampL = () => {
      L.ins = clamp(L.ins, 170, 520);
      L.hd = clamp(L.hd, 120, 480);
      L.th = clamp(L.th, 34, 180);
      L.st = clamp(L.st, 72, 170);
      if (L.mix) L.mix = clamp(L.mix, 110, Math.max(160, innerHeight - 160));
    };
  const apply = (save = true) => {
    clampL();
    R.setProperty('--insw', L.ins + 'px');
    R.setProperty('--hdw', L.hd + 'px');
    R.setProperty('--th', L.th + 'px');
    R.setProperty('--stw', L.st + 'px');
    if (L.mix) R.setProperty('--mixh', L.mix + 'px');
    else R.removeProperty('--mixh');
    $('#insp').classList.toggle('chiuso', !!L.insC);
    $('#mixp').classList.toggle('chiuso', !!L.mixC);
    LAY.pulsanti();
    TH = L.th;
    $('#layTh').value = L.th;
    $('#laySt').value = L.st;
    if (save)
      try {
        localStorage.setItem('prt-layout', JSON.stringify(L));
      } catch (_) {}
    try {
      draw();
      cullAll();
    } catch (_) {}
  };
  LAY.apri = k => {
    L[k + 'C'] = false;
    apply();
  };
  /* sotto la soglia si chiude; la misura di partenza resta, così riaprendo torna quella */
  const misura = (k, v, soglia, prima) => {
    L[k + 'C'] = v < soglia;
    L[k] = v < soglia ? prima : v;
  };
  const drag = (h, cur, set, key) => {
    h.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault();
      e.stopPropagation();
      const x0 = e.clientX,
        y0 = e.clientY,
        v0 = cur(),
        prima = L[key];
      h.setPointerCapture(e.pointerId);
      h.classList.add('drag');
      document.body.classList.add('resz');
      document.body.style.cursor = getComputedStyle(h).cursor;
      const mv = ev => {
          set(v0, ev.clientX - x0, ev.clientY - y0, prima);
          apply(false);
        },
        up = () => {
          h.removeEventListener('pointermove', mv);
          h.removeEventListener('pointerup', up);
          h.removeEventListener('pointercancel', up);
          h.classList.remove('drag');
          document.body.classList.remove('resz');
          document.body.style.cursor = '';
          apply();
        };
      h.addEventListener('pointermove', mv);
      h.addEventListener('pointerup', up);
      h.addEventListener('pointercancel', up);
    });
    h.addEventListener('dblclick', e => {
      e.stopPropagation();
      L[key] = DEF[key];
      L[key + 'C'] = false;
      apply();
    });
    h.addEventListener('click', e => e.stopPropagation());
  };
  drag(
    $('#splIns'),
    () => $('#insp').offsetWidth,
    (v, dx, dy, prima) => misura('ins', v + dx, 120, prima),
    'ins',
  );
  drag(
    $('#splHd'),
    () => $('.heads').offsetWidth,
    (v, dx) => (L.hd = v + dx),
    'hd',
  );
  drag(
    $('#splMix'),
    () => $('#mixp').offsetHeight,
    (v, dx, dy, prima) => misura('mix', v - dy, 90, prima),
    'mix',
  );
  $('#heads').addEventListener(
    'pointerdown',
    e => {
      const sp = e.target.closest('.thsp');
      if (!sp || e.button) return;
      e.preventDefault();
      e.stopPropagation();
      const y0 = e.clientY,
        v0 = L.th;
      sp.setPointerCapture(e.pointerId);
      sp.classList.add('drag');
      document.body.classList.add('resz');
      document.body.style.cursor = 'row-resize';
      const mv = ev => {
          L.th = v0 + (ev.clientY - y0);
          apply(false);
        },
        up = () => {
          sp.removeEventListener('pointermove', mv);
          sp.removeEventListener('pointerup', up);
          sp.removeEventListener('pointercancel', up);
          sp.classList.remove('drag');
          document.body.classList.remove('resz');
          document.body.style.cursor = '';
          apply();
        };
      sp.addEventListener('pointermove', mv);
      sp.addEventListener('pointerup', up);
      sp.addEventListener('pointercancel', up);
    },
    true,
  );
  $('#heads').addEventListener(
    'dblclick',
    e => {
      if (e.target.closest('.thsp')) {
        e.stopPropagation();
        L.th = DEF.th;
        apply();
      }
    },
    true,
  );
  $('#heads').addEventListener(
    'click',
    e => {
      if (e.target.closest('.thsp')) e.stopPropagation();
    },
    true,
  );
  $('#layTh').oninput = e => {
    L.th = +e.target.value;
    apply();
  };
  $('#laySt').oninput = e => {
    L.st = +e.target.value;
    apply();
  };
  $('#layRst').onclick = () => {
    L = { ...DEF };
    apply();
    status('Layout riportato alle dimensioni iniziali.', 'ok');
  };
  addEventListener('resize', () => {
    if (L.mix && L.mix > innerHeight - 160) apply(false);
  });
  apply(false);
}

/* ---------- Automazione dei parametri ---------- */
const APAR = {
  vol: {
    l: 'Volume',
    min: 0,
    max: 1,
    get: t => t.vol,
    f: v => fdb(pos2db(v)) + ' dB',
    nd: n => n.vol.gain,
    map: (v, on) => (on ? pg(v) : 0),
  },
  pan: {
    l: 'Pan',
    min: -1,
    max: 1,
    get: t => t.pan,
    f: v => (Math.abs(v) < 0.01 ? 'C' : (v < 0 ? 'L ' : 'R ') + Math.round(Math.abs(v) * 100)),
    nd: n => n.pan.pan,
    map: v => v,
  },
  rev: {
    l: 'Mandata riverbero',
    min: 0,
    max: 1,
    get: t => t.rev,
    f: v => Math.round(v * 100) + '%',
    nd: n => n.rs.gain,
    map: v => v,
  },
  dly: {
    l: 'Mandata delay',
    min: 0,
    max: 1,
    get: t => t.dly,
    f: v => Math.round(v * 100) + '%',
    nd: n => n.ds.gain,
    map: v => v,
  },
  hp: {
    l: 'Filtro passa-alto',
    min: 20,
    max: 2000,
    log: 1,
    get: t => t.eq.hp,
    f: v => Math.round(v) + ' Hz',
    nd: n => n.hp.frequency,
    map: v => v,
  },
};
Object.setPrototypeOf(APAR, null);
/* le quattro macro di Leviathan: solo sulle tracce che lo usano */
[0, 1, 2, 3].forEach(
  i =>
    (APAR['mac' + (i + 1)] = {
      l: 'Macro ' + (i + 1),
      min: 0,
      max: 1,
      ok: t => t.inst?.k === 'leviatano',
      get: t => t.inst?.mac?.[i] ?? 0,
      f: v => Math.round(v * 100) + '%',
      nd: n => n.inst?.mac?.[i]?.offset,
      map: v => v,
    }),
);
const aOk = (t, k) => !!APAR[k] && (!APAR[k].ok || APAR[k].ok(t)),
  aNome = (t, k) => (/^mac/.test(k) && t.inst?.macN?.[k[3] - 1]) || APAR[k].l;
const aN = (k, v) => {
  const p = APAR[k];
  return clamp(
    p.log ? Math.log(Math.max(p.min, v) / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min),
  );
};
const aV = (k, n) => {
  const p = APAR[k];
  n = clamp(n);
  return p.log ? p.min * Math.pow(p.max / p.min, n) : p.min + n * (p.max - p.min);
};
const aPts = (t, k) => t?.auto?.[k] || [];
const isA = (t, k) => aPts(t, k).length > 0 && aOk(t, k);
const hasAuto = t => Object.keys(APAR).some(k => isA(t, k));
const trOn = t => {
  const solo = tracks.some(x => x.solo);
  return !t.mute && (!solo || t.solo);
};
function autoN(t, k, x) {
  const P = aPts(t, k);
  if (!P.length) return aN(k, APAR[k].get(t));
  if (x <= P[0].t) return P[0].n;
  for (let i = 1; i < P.length; i++)
    if (x < P[i].t) {
      const a = P[i - 1],
        b = P[i],
        f = (x - a.t) / Math.max(1e-9, b.t - a.t);
      return a.n + (b.n - a.n) * f;
    }
  return P[P.length - 1].n;
}
const autoVal = (t, k, x) => aV(k, autoN(t, k, x));
function autoStep(e, a, b, T, init) {
  if (!e) return;
  const st = 0.02;
  tracks.forEach((t, i) => {
    const n = e.tr[i];
    if (!n || !t.auto) return;
    const on = trOn(t);
    Object.keys(APAR).forEach(k => {
      if (!isA(t, k)) return;
      const P = APAR[k],
        p = P.nd(n),
        v = x => P.map(autoVal(t, k, x), on);
      if (!p) return;
      if (init) {
        p.cancelScheduledValues(0);
        p.setValueAtTime(v(a), Math.max(0, T(a)));
      }
      for (let x = (Math.floor(a / st + 1e-9) + 1) * st; x <= b + 1e-9; x += st)
        p.linearRampToValueAtTime(v(x), Math.max(0, T(x)));
    });
  });
}
function autoFix(e, i) {
  const t = tracks[i],
    n = e?.tr?.[i];
  if (!n || !t?.auto) return;
  const on = trOn(t),
    live = e === E,
    tn = e.ac.currentTime;
  Object.keys(APAR).forEach(k => {
    if (!isA(t, k)) return;
    const P = APAR[k],
      p = P.nd(n);
    if (!p) return;
    p.cancelScheduledValues(live && playing ? tn : 0);
    p.setValueAtTime(P.map(autoVal(t, k, live ? now() : 0), on), tn);
  });
}
function autoIdle() {
  if (E) tracks.forEach((_, i) => autoFix(E, i));
}
function autoSanitize(n) {
  if (n.av && !aOk(n, n.av)) n.av = 'vol';
  if (!n.auto || typeof n.auto !== 'object') {
    delete n.auto;
    return;
  }
  Object.keys(n.auto).forEach(k => {
    if (!APAR[k] || !Array.isArray(n.auto[k])) {
      delete n.auto[k];
      return;
    }
    n.auto[k] = n.auto[k]
      .filter(p => p && isFinite(p.t) && isFinite(p.n))
      .map(p => ({ t: Math.max(0, +p.t), n: clamp(+p.n) }))
      .sort((a, b) => a.t - b.t);
    if (!n.auto[k].length) delete n.auto[k];
  });
}
/* tolta: è sparita una curva intera, quindi il comando torna al valore della manopola */
function autoChanged(ti, tolta) {
  const n = E?.tr[ti];
  if (n && tracks[ti]) {
    if (tolta) {
      Object.keys(APAR).forEach(k => !isA(tracks[ti], k) && APAR[k].nd(n)?.cancelScheduledValues(ctx.currentTime));
      applyTrack(E, ti);
      n.inst?.set(tracks[ti].inst);
    } else autoFix(E, ti);
  }
  draw();
}
function autoToggle(v) {
  AUT.on = v == null ? !AUT.on : !!v;
  $('#autB')?.classList.toggle('on', AUT.on);
  renderHeads();
  refresh();
  draw();
  if (v == null)
    status(
      AUT.on
        ? "Automazione visibile: scegli il parametro nell'intestazione della traccia, clic sulla corsia per aggiungere punti, trascina per spostarli, clic destro o Alt+clic per eliminarli (Maiusc: senza griglia)."
        : 'Automazione nascosta: le curve restano attive in riproduzione.',
      'ok',
    );
}
function autoSel(t) {
  const s = el('select', 'ap');
  s.setAttribute('aria-label', 'Parametro di automazione');
  s.title = 'Parametro di automazione mostrato sulla corsia';
  Object.keys(APAR).forEach(k => aOk(t, k) && s.add(new Option(aNome(t, k) + (isA(t, k) ? ' ●' : ''), k)));
  s.value = t.av || 'vol';
  s.onpointerdown = e => e.stopPropagation();
  s.onclick = e => e.stopPropagation();
  s.onchange = () => {
    t.av = s.value;
    draw();
  };
  return s;
}
function autoDraw(W, sl) {
  tracks.forEach((t, i) => {
    const k = t.av || 'vol',
      y0 = RH + i * TH,
      yt = y0 + 7,
      yb = y0 + TH - 8,
      Y = n => yb - (yb - yt) * n,
      P = aPts(t, k);
    cx.fillStyle = '#0d0d0fa8';
    cx.fillRect(0, y0, W, TH - 1);
    cx.lineWidth = 1.5;
    cx.strokeStyle = P.length ? '#f2c94c' : '#f2c94c88';
    cx.beginPath();
    if (!P.length) {
      const y = Y(aN(k, APAR[k].get(t)));
      cx.setLineDash([4, 4]);
      cx.moveTo(0, y);
      cx.lineTo(W, y);
      cx.stroke();
      cx.setLineDash([]);
    } else {
      cx.moveTo(0, Y(P[0].n));
      P.forEach(p => cx.lineTo(p.t * pps - sl, Y(p.n)));
      cx.lineTo(W, Y(P[P.length - 1].n));
      cx.stroke();
      cx.fillStyle = '#f2c94c';
      P.forEach(p => {
        const x = p.t * pps - sl;
        if (x < -8 || x > W + 8) return;
        cx.beginPath();
        cx.arc(x, Y(p.n), p === AUT.hot ? 5 : 3.5, 0, 7);
        cx.fill();
      });
    }
    cx.lineWidth = 1;
    cx.font = '600 10.5px Inter,sans-serif';
    cx.fillStyle = '#f2c94c';
    cx.fillText(aNome(t, k) + (P.length ? '' : ' · clic per aggiungere un punto'), 6, y0 + TH - 12);
  });
}
function autoDown(ev, ti, x, y) {
  const t = tracks[ti],
    k = t.av || 'vol',
    sl = lanes.scrollLeft,
    y0 = RH + ti * TH,
    yt = y0 + 7,
    yb = y0 + TH - 8,
    nOf = yy => clamp((yb - yy) / (yb - yt));
  if (sel !== ti) {
    sel = ti;
    selR = null;
    renderAll();
  }
  const P = aPts(t, k);
  let hit = null,
    bd = 9;
  P.forEach(p => {
    const d = Math.hypot(p.t * pps - sl - x, yb - (yb - yt) * p.n - y);
    if (d < bd) {
      bd = d;
      hit = p;
    }
  });
  if (ev.button === 2 || ev.altKey) {
    ev.preventDefault();
    if (hit) {
      P.splice(P.indexOf(hit), 1);
      if (!P.length) delete t.auto[k];
      autoChanged(ti, !P.length);
    }
    return;
  }
  if (ev.button) return;
  if (!hit) {
    if (!t.auto) t.auto = {};
    if (!t.auto[k]) t.auto[k] = [];
    const A = t.auto[k],
      tt = Math.max(0, snapT((x + sl) / pps, ev.shiftKey));
    if (!A.length && tt > 0) A.push({ t: 0, n: aN(k, APAR[k].get(t)) });
    hit = { t: tt, n: nOf(y) };
    A.push(hit);
    A.sort((a, b) => a.t - b.t);
  }
  AUT.hot = hit;
  drag = { auto: { t, ti, k, p: hit, nOf } };
  cv.setPointerCapture(ev.pointerId);
  showTip(ev, aNome(t, k) + ' ' + APAR[k].f(aV(k, hit.n)));
  autoChanged(ti);
}
function autoMove(ev, r0) {
  const A = drag.auto;
  A.p.t = Math.max(0, snapT((ev.clientX - r0.left + lanes.scrollLeft) / pps, ev.shiftKey));
  A.p.n = A.nOf(ev.clientY - r0.top);
  aPts(A.t, A.k).sort((a, b) => a.t - b.t);
  showTip(ev, aNome(A.t, A.k) + ' ' + APAR[A.k].f(aV(A.k, A.p.n)));
  autoChanged(A.ti);
}
/* punti da battute e unità leggibili (usati dall'assistente) */
function autoUnits(k, v) {
  v = +v;
  if (!isFinite(v)) throw new Error('valore non valido per ' + APAR[k].l);
  return k === 'vol'
    ? v <= -60
      ? 0
      : clamp(db2pos(Math.min(6, v)))
    : k === 'pan'
      ? clamp(v / 100, -1, 1)
      : k === 'hp'
        ? clamp(v, 20, 2000)
        : clamp(v / 100);
}
function autoWrite(ti, k, pts, replace = true) {
  const t = tracks[ti],
    b4 = beat() * 4;
  if (!aOk(t, k))
    throw new Error(
      'parametro «' + k + '» non automatizzabile (vol, pan, rev, dly, hp; mac1–mac4 sulle tracce Leviathan)',
    );
  const P = pts
    .map(p => (Array.isArray(p) ? p : [p.bar, p.value]))
    .filter(p => isFinite(+p[0]) && (+p[0] - 1) * b4 <= DAY)
    .map(([bar, v]) => ({ t: Math.max(0, (+bar - 1) * b4), n: aN(k, autoUnits(k, v)) }))
    .sort((a, b) => a.t - b.t);
  if (!P.length) throw new Error('nessun punto valido');
  if (!t.auto) t.auto = {};
  let A = t.auto[k] || [];
  if (replace) {
    const a = P[0].t - 1e-6,
      z = P[P.length - 1].t + 1e-6;
    A = A.filter(p => p.t < a || p.t > z);
  }
  t.auto[k] = A.concat(P).sort((a, b) => a.t - b.t);
  autoChanged(ti);
  return P.length;
}

/* ---------- Traccia accordi ---------- */
const QUAL = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  7: [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  add9: [0, 4, 7, 14],
  9: [0, 4, 7, 10, 14],
  m9: [0, 3, 7, 10, 14],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  m7b5: [0, 3, 6, 10],
};
const QN = {
  '': '',
  m: 'm',
  7: '7',
  maj7: 'maj7',
  m7: 'm7',
  6: '6',
  m6: 'm6',
  add9: 'add9',
  9: '9',
  m9: 'm9',
  sus2: 'sus2',
  sus4: 'sus4',
  dim: 'dim',
  aug: 'aug',
  m7b5: 'm7♭5',
};
const QL = {
  '': 'Maggiore',
  m: 'Minore',
  7: 'Settima (7)',
  maj7: 'Settima maggiore (maj7)',
  m7: 'Minore settima (m7)',
  6: 'Sesta (6)',
  m6: 'Minore sesta (m6)',
  add9: 'Nona aggiunta (add9)',
  9: 'Nona (9)',
  m9: 'Minore nona (m9)',
  sus2: 'Sospeso 2 (sus2)',
  sus4: 'Sospeso 4 (sus4)',
  dim: 'Diminuito',
  aug: 'Aumentato',
  m7b5: 'Semidiminuito (m7♭5)',
};
const QSC = {
  '': [0, 2, 4, 5, 7, 9, 11],
  m: [0, 2, 3, 5, 7, 8, 10],
  7: [0, 2, 4, 5, 7, 9, 10],
  maj7: [0, 2, 4, 5, 7, 9, 11],
  m7: [0, 2, 3, 5, 7, 9, 10],
  6: [0, 2, 4, 5, 7, 9, 11],
  m6: [0, 2, 3, 5, 7, 9, 10],
  add9: [0, 2, 4, 5, 7, 9, 11],
  9: [0, 2, 4, 5, 7, 9, 10],
  m9: [0, 2, 3, 5, 7, 9, 10],
  sus2: [0, 2, 4, 5, 7, 9, 10],
  sus4: [0, 2, 4, 5, 7, 9, 10],
  dim: [0, 2, 3, 5, 6, 8, 9, 11],
  aug: [0, 2, 4, 6, 8, 9, 11],
  m7b5: [0, 1, 3, 5, 6, 8, 10],
};
const chName = c => KEYN[c.r] + QN[c.q];
const NOTEI = {
  do: 0,
  re: 2,
  mi: 4,
  fa: 5,
  sol: 7,
  la: 9,
  si: 11,
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
};
function parseChord(tok) {
  const m = /^(sol|do|re|mi|fa|la|si|[a-g])([#♯b♭]?)(.*)$/i.exec(String(tok).trim());
  if (!m) return null;
  let r = NOTEI[m[1].toLowerCase()],
    acc = m[2],
    rest = m[3].replace(/[()]/g, '');
  if (acc === '#' || acc === '♯') r++;
  else if (acc) r--;
  let q = null;
  if (/^M7?$/.test(rest)) q = rest === 'M' ? '' : 'maj7';
  else {
    const x = rest.toLowerCase().replace('♭', 'b');
    q = {
      '': '',
      maj: '',
      major: '',
      magg: '',
      m: 'm',
      min: 'm',
      '-': 'm',
      mi: 'm',
      minore: 'm',
      7: '7',
      dom7: '7',
      maj7: 'maj7',
      '7+': 'maj7',
      δ: 'maj7',
      δ7: 'maj7',
      ma7: 'maj7',
      m7: 'm7',
      min7: 'm7',
      '-7': 'm7',
      6: '6',
      m6: 'm6',
      add9: 'add9',
      9: '9',
      m9: 'm9',
      sus2: 'sus2',
      sus4: 'sus4',
      sus: 'sus4',
      dim: 'dim',
      '°': 'dim',
      o: 'dim',
      aug: 'aug',
      '+': 'aug',
      m7b5: 'm7b5',
      ø: 'm7b5',
      '-7b5': 'm7b5',
    }[x];
    if (q === undefined) q = null;
  }
  return q == null ? null : { r: ((r % 12) + 12) % 12, q };
}
const parseChords = s =>
  String(s || '')
    .split(/[\s,;|]+/)
    .map(parseChord)
    .filter(Boolean);
const chSort = () => CHT.list.sort((a, b) => a.b - b.b);
function chIdx(x) {
  const L = CHT.list;
  let k = -1;
  for (let i = 0; i < L.length; i++) {
    if (L[i].b <= x + 1e-4) k = i;
    else break;
  }
  return k;
}
Object.setPrototypeOf(QUAL, null);
const chPcs = c => QUAL[c.q].map(x => (c.r + x) % 12);
const follows = t =>
  !!(t.inst && t.inst.part !== 'drums' && t.inst.k !== 'tamburo' && (t.follow ?? t.inst.k === 'arrembaggio'));
const nsig = a => a.map(n => (+n.t).toFixed(3) + ':' + n.n).join(',');
function nearIn(n, ok, avoid) {
  let best = n,
    bs = 1e9;
  for (let d = -7; d <= 7; d++) {
    const m = n + d,
      pc = ((m % 12) + 12) % 12;
    if (!ok.has(pc)) continue;
    const sc = Math.abs(d) + (avoid?.has(pc) ? 2.5 : 0) + (d > 0 ? 0.1 : 0);
    if (sc < bs) {
      bs = sc;
      best = m;
    }
  }
  return best;
}
function roleOf(t, notes) {
  const p = t.inst?.part;
  if (p === 'bass' || p === 'keys' || p === 'lead') return p;
  if (/bass|808|ottocento/i.test((t.inst?.k || '') + ' ' + t.name)) return 'bass';
  if (!notes.length) return 'keys';
  const avg = notes.reduce((a, n) => a + n.n, 0) / notes.length;
  if (avg < 50) return 'bass';
  const ts = new Map();
  notes.forEach(n => {
    const k = (+n.t).toFixed(2);
    ts.set(k, (ts.get(k) || 0) + 1);
  });
  return [...ts.values()].filter(v => v > 1).length / Math.max(1, ts.size) > 0.35 ? 'keys' : 'lead';
}
function reharm(notes, start, role, b) {
  const out = notes.map(n => ({ ...n })),
    L = CHT.list;
  if (role === 'keys') {
    const g = new Map();
    out.forEach(n => {
      const k = (+n.t).toFixed(3);
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(n);
    });
    g.forEach(grp => {
      const ci = chIdx((start + grp[0].t) / b);
      if (ci < 0) return;
      const c = L[ci],
        ok = new Set(chPcs(c));
      if (grp.every(n => ok.has(n.n % 12))) return;
      const used = new Set();
      grp
        .sort((a, b2) => a.n - b2.n)
        .forEach(n => {
          n.n = nearIn(n.n, ok, used);
          used.add(n.n % 12);
        });
      if (grp.length >= 3 && !used.has(c.r)) {
        const lo = grp[0];
        lo.n = nearIn(lo.n, new Set([c.r]));
      }
    });
    return out;
  }
  const first = new Set();
  out
    .sort((a, b2) => a.t - b2.t)
    .forEach(n => {
      const x = (start + n.t) / b,
        ci = chIdx(x);
      if (ci < 0) return;
      const c = L[ci],
        ok = new Set(chPcs(c)),
        pc = n.n % 12;
      if (role === 'bass') {
        if (!first.has(ci)) {
          first.add(ci);
          if (pc !== c.r) n.n = nearIn(n.n, new Set([c.r]));
          return;
        }
        if (!ok.has(pc)) n.n = nearIn(n.n, new Set([c.r]));
        return;
      }
      const strong = Math.abs(x - Math.round(x)) < 0.04 || n.d >= b * 0.9;
      if (ok.has(pc)) return;
      if (!strong && QSC[c.q].map(v => (c.r + v) % 12).includes(pc)) return;
      n.n = nearIn(n.n, ok);
    });
  return out;
}
function chordFollow() {
  const b = beat();
  tracks.forEach(t => {
    if (!t.inst) return;
    const on = follows(t) && CHT.list.length > 0;
    t.regions.forEach(r => {
      if (!r.notes) return;
      if (r.co && r.cs !== nsig(r.notes)) {
        delete r.co;
        delete r.cs;
      }
      if (!on) {
        if (r.co) {
          r.notes = r.co;
          delete r.co;
          delete r.cs;
        }
        return;
      }
      if (!r.co) r.co = r.notes.map(n => ({ ...n }));
      r.notes = reharm(r.co, r.start, roleOf(t, r.co), b);
      r.cs = nsig(r.notes);
    });
  });
}
function chordChanged(apply) {
  chSort();
  if (apply) chordFollow();
  draw();
  if (wins.chords?.isConnected) wins.chords.rebuild();
}
function chordsWrite(str, from = 1, each = 4, to) {
  const P = Array.isArray(str) ? str : parseChords(str);
  if (!P.length) throw new Error('nessun accordo riconosciuto (esempi: Lam Fa Do Sol, Am F C G7)');
  each = clamp(+each || 4, 0.5, 64);
  const a = (chatBar(Math.max(1, Math.round(+from || 1))) - 1) * 4,
    z = +to > 0 ? Math.max(a + each, Math.round(Math.min(+to, 2000)) * 4) : a + P.length * each;
  CHT.list = CHT.list.filter(c => c.b < a - 1e-6 || c.b >= z - 1e-6);
  let k = 0;
  for (let x = a; x < z - 1e-6; x += each)
    CHT.list.push({ b: x, r: P[k % P.length].r, q: P[k++ % P.length].q });
  CHT.show = true;
  chordChanged(true);
  return k;
}
function chordsFromBeat() {
  const B = BEAT;
  if (!B.lanes || !B.prog) throw new Error('genera prima un beat in AI Beat');
  const b = beat(),
    ki = beatTi('keys'),
    regs = ki >= 0 ? tracks[ki].regions.filter(r => r.ai) : [];
  const spans = regs.length ? regs.map(r => [r.start / b, (r.start + r.len) / b]) : [[0, B.bars * 4]],
    out = [],
    stepB = B.steps / 4;
  spans.forEach(([a, z]) => {
    CHT.list = CHT.list.filter(c => c.b < a - 1e-6 || c.b >= z - 1e-6);
    for (let x = a; x < z - 1e-6; x += 2) {
      const s = Math.round(((x - a) % stepB) * 4),
        d = chordAt(B, s),
        tr = triad(B, d, 4),
        i3 = tr[1] - tr[0],
        i5 = tr[2] - tr[0];
      const c = {
          b: x,
          r: tr[0] % 12,
          q: i3 === 3 && i5 === 6 ? 'dim' : i3 === 4 && i5 === 8 ? 'aug' : i3 === 3 ? 'm' : '',
        },
        p = out[out.length - 1];
      if (p && p.r === c.r && p.q === c.q && Math.abs(p.e - x) < 1e-6) {
        p.e = x + 2;
        continue;
      }
      c.e = x + 2;
      out.push(c);
    }
  });
  out.forEach(c => {
    delete c.e;
    CHT.list.push(c);
  });
  CHT.show = true;
  chordChanged(true);
  return out.length;
}
async function chordAudition(c) {
  await ensure();
  let ti = beatTi('keys');
  if (ti < 0)
    ti = tracks[sel]?.inst
      ? sel
      : tracks.findIndex(t => t.inst && t.inst.part !== 'drums' && t.inst.k !== 'tamburo');
  const ins = E?.tr[ti]?.inst;
  if (!ins) {
    status("Serve una traccia strumento per ascoltare l'accordo.", 'err');
    return;
  }
  const at = ctx.currentTime + 0.03;
  QUAL[c.q].forEach((x, j) => ins.note(at + j * 0.012, 48 + c.r + x + (j ? 0 : -12), 0.75, 1.4));
}
function chordDraw(W, sl) {
  const y = RUL,
    h = RH - RUL - 1,
    b = beat(),
    L = CHT.list;
  cx.fillStyle = '#1e1f22';
  cx.fillRect(0, y, W, h);
  cx.font = '600 11px Inter,sans-serif';
  if (!L.length) {
    cx.fillStyle = '#6d6d72';
    cx.fillText(
      'Traccia accordi · clic per aggiungere un accordo, doppio clic per inserirne uno ovunque',
      8,
      y + 14,
    );
    return;
  }
  L.forEach((c, i) => {
    const x0 = c.b * b * pps - sl,
      x1 = (i + 1 < L.length ? L[i + 1].b * b : Math.max(totalLen(), c.b * b + 4 * b)) * pps - sl;
    if (x1 < 0 || x0 > W) return;
    rr(x0 + 1, y + 2, Math.max(2, x1 - x0 - 2), h - 4, 3);
    cx.fillStyle = c === CHT.selC ? '#3d6fc4' : '#2c3a52';
    cx.fill();
    cx.save();
    cx.beginPath();
    cx.rect(x0, y, Math.max(0, x1 - x0 - 3), h);
    cx.clip();
    cx.fillStyle = '#e8eef8';
    cx.fillText(chName(c), x0 + 6, y + 14);
    cx.restore();
  });
}
function chordAdd(t) {
  const b = beat(),
    x = Math.max(0, snapT(t) / b),
    ci = chIdx(x),
    p = CHT.list[ci];
  if (p && Math.abs(p.b - x) < 1e-4) {
    openChord(p);
    return;
  }
  const c = { b: x, r: p ? p.r : BEAT.key || 0, q: p ? p.q : '' };
  CHT.list.push(c);
  CHT.selC = c;
  chordChanged(true);
  openChord(c);
}
function chordDown(ev, t) {
  const b = beat(),
    x = t / b,
    ci = chIdx(x),
    hit = CHT.list[ci];
  ev.preventDefault();
  if (ev.button === 2) {
    if (hit) {
      CHT.list.splice(ci, 1);
      if (CHT.selC === hit) CHT.selC = null;
      chordChanged(true);
    }
    return;
  }
  if (ev.button) return;
  if (!hit) {
    chordAdd(t);
    return;
  }
  CHT.selC = hit;
  drag = { ch: { c: hit, dx: x - hit.b, moved: false } };
  cv.setPointerCapture(ev.pointerId);
  draw();
}
function chordMove(ev, t) {
  const D = drag.ch,
    b = beat(),
    nb = Math.max(0, snapT((t / b - D.dx) * b, ev.altKey) / b);
  if (Math.abs(nb - D.c.b) > 1e-6) {
    D.c.b = nb;
    D.moved = true;
    chSort();
    draw();
  }
}
function chordUp() {
  const D = drag.ch;
  if (D.moved) chordChanged(true);
  else openChord(D.c);
}
const arow = (l, ...c) => {
  const d = el('div', 'arow');
  d.append(el('span', 'plab', l), ...c);
  return d;
};
function openChord(c) {
  wins.chord?.remove();
  shell('chord', {
    n: 'Accordo',
    sk: 'ai',
    w: 340,
    title: 'Accordo · ' + chName(c),
    close: () => {
      CHT.selC = null;
      draw();
    },
    body: () => {
      const root = el('div', 'ai');
      const upd = () => {
        const h = wins.chord?.querySelector('.pwh b');
        if (h) h.textContent = 'Accordo · ' + chName(c);
        chordChanged(true);
      };
      const rs = pick(
          KEYN.map((n, i) => [i, n]),
          () => c.r,
          v => {
            c.r = +v;
            upd();
          },
          'Fondamentale',
        ),
        qs = pick(
          Object.keys(QUAL).map(q => [q, QL[q]]),
          () => c.q,
          v => {
            c.q = v;
            upd();
          },
          'Tipo di accordo',
        );
      const bar = Math.floor(c.b / 4) + 1,
        bt = Math.floor(c.b % 4) + 1,
        pl = el('button', null, 'Ascolta'),
        del = el('button', null, 'Elimina accordo'),
        bx = el('div', 'abtn');
      pl.onclick = () => chordAudition(c);
      del.onclick = () => {
        const L = CHT.list;
        if (L.includes(c)) L.splice(L.indexOf(c), 1);
        CHT.selC = null;
        wins.chord?.remove();
        chordChanged(true);
      };
      bx.append(pl, del);
      root.append(
        arow('Fondamentale', rs),
        arow('Tipo', qs),
        el(
          'p',
          'note',
          'Inizia a battuta ' +
            bar +
            ', battito ' +
            bt +
            ' e dura fino al prossimo accordo. Trascinalo sulla corsia per spostarlo.',
        ),
        bx,
      );
      return [root];
    },
  });
  CHT.selC = c;
  draw();
}
const CHF = { prog: '', each: 4, from: 1, to: '' };
function chTab() {
  $('#chdB')?.classList.toggle('on', !!wins.chords?.isConnected);
}
function openChords() {
  if (wins.chords?.isConnected) {
    wins.chords.remove();
    chTab();
    return;
  }
  shell('chords', {
    n: 'Traccia accordi',
    sk: 'ai',
    w: 500,
    title: 'Traccia accordi',
    close: chTab,
    body: () => {
      const root = el('div', 'ai');
      root.append(
        nameRow(
          'Traccia accordi',
          "Basso, accordi e melodia degli strumenti collegati si adattano da soli: il basso va sulla fondamentale, gli accordi vengono rivoltati con il minimo movimento, la melodia resta sulle note dell'accordo.",
        ),
      );
      const sh = el('label', 'aichk'),
        cb = el('input');
      cb.type = 'checkbox';
      cb.checked = CHT.show;
      cb.onchange = () => {
        CHT.show = cb.checked;
        draw();
      };
      sh.append(cb, document.createTextNode('Mostra la corsia degli accordi sopra le tracce'));
      root.append(sh);
      const pr = el('input', 'pin');
      pr.type = 'text';
      pr.placeholder = 'Es. Lam Fa Do Sol  oppure  Am7 Dm7 G7 Cmaj7';
      pr.value = CHF.prog;
      pr.setAttribute('aria-label', 'Progressione di accordi');
      pr.oninput = () => (CHF.prog = pr.value);
      const ea = pick(
        [
          [1, '1 battito'],
          [2, '2 battiti'],
          [4, '1 battuta'],
          [8, '2 battute'],
          [16, '4 battute'],
        ],
        () => CHF.each,
        v => (CHF.each = +v),
        'Durata di ogni accordo',
      );
      const fr = el('input', 'num');
      fr.type = 'number';
      fr.min = 1;
      fr.value = CHF.from;
      fr.setAttribute('aria-label', 'Da battuta');
      fr.oninput = () => (CHF.from = +fr.value || 1);
      const to = el('input', 'num');
      to.type = 'number';
      to.min = 1;
      to.placeholder = 'auto';
      to.value = CHF.to;
      to.setAttribute('aria-label', 'Fino a battuta');
      to.oninput = () => (CHF.to = to.value);
      const go = el('button', 'acc', 'Scrivi accordi');
      go.onclick = () => {
        try {
          const n = chordsWrite(CHF.prog, CHF.from, CHF.each, CHF.to ? +CHF.to : null);
          status(n + ' accordi scritti sulla traccia accordi.', 'ok');
        } catch (e) {
          status(e.message, 'err');
        }
      };
      pr.onkeydown = e => {
        if (e.key === 'Enter') go.click();
      };
      root.append(
        arow('Progressione', pr),
        arow('Ogni accordo', ea, el('span', 'plab', 'da battuta'), fr, el('span', 'plab', 'fino a'), to),
        (() => {
          const b = el('div', 'abtn');
          const fb = el('button', null, 'Ricava dal beat');
          fb.title = 'Copia la progressione del beat di AI Beat sulla traccia accordi';
          fb.onclick = () => {
            try {
              status(chordsFromBeat() + ' accordi ricavati dal beat.', 'ok');
            } catch (e) {
              status(e.message, 'err');
            }
          };
          const cl = el('button', null, 'Cancella accordi');
          cl.onclick = () => {
            CHT.list = [];
            CHT.selC = null;
            chordChanged(true);
            status('Traccia accordi vuota: le note sono tornate come prima.', 'ok');
          };
          b.append(go, fb, cl);
          return b;
        })(),
      );
      root.append(el('h3', null, 'Strumenti che seguono gli accordi'));
      const ins = tracks
        .map((t, i) => [t, i])
        .filter(([t]) => t.inst && t.inst.part !== 'drums' && t.inst.k !== 'tamburo');
      if (!ins.length)
        root.append(el('p', 'note', 'Nessuna traccia strumento: aggiungi uno strumento o genera un beat.'));
      ins.forEach(([t, i]) => {
        const l = el('label', 'aichk'),
          c = el('input');
        c.type = 'checkbox';
        c.checked = follows(t);
        c.onchange = () => {
          t.follow = c.checked;
          chordFollow();
          draw();
        };
        l.append(c, document.createTextNode(i + 1 + ' · ' + t.name));
        root.append(l);
      });
      root.append(
        el(
          'p',
          'note',
          CHT.list.length
            ? 'Accordi: ' +
                CHT.list
                  .slice(0, 24)
                  .map(c => Math.floor(c.b / 4) + 1 + ' ' + chName(c))
                  .join(' · ') +
                (CHT.list.length > 24 ? ' …' : '')
            : 'Nessun accordo. Scrivi una progressione, ricavala dal beat o clicca sulla corsia degli accordi.',
        ),
      );
      return [root];
    },
  });
  CHT.show = true;
  chTab();
  draw();
}
