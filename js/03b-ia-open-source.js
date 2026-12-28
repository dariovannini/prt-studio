/* PRT STUDIO · IA open source nel browser (multilingual-e5-small, licenza MIT, con ONNX Runtime Web).
   Il modello non scrive testo: riconosce a quale parola o comando del motore locale somiglia di più una frase libera.
   Se il distacco è netto si applica, altrimenti si mostrano le tre scelte più probabili. Nessun account, nessuna chiave. */
const OA_HF =
    'https://huggingface.co/intfloat/multilingual-e5-small/resolve/614241f622f53c4eeff9890bdc4f31cfecc418b3/onnx/',
  /* file, byte, impronta SHA-256 */
  OA_F = [
    [
      OA_HF + 'model_qint8_avx512_vnni.onnx',
      118346824,
      'dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88',
    ],
    [OA_HF + 'tokenizer.json', 17082730, '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'],
    ['lib/ort.wasm', 11210254],
  ],
  OA_TOT = OA_F.reduce((a, f) => a + f[1], 0),
  OA_MB = Math.round(OA_TOT / 1048576),
  OA_MS = 20000,
  OA = {
    st: 'no',
    p: 0,
    txt: '',
    err: '',
    w: null,
    job: null,
    abort: null,
    n: 0,
    att: new Map(),
    /* domande aperte in AI Mix e AI Beat */
    scelte: { mix: null, beat: null },
  };
/* la preferenza di chi usava il modello di prima («leggero», «completo») non vale: questo è un altro modello */
if (lsGetOA() === 'frasi') OA.st = 'pronto-disco';
function lsGetOA() {
  try {
    return localStorage.getItem('prt.ai.open');
  } catch (_) {
    return null;
  }
}
function lsSetOA(v) {
  try {
    if (v) localStorage.setItem('prt.ai.open', v);
    else localStorage.removeItem('prt.ai.open');
  } catch (_) {}
}
/* attiva = già scaricata in questo browser o già in memoria */
const oaOn = () =>
  OA.st === 'pronto' || OA.st === 'pronto-disco' || (OA.st === 'carico' && lsGetOA() === 'frasi');
