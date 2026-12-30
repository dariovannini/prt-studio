const $ = s => document.querySelector(s);
const el = (t, c, txt) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (txt != null) e.textContent = txt;
  return e;
};
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const COL = ['#e2574c', '#e8794a', '#f0b53c', '#a879e6', '#4aa3df', '#5cc46a', '#3fc5b5', '#e46aa5'];
const HIST = { u: [], r: [], cur: null, sig: '', busy: false, down: false, t: 0 };
const RUL = 34,
  CY = 12;
let RH = 34,
  TH = 64,
  autoHz = 0;
const AUT = { on: false, hot: null },
  CHT = { list: [], show: false, selC: null };
let pps = 40,
  ctx = null,
  E = null,
  playing = false,
  recording = false,
  t0 = 0,
  p0 = 0,
  pos = 0,
  srcs = [],
  sel = 0,
  selR = null,
  metro = false,
  mon = false,
  nextBeat = 0,
  timer = null;
let stream = null,
  inGen = 0,
  inSrc = null,
  inAn = null,
  monG = null,
  recorder = null,
  recT = null,
  recFrom = 0,
  DL = null,
  irT = null;
const R = {
  on: true,
  type: 'sala',
  decay: 3.2,
  pre: 20,
  size: 0.6,
  damp: 0.55,
  lo: 120,
  hi: 9000,
  ret: 0.8,
  bus: 0.79,
};
const D = { on: true, sync: true, div: 0.75, ms: 380, fb: 0.38, tone: 3500, wob: 0.25, ret: 0.7, bus: 0.79 };
/* nomi = nomi dati dall'utente ai tre canali fissi del mixer (rev, dly, mst) */
const M = { bus: 0.79, nomi: {} },
  C = { on: false, a: 0, b: 0 };
const tracks = [];
/* «Canale 3»: il numero è la posizione nella lista, o il primo libero dopo */
function nomeCanale() {
  let n = tracks.length + 1;
  while (tracks.some(t => t.name === 'Canale ' + n)) n++;
  return 'Canale ' + n;
}
function newTrack(name) {
  const i = tracks.length;
  return {
    name,
    color: COL[i % COL.length],
    vol: 0.79,
    pan: 0,
    mute: false,
    solo: false,
    arm: false,
    rev: 0.15,
    dly: 0,
    eq: { on: true, hp: 30, lf: 120, lo: 0, mf: 1800, mid: 0, q: 0.9, hf: 8000, hi: 0 },
    cp: { on: false, thr: -18, ratio: 3, att: 10, rel: 150, knee: 6, mk: 0 },
    sat: { on: true, drive: 0, out: 0 },
    fx: [],
    inst: null,
    regions: [],
  };
}
const status = (t, k) => {
  const s = $('#st');
  s.textContent = t;
  s.className = k || '';
};
const beat = () => 60 / (+$('#bpm').value || 96);
const pos2db = p => (p <= 0.001 ? -Infinity : 6.02 + 60 * Math.log10(p)),
  db2pos = d => Math.pow(10, (d - 6.02) / 60),
  pg = p => 2 * p * p * p;
const fdb = d => (d === -Infinity || d < -99 ? '-∞' : (d > 0 ? '+' : '') + d.toFixed(1));
/* control registry: every knob/fader repaints from its object */
let ctrls = [];
const reg = (e, fn) => {
  ctrls.push({ e, fn });
  fn();
};
function refresh() {
  ctrls = ctrls.filter(c => c.e.isConnected);
  ctrls.forEach(c => c.fn());
}
/* ---------- audio engine ---------- */
function rnd(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function makeIR(ac) {
  const sr = ac.sampleRate,
    inf = R.type === 'infinito',
    dec = inf ? Math.min(28, R.decay * 2.5) : R.decay;
  const len = Math.max(1, Math.floor(sr * dec * 1.15)),
    b = ac.createBuffer(2, len, sr);
  const att = R.type === 'plate' ? 0.002 : R.type === 'stanza' ? 0.001 : 0.01 + R.size * 0.07,
    damp = R.type === 'plate' ? R.damp * 0.6 : R.damp;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c),
      r = rnd(7 + c * 911);
    let y = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr,
        x = r() * 2 - 1,
        k = 1 - Math.min(0.97, damp * Math.min(1, t / dec) * 1.1);
      y += k * (x - y);
      d[i] = y * Math.exp((-6.9 * t) / dec) * Math.min(1, t / att);
    }
    if (R.type === 'stanza' || R.type === 'sala') {
      const n = R.type === 'stanza' ? 14 : 8;
      for (let j = 0; j < n; j++) {
        const at = Math.floor(sr * (0.004 + r() * R.size * 0.07));
        if (at < len) d[at] += (r() < 0.5 ? -1 : 1) * 0.9 * Math.pow(0.84, j);
      }
    }
  }
  return b;
}
function curve(drive) {
  const k = drive * 40,
    n = 2048,
    c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh((1 + k) * x) / Math.tanh(1 + k);
  }
  return c;
}
function stereoAn(ac, node) {
  const sp = ac.createChannelSplitter(2);
  node.connect(sp);
  return [0, 1].map(c => {
    const a = ac.createAnalyser();
    a.fftSize = 256;
    sp.connect(a, c);
    return a;
  });
}
/* tetto dell'uscita: il limitatore lascia passare i primi istanti di un colpo, anche sopra 0 dB.
   Sotto −0,5 dB il suono resta com'è; sopra si arrotonda e non supera −0,1 dB, qualunque sia l'ingresso.
   I misuratori dello Stereo Out leggono dopo il tetto: mostrano quello che esce davvero */
const TETTO = (() => {
  const n = 16385,
    m = (n - 1) / 2,
    a = 10 ** (-0.5 / 20),
    b = 10 ** (-0.1 / 20) - a,
    c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ((i - m) / m) * 4,
      v = Math.abs(x);
    c[i] = v <= a ? x : Math.sign(x) * (a + b * Math.tanh((v - a) / b));
  }
  return c;
})();
function tetto(ac, node) {
  const i = ac.createGain(),
    w = ac.createWaveShaper();
  i.gain.value = 0.25;
  w.curve = TETTO;
  node.connect(i);
  i.connect(w);
  return w;
}
function buildEngine(ac, live) {
  const g = () => ac.createGain(),
    bq = (t, f) => {
      const n = ac.createBiquadFilter();
      n.type = t;
      n.frequency.value = f;
      return n;
    };
  const e = { ac, tr: [] };
  e.master = g();
  e.lim = ac.createDynamicsCompressor();
  e.lim.threshold.value = -1.5;
  e.lim.knee.value = 0;
  e.lim.ratio.value = 20;
  e.lim.attack.value = 0.002;
  e.lim.release.value = 0.12;
  e.master.connect(e.lim);
  e.out = tetto(ac, e.lim);
  e.out.connect(live && ac === ctx && outBus ? outBus : ac.destination);
  e.rIn = g();
  e.rPre = ac.createDelay(1);
  e.rLo = bq('highpass', 120);
  e.conv = ac.createConvolver();
  e.rHi = bq('lowpass', 9000);
  e.rOut = g();
  e.rIn.connect(e.rPre);
  e.rPre.connect(e.rLo);
  e.rLo.connect(e.conv);
  e.conv.connect(e.rHi);
  e.rHi.connect(e.rOut);
  e.rOut.connect(e.master);
  e.dIn = g();
  e.dL = ac.createDelay(4);
  e.dR = ac.createDelay(4);
  e.dTone = bq('lowpass', 3500);
  e.dFb = g();
  e.dOut = g();
  const mg = ac.createChannelMerger(2);
  e.dIn.connect(e.dL);
  e.dL.connect(e.dR);
  e.dR.connect(e.dTone);
  e.dTone.connect(e.dFb);
  e.dFb.connect(e.dL);
  e.dL.connect(mg, 0, 0);
  e.dR.connect(mg, 0, 1);
  mg.connect(e.dOut);
  e.dOut.connect(e.master);
  e.lfo = ac.createOscillator();
  e.lfo.frequency.value = 0.7;
  e.lg = g();
  e.lfo.connect(e.lg);
  e.lg.connect(e.dL.delayTime);
  e.lg.connect(e.dR.delayTime);
  e.lfo.start();
  if (live) {
    e.an = stereoAn(ac, e.out);
    e.rAn = stereoAn(ac, e.rOut);
    e.dAn = stereoAn(ac, e.dOut);
  }
  tracks.forEach(t => addChain(e, t));
  e.mfx = new Map();
  tracks.forEach((_, i) => wireFx(e, i));
  wireM(e);
  return e;
}
function addChain(e, t) {
  const ac = e.ac,
    n = {},
    bq = t => {
      const b = ac.createBiquadFilter();
      b.type = t;
      return b;
    };
  n.in = ac.createGain();
  n.hp = bq('highpass');
  n.lo = bq('lowshelf');
  n.mid = bq('peaking');
  n.hi = bq('highshelf');
  n.cp = ac.createDynamicsCompressor();
  n.mk = ac.createGain();
  n.sat = ac.createWaveShaper();
  n.sat.oversample = '2x';
  n.so = ac.createGain();
  n.vol = ac.createGain();
  n.pan = ac.createStereoPanner();
  n.rs = ac.createGain();
  n.ds = ac.createGain();
  [n.in, n.hp, n.lo, n.mid, n.hi, n.cp, n.mk, n.sat, n.so, n.vol, n.pan, e.master].reduce(
    (a, b) => (a.connect(b), b),
  );
  n.pan.connect(n.rs);
  n.rs.connect(e.rIn);
  n.pan.connect(n.ds);
  n.ds.connect(e.dIn);
  if (e.an) {
    n.an = stereoAn(ac, n.pan);
    n.fa = ac.createAnalyser();
    n.fa.fftSize = 2048;
    n.fa.smoothingTimeConstant = 0.8;
    n.hi.connect(n.fa);
  }
  n.fxs = new Map();
  if (t.inst) {
    n.inst = INST[t.inst.k].mk(ac, t.inst, n.in, e);
    n.inst.set(t.inst);
  }
  e.tr.push(n);
  applyTrack(e, tracks.indexOf(t));
}
const dbg = d => Math.pow(10, d / 20);
function applyTrack(e, i) {
  if (!e) return;
  const t = tracks[i],
    n = e.tr[i];
  if (!n) return;
  const now = e.ac.currentTime,
    set = (p, v) => p.setTargetAtTime(v, now, 0.015);
  const solo = tracks.some(x => x.solo),
    on = !t.mute && (!solo || t.solo),
    q = t.eq.on;
  set(n.vol.gain, on ? pg(t.vol) : 0);
  set(n.pan.pan, t.pan);
  set(n.rs.gain, t.rev);
  set(n.ds.gain, t.dly);
  set(n.hp.frequency, q ? t.eq.hp : 10);
  set(n.lo.frequency, t.eq.lf);
  set(n.lo.gain, q ? t.eq.lo : 0);
  set(n.mid.frequency, t.eq.mf);
  set(n.mid.Q, t.eq.q);
  set(n.mid.gain, q ? t.eq.mid : 0);
  set(n.hi.frequency, t.eq.hf);
  set(n.hi.gain, q ? t.eq.hi : 0);
  const c = t.cp.on;
  set(n.cp.threshold, c ? t.cp.thr : 0);
  set(n.cp.ratio, c ? t.cp.ratio : 1);
  set(n.cp.knee, t.cp.knee);
  set(n.cp.attack, t.cp.att / 1000);
  set(n.cp.release, t.cp.rel / 1000);
  set(n.mk.gain, c ? dbg(t.cp.mk) : 1);
  const s = t.sat.on && t.sat.drive > 0.01;
  n.sat.curve = s ? curve(t.sat.drive) : null;
  set(n.so.gain, t.sat.on ? dbg(t.sat.out) : 1);
  autoFix(e, i);
}
function applyAll(e) {
  if (!e) return;
  tracks.forEach((t, i) => applyTrack(e, i));
  applyRev(e);
  applyDly(e);
  e.master.gain.setTargetAtTime(pg(M.bus), e.ac.currentTime, 0.02);
}
function applyRev(e) {
  if (!e) return;
  const now = e.ac.currentTime;
  e.rPre.delayTime.setTargetAtTime(R.pre / 1000, now, 0.02);
  e.rLo.frequency.setTargetAtTime(R.lo, now, 0.02);
  e.rHi.frequency.setTargetAtTime(R.hi, now, 0.02);
  e.rOut.gain.setTargetAtTime(R.on ? R.ret * pg(R.bus) : 0, now, 0.02);
}
const dlyTime = () => (D.sync ? beat() * D.div : D.ms / 1000);
function applyDly(e) {
  if (!e) return;
  const now = e.ac.currentTime,
    dt = Math.min(3.9, dlyTime());
  e.dL.delayTime.setTargetAtTime(dt, now, 0.05);
  e.dR.delayTime.setTargetAtTime(dt, now, 0.05);
  e.dFb.gain.setTargetAtTime(D.fb, now, 0.02);
  e.dTone.frequency.setTargetAtTime(D.tone, now, 0.02);
  e.lg.gain.setTargetAtTime(D.wob * 0.0035, now, 0.05);
  e.dOut.gain.setTargetAtTime(D.on ? D.ret * pg(D.bus) : 0, now, 0.02);
}
function regenIR() {
  clearTimeout(irT);
  irT = setTimeout(() => {
    refresh();
    if (E) E.conv.buffer = makeIR(ctx);
  }, 140);
}
async function ensure() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    outBus = ctx.createGain();
    routeOut();
    E = buildEngine(ctx, true);
    E.conv.buffer = makeIR(ctx);
    applyAll(E);
    setOut();
    $('#eng').textContent =
      (ctx.sampleRate / 1000).toFixed(1) +
      ' kHz · latenza ' +
      Math.round(((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000) +
      ' ms';
  }
  if (ctx.state === 'suspended') await ctx.resume();
  return ctx;
}
/* ---------- transport ---------- */
const now = () => (playing ? p0 + (ctx.currentTime - t0) : pos);
function schedule(e, when, from, list) {
  tracks.forEach((t, i) =>
    t.regions.forEach(r => {
      if (r.notes) return;
      const len = rl(r),
        end = r.start + len;
      if (end <= from) return;
      const s = e.ac.createBufferSource(),
        skip = Math.max(0, from - r.start);
      s.buffer = r.buf;
      s.connect(e.tr[i].in);
      s.start(when + Math.max(0, r.start - from), (r.cut ? r.cut.a : 0) + skip, len - skip);
      list.push(s);
    }),
  );
}
function startAt(p) {
  t0 = ctx.currentTime + 0.04;
  p0 = p;
  srcs = [];
  schedule(E, t0, p, srcs);
  nsPos = p;
  schedNotes(E, p, p + 0.15, srcs, at => t0 + (at - p0));
  nsPos = p + 0.15;
  autoStep(E, p, p + 0.15, at => t0 + (at - p0), true);
  autoHz = p + 0.15;
  nextBeat = Math.ceil(p / beat() - 1e-6) * beat();
  _sy = true;
  eachFx(E, nd => nd.sync?.());
  _sy = false;
}
async function play() {
  await ensure();
  if (playing) return;
  followOff = false;
  if (C.on && !recording && (pos < C.a || pos >= C.b)) pos = C.a;
  startAt(pos);
  playing = true;
  timer = setInterval(tick, 20);
  $('#play').classList.add('on');
  document.body.classList.add('playing');
}
function halt() {
  srcs.forEach(s => {
    try {
      s.stop();
    } catch (_) {}
  });
  srcs = [];
}
function stop() {
  if (!playing) {
    pos = C.on ? C.a : 0;
    autoIdle();
    draw();
    return;
  }
  pos = now();
  playing = false;
  clearInterval(timer);
  halt();
  autoIdle();
  $('#play').classList.remove('on');
  document.body.classList.remove('playing');
  if (recording) endRec();
}
/* la vista segue il cursore di riproduzione finché l'utente non scorre a mano */
let followOff = false,
  autoSL = -1;
function seek(t) {
  t = isFinite(t) ? Math.max(0, t) : 0;
  followOff = false;
  if (playing && !recording) {
    halt();
    startAt(t);
  } else if (!playing) {
    pos = t;
    autoIdle();
  }
  draw();
}
function tick() {
  if (C.on && !recording && now() >= C.b - 0.03) {
    halt();
    startAt(C.a);
  }
  {
    let hz = now() + 0.15;
    if (C.on && !recording) hz = Math.min(hz, C.b);
    if (hz > nsPos) {
      schedNotes(E, nsPos, hz, srcs, at => t0 + (at - p0));
      nsPos = hz;
    }
    if (hz > autoHz) {
      autoStep(E, autoHz, hz, at => t0 + (at - p0));
      autoHz = hz;
    }
    if (srcs.length > 200) srcs = srcs.filter(x => !(x.end < ctx.currentTime - 0.5));
  }
  if (!metro) return;
  const b = beat();
  while (nextBeat < now() + 0.12) {
    const at = t0 + (nextBeat - p0),
      acc = Math.round(nextBeat / b) % 4 === 0;
    if (at >= ctx.currentTime) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.frequency.value = acc ? 1760 : 1100;
      g.gain.setValueAtTime(0.35, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
      o.connect(g);
      g.connect(liveOut());
      o.start(at);
      o.stop(at + 0.06);
    }
    nextBeat += b;
  }
}
/* ---------- input / recording ---------- */
/* ---------- ingresso audio (microfono / scheda audio) ---------- */
let inLat = 0,
  monOut = null,
  monVol = (() => {
    try {
      const v = parseFloat(localStorage.getItem('prt-monvol'));
      return isFinite(v) ? Math.min(1.5, Math.max(0, v)) : 1;
    } catch (_) {
      return 1;
    }
  })(),
  devWatch = false,
  autoMon = false,
  /* true se l'utente ha spento l'ascolto: usa quello diretto della scheda, niente ascolto automatico */
  monOff = (() => {
    try {
      return localStorage.getItem('prt-mon-off') === '1';
    } catch (_) {
      return false;
    }
  })(),
  knownIns = null,
  sigT = null,
  fbT = null,
  pcm = null,
  recWk = null;
