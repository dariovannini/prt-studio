/* ---------- Assistente in chat ---------- */
const fxNm = p => {
  const F = FX[p.k],
    l = F?.modes?.find(m => m[0] === p.mode)?.[1],
    n = SUB[p.mode]?.n;
  return n && n !== F?.n ? n : (F?.n || p.k) + (l ? ' · ' + l : '');
};
const fxCat = () =>
  Object.keys(FX)
    .map(k =>
      FX[k].modes
        ? FX[k].modes.map(([m, l]) => m + ' = ' + (SUB[m]?.n || l) + ' (' + FX[k].n + ')').join('; ')
        : k + ' = ' + FX[k].n + (FX[k].alt ? ' (' + FX[k].alt + ')' : ''),
    )
    .join('; ');
const CHAT = { msgs: [], busy: false, undo: null, draft: '' };
const barOf = x => +(x / (beat() * 4) + 1).toFixed(2);
function projSummary() {
  const db = v => {
    const d = pos2db(v);
    return isFinite(d) ? +d.toFixed(1) : -99;
  };
  const tr = tracks.map((t, i) => {
    let a = Infinity,
      z = 0;
    t.regions.forEach(r => {
      a = Math.min(a, r.start);
      z = Math.max(z, r.start + rl(r));
    });
    return {
      n: i + 1,
      nome: t.name,
      tipo: t.inst ? (INST[t.inst.k]?.n || t.inst.k) + (t.inst.part ? ' · ' + t.inst.part : '') : 'audio',
      vol_db: db(t.vol),
      pan: Math.round(t.pan * 100),
      mute: t.mute,
      solo: t.solo,
      riverbero: Math.round(t.rev * 100),
      delay: Math.round(t.dly * 100),
      plugin: t.fx.map(p => fxNm(p) + ' [' + (p.mode || p.k) + ']' + (p.on ? '' : ' (bypass)')),
      regioni: t.regions.length,
      battute: t.regions.length ? [barOf(a), barOf(z)] : null,
      automazione: Object.keys(APAR).filter(k => isA(t, k)),
      segue_accordi: follows(t),
    };
  });
  return {
    bpm: +$('#bpm').value,
    tonalita_beat: BEAT.lanes ? KEYN[BEAT.key] + ' ' + BEAT.scale : null,
    genere_beat: BEAT.lanes ? BEAT.genre : null,
    posizione_battuta: barOf(now()),
    loop: C.on ? [barOf(C.a), barOf(C.b)] : null,
    tracce: tr,
    master: { vol_db: db(M.bus), plugin: M.fx.map(p => fxNm(p) + ' [' + (p.mode || p.k) + ']') },
    accordi: CHT.list.map(c => 'b' + +(c.b / 4 + 1).toFixed(2) + ' ' + chName(c)),
  };
}
const CHAT_SYS =
  () => `Sei l'assistente integrato in PRT Studio, una DAW nel browser. L'utente ti chiede in italiano di modificare il progetto. Rispondi SOLO con un oggetto JSON valido, senza testo fuori:
{"reply":"risposta breve in italiano, tono professionale","actions":[...]}
Le tracce si indicano con il numero "n" del riepilogo (1 = prima) oppure con "master". Le battute partono da 1 (1.5 = metà della battuta 1). Usa solo tracce che esistono. Se la richiesta è ambigua chiedi chiarimenti in "reply" con "actions": []. Metti le eliminazioni di tracce per ultime.
Azioni disponibili:
{"op":"track","track":n,"vol_db":-6,"vol_delta_db":-3,"pan":-100..100,"mute":true,"solo":false,"rev":0..100,"dly":0..100,"name":"..."} (solo i campi da cambiare)
{"op":"master","vol_db":-3}
{"op":"add_track","name":"...","instrument":"chiave strumento o null per traccia audio"}
{"op":"duplicate_track","track":n} {"op":"delete_track","track":n}
{"op":"add_fx","track":n|"master","fx":"chiave plugin","mode":"modalità opzionale"} {"op":"remove_fx","track":n|"master","fx":"chiave plugin"}
{"op":"ai_mix","track":n|"master","prompt":"descrizione del suono"} (catena di plugin automatica, come AI Mix)
{"op":"bpm","value":120}
{"op":"chords","chords":"Lam Fa Do Sol","from_bar":1,"beats_each":4,"to_bar":null} (traccia accordi; gli strumenti collegati la seguono; to_bar ripete la progressione fino a quella battuta inclusa)
{"op":"chords_from_beat"} {"op":"clear_chords"} {"op":"follow_chords","track":n,"on":true}
{"op":"automation","track":n,"param":"vol|pan|rev|dly|hp","points":[[battuta,valore],...]} (vol in dB, -60 = silenzio; pan -100..100; rev e dly 0..100 %; hp in Hz 20..2000; i punti sostituiscono quelli esistenti nello stesso intervallo)
{"op":"clear_automation","track":n,"param":"vol|pan|rev|dly|hp|all"}
{"op":"beat","prompt":"descrizione del beat","bars":8,"at_bar":1} (genera con AI Beat e lo mette nel progetto)
{"op":"split_stems","track":n,"stems":["voce","batteria","basso","altro"]} (separa l'audio della traccia in stem su tracce nuove; richiede una traccia audio)
{"op":"audio_to_midi","track":n,"mode":"poly|melody|drums","instrument":"chiave strumento opzionale"} (trascrive l'audio della traccia in MIDI su una traccia nuova)
{"op":"repeat","from_bar":1,"to_bar":8,"times":1} (copia le battute indicate, incluse, subito dopo e sposta in avanti il resto: utile per allungare una sezione)
{"op":"loop","from_bar":1,"to_bar":5} {"op":"loop_off"} {"op":"transport","action":"play|stop","bar":1}
{"op":"show_automation","on":true}
Plugin disponibili (chiave = nome, motore): ${fxCat()}. Usa la chiave in "fx".
Strumenti (chiave = nome): ${Object.keys(INST)
    .map(k => k + ' = ' + INST[k].n)
    .join('; ')}.
Per un fade usa "automation" sul volume. Per alzare o abbassare usa "vol_delta_db". Non inventare chiavi.`;
function chatCtx(txt) {
  return JSON.stringify({
    richiesta: txt,
    conversazione: CHAT.msgs
      .slice(-8)
      .map(m => (m.who === 'u' ? 'Utente: ' : 'Assistente: ') + m.text.slice(0, 300)),
    progetto: projSummary(),
  });
}
function trkOf(v, allowM) {
  if (allowM && (v === 'master' || v === 'm')) return 'm';
  if (v == null || v === '') throw new Error('traccia non indicata');
  if (typeof v === 'number' || /^\d+$/.test(String(v))) {
    const i = +v - 1;
    if (tracks[i]) return i;
    throw new Error('la traccia ' + v + ' non esiste');
  }
  const s = String(v).toLowerCase().trim();
  if (allowM && /^master|stereo out/.test(s)) return 'm';
  let i = tracks.findIndex(t => t.name.toLowerCase() === s);
  if (i < 0) i = tracks.findIndex(t => t.name.toLowerCase().includes(s));
  if (i < 0) throw new Error('traccia «' + v + '» non trovata');
  return i;
}
const tnm = sc => (sc === 'm' ? 'Master' : '«' + tracks[sc].name + '»');
function chatSnap() {
  return {
    tracks: deepCopy(tracks),
    Mfx: deepCopy(M.fx),
    Mbus: M.bus,
    bpm: +$('#bpm').value,
    ch: deepCopy(CHT.list),
    C: { ...C },
  };
}
function chatUndo() {
  const S = CHAT.undo;
  if (!S) return;
  if (recBusy()) {
    status('Ferma la registrazione prima di annullare.', 'err');
    return;
  }
  if (playing) stop();
  tracks.length = 0;
  S.tracks.forEach(t => tracks.push(deepCopy(t)));
  M.fx.length = 0;
  deepCopy(S.Mfx).forEach(p => M.fx.push(p));
  M.bus = S.Mbus;
  setBpm(S.bpm);
  CHT.list = deepCopy(S.ch);
  Object.assign(C, S.C);
  $('#cyc').classList.toggle('on', !!C.on);
  closePlugWins();
  rebuildEngine();
  sel = Math.min(sel, tracks.length - 1);
  selR = null;
  CHAT.undo = null;
  renderAll();
  draw();
  CHAT.msgs.push({ who: 'a', text: "Ho annullato le modifiche dell'ultima richiesta.", log: [] });
  chatRender();
  status("Modifiche dell'assistente annullate.", 'ok');
}
function repeatBars(from, to, times) {
  if (!isFinite(from) || !isFinite(to) || to < from) throw new Error('battute da ripetere non valide');
  const b4 = beat() * 4,
    a = (Math.max(1, Math.round(from)) - 1) * b4,
    z = Math.max(Math.round(to), Math.round(from)) * b4,
    L = z - a,
    n = clamp(Math.round(times || 1), 1, 8),
    D = L * n,
    e = 1e-6;
  /* oltre DAY, alla riapertura del file le regioni finirebbero tutte ammucchiate sull'ultimo secondo */
  if (tracks.reduce((m, t) => t.regions.reduce((x, r) => Math.max(x, r.start + rl(r)), m), z) + D > DAY)
    throw new Error('battute da ripetere troppo lontane: il progetto diventerebbe troppo lungo');
  let cp = 0,
    cut = 0;
  tracks.forEach(t => {
    const add = [];
    t.regions.forEach(r => {
      const s = r.start,
        f = s + rl(r);
      if (s >= z - e) r.start += D;
      else if (s >= a - e && f <= z + e) {
        for (let k = 1; k <= n; k++) {
          const c = deepCopy(r);
          delete c.ai;
          c.start = s + L * k;
          add.push(c);
        }
        cp++;
      } else if (f > a + e && s < z - e) {
        if (r.notes) {
          const nn = [];
          r.notes.forEach(q => {
            const x = s + q.t;
            if (x >= z - e) q.t += D;
            else if (x >= a - e) for (let k = 1; k <= n; k++) nn.push({ ...q, t: q.t + L * k });
          });
          r.notes.push(...nn);
          r.notes.sort((x, y) => x.t - y.t);
          r.len += D;
          delete r.co;
          delete r.cs;
          cp++;
        } else cut++;
      }
    });
    t.regions.push(...add);
    if (t.auto)
      Object.keys(t.auto).forEach(k => {
        const P = t.auto[k],
          ins = [];
        P.forEach(p => {
          if (p.t >= z - e) p.t += D;
          else if (p.t >= a - e) for (let j = 1; j <= n; j++) ins.push({ t: p.t + L * j, n: p.n });
        });
        t.auto[k] = P.concat(ins).sort((x, y) => x.t - y.t);
      });
  });
  const ab = a / beat(),
    zb = z / beat(),
    Lb = L / beat(),
    ins = [];
  CHT.list.forEach(c => {
    if (c.b >= zb - e) c.b += Lb * n;
    else if (c.b >= ab - e) for (let j = 1; j <= n; j++) ins.push({ ...c, b: c.b + Lb * j });
  });
  CHT.list.push(...ins);
  chSort();
  return (
    'battute ' +
    Math.round(from) +
    '–' +
    Math.round(to) +
    ' ripetute ' +
    n +
    (n > 1 ? ' volte' : ' volta') +
    ' (' +
    cp +
    ' regioni aggiornate' +
    (cut
      ? '; ' + cut + ' regioni audio a cavallo della sezione non sono state divise: spostale a mano'
      : '') +
    ')'
  );
}
/* un campo lasciato vuoto vale come non scritto: +'' darebbe 0 e cambierebbe il volume */
const chatNo = v => v == null || (typeof v === 'string' && !v.trim());
/* un valore che non è un numero ferma l'azione prima che cambi qualcosa */
function chatNum(v, nome) {
  const x = typeof v === 'number' || typeof v === 'string' ? +v : NaN;
  if (Number.isNaN(x)) throw new Error(nome + ' non valido: «' + String(v).slice(0, 20) + '»');
  return x;
}
/* la battuta deve stare nella durata massima che un progetto salvato può avere */
const chatBar = v => {
  const x = +v;
  if (!(x >= 1 && (x - 1) * beat() * 4 <= DAY)) throw new Error('battuta non valida: «' + String(v).slice(0, 20) + '»');
  return x;
};
/* queste azioni non si fanno durante una ripresa: la risposta deve dirlo, non «fatto» */
const chatRec = () => {
  if (recBusy()) throw new Error('ferma prima la registrazione');
};
async function chatOp(a) {
  const op = String(a.op || '').toLowerCase(),
    b4 = beat() * 4;
  switch (op) {
    case 'track': {
      const i = trkOf(a.track),
        t = tracks[i],
        d = [];
      Object.entries({ vol_db: 'volume', vol_delta_db: 'volume', pan: 'pan', rev: 'riverbero', dly: 'delay' }).forEach(
        ([k, nm]) => {
          if (chatNo(a[k])) delete a[k];
          else a[k] = chatNum(a[k], nm);
        },
      );
      if (a.vol_db != null) {
        t.vol = a.vol_db <= -60 ? 0 : clamp(db2pos(Math.min(6, +a.vol_db)));
        d.push('volume ' + fdb(pos2db(t.vol)) + ' dB');
      }
      if (a.vol_delta_db != null) {
        const c = pos2db(t.vol);
        t.vol = clamp(db2pos(Math.min(6, (isFinite(c) ? c : -60) + +a.vol_delta_db)));
        d.push(
          'volume ' +
            (a.vol_delta_db > 0 ? '+' : '') +
            a.vol_delta_db +
            ' dB → ' +
            fdb(pos2db(t.vol)) +
            ' dB',
        );
      }
      if (a.pan != null) {
        t.pan = clamp(+a.pan / 100, -1, 1);
        d.push('pan ' + APAR.pan.f(t.pan));
      }
      if (a.mute != null) {
        t.mute = !!a.mute;
        d.push(t.mute ? 'muto' : 'muto tolto');
      }
      if (a.solo != null) {
        t.solo = !!a.solo;
        d.push(t.solo ? 'in solo' : 'solo tolto');
      }
      if (a.rev != null) {
        t.rev = clamp(+a.rev / 100);
        d.push('riverbero ' + Math.round(t.rev * 100) + '%');
      }
      if (a.dly != null) {
        t.dly = clamp(+a.dly / 100);
        d.push('delay ' + Math.round(t.dly * 100) + '%');
      }
      const old = t.name;
      if (a.name) {
        t.name = String(a.name).slice(0, 40);
        d.push('rinominata in «' + t.name + '»');
      }
      tracks.forEach((_, j) => applyTrack(E, j));
      if (!d.length) throw new Error('nessun parametro da cambiare per «' + old + '»');
      if (isA(t, 'vol') && (a.vol_db != null || a.vol_delta_db != null))
        d.push("nota: il volume ha un'automazione che ha la precedenza");
      return '«' + old + '»: ' + d.join(', ');
    }
    case 'master': {
      if (chatNo(a.vol_db)) throw new Error('volume del master non indicato');
      a.vol_db = chatNum(a.vol_db, 'volume');
      M.bus = a.vol_db <= -60 ? 0 : clamp(db2pos(Math.min(6, +a.vol_db)));
      applyAll(E);
      return 'Master: volume ' + fdb(pos2db(M.bus)) + ' dB';
    }
    case 'add_track': {
      let k = null;
      if (a.instrument) {
        const q = String(a.instrument).toLowerCase();
        k =
          Object.keys(INST).find(x => x === q) ||
          Object.keys(INST).find(x => INST[x].n.toLowerCase() === q) ||
          Object.keys(INST).find(x => INST[x].n.toLowerCase().includes(q));
        if (!k) throw new Error('strumento «' + a.instrument + '» non trovato');
      }
      const t = newTrack(
        a.name ? String(a.name).slice(0, 40) : k ? INST[k].n : nomeCanale(),
      );
      if (k) t.inst = { k, ...JSON.parse(JSON.stringify(INST[k].def())) };
      tracks.push(t);
      if (E) {
        addChain(E, t);
        wireFx(E, tracks.length - 1);
      }
      sel = tracks.length - 1;
      selR = null;
      return (
        'nuova traccia ' + tracks.length + ' «' + t.name + '»' + (k ? ' (' + INST[k].n + ')' : ' (audio)')
      );
    }
    case 'duplicate_track': {
      const i = trkOf(a.track);
      chatRec();
      dupTrack(i);
      return 'traccia «' + tracks[i].name + '» duplicata';
    }
    case 'delete_track': {
      const i = trkOf(a.track),
        n = tracks[i].name;
      if (tracks.length <= 1) throw new Error('il progetto deve avere almeno una traccia');
      chatRec();
      delTrack(i);
      return 'traccia «' + n + '» eliminata';
    }
    case 'add_fx': {
      const sc = trkOf(a.track, true),
        r = resolveFx(a.fx, a.mode || '');
      if (!r) throw new Error('plugin «' + a.fx + '» non trovato');
      const [k, md] = r,
        p = { k, id: nid(), on: true, ...JSON.parse(JSON.stringify(FX[k].def())) };
      if (FX[k].modes && md) p.mode = md;
      fxList(sc).push(p);
      sc === 'm' ? wireM(E) : wireFx(E, sc);
      return fxNm(p) + ' aggiunto su ' + tnm(sc);
    }
    case 'remove_fx': {
      const sc = trkOf(a.track, true),
        r = resolveFx(a.fx, a.mode || ''),
        L = fxList(sc),
        q = String(a.fx || '').toLowerCase();
      let j = r ? L.findIndex(p => p.k === r[0] && (!FX[r[0]].modes || p.mode === r[1])) : -1;
      if (j < 0) j = L.findIndex(p => fxNm(p).toLowerCase().includes(q));
      if (j < 0) throw new Error('plugin «' + a.fx + '» non presente su ' + tnm(sc));
      const nm = fxNm(L[j]);
      L.splice(j, 1);
      closePlugWins();
      sc === 'm' ? wireM(E) : wireFx(E, sc);
      return nm + ' rimosso da ' + tnm(sc);
    }
    case 'ai_mix': {
      const sc = trkOf(a.track, true);
      if (!a.prompt) throw new Error('descrizione del suono mancante');
      AIMIX.sc = sc;
      AIMIX.prompt = String(a.prompt).slice(0, 300);
      if (sc === 'm') AIMIX.target = 'master';
      else if (AIMIX.target === 'master') AIMIX.target = 'auto';
      /* il dubbio, se c'era, è già stato risolto nella chat */
      await runPrompt({ disabled: false }, { chiedi: false });
      return 'AI Mix su ' + tnm(sc) + ': «' + AIMIX.prompt + '»';
    }
    case 'bpm': {
      const v = Math.round(+a.value);
      if (!(v >= 40 && v <= 240)) throw new Error('BPM fuori intervallo (40–240)');
      chatRec();
      setBpm(v, true);
      return 'tempo a ' + v + ' BPM';
    }
    case 'chords': {
      const n = chordsWrite(a.chords, a.from_bar || 1, a.beats_each || 4, a.to_bar || null);
      return n + ' accordi sulla traccia accordi da battuta ' + (a.from_bar || 1);
    }
    case 'chords_from_beat':
      return chordsFromBeat() + ' accordi ricavati dal beat';
    case 'clear_chords':
      CHT.list = [];
      CHT.selC = null;
      chordChanged(true);
      return 'traccia accordi svuotata';
    case 'follow_chords': {
      const i = trkOf(a.track),
        t = tracks[i];
      if (!t.inst)
        throw new Error('«' + t.name + '» è una traccia audio: solo gli strumenti seguono gli accordi');
      t.follow = a.on !== false;
      chordFollow();
      return '«' + t.name + '» ' + (t.follow ? 'segue' : 'non segue più') + ' la traccia accordi';
    }
    case 'automation': {
      const i = trkOf(a.track),
        k = String(a.param || 'vol').toLowerCase();
      const pts = Array.isArray(a.points) ? a.points : [];
      const n = autoWrite(i, k, pts, a.replace !== false);
      tracks[i].av = k;
      autoToggle(true);
      return 'automazione ' + APAR[k].l.toLowerCase() + ' su «' + tracks[i].name + '»: ' + n + ' punti';
    }
    case 'clear_automation': {
      const i = trkOf(a.track),
        t = tracks[i],
        k = String(a.param || 'all').toLowerCase();
      if (k === 'all') delete t.auto;
      else if (t.auto) delete t.auto[k];
      autoChanged(i, true);
      return (
        'automazione ' +
        (k === 'all' ? '' : APAR[k]?.l.toLowerCase() + ' ') +
        'cancellata su «' +
        t.name +
        '»'
      );
    }
    case 'show_automation':
      autoToggle(a.on !== false);
      return a.on !== false ? 'automazione visibile' : 'automazione nascosta';
    case 'beat': {
      const at = a.at_bar ? chatBar(a.at_bar) : null;
      BEAT.prompt = String(a.prompt || '').slice(0, 300);
      await beatGenerate(null, 'new', { chiedi: false });
      beatStop();
      if (!BEAT.lanes) throw new Error('generazione del beat non riuscita');
      /* il beat può aver cambiato il tempo: la battuta si misura adesso */
      const nb4 = beat() * 4;
      if (at) pos = (at - 1) * nb4;
      const bars = clamp(Math.round(+a.bars || BEAT.bars || 8), 1, 64),
        r = putBeat(bars);
      return (
        'beat ' +
        BEAT.genre +
        ' ' +
        BEAT.bpm +
        ' BPM in ' +
        KEYN[BEAT.key] +
        ' ' +
        BEAT.scale +
        ': ' +
        bars +
        ' battute da battuta ' +
        (Math.round(r.start / nb4) + 1)
      );
    }
    case 'repeat': {
      if (chatNo(a.from_bar) || chatNo(a.to_bar)) throw new Error('indica da quale a quale battuta');
      return repeatBars(chatBar(Math.max(1, +a.from_bar)), chatBar(a.to_bar), +a.times || 1);
    }
    case 'loop': {
      if (chatNo(a.from_bar) || chatNo(a.to_bar)) throw new Error('battute del loop non valide');
      if (!isFinite(+a.from_bar) || !isFinite(+a.to_bar)) throw new Error('battute del loop non valide');
      const x = (chatBar(Math.max(1, +a.from_bar)) - 1) * b4,
        y = Math.max(x + beat(), (chatBar(Math.max(1, +a.to_bar)) - 1) * b4);
      C.a = x;
      C.b = y;
      C.on = true;
      $('#cyc').classList.add('on');
      return 'loop da battuta ' + +a.from_bar + ' a ' + +a.to_bar;
    }
    case 'loop_off':
      C.on = false;
      $('#cyc').classList.remove('on');
      return 'loop disattivato';
    case 'split_stems':
    case 'audio_to_midi': {
      const i = trkOf(a.track),
        r = audioRegOf(i);
      if (!r) throw new Error('la traccia «' + tracks[i].name + '» non ha regioni audio');
      if (op === 'split_stems') {
        if (ML.job) throw new Error('una separazione è già in corso, aspetta che finisca');
        openStems(
          i,
          r,
          a.stems
            ? (() => {
                const w = [].concat(a.stems).join(' ').toLowerCase(),
                  o = { mute: true };
                STEMS.forEach(
                  ([k, nm]) =>
                    (o[k] =
                      w.includes(nm.toLowerCase()) || w.includes(['drums', 'bass', 'other', 'vocals'][k])),
                );
                return o;
              })()
            : {},
        );
        return 'separazione stem avviata su «' + tracks[i].name + "» (segui l'avanzamento nella finestra)";
      }
      if (ML.a2m) throw new Error('una conversione in MIDI è già in corso, aspetta che finisca');
      if (['poly', 'melody', 'drums'].includes(a.mode)) A2M.mode = a.mode;
      if (a.instrument && INST[a.instrument]) A2M.inst = a.instrument;
      openA2M(i, r, true);
      return 'conversione in MIDI avviata su «' + tracks[i].name + '»';
    }
    case 'transport': {
      if (a.bar) seek((chatBar(a.bar) - 1) * b4);
      if (a.action === 'stop') {
        if (playing) stop();
        return 'riproduzione ferma';
      }
      if (a.action === 'play') {
        await play();
        return 'riproduzione avviata';
      }
      return 'posizione a battuta ' + a.bar;
    }
    default:
      throw new Error('azione «' + a.op + '» non disponibile');
  }
}
async function chatRun(acts) {
  const log = [];
  for (const a of acts) {
    try {
      log.push({ ok: true, t: await chatOp(a) });
    } catch (e) {
      log.push({ ok: false, t: String(e?.message || e) });
    }
  }
  renderAll();
  refresh();
  draw();
  return log;
}
/* motore locale: comandi frequenti senza IA */
function fxFind(nm) {
  nm = nm
    .toLowerCase()
    .replace(/^(un|una|uno|il|lo|la|l)\s+/, '')
    .trim();
  const AL = {
    equalizzatore: 'eq',
    eq: 'eq',
    'eq dinamico': 'bussola',
    'auto-tune': 'sintonia',
    autotune: 'sintonia',
    intonazione: 'sintonia',
    compressore: 'ciurma',
    compressione: 'ciurma',
    limiter: 'tesoro',
    limitatore: 'tesoro',
    reverb: 'abisso',
    riverbero: 'abisso',
    delay: 'richiamo',
    eco: 'richiamo',
    saturatore: 'fornace',
    distorsione: 'fornace',
    gate: 'cancello',
  };
  if (AL[nm]) return AL[nm];
  const C = [];
  Object.keys(FX).forEach(k => {
    C.push([k, FX[k].n]);
    /* nome comune di chi ne ha uno di fantasia: «aggiungi il mastering» trova Treasure */
    if (FX[k].alt) C.push([k, FX[k].alt]);
    (FX[k].modes || []).forEach(([m, l]) => {
      C.push([m, l]);
      if (SUB[m]?.n) C.push([m, SUB[m].n]);
    });
  });
  let k = null,
    bl = 0;
  C.forEach(([x, n]) => {
    n = n.toLowerCase();
    if ((nm === n || nm === x || nm.includes(n)) && n.length > bl) {
      k = x;
      bl = n.length;
    }
  });
  if (k) return k;
  C.forEach(([x, n]) => {
    if (!k && n.toLowerCase().includes(nm) && nm.length > 3) k = x;
  });
  if (k) return k;
  const w = nm.split(/\s+/).filter(x => x.length > 3);
  C.forEach(([x, n]) => {
    if (
      !k &&
      n
        .toLowerCase()
        .split(/\s+/)
        .some(y => w.includes(y))
    )
      k = x;
  });
  return k;
}
function chatLocal(txt) {
  const parts = /accord/i.test(txt)
    ? [txt]
    : txt
        .split(/\s*(?:[,;]|\be\s+(?=[a-zà-ù])|\bpoi\b|\binoltre\b)\s*/i)
        .map(x => x.trim())
        .filter(x => x.length > 2);
  if (parts.length < 2) return chatLocal1(txt);
  const A = [],
    miss = [];
  parts.forEach(x => {
    const r = chatLocal1(x);
    if (r.actions.length) A.push(...r.actions);
    else miss.push(x);
  });
  return A.length
    ? {
        reply:
          'Fatto con il motore locale.' + (miss.length ? ' Non ho capito: «' + miss.join('», «') + '».' : ''),
        actions: A,
      }
    : chatLocal1(txt);
}
function chatLocal1(txt) {
  const t = ' ' + txt.toLowerCase().replace(/[’']/g, ' ') + ' ',
    A = [],
    num = s => parseFloat(String(s).replace(',', '.')),
    b = beat();
  const trk = () => {
    let m = /(?:traccia|canale)\s*(\d+)/.exec(t);
    if (m) return +m[1];
    let best = null;
    tracks.forEach((x, i) => {
      [x.name.toLowerCase(), x.name.toLowerCase().replace(/^beat · /, '')].forEach(nm => {
        if (nm.length > 1 && t.includes(nm) && (!best || nm.length > best.l))
          best = { i: i + 1, l: nm.length };
      });
    });
    if (best) return best.i;
    for (const [re, p] of [
      [/\bbass[oi]?\b|\b808\b/, 'bass'],
      [/batteria|drum/, 'drums'],
      [/\bpiano\b|\bkeys\b|tastier/, 'keys'],
      [/melodia|\blead\b/, 'lead'],
    ]) {
      if (re.test(t)) {
        const i = beatTi(p);
        if (i >= 0) return i + 1;
      }
    }
    if (/\bmaster\b|tutto il mix|mix generale/.test(t)) return 'master';
    return tracks[sel] ? sel + 1 : null;
  };
  const bars = () => {
    const m = /battut[ae]\s*(\d+(?:[.,]\d+)?)\s*(?:-|–|a|alla|fino alla|e)\s*(\d+(?:[.,]\d+)?)/.exec(t);
    return m ? [num(m[1]), num(m[2])] : null;
  };
  let m;
  if (/separa|stem|isola\s+(la\s+)?voce|estrai\s+(la\s+)?voce/.test(t) && !/accord/.test(t)) {
    const tr = trk();
    if (tr == null || tr === 'master') return { reply: 'Indica quale traccia audio separare.', actions: [] };
    const st = [];
    [
      ['voce', /voce|vocal/],
      ['batteria', /batteria|drum/],
      ['basso', /bass/],
      ['altro', /altro|resto|strumenti/],
    ].forEach(([n, re]) => {
      if (re.test(t.replace(/separa.*?(della|dalla|la|il)\s/, ''))) st.push(n);
    });
    A.push({
      op: 'split_stems',
      track: tr,
      ...(/isola|estrai|solo/.test(t) && st.length ? { stems: st } : {}),
    });
  } else if (/midi/.test(t) && /(convert|trascriv|trasform|ricava|estrai|in midi|a midi)/.test(t)) {
    const tr = trk();
    if (tr == null || tr === 'master')
      return { reply: 'Indica quale traccia audio convertire in MIDI.', actions: [] };
    A.push({
      op: 'audio_to_midi',
      track: tr,
      mode: /batteria|drum|percuss/.test(t)
        ? 'drums'
        : /melodia|voce|lead|basso|mono/.test(t)
          ? 'melody'
          : 'poly',
    });
  } else if (/(ricava|prendi|copia).*accordi.*beat/.test(t)) A.push({ op: 'chords_from_beat' });
  else if (/(cancella|togli|rimuovi|elimina).*accordi/.test(t)) A.push({ op: 'clear_chords' });
  else if (
    /accord/.test(t) &&
    (m = /accord[io]\s*:?\s*(.+)$/i.exec(txt.replace(/ e /g, ' '))) &&
    parseChords(m[1].replace(/\b(ogni|da|dalla|battut[ae]|battit[oi]|fino|alla|per|poi)\b.*$/i, '')).length
  ) {
    const each = /ogni\s*(\d+)\s*battit/.test(t)
        ? num(/ogni\s*(\d+)\s*battit/.exec(t)[1])
        : /ogni\s*(\d+)\s*battut/.test(t)
          ? 4 * num(/ogni\s*(\d+)\s*battut/.exec(t)[1])
          : /ogni battito/.test(t)
            ? 1
            : 4,
      fr = (/da(?:lla)?\s*battuta\s*(\d+)/.exec(t) || [])[1];
    A.push({
      op: 'chords',
      chords: m[1].replace(/\b(ogni|da|dalla|battut[ae]|battit[oi]|fino|alla|per|poi)\b.*$/i, ''),
      beats_each: each,
      from_bar: fr ? +fr : 1,
    });
  } else if ((m = /(\d{2,3})\s*bpm/.exec(t) || /tempo\s*(?:a|di)?\s*(\d{2,3})\b/.exec(t)) && !/beat/.test(t))
    A.push({ op: 'bpm', value: +m[1] });
  else if (/(genera|crea|fai|fammi|componi).*\bbeat\b/.test(t)) {
    const bb = /(\d+)\s*battute/.exec(t);
    A.push({ op: 'beat', prompt: txt, bars: bb ? +bb[1] : 8 });
  } else if (
    /fade[\s-]?in|dissolvenza in entrata/.test(t) ||
    /fade[\s-]?out|dissolvenza in uscita|sfuma/.test(t)
  ) {
    const tr = trk();
    if (tr == null || tr === 'master')
      return { reply: 'Indica su quale traccia fare il fade (il master non ha automazione).', actions: [] };
    const T = tracks[tr - 1],
      cur = pos2db(T.vol),
      cv0 = isFinite(cur) ? +cur.toFixed(1) : 0,
      bb = bars(),
      isIn = /fade[\s-]?in|entrata/.test(t);
    let a1, a2;
    if (bb) {
      [a1, a2] = bb;
      if (!isIn) a2 += 1;
    } else if (isIn) {
      a1 = 1;
      a2 = 3;
    } else {
      let z = 0;
      T.regions.forEach(r => (z = Math.max(z, r.start + rl(r))));
      const zb = z ? z / (b * 4) + 1 : 9;
      a1 = Math.max(1, zb - 2);
      a2 = zb;
    }
    A.push({
      op: 'automation',
      track: tr,
      param: 'vol',
      points: isIn
        ? [
            [a1, -60],
            [a2, cv0],
          ]
        : [
            [a1, cv0],
            [a2, -60],
          ],
    });
  } else if (
    (m =
      /(aggiungi|metti|inserisci|carica)\s+(?:un |una |uno |il |lo |la |l )?(.+)\s+(?:su|a|al|alla|allo|sul|sulla|nel|nella|sullo)\s/.exec(
        t,
      )) &&
    !/accord|beat|traccia nuova|nuova traccia/.test(m[2]) &&
    !/^(più|piu|meno)(?=\s|$)/.test(m[2]) &&
    fxFind(m[2].trim())
  ) {
    A.push({ op: 'add_fx', track: trk(), fx: fxFind(m[2].trim()) });
  } else if ((m = /(?:nuova traccia|aggiungi (?:una )?traccia|crea (?:una )?traccia)\s*(.*)$/.exec(t))) {
    const w = m[1].trim(),
      k = Object.keys(INST).find(x => w && (w.includes(INST[x].n.toLowerCase()) || w.includes(x)));
    A.push({ op: 'add_track', name: k ? INST[k].n : /voce/.test(w) ? 'Voce' : null, instrument: k || null });
  } else if ((m = /(ripeti|duplica|raddoppia|allunga)/.exec(t)) && bars()) {
    const [a1, a2] = bars(),
      x = /(\d+)\s*volt/.exec(t);
    A.push({ op: 'repeat', from_bar: a1, to_bar: a2, times: x ? +x[1] : 1 });
  } else if (/\bloop\b|\bciclo\b/.test(t)) {
    if (/(togli|disattiva|spegni|leva)/.test(t)) A.push({ op: 'loop_off' });
    else {
      const bb = bars() || ((m = /(\d+)\s*(?:-|–|a|alla)\s*(\d+)/.exec(t)) ? [+m[1], +m[2]] : null);
      if (bb) A.push({ op: 'loop', from_bar: bb[0], to_bar: bb[1] });
    }
  } else if (/\b(play|riproduci|avvia|suona tutto)\b/.test(t)) A.push({ op: 'transport', action: 'play' });
  else if (/\b(stop|ferma)\b/.test(t)) A.push({ op: 'transport', action: 'stop' });
  else if (/automazion/.test(t)) A.push({ op: 'show_automation', on: !/(nascondi|chiudi|togli)/.test(t) });
  else {
    const tr = trk(),
      o = { op: tr === 'master' ? 'master' : 'track', track: tr };
    let any = false;
    if ((m = /\sa\s+(-?\d+(?:[.,]\d+)?)\s*db/.exec(t))) {
      o.vol_db = num(m[1]);
      any = true;
    } else if (
      /(alza|aumenta|più forte|piu forte|abbassa|diminuisci|riduci|più piano|piu piano)/.test(t) &&
      !/riverbero|delay|eco/.test(t)
    ) {
      const d = (m = /(\d+(?:[.,]\d+)?)\s*db/.exec(t)) ? num(m[1]) : 3,
        neg = /(abbassa|diminuisci|riduci|più piano|piu piano)/.test(t);
      if (tr === 'master') {
        const c = pos2db(M.bus);
        o.vol_db = +((isFinite(c) ? c : 0) + (neg ? -d : d)).toFixed(1);
      } else o.vol_delta_db = neg ? -d : d;
      any = true;
    }
    if (/(togli|leva|rimuovi)\s+(?:il\s+)?mut/.test(t) || /smuta/.test(t)) {
      o.mute = false;
      any = true;
    } else if (/\b(muta|silenzia|mute)\b/.test(t)) {
      o.mute = true;
      any = true;
    }
    if (/(togli|leva|rimuovi|esci dal)\s+(?:il\s+)?solo/.test(t)) {
      o.solo = false;
      any = true;
    } else if (/(metti in solo|in solo|isola)/.test(t)) {
      o.solo = true;
      any = true;
    }
    if ((m = /(sinistra|destra|centro)/.exec(t)) && /(pan|sposta|posiziona)/.test(t)) {
      const p = (m2 => (m2 ? num(m2[1]) : 50))(/(\d+)\s*%/.exec(t));
      o.pan = m[1] === 'centro' ? 0 : m[1] === 'sinistra' ? -p : p;
      any = true;
    }
    for (const [re, k] of [
      [/riverbero|reverb/, 'rev'],
      [/delay|\beco\b/, 'dly'],
    ])
      if (re.test(t) && tr !== 'master') {
        const T = tracks[tr - 1];
        if (!T) break;
        if ((m = /(\d+)\s*%/.exec(t))) o[k] = +m[1];
        else if (/(più|piu|aumenta|alza|aggiungi)/.test(t)) o[k] = Math.min(100, Math.round(T[k] * 100) + 15);
        else if (/(meno|togli|abbassa|riduci|leva)/.test(t))
          o[k] = /(togli|leva)/.test(t) ? 0 : Math.max(0, Math.round(T[k] * 100) - 15);
        else continue;
        any = true;
      }
    if (
      !any &&
      /(mixa|rendi|fai suonare|sistema|suono|più caldo|piu caldo|brillante|aperto|cupo|arioso|presente)/.test(
        t,
      ) &&
      tr != null
    )
      A.push({ op: 'ai_mix', track: tr, prompt: txt });
    else if (any) {
      if (tr == null) return { reply: 'Su quale traccia? Indica il nome o il numero.', actions: [] };
      A.push(o);
    }
  }
  return A.length
    ? { reply: 'Fatto con il motore locale.', actions: A }
    : {
        reply:
          'Con il motore locale capisco comandi come: «abbassa il basso di 3 dB», «metti la voce in solo», «più riverbero sulla voce», «accordi Lam Fa Do Sol ogni battuta», «fade in sulla voce dalla battuta 1 alla 3», «aggiungi un compressore alla voce», «genera un beat trap a 140 bpm», «ripeti le battute 1-8», «loop 5-9», «tempo a 120». Per richieste libere attiva l’IA open source.',
        actions: [],
      };
}
function chatRender() {
  const w = wins.chat;
  if (!w?.isConnected) return;
  const lg = w.querySelector('.chatlog');
  if (!lg) return;
  lg.replaceChildren();
  if (!CHAT.msgs.length)
    lg.append(
      el(
        'p',
        'note',
        "Scrivi cosa vuoi cambiare nel progetto. L'assistente legge tracce, plugin, accordi e automazioni e applica le modifiche; con «Annulla» torni indietro.",
      ),
    );
  CHAT.msgs.forEach(m => {
    const d = el('div', 'cmsg ' + m.who, m.text);
    if (m.log?.length) {
      const u = el('ul');
      m.log.forEach(x => u.append(el('li', x.ok ? null : 'x', (x.ok ? '✓ ' : '✗ ') + x.t)));
      d.append(u);
    }
    /* i pulsanti valgono solo per l'ultima domanda e per il progetto in cui è stata fatta */
    if (m.scelte && m === CHAT.msgs.at(-1) && !CHAT.busy && m.gen === projGen)
      d.append(oaPuls(m.scelte.dom, m.scelte.opz, m.scelte.no, i => chatScegli(m, i), false));
    lg.append(d);
  });
  if (CHAT.busy) lg.append(el('div', 'cmsg a busy', 'Sto lavorando…'));
  lg.scrollTop = lg.scrollHeight;
  const u = w.querySelector('.cundo');
  if (u) u.disabled = !CHAT.undo || CHAT.busy;
  const sb = w.querySelector('.csend');
  if (sb) sb.disabled = CHAT.busy;
}
function chatScegli(m, i) {
  if (CHAT.busy || m !== CHAT.msgs.at(-1) || m.gen !== projGen) return;
  const { opz, no, faNo } = m.scelte;
  chatSend(i < 0 ? no : opz[i].t, i < 0 ? faNo : opz[i].fa);
  wins.chat?.querySelector('textarea')?.focus();
}
/* fa = risposta già decisa con un pulsante */
async function chatSend(txt, fa) {
  txt = String(txt || '').trim();
  if (!txt || CHAT.busy) return;
  CHAT.busy = true;
  CHAT.msgs.push({ who: 'u', text: txt.slice(0, 2000) });
  chatRender();
  const gen = projGen;
  let res;
  try {
    if (fa) res = fa();
    else if (aiMode() !== 'locale') {
      const motore = aiLabel();
      status("L'assistente chiede a " + motore + '…');
      try {
        res = aiMode() === 'aperto' ? await oaChat(txt) : await llmJSON(CHAT_SYS(), chatCtx(txt));
      } catch (e) {
        res = chatLocal(txt);
        res.reply = (res.reply || '') + ' (' + motore + ' non disponibile: ' + llmErr(e) + ')';
      }
    } else res = chatLocal(txt);
  } catch (e) {
    res = { reply: 'Errore: ' + (e?.message || e), actions: [] };
  }
  if (gen !== projGen)
    res = { reply: 'Nel frattempo hai aperto un altro progetto: non ho cambiato niente.', actions: [] };
  const acts = (Array.isArray(res?.actions) ? res.actions : [])
    .filter(a => a && typeof a === 'object')
    .slice(0, 40);
  let log = [];
  try {
    if (acts.length) {
      const snap = chatSnap(),
        sig = histSer();
      log = await chatRun(acts);
      /* se non è cambiato niente resta l'annulla della richiesta precedente */
      if (log.some(x => x.ok) || histSer() !== sig) CHAT.undo = snap;
    }
  } finally {
    CHAT.busy = false;
  }
  CHAT.msgs.push({
    who: 'a',
    text:
      log.length && !log.some(x => x.ok)
        ? 'Non sono riuscito a fare quello che hai chiesto: il motivo è qui sotto.'
        : String(res?.reply || '').slice(0, 1500) || (acts.length ? 'Fatto.' : 'Non ho capito la richiesta.'),
    log,
    /* solo dall'IA dell'app: una risposta esterna non può creare pulsanti */
    scelte: typeof res?.scelte?.faNo === 'function' ? res.scelte : null,
    gen,
  });
  if (CHAT.msgs.length > 60) CHAT.msgs.splice(0, CHAT.msgs.length - 60);
  chatRender();
  const bad = log.filter(x => !x.ok).length;
  status(
    acts.length
      ? 'Assistente: ' +
          (log.length - bad) +
          ' modifiche applicate' +
          (bad ? ', ' + bad + ' non riuscite' : '') +
          '.'
      : CHAT.msgs.at(-1).scelte
        ? 'Assistente: scegli con i pulsanti nella chat, non ho ancora cambiato niente.'
        : 'Assistente: nessuna modifica.',
    bad ? 'err' : 'ok',
  );
}
const CHIPS = [
  'Abbassa il basso di 3 dB',
  'Accordi Lam Fa Do Sol ogni battuta',
  'Fade in sulla voce dalla battuta 1 alla 3',
  'Aggiungi un compressore alla voce',
  'Genera un beat trap cupo a 140 bpm',
  'Ripeti le battute 1-8',
  'Separa gli stem della traccia 1',
  'Converti la traccia 1 in MIDI',
];
function openChat() {
  if (wins.chat?.isConnected) {
    wins.chat.remove();
    tabOn();
    return;
  }
  shell('chat', {
    n: 'Assistente',
    sk: 'ai',
    w: 520,
    title: 'Assistente · modifica il progetto a parole',
    close: tabOn,
    body: () => {
      const root = el('div', 'ai chat'),
        lg = el('div', 'chatlog');
      lg.setAttribute('aria-live', 'polite');
      const ta = el('textarea');
      ta.rows = 2;
      ta.placeholder = 'Es. «abbassa la batteria di 2 dB e metti più riverbero sulla voce»';
      ta.value = CHAT.draft;
      ta.setAttribute('aria-label', "Messaggio per l'assistente");
      ta.oninput = () => (CHAT.draft = ta.value);
      const send = el('button', 'acc csend', 'Invia'),
        go = () => {
          const v = ta.value;
          ta.value = '';
          CHAT.draft = '';
          chatSend(v);
        };
      send.onclick = go;
      ta.onkeydown = e => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          go();
        }
      };
      const un = el('button', 'cundo', 'Annulla');
      un.title = "Annulla le modifiche dell'ultima richiesta";
      un.onclick = chatUndo;
      const inr = el('div', 'chatin');
      inr.append(ta, send, un);
      const ch = el('div', 'chips');
      CHIPS.forEach(c => {
        const b = el('button', null, c);
        b.onclick = () => chatSend(c);
        ch.append(b);
      });
      const ml = el('span', 'note');
      reg(
        ml,
        () =>
          (ml.textContent =
            'Motore: ' +
            aiLabel() +
            (aiMode() === 'locale'
              ? ' (comandi principali). Per richieste libere attiva l’IA open source.'
              : '')),
      );
      root.append(lg, inr, ch, ml);
      if (AIS.prov === 'aperto' && !oaOn()) root.append(oaBox());
      setTimeout(() => {
        chatRender();
        ta.focus();
      });
      return [root];
    },
  });
  tabOn();
}