function oaUI() {
  refresh();
  /* se il modello si perde con l'Assistente aperto, lì deve tornare il pulsante per riattivarlo */
  const c = wins.chat;
  if (c?.isConnected && AIS.prov === 'aperto' && !oaOn() && !c.querySelector('.oabox')) {
    c.rebuild();
    chatRender();
  }
  document.querySelectorAll('.oabox').forEach(b => b._draw?.());
}
/* ferma tutto e chiude le richieste rimaste in attesa, dicendo a tutte il motivo */
function oaStop(e = new Error('annullato')) {
  OA.abort?.();
  OA.w?.terminate();
  OA.w = OA.job = OA.abort = null;
  const att = [...OA.att.values()];
  OA.att.clear();
  att.forEach(a => a.ko(e));
}
async function oaIntegro(b, sha) {
  if (!globalThis.crypto?.subtle) throw new Error('apri il sito con un indirizzo https');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', b));
  return [...h].map(x => x.toString(16).padStart(2, '0')).join('') === sha;
}
async function oaFile([p, sz, sha], disco, onp, signal) {
  if (sha) {
    const b = await mlGet(p);
    if (b && (await oaIntegro(b, sha))) return b;
    if (b) await mlDel(p);
    /* già attivata: se il file manca o è rovinato non si riscarica senza chiedere */
    if (disco) {
      lsSetOA(null);
      throw new Error('il modello non è più in questo browser, va scaricato di nuovo');
    }
  }
  const verifica = async b => {
    if (sha && !(await oaIntegro(b, sha))) throw new Error('il file scaricato è rovinato, riprova');
    return b;
  };
  return mlFetch(p, sz, onp, verifica, signal);
}
function oaLoad() {
  if (OA.job) return OA.job;
  const disco = OA.st === 'pronto-disco',
    ac = new AbortController(),
    fermo = new Promise((_, ko) => ac.signal.addEventListener('abort', () => ko(new Error('annullato'))));
  fermo.catch(() => {});
  OA.abort = () => ac.abort();
  OA.st = 'carico';
  OA.p = 0;
  OA.err = '';
  OA.txt = disco ? 'Preparo il modello' : 'Scarico il modello';
  oaUI();
  const avanti = (p, txt) => {
    if (ac.signal.aborted || (Math.round(p * 100) === Math.round(OA.p * 100) && txt === OA.txt)) return;
    OA.p = p;
    OA.txt = txt;
    oaUI();
  };
  const job = (async () => {
    const bufs = [];
    let fatti = 0;
    for (const f of OA_F) {
      const da = fatti;
      bufs.push(
        await Promise.race([oaFile(f, disco, q => avanti((da + q * f[1]) / OA_TOT, OA.txt), ac.signal), fermo]),
      );
      fatti += f[1];
    }
    avanti(1, 'Preparo il modello');
    const [modello, vocab, wasm] = bufs,
      w = new Worker(new URL('lib/frasi-worker.js', document.baseURI), { type: 'module' });
    OA.w = w;
    await Promise.race([
      new Promise((ok, ko) => {
        w.onmessage = e => (e.data.ok ? ok() : ko(new Error(e.data.err)));
        w.onerror = () => ko(new Error("il modulo dell'IA non si avvia"));
        w.postMessage({ cmd: 'load', modello, vocab, wasm }, [modello, vocab, wasm]);
      }),
      fermo,
    ]);
    w.onmessage = e => {
      const a = OA.att.get(e.data.id);
      OA.att.delete(e.data.id);
      if (e.data.err) a?.ko(new Error(e.data.err));
      else a?.ok(e.data.r);
    };
    /* resta attiva alla prossima apertura solo se il browser ha davvero conservato i file */
    const salvati = await mlCached(OA_F.slice(0, 2));
    if (ac.signal.aborted) throw new Error('annullato');
    if (salvati) lsSetOA('frasi');
    OA.st = 'pronto';
    oaUI();
  })();
  OA.job = job;
  job.catch(e => {
    if (OA.job !== job) return;
    oaStop();
    const stop = e?.message === 'annullato' || e?.name === 'AbortError';
    OA.st = stop ? (disco ? 'pronto-disco' : 'no') : 'errore';
    OA.err = stop ? '' : llmErr(e).slice(0, 200);
    oaUI();
  });
  return job;
}
async function oaRemove() {
  oaStop();
  lsSetOA(null);
  OA.st = 'no';
  oaUI();
  for (const [p] of OA_F.slice(0, 2)) await mlDel(p);
  const resta = await mlCached(OA_F.slice(0, 1));
  status(
    resta ? 'Rimozione non completata: riprova.' : 'IA open source rimossa da questo browser.',
    resta ? 'err' : 'ok',
  );
}
/* g = compiti da valutare sulla stessa frase: 'chat' comandi, 'mix' suoni, 'gen' generi, 'agg' aggettivi del beat */
async function oaChiedi(g, t) {
  await oaLoad();
  return new Promise((ok, ko) => {
    const id = ++OA.n,
      tm = setTimeout(() => {
        /* modello bloccato: si chiude e alla prossima richiesta si riparte */
        oaStop(new Error('risposta troppo lenta su questo computer'));
        OA.st = lsGetOA() === 'frasi' ? 'pronto-disco' : 'no';
        oaUI();
      }, OA_MS),
      fine = f => v => {
        clearTimeout(tm);
        f(v);
      };
    OA.att.set(id, { ok: fine(ok), ko: fine(ko) });
    OA.w.postMessage({ id, g, t: t.slice(0, 300) });
  });
}

/* ---------- AI Mix e AI Beat: aggiunge alla frase le parole che il motore locale riconosce ---------- */
const OA_MIX = {
    scuro: 'scuro',
    brillante: 'brillante',
    aggressivo: 'aggressivo',
    vintage: 'vintage',
    largo: 'largo',
    pulito: 'pulito',
    robotico: 'robot',
    lontano: 'lontano',
    vicino: 'intimo',
    telefono: 'telefono',
    caldo: 'caldo',
    eco: 'eco',
  },
  OA_BEAT = {
    scuro: 'scuro',
    triste: 'triste',
    allegro: 'allegro',
    essenziale: 'minimal',
    energico: 'energico',
  };