const MIC_ERR = {
  NotAllowedError:
    "Permesso microfono negato: consentilo dall'icona nella barra degli indirizzi.",
  SecurityError:
    "Microfono bloccato dalla pagina: apri l'app in una scheda del browser (HTTPS o localhost).",
  NotFoundError: 'Nessun ingresso audio trovato: collega un microfono o una scheda audio e riprova.',
  NotReadableError: "L'ingresso è occupato da un'altra app o non risponde: chiudila e riprova.",
  AbortError: "L'ingresso non si è avviato: scollegalo, ricollegalo e riprova.",
};
async function openInput() {
  await ensure();
  if (recording && !midiRec) {
    status('Ferma la registrazione prima di cambiare ingresso.', 'err');
    return false;
  }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    status(
      "Microfono non disponibile qui: serve una pagina sicura (HTTPS o localhost) e un browser recente. Intanto puoi usare Importa audio.",
      'err',
    );
    return false;
  }
  const ask = id =>
    navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: id ? { exact: id } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
        latency: { ideal: 0 },
      },
    });
  const my = ++inGen;
  closeInput(true);
  let st;
  try {
    const id = $('#inDev').value;
    try {
      st = await ask(id);
    } catch (err) {
      if (!id || (err.name !== 'OverconstrainedError' && err.name !== 'NotFoundError')) throw err;
      $('#inDev').value = '';
      status('Il dispositivo scelto non è più disponibile: uso quello predefinito.', 'err');
      st = await ask('');
    }
  } catch (err) {
    status(MIC_ERR[err.name] || 'Ingresso non disponibile (' + (err.name || 'errore') + ').', 'err');
    $('#mic').textContent = 'Collega ingresso';
    return false;
  }
  if (my !== inGen) {
    st.getTracks().forEach(t => t.stop());
    return false;
  }
  stream = st;
  const tr = stream.getAudioTracks()[0],
    cfg = tr?.getSettings?.() || {};
  inLat = typeof cfg.latency === 'number' && cfg.latency < 1 ? cfg.latency : 0;
  if (tr) tr.onended = inputLost;
  inSrc = ctx.createMediaStreamSource(stream);
  inAn = ctx.createAnalyser();
  inAn.fftSize = 512;
  wireInput();
  if (!devWatch && navigator.mediaDevices.addEventListener) {
    devWatch = true;
    navigator.mediaDevices.addEventListener('devicechange', () => onDevChange().catch(() => {}));
  }
  await listDevices();
  const proc = ['echoCancellation', 'noiseSuppression', 'autoGainControl'].filter(k => cfg[k] === true);
  status(
    'Ingresso collegato: ' +
      (tr?.label || 'dispositivo') +
      ' · latenza ~' +
      Math.round(recLat() * 1000) +
      ' ms' +
      (proc.length
        ? ". Attenzione: il browser mantiene attiva l'elaborazione vocale (" + proc.join(', ') + ')'
        : '') +
      '. Arma una traccia (R) e premi Registra.',
    proc.length ? 'err' : 'ok',
  );
  $('#mic').textContent = 'Ingresso attivo';
  checkSignal();
  return true;
}
function setMon(on) {
  mon = on;
  $('#mon').classList.toggle('on', on);
  if (ctx) wireInput();
}
/* scheda audio collegata a caldo: la seleziona e, se l'ingresso è aperto, ci passa subito */
async function onDevChange() {
  const ds = (await navigator.mediaDevices.enumerateDevices()).filter(
    d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications',
  );
  const fresh = knownIns ? ds.filter(d => !knownIns.has(d.deviceId)) : [];
  knownIns = new Set(ds.map(d => d.deviceId));
  await listDevices();
  if (!fresh.length || (recording && !midiRec)) return;
  const sel = $('#inDev');
  sel.value = fresh[0].deviceId;
  if (sel.value !== fresh[0].deviceId) return;
  if (stream) await openInput();
  else
    status(
      'Nuovo ingresso rilevato: ' + (fresh[0].label || 'scheda audio') + '. Premi «Collega ingresso».',
      'ok',
    );
}
/* controllo del segnale: se il canale scelto è muto ma l'altro no, passa a quello; altrimenti avvisa */
function checkSignal() {
  clearTimeout(sigT);
  if (!inSrc) return;
  const src = inSrc,
    sp = ctx.createChannelSplitter(2),
    an = [0, 1].map(() => {
      const a = ctx.createAnalyser();
      a.fftSize = 1024;
      return a;
    }),
    pk = [0, 0],
    d = new Float32Array(1024),
    start = performance.now(),
    label = stream?.getAudioTracks()[0]?.label || 'dispositivo';
  src.connect(sp);
  an.forEach((a, i) => sp.connect(a, i));
  const done = () => {
    try {
      src.disconnect(sp);
    } catch (_) {}
    sp.disconnect();
  };
  const step = () => {
    if (inSrc !== src) return done();
    an.forEach((a, i) => {
      a.getFloatTimeDomainData(d);
      for (let j = 0; j < d.length; j++) pk[i] = Math.max(pk[i], Math.abs(d[j]));
    });
    if (performance.now() - start < 2500) {
      sigT = setTimeout(step, 50);
      return;
    }
    done();
    const ch = inMono() ? 'L' : $('#inCh').value,
      th = 0.003,
      cur = ch === 'R' ? pk[1] : ch === 'L' ? pk[0] : Math.max(pk[0], pk[1]),
      oth = ch === 'R' ? pk[0] : pk[1];
    if (cur >= th) return;
    if (ch !== 'st' && oth >= th) {
      setInCh(ch === 'R' ? 'L' : 'R');
      status(
        'Nessun segnale su ' +
          (ch === 'R' ? 'In 2' : 'In 1') +
          ': passo a ' +
          (ch === 'R' ? 'In 1' : 'In 2') +
          ', dove arriva il segnale.',
        'ok',
      );
    } else if (Math.max(pk[0], pk[1]) < 1e-5 && !recording) scanInputs(label);
    else status(noSigMsg(label), 'err');
  };
  step();
}
const noSigMsg = label =>
  'Nessun segnale da «' +
  label +
  '». Controlla: scheda audio scelta nel menu Ingresso, gain della scheda alzato, phantom 48V per i microfoni a condensatore' +
  (/Mac/.test(navigator.platform)
    ? '; su Mac: Impostazioni di Sistema › Privacy e sicurezza › Microfono (Chrome attivo) e › Suono › Ingresso (volume alzato).'
    : '.');
/* il dispositivo manda silenzio digitale (assente o virtuale): prova gli altri ingressi e passa a quello vivo */
async function scanInputs(label) {
  status('«' + label + '» non manda segnale: cerco un ingresso attivo…', 'ok');
  const cur = stream?.getAudioTracks()[0]?.getSettings?.().deviceId,
    ds = (await navigator.mediaDevices.enumerateDevices()).filter(
      d =>
        d.kind === 'audioinput' &&
        d.deviceId &&
        d.deviceId !== cur &&
        d.deviceId !== 'default' &&
        d.deviceId !== 'communications',
    );
  let best = null,
    bestPk = 1e-4;
  for (const dv of ds) {
    if (recording) return;
    let st;
    try {
      st = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: dv.deviceId },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (_) {
      continue;
    }
    const src = ctx.createMediaStreamSource(st),
      an = ctx.createAnalyser(),
      d = new Float32Array(1024);
    an.fftSize = 1024;
    src.connect(an);
    let p = 0;
    for (let k = 0; k < 14; k++) {
      await new Promise(r => setTimeout(r, 50));
      an.getFloatTimeDomainData(d);
      for (let j = 0; j < d.length; j++) p = Math.max(p, Math.abs(d[j]));
    }
    src.disconnect();
    st.getTracks().forEach(t => t.stop());
    if (p > bestPk) {
      bestPk = p;
      best = dv;
    }
  }
  if (!best || recording) {
    status(noSigMsg(label), 'err');
    return;
  }
  $('#inDev').value = best.deviceId;
  if ((await openInput()) !== false)
    status('«' + label + '» non mandava segnale: passo a «' + (best.label || 'altro ingresso') + '».', 'ok');
}
const recLat = () => (ctx ? (ctx.baseLatency || 0) + (ctx.outputLatency || 0) : 0) + inLat;
function closeInput(keepMon) {
  clearInterval(fbT);
  fbT = null;
  if (stream)
    stream.getTracks().forEach(t => {
      t.onended = null;
      t.stop();
    });
  [inSrc, monG, monOut].forEach(n => {
    try {
      n?.disconnect();
    } catch (_) {}
  });
  stream = inSrc = monG = monOut = inAn = null;
  if (!keepMon && mon) {
    mon = false;
    $('#mon').classList.remove('on');
  }
}
function inputLost() {
  if (recording && !midiRec) stop();
  closeInput();
  $('#mic').textContent = 'Collega ingresso';
  status('Ingresso audio scollegato: ricollegalo e premi «Collega ingresso».', 'err');
  listDevices().catch(() => {});
}
/* un microfono a un solo canale sta sempre sul primo, qualunque sia la scelta ricordata */
const inMono = () => stream?.getAudioTracks()[0]?.getSettings?.().channelCount === 1;
/* canale d'ingresso: si ricorda, così un microfono su In 2 non torna a In 1 a ogni apertura */
function setInCh(v) {
  $('#inCh').value = v;
  try {
    localStorage.setItem('prt-inch', v);
  } catch (_) {}
  wireInput();
}
function wireInput() {
  if (!inSrc) return;
  try {
    inSrc.disconnect();
  } catch (_) {}
  if (monG)
    try {
      monG.disconnect();
    } catch (_) {}
  monG = ctx.createGain();
  const ch = inMono() ? 'L' : $('#inCh').value;
  if (ch === 'st') inSrc.connect(monG);
  else {
    const sp = ctx.createChannelSplitter(2);
    inSrc.connect(sp);
    sp.connect(monG, ch === 'R' ? 1 : 0);
  }
  monG.connect(inAn);
  if (pcm) inSrc.connect(pcm.node);
  const ai = tracks.findIndex(t => t.arm);
  if (monOut)
    try {
      monOut.disconnect();
    } catch (_) {}
  monOut = null;
  if (mon && ai >= 0 && E?.tr[ai]) {
    monOut = ctx.createGain();
    monOut.gain.setValueAtTime(0, ctx.currentTime);
    monOut.gain.linearRampToValueAtTime(monVol, ctx.currentTime + 0.05);
    monG.connect(monOut);
    monOut.connect(E.tr[ai].in);
  }
  fbGuard();
}
/* volume dell'ascolto in cuffia: agisce solo sull'ascolto, non sulla registrazione né sul misuratore */
function setMonVol(v) {
  monVol = Math.min(1.5, Math.max(0, +v || 0));
  if (monOut) {
    const g = monOut.gain,
      t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(monVol, t, 0.015);
  }
  const el = $('#monVol');
  if (el) {
    el.value = monVol;
    el.title =
      'Volume ascolto in cuffia: ' + (monVol > 0.001 ? (20 * Math.log10(monVol)).toFixed(1) + ' dB' : '−∞');
  }
  try {
    localStorage.setItem('prt-monvol', String(monVol));
  } catch (_) {}
}
/* protezione ritorno: se in ascolto l'ingresso resta in saturazione ~0,5 s, l'ascolto si spegne */
function fbGuard() {
  clearInterval(fbT);
  fbT = null;
  if (!mon || !inAn) return;
  const an = inAn,
    d = new Float32Array(an.fftSize);
  let hot = 0;
  fbT = setInterval(() => {
    if (!mon || inAn !== an) {
      clearInterval(fbT);
      fbT = null;
      return;
    }
    an.getFloatTimeDomainData(d);
    let p = 0;
    for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
    hot = p > 0.97 ? hot + 1 : 0;
    if (hot >= 10) {
      mon = false;
      $('#mon').classList.remove('on');
      wireInput();
      status(
        "Ascolto spento: l'ingresso è in saturazione (possibile ritorno/larsen). Usa le cuffie o abbassa il guadagno.",
        'err',
      );
    }
  }, 50);
}
/* registrazione PCM senza compressione (AudioWorklet), con MediaRecorder come riserva */
const REC_SRC = `registerProcessor('prt-rec',class extends AudioWorkletProcessor{
constructor(){super();this.b=[];this.n=0;this.f0=-1;this.on=true;
this.port.onmessage=()=>{this.flush();this.on=false;this.port.postMessage({end:true});};}
flush(){if(this.n){this.port.postMessage({f0:this.f0,b:this.b});this.b=[];this.n=0;}}
process(inp){if(!this.on)return false;const x=inp[0];
if(x&&x.length){if(this.f0<0)this.f0=currentFrame;this.b.push(x.map(c=>c.slice()));this.n+=x[0].length;if(this.n>=8192)this.flush();}
return true;}});`;
async function pcmNode() {
  if (!ctx.audioWorklet || !window.AudioWorkletNode) return null;
  try {
    if (!recWk) {
      const u = URL.createObjectURL(new Blob([REC_SRC], { type: 'application/javascript' }));
      recWk = ctx.audioWorklet.addModule(u).finally(() => URL.revokeObjectURL(u));
    }
    await recWk;
    return new AudioWorkletNode(ctx, 'prt-rec', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
    });
  } catch (_) {
    recWk = null;
    return null;
  }
}
function pcmStart(node) {
  /* ogni ripresa ricorda il suo canale: può arrivare quando se ne registra già un'altra */
  const st = { node, t: recT, from: recFrom, ch: [[], []], n: 0, at: null, sr: ctx.sampleRate, sink: ctx.createGain() };
  st.sink.gain.value = 0;
  node.connect(st.sink);
  st.sink.connect(ctx.destination);
  node.port.onmessage = ({ data }) => {
    if (data.end) return pcmDone(st);
    if (st.at == null) st.at = p0 + (data.f0 / st.sr - t0);
    data.b.forEach(bl => {
      bl.forEach((c, i) => i < 2 && st.ch[i].push(c));
      st.n += bl[0].length;
    });
  };
  pcm = st;
  inSrc.connect(node);
  return st;
}
function pcmDone(st) {
  if (st.done) return;
  st.done = true;
  if (pcm === st) pcm = null;
  st.node.port.onmessage = null;
  [st.node, st.sink].forEach(n => {
    try {
      n.disconnect();
    } catch (_) {}
  });
  try {
    inSrc?.disconnect(st.node);
  } catch (_) {}
  if (!st.n) {
    status('Nessun audio registrato.', 'err');
    return;
  }
  const nc = st.ch[1].length ? 2 : 1,
    b = ctx.createBuffer(nc, st.n, st.sr);
  for (let c = 0; c < nc; c++) {
    const out = b.getChannelData(c);
    let o = 0;
    for (const blk of st.ch[c]) {
      out.set(blk, o);
      o += blk.length;
    }
  }
  placeRec(b, (st.at ?? st.from) - recLat(), st.t);
}
/* colloca la ripresa compensando la latenza e tagliando l'eventuale parte prima di 0 */
function placeRec(b, start, t) {
  b = pickCh(b);
  if (start < 0) {
    const skip = Math.min(b.length - 1, Math.round(-start * b.sampleRate)),
      o = ctx.createBuffer(b.numberOfChannels, b.length - skip, b.sampleRate);
    for (let c = 0; c < b.numberOfChannels; c++) o.copyToChannel(b.getChannelData(c).subarray(skip), c);
    b = o;
    start = 0;
  }
  const [ti, fresh] = takeTrack(t);
  addRegion(ti, b, start, 'Ripresa ' + (tracks[ti].regions.length + 1));
  status(
    fresh
      ? 'Il canale su cui registravi non c\'è più: la ripresa è sul nuovo canale «' + tracks[ti].name + '».'
      : 'Ripresa aggiunta (latenza compensata: ' + Math.round(recLat() * 1000) + ' ms).',
    fresh ? 'warn' : 'ok',
  );
}
/* posto della ripresa: il canale su cui si registrava, ovunque sia finito; se è stato eliminato ne crea uno nuovo */
function takeTrack(t) {
  const i = tracks.indexOf(t);
  if (i >= 0) return [i, false];
  const n = newTrack(((t?.name || 'Traccia').slice(0, 30) + ' · ripresa').trim());
  if (t?.inst) n.inst = deepCopy(t.inst);
  tracks.push(n);
  /* se il motore sta per essere ricostruito ci pensa buildEngine */
  if (E && E.tr.length === tracks.length - 1) {
    addChain(E, n);
    wireFx(E, tracks.length - 1);
  }
  return [tracks.length - 1, true];
}
/* vero finché la ripresa non è al suo posto nel progetto */
const recBusy = () => recording || !!pcm || (!!recorder && recorder.state !== 'inactive');
async function listDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  if (!knownIns)
    knownIns = new Set(
      (await navigator.mediaDevices.enumerateDevices())
        .filter(d => d.kind === 'audioinput' && d.deviceId)
        .map(d => d.deviceId),
    );
  const ds = await navigator.mediaDevices.enumerateDevices();
  const fill = (s, kind, def) => {
    const v = s.value;
    s.innerHTML = '';
    s.add(new Option(def, ''));
    ds.filter(d => d.kind === kind).forEach((d, i) =>
      s.add(new Option(d.label || (kind === 'audioinput' ? 'Ingresso ' : 'Uscita ') + (i + 1), d.deviceId)),
    );
    s.value = [...s.options].some(o => o.value === v) ? v : '';
  };
  fill($('#inDev'), 'audioinput', 'Ingresso predefinito');
  fill($('#outDev'), 'audiooutput', 'Uscita predefinita');
}
/* uscita: bus unico verso la coppia di canali scelta della scheda (es. 5-6 = cuffie di un'Apollo) */
let outBus = null,
  outRt = [],
  outPair = (() => {
    try {
      return localStorage.getItem('prt-outch') || '0';
    } catch (_) {
      return '0';
    }
  })();