/* ===== Stem splitter (Demucs v4) + Audio→MIDI (Basic Pitch) ===== */
const ML = { db: null, w: null, ready: false, bp: null, bpP: null, job: null, a2m: false };
const ML_V = 'v2:',
  STEM_F = [
    ['modelli/htdemucs-graph.wasm', 2696514, 1],
    ['lib/ort.wasm', 11210254],
    ['modelli/htdemucs-w0.wasm', 29643144, 1],
    ['modelli/htdemucs-w1.wasm', 29643144, 1],
    ['modelli/htdemucs-w2.wasm', 29643142, 1],
  ];
async function unpackW(b) {
  const { instance: i } = await WebAssembly.instantiate(b);
  return i.exports.m.buffer.slice(0, i.exports.n.value);
}
const STEM_MB = Math.round(STEM_F.reduce((a, f) => a + f[1], 0) / 1048576),
  STEMS = [
    [3, 'Voce'],
    [0, 'Batteria'],
    [1, 'Basso'],
    [2, 'Altro'],
  ];
function mlDB() {
  return (
    ML.db ||
    (ML.db = new Promise((ok, ko) => {
      const q = indexedDB.open('prt-modelli', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('f');
      q.onsuccess = () => ok(q.result);
      q.onerror = () => ko(q.error);
    }))
  );
}
async function mlGet(k) {
  try {
    const d = await mlDB();
    return await new Promise(ok => {
      const r = d
        .transaction('f')
        .objectStore('f')
        .get(ML_V + k);
      r.onsuccess = () => ok(r.result || null);
      r.onerror = () => ok(null);
    });
  } catch (_) {
    return null;
  }
}
async function mlPut(k, v) {
  try {
    const d = await mlDB();
    await new Promise(ok => {
      const t = d.transaction('f', 'readwrite');
      t.objectStore('f').put(v, ML_V + k);
      t.oncomplete = ok;
      t.onerror = ok;
      t.onabort = ok;
    });
  } catch (_) {}
}
async function mlDel(k) {
  try {
    const d = await mlDB();
    await new Promise(ok => {
      const t = d.transaction('f', 'readwrite');
      t.objectStore('f').delete(ML_V + k);
      t.oncomplete = t.onerror = t.onabort = ok;
    });
  } catch (_) {}
}
async function mlCached(files = STEM_F) {
  for (const [p] of files) {
    try {
      const d = await mlDB(),
        n = await new Promise(ok => {
          const r = d
            .transaction('f')
            .objectStore('f')
            .count(ML_V + p);
          r.onsuccess = () => ok(r.result);
          r.onerror = () => ok(0);
        });
      if (!n) return false;
    } catch (_) {
      return false;
    }
  }
  return true;
}
/* pk: 1 = file impacchettato in un modulo wasm; funzione = controllo da fare prima di salvare */
async function mlFetch(p, sz, onp, pk, signal) {
  let b = await mlGet(p);
  if (b) {
    onp(1);
    return b;
  }
  const r = await fetch(p, { signal });
  if (!r.ok) throw new Error('download di ' + p.split('/').pop() + ' non riuscito (' + r.status + ')');
  if (!r.body) {
    b = await r.arrayBuffer();
  } else {
    const rd = r.body.getReader(),
      out = new Uint8Array(sz);
    let n = 0,
      parts = null;
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      if (parts || n + value.length > sz) {
        parts = parts || [out.slice(0, n)];
        parts.push(value);
      } else out.set(value, n);
      n += value.length;
      onp(Math.min(1, n / sz));
    }
    if (parts) {
      const all = new Uint8Array(parts.reduce((a, x) => a + x.length, 0));
      let o = 0;
      parts.forEach(x => {
        all.set(x, o);
        o += x.length;
      });
      b = all.buffer;
    } else b = n === sz ? out.buffer : out.slice(0, n).buffer;
  }
  if (pk) b = await (typeof pk === 'function' ? pk : unpackW)(b);
  await mlPut(p, b);
  return b;
}
async function stemEngine(onp, job) {
  if (ML.w && ML.ready) return ML.w;
  const tot = STEM_F.reduce((a, f) => a + f[1], 0),
    bufs = [];
  let done = 0;
  for (const [p, sz, pk] of STEM_F) {
    bufs.push(
      await mlFetch(
        p,
        sz,
        f => onp('Scarico il modello (una volta sola, ' + STEM_MB + ' MB)…', (done + f * sz) / tot),
        pk,
        job.ac.signal,
      ),
    );
    if (job.cancel) throw new Error('annullato');
    done += sz;
  }
  onp('Avvio il modello…', 1);
  const [graph, wasm, ...ch] = bufs,
    f16 = new Uint8Array(ch.reduce((a, x) => a + x.byteLength, 0));
  let o = 0;
  ch.forEach(x => {
    f16.set(new Uint8Array(x), o);
    o += x.byteLength;
  });
  const w = new Worker('lib/stems-worker.js', { type: 'module' });
  await new Promise((ok, ko) => {
    w.onmessage = e => {
      if (e.data.ok === 'load') ok();
      else if (e.data.err) ko(new Error(e.data.err));
    };
    w.onerror = e => ko(new Error(e.message || 'il worker del modello non è partito'));
    job.stop = () => ko(new Error('annullato'));
    w.postMessage({ cmd: 'load', graph, f16: f16.buffer, wasm }, [graph, f16.buffer, wasm]);
  }).catch(e => {
    w.terminate();
    throw e;
  });
  ML.w = w;
  ML.ready = true;
  return w;
}
async function regionPCM(buf, sr, chs) {
  const n = Math.max(1, Math.ceil(buf.duration * sr)),
    oc = new OfflineAudioContext(chs, n, sr),
    s = oc.createBufferSource();
  s.buffer = buf;
  s.connect(oc.destination);
  s.start();
  const r = await oc.startRendering();
  return [...Array(chs)].map((_, c) => r.getChannelData(c).slice());
}
const fmtT = s =>
  s < 60
    ? Math.round(s) + ' s'
    : Math.floor(s / 60) + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s';