const oaMaiu = t => t[0].toUpperCase() + t.slice(1),
  /* parole che da sole non descrivono un suono: «mixa la voce», «beat a 140 bpm in la minore» */
  OA_VUOTE = new Set(
    (
      'beat base basi traccia tracce canzone brano pezzo musica preset mix mixa mixami mixare master masterizza bpm genera generami crea creami ' +
      'fai fammi fare metti mettimi vorrei voglio serve dammi sistema sistemami rendi suono suoni suonare per con una uno del dello della dei ' +
      'delle dal dalla nel nella sul sulla alla allo gli che come molto più piu bel bello bella nuovo nuova altro altra favore grazie tempo ' +
      'ritmo tonalità tonalita chiave scala maggiore minore diesis bemolle sol battuta battute voce voci vocal vocals cantante cantato batteria ' +
      'drum drums percussioni cassa rullante basso chitarra piano pianoforte tastiera tastiere pad synth melodia lead rap adlib'
    ).split(' '),
  ),
  oaVuota = t => !(t.toLowerCase().match(/[a-zà-ÿ]{3,}/g) || []).some(w => !OA_VUOTE.has(w)),
  /* aggettivi che parseBeatPrompt riconosce da solo */
  OA_BEAT_RE =
    /scur|cup[oa]|dark|tenebr|oscur|trist|malinc|allegr|felic|solar|happy|estiv|minimal|vuot|scarn|spogl|essenzial|pien[oa]|dens[oa]|carico|energic/;
/* «fai suonare la voce come al citofono» -> «come al citofono»: ordine e strumento davanti alla frase confondono il modello */
function oaSucco(kind, txt) {
  const ord =
      '(?:fa(?:i|mmi)? suonare|fammi|fai|metti(?:mi)?|rendi(?:mi)?|mixa(?:mi)?|sistema(?:mi)?|genera(?:mi)?|crea(?:mi)?|(?:mi )?serve|vorrei|voglio|dammi)\\s+',
    art = "(?:(?:un|una|uno|il|lo|la|i|gli|le)\\s+|l['’]\\s*)?",
    re =
      kind === 'mix'
        ? '^\\s*(?:' + ord + ')?' + art + '(?:' + oaNomi().join('|') + ')\\s+'
        : '^\\s*' + ord + art + '(?:beat|base|brano|pezzo|canzone|musica|traccia)\\s+';
  return txt.replace(new RegExp(re, 'iu'), '') || txt;
}
const oaCorta = t => (t.length > 60 ? t.slice(0, 57).trimEnd() + '…' : t);
/* Le regole vengono prima: al modello va solo quello che non riconoscono.
   Risposta: txt = frase da dare al motore locale, add = parole aggiunte; se è in dubbio anche dom e opz, da mostrare come pulsanti */
async function oaCapisci(kind, txt) {
  const t = ' ' + txt.toLowerCase() + ' ',
    gen = detectGenre(t),
    con = add => ({ txt: txt + (add.length ? ', ' + add.join(', ') : ''), add });
  if (oaVuota(txt)) return con([]);
  if (kind === 'mix') {
    if (localPreset(txt).noto) return con([]);
    const { mix: r } = await oaChiedi(['mix'], oaSucco('mix', txt));
    if (r.sicuro) return con([OA_MIX[r.top[0]]]);
    if (gen) return con([]);
    return {
      ...con([]),
      dom: 'Che suono vuoi per «' + oaCorta(txt) + '»?',
      opz: r.top.map(c => ({ t: oaMaiu(c), piu: OA_MIX[c] })),
      no: 'Nessuno: preset base',
    };
  }
  const nota = OA_BEAT_RE.test(t);
  if (gen && nota) return con([]);
  const r = await oaChiedi(['gen', 'agg'], oaSucco('beat', txt)),
    agg = !nota && r.agg.sicuro ? [OA_BEAT[r.agg.top[0]]] : [];
  if (gen) return con(agg);
  if (r.gen.sicuro) return con([r.gen.top[0], ...agg]);
  return {
    ...con(agg),
    dom: 'Che genere vuoi per «' + oaCorta(txt) + '»?',
    opz: r.gen.top.map(g => ({ t: g, piu: [g, ...agg].join(', ') })),
    no: 'Tieni ' + BEAT.genre,
  };
}
/* pulsanti del dubbio, uguali in AI Mix, AI Beat e Assistente */
function oaPuls(dom, opz, no, scegli, titolo = true) {
  const g = el('div', 'oascelte'),
    c = el('div', 'chips');
  g.setAttribute('role', 'group');
  g.setAttribute('aria-label', dom);
  opz.forEach((o, i) => {
    const b = el('button', 'si', o.t);
    b.type = 'button';
    b.onclick = () => scegli(i);
    c.append(b);
  });
  const n = el('button', null, no);
  n.type = 'button';
  n.onclick = () => scegli(-1);
  c.append(n);
  if (titolo) g.append(el('p', 'note', dom));
  g.append(c);
  return g;
}
/* domanda aperta in AI Mix o AI Beat: `vai` riceve le parole scelte, oppure '' per «nessuno» */
function oaDomanda(kind, vai) {
  const s = OA.scelte[kind];
  return s
    ? [
        oaPuls(s.dom, s.opz, s.no, i => {
          OA.scelte[kind] = null;
          vai(s.frase, i < 0 ? '' : s.opz[i].piu);
        }),
      ]
    : [];
}