const liveOut = () => outBus || ctx.destination;
function routeOut() {
  if (!ctx || !outBus) return;
  const dst = ctx.destination,
    max = Math.max(2, dst.maxChannelCount || 2),
    pairs = Math.floor(max / 2),
    sel = $('#outCh');
  if (sel) {
    const v = outPair;
    sel.innerHTML = '';
    for (let p = 0; p < pairs; p++) sel.add(new Option('Out ' + (p * 2 + 1) + '-' + (p * 2 + 2), String(p)));
    if (pairs > 1) sel.add(new Option('Tutte le uscite', 'all'));
    sel.hidden = pairs < 2;
    sel.value = [...sel.options].some(o => o.value === v) ? v : '0';
    outPair = sel.value;
  }
  outRt.forEach(n => {
    try {
      n.disconnect();
    } catch (_) {}
  });
  try {
    outBus.disconnect();
  } catch (_) {}
  outRt = [];
  if (pairs < 2 || outPair === '0') {
    dst.channelCount = 2;
    dst.channelCountMode = 'explicit';
    dst.channelInterpretation = 'speakers';
    outBus.connect(dst);
    return;
  }
  const n = outPair === 'all' ? pairs * 2 : (+outPair + 1) * 2;
  try {
    dst.channelCount = n;
    dst.channelCountMode = 'explicit';
    dst.channelInterpretation = 'discrete';
  } catch (_) {
    outPair = '0';
    if (sel) sel.value = '0';
    return routeOut();
  }
  const sp = ctx.createChannelSplitter(2),
    mg = ctx.createChannelMerger(n);
  outBus.connect(sp);
  const to = outPair === 'all' ? [...Array(pairs).keys()] : [+outPair];
  to.forEach(p => {
    sp.connect(mg, 0, p * 2);
    sp.connect(mg, 1, p * 2 + 1);
  });
  mg.connect(dst);
  outRt = [sp, mg];
}
function setOutCh(v) {
  outPair = v;
  try {
    localStorage.setItem('prt-outch', v);
  } catch (_) {}
  routeOut();
  if (v !== '0')
    status(
      v === 'all'
        ? 'Audio su tutte le uscite della scheda (casse e cuffie).'
        : 'Audio sulle uscite ' + $('#outCh').selectedOptions[0]?.text.replace('Out ', '') + ' della scheda.',
      'ok',
    );
}
async function setOut() {
  const id = $('#outDev').value;
  if (ctx?.setSinkId) {
    try {
      await ctx.setSinkId(id);
      routeOut();
    } catch (_) {
      status('Questa uscita non può essere scelta qui.', 'err');
    }
  } else if (id)
    status("Il browser non permette di scegliere l'uscita: usa le impostazioni audio del Mac.", 'err');
}
/* un tasto o un clic sbagliato non deve fermare la ripresa in corso */
function recNo(cosa) {
  if (!recording) return false;
  status('Ferma la registrazione prima di ' + cosa + '.', 'err');
  return true;
}
/* dal tasto alla partenza passa un attimo: una seconda pressione non deve avviare un'altra ripresa */
let recWait = false;
async function record() {
  if (recording) {
    stop();
    return;
  }
  if (recWait) return;
  {
    let ai = tracks.findIndex(t => t.arm);
    if (ai < 0 && tracks[sel].inst) ai = sel;
    if (ai >= 0 && tracks[ai].inst) {
      if (!tracks[ai].arm) {
        tracks.forEach(x => (x.arm = false));
        tracks[ai].arm = true;
        renderAll();
      }
      recWait = true;
      try {
        await ensure();
      } finally {
        recWait = false;
      }
      if (playing) stop();
      midiRec = { t: tracks[ai], notes: [], open: {} };
      recT = tracks[ai];
      recFrom = pos;
      recording = true;
      await play();
      $('#rec').classList.add('on');
      status('Registro le note: suona con la tastiera («Tastiera») o un controller MIDI.', 'ok');
      return;
    }
  }
  if (!stream && !(await openInput())) return;
  /* mentre si apriva l'ingresso può essere già partita */
  if (recording || recWait) return;
  let ti = tracks.findIndex(t => t.arm);
  if (ti < 0) {
    ti = sel;
    tracks[ti].arm = true;
    renderAll();
    wireInput();
  }
  if (playing) stop();
  recT = tracks[ti];
  recFrom = pos;
  recWait = true;
  let node;
  try {
    node = await pcmNode();
  } finally {
    recWait = false;
  }
  if (!node) {
    const mt =
      ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(m =>
        window.MediaRecorder?.isTypeSupported?.(m),
      ) || '';
    try {
      recorder = new MediaRecorder(stream, mt ? { mimeType: mt, audioBitsPerSecond: 256000 } : undefined);
    } catch (err) {
      status('Registrazione non supportata da questo browser.', 'err');
      return;
    }
    /* pezzi, canale e punto d'inizio sono di questa ripresa: la successiva può partire prima che arrivi */
    const chunks = [],
      t = recT,
      from = recFrom;
    recorder.ondataavailable = ev => {
      if (ev.data.size) chunks.push(ev.data);
    };
    recorder.onstop = async () => {
      try {
        placeRec(await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer()), from - recLat(), t);
      } catch (_) {
        status('Non sono riuscito a leggere la registrazione.', 'err');
      }
    };
  }
  if (!mon && !monOff) {
    autoMon = true;
    setMon(true);
  }
  recording = true;
  await play();
  if (node) pcmStart(node);
  else recorder.start(250);
  $('#rec').classList.add('on');
  status(
    mon
      ? "Registrazione: ti senti dall'uscita scelta (latenza ~" +
          Math.round(recLat() * 1000) +
          " ms). Il volume dell'ascolto è il cursore accanto al livello."
      : "Registrazione: ascolto di PRT spento, ti senti dall'ascolto diretto della scheda audio.",
    'ok',
  );
  checkSignal();
}
function endRec() {
  recording = false;
  $('#rec').classList.remove('on');
  if (midiRec) {
    finishMidiRec();
    return;
  }
  if (autoMon) {
    autoMon = false;
    setMon(false);
  }
  if (pcm) {
    const st = pcm;
    st.node.port.postMessage('stop');
    /* se il motore audio non risponde (contesto sospeso) si tiene quello che è già arrivato */
    setTimeout(() => pcmDone(st), 1500);
  } else if (recorder && recorder.state !== 'inactive') recorder.stop();
}
function pickCh(b) {
  let ch = $('#inCh').value;
  if (b.numberOfChannels > 1 && ch !== 'st') {
    /* se il canale scelto è muto e l'altro no, usa quello con il segnale */
    const pk = [0, 1].map(c => {
        const d = b.getChannelData(c);
        let p = 0;
        for (let i = 0; i < d.length; i += 4) p = Math.max(p, Math.abs(d[i]));
        return p;
      }),
      cur = ch === 'R' ? 1 : 0;
    if (pk[cur] < 0.003 && pk[1 - cur] >= 0.003) {
      ch = cur ? 'L' : 'R';
      setInCh(ch);
      setTimeout(
        () =>
          status(
            'Il microfono è su ' +
              (ch === 'R' ? 'In 2' : 'In 1') +
              ": ho usato quel canale per la ripresa e l'ho impostato.",
            'ok',
          ),
        0,
      );
    }
  }
  if (ch === 'st' || (b.numberOfChannels < 2 && ch === 'L')) return b;
  const c = ch === 'R' && b.numberOfChannels > 1 ? 1 : 0;
  const o = ctx.createBuffer(1, b.length, b.sampleRate);
  o.copyToChannel(b.getChannelData(c), 0);
  return o;
}
/* ---------- regions ---------- */
function peaks(buf) {
  const per = Math.max(1, Math.floor(buf.sampleRate / 200)),
    n = Math.ceil(buf.length / per),
    p = new Float32Array(n),
    chs = [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c));
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (const d of chs)
      for (let j = i * per, e = Math.min(d.length, j + per); j < e; j += 4) {
        const v = Math.abs(d[j]);
        if (v > m) m = v;
      }
    p[i] = m;
  }
  return p;
}
function addRegion(ti, buf, start, name) {
  const r = { buf, start, name, pk: peaks(buf) };
  tracks[ti].regions.push(r);
  selR = r;
  sel = ti;
  renderAll();
}
/* modifica regioni: taglio al cursore, bordi trascinabili, duplica, elimina (le modifiche audio creano nuovi buffer: annulla/ripeti restano validi) */
function sliceBuf(b, a, e) {
  const s0 = Math.max(0, Math.round(a * b.sampleRate)),
    s1 = Math.min(b.length, Math.round(e * b.sampleRate)),
    o = new AudioBuffer({
      numberOfChannels: b.numberOfChannels,
      length: Math.max(1, s1 - s0),
      sampleRate: b.sampleRate,
    });
  for (let c = 0; c < b.numberOfChannels; c++) o.copyToChannel(b.getChannelData(c).subarray(s0, s1), c);
  return o;
}
function cutApply(r) {
  if (!r.cut) return;
  const { a, b } = r.cut;
  delete r.cut;
  if (a <= 0.0005 && b >= r.buf.duration - 0.0005) return;
  r.buf = sliceBuf(r.buf, a, b);
  r.pk = peaks(r.buf);
  regBase(r);
}
/* dopo un taglio l'originale non corrisponde più al pezzo: i ritocchi ripartono da qui */
function regBase(r) {
  delete r.orig;
  delete r.ed;
}
function regTrack(r) {
  return tracks.findIndex(t => t.regions.includes(r));
}
function midiPart(r, a, b) {
  return r.notes
    .filter(n => n.t < b && n.t + n.d > a && n.t >= a - 1e-6)
    .map(n => ({ ...n, t: n.t - a, d: Math.min(n.d, b - n.t) }));
}
function splitRegion(r, t) {
  const ti = regTrack(r);
  if (ti < 0) return false;
  const off = t - r.start,
    len = rl(r);
  if (off < 0.01 || off > len - 0.01) return false;
  let r2;
  if (r.notes) {
    r2 = { ...r, start: t, len: len - off, notes: midiPart(r, off, len) };
    r.notes = midiPart(r, 0, off);
    r.len = off;
  } else {
    const b = r.buf;
    r2 = { ...r, start: t, buf: sliceBuf(b, off, b.duration) };
    r2.pk = peaks(r2.buf);
    r.buf = sliceBuf(b, 0, off);
    r.pk = peaks(r.buf);
    regBase(r);
    regBase(r2);
  }
  const L = tracks[ti].regions;
  L.splice(L.indexOf(r) + 1, 0, r2);
  selR = r2;
  return true;
}
function regSplit() {
  if (recNo('tagliare')) return;
  const t = now(),
    T = tracks[sel];
  let list = selR && regTrack(selR) >= 0 ? [selR] : [];
  if (!list.length && T) list = T.regions.filter(r => t > r.start && t < r.start + rl(r));
  const n = list.filter(r => splitRegion(r, t)).length;
  if (!n) {
    status(
      'Per tagliare: seleziona una regione e porta il cursore di riproduzione nel punto del taglio, poi premi S.',
      'err',
    );
    return;
  }
  if (playing) {
    stop();
    play();
  }
  renderAll();
  status(
    'Regione tagliata al cursore. Trascina i bordi per accorciarla, Canc per eliminare una parte.',
    'ok',
  );
}
function regDup() {
  if (!selR) return;
  const ti = regTrack(selR);
  if (ti < 0) return;
  const r = selR,
    c = { ...r, start: r.start + rl(r) };
  if (r.notes) c.notes = r.notes.map(n => ({ ...n }));
  if (r.co) c.co = r.co.map(n => ({ ...n }));
  tracks[ti].regions.push(c);
  selR = c;
  renderAll();
  status("Regione duplicata subito dopo l'originale.", 'ok');
}
function regDel() {
  if (!selR || recNo('eliminare una regione')) return;
  tracks.forEach(t => (t.regions = t.regions.filter(r => r !== selR)));
  selR = null;
  if (playing) {
    stop();
    play();
  }
  renderAll();
}
function edgeHit(x, y) {
  if (y < RH || AUT.on) return null;
  const ti = Math.floor((y - RH) / TH),
    T = tracks[ti];
  if (!T) return null;
  for (const r of [...T.regions].reverse()) {
    const x0 = r.start * pps - lanes.scrollLeft,
      x1 = x0 + rl(r) * pps;
    if (x1 - x0 < 16) continue;
    if (Math.abs(x - x0) <= 6) return { r, side: 'l', ti };
    if (Math.abs(x - x1) <= 6) return { r, side: 'r', ti };
  }
  return null;
}
function trimMove(t, alt) {
  const d = drag,
    r = d.r,
    s = snapT(t, alt),
    MIN = 0.02;
  if (r.notes) {
    if (d.side === 'r') r.len = Math.max(MIN, s - r.start);
    else {
      const ns = clamp(s, 0, d.s0 + d.l0 - MIN),
        dl = ns - d.s0;
      r.start = ns;
      r.len = d.l0 - dl;
      r.notes = d.n0.filter(n => n.t >= dl - 1e-6).map(n => ({ ...n, t: n.t - dl }));
    }
    return;
  }
  const c = r.cut;
  if (d.side === 'r') c.b = clamp(s - r.start + c.a, c.a + MIN, r.buf.duration);
  else {
    const na = clamp(d.a0 + (s - d.s0), 0, c.b - MIN);
    r.start = d.s0 + (na - d.a0);
    c.a = na;
  }
}
async function importFiles(files) {
  await ensure();
  for (const f of files) {
    try {
      const b = await ctx.decodeAudioData(await f.arrayBuffer());
      addRegion(sel, b, pos, f.name.replace(/\.[^.]+$/, ''));
      status('Importato: ' + f.name, 'ok');
    } catch (_) {
      status('Formato non leggibile: ' + f.name, 'err');
    }
  }
}
/* ---------- arrangement ---------- */
const cv = $('#cv'),
  lanes = $('#lanes'),
  cx = cv.getContext('2d');
function totalLen() {
  let m = 60;
  tracks.forEach(t => t.regions.forEach(r => (m = Math.max(m, r.start + rl(r) + 20))));
  return Math.max(m, now() + 20, C.b + 10);
}
const mix = (h, w, a) => {
  const p = s => parseInt(s, 16),
    c = [1, 3, 5].map(i => p(h.slice(i, i + 2)));
  return 'rgb(' + c.map(v => Math.round(v + (w - v) * a)).join(',') + ')';
};
function rr(x, y, w, h, r) {
  cx.beginPath();
  if (cx.roundRect) cx.roundRect(x, y, w, h, r);
  else cx.rect(x, y, w, h);
}
function draw() {
  RH = CHT.show ? RUL + 22 : RUL;
  {
    const rh = document.querySelector('.rh');
    if (rh && rh.style.height !== RH + 'px') rh.style.height = RH + 'px';
  }
  const W = lanes.clientWidth,
    H = RH + tracks.length * TH,
    dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== W * dpr || cv.height !== H * dpr) {
    cv.width = W * dpr;
    cv.height = H * dpr;
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
  }
  $('#spacer').style.width = totalLen() * pps + 'px';
  lanes.style.height = H + 'px';
  const sl = lanes.scrollLeft,
    b = beat(),
    bar = b * 4;
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cx.fillStyle = '#1b1b1d';
  cx.fillRect(0, 0, W, H);
  tracks.forEach((t, i) => {
    cx.fillStyle = i === sel ? '#232428' : '#1d1d1f';
    cx.fillRect(0, RH + i * TH, W, TH);
    cx.fillStyle = '#0d0d0e';
    cx.fillRect(0, RH + (i + 1) * TH - 1, W, 1);
  });
  const sub = pps * b >= 60 ? b / 4 : pps * b >= 14 ? b : bar * (pps * bar < 30 ? 4 : 1);
  for (let s = Math.floor(sl / pps / sub) * sub; s * pps - sl < W; s += sub) {
    const x = Math.round(s * pps - sl) + 0.5,
      k = s / bar,
      isBar = Math.abs(k - Math.round(k)) < 1e-6,
      isBeat = Math.abs(s / b - Math.round(s / b)) < 1e-6;
    cx.strokeStyle = isBar ? '#2f3034' : isBeat ? '#26272a' : '#212224';
    cx.beginPath();
    cx.moveTo(x, RH);
    cx.lineTo(x, H);
    cx.stroke();
  }
  cx.fillStyle = '#2b2b2e';
  cx.fillRect(0, 0, W, RUL);
  cx.fillStyle = '#232325';
  cx.fillRect(0, 0, W, CY);
  cx.fillStyle = '#0d0d0e';
  cx.fillRect(0, RH - 1, W, 1);
  cx.fillRect(0, CY, W, 1);
  if (C.b > C.a) {
    const x = C.a * pps - sl,
      w = (C.b - C.a) * pps;
    cx.fillStyle = C.on ? '#e8c547' : '#6b6436';
    rr(x, 1, w, CY - 2, 2);
    cx.fill();
    if (C.on) {
      cx.fillStyle = '#e8c54712';
      cx.fillRect(x, RH, w, H - RH);
    }
  }
  cx.font = '500 11px Inter,sans-serif';
  const lb = pps * bar >= 40 ? 1 : pps * bar >= 14 ? 4 : 8;
  for (let s = Math.ceil(sl / pps / bar) * bar; s * pps - sl < W; s += bar) {
    const x = Math.round(s * pps - sl) + 0.5,
      n = Math.round(s / bar) + 1;
    cx.fillStyle = '#6d6d72';
    cx.fillRect(x, RUL - 8, 1, 7);
    if ((n - 1) % lb === 0) {
      cx.fillStyle = '#c7c7cb';
      cx.fillText(String(n), x + 3, RUL - 11);
    }
    if (pps * b >= 12)
      for (let q = 1; q < 4; q++) {
        cx.fillStyle = '#4d4d52';
        cx.fillRect(Math.round(x + q * b * pps), RUL - 4, 1, 3);
      }
  }
  if (RH > RUL) chordDraw(W, sl);
  tracks.forEach((t, i) =>
    t.regions.forEach(r => {
      const x = r.start * pps - sl,
        w = rl(r) * pps,
        y = RH + i * TH + 2,
        h = TH - 5;
      if (x > W || x + w < 0) return;
      const s = r === selR;
      rr(x + 0.5, y + 0.5, w - 1, h - 1, 4);
      cx.fillStyle = mix(t.color, 0, s ? 0.35 : 0.5);
      cx.fill();
      cx.strokeStyle = s ? '#ffffff' : mix(t.color, 0, 0.2);
      cx.lineWidth = s ? 1.5 : 1;
      cx.stroke();
      cx.lineWidth = 1;
      cx.save();
      rr(x + 0.5, y + 0.5, w - 1, h - 1, 4);
      cx.clip();
      cx.fillStyle = t.color;
      cx.fillRect(x, y, w, 14);
      cx.fillStyle = '#141415';
      cx.font = '600 11px Inter,sans-serif';
      cx.fillText(r.name, x + 5, y + 11);
      if (r.notes) {
        let lo = 127,
          hi = 0;
        r.notes.forEach(n => {
          lo = Math.min(lo, n.n);
          hi = Math.max(hi, n.n);
        });
        const span = Math.max(12, hi - lo + 1),
          nh = Math.max(1.5, (h - 20) / span);
        cx.fillStyle = mix(t.color, 255, 0.6);
        r.notes.forEach(n => {
          if (n.t >= r.len) return;
          const nx = x + n.t * pps,
            nw = Math.max(2, Math.min(n.d, r.len - n.t) * pps - 1);
          if (nx > W || nx + nw < 0) return;
          cx.fillRect(nx, y + 16 + ((hi - n.n) / span) * (h - 20), nw, nh);
        });
        cx.restore();
        return;
      }
      const mid = y + 14 + (h - 14) / 2,
        amp = (h - 18) / 2,
        pk = r.pk,
        x0 = Math.max(0, Math.floor(-x)),
        x1 = Math.min(w, W - x);
      cx.fillStyle = mix(t.color, 255, 0.55);
      for (let px = x0; px < x1; px++) {
        const a = Math.floor((px / pps + (r.cut ? r.cut.a : 0)) * 200),
          bI = Math.max(a + 1, Math.floor(((px + 1) / pps + (r.cut ? r.cut.a : 0)) * 200));
        let m = 0;
        for (let k = a; k < bI && k < pk.length; k++) if (pk[k] > m) m = pk[k];
        const hh = Math.max(0.5, Math.min(1, m) * amp);
        cx.fillRect(x + px, mid - hh, 1, hh * 2);
      }
      cx.restore();
    }),
  );
  if (drag?.str) {
    const r = drag.r,
      i = regTrack(r),
      x = r.start * pps - sl,
      w = drag.l * pps;
    rr(x + 0.5, RH + i * TH + 2.5, w - 1, TH - 6, 4);
    cx.fillStyle = '#9cc2ff33';
    cx.fill();
    cx.strokeStyle = '#9cc2ff';
    cx.stroke();
    cx.fillStyle = '#ffffff';
    cx.font = '600 11px Inter,sans-serif';
    cx.fillText(
      Math.round((drag.l / edSrc(r).duration) * 100) + '% · ' + (drag.l / (beat() * 4)).toFixed(2).replace('.', ',') + ' battute',
      Math.max(4, x + w - 118),
      RH + i * TH + TH - 10,
    );
  }
  if (AUT.on) autoDraw(W, sl);
  if (recording && tracks.includes(recT)) {
    const x = recFrom * pps - sl,
      w = (now() - recFrom) * pps,
      y = RH + tracks.indexOf(recT) * TH + 2;
    rr(x, y, w, TH - 5, 4);
    cx.fillStyle = '#e5483d55';
    cx.fill();
    cx.fillStyle = '#e5483d';
    cx.fillRect(x, y, w, 14);
  }
  $('#ph').style.height = H - CY + 'px';
  drawHead();
  drawAt = performance.now();
}
/* la linea di ascolto si muove da sola: le tracce si ridisegnano solo quando cambiano */
let drawAt = 0,
  headX = null;