function insertTrack(t, after) {
  tracks.splice(after + 1, 0, t);
  return after + 1;
}
/* posto del risultato di un lavoro lungo: accanto al canale di partenza, ovunque sia finito nel frattempo
   (annulla e ripeti lo sostituiscono con una copia: si riconosce dall'audio). -1 se non c'è più */
async function mlPlace(src, r, gen, onp, job) {
  while (recBusy() && !job?.cancel) {
    onp('Pronto: aspetto che finisca la registrazione…', 1);
    await new Promise(ok => setTimeout(ok, 300));
  }
  if (job?.cancel) throw new Error('annullato');
  if (gen !== projGen) throw new Error('nel frattempo hai aperto un altro progetto');
  const own = x => x.regions.some(q => q.buf === r.buf),
    i = tracks.indexOf(src);
  if (i >= 0) return i;
  const j = tracks.findIndex(x => x.name === src.name && own(x));
  return j >= 0 ? j : tracks.findIndex(own);
}
/* una separazione alla volta: il modello e i suoi messaggi sono unici */
async function splitStems(src, r, opt, onp) {
  if (ML.job) throw new Error('una separazione è già in corso');
  const gen = projGen,
    job = { cancel: false, ac: new AbortController(), stop: null };
  job.kill = () => {
    job.cancel = true;
    job.ac.abort();
    job.stop?.();
  };
  ML.job = job;
  try {
    const w = await stemEngine(onp, job);
    if (job.cancel) throw new Error('annullato');
    onp("Preparo l'audio…", 0);
    const [L, R] = await regionPCM(r.buf, 44100, 2),
      dur = L.length / 44100,
      t0 = performance.now();
    if (job.cancel) throw new Error('annullato');
    const out = await new Promise((ok, ko) => {
      job.stop = () => {
        w.terminate();
        ML.w = null;
        ML.ready = false;
        ko(new Error('annullato'));
      };
      w.onmessage = e => {
        const d = e.data;
        if (d.err) ko(new Error(d.err));
        else if (d.ok === 'run') ok(d.out);
        else if (d.p != null) {
          const eta = (d.el / d.p) * (1 - d.p);
          onp('Separo gli stem… ' + Math.round(d.p * 100) + '% · mancano circa ' + fmtT(eta), d.p);
        }
      };
      w.onerror = e => {
        w.terminate();
        ML.w = null;
        ML.ready = false;
        ko(new Error(e.message || 'errore del modello'));
      };
      w.postMessage({ cmd: 'run', L, R }, [L.buffer, R.buffer]);
    });
    job.stop = null;
    const i = await mlPlace(src, r, gen, onp, job),
      made = [];
    let at = i < 0 ? tracks.length - 1 : i;
    STEMS.forEach(([k, nm]) => {
      if (!opt[k]) return;
      const b = new AudioBuffer({ numberOfChannels: 2, length: out[k][0].length, sampleRate: 44100 });
      b.copyToChannel(out[k][0], 0);
      b.copyToChannel(out[k][1], 1);
      const t = newTrack(src.name + ' · ' + nm);
      t.color = src.color;
      t.regions.push({ buf: b, start: r.start, name: (r.name || src.name) + ' · ' + nm, pk: peaks(b) });
      at = insertTrack(t, at);
      made.push(at);
    });
    if (opt.mute && i >= 0) tracks[i].mute = true;
    closePlugWins();
    rebuildEngine();
    sel = made[0] ?? Math.max(0, i);
    selR = null;
    renderAll();
    return { n: made.length, sec: (performance.now() - t0) / 1000, dur };
  } catch (e) {
    throw job.cancel ? new Error('annullato') : e;
  } finally {
    if (ML.job === job) ML.job = null;
  }
}
function openStems(ti, r, auto) {
  if (ML.job) {
    if (wins.stems?.isConnected) {
      wins.stems.style.zIndex = ++zTop;
      status('Una separazione è già in corso: aspetta che finisca o premi «Annulla».', 'err');
      return;
    }
    ML.job.kill();
    ML.job = null;
  }
  wins.stems?.remove();
  const src = tracks[ti];
  let start = null;
  const O = {
    0: true,
    1: true,
    2: true,
    3: true,
    mute: true,
    ...(auto && typeof auto === 'object' ? auto : {}),
  };
  let busy = false;
  shell('stems', {
    n: 'Separa stem',
    sk: 'ai',
    w: 460,
    title: 'Separa stem · ' + (r.name || src.name),
    close: () => {
      if (busy) ML.job?.kill();
    },
    body: () => {
      const root = el('div', 'ai');
      root.append(
        nameRow(
          'Separa stem',
          "Divide la regione in voce, batteria, basso e altro (Demucs v4). Ogni stem diventa una traccia allineata all'originale.",
        ),
      );
      const ck = el('div', 'chips');
      STEMS.forEach(([k, nm]) => {
        const l = el('label', 'aichk'),
          c = el('input');
        c.type = 'checkbox';
        c.checked = O[k];
        c.onchange = () => (O[k] = c.checked);
        l.append(c, document.createTextNode(' ' + nm));
        ck.append(l);
      });
      const mu = el('label', 'aichk'),
        mc = el('input');
      mc.type = 'checkbox';
      mc.checked = O.mute;
      mc.onchange = () => (O.mute = mc.checked);
      mu.append(mc, document.createTextNode(' Muta la traccia originale'));
      const info = el(
          'p',
          'pinfo',
          'Durata: ' +
            fmtT(r.buf.duration) +
            '. Il calcolo avviene nel browser, sulla CPU: circa 3 volte la durata del brano.',
        ),
        bar = el('div', 'mlbar'),
        fill = el('i');
      bar.append(fill);
      bar.hidden = true;
      mlCached().then(c => {
        if (!busy)
          info.textContent += c
            ? ' Modello già scaricato.'
            : ' Al primo uso scarica il modello (' + STEM_MB + ' MB), poi resta in memoria nel browser.';
      });
      const go = el('button', 'acc', 'Separa'),
        stop = el('button', null, 'Annulla');
      stop.hidden = true;
      const onp = (m, p) => {
        info.textContent = m;
        bar.hidden = false;
        fill.style.width = Math.round(p * 100) + '%';
      };
      go.onclick = async () => {
        if (busy) return;
        if (![0, 1, 2, 3].some(k => O[k])) {
          status('Scegli almeno uno stem.', 'err');
          return;
        }
        busy = true;
        go.disabled = true;
        stop.hidden = false;
        try {
          const res = await splitStems(src, r, O, onp);
          info.textContent = res.n + ' stem creati in ' + fmtT(res.sec) + '.';
          fill.style.width = '100%';
          status(res.n + ' stem creati da «' + src.name + '».', 'ok');
        } catch (e) {
          info.textContent = e.message === 'annullato' ? 'Separazione annullata.' : 'Errore: ' + e.message;
          bar.hidden = true;
          if (e.message !== 'annullato') status('Separazione stem non riuscita: ' + e.message, 'err');
        } finally {
          busy = false;
          go.disabled = false;
          stop.hidden = true;
        }
      };
      stop.onclick = () => ML.job?.kill();
      root.append(
        ck,
        mu,
        info,
        bar,
        row(go, stop),
        el('p', 'note', 'Modello Demucs v4 (Meta, licenza MIT) eseguito con ONNX Runtime Web.'),
      );
      start = () => go.click();
      return [root];
    },
  });
  if (auto) start();
}
/* ---- Audio→MIDI ---- */
function bpLoad() {
  return (
    ML.bpP ||
    (ML.bpP = new Promise((ok, ko) => {
      if (window.BP) return ok();
      const s = document.createElement('script');
      s.src = 'lib/basicpitch.js';
      s.onload = ok;
      s.onerror = () => {
        ML.bpP = null;
        ko(new Error('libreria Basic Pitch non caricata'));
      };
      document.head.append(s);
    }))
  );
}
async function bpNotes(x, sens, onp) {
  await bpLoad();
  if (!ML.bp) ML.bp = new BP.BasicPitch(bpModel());
  const F = [],
    On = [],
    C = [];
  const run = () =>
    ML.bp.evaluateModel(
      x,
      (f, o, c) => {
        F.push(...f);
        On.push(...o);
        C.push(...c);
      },
      p => onp('Riconosco le note… ' + Math.round(p * 100) + '%', p),
    );
  try {
    await run();
  } catch (e) {
    F.length = On.length = C.length = 0;
    await BP.tf.setBackend('cpu');
    ML.bp = new BP.BasicPitch(bpModel());
    await run();
  }
  return BP.noteFramesToTime(
    BP.addPitchBendsToNoteEvents(C, BP.outputToNotesPoly(F, On, 0.75 - 0.5 * sens, 0.3, 11)),
  ).map(n => ({
    t: n.startTimeSeconds,
    d: n.durationSeconds,
    n: n.pitchMidi,
    v: clamp(0.35 + n.amplitude * 0.65, 0.2, 1),
  }));
}
async function bpModel() {
  const mj = await (await fetch('lib/bp/model.json')).json(),
    w = await unpackW(await (await fetch('lib/bp/weights.wasm')).arrayBuffer());
  return BP.tf.loadGraphModel(
    BP.tf.io.fromMemory({
      modelTopology: mj.modelTopology,
      weightSpecs: mj.weightsManifest.flatMap(g => g.weights),
      weightData: w,
      format: mj.format,
      generatedBy: mj.generatedBy,
      convertedBy: mj.convertedBy,
      signature: mj.signature,
      userDefinedMetadata: mj.userDefinedMetadata,
    }),
  );
}
function monoLine(ns) {
  const o = [];
  ns.sort((a, b) => a.t - b.t || b.v - a.v).forEach(n => {
    const l = o[o.length - 1];
    if (l && n.t < l.t + l.d - 0.02) {
      if (n.v >= l.v * 0.8 && n.t - l.t > 0.05) {
        l.d = n.t - l.t;
        o.push(n);
      } else if (n.t - l.t <= 0.05 && n.v > l.v) o[o.length - 1] = n;
    } else o.push(n);
  });
  return o.filter(n => n.d >= 0.04);
}
function drumNotes(x, sr, sens) {
  const N = 1024,
    H = 256,
    nf = Math.max(0, Math.floor((x.length - N) / H) + 1),
    win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)),
    bin = f => Math.min(N / 2, Math.round((f / sr) * N));
  const bands = [
      [30, 150],
      [150, 400],
      [5000, 11000],
    ].map(([a, b]) => [Math.max(1, bin(a)), bin(b)]),
    fl = bands.map(() => new Float32Array(nf)),
    prev = new Float32Array(N / 2 + 1),
    re = new Float64Array(N),
    im = new Float64Array(N);
  for (let f = 0; f < nf; f++) {
    for (let i = 0; i < N; i++) {
      re[i] = x[f * H + i] * win[i];
      im[i] = 0;
    }
    fftR(re, im);
    const d = new Float32Array(N / 2 + 1);
    for (let j = 0; j <= N / 2; j++) {
      const m = Math.log1p(100 * Math.hypot(re[j], im[j]));
      d[j] = f ? Math.max(0, m - prev[j]) : 0;
      prev[j] = m;
    }
    bands.forEach(([a, b], k) => {
      let s = 0;
      for (let j = a; j < b; j++) s += d[j];
      fl[k][f] = s / Math.max(1, b - a);
    });
  }
  const mx = fl.map(v => {
      const s = Float32Array.from(v).sort();
      return (s[Math.max(0, s.length - Math.max(1, Math.floor(nf / 200)))] || 0) + 1e-9;
    }),
    od = new Float32Array(nf);
  for (let f = 0; f < nf; f++) od[f] = fl[0][f] / mx[0] + fl[1][f] / mx[1] + fl[2][f] / mx[2];
  const out = [],
    W = 16,
    T = f => (f * H) / sr,
    mxw = (k, f) => Math.max(fl[k][f], fl[k][f + 1] || 0, fl[k][f + 2] || 0);
  let last = -9;
  for (let f = 1; f < nf - 1; f++) {
    if (od[f] < od[f - 1] || od[f] < od[f + 1]) continue;
    let s = 0,
      c = 0;
    for (let j = Math.max(0, f - W); j < Math.min(nf, f + W); j++) {
      s += od[j];
      c++;
    }
    if (!(od[f] > (s / c) * (1.3 + 1.2 * (1 - sens)) + 0.25 - 0.15 * sens && f - last > 4)) continue;
    last = f;
    const l = mxw(0, f) / mx[0],
      m = mxw(1, f) / mx[1],
      h = mxw(2, f) / mx[2],
      v = z => clamp(0.45 + 0.5 * Math.min(1, z), 0.3, 1);
    if (l > 0.45) out.push({ t: T(f), d: 0.1, n: 36, v: v(l) });
    if (m > 0.45 && mxw(1, f) > 2 * mxw(0, f)) out.push({ t: T(f), d: 0.1, n: 37, v: v(m) });
    else if (h > 0.35) out.push({ t: T(f), d: 0.06, n: 39, v: v(h) });
  }
  return out;
}
function fftR(re, im) {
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
  for (let l = 2; l <= n; l <<= 1) {
    const a = (-2 * Math.PI) / l,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += l) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < l / 2; k++) {
        const p = i + k,
          q = p + l / 2,
          tr = re[q] * cr - im[q] * ci,
          ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}