/* ---------- Assistente: il codice trova la traccia, il modello sceglie solo il comando ---------- */
const OA_CMD = {
    alza: 'alza X di 3 db',
    abbassa: 'abbassa X di 3 db',
    solo: 'metti X in solo',
    muta: 'muta X',
    sinistra: 'sposta X a sinistra 50%',
    destra: 'sposta X a destra 50%',
    'più riverbero': 'più riverbero su X',
    'meno riverbero': 'meno riverbero su X',
    'più eco': 'più delay su X',
    'meno eco': 'meno delay su X',
    scalda: 'rendi X più caldo',
    schiarisci: 'rendi X brillante',
    scurisci: 'rendi X cupo',
  },
  /* come la gente chiama le tracce quando non usa il loro nome */
  OA_SIN = [
    ['voce|voci|vocal|cantante|cantato|rapper', /voce|voci|vocal|cantat|lead vox/i],
    ['batteria|tamburi|tamburo|percussioni|drums?', /batteria|tambur|percuss|drum/i],
    ['basso|bassi|808|sub', /bass|808|sub/i],
    ['chitarra|chitarre|chitarrista', /chitarr|guitar/i],
    ['pad|tappeto|sottofondo', /pad|archi|string/i],
    ['piano|pianoforte|tastiera|tastiere', /piano|tastier|keys/i],
    ['melodia|lead|synth', /melodi|lead|synth/i],
  ].map(([p, nm]) => [new RegExp('\\b(' + p + ')\\b'), nm, p]);
/* modi di dire comuni: se la frase ne tocca uno solo si risponde subito, senza aspettare il modello */
const OA_LEX = [
  ['alza', /non (riesco a |si |la |lo |ti )?sent|più presente|si perde|si sente (poco|appena|male)|sparisce|scompare|in secondo piano|troppo (bass|pian|debol)|(port|tir|mett)\S* (più )?(avanti|davanti|in primo piano)/],
  ['abbassa', /troppo (fort|alt[oa]\b|invadent|present)|invadent|(copr|sovrast|schiacci|soffoc)\S* (tutt|gli altri|il resto|la |il |le )|spacc\S* (le orecchie|i timpani)|assordant|esagerat|più indietro/],
  ['muta', /(lev|togli|spegn|zitt|elimin|nascond)\S*( di mezzo| via)?( (il|la|le|i|lo|gli) \S+)?( (un attimo|un momento|per (ora|adesso|un po)))|fai sparire|non mi serve|silenzi/],
  ['solo', /(solo|soltanto|solamente|nient.altro che)/],
  ['sinistra', /sinistra/],
  ['destra', /destra/],
  ['più riverbero', /chiesa|cattedral|sala grande|più spazio|respirare|troppo secc|troppo asciutt|più ambiente|più profond/],
  ['meno riverbero', /bagno|asciug|rimbomb|troppo riverber|troppo immers|impastat|grotta/],
  ['scalda', /fredd|gelid|calore|scald|senza corpo|metallic|sottil/],
  ['schiarisci', /spent[oa]|opac|ovattat|copert[ao]|sotto (un|una) (coperta|cuscino)|più (luce|luminos|aria)|cup[oa]/],
  ['scurisci', /stridul|pungent|strident|gracchi|sibil|troppo (brillant|acut|squillant)|acuti (fastidios|troppo)|(trapan|perfor|pung)\S*/],
];
function oaLex(txt) {
  const t = txt.toLowerCase(),
    hit = OA_LEX.filter(([, re]) => re.test(t)).map(([c]) => c);
  return hit.length === 1 ? hit[0] : null;
}
/* indice della prima traccia nominata: è quella di cui si parla («la voce si perde sotto la batteria») */
function oaTrack(txt) {
  const t = txt.toLowerCase();
  let at = Infinity,
    len = 0,
    ti = -1;
  const hit = (p, n, i) => {
    if (p >= 0 && (p < at || (p === at && n > len))) [at, len, ti] = [p, n, i];
  };
  tracks.forEach((x, i) => {
    const n = oaNomeT(x);
    if (n.length > 1) hit(t.indexOf(n), n.length, i);
  });
  OA_SIN.forEach(([re, nm]) => {
    const m = re.exec(t),
      i = m ? tracks.findIndex(x => nm.test(x.name)) : -1;
    if (i >= 0) hit(m.index, m[0].length, i);
  });
  return ti;
}
const oaNomeT = t => t.name.toLowerCase().replace(/^beat · /, '');
/* strumenti e tracce del progetto, pronti per un'espressione regolare (prima i nomi più lunghi) */
function oaNomi() {
  return [
    ...OA_SIN.flatMap(x => x[2].split('|')),
    'violino',
    'flauto',
    ...tracks.map(t => oaNomeT(t).trim().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).filter(n => n.length > 1),
  ].sort((a, b) => b.length - a.length);
}
/* il modello ha imparato frasi senza nomi di strumenti: contano verbi e aggettivi, non chi suona.
   Stessa funzione usata per calcolare i pesi: docs/prova-ia-somiglianza/nucleo.mjs */