function drawHead() {
  const x = Math.round(now() * pps);
  if (x === headX) return;
  headX = x;
  $('#ph').style.transform = 'translateX(' + x + 'px)';
}
let drag = null;
/* un ciclo più corto ripartirebbe a ogni controllo del trasporto, cioè ogni 20 ms */
const CYC_MIN = 0.05;
const snapT = (t, alt) => {
  const m = $('#snap').value;
  if (alt || m === 'off') return t;
  const g = m === 'bar' ? beat() * 4 : m === 'beat' ? beat() : beat() / 4;
  return Math.round(t / g) * g;
};
cv.addEventListener('pointerdown', ev => {
  const r0 = cv.getBoundingClientRect(),
    x = ev.clientX - r0.left,
    y = ev.clientY - r0.top,
    t = (x + lanes.scrollLeft) / pps;
  if (y < CY) {
    const a = snapT(t);
    drag = { cyc: true, a };
    C.a = a;
    C.b = a;
    C.on = true;
    $('#cyc').classList.add('on');
    cv.setPointerCapture(ev.pointerId);
    draw();
    return;
  }
  if (y < RUL) {
    seek(t);
    return;
  }
  if (y < RH) {
    chordDown(ev, t);
    return;
  }
  const ti = Math.floor((y - RH) / TH);
  if (ti < 0 || ti >= tracks.length) return;
  if (AUT.on) {
    autoDown(ev, ti, x, y);
    return;
  }
  if (ev.button) return;
  const eh = edgeHit(x, y);
  if (eh) {
    const r = eh.r;
    selR = r;
    sel = eh.ti;
    /* Maiusc + bordo destro: il suono si allunga o si accorcia, senza tagliarlo e senza cambiare nota */
    if (ev.shiftKey && eh.side === 'r' && r.buf) {
      drag = { str: true, r, l: rl(r), l0: rl(r) };
      cv.setPointerCapture(ev.pointerId);
      renderAll();
      return;
    }
    if (recNo('accorciare o allungare una regione')) {
      renderAll();
      return;
    }
    if (playing) stop();
    if (r.buf) r.cut = { a: 0, b: r.buf.duration };
    drag = {
      trim: true,
      r,
      side: eh.side,
      s0: r.start,
      a0: 0,
      l0: rl(r),
      n0: r.notes ? r.notes.map(n => ({ ...n })) : null,
    };
    cv.setPointerCapture(ev.pointerId);
    renderAll();
    return;
  }
  const hit = [...tracks[ti].regions].reverse().find(r => t >= r.start && t <= r.start + rl(r));
  selR = hit || null;
  sel = ti;
  if (hit) {
    drag = { r: hit, dx: t - hit.start };
    cv.setPointerCapture(ev.pointerId);
  } else seek(t);
  renderAll();
});
cv.addEventListener('pointermove', ev => {
  if (!drag) {
    const r0 = cv.getBoundingClientRect();
    cv.style.cursor = edgeHit(ev.clientX - r0.left, ev.clientY - r0.top) ? 'ew-resize' : '';
    return;
  }
  const r0 = cv.getBoundingClientRect(),
    t = (ev.clientX - r0.left + lanes.scrollLeft) / pps;
  if (drag.str) {
    const d = edSrc(drag.r).duration;
    drag.l = clamp(snapT(t, ev.altKey) - drag.r.start, d * EDL.t[0], d * EDL.t[1]);
    draw();
    return;
  }
  if (drag.trim) {
    trimMove(t, ev.altKey);
    draw();
    renderInsp();
    return;
  }
  if (drag.cyc) {
    const s = snapT(t);
    C.a = Math.min(drag.a, s);
    C.b = Math.max(drag.a, s);
    draw();
    return;
  }
  if (drag.auto) {
    autoMove(ev, r0);
    return;
  }
  if (drag.ch) {
    chordMove(ev, t);
    return;
  }
  drag.r.start = Math.max(0, snapT(t - drag.dx, ev.altKey));
  draw();
  renderInsp();
});
cv.addEventListener('pointerup', () => {
  if (drag?.auto) {
    tip.style.display = 'none';
    AUT.hot = null;
    draw();
  }
  if (drag?.ch) chordUp();
  if (drag?.str) {
    const { r, l, l0 } = drag;
    drag = null;
    draw();
    if (Math.abs(l - l0) > 0.002) {
      status('Allungo «' + r.name + '»…');
      edApply(r, { ...edOf(r), t: l / edSrc(r).duration }).then(ok => {
        if (ok) status('«' + r.name + '» ora dura ' + l.toFixed(2) + ' s, con la stessa nota.', 'ok');
      });
    }
    return;
  }
  if (drag?.trim) {
    cutApply(drag.r);
    drag = null;
    renderAll();
    return;
  }
  if (drag?.cyc && C.b - C.a < CYC_MIN) {
    C.on = false;
    $('#cyc').classList.remove('on');
  }
  drag = null;
  draw();
});
cv.addEventListener('dblclick', ev => {
  const r0 = cv.getBoundingClientRect(),
    y = ev.clientY - r0.top,
    t = (ev.clientX - r0.left + lanes.scrollLeft) / pps;
  if (y < RH) {
    if (y >= RUL) chordAdd(t);
    return;
  }
  if (AUT.on) return;
  const ti = Math.floor((y - RH) / TH),
    tr = tracks[ti];
  if (!tr) return;
  const hit = [...tr.regions].reverse().find(r => t >= r.start && t <= r.start + rl(r));
  if (hit?.notes) {
    openRoll(ti, hit);
    return;
  }
  if (hit) {
    openSound(ti, hit);
    return;
  }
  if (tr.inst) {
    const r = {
      start: snapT(Math.floor(t / (beat() * 4)) * beat() * 4),
      len: beat() * 16,
      notes: [],
      name: 'MIDI ' + (tr.regions.length + 1),
    };
    tr.regions.push(r);
    selR = r;
    sel = ti;
    renderAll();
    openRoll(ti, r);
  }
});
lanes.addEventListener('scroll', draw);
cv.addEventListener('contextmenu', ev => {
  const y = ev.clientY - cv.getBoundingClientRect().top;
  if (AUT.on || (y >= RUL && y < RH)) ev.preventDefault();
});
new ResizeObserver(draw).observe(lanes);
lanes.addEventListener(
  'scroll',
  () => {
    if (!playing || followOff || Math.abs(lanes.scrollLeft - autoSL) < 3) return;
    followOff = true;
    status(
      'Vista libera: la riproduzione continua. Clicca sul righello o premi Play per tornare a seguire il cursore.',
      'ok',
    );
  },
  { passive: true },
);
function setZoom(v) {
  const c = now();
  pps = +v;
  $('#zoom').value = v;
  draw();
  lanes.scrollLeft = Math.max(0, c * pps - lanes.clientWidth / 3);
  autoSL = lanes.scrollLeft;
}
/* ---------- controls ---------- */
const esc = s =>
  String(s).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const tip = $('#tip');
const showTip = (e, t) => {
  tip.textContent = t;
  tip.style.display = 'block';
  tip.style.left = e.clientX + 14 + 'px';
  tip.style.top = e.clientY - 26 + 'px';
};
const P = (a, r) => {
  const q = (a * Math.PI) / 180;
  return (30 + r * Math.sin(q)).toFixed(2) + ' ' + (30 - r * Math.cos(q)).toFixed(2);
};
const arc = (a0, a1, r) =>
  a1 - a0 < 0.5 ? '' : `M${P(a0, r)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${P(a1, r)}`;
function knob(d, obj, onCh) {
  const w = el('div', 'kn ' + (d.sz || ''));
  const sk = d.skin || 'gr',
    def = d.def != null ? d.def : d.min < 0 && d.max > 0 ? 0 : obj[d.k];
  w.innerHTML =
    `<div class="dial" tabindex="0" role="slider"><svg viewBox="0 0 60 60"><path d="${arc(-135, 135, 26)}" fill="none" stroke="#00000070" stroke-width="4" stroke-linecap="round"/><path class="va" fill="none" stroke-width="4" stroke-linecap="round"/><circle cx="30" cy="31.5" r="19.5" fill="#0006"/><circle cx="30" cy="30" r="19" fill="url(#kg-${sk})"/><circle cx="30" cy="30" r="19" fill="none" stroke="#000a"/><line x1="30" y1="22" x2="30" y2="13" stroke="${sk === 'st' || sk === 'au' ? '#222' : '#f2f2f2'}" stroke-width="2.6" stroke-linecap="round"/></svg></div>` +
    (d.nolab ? '' : `<span class="kv"></span><span class="kl"></span>`);
  const dial = w.firstChild,
    va = w.querySelector('.va'),
    ln = w.querySelector('line');
  dial.setAttribute('aria-label', d.l);
  dial.title = d.l;
  va.setAttribute('stroke', d.c || '#7fb0ff');
  if (!d.nolab) w.querySelector('.kl').textContent = d.l;
  const toN = v => (d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min));
  const fromN = n => {
    n = clamp(n);
    let v = d.log ? d.min * Math.pow(d.max / d.min, n) : d.min + n * (d.max - d.min);
    if (d.step) v = Math.round(v / d.step) * d.step;
    return v;
  };
  const paint = () => {
    const n = clamp(toN(obj[d.k])),
      a = -135 + 270 * n,
      a0 = d.bi ? 0 : -135;
    va.setAttribute('d', arc(Math.min(a0, a), Math.max(a0, a), 26));
    ln.setAttribute('transform', `rotate(${a} 30 30)`);
    const txt = d.f(obj[d.k]);
    dial.setAttribute('aria-valuetext', txt);
    if (!d.nolab) w.querySelector('.kv').textContent = txt;
  };
  const set = (v, e) => {
    obj[d.k] = v;
    onCh(d.k);
    refresh();
    if (e) showTip(e, d.l + ' ' + d.f(v));
  };
  let y0 = 0,
    n0 = 0;
  dial.addEventListener('pointerdown', ev => {
    ev.stopPropagation();
    y0 = ev.clientY;
    n0 = toN(obj[d.k]);
    dial.setPointerCapture(ev.pointerId);
    showTip(ev, d.l + ' ' + d.f(obj[d.k]));
    dial.onpointermove = e2 => set(fromN(n0 + (y0 - e2.clientY) / (e2.shiftKey ? 700 : 170)), e2);
  });
  dial.addEventListener('pointerup', () => {
    dial.onpointermove = null;
    tip.style.display = 'none';
  });
  dial.addEventListener('dblclick', () => set(def));
  dial.addEventListener('keydown', ev => {
    const s = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02 }[ev.key];
    if (s) {
      ev.preventDefault();
      set(fromN(toN(obj[d.k]) + s));
    }
  });
  dial.addEventListener(
    'wheel',
    ev => {
      ev.preventDefault();
      set(fromN(toN(obj[d.k]) - Math.sign(ev.deltaY) * 0.02), ev);
      clearTimeout(dial.tt);
      dial.tt = setTimeout(() => (tip.style.display = 'none'), 600);
    },
    { passive: false },
  );
  reg(w, paint);
  return w;
}
function fader(obj, key, onCh, label) {
  const w = el('div', 'fd');
  w.innerHTML =
    '<div class="sc"></div><div class="ft" tabindex="0" role="slider"><div class="rail"><div class="cap"></div></div></div><canvas></canvas>';
  const sc = w.querySelector('.sc'),
    ft = w.querySelector('.ft'),
    rail = w.querySelector('.rail'),
    cap = w.querySelector('.cap');
  ft.setAttribute('aria-label', label);
  [6, 0, -6, -12, -20, -30, -40, -60].forEach(d => {
    const s = el('span', null, d > 0 ? '+' + d : String(d));
    s.dataset.d = d;
    s.style.top = (1 - db2pos(d)) * 100 + '%';
    sc.append(s);
  });
  scRO.observe(sc);
  const set = (v, e) => {
    obj[key] = clamp(v);
    onCh();
    refresh();
    if (e) showTip(e, label + ' ' + fdb(pos2db(obj[key])) + ' dB');
  };
  let y0 = 0,
    v0 = 0;
  ft.addEventListener('pointerdown', ev => {
    ev.stopPropagation();
    const r = rail.getBoundingClientRect();
    ft.setPointerCapture(ev.pointerId);
    if (ev.target !== cap) set(1 - (ev.clientY - r.top) / r.height, ev);
    y0 = ev.clientY;
    v0 = obj[key];
    ft.onpointermove = e2 => set(v0 - ((e2.clientY - y0) / r.height) * (e2.shiftKey ? 0.2 : 1), e2);
  });
  ft.addEventListener('pointerup', () => {
    ft.onpointermove = null;
    tip.style.display = 'none';
  });
  ft.addEventListener('dblclick', () => set(db2pos(0)));
  ft.addEventListener('keydown', ev => {
    const s = { ArrowUp: 0.01, ArrowDown: -0.01, PageUp: 0.05, PageDown: -0.05 }[ev.key];
    if (s) {
      ev.preventDefault();
      set(obj[key] + s);
    }
  });
  reg(w, () => {
    cap.style.top = (1 - obj[key]) * 100 + '%';
    ft.setAttribute('aria-valuetext', fdb(pos2db(obj[key])) + ' dB');
  });
  w.mt = w.querySelector('canvas');
  return w;
}
function cullScale(sc) {
  const H = sc.clientHeight;
  if (!H) return;
  const placed = [];
  [0, -60, -12, -30, 6, -6, -20, -40].forEach(d => {
    const sp = sc.querySelector(`[data-d="${d}"]`),
      y = (1 - db2pos(d)) * H,
      ok = placed.every(q => Math.abs(q - y) >= 12);
    sp.style.visibility = ok ? 'visible' : 'hidden';
    if (ok) placed.push(y);
  });
}
const cullAll = () => document.querySelectorAll('.fd .sc').forEach(cullScale);
const scRO = new ResizeObserver(es => es.forEach(e => cullScale(e.target)));
addEventListener('resize', cullAll);
let meters = [];
function drawMeter(m) {
  const c = m.c;
  if (!c.isConnected) return false;
  const H = c.clientHeight,
    W = c.clientWidth;
  if (!H) return true;
  if (c.height !== H || c.width !== W) {
    c.width = W;
    c.height = H;
    m.vis = m.gr = null;
  }
  const ans = m.an(),
    horiz = W > H,
    n = ans ? ans.length : 1,
    bw = horiz ? W : (W - 1) / n - 1,
    lv = [];
  let top = -Infinity;
  for (let k = 0; k < n; k++) {
    let pk = 0;
    if (ans) {
      const a = ans[k],
        d = m.buf || (m.buf = new Float32Array(a.fftSize));
      a.getFloatTimeDomainData(d);
      for (let j = 0; j < d.length; j++) {
        const v = Math.abs(d[j]);
        if (v > pk) pk = v;
      }
    }
    const db = 20 * Math.log10(pk + 1e-9);
    top = Math.max(top, db);
    const p = clamp(db2pos(Math.min(6, db)));
    lv.push(
      horiz ? Math.round((W * p) / db2pos(6)) + (db > -0.1 ? '#e5483d' : db > -12 ? '#e8c547' : '#4cc764') : Math.round(H * p),
    );
  }
  /* uguale a prima: niente da ridisegnare */
  const vis = lv.join();
  if (vis !== m.vis) {
    m.vis = vis;
    const g = c.getContext('2d');
    g.fillStyle = '#0b0b0c';
    g.fillRect(0, 0, W, H);
    if (horiz)
      lv.forEach(v => {
        const [w, col] = v.split('#');
        g.fillStyle = '#' + col;
        g.fillRect(0, 0, +w, H);
      });
    else {
      if (!m.gr) {
        m.gr = g.createLinearGradient(0, H, 0, 0);
        m.gr.addColorStop(0, '#2fae4e');
        m.gr.addColorStop(db2pos(-12), '#7fd04f');
        m.gr.addColorStop(db2pos(-6), '#e8c547');
        m.gr.addColorStop(db2pos(0), '#e5483d');
      }
      g.fillStyle = m.gr;
      lv.forEach((h, k) => g.fillRect(1 + k * (bw + 1), H - h, bw, h));
      g.fillStyle = '#0b0b0c';
      for (let y = H - 3; y > 0; y -= 3) g.fillRect(0, y, W, 1);
    }
  }
  if (m.pk && top > (m.hold ?? -Infinity)) {
    m.hold = top;
    m.pk.textContent = fdb(top);
    m.pk.classList.toggle('clip', top > 0);
  }
  return true;
}
/* ---------- strips (mixer + inspector) ---------- */
const pct = v => Math.round(v * 100) + '%',
  hz = v => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' kHz' : Math.round(v) + ' Hz'),
  dB = v => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB',
  panF = v => (Math.abs(v) < 0.02 ? 'C' : (v < 0 ? 'S' : 'D') + Math.round(Math.abs(v) * 64));