async function audioToMidi(src, r, o, onp) {
  const gen = projGen;
  onp("Preparo l'audio…", 0);
  const [x] = await regionPCM(r.buf, 22050, 1);
  let ns;
  if (o.mode === 'drums') {
    await new Promise(ok => setTimeout(ok, 0));
    ns = drumNotes(x, 22050, o.sens);
  } else {
    ns = await bpNotes(x, o.sens, onp);
    if (o.mode === 'melody') ns = monoLine(ns);
  }
  if (o.q) {
    const g = beat() * o.q;
    ns.forEach(n => {
      const a = Math.round((r.start + n.t) / g) * g - r.start,
        e = Math.max(a + g, Math.round((r.start + n.t + n.d) / g) * g - r.start);
      n.t = a;
      n.d = o.mode === 'drums' ? Math.min(n.d, g) : e - a;
    });
    const seen = new Set();
    ns = ns.filter(n => {
      const k = n.n + '|' + n.t.toFixed(4);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  const len = rl(r);
  ns.sort((a, b) => a.t - b.t || a.n - b.n);
  ns = ns
    .filter(n => n.t >= -1e-6 && n.t < len)
    .map(n => ({
      t: Math.max(0, +n.t.toFixed(4)),
      d: +Math.max(0.03, Math.min(n.d, len - n.t)).toFixed(4),
      n: Math.round(n.n),
      v: +n.v.toFixed(2),
    }));
  const k = o.mode === 'drums' ? 'tamburo' : o.inst,
    t = newTrack(src.name + ' · MIDI');
  t.inst = { k, ...JSON.parse(JSON.stringify(INST[k].def())) };
  const reg = { start: r.start, len, notes: ns, name: (r.name || src.name) + ' · MIDI' };
  t.regions.push(reg);
  const i = await mlPlace(src, r, gen, onp),
    at = insertTrack(t, i < 0 ? tracks.length - 1 : i);
  if (o.mute && i >= 0) tracks[i].mute = true;
  closePlugWins();
  rebuildEngine();
  sel = at;
  selR = reg;
  renderAll();
  return { n: ns.length, ti: at, r: reg };
}
const A2M = { mode: 'poly', sens: 0.5, q: 0, inst: 'galeone', mute: true };
function openA2M(ti, r, auto) {
  if (ML.a2m) {
    status('Una conversione in MIDI è già in corso: aspetta che finisca.', 'err');
    return;
  }
  wins.a2m?.remove();
  const src = tracks[ti];
  let start = null;
  shell('a2m', {
    n: 'Audio in MIDI',
    sk: 'ai',
    w: 460,
    title: 'Audio in MIDI · ' + (r.name || src.name),
    body: () => {
      const root = el('div', 'ai');
      root.append(
        nameRow(
          'Audio in MIDI',
          'Trascrive la regione in note MIDI su una nuova traccia strumento: accordi e parti polifoniche, una melodia o una batteria.',
        ),
      );
      const md = pick(
        [
          ['poly', 'Polifonico (accordi, piano, chitarra)'],
          ['melody', 'Melodia (voce, lead, basso)'],
          ['drums', 'Batteria (cassa, rullante, charleston)'],
        ],
        () => A2M.mode,
        v => {
          A2M.mode = v;
          ins.disabled = v === 'drums';
        },
        'Modalità',
      );
      const sn = pick(
        [
          [0.2, 'Bassa (solo note sicure)'],
          [0.5, 'Media'],
          [0.8, 'Alta (anche note deboli)'],
        ],
        () => A2M.sens,
        v => (A2M.sens = +v),
        'Sensibilità',
      );
      const qz = pick(
        [
          [0, 'Nessuna'],
          [0.25, '1/16'],
          [0.5, '1/8'],
          [1, '1/4'],
        ],
        () => A2M.q,
        v => (A2M.q = +v),
        'Quantizzazione',
      );
      const ins = pick(
        Object.keys(INST)
          .filter(k => !['tamburo', 'arrembaggio', 'coro'].includes(k))
          .map(k => [k, INST[k].n]),
        () => A2M.inst,
        v => (A2M.inst = v),
        'Strumento',
      );
      ins.disabled = A2M.mode === 'drums';
      const mu = el('label', 'aichk'),
        mc = el('input');
      mc.type = 'checkbox';
      mc.checked = A2M.mute;
      mc.onchange = () => (A2M.mute = mc.checked);
      mu.append(mc, document.createTextNode(' Muta la traccia originale'));
      const info = el(
          'p',
          'pinfo',
          'Funziona meglio su una parte sola: per un mix completo separa prima gli stem.',
        ),
        bar = el('div', 'mlbar'),
        fill = el('i');
      bar.append(fill);
      bar.hidden = true;
      const go = el('button', 'acc', 'Converti'),
        onp = (m, p) => {
          info.textContent = m;
          bar.hidden = false;
          fill.style.width = Math.round(p * 100) + '%';
        };
      go.onclick = async () => {
        if (ML.a2m) return;
        ML.a2m = true;
        go.disabled = true;
        try {
          const res = await audioToMidi(src, r, { ...A2M }, onp);
          info.textContent = res.n + ' note scritte sulla traccia ' + (res.ti + 1) + '.';
          fill.style.width = '100%';
          status(res.n + ' note MIDI ricavate da «' + src.name + '».', 'ok');
        } catch (e) {
          info.textContent = 'Errore: ' + e.message;
          bar.hidden = true;
          status('Conversione in MIDI non riuscita: ' + e.message, 'err');
        } finally {
          ML.a2m = false;
          go.disabled = false;
        }
      };
      root.append(
        arow('Modalità', md),
        arow('Sensibilità', sn),
        arow('Quantizza', qz),
        arow('Strumento', ins),
        mu,
        info,
        bar,
        row(go),
        el(
          'p',
          'note',
          'Polifonico e melodia: Basic Pitch (Spotify, licenza Apache 2.0). Batteria: rilevatore di attacchi per bande.',
        ),
      );
      start = () => go.click();
      return [root];
    },
  });
  if (auto) start();
}
function audioRegOf(i) {
  const t = tracks[i];
  if (selR && t.regions.includes(selR) && selR.buf) return selR;
  return t.regions.find(x => x.buf) || null;
}

/* ===== Annulla / Ripeti globale (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y) ===== */
/* ogni audio ha un numero suo per tutta la sessione: sostituirne uno è sempre una modifica */
const bufN = new WeakMap();
let bufTot = 0;
function histSer() {
  const bm = bufN,
    walk = x => {
      if (x == null || typeof x !== 'object') return typeof x === 'function' ? undefined : x;
      if (x instanceof AudioBuffer) {
        if (!bm.has(x)) bm.set(x, ++bufTot);
        return '#b' + bm.get(x);
      }
      if (ArrayBuffer.isView(x)) return x.length + ':' + (x[0] || 0) + ':' + (x[x.length >> 1] || 0);
      if (Array.isArray(x)) return x.map(walk);
      const o = {};
      Object.keys(x).forEach(k => {
        if (k === 'pk' || k === 'busy' || k === 'rid') return;
        const v = walk(x[k]);
        if (v !== undefined) o[k] = v;
      });
      return o;
    };
  return JSON.stringify(walk({ t: tracks, f: M.fx, b: M.bus, bpm: +$('#bpm').value, ch: CHT.list, R, D, n: M.nomi }));
}
function histSnap() {
  ridAll();
  return {
    tracks: deepCopy(tracks),
    Mfx: deepCopy(M.fx),
    Mbus: M.bus,
    Mnomi: { ...M.nomi },
    bpm: +$('#bpm').value,
    ch: deepCopy(CHT.list),
    R: deepCopy(R),
    D: deepCopy(D),
    sel,
  };
}
function histReset() {
  HIST.u = [];
  HIST.r = [];
  HIST.cur = histSnap();
  HIST.sig = histSer();
  histBtns();
}
function histCheck() {
  clearTimeout(HIST.t);
  HIST.t = setTimeout(() => {
    if (HIST.busy || HIST.down) return;
    try {
      const g = histSer();
      if (g === HIST.sig) return;
      if (HIST.cur) {
        HIST.u.push(HIST.cur);
        if (HIST.u.length > 60) HIST.u.shift();
      }
      HIST.r = [];
      HIST.cur = histSnap();
      HIST.sig = g;
      histBtns();
    } catch (_) {}
  }, 180);
}
/* annullare sostituisce le tracce: con una ripresa in corso si perderebbe */
function histRec() {
  if (!recBusy()) return false;
  status('Ferma la registrazione prima di annullare o ripetere.', 'err');
  return true;
}
async function histApply(S) {
  HIST.busy = true;
  alStop();
  try {
    const wasP = playing,
      p = wasP ? now() : pos;
    if (playing) stop();
    /* il ciclo non fa parte della cronologia: se torna un altro tempo resta sulle stesse battute */
    const k = +$('#bpm').value / S.bpm || 1;
    C.a *= k;
    C.b *= k;
    tracks.length = 0;
    deepCopy(S.tracks).forEach(t => tracks.push(t));
    M.fx.length = 0;
    deepCopy(S.Mfx).forEach(p => M.fx.push(p));
    M.bus = S.Mbus;
    M.nomi = { ...S.Mnomi };
    Object.keys(R).forEach(k => delete R[k]);
    Object.assign(R, deepCopy(S.R));
    Object.keys(D).forEach(k => delete D[k]);
    Object.assign(D, deepCopy(S.D));
    setBpm(S.bpm);
    CHT.list = deepCopy(S.ch);
    /* le finestre degli strumenti si riaprono dov'erano, con i valori tornati indietro */
    const strum = Object.keys(wins)
      .filter(k => /^inst\d+$/.test(k) && wins[k]?.isConnected)
      .sort((a, b) => wins[a].style.zIndex - wins[b].style.zIndex)
      .map(k => [+k.slice(4), wins[k].style.cssText, wins[k].className, wins[k].querySelector('.pwb').scrollTop]);
    closePlugWins();
    rebuildEngine();
    sel = clamp(S.sel ?? sel, 0, tracks.length - 1);
    selR = null;
    /* il canale nell'inspector si ridisegna anche se il numero è lo stesso: il nome può essere cambiato */
    $('#iStr').dataset.k = '';
    renderAll();
    draw();
    refresh();
    edFresh();
    strum.forEach(([i, css, cl, y]) => {
      const q = tracks[i]?.inst;
      if (!q || cl !== 'pw sk-' + INST[q.k].sk) return;
      openInst(i);
      wins['inst' + i].style.cssText = css;
      wins['inst' + i].querySelector('.pwb').scrollTop = y;
    });
    HIST.sig = histSer();
    pos = p * k;
    if (wasP) await play();
  } finally {
    HIST.busy = false;
    histBtns();
  }
}
async function undo() {
  if (histRec() || HIST.busy) return;
  clearTimeout(HIST.t);
  /* l'ultima modifica può non essere ancora in cronologia: va messa prima di contare i passi */
  const g = histSer();
  if (g !== HIST.sig && HIST.cur) {
    HIST.u.push(HIST.cur);
    HIST.r = [];
    HIST.cur = histSnap();
    HIST.sig = g;
  }
  if (!HIST.u.length) {
    status('Niente da annullare.');
    return;
  }
  HIST.r.push(HIST.cur);
  HIST.cur = HIST.u.pop();
  await histApply(HIST.cur);
  status('Annullato (' + HIST.u.length + ' passi ancora disponibili).', 'ok');
}
async function redo() {
  if (histRec()) return;
  if (!HIST.r.length || HIST.busy) {
    status('Niente da ripetere.');
    return;
  }
  HIST.u.push(HIST.cur);
  HIST.cur = HIST.r.pop();
  await histApply(HIST.cur);
  status('Ripetuto.', 'ok');
}
function histBtns() {
  const u = $('#undoB'),
    r = $('#redoB');
  if (u) u.disabled = !HIST.u.length;
  if (r) r.disabled = !HIST.r.length;
}
{
  const typing = t =>
    t &&
    (t.isContentEditable ||
      (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !/^(range|checkbox|radio|button)$/.test(t.type || '')));
  addEventListener(
    'pointerdown',
    () => {
      HIST.down = true;
    },
    true,
  );
  const up = () => {
    HIST.down = false;
    histCheck();
  };
  addEventListener('pointerup', up, true);
  addEventListener('pointercancel', up, true);
  ['change', 'keyup', 'wheel', 'drop'].forEach(k =>
    addEventListener(k, histCheck, { capture: true, passive: true }),
  );
  addEventListener('keydown', e => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || typing(e.target)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault();
      undo();
    } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
      e.preventDefault();
      redo();
    }
  });
  /* un touch interrotto o una perdita di cattura chiude sempre il trascinamento in corso */
  addEventListener(
    'pointercancel',
    ev => {
      try {
        ev.target.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: ev.pointerId,
            clientX: ev.clientX,
            clientY: ev.clientY,
          }),
        );
      } catch (_) {}
    },
    true,
  );
  setInterval(() => {
    if (!HIST.busy && !HIST.down && !playing) histCheck();
  }, 1500);
  $('#undoB').onclick = undo;
  $('#redoB').onclick = redo;
  /* la fotografia iniziale usa ridAll, che sta in 08: si aspetta che tutti i file siano arrivati.
     Se intanto la cronologia è già partita (progetto aperto, prima modifica) non va azzerata */
  addEventListener(
    'DOMContentLoaded',
    () => {
      if (!HIST.cur) histReset();
    },
    { once: true },
  );
}