function oaMaschera(txt) {
  return txt.replace(
    new RegExp(
      '(^|[^\\p{L}\\d])(?:(il|lo|la|i|gli|le|del|dello|della|dei|degli|delle|dal|dallo|dalla|sul|sullo|sulla|sui|sulle|al|allo|alla|ai|agli|alle)\\s+|(l|dell|all|dall|sull)[\'’]\\s*)?(' +
        oaNomi().join('|') +
        ')(?![\\p{L}\\d])',
      'giu',
    ),
    (m, pre, a, b) => pre + (/^(al|ai|ag)/i.test(a || b || '') ? 'alla traccia' : 'la traccia'),
  );
}
/* la stessa traccia dopo un po': può essere stata spostata, o sostituita con una copia da «Annulla». -1 se non c'è più */
function oaRitrova(t) {
  const i = tracks.indexOf(t);
  if (i >= 0) return i;
  const u = tracks.filter(x => x.name === t.name);
  return u.length === 1 ? tracks.indexOf(u[0]) : -1;
}
const oaNo = t => ({ reply: t, actions: [] }),
  oaPersa = t => oaNo('La traccia «' + t.name + '» non c’è più: non ho cambiato niente.');
function oaComando(cmd, ti) {
  return {
    reply: 'Fatto: ' + cmd + ' · ' + tracks[ti].name + '. Se intendevi altro, premi «Annulla».',
    actions: chatLocal1(OA_CMD[cmd].replace('X', 'traccia ' + (ti + 1))).actions,
  };
}
/* Risposta come quella degli altri motori, più `scelte` quando è in dubbio: { dom, opz: [{ t, fa }], no, faNo }.
   fa() si chiama solo dopo il clic e ricontrolla la traccia in quel momento */