const BUS = {
  rev: { name: 'Riverbero', color: '#9b8cff', obj: R, ap: () => applyRev(E), an: () => E?.rAn },
  dly: { name: 'Delay', color: '#e0a43a', obj: D, ap: () => applyDly(E), an: () => E?.dAn },
  mst: {
    name: 'Stereo Out',
    color: '#b9b9be',
    obj: M,
    ap: () => E && E.master.gain.setTargetAtTime(pg(M.bus), ctx.currentTime, 0.02),
    an: () => E?.an,
  },
};
const busName = k => M.nomi[k] || BUS[k].name;
function strip(kind, i) {
  const s = el('div', 'strip' + (kind === 'mst' ? ' mst' : '')),
    t = kind === 'tr' ? tracks[i] : null,
    B = BUS[kind];
  if (t && i === sel) s.classList.add('sel');
  if (t) {
    const c = el('canvas', 'eqt');
    c.width = 176;
    c.height = 48;
    c.title = 'Apri EQ';
    c.onclick = () => openPlug('eq', i);
    s.append(c);
    reg(c, () => drawEQ(c, t, true));
  } else s.append(el('div', 'eqt ph'));
  s.append(el('div', 'lab', 'Insert'));
  const box = el('div', 'ins');
  s.append(box);
  const ins = t
    ? [
        ['eq', 'EQ', () => t.eq.on],
        ['cp', 'Compressore', () => t.cp.on],
        ['sat', 'Saturazione', () => t.sat.on],
      ]
    : kind === 'mst'
      ? [['lim', 'Limiter', () => true]]
      : [[kind, B.name, () => B.obj.on]];
  if (t?.inst) {
    const b = el('button', 'slot inst');
    b.innerHTML = '<i></i>';
    b.append(INST[t.inst.k].n);
    b.title = 'Apri lo strumento';
    b.onclick = ev => {
      ev.stopPropagation();
      openInst(i);
    };
    box.append(b);
  }
  ins.forEach(([k, l, on]) => {
    const b = el('button', 'slot');
    b.innerHTML = '<i></i>';
    b.append(l);
    if (k !== 'lim')
      b.onclick = ev => {
        ev.stopPropagation();
        openPlug(k, i);
      };
    reg(b, () => b.classList.toggle('off', !on()));
    box.append(b);
  });
  const scp = t ? i : kind === 'mst' ? 'm' : null;
  if (scp != null) {
    fxList(scp).forEach(p => {
      const b = el('button', 'slot');
      b.innerHTML = '<i></i>';
      b.append(FX[p.k].n);
      b.title = FX[p.k].s;
      b.onclick = ev => {
        ev.stopPropagation();
        openFx(scp, p);
      };
      reg(b, () => b.classList.toggle('off', !p.on));
      box.append(b);
    });
    const a = el('button', 'slot add', '+ Plugin');
    a.setAttribute('aria-label', 'Aggiungi plugin');
    a.onclick = ev => {
      ev.stopPropagation();
      addMenu(a, scp);
    };
    box.append(a);
  }
  s.append(el('div', 'lab', t ? 'Send' : ' '));
  if (t)
    [
      ['rev', 'Riverbero', '#9b8cff'],
      ['dly', 'Delay', '#e0a43a'],
    ].forEach(([k, l, c]) => {
      const r = el('div', 'send');
      r.append(
        el('span', null, l),
        knob({ k, l: 'Send ' + l, min: 0, max: 1, f: pct, c, sz: 'xs', nolab: 1 }, t, () => applyTrack(E, i)),
      );
      s.append(r);
    });
  else s.append(el('div', 'send', ' '), el('div', 'send', ' '));
  const pn = el('div', 'pan');
  if (t)
    pn.append(
      knob({ k: 'pan', l: 'Pan', min: -1, max: 1, bi: 1, f: panF, sz: 's', nolab: 1 }, t, () =>
        applyTrack(E, i),
      ),
    );
  else pn.style.height = '32px';
  s.append(pn);
  const ro = el('div', 'ro'),
    vd = el('span'),
    pk = el('span', 'pk', '-∞');
  pk.title = 'Picco (clic per azzerare)';
  ro.append(vd, pk);
  s.append(ro);
  const obj = t || B.obj,
    key = t ? 'vol' : 'bus';
  reg(vd, () => (vd.textContent = fdb(pos2db(obj[key]))));
  const fd = fader(obj, key, t ? () => applyTrack(E, i) : B.ap, (t ? t.name : busName(kind)) + ' volume');
  s.append(fd);
  const m = { c: fd.mt, pk, an: t ? () => E?.tr[i]?.an : B.an };
  pk.onclick = ev => {
    ev.stopPropagation();
    m.hold = -Infinity;
    pk.textContent = '-∞';
    pk.classList.remove('clip');
  };
  meters.push(m);
  const bt = el('div', 'bt');
  if (t) {
    [
      ['m', 'mute', 'M', 'Muto'],
      ['s', 'solo', 'S', 'Solo'],
      ['r', 'arm', 'R', 'Arma registrazione'],
    ].forEach(([c, k, l, ti]) => {
      const b = el('button', c, l);
      b.title = ti;
      b.onclick = ev => {
        ev.stopPropagation();
        toggle(i, k);
      };
      reg(b, () => b.classList.toggle('on', t[k]));
      bt.append(b);
    });
  } else bt.style.height = '18px';
  s.append(bt);
  const np = el('div', 'np', t ? t.name : busName(kind));
  np.style.background = t ? safeCol(t.color) : B.color;
  s.append(np);
  np.title = t ? 'Doppio clic: cambia nome · clic destro: personalizza' : 'Doppio clic: cambia nome';
  np.ondblclick = ev => {
    ev.stopPropagation();
    inlineRename(np, t ? i : kind);
  };
  if (t) {
    s.oncontextmenu = ev => {
      ev.preventDefault();
      chanMenu(ev, i);
    };
  }
  if (t)
    s.onclick = () => {
      if (sel !== i) {
        sel = i;
        renderAll();
      }
    };
  return s;
}
function toggle(i, k) {
  const t = tracks[i];
  if (k === 'arm') {
    const v = !t.arm;
    tracks.forEach(x => (x.arm = false));
    t.arm = v;
    if (ctx) wireInput();
  } else t[k] = !t[k];
  tracks.forEach((_, j) => applyTrack(E, j));
  refresh();
}
function renderMix() {
  const m = $('#mix');
  m.innerHTML = '';
  tracks.forEach((_, i) => m.append(strip('tr', i)));
  m.append(el('div', 'gap'), strip('rev'), strip('dly'), strip('mst'));
}
function renderInsp() {
  const t = tracks[sel];
  if (!t) return;
  $('#iTitle').textContent = 'Traccia: ' + t.name;
  const r = selR && t.regions.includes(selR) ? selR : null,
    g = $('#iReg');
  g.innerHTML = '';
  const b = beat(),
    bb = x => {
      const q = x / b;
      return Math.floor(q / 4) + 1 + ' ' + ((Math.floor(q) % 4) + 1) + ' ' + ((Math.floor(q * 4) % 4) + 1);
    };
  [
    ['Regione', r ? r.name : 'nessuna'],
    ['Posizione', r ? bb(r.start) : '-'],
    ['Lunghezza', r ? rl(r).toFixed(2) + ' s' : '-'],
    [
      'Canali',
      r ? (r.notes ? r.notes.length + ' note MIDI' : r.buf.numberOfChannels > 1 ? 'stereo' : 'mono') : '-',
    ],
  ].forEach(([a, v]) => g.append(el('span', null, a), el('span', null, v)));
  {
    const tl = el('div', 'itools'),
      B2 = (l, f) => {
        const b = el('button', null, l);
        b.onclick = f;
        tl.append(b);
      };
    B2('Canale…', () => openChan(sel));
    if (t.inst) B2('Apri ' + INST[t.inst.k].n, () => openInst(sel));
    if (r?.notes) B2('Editor note', () => openRoll(sel, r));
    if (r) {
      B2('Taglia al cursore (S)', regSplit);
      B2('Duplica (D)', regDup);
      B2('Elimina (Canc)', regDel);
    }
    if (r?.buf) {
      B2('Modifica suono…', () => openSound(sel, r));
      B2('Intonatore…', () => openTune(sel, r));
      B2('Restauro…', () => openRestore(sel, r));
      B2('Separa stem…', () => openStems(sel, r));
      B2('Converti in MIDI…', () => openA2M(sel, r));
    }
    if (t.inst && !r?.notes)
      B2('Nuova regione MIDI', () => {
        const nr = { start: snapT(pos), len: beat() * 16, notes: [], name: 'MIDI ' + (t.regions.length + 1) };
        t.regions.push(nr);
        selR = nr;
        renderAll();
        openRoll(sel, nr);
      });
    if (tl.childNodes.length) g.append(tl);
  }
  const st = $('#iStr');
  if (st.dataset.k !== String(sel) + '|' + tracks.length) {
    st.innerHTML = '';
    st.append(strip('tr', sel), strip('mst'));
    st.dataset.k = sel + '|' + tracks.length;
  }
}
const ICON = {
  key: 'M1 2h14v12H1zm1.5 1.5v9h2V9H4V3.5zm3.5 0V9h-.5v3.5h2V9H7V3.5zm3 0V9h-.5v3.5h2V9H10V3.5zm3 0V9h-.5v3.5h1.5v-9z',
  voce: 'M8 1a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-5 0v-4A2.5 2.5 0 0 1 8 1zM4 7h1a3 3 0 0 0 6 0h1a4 4 0 0 1-3.5 4V13H11v1.5H5V13h2.5v-2A4 4 0 0 1 4 7z',
  audio: 'M1 7h1.5v2H1zm3-3h1.5v8H4zm3-3h1.5v14H7zm3 4h1.5v6H10zm3 1h1.5v4H13z',
};
function renderHeads() {
  $('#heads').innerHTML = '';
  tracks.forEach((t, i) => {
    const h = el('div', 'th' + (i === sel ? ' sel' : ''));
    h.innerHTML = `<span class="tn">${i + 1}</span><i class="tc" style="background:${safeCol(t.color)}"></i><svg viewBox="0 0 16 16"><path d="${iconPath(t, i)}"/></svg><div class="nm"><input class="tname" aria-label="Nome traccia ${i + 1}"><span class="tb"></span></div><input type="range" class="tv" min="0" max="1" step=".005" aria-label="Volume traccia ${i + 1}"><canvas></canvas>`;
    const nm = h.querySelector('.tname');
    nm.value = t.name;
    nm.oninput = () => {
      t.name = nm.value;
      renderMix();
      renderInsp();
      $('#iStr').dataset.k = '';
    };
    const tb = h.querySelector('.tb');
    [
      ['m', 'mute', 'M'],
      ['s', 'solo', 'S'],
      ['r', 'arm', 'R'],
    ].forEach(([c, k, l]) => {
      const b = el('button', c, l);
      b.onclick = ev => {
        ev.stopPropagation();
        toggle(i, k);
      };
      reg(b, () => b.classList.toggle('on', t[k]));
      tb.append(b);
    });
    const tv = h.querySelector('.tv');
    tv.oninput = () => {
      t.vol = +tv.value;
      applyTrack(E, i);
      refresh();
    };
    reg(tv, () => {
      tv.value = t.vol;
    });
    meters.push({ c: h.querySelector('canvas'), an: () => E?.tr[i]?.an });
    h.onclick = () => {
      if (sel !== i) {
        sel = i;
        renderAll();
      }
    };
    h.oncontextmenu = ev => {
      ev.preventDefault();
      chanMenu(ev, i);
    };
    h.title = (t.note ? t.note + '\n' : '') + 'Clic destro: rinomina, colore, icona, ordine';
    if (AUT.on) h.querySelector('.nm').append(autoSel(t));
    const sp = el('div', 'thsp');
    sp.title = "Trascina per cambiare l'altezza delle tracce · doppio clic: altezza iniziale";
    h.append(sp);
    $('#heads').append(h);
  });
}
function renderAll() {
  meters = meters.filter(m => m.c.isConnected);
  renderHeads();
  renderMix();
  renderInsp();
  refresh();
  draw();
  cullAll();
}
/* ---------- plugin windows ---------- */
const gctx = new OfflineAudioContext(1, 128, 44100),
  GB = ['highpass', 'lowshelf', 'peaking', 'highshelf'].map(t => {
    const b = gctx.createBiquadFilter();
    b.type = t;
    return b;
  });
const FQ = new Float32Array(240).map((_, i) => 20 * Math.pow(1000, i / 239)),
  mg = new Float32Array(240),
  ph = new Float32Array(240),
  tot = new Float32Array(240);
function eqResp(t) {
  tot.fill(0);
  const e = t.eq,
    on = e.on;
  GB[0].frequency.value = on ? e.hp : 10;
  GB[0].Q.value = 0.707;
  GB[1].frequency.value = e.lf;
  GB[1].gain.value = on ? e.lo : 0;
  GB[2].frequency.value = e.mf;
  GB[2].Q.value = e.q;
  GB[2].gain.value = on ? e.mid : 0;
  GB[3].frequency.value = e.hf;
  GB[3].gain.value = on ? e.hi : 0;
  GB.forEach(b => {
    b.getFrequencyResponse(FQ, mg, ph);
    for (let i = 0; i < 240; i++) tot[i] += 20 * Math.log10(mg[i] + 1e-9);
  });
  return tot;
}
function box(c, mini) {
  const W = c.width,
    H = c.height,
    x0 = mini ? 0 : 40,
    x1 = mini ? W : W - 12,
    y0 = mini ? 3 : 12,
    y1 = mini ? H - 3 : H - 30,
    ym = (y0 + y1) / 2,
    hh = (y1 - y0) / 2,
    lg = Math.log(1000);
  return {
    W,
    H,
    x0,
    x1,
    y0,
    y1,
    X: f => x0 + (Math.log(f / 20) / lg) * (x1 - x0),
    Y: d => ym - (d / 24) * hh,
    iF: x => clamp(20 * Math.pow(1000, (x - x0) / (x1 - x0)), 20, 20000),
    iD: y => ((ym - y) / hh) * 24,
  };
}
function hpos(b, t, h) {
  const r = eqResp(t),
    x = b.X(t.eq[h.f]);
  if (h.g) return [x, b.Y(t.eq[h.g])];
  const i = clamp(Math.round(((x - b.x0) / (b.x1 - b.x0)) * 239), 0, 239);
  return [x, b.Y(clamp(r[i], -24, 24))];
}
function drawEQ(c, t, mini, spec) {
  const b = box(c, mini),
    g = c.getContext('2d');
  g.fillStyle = '#101113';
  g.fillRect(0, 0, b.W, b.H);
  if (!mini) {
    g.font = '500 20px Inter,sans-serif';
    g.textBaseline = 'middle';
    g.fillStyle = '#16171a';
    g.fillRect(0, b.y1, b.W, b.H - b.y1);
    [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach(f => {
      const x = Math.round(b.X(f)) + 0.5;
      g.strokeStyle = '#222428';
      g.beginPath();
      g.moveTo(x, b.y0);
      g.lineTo(x, b.y1);
      g.stroke();
      g.fillStyle = '#7a7c82';
      g.textAlign = 'center';
      g.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x, (b.y1 + b.H) / 2);
    });
    [-18, -12, -6, 0, 6, 12, 18].forEach(d => {
      const y = Math.round(b.Y(d)) + 0.5;
      g.strokeStyle = d ? '#222428' : '#3a3c42';
      g.beginPath();
      g.moveTo(b.x0, y);
      g.lineTo(b.x1, y);
      g.stroke();
      g.fillStyle = '#7a7c82';
      g.textAlign = 'right';
      g.fillText((d > 0 ? '+' : '') + d, b.x0 - 8, y);
    });
    g.textAlign = 'start';
    g.textBaseline = 'alphabetic';
    g.save();
    g.beginPath();
    g.rect(b.x0, b.y0 - 8, b.x1 - b.x0 + 8, b.y1 - b.y0 + 8);
    g.clip();
  }
  if (spec) {
    const a = spec,
      d = a.buf2 || (a.buf2 = new Float32Array(a.frequencyBinCount));
    a.getFloatFrequencyData(d);
    const sr = a.context.sampleRate;
    g.beginPath();
    g.moveTo(b.x0, b.y1);
    for (let x = b.x0; x <= b.x1; x += 2) {
      const f = b.iF(x),
        bin = Math.min(d.length - 1, Math.round((f / (sr / 2)) * d.length)),
        v = clamp((d[bin] + 100) / 90);
      g.lineTo(x, b.y1 - v * (b.y1 - b.y0) * 0.85);
    }
    g.lineTo(b.x1, b.y1);
    g.fillStyle = '#ffffff12';
    g.fill();
  }
  const r = eqResp(t);
  g.beginPath();
  for (let i = 0; i < 240; i++) {
    const x = b.x0 + (i / 239) * (b.x1 - b.x0),
      y = b.Y(clamp(r[i], -24, 24));
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.strokeStyle = t.eq.on ? (mini ? t.color : '#f2f2f2') : '#666';
  g.lineWidth = mini ? 1.2 : 3;
  g.stroke();
  g.lineTo(b.x1, b.Y(0));
  g.lineTo(b.x0, b.Y(0));
  g.fillStyle = t.eq.on ? (mini ? t.color + '33' : '#7fb0ff26') : '#ffffff08';
  g.fill();
  g.lineWidth = 1;
  if (!mini) {
    EQH.forEach(h => {
      const p = hpos(b, t, h);
      g.beginPath();
      g.arc(p[0], p[1], 10, 0, 7);
      g.fillStyle = h.c;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = '#000';
      g.stroke();
      g.lineWidth = 1;
    });
    g.restore();
  }
}
const EQH = [
  { f: 'hp', c: '#9aa0a8' },
  { f: 'lf', g: 'lo', c: '#e2574c' },
  { f: 'mf', g: 'mid', c: '#e8c547' },
  { f: 'hf', g: 'hi', c: '#4aa3df' },
];
const PRE = {
  eq: {
    Predefinito: { hp: 30, lf: 120, lo: 0, mf: 1800, mid: 0, q: 0.9, hf: 8000, hi: 0 },
    'Voce presente': { hp: 90, lf: 180, lo: -2, mf: 3000, mid: 3, q: 1.1, hf: 9000, hi: 4 },
    'Voce calda': { hp: 70, lf: 200, lo: 2, mf: 500, mid: -2.5, q: 1.2, hf: 10000, hi: 1.5 },
    'Togli rimbombo': { hp: 120, lf: 250, lo: -4, mf: 400, mid: -3, q: 1.4, hf: 8000, hi: 0 },
  },
  cp: {
    Predefinito: { thr: -18, ratio: 3, att: 10, rel: 150, knee: 6, mk: 0 },
    'Voce costante': { thr: -24, ratio: 4, att: 5, rel: 120, knee: 8, mk: 6 },
    Schiaccia: { thr: -32, ratio: 12, att: 1, rel: 80, knee: 2, mk: 12 },
    Morbido: { thr: -14, ratio: 2, att: 25, rel: 250, knee: 12, mk: 2 },
  },
  sat: { Pulito: { drive: 0, out: 0 }, Calore: { drive: 0.3, out: -2 }, Spinto: { drive: 0.7, out: -5 } },
  rev: {
    'Piccola stanza': { type: 'stanza', decay: 0.8, pre: 5, size: 0.3, damp: 0.6, lo: 150, hi: 7000 },
    'Sala da concerto': { type: 'sala', decay: 3.2, pre: 20, size: 0.6, damp: 0.55, lo: 120, hi: 9000 },
    'Lamiera luminosa': { type: 'plate', decay: 2.2, pre: 10, size: 0.4, damp: 0.3, lo: 200, hi: 12000 },
    Cattedrale: { type: 'infinito', decay: 8, pre: 40, size: 1, damp: 0.5, lo: 180, hi: 7000 },
  },
  dly: {
    'Eco voce': { sync: true, div: 0.75, fb: 0.35, tone: 3500, wob: 0.25 },
    Slapback: { sync: false, ms: 110, fb: 0.1, tone: 4000, wob: 0.3 },
    'Spazio lungo': { sync: true, div: 1, fb: 0.65, tone: 2200, wob: 0.6 },
  },
};
const wins = {};
let zTop = 30,
  wOff = 0;
function openPlug(k, i) {
  const id = k + (i ?? '');
  if (wins[id]?.isConnected) {
    wins[id].style.zIndex = ++zTop;
    return;
  }
  const t = i != null ? tracks[i] : null,
    obj = { eq: t?.eq, cp: t?.cp, sat: t?.sat, rev: R, dly: D }[k],
    ap = {
      eq: () => applyTrack(E, i),
      cp: () => applyTrack(E, i),
      sat: () => applyTrack(E, i),
      rev: () => {
        applyRev(E);
        regenIR();
      },
      dly: () => applyDly(E),
    }[k];
  const meta = {
    eq: ['EQ', 'Equalizzatore parametrico a 3 bande', 'gr', 560],
    cp: ['Compressore', 'Compressore del canale', 'st', 540],
    sat: ['Saturazione', 'Saturazione a valvola', 'am', 300],
    rev: ['Riverbero', 'Riverbero algoritmico (mandata)', 'nt', 560],
    dly: ['Delay', 'Delay a nastro ping-pong (mandata)', 'cr', 540],
  }[k];
  const w = el('div', 'pw sk-' + meta[2]);
  w.style.width = meta[3] + 'px';
  w.style.zIndex = ++zTop;
  wins[id] = w;
  const h = el('div', 'pwh'),
    pw = el('button', 'pwr');
  pw.innerHTML =
    '<svg class="i" viewBox="0 0 16 16"><path d="M7.2 1h1.6v7H7.2zM4.2 3.3l1.1 1.1a4.5 4.5 0 1 0 5.4 0l1.1-1.1A6 6 0 1 1 4.2 3.3z"/></svg>';
  pw.title = 'Attiva / bypass';
  pw.setAttribute('aria-label', 'Attiva o bypassa ' + meta[0]);
  pw.onclick = () => {
    obj.on = !obj.on;
    ap();
    refresh();
  };
  reg(pw, () => pw.classList.toggle('off', !obj.on));
  const ttl = el('b', null, meta[0] + (t ? ' · ' + t.name : '')),
    ps = el('select');
  ps.setAttribute('aria-label', 'Preset');
  ps.add(new Option('Preset…', ''));
  Object.keys(PRE[k]).forEach(n => ps.add(new Option(n, n)));
  ps.onchange = () => {
    if (ps.value) {
      Object.assign(obj, PRE[k][ps.value]);
      ap();
      refresh();
      if (k === 'dly' || k === 'rev') body.replaceChildren(...build());
    }
  };
  const x = el('button', null, '×');
  x.setAttribute('aria-label', 'Chiudi');
  x.onclick = () => w.remove();
  h.append(pw, ttl, ps, x);
  const body = el('div', 'pwb');
  const build = () => BODY[k](obj, ap, t, i, meta);
  body.append(...build());
  w.append(h, body);
  document.body.append(w);
  place(w);
  let dx, dy;
  h.addEventListener('pointerdown', ev => {
    if (ev.target.closest('button,select')) return;
    w.style.zIndex = ++zTop;
    dx = ev.clientX - w.offsetLeft;
    dy = ev.clientY - w.offsetTop;
    h.setPointerCapture(ev.pointerId);
    h.onpointermove = e2 => {
      w.style.left = clamp(e2.clientX - dx, -w.offsetWidth + 80, innerWidth - 80) + 'px';
      w.style.top = clamp(e2.clientY - dy, 0, innerHeight - 40) + 'px';
    };
  });
  h.addEventListener('pointerup', () => (h.onpointermove = null));
  w.addEventListener('pointerdown', () => (w.style.zIndex = ++zTop));
  refresh();
}
function place(w) {
  const vw = innerWidth,
    vh = innerHeight,
    ww = Math.min(w.offsetWidth, vw - 16),
    wh = Math.min(w.offsetHeight, vh - 16),
    G = 8,
    others = [...document.querySelectorAll('.pw')].filter(o => o !== w).map(o => o.getBoundingClientRect()),
    free = (x, y) =>
      others.every(o => x + ww + G <= o.left || x >= o.right + G || y + wh + G <= o.top || y >= o.bottom + G);
  const T0 = Math.min(
    vh - wh - 8,
    Math.max(8, Math.round(($('#aibar')?.getBoundingClientRect().bottom || 56) + 6)),
  );
  for (let y = T0; y + wh <= vh - 8; y += 16)
    for (let x = 8; x + ww <= vw - 8; x += 16)
      if (free(x, y)) {
        w.style.left = x + 'px';
        w.style.top = y + 'px';
        return;
      }
  let bx = 8,
    by = T0,
    bo = Infinity;
  const ov = (x, y) =>
    others.reduce(
      (t, o) =>
        t +
        Math.max(0, Math.min(x + ww, o.right) - Math.max(x, o.left)) *
          Math.max(0, Math.min(y + wh, o.bottom) - Math.max(y, o.top)),
      0,
    );
  for (let y = T0; y + wh <= vh - 8 || y === T0; y += 16)
    for (let x = 8; x + ww <= vw - 8 || x === 8; x += 16) {
      const v = ov(x, y);
      if (v < bo) {
        bo = v;
        bx = x;
        by = y;
      }
    }
  w.style.left = bx + 'px';
  w.style.top = by + 'px';
}
const nameRow = (n, s) => {
  const d = el('div', 'pname');
  d.append(el('h2', null, n), el('span', null, s));
  return d;
};
const kr = (defs, obj, ap, skin, sz) => {
  const r = el('div', 'krow');
  defs.forEach(d => r.append(knob({ skin, sz, ...d }, obj, ap)));
  return r;
};
const BODY = {
  eq(o, ap, t, i) {
    const c = el('canvas', 'disp');
    c.width = 1136;
    c.height = 420;
    c.style.height = '210px';
    reg(c, () => drawEQ(c, t, false));
    c.live = () => drawEQ(c, t, false, E?.tr[i]?.fa);
    liveDraw.push(c);
    let hd = null;
    c.addEventListener('pointerdown', ev => {
      const rc = c.getBoundingClientRect(),
        b = box(c, false),
        x = ((ev.clientX - rc.left) * c.width) / rc.width,
        y = ((ev.clientY - rc.top) * c.height) / rc.height;
      let best = null,
        bd = (18 * c.width) / rc.width;
      EQH.forEach(h => {
        const p = hpos(b, t, h),
          d = Math.hypot(p[0] - x, p[1] - y);
        if (d < bd) {
          bd = d;
          best = h;
        }
      });
      if (!best) return;
      hd = best;
      c.setPointerCapture(ev.pointerId);
    });
    c.addEventListener('pointermove', ev => {
      if (!hd) return;
      const rc = c.getBoundingClientRect(),
        b = box(c, false),
        x = ((ev.clientX - rc.left) * c.width) / rc.width,
        y = ((ev.clientY - rc.top) * c.height) / rc.height;
      const lim = { hp: [20, 600], lf: [30, 600], mf: [100, 10000], hf: [1500, 18000] }[hd.f];
      o[hd.f] = clamp(b.iF(x), lim[0], lim[1]);
      if (hd.g) o[hd.g] = clamp(Math.round(b.iD(y) * 10) / 10, -18, 18);
      ap();
      refresh();
      showTip(ev, hz(o[hd.f]) + (hd.g ? ' · ' + dB(o[hd.g]) : ''));
    });
    c.addEventListener('pointerup', () => {
      hd = null;
      tip.style.display = 'none';
    });
    c.addEventListener(
      'wheel',
      ev => {
        ev.preventDefault();
        o.q = clamp(o.q * (ev.deltaY > 0 ? 0.9 : 1.1), 0.2, 8);
        ap();
        refresh();
      },
      { passive: false },
    );
    return [
      nameRow('EQ', 'trascina i punti sul grafico · rotella = Q medi'),
      c,
      el('div', 'lab', ' '),
      kr(
        [
          { k: 'hp', l: 'Passa alto', min: 20, max: 600, log: 1, f: hz, c: '#bfc3c9' },
          { k: 'lf', l: 'Freq. bassi', min: 30, max: 600, log: 1, f: hz, c: '#e2574c' },
          { k: 'lo', l: 'Bassi', min: -18, max: 18, bi: 1, f: dB, c: '#e2574c' },
          { k: 'mf', l: 'Freq. medi', min: 100, max: 10000, log: 1, f: hz, c: '#e8c547' },
          { k: 'mid', l: 'Medi', min: -18, max: 18, bi: 1, f: dB, c: '#e8c547' },
          { k: 'q', l: 'Q medi', min: 0.2, max: 8, log: 1, f: v => v.toFixed(2), c: '#e8c547' },
          { k: 'hf', l: 'Freq. alti', min: 1500, max: 18000, log: 1, f: hz, c: '#4aa3df' },
          { k: 'hi', l: 'Alti', min: -18, max: 18, bi: 1, f: dB, c: '#4aa3df' },
        ],
        o,
        ap,
        'gr',
        's',
      ),
    ];
  },
  cp(o, ap, t, i) {
    const c = el('canvas', 'disp');
    c.width = 440;
    c.height = 240;
    c.style.cssText = 'width:220px;height:120px;flex:none;background:#efe6cf';
    c.live = () => drawVU(c, E?.tr[i]?.cp);
    liveDraw.push(c);
    reg(c, () => drawVU(c, E?.tr[i]?.cp));
    const row = el('div');
    row.style.cssText = 'display:flex;gap:14px;align-items:center;flex-wrap:wrap;justify-content:center';
    row.append(
      c,
      kr(
        [
          { k: 'thr', l: 'Soglia', min: -50, max: 0, f: dB, c: '#ff8a3d' },
          { k: 'ratio', l: 'Rapporto', min: 1, max: 20, log: 1, f: v => v.toFixed(1) + ':1', c: '#ff8a3d' },
          { k: 'knee', l: 'Ginocchio', min: 0, max: 30, f: v => v.toFixed(0) + ' dB', c: '#ff8a3d' },
          { k: 'att', l: 'Attacco', min: 0.5, max: 100, log: 1, f: v => v.toFixed(1) + ' ms', c: '#ff8a3d' },
          {
            k: 'rel',
            l: 'Rilascio',
            min: 20,
            max: 1000,
            log: 1,
            f: v => Math.round(v) + ' ms',
            c: '#ff8a3d',
          },
          { k: 'mk', l: 'Guadagno', min: 0, max: 24, f: dB, c: '#ff8a3d' },
        ],
        o,
        ap,
        'st',
        's',
      ),
    );
    row.lastChild.style.maxWidth = '280px';
    return [nameRow('Compressore', 'riduzione di guadagno sul VU'), row];
  },
  sat(o, ap) {
    const tb = el('div', 'tube'),
      sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sv.setAttribute('viewBox', '0 0 60 110');
    sv.style.cssText = 'width:66px;height:120px';
    sv.innerHTML =
      '<defs><radialGradient id="tg" cx="50%" cy="55%" r="50%"><stop offset="0" stop-color="#ffb347"/><stop offset="1" stop-color="#ff6a00" stop-opacity="0"/></radialGradient></defs><rect x="14" y="92" width="32" height="14" rx="2" fill="#1a1410" stroke="#000"/><path d="M16 92V30a14 14 0 0 1 28 0v62z" fill="#ffffff14" stroke="#ffffff40"/><circle class="gl" cx="30" cy="62" r="26" fill="url(#tg)"/><rect x="24" y="44" width="12" height="36" rx="2" fill="#2b2b2b" stroke="#555"/><path d="M26 80V50h8v30" fill="none" stroke="#ffcf87" stroke-width="1.2"/>';
    reg(sv, () => {
      sv.querySelector('.gl').setAttribute('opacity', o.on ? 0.25 + o.drive * 0.75 : 0.05);
    });
    tb.append(
      sv,
      kr(
        [
          { k: 'drive', l: 'Spinta', min: 0, max: 1, f: pct, c: '#ffb347' },
          { k: 'out', l: 'Uscita', min: -18, max: 6, f: dB, c: '#ffb347' },
        ],
        o,
        ap,
        'am',
        'l',
      ),
    );
    return [nameRow('Saturazione', 'calore armonico'), tb];
  },
  rev(o, ap) {
    const c = el('canvas', 'disp');
    c.width = 1160;
    c.height = 260;
    c.style.cssText = 'height:130px;background:#0c0b14';
    reg(c, () => drawIR(c));
    const ty = el('div', 'lbtn');
    Object.entries({ sala: 'Sala', plate: 'Lamiera', stanza: 'Stanza', infinito: 'Infinito' }).forEach(
      ([k2, l]) => {
        const b = el('button', null, l);
        b.onclick = () => {
          o.type = k2;
          ap();
          refresh();
        };
        reg(b, () => b.classList.toggle('on', o.type === k2));
        ty.append(b);
      },
    );
    return [
      nameRow('Riverbero', 'coda generata in tempo reale'),
      c,
      ty,
      kr(
        [
          {
            k: 'decay',
            l: 'Decadimento',
            min: 0.3,
            max: 20,
            log: 1,
            f: v => v.toFixed(1) + ' s',
            c: '#9b8cff',
          },
          { k: 'pre', l: 'Pre-delay', min: 0, max: 250, f: v => Math.round(v) + ' ms', c: '#9b8cff' },
          { k: 'size', l: 'Dimensione', min: 0, max: 1, f: pct, c: '#9b8cff' },
          { k: 'damp', l: 'Smorzamento', min: 0, max: 1, f: pct, c: '#9b8cff' },
          { k: 'lo', l: 'Taglio basso', min: 20, max: 1000, log: 1, f: hz, c: '#9b8cff' },
          { k: 'hi', l: 'Taglio alto', min: 1500, max: 20000, log: 1, f: hz, c: '#9b8cff' },
          { k: 'ret', l: 'Mix ritorno', min: 0, max: 1.5, f: pct, c: '#9b8cff' },
        ],
        o,
        k2 => {
          if (['pre', 'lo', 'hi', 'ret'].includes(k2)) applyRev(E);
          else regenIR();
        },
        'gr',
        's',
      ),
    ];
  },
  dly(o, ap) {
    const reel =
      '<svg viewBox="0 0 84 84"><g class="reel"><circle cx="42" cy="42" r="40" fill="#2b241b"/><circle cx="42" cy="42" r="30" fill="#5a4a36"/>' +
      [0, 120, 240]
        .map(a => `<path transform="rotate(${a} 42 42)" d="M42 42 33 18a26 26 0 0 1 18 0z" fill="#2b241b"/>`)
        .join('') +
      '<circle cx="42" cy="42" r="7" fill="#d9ccb2" stroke="#2b241b" stroke-width="2"/></g></svg>';
    const rl = el('div', 'reels');
    rl.innerHTML = reel + reel;
    const sy = el('div', 'lbtn'),
      sb = el('button', null, 'Sync BPM');
    sb.onclick = () => {
      o.sync = !o.sync;
      ap();
      refresh();
    };
    reg(sb, () => sb.classList.toggle('on', o.sync));
    sy.append(sb);
    [
      ['1/4', 1],
      ['1/8 punt.', 0.75],
      ['1/8', 0.5],
      ['1/4 terz.', 2 / 3],
      ['1/16', 0.25],
    ].forEach(([l, v]) => {
      const b = el('button', null, l);
      b.onclick = () => {
        o.div = v;
        o.sync = true;
        ap();
        refresh();
      };
      reg(b, () => b.classList.toggle('on', o.sync && Math.abs(o.div - v) < 1e-6));
      sy.append(b);
    });
    return [
      nameRow('Delay', 'due testine, nastro che oscilla'),
      rl,
      sy,
      kr(
        [
          {
            k: 'ms',
            l: 'Tempo libero',
            min: 20,
            max: 2000,
            log: 1,
            f: v => Math.round(v) + ' ms',
            c: '#d0601e',
          },
          { k: 'fb', l: 'Ripetizioni', min: 0, max: 0.92, f: pct, c: '#d0601e' },
          { k: 'tone', l: 'Tono', min: 500, max: 12000, log: 1, f: hz, c: '#d0601e' },
          { k: 'wob', l: 'Usura nastro', min: 0, max: 1, f: pct, c: '#d0601e' },
          { k: 'ret', l: 'Mix ritorno', min: 0, max: 1.5, f: pct, c: '#d0601e' },
        ],
        o,
        ap,
        'cr',
        's',
      ),
    ];
  },
};
let liveDraw = [];
function drawVU(c, cp) {
  const W = c.width,
    H = c.height,
    g = c.getContext('2d');
  g.fillStyle = '#efe6cf';
  g.fillRect(0, 0, W, H);
  const cxp = W / 2,
    cy = H - 30,
    r = H - 74;
  g.strokeStyle = '#3a3226';
  g.fillStyle = '#3a3226';
  g.font = '600 17px Inter,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [0, -2, -5, -10, -15, -20].forEach(d => {
    const a = ((-50 + (-d / 20) * 100) * Math.PI) / 180;
    g.lineWidth = d > -3 ? 3 : 2;
    g.strokeStyle = d > -3 ? '#b5281f' : '#3a3226';
    g.beginPath();
    g.moveTo(cxp + Math.sin(a) * r, cy - Math.cos(a) * r);
    g.lineTo(cxp + Math.sin(a) * (r - 14), cy - Math.cos(a) * (r - 14));
    g.stroke();
    g.fillText(String(-d), cxp + Math.sin(a) * (r + 20), cy - Math.cos(a) * (r + 20));
  });
  [-1, -3, -7].forEach(d => {
    const a = ((-50 + (-d / 20) * 100) * Math.PI) / 180;
    g.lineWidth = 1.5;
    g.strokeStyle = '#3a3226';
    g.beginPath();
    g.moveTo(cxp + Math.sin(a) * r, cy - Math.cos(a) * r);
    g.lineTo(cxp + Math.sin(a) * (r - 8), cy - Math.cos(a) * (r - 8));
    g.stroke();
  });
  g.textBaseline = 'alphabetic';
  const red = cp ? -cp.reduction : 0,
    a = ((-50 + clamp(red / 20) * 100) * Math.PI) / 180;
  g.strokeStyle = '#111';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(cxp, cy);
  g.lineTo(cxp + Math.sin(a) * (r - 20), cy - Math.cos(a) * (r - 20));
  g.stroke();
  g.fillStyle = '#efe6cf';
  g.fillRect(0, H - 30, W, 30);
  g.fillStyle = '#3a3226';
  g.fillRect(0, H - 30, W, 1);
  g.font = '500 15px Inter,sans-serif';
  g.textAlign = 'left';
  g.fillText('GR', 10, H - 10);
  g.textAlign = 'right';
  g.fillText(red.toFixed(1) + ' dB', W - 10, H - 10);
  g.textAlign = 'start';
}
function drawIR(c) {
  const W = c.width,
    H = c.height,
    g = c.getContext('2d'),
    top = 12,
    bot = H - 44,
    mid = (top + bot) / 2,
    hh = (bot - top) / 2;
  g.fillStyle = '#0c0b14';
  g.fillRect(0, 0, W, H);
  const oc = {
      sampleRate: 3000,
      createBuffer: (n, l) => {
        const a = [...Array(n)].map(() => new Float32Array(l));
        return { getChannelData: i => a[i], length: l };
      },
    },
    b = makeIR(oc),
    d = b.getChannelData(0);
  let mx = 0;
  for (const v of d) mx = Math.max(mx, Math.abs(v));
  const pre = R.pre / 1000,
    tt = pre + d.length / 3000,
    sx = W / tt;
  g.strokeStyle = '#1d1b2c';
  for (let s = 0; s < tt; s += tt > 8 ? 2 : tt > 3 ? 1 : 0.5) {
    const x = Math.round(s * sx) + 0.5;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x, bot);
    g.stroke();
  }
  g.fillStyle = R.on ? '#9b8cff' : '#4b4760';
  for (let x = 0; x < W; x++) {
    const t = x / sx - pre;
    if (t < 0) continue;
    const i0 = Math.floor(t * 3000),
      i1 = Math.floor(((x + 1) / sx) * 3000 - pre * 3000);
    let m = 0;
    for (let i = i0; i <= i1 && i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
    const h = (m / mx) * hh;
    g.fillRect(x, mid - h, 1, Math.max(1, h * 2));
  }
  g.fillStyle = '#1d1b2c';
  g.fillRect(0, bot + 8, W, 1);
  g.fillStyle = '#b9b2e6';
  g.font = '500 22px Inter,sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillText('pre-delay ' + Math.round(R.pre) + ' ms', 14, H - 20);
  g.textAlign = 'right';
  g.fillText('coda ' + tt.toFixed(1) + ' s', W - 14, H - 20);
  g.textAlign = 'start';
  g.textBaseline = 'alphabetic';
}
/* ---------- export ---------- */
function wav(buf) {
  const n = buf.length,
    ch = 2,
    ab = new ArrayBuffer(44 + n * ch * 2),
    v = new DataView(ab),
    w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * ch * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, buf.sampleRate, true);
  v.setUint32(28, buf.sampleRate * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * ch * 2, true);
  const L = buf.getChannelData(0),
    Rr = buf.getChannelData(1);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (const d of [L, Rr]) {
      const s = clamp(d[i], -1, 1);
      v.setInt16(o, s < 0 ? s * 32768 : s * 32767, true);
      o += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}