async function oaChat(txt) {
  const loc = chatLocal(txt),
    a = loc.actions.length === 1 ? loc.actions[0] : null;
  if (a?.prompt && (a.op === 'ai_mix' || a.op === 'beat')) {
    const sc = a.op === 'ai_mix' ? trkOf(a.track, true) : 'm',
      tr = sc === 'm' ? null : tracks[sc],
      /* chatOp tiene 300 caratteri: le parole aggiunte in fondo devono starci */
      frase = a.prompt.slice(0, 250),
      r = await oaCapisci(a.op === 'beat' ? 'beat' : 'mix', frase),
      con = (prompt, scelta) => {
        const i = tr ? oaRitrova(tr) : 0;
        return i < 0
          ? oaPersa(tr)
          : {
              reply: scelta ? 'Fatto: ' + scelta + '. Se intendevi altro, premi «Annulla».' : loc.reply,
              actions: [{ ...a, ...(tr && { track: i + 1 }), prompt }],
            };
      };
    if (!r.opz) return con(r.txt, r.add.join(', '));
    return {
      ...oaNo(r.dom),
      scelte: {
        dom: r.dom,
        opz: r.opz.map(o => ({ t: o.t, fa: () => con(frase + ', ' + o.piu, o.piu) })),
        no: r.no,
        faNo: () => con(frase),
      },
    };
  }
  if (loc.actions.length) return loc;
  const ti = oaTrack(txt);
  /* «puoi scaldare la voce?» è un comando: con una traccia nominata conta solo l'inizio della frase */
  if (/^\s*(che cos|cos[’']|a cosa|perch[eé]|spiegami|qual)/i.test(txt) || (ti < 0 && /\?\s*$/.test(txt)))
    return oaNo(
      'Non so rispondere alle domande: posso cambiare il progetto. Prova con «la voce è troppo secca» o «accordi Lam Fa Do Sol ogni battuta».',
    );
  /* due tracce ai due lati: basta il codice */
  if (/da una parte|da un lato/i.test(txt) && /dall[’'] ?altr/i.test(txt)) {
    const [a, b] = txt.split(/\be\b(?=[^,;]*dall[’'] ?altr)/i).map(x => oaTrack(x));
    if (a >= 0 && b >= 0 && a !== b)
      return {
        reply: 'Fatto: ' + tracks[a].name + ' a sinistra, ' + tracks[b].name + ' a destra.',
        actions: [
          { op: 'track', track: a + 1, pan: -50 },
          { op: 'track', track: b + 1, pan: 50 },
        ],
      };
  }
  if (ti < 0)
    return oaNo('Su quale traccia? Scrivi il suo nome nella richiesta, per esempio «la voce è troppo secca».');
  const lex = oaLex(txt);
  if (lex) return oaComando(lex, ti);
  const tr = tracks[ti],
    { chat: r } = await oaChiedi(['chat'], oaMaschera(txt)),
    fa = c => {
      const i = oaRitrova(tr);
      return i < 0 ? oaPersa(tr) : oaComando(c, i);
    };
  if (r.sicuro) return fa(r.top[0]);
  const dom = 'Cosa vuoi fare su «' + tr.name + '»?';
  return {
    ...oaNo(dom),
    scelte: {
      dom,
      opz: r.top.map(c => ({ t: oaMaiu(c), fa: () => fa(c) })),
      no: 'Nessuno di questi',
      faNo: () => oaNo('Va bene, non ho cambiato niente. Prova a dirlo con altre parole.'),
    },
  };
}

/* ---------- riquadro per attivarla (Impostazioni IA e Assistente) ---------- */
function oaBox() {
  const box = el('div', 'oabox');
  box._draw = () => {
    box.replaceChildren();
    const note = t => box.append(el('p', 'note', t)),
      btn = (t, f, c) => {
        const b = el('button', c || null, t);
        b.onclick = f;
        return b;
      };
    if (OA.st === 'carico') {
      const pr = el('progress');
      pr.max = 1;
      pr.value = OA.p;
      pr.setAttribute('aria-label', "Preparazione dell'IA");
      note(OA.txt + ' · ' + Math.round(OA.p * 100) + '%. Intanto puoi continuare a usare l’app.');
      box.append(row(pr, btn('Annulla', () => OA.abort?.())));
      return;
    }
    if (OA.st === 'pronto' || OA.st === 'pronto-disco') {
      note(
        'IA open source attiva (multilingual-e5-small). Funziona su questo computer: niente account, niente costi, le tue frasi non escono dal browser. Se è in dubbio ti propone tre scelte.',
      );
      box.append(row(btn('Rimuovi dal computer', oaRemove)));
      return;
    }
    if (OA.st === 'errore')
      note('Non sono riuscito ad attivarla: ' + OA.err + '. Il motore locale continua a funzionare.');
    note(
      'Capisce i suoni e i comandi scritti a parole tue; se è in dubbio ti propone tre scelte. Si scarica da Hugging Face una volta sola, poi resta in questo browser. È gratis e non serve un account.',
    );
    box.append(row(btn('Attiva · ' + OA_MB + ' MB', () => oaLoad().catch(() => {}), 'acc')));
  };
  box._draw();
  return box;
}