function loadLame() {
  return window.lamejs
    ? Promise.resolve()
    : new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js';
        s.integrity =
          'sha512-xT0S/xXvkrfkRXGBPlzZPCAncnMK5c1N7slRkToUbv8Z901aUEuKO84tLy8dWU+3ew4InFEN7TebPaVMy2npZw==';
        s.crossOrigin = 'anonymous';
        s.onload = ok;
        s.onerror = ko;
        document.head.append(s);
      });
}
/* pausa che lascia disegnare la pagina: a differenza di setTimeout non rallenta a scheda nascosta */
const respiro = () =>
  new Promise(ok => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      ok();
    };
    c.port2.postMessage(0);
  });
/* codifica a pezzi di circa 40 ms, così la pagina non si blocca; onp riceve da 0 a 1 */
async function mp3(buf, onp) {
  const enc = new lamejs.Mp3Encoder(2, buf.sampleRate, 256),
    toI = d => {
      const o = new Int16Array(d.length);
      for (let i = 0; i < d.length; i++) {
        const s = clamp(d[i], -1, 1);
        o[i] = s < 0 ? s * 32768 : s * 32767;
      }
      return o;
    };
  const L = buf.getChannelData(0),
    Rr = buf.getChannelData(1),
    out = [];
  let t0 = performance.now();
  for (let i = 0; i < L.length; i += 1152) {
    const m = enc.encodeBuffer(toI(L.subarray(i, i + 1152)), toI(Rr.subarray(i, i + 1152)));
    if (m.length) out.push(m);
    if (performance.now() - t0 > 40) {
      onp?.(i / L.length);
      await respiro();
      t0 = performance.now();
    }
  }
  out.push(enc.flush());
  return new Blob(out, { type: 'audio/mpeg' });
}
async function exportMix(fmt = 'wav') {
  let end = 0;
  tracks.forEach(t => t.regions.forEach(r => (end = Math.max(end, r.start + rl(r)))));
  if (!end) {
    status("Non c'è audio da esportare.", 'err');
    return;
  }
  const b = [$('#exp'), $('#expM')];
  b.forEach(x => (x.disabled = true));
  status('Calcolo il mix…');
  try {
    const sr = (await ensure()).sampleRate;
    await arrHatPrep(sr);
    const len = Math.ceil((end + Math.min(10, R.decay + 1)) * sr),
      oc = new OfflineAudioContext(2, len, sr),
      e = buildEngine(oc, false);
    e.conv.buffer = makeIR(oc);
    applyAll(e);
    e.master.gain.value = pg(M.bus);
    schedule(e, 0, 0, []);
    schedNotes(e, 0, Infinity, [], at => at);
    autoStep(e, 0, oc.length / oc.sampleRate, at => at, true);
    if (needsTick())
      for (let q = 0.08; q < len / sr - 0.1; q += 0.08)
        oc.suspend(q).then(() => {
          tickAll(e);
          oc.resume();
        });
    const out = await oc.startRendering(),
      name = 'prt-studio-mix';
    let file;
    if (fmt === 'mp3') {
      status('Codifico MP3…');
      await loadLame().catch(() => {
        throw { msg: 'il codificatore MP3 non si scarica: controlla la connessione o esporta in WAV' };
      });
      file = await mp3(out, p => {
        // non copre gli avvisi arrivati nel frattempo
        if ($('#st').textContent.startsWith('Codifico MP3…'))
          status('Codifico MP3… ' + Math.floor(p * 100) + '%');
      });
    } else file = wav(out);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name + '.' + fmt;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status('Mix esportato in ' + fmt.toUpperCase() + '.', 'ok');
  } catch (err) {
    status(
      'Esportazione non riuscita' + (err?.msg ? ': ' + err.msg : '') + '.',
      'err',
    );
  }
  b.forEach(x => (x.disabled = false));
}
/* ---------- example material (sample) ---------- */
async function demo() {
  const gen = projGen,
    [, , drT, padT] = tracks,
    sr = 44100,
    b = 60 / 96,
    len = b * 32,
    oc = new OfflineAudioContext(2, Math.ceil(len * sr), sr),
    nb = oc.createBuffer(1, sr, sr),
    nd = nb.getChannelData(0),
    r = rnd(3);
  for (let i = 0; i < sr; i++) nd[i] = r() * 2 - 1;
  const out = oc.createGain();
  out.gain.value = 0.8;
  out.connect(oc.destination);
  for (let i = 0; i < 64; i++) {
    const t = (i * b) / 2;
    if (i % 4 === 0 || i % 16 === 10) {
      const o = oc.createOscillator(),
        g = oc.createGain();
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      g.gain.setValueAtTime(1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.45);
    }
    if (i % 4 === 2) {
      const s = oc.createBufferSource(),
        f = oc.createBiquadFilter(),
        g = oc.createGain();
      s.buffer = nb;
      f.type = 'bandpass';
      f.frequency.value = 1900;
      f.Q.value = 0.7;
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      s.connect(f);
      f.connect(g);
      g.connect(out);
      s.start(t, r() * 0.5, 0.25);
    }
    const h = oc.createBufferSource(),
      hf = oc.createBiquadFilter(),
      hg = oc.createGain();
    h.buffer = nb;
    hf.type = 'highpass';
    hf.frequency.value = 7500;
    hg.gain.setValueAtTime(i % 2 ? 0.18 : 0.3, t);
    hg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    h.connect(hf);
    hf.connect(hg);
    hg.connect(out);
    h.start(t, r() * 0.5, 0.06);
  }
  const drums = await oc.startRendering();
  const oc2 = new OfflineAudioContext(2, Math.ceil(len * sr), sr),
    lp = oc2.createBiquadFilter(),
    pgn = oc2.createGain();
  lp.type = 'lowpass';
  lp.frequency.value = 1400;
  pgn.gain.value = 0.12;
  lp.connect(pgn);
  pgn.connect(oc2.destination);
  [
    [57, 60, 64, 69],
    [53, 57, 60, 65],
    [48, 52, 55, 60],
    [55, 59, 62, 67],
  ].forEach((c, k) => {
    const t = k * b * 8;
    c.forEach(m =>
      [-6, 6].forEach(dt => {
        const o = oc2.createOscillator(),
          g = oc2.createGain(),
          p = oc2.createStereoPanner();
        o.type = 'sawtooth';
        o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
        o.detune.value = dt;
        p.pan.value = dt / 8;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(1, t + 0.8);
        g.gain.setValueAtTime(1, t + b * 8 - 0.4);
        g.gain.linearRampToValueAtTime(0, t + b * 8 + 0.3);
        o.connect(g);
        g.connect(p);
        p.connect(lp);
        o.start(t);
        o.stop(t + b * 8 + 0.35);
      }),
    );
  });
  const pad = await oc2.startRendering();
  /* se nel frattempo si è aperto un altro progetto, l'esempio non ci deve finire dentro */
  if (gen !== projGen) return;
  if (tracks.includes(drT)) drT.regions.push({ buf: drums, start: 0, name: 'Groove (esempio)', pk: peaks(drums) });
  if (tracks.includes(padT)) padT.regions.push({ buf: pad, start: 0, name: 'Accordi (esempio)', pk: peaks(pad) });
  C.a = 0;
  C.b = b * 16;
  draw();
}
/* ---------- PRT plugin system: shared helpers ---------- */
let uid = 1;
const nid = () => 'f' + uid++ + '_' + Math.random().toString(36).slice(2, 6);
const DPR = () => Math.min(2, devicePixelRatio || 1);
function fit(c) {
  const d = DPR(),
    w = Math.max(1, Math.round(c.clientWidth * d)),
    h = Math.max(1, Math.round(c.clientHeight * d));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const g = c.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  return [g, c.clientWidth, c.clientHeight];
}
const st2 = ac => {
  const n = ac.createGain();
  n.channelCount = 2;
  n.channelCountMode = 'explicit';
  n.channelInterpretation = 'speakers';
  return n;
};
const G = (ac, v = 1) => {
  const n = ac.createGain();
  n.gain.value = v;
  return n;
};
const BQ = (ac, t, f, q, gn) => {
  const n = ac.createBiquadFilter();
  n.type = t;
  n.frequency.value = f;
  if (q != null) n.Q.value = q;
  if (gn != null) n.gain.value = gn;
  return n;
};
const ST = (p, v, ac, tc = 0.02) => {
  if (isFinite(v)) p.setTargetAtTime(v, ac.currentTime, tc);
};
const isOff = ac => typeof OfflineAudioContext !== 'undefined' && ac instanceof OfflineAudioContext;
const ABS = new Float32Array([1, 0, 1]);
function shaper(ac, c, os) {
  const w = ac.createWaveShaper();
  w.curve = c;
  if (os) w.oversample = os;
  return w;
}
function mapCurve(f, n = 32768) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = f(x <= 1e-6 ? -120 : 20 * Math.log10(x) + 3.9);
  }
  return c;
}
/* envelope follower made of native nodes: |x| -> smoothing -> level(dB) mapped to an output value */
function det(ac, src, tau, f) {
  const r = shaper(ac, ABS),
    lp = BQ(ac, 'lowpass', 1 / (2 * Math.PI * tau), 0.5),
    m = shaper(ac, mapCurve(f));
  src.connect(r);
  r.connect(lp);
  lp.connect(m);
  return {
    r,
    lp,
    m,
    nodes: [r, lp, m],
    tau: t => ST(lp.frequency, 1 / (2 * Math.PI * t), ac),
    map: f2 => {
      m.curve = mapCurve(f2);
    },
  };
}
const gcomp = (l, T, R, K) => {
  const x = l - T;
  if (2 * x < -K) return 0;
  if (2 * Math.abs(x) <= K) return ((1 / R - 1) * Math.pow(x + K / 2, 2)) / (2 * Math.max(K, 0.01));
  return (1 / R - 1) * x;
};
function widthNode(ac) {
  const i = st2(ac),
    sp = ac.createChannelSplitter(2),
    mg = ac.createChannelMerger(2),
    ll = G(ac),
    rr2 = G(ac),
    lr = G(ac, 0),
    rl2 = G(ac, 0);
  i.connect(sp);
  sp.connect(ll, 0);
  sp.connect(lr, 0);
  sp.connect(rr2, 1);
  sp.connect(rl2, 1);
  ll.connect(mg, 0, 0);
  rl2.connect(mg, 0, 0);
  rr2.connect(mg, 0, 1);
  lr.connect(mg, 0, 1);
  return {
    i,
    o: mg,
    set: w => {
      const a = (1 + w) / 2,
        b = (1 - w) / 2;
      [ll, rr2].forEach(x => ST(x.gain, a, ac));
      [lr, rl2].forEach(x => ST(x.gain, b, ac));
    },
  };
}
function noiseBuf(ac) {
  if (ac._nz) return ac._nz;
  const n = ac.sampleRate * 2,
    b = ac.createBuffer(1, n, ac.sampleRate),
    d = b.getChannelData(0),
    r = rnd(11);
  for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
  return (ac._nz = b);
}
/* hi-hat di Beat Engine: la sorgente (6 onde quadre + rumore, passa-alto 7,2 kHz e passa-banda 10,5 kHz) è identica a ogni colpo,
   quindi si calcola una volta per frequenza di campionamento con gli stessi nodi; ogni colpo diventa un solo BufferSource. */
const HATB = {};
function arrHatPrep(sr) {
  if (HATB[sr]) return HATB[sr].p;
  const h = { b: null };
  HATB[sr] = h;
  try {
    const oc = new OfflineAudioContext(1, Math.ceil(sr), sr),
      mix = G(oc, 0.14),
      s = oc.createBufferSource(),
      ng = G(oc, 0.45),
      hp = BQ(oc, 'highpass', 7200, 0.7),
      bp = BQ(oc, 'bandpass', 10500, 0.6);
    [2, 3, 4.16, 5.43, 6.79, 8.21].forEach(r => {
      const o = oc.createOscillator();
      o.type = 'square';
      o.frequency.value = 40 * r;
      o.connect(mix);
      o.start(0);
    });
    s.buffer = noiseBuf(oc);
    s.loop = true;
    s.connect(ng);
    s.start(0);
    mix.connect(hp);
    ng.connect(hp);
    hp.connect(bp);
    bp.connect(oc.destination);
    h.p = oc.startRendering().then(
      b => (h.b = b),
      () => null,
    );
  } catch (_) {
    h.p = Promise.resolve(null);
  }
  return h.p;
}
/* tiny JS biquad (RBJ cookbook) for offline maths */
function rbj(type, f, sr, q = 0.707, gdb = 0) {
  const w = (2 * Math.PI * f) / sr,
    cw = Math.cos(w),
    sw = Math.sin(w),
    A = Math.pow(10, gdb / 40),
    al = sw / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lowpass') {
    b0 = (1 - cw) / 2;
    b1 = 1 - cw;
    b2 = b0;
    a0 = 1 + al;
    a1 = -2 * cw;
    a2 = 1 - al;
  } else if (type === 'highpass') {
    b0 = (1 + cw) / 2;
    b1 = -(1 + cw);
    b2 = b0;
    a0 = 1 + al;
    a1 = -2 * cw;
    a2 = 1 - al;
  } else if (type === 'bandpass') {
    b0 = al;
    b1 = 0;
    b2 = -al;
    a0 = 1 + al;
    a1 = -2 * cw;
    a2 = 1 - al;
  } else if (type === 'notch') {
    b0 = 1;
    b1 = -2 * cw;
    b2 = 1;
    a0 = 1 + al;
    a1 = -2 * cw;
    a2 = 1 - al;
  } else if (type === 'peaking') {
    b0 = 1 + al * A;
    b1 = -2 * cw;
    b2 = 1 - al * A;
    a0 = 1 + al / A;
    a1 = -2 * cw;
    a2 = 1 - al / A;
  } else if (type === 'highshelf') {
    const s = 2 * Math.sqrt(A) * al;
    b0 = A * (A + 1 + (A - 1) * cw + s);
    b1 = -2 * A * (A - 1 + (A + 1) * cw);
    b2 = A * (A + 1 + (A - 1) * cw - s);
    a0 = A + 1 - (A - 1) * cw + s;
    a1 = 2 * (A - 1 - (A + 1) * cw);
    a2 = A + 1 - (A - 1) * cw - s;
  } else {
    const s = 2 * Math.sqrt(A) * al;
    b0 = A * (A + 1 - (A - 1) * cw + s);
    b1 = 2 * A * (A - 1 - (A + 1) * cw);
    b2 = A * (A + 1 - (A - 1) * cw - s);
    a0 = A + 1 + (A - 1) * cw + s;
    a1 = -2 * (A - 1 + (A + 1) * cw);
    a2 = A + 1 + (A - 1) * cw - s;
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
function runBQ(x, c, out) {
  const [b0, b1, b2, a1, a2] = c;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  out = out || new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = x[i],
      y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}
/* radix-2 FFT in place */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const k = i + j,
          l = k + len / 2,
          tr = re[l] * cr - im[l] * ci,
          ti = re[l] * ci + im[l] * cr;
        re[l] = re[k] - tr;
        im[l] = im[k] - ti;
        re[k] += tr;
        im[k] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}
/* loudness (EBU R128 style) of an AudioBuffer */
function loudness(buf) {
  const sr = buf.sampleRate,
    k1 = rbj('highshelf', 1681.97, sr, 0.7071, 4),
    k2 = rbj('highpass', 38.13, sr, 0.5003),
    bl = Math.round(sr * 0.1),
    chs = [];
  for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++)
    chs.push(runBQ(runBQ(buf.getChannelData(c), k1), k2));
  const nb = Math.floor(buf.length / bl),
    ms = new Float32Array(nb);
  for (let b = 0; b < nb; b++) {
    let s = 0;
    for (const d of chs) for (let i = b * bl; i < (b + 1) * bl; i++) s += d[i] * d[i];
    ms[b] = s / bl;
  }
  const mom = [];
  for (let b = 3; b < nb; b++) mom.push((ms[b] + ms[b - 1] + ms[b - 2] + ms[b - 3]) / 4);
  const L = e => -0.691 + 10 * Math.log10(e + 1e-12);
  let a = mom.filter(e => L(e) > -70);
  if (!a.length) return { I: -70, peak: 0 };
  const rel = L(a.reduce((x, y) => x + y, 0) / a.length) - 10;
  a = a.filter(e => L(e) > rel);
  let pk = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]);
      if (v > pk) pk = v;
    }
  }
  return { I: L(a.reduce((x, y) => x + y, 0) / a.length), peak: 20 * Math.log10(pk + 1e-9) };
}
/* spectrum drawing shared by EQ, analyser and resonance suppressor */
function specPath(g, an, X, Y, W, x0, x1, tilt, buf) {
  const d = buf || an._b || (an._b = new Float32Array(an.frequencyBinCount));
  if (!buf) an.getFloatFrequencyData(d);
  const sr = an.context.sampleRate,
    pts = [];
  for (let x = x0; x <= x1; x += 2) {
    const f = X(x),
      b0 = Math.max(1, Math.floor((f / 1.06 / (sr / 2)) * d.length)),
      b1 = Math.max(b0 + 1, Math.ceil(((f * 1.06) / (sr / 2)) * d.length));
    let m = -160;
    for (let b = b0; b < b1 && b < d.length; b++) if (d[b] > m) m = d[b];
    pts.push([x, Y(m + (tilt ? 4.5 * Math.log2(f / 1000) : 0))]);
  }
  return pts;
}
const LG = Math.log(1000),
  fX = (f, x0, x1) => x0 + (Math.log(f / 20) / LG) * (x1 - x0),
  xF = (x, x0, x1) => 20 * Math.pow(1000, (x - x0) / (x1 - x0));
function freqGrid(g, x0, x1, y0, y1, lab) {
  g.font = '500 10px Inter,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'top';
  [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach(f => {
    const x = Math.round(fX(f, x0, x1)) + 0.5;
    g.strokeStyle = '#ffffff10';
    g.beginPath();
    g.moveTo(x, y0);
    g.lineTo(x, y1);
    g.stroke();
    if (lab) {
      g.fillStyle = '#ffffff70';
      g.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x, y1 + 4);
    }
  });
  g.textAlign = 'start';
  g.textBaseline = 'alphabetic';
}
/* ---------- registry, engine wiring ---------- */
const FX = {},
  INST = {};
M.fx = [];
const POWER =
    '<svg class="i" viewBox="0 0 16 16"><path d="M7.2 1h1.6v7H7.2zM4.2 3.3l1.1 1.1a4.5 4.5 0 1 0 5.4 0l1.1-1.1A6 6 0 1 1 4.2 3.3z"/></svg>',
  TRASH =
    '<svg class="i" viewBox="0 0 16 16"><path d="M5.5 1h5l.5 1.5H14V4H2V2.5h3zM3.5 5h9l-.7 10H4.2zm2.3 1.5.3 7h1.2l-.2-7zm3.2 0-.2 7h1.2l.3-7z"/></svg>';
function fxChain(e, list, src, dst, store) {
  for (const nd of store.values())
    try {
      nd.o.disconnect();
    } catch (_) {}
  try {
    src.disconnect();
  } catch (_) {}
  let cur = src;
  for (const p of list) {
    let nd = store.get(p.id);
    if (!nd) {
      nd = FX[p.k].mk(e.ac, p, e);
      store.set(p.id, nd);
    }
    if (p.on) {
      cur.connect(nd.i);
      cur = nd.o;
    }
  }
  cur.connect(dst);
  for (const [id, nd] of store)
    if (!list.some(p => p.id === id)) {
      try {
        nd.i.disconnect();
      } catch (_) {}
      nd.kill?.();
      store.delete(id);
    }
  list.forEach(p => store.get(p.id).set(p, e));
}
function wireFx(e, i) {
  if (!e?.tr[i]) return;
  fxChain(e, tracks[i].fx, e.tr[i].so, e.tr[i].vol, e.tr[i].fxs);
}
function wireM(e) {
  if (!e) return;
  fxChain(e, M.fx, e.master, e.lim, e.mfx);
}
const fxList = sc => (sc === 'm' ? M.fx : tracks[sc].fx);
const nodeOf = (sc, p) => (E ? (sc === 'm' ? E.mfx : E.tr[sc]?.fxs)?.get(p.id) : null);
function eachFx(e, f) {
  if (!e) return;
  e.tr.forEach(n => n.fxs?.forEach(f));
  e.mfx?.forEach(f);
}
const tickAll = e => eachFx(e, nd => nd.tick && nd.tick());
const needsTick = () =>
  tracks.some(t => t.fx.some(p => p.on && fxTick(p))) || M.fx.some(p => p.on && fxTick(p));
const rl = r => (r.cut ? r.cut.b - r.cut.a : r.buf ? r.buf.duration : r.len);
/* ---------- generic plugin window ---------- */
function shell(id, c) {
  if (wins[id]?.isConnected) {
    wins[id].style.zIndex = ++zTop;
    return null;
  }
  const w = el('div', 'pw sk-' + c.sk);
  w.style.width = c.w + 'px';
  w.style.zIndex = ++zTop;
  wins[id] = w;
  const h = el('div', 'pwh');
  if (c.on) {
    const pw = el('button', 'pwr');
    pw.innerHTML = POWER;
    pw.title = 'Attiva / bypass';
    pw.setAttribute('aria-label', 'Attiva o bypassa ' + c.n);
    pw.onclick = () => {
      c.toggle();
      refresh();
    };
    reg(pw, () => pw.classList.toggle('off', !c.on()));
    h.append(pw);
  }
  h.append(el('b', null, c.title));
  if (c.pre) {
    const ps = el('select');
    ps.setAttribute('aria-label', 'Preset');
    ps.add(new Option('Preset…', ''));
    Object.keys(c.pre).forEach(n => ps.add(new Option(n, n)));
    ps.onchange = () => {
      if (ps.value) {
        c.onPre(ps.value);
        ps.value = '';
        w.rebuild();
        refresh();
      }
    };
    h.append(ps);
  }
  if (c.del) {
    const d = el('button', 'ib pdel');
    d.innerHTML = TRASH;
    d.title = 'Rimuovi plugin';
    d.setAttribute('aria-label', 'Rimuovi ' + c.n);
    d.onclick = () => {
      c.del();
      w.remove();
    };
    h.append(d);
  }
  const x = el('button', 'ib', null);
  x.textContent = '×';
  x.setAttribute('aria-label', 'Chiudi');
  x.onclick = () => {
    w.remove();
    c.close?.();
  };
  h.append(x);
  const body = el('div', 'pwb');
  w.rebuild = () => {
    body.replaceChildren(...c.body());
  };
  w.rebuild();
  w.append(h, body);
  const wk = /^fx/.test(id) ? 'fx:' + c.n : id,
    WS = (() => {
      try {
        return JSON.parse(localStorage.getItem('prt-wins') || '{}');
      } catch (_) {
        return {};
      }
    })(),
    sv = WS[wk];
  if (sv) {
    w.style.width = Math.min(sv.w, innerWidth - 16) + 'px';
    if (sv.h) {
      w.style.height = Math.min(sv.h, innerHeight - 16) + 'px';
      w.classList.add('sized');
    }
  }
  const saveWS = () => {
    try {
      const A = JSON.parse(localStorage.getItem('prt-wins') || '{}');
      if (w.dataset.rs) A[wk] = { w: w.offsetWidth, h: w.classList.contains('sized') ? w.offsetHeight : 0 };
      else delete A[wk];
      localStorage.setItem('prt-wins', JSON.stringify(A));
    } catch (_) {}
  };
  [
    ['pwz', 1, 1],
    ['pwe', 1, 0],
    ['pws', 0, 1],
  ].forEach(([cl, ax, ay]) => {
    const g = el('div', cl);
    g.title = 'Trascina per ridimensionare la finestra · doppio clic: dimensione iniziale';
    g.addEventListener('pointerdown', ev => {
      if (ev.button) return;
      ev.preventDefault();
      ev.stopPropagation();
      w.style.zIndex = ++zTop;
      const x0 = ev.clientX,
        y0 = ev.clientY,
        w0 = w.offsetWidth,
        h0 = w.offsetHeight;
      g.setPointerCapture(ev.pointerId);
      g.classList.add('drag');
      g.onpointermove = e2 => {
        if (ax) w.style.width = clamp(w0 + e2.clientX - x0, 260, innerWidth - w.offsetLeft - 4) + 'px';
        if (ay) {
          w.style.height = clamp(h0 + e2.clientY - y0, 120, innerHeight - w.offsetTop - 4) + 'px';
          w.classList.add('sized');
        }
        w.dataset.rs = 1;
        try {
          cullAll();
        } catch (_) {}
      };
    });
    const end = () => {
      if (!g.onpointermove) return;
      g.onpointermove = null;
      g.classList.remove('drag');
      saveWS();
    };
    g.addEventListener('pointerup', end);
    g.addEventListener('pointercancel', end);
    g.addEventListener('dblclick', ev => {
      ev.stopPropagation();
      w.style.width = c.w + 'px';
      w.style.height = '';
      w.classList.remove('sized');
      delete w.dataset.rs;
      saveWS();
    });
    w.append(g);
  });
  if (sv) w.dataset.rs = 1;
  document.body.append(w);
  place(w);
  let dx, dy;
  h.addEventListener('pointerdown', ev => {
    if (ev.target.closest('button,select')) return;
    w.style.zIndex = ++zTop;
    dx = ev.clientX - w.offsetLeft;
    dy = ev.clientY - w.offsetTop;
    h.setPointerCapture(ev.pointerId);
    h.onpointermove = e2 => {
      w.style.left = clamp(e2.clientX - dx, -w.offsetWidth + 80, innerWidth - 80) + 'px';
      w.style.top = clamp(e2.clientY - dy, 0, innerHeight - 40) + 'px';
    };
  });
  h.addEventListener('pointerup', () => (h.onpointermove = null));
  w.addEventListener('pointerdown', () => (w.style.zIndex = ++zTop));
  refresh();
  return w;
}
function openFx(sc, p) {
  const F = FX[p.k],
    t = sc === 'm' ? null : tracks[sc],
    ap = () => nodeOf(sc, p)?.set(p, E),
    rew = () => {
      sc === 'm' ? wireM(E) : wireFx(E, sc);
    };
  shell('fx' + p.id, {
    n: F.n,
    sk: F.sk,
    w: F.w,
    title: F.n + ' · ' + (t ? t.name : busName('mst')),
    on: () => p.on,
    toggle: () => {
      p.on = !p.on;
      rew();
    },
    pre: F.pre,
    onPre: n => {
      Object.assign(p, JSON.parse(JSON.stringify(F.pre[n])));
      ap();
    },
    del: () => {
      const L = fxList(sc),
        k = L.indexOf(p);
      if (k >= 0) L.splice(k, 1);
      rew();
      renderAll();
    },
    body: () => [nameRow(F.n, F.s), ...F.ui(p, ap, { sc, t, nd: () => nodeOf(sc, p), rew })],
  });
}
const CATS = [
  [
    'EQ e dinamica',
    ['bussola', 'ciurma', 'gola', 'uragano', 'quiete', 'sibilo', 'cancello', 'timone', 'colpo', 'varco'],
  ],
  ['Riverberi e delay', ['abisso', 'grotta', 'richiamo', 'scogliera']],
  ['Saturazione e colore', ['fornace', 'forgia', 'mannaia', 'fondale', 'polvere', 'radiolina', 'cannone']],
  ['Voce e intonazione', ['sintonia', 'pappagallo', 'gemelli', 'brezza']],
  ['Movimento e ritmo', ['marea', 'pompa', 'pendolo', 'bonaccia', 'freno']],
  ['Stereo, mastering e misura', ['orizzonte', 'tesoro', 'scandaglio', 'vedetta', 'oblo']],
];
let menuEl = null;
function popMenu(anchor, groups) {
  closeMenu();
  const m = el('div', 'menu');
  if (groups.reduce((a, g) => a + g[1].length, 0) > 14) m.classList.add('cols');
  groups.forEach(([h, items]) => {
    const gd = el('div', 'mg');
    m.append(gd);
    if (h) gd.append(el('div', 'mh', h));
    items.forEach(([l, s, fn]) => {
      const b = el('button', 'mi');
      b.append(el('b', null, l));
      if (s) b.append(el('span', null, s));
      b.onclick = ev => {
        ev.stopPropagation();
        closeMenu();
        fn();
      };
      gd.append(b);
    });
  });
  document.body.append(m);
  const r = anchor.getBoundingClientRect(),
    mw = m.offsetWidth,
    mh = m.offsetHeight;
  let x = r.left,
    y = r.bottom + 4;
  if (x + mw > innerWidth - 8) x = innerWidth - 8 - mw;
  if (y + mh > innerHeight - 8) y = Math.max(8, r.top - 4 - mh);
  m.style.left = Math.max(8, x) + 'px';
  m.style.top = y + 'px';
  menuEl = m;
  setTimeout(() => document.addEventListener('pointerdown', outMenu), 0);
}
function outMenu(ev) {
  if (menuEl && !menuEl.contains(ev.target)) closeMenu();
}
function closeMenu() {
  menuEl?.remove();
  menuEl = null;
  document.removeEventListener('pointerdown', outMenu);
}
function addFx(sc, k) {
  let md = null;
  if (!FX[k] && IN_ENGINE[k]) {
    md = k;
    k = IN_ENGINE[k];
  }
  const p = { k, id: nid(), on: true, ...JSON.parse(JSON.stringify(FX[k].def())) };
  if (md) p.mode = md;
  fxList(sc).push(p);
  sc === 'm' ? wireM(E) : wireFx(E, sc);
  renderAll();
  openFx(sc, p);
}
function addMenu(anchor, sc) {
  popMenu(
    anchor,
    CATS.map(([h, ks]) => [h, ks.map(k => [FX[k].n, FX[k].s, () => addFx(sc, k)])]),
  );
}

/* ---------- small UI helpers for plugin panels ---------- */
function bRow(opts, get, set, cls) {
  const r = el('div', 'lbtn' + (cls ? ' ' + cls : ''));
  opts.forEach(([v, l]) => {
    const b = el('button', null, l);
    b.onclick = () => {
      set(v);
      refresh();
    };
    reg(b, () => b.classList.toggle('on', get() === v));
    r.append(b);
  });
  return r;
}
function tgl(l, get, set) {
  const b = el('button', 'tgl', l);
  b.onclick = () => {
    set(!get());
    refresh();
  };
  reg(b, () => b.classList.toggle('on', !!get()));
  return b;
}
function pick(opts, get, set, aria) {
  const s = el('select');
  s.setAttribute('aria-label', aria);
  opts.forEach(([v, l]) => s.add(new Option(l, v)));
  s.onchange = () => {
    set(s.value);
    refresh();
  };
  reg(s, () => {
    if (document.activeElement !== s) s.value = String(get());
  });
  return s;
}
function cvs(h, cls) {
  const c = el('canvas', 'disp' + (cls ? ' ' + cls : ''));
  c.style.height = h + 'px';
  return c;
}
const row = (...k) => {
  const d = el('div', 'prow');
  d.append(...k);
  return d;
};
const grp = (t, ...k) => {
  const d = el('div', 'pgrp');
  d.append(el('div', 'pgt', t), ...k);
  return d;
};
const ms = v => (v < 1000 ? Math.round(v) + ' ms' : (v / 1000).toFixed(2) + ' s'),
  sec = v => v.toFixed(v < 10 ? 1 : 0) + ' s',
  st = v => (v > 0 ? '+' : '') + Math.round(v) + ' st',
  cents = v => (v > 0 ? '+' : '') + Math.round(v) + ' ct',
  x1 = v => v.toFixed(2),
  rat = v => v.toFixed(1) + ':1';
const live = (c, fn) => {
  c.live = fn;
  liveDraw.push(c);
  return c;
};
