/* ---------- AI Mix: Prompt-to-Preset locale ---------- */
const KEYN = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
const DIVL = d =>
  ({ 0.25: '1/16', 0.5: '1/8', 0.75: '1/8 puntata', 1: '1/4', 1.5: '1/4 puntata', 2: '1/2' })[d] ||
  d + ' battiti';
function detectGenre(t) {
  for (const [r, g] of [
    [/k-?pop/, 'K-Pop'],
    [/\bplugg/, 'Pluggnb'],
    [/\brage\b/, 'Rage'],
    [/jersey/, 'Jersey Club'],
    [/baile|funk (brasil|carioca)|brazilian funk|mandel[aã]o/, 'Baile Funk'],
    [/amapiano|log ?drum/, 'Amapiano'],
    [/afro ?house/, 'Afro House'],
    [/afro ?tech/, 'Afro Tech'],
    [/afro ?drill/, 'Afro Drill'],
    [/afro ?trap/, 'Afrotrap'],
    [/afro ?swing/, 'Afroswing'],
    [/afro ?(r ?& ?b|rnb|soul|fusion)/, 'Afro R&B'],
    [/afro/, 'Afrobeats'],
    [/deep ?house/, 'Deep House'],
    [/dancehall/, 'Dancehall'],
    [/dubstep|riddim|brostep/, 'Dubstep'],
    [/future ?bass/, 'Future Bass'],
    [/trance/, 'Trance'],
    [/tech ?house/, 'Tech House'],
    [/synthwave|retrowave|anni ?80|80s|outrun/, 'Synthwave'],
    [/cinemat|orchestr|colonna sonora|soundtrack|epic|trailer/, 'Cinematico'],
    [/metal|hardcore|djent/, 'Metal'],
    [/country|bluegrass/, 'Country'],
    [/drill/, 'Drill'],
    [/\bukg\b|uk ?garage|2[- ]?step|garage/, 'UK Garage / 2-Step'],
    [/phonk/, 'Phonk'],
    [/grime/, 'Grime'],
    [/trap/, 'Trap'],
    [/reggaet|dembow|perreo/, 'Reggaeton'],
    [/reggae|dub ?reggae|ska\b/, 'Reggae'],
    [/drum ?(&|and|n|e) ?bass|\bdnb\b|jungle/, 'Drum & Bass'],
    [/techno|industrial/, 'Techno'],
    [/house|edm|dance/, 'House'],
    [/disco/, 'Disco'],
    [/funk/, 'Funk'],
    [/jazz|neo[- ]?soul|swing|blues|bossa/, 'Jazz / Neo-Soul'],
    [/gospel|\bsoul\b|motown|\bcoro\b/, 'Soul / Gospel'],
    [/r ?& ?b|\brnb\b/, 'R&B'],
    [/lo-?fi|chillhop/, 'Lo-fi'],
    [/\brock|punk|grunge|indie/, 'Rock'],
    [/ballat|ballad|romantic/, 'Ballata'],
    [/folk|acustic|cantautor/, 'Folk / Acustico'],
    [/boom ?bap|hip[- ]?hop|\brap\b/, 'Hip-Hop'],
    [/\bpop\b/, 'Pop'],
  ])
    if (r.test(t)) return g;
  return null;
}
function parseKey(t) {
  const m = t.match(
    /\bin\s+(do|re|mi|fa|sol|la|si|[a-g])\s*(#|♯|b|♭|diesis|bemolle)?\s*(minore|maggiore|min|maj|m)?\b/i,
  );
  if (!m) return null;
  const base = {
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
    }[m[1].toLowerCase()],
    acc = m[2] ? (/#|♯|diesis/.test(m[2]) ? 1 : -1) : 0;
  return {
    key: (((base + acc) % 12) + 12) % 12,
    scale: /maggiore|maj/.test(m[3] || '') ? 'maggiore' : 'minore',
  };
}
function localPreset(txt, S, sel) {
  const t = ' ' + txt.toLowerCase() + ' ',
    has = r => r.test(t),
    M = [],
    add = (engine, mode, params, say) => M.push({ engine, mode, params, say });
  const tgt = has(/808|\bbass|basso|\bsub\b/)
    ? 'bass'
    : has(/batteri|drum|cassa|kick|rullante|snare|percuss/)
      ? 'drums'
      : has(/master|mix finale|\bbus\b|mastering/)
        ? 'master'
        : has(/melodi|synth|piano|tastier|chitarr|\bpad\b|\blead\b|archi|arpegg|pluck/)
          ? 'melody'
          : has(/\bvoc|voce|cantat|strofa|ritornell|\brap\b|ad-?lib/)
            ? 'voce'
            : TGTN[sel]
              ? sel
              : 'voce';
  if (S && S.target && S.target !== tgt) S = null;
  const g = detectGenre(t) || (BEAT.lanes ? BEAT.genre : null),
    K = parseKey(t) || (BEAT.lanes ? { key: BEAT.key, scale: BEAT.scale } : null);
  const f = {
    dark: has(/scur|cup[oa]|dark|tenebr|oscur|grav/),
    air: has(/arios|aria |brill|apert|luminos|cristall/),
    aggr: has(/aggress|\bdur[oa]|cattiv|grint|spint|in faccia|potent/),
    lofi: has(/lo-?fi|vintage|vecch|sporc|polver|cassett|vinil/),
    wide: has(/larg|ampi|wide|stereo|spazios/),
    clean: has(/pulit|clean|natural|trasparent/),
    robot: has(/robot|metallic|t-?pain|effetto auto-?tune/),
    far: has(/lontan|riverber|cattedral|etere|sogn/),
    dry: has(/secc|\bdry\b|asciutt|vicin|intim/),
    phone: has(/telefon|radio|megafon/),
    chorus: has(/ritornell|chorus|hook/),
    warm: has(/cald|warm|morbid|avvolg/),
    dub: has(/\bdub\b|\beco\b|delay|echo/),
  };
  if (tgt === 'voce') {
    add(
      'cancello',
      'cancello',
      {
        thr: S ? Math.round(clamp(S.floor + 6, -80, -25)) : -50,
        rng: -20,
        ratio: 4,
        att: 2,
        rel: 150,
        hp: 80,
        lp: 12000,
      },
      'Noise Gate morbido' + (S ? ' tarato sul rumore misurato' : ''),
    );
    const hs = f.dark ? -3 : f.air ? 2.5 : 0,
      lmc = f.warm ? -1 : -2.5,
      lmF = clamp(S?.lmF || 280, 150, 300),
      pres = f.aggr ? 3 : f.dark ? -1 : 1.5;
    add(
      'bussola',
      'bussola',
      {
        bands: [
          nb('lcut', f.dark ? 110 : 90),
          nb('lshelf', 200, f.warm ? 1.5 : 0),
          { ...nb('bell', lmF, lmc), q: 1.2 },
          { ...nb('bell', 3200, pres), q: 0.8 },
          nb('hshelf', f.dark ? 8000 : 11000, hs),
        ],
      },
      (
        'EQ voce: taglio sotto ' +
        (f.dark ? 110 : 90) +
        ' Hz, ' +
        lmc +
        ' dB a ' +
        lmF +
        ' Hz, presenza ' +
        (pres > 0 ? '+' : '') +
        pres +
        ' dB' +
        (hs ? ', alti ' + (hs > 0 ? '+' : '') + hs + ' dB' : '')
      ).replace(/(\d)\.(\d)/g, '$1,$2'),
    );
    const NAT = [
        'Rock',
        'Metal',
        'Ballata',
        'Folk / Acustico',
        'Country',
        'Soul / Gospel',
        'Cinematico',
        'Jazz / Neo-Soul',
        'Funk',
        'Reggae',
        'Lo-fi',
      ].includes(g),
      sp0 =
        {
          Trap: 0,
          Drill: 8,
          Phonk: 12,
          'UK Garage / 2-Step': 40,
          Grime: 30,
          'Hip-Hop': 120,
          Pop: 55,
          Reggaeton: 10,
          'R&B': 25,
          House: 40,
          Techno: 40,
          'Drum & Bass': 40,
          Disco: 50,
          Funk: 90,
          Reggae: 80,
          'Lo-fi': 70,
          Rock: 110,
          Ballata: 100,
          'Folk / Acustico': 150,
          'Jazz / Neo-Soul': 160,
          Metal: 110,
          Country: 130,
          'Soul / Gospel': 120,
          Cinematico: 130,
          'K-Pop': 30,
          Synthwave: 60,
          Dancehall: 15,
          Afrobeats: 20,
          Amapiano: 35,
          'Baile Funk': 10,
          'Tech House': 45,
          Trance: 45,
          'Future Bass': 20,
          Dubstep: 30,
          'Jersey Club': 15,
          Pluggnb: 0,
          Rage: 0,
          'Deep House': 50,
          'Afro House': 40,
          'Afro Tech': 40,
          Afroswing: 20,
          'Afro R&B': 25,
          'Afro Drill': 8,
          Afrotrap: 15,
        }[g] ?? 45,
      speed = f.robot ? 0 : f.clean ? Math.max(sp0, 90) : sp0;
    add(
      'sintonia',
      'sintonia',
      { speed, amt: f.robot ? 1 : f.clean || NAT ? 0.6 : 1, ...(K || {}) },
      'Auto-Tune: retune speed ' + speed + ' ms' + (K ? ' in ' + KEYN[K.key] + ' ' + K.scale : ''),
    );
    const hard =
      f.aggr ||
      [
        'Drill',
        'Trap',
        'Grime',
        'Phonk',
        'Rock',
        'Metal',
        'Rage',
        'Dubstep',
        'Baile Funk',
        'Afro Drill',
        'Drum & Bass',
      ].includes(g);
    add(
      'ciurma',
      'gola',
      hard
        ? { gate: -55, peak: 0.75, lev: 0.6, fast: '8', out: 0 }
        : { gate: -65, peak: 0.4, lev: 0.55, fast: '4', out: 0 },
      hard
        ? 'Catena voce aggressiva: picchi schiacciati, voce in faccia'
        : 'Catena voce morbida: voce in primo piano senza pompare',
    );
    if (f.aggr || g === 'Drill' || g === 'Grime')
      add(
        'fornace',
        'fornace',
        {
          model: 'transistor',
          drive: f.aggr ? 16 : 10,
          mix: 0.35,
          tone: f.dark ? -1 : 1,
          lc: 150,
          hc: 12000,
          auto: true,
        },
        'Saturazione a transistor ' + (f.aggr ? 16 : 10) + ' dB, mix 35%',
      );
    else if (g === 'Rock')
      add(
        'fornace',
        'fornace',
        { model: 'valvola', drive: 10, mix: 0.4, tone: 0.5, lc: 120, hc: 14000, auto: true },
        'Saturazione valvolare 10 dB, mix 40%: grinta rock',
      );
    else if (f.warm || NAT || g === 'R&B')
      add(
        'fornace',
        'fornace',
        { model: 'nastro', drive: 8, mix: 0.6, tone: -0.5, lc: 30, hc: 16000, auto: true },
        'Saturazione a nastro calda',
      );
    if (f.lofi || g === 'Phonk')
      add(
        'polvere',
        'polvere',
        { rum: 0.25, osc: 0.3, dist: 0.25, digi: 0.15, spazio: 0.15, magn: 0.3, tone: f.dark ? -0.4 : 0 },
        'Colore lo-fi vintage (Tempest)',
      );
    if (f.phone) add('polvere', 'radiolina', {}, 'Effetto telefono / radio');
    add(
      'quiete',
      'sibilo',
      { f: 6500, thr: f.air ? -34 : -30, rng: f.air ? 10 : 8, mode: 'banda' },
      'De-Esser a 6,5 kHz',
    );
    if (
      !f.dark &&
      (f.air ||
        [
          'Pop',
          'K-Pop',
          'R&B',
          'Ballata',
          'House',
          'Disco',
          'Afrobeats',
          'Future Bass',
          'Trance',
          'Soul / Gospel',
          'Pluggnb',
          'Afro R&B',
          'Deep House',
          'Afro House',
        ].includes(g) ||
        f.chorus)
    ) {
      const hi = f.air ? 0.6 : 0.4;
      add(
        'bussola',
        'brezza',
        { mid: 0.3, high: hi, tone: 11000, mix: 1 },
        'Air Exciter al ' + hi * 100 + '% sopra 11 kHz',
      );
    }
    if (!f.dry) {
      const D = {
        Drill: ['scogliera', { div: 0.5, fb: 0.55, mix: 0.2, filt: 1200, res: 2, sat: 0.5 }],
        Grime: ['scogliera', { div: 0.5, fb: 0.7, mix: 0.3, filt: 900, res: 4, sat: 0.6 }],
        'UK Garage / 2-Step': ['scogliera', { div: 1.5, fb: 0.45, mix: 0.25, filt: 3000, res: 1.5 }],
        Pop: ['richiamo', { style: 'pingpong', sync: true, div: 0.5, fb: 0.4, mix: 0.15 }],
        Phonk: ['richiamo', { style: 'nastro', sync: true, div: 0.75, fb: 0.45, mix: 0.25, hc: 3500 }],
        Reggae: ['scogliera', { div: 0.75, fb: 0.6, mix: 0.28, filt: 1500, res: 2, sat: 0.4 }],
        Rock: [
          'richiamo',
          { style: 'nastro', sync: true, div: 0.25, fb: 0.15, mix: 0.14, lc: 300, hc: 4000 },
        ],
        'R&B': ['richiamo', { style: 'pingpong', sync: true, div: 0.75, fb: 0.35, mix: 0.16 }],
        'Jazz / Neo-Soul': [
          'richiamo',
          { style: 'nastro', sync: true, div: 0.75, fb: 0.2, mix: 0.08, lc: 300, hc: 4000 },
        ],
        'Folk / Acustico': [
          'richiamo',
          { style: 'nastro', sync: true, div: 0.5, fb: 0.2, mix: 0.08, lc: 300, hc: 5000 },
        ],
        Ballata: ['richiamo', { style: 'pingpong', sync: true, div: 0.75, fb: 0.35, mix: 0.14 }],
        Dancehall: ['scogliera', { div: 0.75, fb: 0.5, mix: 0.22, filt: 1800, res: 2, sat: 0.3 }],
        Metal: [
          'richiamo',
          { style: 'nastro', sync: true, div: 0.25, fb: 0.15, mix: 0.12, lc: 300, hc: 4000 },
        ],
        Synthwave: ['richiamo', { style: 'pingpong', sync: true, div: 0.75, fb: 0.45, mix: 0.22 }],
        Trance: ['richiamo', { style: 'pingpong', sync: true, div: 0.75, fb: 0.45, mix: 0.2 }],
        Cinematico: ['richiamo', { style: 'pingpong', sync: true, div: 1, fb: 0.4, mix: 0.15 }],
        'Deep House': ['richiamo', { style: 'pingpong', sync: true, div: 0.75, fb: 0.4, mix: 0.18 }],
        'Afro House': ['richiamo', { style: 'pingpong', sync: true, div: 0.75, fb: 0.45, mix: 0.2 }],
        'Afro Drill': ['scogliera', { div: 0.5, fb: 0.55, mix: 0.2, filt: 1200, res: 2, sat: 0.5 }],
      }[g] || [
        'richiamo',
        { style: 'nastro', sync: true, div: 0.75, fb: 0.35, mix: 0.18, lc: 250, hc: 4500 },
      ];
      if (f.dub) D[1].mix = Math.min(0.4, D[1].mix + 0.1);
      add(
        'richiamo',
        D[0],
        D[1],
        (D[0] === 'scogliera' ? 'Dub Delay ' : 'Delay ') +
          DIVL(D[1].div) +
          ' a tempo, mix ' +
          Math.round(D[1].mix * 100) +
          '%',
      );
    }
    const rm = f.dry
        ? 0.06
        : f.far
          ? 0.35
          : f.air
            ? 0.24
            : ({
                Drill: 0.12,
                Ballata: 0.28,
                'Folk / Acustico': 0.2,
                'Jazz / Neo-Soul': 0.2,
                Rock: 0.14,
                Techno: 0.15,
              }[g] ?? 0.18),
      rmS =
        f.dark ||
        ['Jazz / Neo-Soul', 'Folk / Acustico', 'Ballata', 'Country', 'Soul / Gospel', 'Cinematico'].includes(
          g,
        );
    add(
      'abisso',
      'abisso',
      {
        mode: rmS ? 'sala' : 'lamiera',
        mix: rm,
        decay: f.far ? 3.6 : f.air ? 2.4 : 1.8,
        damp: f.dark ? 4500 : 9000,
        pre: 30,
        lc: 250,
      },
      'Riverbero ' + (rmS ? 'da sala' : 'a lamiera') + ', mix ' + Math.round(rm * 100) + '%',
    );
    if (f.wide || f.chorus) {
      add('sintonia', 'gemelli', { mix: 0.45 }, 'Raddoppio stereo per allargare la voce');
      add(
        'orizzonte',
        '',
        { w: [1, 1.4, 1.6], mono: 150, monoOn: true, haas: 0.15 },
        'Immagine stereo larga, bassi in mono sotto 150 Hz',
      );
    }
  } else if (
    tgt === 'bass' &&
    !(
      has(/808|\bsub\b/) ||
      [
        'Trap',
        'Drill',
        'Phonk',
        'Grime',
        'Hip-Hop',
        'UK Garage / 2-Step',
        'Reggaeton',
        'Afrobeats',
        'Amapiano',
        'Dancehall',
        'Baile Funk',
        'Jersey Club',
        'Pluggnb',
        'Rage',
        'Afroswing',
        'Afro R&B',
        'Afro Drill',
        'Afrotrap',
      ].includes(g) ||
      (!g && !has(/elettric|chitarr|contrabb|synth|funk|slap/))
    )
  ) {
    const grit = f.aggr || g === 'Rock' || has(/distort|sporc|satur|grint/);
    add(
      'bussola',
      'bussola',
      {
        bands: [
          nb('lcut', 35),
          { ...nb('bell', 80, f.dark ? 2 : 1), q: 1 },
          { ...nb('bell', 250, -2.5), q: 1 },
          { ...nb('bell', 800, f.dark ? 0 : 1.5), q: 1 },
          nb('hshelf', 5000, f.dark ? -4 : f.air ? 2 : 0),
        ],
      },
      'EQ basso: pulizia sotto 35 Hz, +1 dB a 80 Hz, −2,5 dB a 250 Hz, definizione a 800 Hz',
    );
    add(
      'ciurma',
      'ciurma',
      { mode: 'opt', thr: -20, ratio: 4, att: 10, rel: 150, mix: 1, auto: true },
      'Compressore ottico 4:1: basso uniforme sotto le dita',
    );
    if (grit || f.warm)
      add(
        'fornace',
        'fornace',
        {
          model: grit ? 'valvola' : 'nastro',
          drive: grit ? 12 : 7,
          mix: grit ? 0.5 : 0.4,
          tone: 0,
          lc: 30,
          hc: 9000,
          auto: true,
        },
        'Saturazione ' + (grit ? 'valvolare' : 'a nastro') + ' sul basso',
      );
    add('orizzonte', '', { w: [1, 1, 1], mono: 120, monoOn: true, haas: 0 }, 'Bassi in mono sotto 120 Hz');
  } else if (tgt === 'bass') {
    const dirty = f.lofi || f.aggr || g === 'Phonk' || has(/distort|sporc|satur/);
    add(
      'bussola',
      'bussola',
      {
        bands: [
          nb('lcut', 28),
          { ...nb('bell', 55, f.dark ? 2 : 1), q: 1 },
          { ...nb('bell', 250, -3), q: 1 },
          nb('bell', 2500, dirty ? 2 : 0),
          nb('hshelf', 8000, f.dark ? -4 : 0),
        ],
      },
      'EQ 808: pulizia sotto 28 Hz, +1 dB a 55 Hz, −3 dB a 250 Hz',
    );
    add(
      'fornace',
      'fondale',
      { f: 55, harm: 0.7, odd: 0.35 },
      "Armoniche sub: l'808 si sente anche sui telefoni",
    );
    if (dirty)
      add(
        'fornace',
        'fornace',
        {
          model: g === 'Phonk' ? 'fuzz' : 'transistor',
          drive: g === 'Phonk' ? 20 : 14,
          mix: 0.7,
          tone: -0.5,
          lc: 30,
          hc: 7000,
          auto: true,
        },
        'Distorsione ' + (g === 'Phonk' ? 'fuzz' : 'a transistor') + " sull'808, mix 70%",
      );
    if (f.lofi || g === 'Phonk')
      add(
        'polvere',
        'polvere',
        { rum: 0.15, osc: 0.1, dist: 0.45, digi: 0.25, spazio: 0, magn: 0.2, tone: -0.3 },
        'Sporcizia vintage (Tempest)',
      );
    add(
      'fornace',
      'mannaia',
      { inp: dirty || f.aggr ? 5 : 3, ceil: -1, soft: 0.3, shape: 'morbido', out: 0 },
      'Clipper morbido +' + (dirty || f.aggr ? 5 : 3) + ' dB',
    );
    add(
      'orizzonte',
      '',
      { w: [1, 1, 1], mono: 120, monoOn: true, haas: 0 },
      'Bass Splitter a 120 Hz: sub in mono',
    );
  } else if (tgt === 'drums') {
    add(
      'cancello',
      'colpo',
      { att: f.aggr ? 0.6 : 0.35, sus: f.dry ? -0.4 : 0, spd: 0.5, mix: 1 },
      'Transienti: attacco +' + Math.round((f.aggr ? 0.6 : 0.35) * 100) + '%',
    );
    add(
      'ciurma',
      'ciurma',
      { mode: 'fev', thr: -22, ratio: f.aggr ? 8 : 4, att: 1, rel: 80, mix: 0.55, auto: true },
      'Compressione parallela FET, mix 55%',
    );
    if (f.lofi || g === 'Phonk')
      add(
        'polvere',
        'polvere',
        { rum: 0.2, osc: 0.1, dist: 0.3, digi: 0.3, spazio: 0.1, magn: 0.2 },
        'Colore lo-fi',
      );
    add(
      'fornace',
      'mannaia',
      { inp: f.aggr ? 5 : 4, ceil: -0.3, soft: 0.4, shape: 'morbido', out: 0 },
      'Clipper sul bus batteria',
    );
    if (f.far || f.wide)
      add(
        'abisso',
        'abisso',
        { mode: 'lamiera', mix: 0.12, decay: 1.2, pre: 10, lc: 300 },
        'Riverbero corto sulla batteria',
      );
  } else if (tgt === 'melody') {
    const hp = f.dark ? 180 : 140,
      hs = f.dark ? -3 : f.air ? 2 : 0,
      pr = f.aggr ? 1.5 : f.dark ? -1.5 : 0;
    add(
      'bussola',
      'bussola',
      {
        bands: [
          nb('lcut', hp),
          nb('lshelf', 250, f.warm ? 1 : 0),
          { ...nb('bell', 400, -1.5), q: 1 },
          { ...nb('bell', 3000, pr), q: 0.8 },
          nb('hshelf', f.dark ? 7000 : 10000, hs),
        ],
      },
      (
        'EQ melodia: passa-alto a ' +
        hp +
        ' Hz (spazio per cassa e basso), −1,5 dB a 400 Hz' +
        (pr ? ', presenza ' + (pr > 0 ? '+' : '') + pr + ' dB' : '') +
        (hs ? ', alti ' + (hs > 0 ? '+' : '') + hs + ' dB' : '')
      ).replace(/(\d)\.(\d)/g, '$1,$2'),
    );
    const dp = S?.pub?.risonanza_dB > 5 ? 8 : f.clean ? 5 : 6;
    add(
      'quiete',
      'quiete',
      { depth: dp, sharp: 0.6, sens: 0.5, lo: 1800, hi: 6000, mix: 1 },
      'Soppressore di risonanze 1,8–6 kHz fino a −' + dp + ' dB',
    );
    if (f.warm)
      add(
        'fornace',
        'fornace',
        { model: 'nastro', drive: 6, mix: 0.5, tone: -0.5, lc: 30, hc: 16000, auto: true },
        'Saturazione a nastro morbida',
      );
    if (f.lofi || g === 'Phonk')
      add(
        'polvere',
        'polvere',
        { rum: 0.2, osc: 0.25, dist: 0.2, digi: 0.15, spazio: 0.1, magn: 0.3, tone: f.dark ? -0.4 : 0 },
        'Colore lo-fi vintage (Tempest)',
      );
    if (f.dub)
      add(
        'richiamo',
        'richiamo',
        { style: 'pingpong', sync: true, div: 0.75, fb: 0.35, mix: 0.15, lc: 300, hc: 5000 },
        'Delay ping-pong 1/8 puntata a tempo, mix 15%',
      );
    if (f.wide || f.chorus || !f.dry)
      add(
        'orizzonte',
        '',
        { w: [1, f.wide ? 1.35 : 1.2, f.wide ? 1.6 : 1.4], mono: 150, monoOn: true, haas: 0 },
        'Ampiezza controllata: ' + (f.wide ? 'larga' : 'aperta') + ' sugli alti, mono sotto 150 Hz',
      );
    if (!f.dry) {
      const rm = f.far ? 0.3 : f.air ? 0.18 : 0.12;
      add(
        'abisso',
        'abisso',
        {
          mode: f.dark ? 'sala' : 'lamiera',
          mix: rm,
          decay: f.far ? 3.2 : 1.8,
          damp: f.dark ? 4500 : 9000,
          pre: 20,
          lc: 350,
        },
        'Riverbero ' +
          (f.dark ? 'da sala scura' : 'a lamiera') +
          ', mix ' +
          Math.round(rm * 100) +
          '%, asciutto sotto 350 Hz',
      );
    }
  } else {
    add(
      'ciurma',
      'ciurma',
      { mode: 'vcl', thr: -14, ratio: 2, att: 30, rel: 300, mix: 1, auto: true },
      'Colla del bus: compressore VCA 2:1',
    );
    add(
      'orizzonte',
      '',
      { w: [0.9, 1.1, f.wide ? 1.35 : 1.2], mono: 120, monoOn: true, haas: 0 },
      'Bassi in mono sotto 120 Hz, alti più larghi',
    );
    const club =
      [
        'Drill',
        'Trap',
        'Phonk',
        'Grime',
        'UK Garage / 2-Step',
        'Hip-Hop',
        'Reggaeton',
        'House',
        'Techno',
        'Drum & Bass',
        'Tech House',
        'Trance',
        'Dubstep',
        'Future Bass',
        'Jersey Club',
        'Baile Funk',
        'Rage',
        'Amapiano',
        'Afrobeats',
        'Dancehall',
        'Deep House',
        'Afro House',
        'Afro Tech',
        'Afro Drill',
        'Afroswing',
        'Afrotrap',
      ].includes(g) || has(/club|forte|loud|urban|discoteca/);
    add(
      'fornace',
      'mannaia',
      { inp: club ? 2 : 1, ceil: -1, soft: 0.5, shape: 'morbido', out: 0 },
      'Clipper morbido +' + (club ? 2 : 1) + ' dB prima del limiter',
    );
    add(
      'tesoro',
      '',
      {
        target: club ? 'club' : 'streaming',
        air: f.air ? 1.5 : f.dark ? -1 : 0.5,
        lo: f.dark ? 1 : 0,
        mb: true,
        r: 1.5,
        ceil: -1,
      },
      'Treasure ' +
        (club ? 'per club, elettronica e urban (−9 LUFS)' : 'per lo streaming (−14 LUFS)') +
        ', ceiling −1 dB: il volume si regola sul mix misurato',
    );
  }
  /* noto = la frase contiene già un aggettivo che queste regole sanno usare */
  const noto = Object.entries(f).some(([k, v]) => v && k !== 'chorus');
  return { target: tgt, genre: g, modules: M, noto };
}
const MIX_SYS = () =>
  'You are the mix assistant of PRT Studio, a browser DAW with 5 DSP engines. Reply with ONLY one JSON object, no prose: {"modules":[{"engine":"<engine>","mode":"<mode>","params":{...},"say":"short Italian sentence describing the change, with numbers"}],"summary":"one Italian sentence"}. Use only engines, modes and parameter names from this list (defaults shown, strings must be one of the listed values; omit params you do not change). Order modules as a real chain (gate, EQ, pitch, dynamics, saturation, de-esser, rider, air, delay, reverb, stereo). Use the measured analysis when present. The payload field "target" says what the track is: voce (vocal chain: gate, EQ, pitch, compression, de-esser, rider, air, delay, reverb); batteria (cancello/colpo transients, more attack when crest factor is low, ciurma/ciurma glue with mode vcl, bussola cut of 200-400 Hz mud, fornace/mannaia clipper); 808_basso (orizzonte mono below 120 Hz when correlation under 120 Hz is below 0.97, fornace/fondale sub harmonics and/or fornace/forgia when 0.5-2 kHz is weak, ciurma/ciurma mode opt for steady sustain, bussola cut at 100-250 Hz); melodia (bussola high-pass at 120-180 Hz, quiete/quiete for harsh 2-5 kHz resonances, orizzonte or abisso for controlled width and space); master (the chain is placed on the master bus: bussola light EQ within +-2 dB, fornace/mannaia clipper up to 3 dB, orizzonte with mono below 120 Hz, then tesoro with target club = -9 LUFS for club, electronic and urban music (streaming = -14 LUFS for pop, rock, acoustic, jazz, ballads), ceil -1; the app measures LUFS and sets the tesoro maximizer itself). Do not use vocal-only modules (sintonia, ciurma/gola, ciurma/timone, quiete/sibilo) unless target is voce.\n' +
  fxSchema();

/* ---------- AI Mix: finestra ---------- */
const AIMIX = {
  src: 'mic',
  dub: true,
  wob: false,
  prompt: '',
  busy: false,
  met: null,
  ana: [],
  key: '',
  pre: [],
  preSrc: '',
  sc: null,
  target: 'auto',
  bpm: null,
};
const rawSc = () => (AIMIX.sc === 'm' ? 'm' : AIMIX.sc != null && tracks[AIMIX.sc] ? AIMIX.sc : sel),
  mixSc = () => (AIMIX.target === 'master' ? 'm' : rawSc()),
  mixTgt = () => (AIMIX.target && AIMIX.target !== 'auto' ? AIMIX.target : guessTarget(rawSc()));
function tabOn() {
  $('#aiChatB')?.classList.toggle('on', !!wins.chat?.isConnected);
  $('#aiMixB')?.classList.toggle('on', !!wins.aimix?.isConnected);
  $('#aiBeatB')?.classList.toggle('on', !!wins.aibeat?.isConnected);
}
function openMix() {
  shell('aimix', {
    n: 'AI Mix',
    sk: 'ai',
    w: 640,
    title: 'AI Mix · Correzione automatica e preset da una frase',
    close: tabOn,
    body: mixBody,
  });
  tabOn();
}
const outList = a => {
  const u = el('ul', 'out');
  a.forEach(s => u.append(el('li', null, s)));
  return u;
};
function mixBody() {
  const root = el('div', 'ai'),
    sc = mixSc();
  if (!AIMIX.srcUser && mixTgt() !== 'voce' && AIMIX.src === 'mic') AIMIX.src = 'trk';
  const tg = mixTgt(),
    rb = () => setTimeout(() => wins.aimix?.rebuild()),
    tS = pick(
      [...tracks.map((t, i) => [i, t.name]), ['m', busName('mst') + ' (master)']],
      () => mixSc(),
      v => {
        AIMIX.sc = v === 'm' ? 'm' : +v;
        if (v !== 'm' && AIMIX.target === 'master') AIMIX.target = 'auto';
        rb();
      },
      'Traccia di destinazione',
    ),
    ml = el('span', 'note');
  reg(ml, () => (ml.textContent = 'Motore: ' + aiLabel()));
  const gear = el('button', null, 'Impostazioni IA');
  gear.onclick = openAISet;
  const tP = pick(
    [['auto', 'Automatico · ' + TGTN[guessTarget(rawSc())]], ...Object.entries(TGTN)],
    () => AIMIX.target || 'auto',
    v => {
      AIMIX.target = v;
      if (v !== 'auto' && v !== 'voce' && AIMIX.src === 'mic') AIMIX.src = 'trk';
      rb();
    },
    'Tipo di sorgente da correggere',
  );
  root.append(
    nameRow('AI Mix', 'Ascolta, misura e corregge la catena della traccia con i 5 motori DSP'),
    row(el('span', 'plab', 'Destinazione'), tS, el('span', 'sp'), ml, gear),
    row(
      el('span', 'plab', 'Target'),
      tP,
      el(
        'span',
        'note',
        {
          voce: 'Gate, EQ, compressione, de-esser, rider e aria',
          drums: 'Punch, glue, pulizia 200–400 Hz e clipper',
          bass: 'Mono sotto 120 Hz, armoniche sub e sustain',
          melody: 'Passa-alto, risonanze 2–5 kHz e spazio',
          master: 'Sul bus Stereo Out: EQ leggero, clipper, mono e Treasure a −9 LUFS',
        }[tg],
      ),
    ),
  );
  const A = el('div', 'sec'),
    go = el(
      'button',
      'acc',
      tg === 'master'
        ? 'Analizza & Masterizza'
        : tg === 'voce'
          ? 'Analizza & Correggi (5s)'
          : 'Analizza & Correggi',
    ),
    bar = el('div', 'bar'),
    bi = el('i');
  bar.append(bi);
  AIMIX.bar = bi;
  go.onclick = () => runAnalysis(go);
  A.append(
    el('h3', null, 'A · Analizza e correggi · ' + TGTN[tg]),
    tg === 'master'
      ? row(
          go,
          el(
            'span',
            'note',
            'Calcola il mix (fino a 12 s) senza i plugin del master: LUFS integrati, true peak, bilanciamento e ampiezza stereo.',
          ),
        )
      : row(
          pick(
            [
              ['mic', 'Microfono (5 s)'],
              ['trk', tg === 'voce' ? 'Audio della traccia' : 'Traccia (audio o MIDI, senza i suoi plugin)'],
            ],
            () => AIMIX.src,
            v => {
              AIMIX.src = v;
              AIMIX.srcUser = true;
            },
            'Sorgente da analizzare',
          ),
          go,
        ),
    bar,
  );
  if (AIMIX.met) {
    const m = el('div', 'met');
    AIMIX.met.forEach(([l, v]) => {
      const d = el('div');
      d.append(el('b', null, v), el('span', null, l));
      m.append(d);
    });
    A.append(m);
  }
  if (AIMIX.ana.length) A.append(outList(AIMIX.ana));
  const kb = el('button', null, 'Rileva tonalità e BPM dal beat');
  kb.onclick = () => runKeyBpm(kb);
  const chk = (l, k) => {
    const lb = el('label', 'aichk'),
      c = el('input');
    c.type = 'checkbox';
    c.checked = AIMIX[k];
    c.onchange = () => (AIMIX[k] = c.checked);
    lb.append(c, document.createTextNode(' ' + l));
    return lb;
  };
  A.append(
    el('h3', null, 'Tonalità e BPM dal beat'),
    row(kb, chk('Dub Delay a tempo', 'dub'), chk('Wobble filter a tempo', 'wob')),
    el(
      'p',
      'note',
      "Usa il beat di AI Beat se c'è, altrimenti il file audio più lungo su un'altra traccia: imposta BPM del progetto e scala di Parrot.",
    ),
  );
  if (AIMIX.bpm) {
    const hb = (l, f, al) => {
      const b = el('button', 'mini', l);
      b.title = al;
      b.setAttribute('aria-label', al);
      b.onclick = () => {
        const v = Math.round(clamp(f(AIMIX.bpm), 40, 240));
        if (v === AIMIX.bpm) return;
        AIMIX.bpm = v;
        setBpm(v);
        status('BPM del progetto: ' + v + '. Siren e Tide risincronizzati.', 'ok');
        wins.aimix?.rebuild();
      };
      return b;
    };
    A.append(
      row(
        el('span', 'plab', 'BPM rilevati'),
        el('b', 'bpmv', AIMIX.bpm + ' BPM'),
        hb('÷2', x => x / 2, 'Dimezza i BPM'),
        hb('×2', x => x * 2, 'Raddoppia i BPM'),
        el(
          'span',
          'note',
          'Se il tempo è metà o doppio, correggilo con un clic: delay e modulazioni si risincronizzano.',
        ),
      ),
    );
  }
  if (AIMIX.key) A.append(outList([AIMIX.key]));
  const B = el('div', 'sec'),
    inp = el('input', 'pin');
  inp.type = 'text';
  inp.value = AIMIX.prompt;
  inp.placeholder = "es. Voce rock calda con un po' di eco";
  inp.setAttribute('aria-label', 'Descrivi il suono');
  inp.oninput = () => (AIMIX.prompt = inp.value);
  const ap = el('button', 'acc', 'Applica preset');
  ap.onclick = () => runPrompt(ap);
  inp.onkeydown = e => {
    if (e.key === 'Enter') runPrompt(ap);
  };
  const chips = el('div', 'chips');
  [
    'Voce rock grintosa',
    'Ritornello Pop arioso',
    'Voce jazz calda e naturale',
    'Chitarra acustica ariosa',
    'Basso elettrico funk',
    'Batteria rock potente',
    'Voce Drill scura e aggressiva',
    '808 Phonk sporca',
    'Master House per il club',
    'Master largo e brillante',
  ].forEach(s => {
    const c = el('button', null, s);
    c.onclick = () => {
      AIMIX.prompt = s;
      inp.value = s;
      runPrompt(ap);
    };
    chips.append(c);
  });
  B.append(
    el('h3', null, 'B · Preset da una frase'),
    row(inp, ap),
    ...oaDomanda('mix', (frase, piu) => {
      AIMIX.prompt = inp.value = frase;
      runPrompt(ap, { piu });
    }),
    chips,
  );
  if (AIMIX.pre.length) B.append(el('p', 'note', AIMIX.preSrc), outList(AIMIX.pre));
  const un = el('button', null, 'Annulla ultima modifica IA');
  un.disabled = !UNDO;
  un.onclick = () => {
    aiUndo();
    wins.aimix?.rebuild();
  };
  root.append(
    A,
    B,
    row(
      un,
      el(
        'span',
        'note',
        'Ogni modifica crea o aggiorna i plugin della catena di «' +
          fxScTarget(sc) +
          '»: aprili dal mixer per ritoccarli.',
      ),
    ),
  );
  return [root];
}
async function runAnalysis(btn) {
  if (AIMIX.busy) return;
  AIMIX.busy = true;
  btn.disabled = true;
  const prog = f => {
    if (AIMIX.bar) AIMIX.bar.style.width = Math.min(100, f * 100) + '%';
  };
  try {
    const gen0 = projGen;
    await ensure();
    let sc = mixSc();
    const tg = mixTgt(),
      nm = fxScTarget(sc),
      T0 = sc === 'm' ? null : tracks[sc];
    let data,
      buf = null,
      mraw = null;
    if (tg !== 'master' && AIMIX.src === 'mic') {
      if (!inSrc && !(await openInput())) return;
      status(
        'Ascolto per 5 secondi: ' +
          (tg === 'voce'
            ? 'canta o parla come in registrazione.'
            : 'suona o fai suonare la parte vicino al microfono.'),
        'ok',
      );
      data = await framesLive(5, prog);
    } else if (tg === 'voce') {
      const t = sc === 'm' ? null : tracks[sc],
        r = t?.regions.filter(r => r.buf).sort((a, b) => b.buf.duration - a.buf.duration)[0];
      if (!r) {
        status(
          'La traccia «' +
            nm +
            '» non contiene audio registrato: scegli una traccia con una registrazione, oppure usa il microfono.',
          'err',
        );
        return;
      }
      status("Analizzo l'audio di «" + t.name + '»…');
      data = await framesFromBuffer(r.buf, 10, 4096, 0.05, prog);
    } else {
      const mx = tg === 'master' ? 12 : 10;
      status(
        "Calcolo l'audio di «" + nm + '» senza i ' + (sc === 'm' ? 'plugin del master' : 'suoi plugin') + '…',
      );
      if (tg === 'master' && sc === 'm' && masterFast()) {
        mraw = await renderScope('m', { maxS: mx, pre: true, raw: true, onP: f => prog(f * 0.4) });
        buf = mraw && (await renderMaster(mraw, mx, []));
      } else buf = await renderScope(sc, { maxS: mx, onP: f => prog(f * 0.4) });
      if (!buf) {
        status('«' + nm + '» non contiene audio né note MIDI da analizzare.', 'err');
        return;
      }
      data = await framesFromBuffer(buf, mx, 4096, 0.05, f => prog(0.4 + f * 0.3));
    }
    const S = aiStats(data, { loose: tg !== 'voce' });
    if (!S || S.silent) {
      status('Segnale troppo basso per misurare: alza il guadagno o controlla che la traccia suoni.', 'err');
      return;
    }
    const R =
      tg === 'drums'
        ? modsDrums(S)
        : tg === 'bass'
          ? modsBass(S, buf)
          : tg === 'melody'
            ? modsMelody(S, buf)
            : tg === 'master'
              ? modsMaster(S, buf)
              : modsVoice(S);
    S.target = tg;
    S.pub = R.pub;
    if (gen0 !== projGen) {
      status('Correzione non applicata: nel frattempo hai aperto un altro progetto.', 'err');
      return;
    }
    if (T0) {
      sc = tracks.indexOf(T0);
      if (sc < 0) {
        status('Correzione non applicata: la traccia «' + T0.name + '» non c’è più.', 'err');
        return;
      }
    }
    AIMIX.met = R.met;
    aiSnap(sc);
    AIMIX.ana = [...applyModules(sc, R.mods, 'mix'), ...R.notes];
    AIMIX.last = S;
    if (tg === 'master') {
      status('Regolo il loudness sul mix misurato…');
      const L = await masterLoud(R.T, f => prog(0.7 + f * 0.3), mraw);
      if (gen0 !== projGen) {
        status('Misura fermata: nel frattempo hai aperto un altro progetto.', 'err');
        return;
      }
      if (L) {
        AIMIX.met.push(['dopo la catena', aiF1(L.I) + ' LUFS · ' + aiF1(L.tp) + ' dBTP']);
        AIMIX.ana.push(
          'Misura dopo la catena: ' +
            aiF1(L.I) +
            ' LUFS integrati, true peak ' +
            aiF1(L.tp) +
            ' dBTP (maximizer +' +
            aiF1(L.max) +
            ' dB, ceiling ' +
            aiF1(L.ceil) +
            ' dB, obiettivo ' +
            R.T +
            ' LUFS)',
        );
      }
    }
    prog(1);
    status(
      'Correzione ' + TGTN[tg] + ' applicata a «' + nm + '»: ' + AIMIX.ana.length + ' interventi.',
      'ok',
    );
  } catch (e) {
    status('Analisi non riuscita: ' + (e?.message || e), 'err');
  } finally {
    AIMIX.busy = false;
    btn.disabled = false;
    wins.aimix?.rebuild();
  }
}
async function runKeyBpm(btn) {
  if (AIMIX.busy) return;
  AIMIX.busy = true;
  btn.disabled = true;
  try {
    const gen0 = projGen;
    await ensure();
    let sc = mixSc();
    const T0 = sc === 'm' ? null : tracks[sc];
    let key, scale, bpm, src;
    if (BEAT.lanes) {
      key = BEAT.key;
      scale = BEAT.scale;
      bpm = BEAT.bpm;
      src = 'AI Beat';
    } else {
      let best = null;
      tracks.forEach((t, i) => {
        if (i === sc) return;
        t.regions.forEach(r => {
          if (r.buf && (!best || r.buf.duration > best.r.buf.duration)) best = { r, i };
        });
      });
      if (!best) {
        status(
          "Nessun beat trovato: genera un beat in AI Beat o importa il file audio del beat su un'altra traccia.",
          'err',
        );
        return;
      }
      status('Ascolto il beat per stimare BPM e tonalità…');
      bpm = estBpm(best.r.buf);
      const k = await estKey(best.r.buf);
      key = k.key;
      scale = k.scale;
      src = '«' + tracks[best.i].name + '»';
    }
    if (gen0 !== projGen) {
      status('Correzione non applicata: nel frattempo hai aperto un altro progetto.', 'err');
      return;
    }
    if (T0) {
      sc = tracks.indexOf(T0);
      if (sc < 0) {
        status('Correzione non applicata: la traccia «' + T0.name + '» non c’è più.', 'err');
        return;
      }
    }
    setBpm(bpm);
    AIMIX.bpm = Math.round(clamp(+bpm || 96, 40, 240));
    const mods = [
      {
        engine: 'sintonia',
        mode: 'sintonia',
        params: { key, scale },
        say: 'Auto-Tune in ' + KEYN[key] + ' ' + scale,
      },
    ];
    if (AIMIX.dub)
      mods.push({
        engine: 'richiamo',
        mode: 'scogliera',
        params: { div: 0.5, fb: 0.5, mix: 0.2 },
        say: 'Dub Delay a 1/8, sincronizzato a ' + bpm + ' BPM',
      });
    if (AIMIX.wob)
      mods.push({
        engine: 'marea',
        mode: 'marea',
        params: {
          steps: MPAT['Respiro'].slice(),
          len: 4,
          depth: 0.25,
          smooth: 0.8,
          filt: 0.8,
          res: 4,
          mix: 0.6,
        },
        say: 'Wobble filter (Tide) a tempo di ' + bpm + ' BPM',
      });
    aiSnap(sc);
    const s2 = applyModules(sc, mods, 'mix');
    AIMIX.key = 'Da ' + src + ': ' + bpm + ' BPM, ' + KEYN[key] + ' ' + scale + '. ' + s2.join(' · ');
    status('Tonalità e BPM impostati: ' + KEYN[key] + ' ' + scale + ', ' + bpm + ' BPM.', 'ok');
  } catch (e) {
    status('Stima non riuscita: ' + (e?.message || e), 'err');
  } finally {
    AIMIX.busy = false;
    btn.disabled = false;
    wins.aimix?.rebuild();
  }
}
/* piu = parole scelte con i pulsanti del dubbio ('' = nessuna); chiedi = false quando non c'è nessuno a cui chiedere */
async function runPrompt(btn, { piu = null, chiedi = true } = {}) {
  const txt = AIMIX.prompt.trim();
  if (!txt) {
    status('Scrivi come vuoi il suono, per esempio «Ritornello Pop arioso».', 'err');
    return;
  }
  if (AIMIX.busy) return;
  AIMIX.busy = true;
  btn.disabled = true;
  OA.scelte.mix = null;
  try {
    const gen0 = projGen;
    await ensure();
    let oa = null,
      oaE = '';
    if (piu) oa = { txt: txt + ', ' + piu, add: [piu] };
    else if (piu === null && aiMode() === 'aperto') {
      const gen = projGen;
      status("L'IA open source legge la frase…");
      try {
        oa = await oaCapisci('mix', txt);
      } catch (e) {
        oaE = llmErr(e);
      }
      if (gen !== projGen) {
        status('Preset non applicato: nel frattempo hai aperto un altro progetto.', 'err');
        return;
      }
      if (oa?.opz && chiedi) {
        OA.scelte.mix = { ...oa, frase: txt };
        status('Scegli il suono con i pulsanti sotto la frase: non ho ancora cambiato niente.');
        return;
      }
    }
    const loc = localPreset(oa ? oa.txt : txt, AIMIX.last, mixTgt());
    let sc = loc.target === 'master' ? 'm' : mixSc();
    const T0 = sc === 'm' ? null : tracks[sc],
      S = AIMIX.last && AIMIX.last.target === loc.target ? AIMIX.last : null;
    let mods = loc.modules,
      src = 'Motore locale: ' + (loc.genre ? loc.genre + ' · ' : '') + TGTN[loc.target];
    if (oa) src = src.replace('Motore locale', 'IA open source') + (oa.add.length ? ' · ' + oa.add.join(', ') : '');
    else if (oaE) src += ' (IA open source non disponibile: ' + oaE + ')';
    if (aiKey()) {
      status('Chiedo il preset a ' + aiLabel() + '…');
      try {
        const j = await llmJSON(
          MIX_SYS(),
          JSON.stringify({
            richiesta: txt,
            target: TGT_LLM[loc.target],
            traccia: fxScTarget(sc),
            bpm: +$('#bpm').value,
            tonalita_beat: BEAT.lanes ? KEYN[BEAT.key] + ' ' + BEAT.scale : null,
            analisi: S?.pub || null,
            catena_attuale: fxList(sc).map(p => p.k + '/' + (p.s ? p.mode : '')),
          }),
        );
        if (Array.isArray(j.modules) && j.modules.length) {
          mods = j.modules.slice(0, 14);
          src = aiLabel() + (j.summary ? ': ' + String(j.summary).slice(0, 200) : '');
        }
      } catch (e) {
        src = 'Motore locale (' + aiLabel() + ' non disponibile: ' + llmErr(e) + ')';
      }
      if (gen0 !== projGen) {
        status('Preset non applicato: nel frattempo hai aperto un altro progetto.', 'err');
        return;
      }
    }
    if (T0) {
      sc = tracks.indexOf(T0);
      if (sc < 0) {
        status('Preset non applicato: la traccia «' + T0.name + '» non c’è più.', 'err');
        return;
      }
    }
    aiSnap(sc);
    fxList(sc)
      .filter(p => p.ai === 'pre')
      .forEach(p => {
        if (
          !mods.some(m => {
            const r = resolveFx(m.engine, m.mode);
            return r && r[0] === p.k && (!p.s || r[1] === p.mode);
          })
        )
          p.on = false;
      });
    AIMIX.pre = applyModules(sc, mods, 'pre');
    AIMIX.preSrc = src;
    if (sc === 'm') {
      const tp = M.fx.find(q => q.k === 'tesoro' && q.on);
      if (tp && tracks.some(t => t.regions.length)) {
        status('Regolo il loudness di Treasure sul mix…');
        const T = TARG[tp.target]?.[1] ?? -14,
          L = await masterLoud(T);
        if (gen0 !== projGen) {
          status('Misura fermata: nel frattempo hai aperto un altro progetto.', 'err');
          return;
        }
        if (L)
          AIMIX.pre.push(
            'Loudness misurato dopo la catena: ' +
              aiF1(L.I) +
              ' LUFS, true peak ' +
              aiF1(L.tp) +
              ' dBTP (maximizer +' +
              aiF1(L.max) +
              ' dB, obiettivo ' +
              T +
              ' LUFS)',
          );
      }
    }
    status(
      'Preset applicato a «' +
        fxScTarget(sc) +
        '»: ' +
        AIMIX.pre.slice(0, 3).join(', ') +
        (AIMIX.pre.length > 3 ? '…' : ''),
      'ok',
    );
  } catch (e) {
    status('Preset non applicato: ' + (e?.message || e), 'err');
  } finally {
    AIMIX.busy = false;
    btn.disabled = false;
    wins.aimix?.rebuild();
    if (OA.scelte.mix) wins.aimix?.querySelector('.oascelte button')?.focus();
  }
}

/* ---------- AI Beat: motore di sintesi (zero campioni) ---------- */
const ARR_DEF = () => ({
  part: 'drums',
  vol: 0.62,
  kdrive: 0.35,
  kdec: 0.45,
  hdec: 1,
  dec: 1.4,
  glide: 0.08,
  bdrive: 0.3,
  punch: 12,
  btype: '808',
  wave: 'pluck',
  cut: 3200,
  rel: 0.25,
});
const BTYPES = [
  ['808', '808 (sub con glide)'],
  ['synth', 'Basso synth'],
  ['elettrico', 'Basso elettrico'],
];
const ARRC = {};
const arrCurve = a => ARRC[a.toFixed(2)] || (ARRC[a.toFixed(2)] = colorCurve(a, 0));
const ARRPW = new WeakMap(),
  arrPW = (ac, k, amps) => {
    let m = ARRPW.get(ac);
    if (!m) ARRPW.set(ac, (m = {}));
    if (!m[k]) {
      const re = new Float32Array(amps.length + 1),
        im = new Float32Array(amps.length + 1);
      amps.forEach((x, i) => (im[i + 1] = x));
      m[k] = ac.createPeriodicWave(re, im);
    }
    return m[k];
  };
const PW_PIANO = [...Array(28)].map((_, i) => {
    const h = i + 1;
    return Math.pow(h, -1.3) * Math.abs(Math.sin((Math.PI * h) / 7.3)) * (h === 1 ? 1.6 : 1);
  }),
  PW_ORGAN = [1, 0.85, 0.55, 0.7, 0, 0.32, 0, 0.36, 0, 0, 0, 0.14],
  KTRIM = {
    piano: 0.62,
    keys: 0.47,
    organ: 0.75,
    bell: 0.5,
    pad: 1.2,
    square: 1.35,
    guitar: 1,
    pluck: 1,
    lead: 1,
  },
  kchOf = w => (/^smp:/.test(w || '') ? 0.08 : (KCH[w] ?? 0.25)),
  KCH = {
    piano: 0.12,
    keys: 0.45,
    pad: 0.4,
    pluck: 0.28,
    lead: 0.22,
    organ: 0.42,
    guitar: 0.16,
    bell: 0.2,
    square: 0.08,
  };
const WAVES = [
  ['piano', 'Pianoforte'],
  ['keys', 'Piano elettrico'],
  ['guitar', 'Chitarra elettrica'],
  ['pluck', 'Pluck / chitarra pizzicata'],
  ['pad', 'Pad / archi'],
  ['organ', 'Organo'],
  ['lead', 'Lead synth'],
  ['square', 'Square / chiptune'],
  ['bell', 'Campana FM'],
];
function arrDrum(ac, out, p, w, n, v, S) {
  const srcs = [],
    g = G(ac, 0);
  g.connect(out);
  let end = 0.3;
  const osc = (t, f) => {
      const o = ac.createOscillator();
      o.type = t;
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
    },
    env = (gg, pk, a, l) => {
      gg.gain.setValueAtTime(0, w);
      gg.gain.linearRampToValueAtTime(pk, w + a);
      gg.gain.exponentialRampToValueAtTime(0.0008, w + a + l);
    };
  if (n === 36) {
    const o = osc('sine', 50),
      sh = shaper(ac, arrCurve(p.kdrive)),
      l = p.kdec;
    o.frequency.setValueAtTime(165, w);
    o.frequency.exponentialRampToValueAtTime(48, w + 0.07);
    o.connect(sh);
    sh.connect(g);
    env(g, v, 0.002, l);
    const c = nz(),
      hp = BQ(ac, 'highpass', 3500, 0.7),
      cg = G(ac, 0);
    c.connect(hp);
    hp.connect(cg);
    cg.connect(out);
    cg.gain.setValueAtTime(0.3 * v, w);
    cg.gain.exponentialRampToValueAtTime(0.001, w + 0.012);
    end = l + 0.01;
  } else if (n === 38) {
    const s = nz(),
      bp = BQ(ac, 'bandpass', 1900, 0.8),
      ng = G(ac, 0),
      o = osc('triangle', 190),
      og = G(ac, 0);
    s.connect(bp);
    bp.connect(ng);
    ng.connect(g);
    o.connect(og);
    og.connect(g);
    g.gain.value = v;
    o.frequency.setValueAtTime(240, w);
    o.frequency.exponentialRampToValueAtTime(180, w + 0.03);
    env(ng, 0.85, 0.001, 0.2 * p.hdec);
    env(og, 0.55, 0.001, 0.09);
    end = 0.22 * p.hdec;
  } else if (n === 39) {
    const s = nz(),
      bp = BQ(ac, 'bandpass', 1150, 1.4),
      ng = G(ac, 0);
    s.connect(bp);
    bp.connect(ng);
    ng.connect(g);
    g.gain.value = v;
    ng.gain.setValueAtTime(0, w);
    [0, 0.01, 0.021].forEach(t => {
      ng.gain.setValueAtTime(0.9, w + t);
      ng.gain.exponentialRampToValueAtTime(0.06, w + t + 0.009);
    });
    ng.gain.setValueAtTime(0.75, w + 0.032);
    ng.gain.exponentialRampToValueAtTime(0.001, w + 0.032 + 0.22 * p.hdec);
    end = 0.26 * p.hdec;
  } else if (n === 37) {
    const o = osc('triangle', 1700),
      o2 = osc('square', 480),
      og = G(ac, 0),
      s = nz(),
      bp = BQ(ac, 'bandpass', 2600, 1.5),
      ng = G(ac, 0);
    o.connect(og);
    o2.connect(og);
    s.connect(bp);
    bp.connect(ng);
    og.connect(g);
    ng.connect(g);
    g.gain.value = v;
    env(og, 0.35, 0.0005, 0.03);
    env(ng, 0.4, 0.0005, 0.025);
    end = 0.05;
  } else if (n === 45) {
    const o = osc('sine', 230);
    o.frequency.setValueAtTime(260, w);
    o.frequency.exponentialRampToValueAtTime(205, w + 0.03);
    o.connect(g);
    env(g, 0.8 * v, 0.002, 0.22);
    end = 0.25;
  } else if (n === 42 || n === 46) {
    const hb = HATB[ac.sampleRate]?.b;
    if (hb) {
      const s = ac.createBufferSource();
      s.buffer = hb;
      s.connect(g);
      srcs.push(s);
    } else {
      const mix = G(ac, 0.14);
      [2, 3, 4.16, 5.43, 6.79, 8.21].forEach(r => osc('square', 40 * r).connect(mix));
      const s = nz(),
        ng = G(ac, 0.45),
        hp = BQ(ac, 'highpass', 7200, 0.7),
        bp = BQ(ac, 'bandpass', 10500, 0.6);
      s.connect(ng);
      mix.connect(hp);
      ng.connect(hp);
      hp.connect(bp);
      bp.connect(g);
    }
    if (S.oh && S.ohEnd > w) {
      S.oh.gain.cancelScheduledValues(w);
      S.oh.gain.setTargetAtTime(0, w, 0.008);
      S.ohEnd = w;
    }
    const l = (n === 46 ? 0.38 : 0.035 + 0.035 * v) * p.hdec;
    env(g, v * (n === 46 ? 0.75 : 0.9), 0.001, l);
    end = l;
    if (n === 46) {
      S.oh = g;
      S.ohEnd = w + l;
    }
  } else if (n === 56) {
    const m2 = G(ac, 0.5);
    [540, 800].forEach(f => osc('square', f).connect(m2));
    const bp = BQ(ac, 'bandpass', 2640, 1.2);
    m2.connect(bp);
    bp.connect(g);
    env(g, 0.8 * v, 0.001, 0.3);
    end = 0.32;
  } else {
    g.disconnect();
    return null;
  }
  srcs.forEach(s => {
    s.start(w);
    s.stop(w + end + 0.08);
  });
  return {
    stop() {
      srcs.forEach(s => {
        try {
          s.stop();
        } catch (_) {}
      });
    },
    end: w + end + 0.1,
  };
}
INST.arrembaggio = {
  n: 'Beat Engine',
  s: 'Motore di AI Beat: batteria, basso (808, synth, elettrico), accordi e melodia, tutto sintetico',
  sk: 'ai',
  w: 560,
  def: ARR_DEF,
  mk(ac, p, dest) {
    arrHatPrep(ac.sampleRate);
    const vol = G(ac, p.vol),
      bsum = G(ac),
      bsh = shaper(ac, arrCurve(p.bdrive), '2x'),
      blp = BQ(ac, 'lowpass', 1800, 0.7),
      ksum = G(ac, 1.45),
      S = {};
    let cur = null,
      bk = '';
    vol.connect(dest);
    bsum.connect(bsh);
    bsh.connect(blp);
    blp.connect(vol);
    ksum.connect(vol);
    const bass = (w, n, v, d) => {
      if (/^smp:/.test(p.btype || '')) {
        const r = smpPlay(ac, p.btype.slice(4), n, v * 1.15, d, w, vol, 0.12);
        if (r) {
          cur = null;
          return r;
        }
      }
      const bt = smpFb(p.btype || '808', 'elettrico'),
        f = m2f(n),
        o = ac.createOscillator(),
        g = G(ac, 0),
        fp = o.frequency,
        am = g.gain,
        pk = (bt === 'synth' ? 0.3 : bt === 'elettrico' ? 0.5 : 0.55) * v,
        tc = Math.max(0.03, bt === 'elettrico' ? Math.min(p.dec, 1.2) / 3 : p.dec / 4.6);
      o.type = bt === 'synth' ? 'sawtooth' : bt === 'elettrico' ? 'triangle' : 'sine';
      let leg = false;
      if (cur && w > cur.w + 0.01 && w < cur.end - 0.004) {
        leg = true;
        const pg = cur.g.gain;
        pg.cancelScheduledValues(w);
        pg.setTargetAtTime(0, w, 0.015);
        fp.setValueAtTime(m2f(cur.n), w);
        fp.setTargetAtTime(f, w, Math.max(0.004, p.glide / 3));
        const lv = Math.max(0.05, cur.pk * Math.exp(-(w - cur.w - 0.01) / cur.tc));
        am.setValueAtTime(0, w);
        am.linearRampToValueAtTime(lv, w + 0.012);
        am.setTargetAtTime(0, w + 0.012, tc);
      } else {
        fp.setValueAtTime(f * Math.pow(2, (bt === '808' ? p.punch : p.punch / 8) / 12), w);
        fp.exponentialRampToValueAtTime(f, w + 0.04);
        am.setValueAtTime(0, w);
        am.linearRampToValueAtTime(pk, w + 0.003);
        am.setTargetAtTime(0, w + 0.01, tc);
      }
      const off = w + Math.max(0.05, d);
      am.setTargetAtTime(0, off, 0.04);
      o.connect(g);
      g.connect(bsum);
      o.start(w);
      o.stop(off + 0.35);
      cur = { w, n, g, pk: leg ? cur.pk : pk, tc, end: off };
      return {
        stop() {
          try {
            o.stop();
          } catch (_) {}
        },
        end: off + 0.35,
      };
    };
    let kin = null,
      kwet = null;
    const lfos = [];
    const chIni = () => {
      if (kin) return;
      kin = G(ac, 1);
      kwet = G(ac, kchOf(p.wave));
      kin.connect(ksum);
      kwet.connect(ksum);
      [
        [0.011, 0.55, -0.8],
        [0.016, 0.79, 0.8],
      ].forEach(([dt, r, pn]) => {
        const dl = ac.createDelay(0.05);
        dl.delayTime.value = dt;
        const lf = ac.createOscillator(),
          lg = G(ac, 0.0021);
        lf.frequency.value = r;
        lf.connect(lg);
        lg.connect(dl.delayTime);
        lf.start();
        lfos.push(lf);
        const sp = ac.createStereoPanner();
        sp.pan.value = pn;
        kin.connect(dl);
        dl.connect(sp);
        sp.connect(kwet);
      });
    };
    /* voci di accordi e melodia: pianoforte a 3 corde con martelletto, Rhodes FM con tine, pluck a filtro, supersaw stereo, organo a drawbar, lead con vibrato, campana FM, chitarra con cassa, chiptune */
    const keys = (w, n, v, d) => {
      chIni();
      if (/^smp:/.test(p.wave)) {
        const r = smpPlay(ac, p.wave.slice(4), n, v * 0.8, d, w, kin, Math.max(0.12, p.rel));
        if (r) return r;
      }
      const f = m2f(n),
        out = G(ac, 0),
        srcs = [],
        wv = smpFb(p.wave, 'piano'),
        A = out.gain,
        tone = clamp(p.cut / 3200, 0.3, 3),
        kt = clamp((n - 60) / 24, -1, 1);
      d = Math.max(0.05, d);
      const trim = G(ac, KTRIM[wv] ?? 1);
      out.connect(trim);
      trim.connect(kin);
      v = clamp(v, 0.05, 1);
      const osc = (t, fr, dt) => {
          const o = ac.createOscillator();
          if (typeof t === 'string') o.type = t;
          else o.setPeriodicWave(t);
          o.frequency.value = fr;
          if (dt) o.detune.value = dt;
          srcs.push(o);
          return o;
        },
        gn = (x, to) => {
          const q = G(ac, x);
          q.connect(to);
          return q;
        },
        nz = (len, f0, q, lv, to) => {
          const s = ac.createBufferSource();
          s.buffer = noiseBuf(ac);
          s.loop = true;
          const b = BQ(ac, 'bandpass', f0, q),
            e = G(ac, 0);
          s.connect(b);
          b.connect(e);
          e.connect(to);
          e.gain.setValueAtTime(lv, w);
          e.gain.exponentialRampToValueAtTime(0.0005, w + len);
          srcs.push(s);
        },
        ENV = (pk, att, st, rel) => {
          A.setValueAtTime(0, w);
          A.linearRampToValueAtTime(pk, w + att);
          let t = w + att;
          for (const [lv, tc, du] of st) {
            if (t >= w + d) break;
            A.setTargetAtTime(lv, t, tc);
            t += du;
          }
          A.setTargetAtTime(0, Math.max(w + att, w + d), rel);
          return w + Math.max(att, d) + rel * 6;
        };
      let end;
      if (wv === 'piano') {
        const lp = BQ(ac, 'lowpass', 1, 0.5);
        lp.connect(out);
        const pw = arrPW(ac, 'piano', PW_PIANO);
        [-1.3, 0, 1.4].forEach((dt, i) => osc(pw, f, dt).connect(gn(i === 1 ? 0.36 : 0.28, lp)));
        osc('sine', f).connect(gn(0.22, out));
        nz(0.025, 1800 + f, 0.9, 0.05 * v, out);
        lp.frequency.setValueAtTime(Math.min(16000, f * (4 + 12 * v) * tone), w);
        lp.frequency.setTargetAtTime(Math.min(9000, f * 2.4 + 400), w + 0.005, 0.3 + 0.3 * (1 - v));
        const pk = 0.34 * (0.35 + 0.65 * v),
          t1 = 0.2 * (1 - 0.4 * kt);
        end = ENV(
          pk,
          0.003,
          [
            [pk * 0.35, t1, t1 * 2.5],
            [0, 2.8 * (1 - 0.55 * kt), 99],
          ],
          0.07 + p.rel / 8,
        );
      } else if (wv === 'keys') {
        const c = osc('sine', f),
          m = osc('sine', f),
          mg = G(ac, 0);
        m.connect(mg);
        mg.connect(c.frequency);
        mg.gain.setValueAtTime(f * (1 + 2.4 * v) * Math.min(tone, 1.6), w);
        mg.gain.setTargetAtTime(f * 0.3, w + 0.002, 0.3);
        c.connect(gn(0.55, out));
        const tn = osc('sine', f * 7),
          tg = G(ac, 0);
        tn.connect(tg);
        tg.connect(out);
        tg.gain.setValueAtTime(0.1 * v * (1 - 0.5 * kt), w);
        tg.gain.setTargetAtTime(0, w + 0.002, 0.025);
        const pk = 0.44 * (0.4 + 0.6 * v);
        end = ENV(
          pk,
          0.003,
          [
            [pk * 0.55, 0.5, 1],
            [0, 2.2 * (1 - 0.45 * kt), 99],
          ],
          0.08 + p.rel / 6,
        );
      } else if (wv === 'pluck') {
        const lp = BQ(ac, 'lowpass', 1, 1.3);
        lp.connect(out);
        osc('sawtooth', f, -7).connect(gn(0.3, lp));
        osc('sawtooth', f, 7).connect(gn(0.3, lp));
        osc('triangle', f * 2).connect(gn(0.14, lp));
        lp.frequency.setValueAtTime(Math.min(15000, f * (5 + 14 * v) * tone), w);
        lp.frequency.setTargetAtTime(f * 1.3 + 250, w + 0.003, 0.06 + 0.06 * (1 - v));
        end = ENV(0.32 * (0.4 + 0.6 * v), 0.002, [[0, 0.3 * (1 - 0.35 * kt), 99]], 0.05 + p.rel / 8);
      } else if (wv === 'pad') {
        const lp = BQ(ac, 'lowpass', Math.min(12000, f * 3.2 * tone + 500), 0.6);
        lp.connect(out);
        const lf = osc('sine', 0.15 + Math.random() * 0.1),
          lg = G(ac, f * 1.1 * tone + 180);
        lf.connect(lg);
        lg.connect(lp.frequency);
        [-17, -9, -3, 3, 9, 17].forEach((dt, i) => {
          const sp = ac.createStereoPanner();
          sp.pan.value = ((i / 5) * 2 - 1) * 0.85;
          sp.connect(lp);
          osc('sawtooth', f, dt + (Math.random() - 0.5) * 3).connect(gn(0.1, sp));
        });
        osc('sine', f / 2).connect(gn(0.1, lp));
        end = ENV(0.34 * (0.5 + 0.5 * v), 0.28, [[0.3 * (0.5 + 0.5 * v), 0.6, 99]], 0.35 + p.rel / 2);
      } else if (wv === 'organ') {
        const o1 = osc(arrPW(ac, 'organ', PW_ORGAN), f),
          o2 = osc('sine', f / 2),
          vb = osc('sine', 6.4),
          vg = G(ac, f * 0.0035);
        vb.connect(vg);
        vg.connect(o1.frequency);
        vg.connect(o2.frequency);
        o1.connect(gn(0.26, out));
        o2.connect(gn(0.13, out));
        nz(0.012, 3200, 0.7, 0.05 * v + 0.02, out);
        end = ENV(0.85 * (0.6 + 0.4 * v), 0.006, [], 0.03 + p.rel / 10);
      } else if (wv === 'lead') {
        const lp = BQ(ac, 'lowpass', 1, 2),
          sh = shaper(ac, arrCurve(0.22));
        lp.connect(sh);
        sh.connect(out);
        const os = [osc('sawtooth', f, -8), osc('sawtooth', f, 8), osc('square', f / 2)];
        os[0].connect(gn(0.26, lp));
        os[1].connect(gn(0.26, lp));
        os[2].connect(gn(0.1, lp));
        const vb = osc('sine', 5.5),
          vg = G(ac, 0);
        vb.connect(vg);
        os.forEach(o => vg.connect(o.detune));
        vg.gain.setValueAtTime(0, w);
        vg.gain.setValueAtTime(0, w + 0.18);
        vg.gain.linearRampToValueAtTime(14, w + 0.5);
        lp.frequency.setValueAtTime(Math.min(14000, f * (4 + 6 * v) * tone + 400), w);
        lp.frequency.setTargetAtTime(Math.min(10000, f * 2.2 * tone + 600), w + 0.01, 0.16);
        end = ENV(0.22 * (0.5 + 0.5 * v), 0.006, [[0.18 * (0.5 + 0.5 * v), 0.15, 99]], 0.07 + p.rel / 5);
      } else if (wv === 'bell') {
        const c = osc('sine', f),
          m = osc('sine', f * 3.5),
          mg = G(ac, 0);
        m.connect(mg);
        mg.connect(c.frequency);
        mg.gain.setValueAtTime(f * (1.2 + 2 * v), w);
        mg.gain.setTargetAtTime(f * 0.15, w + 0.002, 0.35);
        c.connect(gn(0.5, out));
        const c2 = osc('sine', f * 2.76),
          g2 = G(ac, 0);
        c2.connect(g2);
        g2.connect(out);
        g2.gain.setValueAtTime(0.1 * v, w);
        g2.gain.setTargetAtTime(0, w, 0.22);
        end = ENV(0.38 * (0.5 + 0.5 * v), 0.002, [[0, 1.1 * (1 - 0.4 * kt), 99]], 0.2 + p.rel / 4);
      } else if (wv === 'guitar') {
        const pre = BQ(ac, 'highpass', 90, 0.7),
          sh = shaper(ac, arrCurve(0.8)),
          mid = BQ(ac, 'peaking', 1600, 1),
          cab = BQ(ac, 'lowpass', 3600, 0.9);
        mid.gain.value = 4;
        pre.connect(sh);
        sh.connect(mid);
        mid.connect(cab);
        cab.connect(out);
        osc('sawtooth', f, -5).connect(gn(0.34, pre));
        osc('sawtooth', f, 6).connect(gn(0.34, pre));
        nz(0.018, 2500, 0.8, 0.15 * v, pre);
        end = ENV(0.15 * (0.5 + 0.5 * v), 0.003, [[0.1 * (0.5 + 0.5 * v), 0.4, 99]], 0.05 + p.rel / 6);
      } else {
        const lp = BQ(ac, 'lowpass', Math.min(12000, f * 8 * tone), 0.7);
        lp.connect(out);
        osc('square', f).connect(gn(0.33, lp));
        osc('square', f, 9).connect(gn(0.14, lp));
        end = ENV(0.24 * (0.5 + 0.5 * v), 0.002, [[0.16 * (0.5 + 0.5 * v), 0.08, 99]], 0.03 + p.rel / 10);
      }
      srcs.forEach(s => {
        s.start(w);
        s.stop(end + 0.05);
      });
      return {
        stop() {
          srcs.forEach(s => {
            try {
              s.stop();
            } catch (_) {}
          });
        },
        end: end + 0.05,
      };
    };
    const drum = (w, n, v) => {
      const id = n === 36 && p.kick ? p.kick : p.kit;
      return (
        (id &&
          id !== 'synth' &&
          kitPlay(ac, id.replace(/^smp:/, ''), n, v, w, vol, S, n === 36 ? p.kdec * 1.6 : 0)) ||
        arrDrum(ac, vol, p, w, n, v, S)
      );
    };
    const me = {
      note(w, n, v, d) {
        return p.part === 'drums' ? drum(w, n, v) : p.part === 'bass' ? bass(w, n, v, d) : keys(w, n, v, d);
      },
      set(q) {
        p = q;
        ST(vol.gain, p.vol, ac);
        if (kwet) ST(kwet.gain, kchOf(p.wave), ac);
        const k = p.bdrive.toFixed(2);
        if (k !== bk) {
          bk = k;
          bsh.curve = arrCurve(p.bdrive);
        }
      },
      on(n, v) {
        me.note(ac.currentTime + 0.005, n, v, p.part === 'bass' ? 0.6 : 0.35);
      },
      off() {},
      all() {},
      kill() {
        lfos.forEach(o => {
          try {
            o.stop();
          } catch (_) {}
        });
      },
    };
    return me;
  },
  ui(p, ap) {
    const col = '#5b8de0',
      D =
        {
          drums: [
            { k: 'kdrive', l: 'Saturazione cassa', min: 0, max: 1, f: pct },
            { k: 'kdec', l: 'Coda cassa', min: 0.15, max: 1.2, f: v => v.toFixed(2) + ' s' },
            { k: 'hdec', l: 'Durata hi-hat', min: 0.4, max: 2, f: v => '×' + v.toFixed(2) },
          ],
          bass: [
            { k: 'dec', l: 'Decay basso', min: 0.2, max: 3, f: v => v.toFixed(2) + ' s' },
            { k: 'glide', l: 'Glide', min: 0.01, max: 0.3, f: v => Math.round(v * 1000) + ' ms' },
            { k: 'bdrive', l: 'Distorsione', min: 0, max: 1, f: pct },
            { k: 'punch', l: 'Punch', min: 0, max: 24, f: v => Math.round(v) + ' st' },
          ],
          keys: [
            { k: 'cut', l: 'Filtro', min: 300, max: 12000, log: 1, f: hz },
            { k: 'rel', l: 'Rilascio', min: 0.02, max: 1.5, f: v => v.toFixed(2) + ' s' },
          ],
        }[p.part] || [];
    const out = [
      kr(
        [...D, { k: 'vol', l: 'Volume', min: 0, max: 1, f: pct }].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
      ),
    ];
    if (p.part === 'keys' || p.part === 'lead')
      out.push(
        row(
          el('span', 'plab', 'Suono'),
          pick(
            allWaves(),
            () => p.wave,
            v => {
              p.wave = v;
              ap();
            },
            'Suono della melodia',
          ),
        ),
      );
    if (p.part === 'drums')
      out.push(
        row(
          el('span', 'plab', 'Batteria'),
          pick(
            allKits(),
            () => p.kit || '',
            v => {
              p.kit = v;
              ap();
            },
            'Kit di batteria',
          ),
          el('span', 'plab', 'Cassa'),
          pick(
            allKicks(),
            () => p.kick || '',
            v => {
              p.kick = v;
              ap();
            },
            'Cassa',
          ),
        ),
      );
    if (p.part === 'bass')
      out.push(
        row(
          el('span', 'plab', 'Tipo di basso'),
          pick(
            allBass(),
            () => p.btype || '808',
            v => {
              p.btype = v;
              ap();
            },
            'Tipo di basso',
          ),
        ),
      );
    const b = el('button', 'acc', 'Apri AI Beat');
    b.onclick = openBeat;
    out.push(
      row(
        el(
          'span',
          'plab',
          'Parte: ' + { drums: 'batteria', bass: 'basso', keys: 'accordi', lead: 'linea melodica' }[p.part],
        ),
        b,
      ),
    );
    return out;
  },
};

/* ---------- Suoni scaricabili: strumenti campionati (catalogo nei file del sito) e suoni dell'utente, salvati nel browser ---------- */
const SPACKS = [
  [
    'steinway',
    'Pianoforte Steinway (alta qualità)',
    'Pianoforti e tastiere',
    'keys',
    'piano',
    'steinway|piano ?forte|gran ?coda|grand piano|piano acustic',
    2.89,
  ],
  [
    'grand',
    'Pianoforte a coda',
    'Pianoforti e tastiere',
    'keys',
    'piano',
    'piano ?forte|gran ?coda|grand piano|piano acustic',
    0.75,
  ],
  [
    'bright',
    'Piano brillante (pop)',
    'Pianoforti e tastiere',
    'keys',
    'piano',
    'piano brillant|piano pop',
    0.75,
  ],
  ['rhodes', 'Rhodes', 'Pianoforti e tastiere', 'keys', 'keys', 'rhodes|wurli', 0.58],
  ['dx', 'Piano elettrico FM', 'Pianoforti e tastiere', 'keys', 'keys', 'dx ?7|piano fm', 0.65],
  ['clav', 'Clavinet (funk)', 'Pianoforti e tastiere', 'keys', 'keys', 'clavinet|clav\\b', 0.48],
  ['harpsi', 'Clavicembalo', 'Pianoforti e tastiere', 'keys', 'pluck', 'clavicembal|harpsichord', 0.46],
  ['hammond', 'Organo Hammond', 'Organi e fisarmoniche', 'keys', 'organ', 'hammond|organo', 0.54],
  [
    'church',
    'Organo da chiesa',
    'Organi e fisarmoniche',
    'keys',
    'organ',
    'organo da chiesa|chiesa|church',
    0.62,
  ],
  ['accordion', 'Fisarmonica', 'Organi e fisarmoniche', 'keys', 'organ', 'fisarmonic|accordion', 0.42],
  ['harmonica', 'Armonica a bocca', 'Organi e fisarmoniche', 'keys', 'lead', 'armonica|harmonica', 0.36],
  [
    'nylon',
    'Chitarra classica (nylon)',
    'Chitarre',
    'keys',
    'pluck',
    'chitarra classica|nylon|spagnol',
    0.33,
  ],
  ['steel', 'Chitarra acustica', 'Chitarre', 'keys', 'pluck', 'chitarra acustica|acoustic guitar', 0.37],
  [
    'clean',
    'Chitarra elettrica pulita',
    'Chitarre',
    'keys',
    'pluck',
    'chitarra (elettrica )?pulita|clean guitar',
    0.4,
  ],
  ['jazzgtr', 'Chitarra jazz', 'Chitarre', 'keys', 'pluck', 'chitarra jazz', 0.44],
  [
    'muted',
    'Chitarra stoppata (funk)',
    'Chitarre',
    'keys',
    'pluck',
    'stoppat|muted guitar|chitarra funk',
    0.29,
  ],
  ['dist', 'Chitarra distorta', 'Chitarre', 'keys', 'guitar', 'chitarra distort|distortion guitar', 0.5],
  ['banjo', 'Banjo', 'Chitarre', 'keys', 'pluck', 'banjo', 0.27],
  ['upright', 'Contrabbasso', 'Bassi', 'bass', 'elettrico', 'contrabbass|upright', 0.23],
  ['finger', 'Basso elettrico (dita)', 'Bassi', 'bass', 'elettrico', 'basso elettric|basso a dita', 0.27],
  ['pick', 'Basso elettrico (plettro)', 'Bassi', 'bass', 'elettrico', 'basso (a|col) plettro', 0.3],
  ['fretless', 'Basso fretless', 'Bassi', 'bass', 'elettrico', 'fretless', 0.33],
  ['slap', 'Basso slap', 'Bassi', 'bass', 'elettrico', 'slap', 0.28],
  ['synbass', 'Basso synth analogico', 'Bassi', 'bass', 'synth', 'basso analogic|moog', 0.32],
  ['strings', 'Archi (ensemble)', 'Archi e orchestra', 'keys', 'pad', 'archi|strings|orchestra', 0.68],
  ['violin', 'Violino', 'Archi e orchestra', 'keys', 'lead', 'violin', 0.52],
  ['cello', 'Violoncello', 'Archi e orchestra', 'keys', 'pad', 'violoncell|cello', 0.46],
  ['pizz', 'Archi pizzicato', 'Archi e orchestra', 'keys', 'pluck', 'pizzicat', 0.43],
  ['harp', 'Arpa', 'Archi e orchestra', 'keys', 'pluck', 'arpa\\b|harp', 0.44],
  ['trumpet', 'Tromba', 'Fiati', 'keys', 'lead', 'tromba|trumpet', 0.35],
  ['brass', 'Sezione fiati', 'Fiati', 'keys', 'pad', 'fiati|brass|ottoni', 0.52],
  ['sax', 'Sax alto', 'Fiati', 'keys', 'lead', 'sax', 0.42],
  ['tenorsax', 'Sax tenore', 'Fiati', 'keys', 'lead', 'sax tenore', 0.42],
  ['flute', 'Flauto', 'Fiati', 'keys', 'lead', 'flaut|flute', 0.42],
  ['panflute', 'Flauto di Pan', 'Fiati', 'keys', 'lead', 'flauto di pan|pan flute', 0.42],
  ['choir', 'Coro (aah)', 'Voci', 'keys', 'pad', 'coro|choir', 0.42],
  ['oohs', 'Voci (ooh)', 'Voci', 'keys', 'pad', 'voci ooh|ooh', 0.42],
  ['vibes', 'Vibrafono', 'Percussioni melodiche', 'keys', 'bell', 'vibrafon|vibes', 0.35],
  ['marimba', 'Marimba', 'Percussioni melodiche', 'keys', 'pluck', 'marimba', 0.28],
  ['musicbox', 'Carillon', 'Percussioni melodiche', 'keys', 'bell', 'carillon|music box', 0.26],
  ['kalimba', 'Kalimba', 'Percussioni melodiche', 'keys', 'bell', 'kalimba', 0.27],
  ['steeldrum', 'Steel pan', 'Percussioni melodiche', 'keys', 'bell', 'steel ?(pan|drum)', 0.28],
  ['bells', 'Campane tubolari', 'Percussioni melodiche', 'keys', 'bell', 'campane tubolari|tubular', 0.3],
  ['sitar', 'Sitar', 'Strumenti del mondo', 'keys', 'pluck', 'sitar', 0.42],
  ['koto', 'Koto', 'Strumenti del mondo', 'keys', 'pluck', 'koto', 0.3],
  ['saw', 'Lead synth saw', 'Synth', 'keys', 'lead', 'lead saw|sawtooth', 0.68],
  ['sqlead', 'Lead synth square', 'Synth', 'keys', 'square', 'lead square', 0.68],
  ['warmpad', 'Pad caldo', 'Synth', 'keys', 'pad', 'pad cald|warm pad', 0.62],
  ['halo', 'Pad halo (etereo)', 'Synth', 'keys', 'pad', 'etere|halo', 0.62],
  ['synstr', 'Archi synth', 'Synth', 'keys', 'pad', 'archi synth|synth strings', 0.61],
  ['synbrass', 'Fiati synth', 'Synth', 'keys', 'lead', 'fiati synth|synth brass', 0.62],
  [
    'egrand',
    'Piano elettrico a coda (CP-70)',
    'Pianoforti e tastiere',
    'keys',
    'piano',
    'cp ?70|electric grand',
    0.55,
  ],
  ['honky', 'Piano honky-tonk', 'Pianoforti e tastiere', 'keys', 'piano', 'honky|saloon', 0.74],
  ['celesta', 'Celesta', 'Percussioni melodiche', 'keys', 'bell', 'celesta', 0.25],
  ['glock', 'Glockenspiel', 'Percussioni melodiche', 'keys', 'bell', 'glockenspiel|metallofono', 0.29],
  ['xylo', 'Xilofono', 'Percussioni melodiche', 'keys', 'pluck', 'xilofon|xylophone', 0.23],
  ['dulcimer', 'Salterio (dulcimer)', 'Strumenti del mondo', 'keys', 'pluck', 'salterio|dulcimer', 0.33],
  ['percorgan', 'Organo percussivo', 'Organi e fisarmoniche', 'keys', 'organ', 'organo percussiv', 0.57],
  ['rockorgan', 'Organo rock', 'Organi e fisarmoniche', 'keys', 'organ', 'organo rock', 0.59],
  ['reedorgan', 'Armonium', 'Organi e fisarmoniche', 'keys', 'organ', 'armonium|harmonium', 0.62],
  ['tango', 'Bandoneón (tango)', 'Organi e fisarmoniche', 'keys', 'organ', 'bandone|tango', 0.42],
  ['overdrive', 'Chitarra crunch (overdrive)', 'Chitarre', 'keys', 'guitar', 'overdrive|crunch', 0.51],
  ['harmonics', 'Armonici di chitarra', 'Chitarre', 'keys', 'bell', 'armonici', 0.41],
  ['slap2', 'Basso slap 2', 'Bassi', 'bass', 'elettrico', 'slap 2', 0.31],
  ['synbass2', 'Basso synth 2', 'Bassi', 'bass', 'synth', 'basso synth 2', 0.29],
  ['viola', 'Viola', 'Archi e orchestra', 'keys', 'lead', '\\bviola\\b', 0.46],
  ['contrabass', 'Contrabbasso ad arco', 'Bassi', 'bass', 'elettrico', 'contrabbasso ad arco|arco', 0.37],
  ['tremolo', 'Archi tremolo', 'Archi e orchestra', 'keys', 'pad', 'tremolo', 0.68],
  ['timpani', 'Timpani', 'Archi e orchestra', 'keys', 'pluck', 'timpan', 0.22],
  ['strings2', 'Archi lenti (ensemble 2)', 'Archi e orchestra', 'keys', 'pad', 'archi lenti', 0.68],
  ['synstr2', 'Archi synth 2', 'Synth', 'keys', 'pad', 'archi synth 2', 0.62],
  ['synchoir', 'Coro synth', 'Voci', 'keys', 'pad', 'coro synth', 0.42],
  ['orchhit', 'Orchestra hit', 'Archi e orchestra', 'keys', 'pluck', 'orchestra hit|stab orchestr', 0.3],
  ['trombone', 'Trombone', 'Fiati', 'keys', 'lead', 'trombone', 0.39],
  ['tuba', 'Tuba', 'Fiati', 'bass', 'synth', 'tuba', 0.34],
  ['mutedtpt', 'Tromba con sordina', 'Fiati', 'keys', 'lead', 'sordina', 0.35],
  ['horn', 'Corno francese', 'Fiati', 'keys', 'pad', 'corno', 0.42],
  ['synbrass2', 'Fiati synth 2', 'Synth', 'keys', 'lead', 'fiati synth 2', 0.62],
  ['soprano', 'Sax soprano', 'Fiati', 'keys', 'lead', 'sax soprano', 0.39],
  ['barisax', 'Sax baritono', 'Fiati', 'keys', 'lead', 'sax baritono', 0.42],
  ['oboe', 'Oboe', 'Fiati', 'keys', 'lead', 'oboe', 0.39],
  ['ehorn', 'Corno inglese', 'Fiati', 'keys', 'lead', 'corno inglese', 0.36],
  ['bassoon', 'Fagotto', 'Fiati', 'keys', 'lead', 'fagott|bassoon', 0.46],
  ['clarinet', 'Clarinetto', 'Fiati', 'keys', 'lead', 'clarinett', 0.49],
  ['piccolo', 'Ottavino', 'Fiati', 'keys', 'lead', 'ottavino|piccolo', 0.36],
  ['recorder', 'Flauto dolce', 'Fiati', 'keys', 'lead', 'flauto dolce|recorder', 0.41],
  ['bottle', 'Bottiglia soffiata', 'Fiati', 'keys', 'pad', 'bottiglia', 0.42],
  ['shakuhachi', 'Shakuhachi', 'Strumenti del mondo', 'keys', 'lead', 'shakuhachi', 0.42],
  ['whistle', 'Fischio', 'Voci', 'keys', 'lead', 'fischi', 0.38],
  ['ocarina', 'Ocarina', 'Fiati', 'keys', 'lead', 'ocarina', 0.42],
  ['calliope', 'Lead calliope', 'Synth', 'keys', 'lead', 'calliope', 0.53],
  ['chiff', 'Lead chiff', 'Synth', 'keys', 'lead', 'chiff', 0.45],
  ['charang', 'Lead charang', 'Synth', 'keys', 'guitar', 'charang', 0.62],
  ['vlead', 'Lead vocale', 'Synth', 'keys', 'lead', 'lead vocal', 0.47],
  ['fifths', 'Lead quinte', 'Synth', 'keys', 'lead', 'quinte|fifths', 0.62],
  ['basslead', 'Basso + lead', 'Bassi', 'bass', 'synth', 'bass ?lead', 0.42],
  ['newage', 'Pad new age', 'Synth', 'keys', 'pad', 'new age', 0.58],
  ['polysynth', 'Pad polysynth', 'Synth', 'keys', 'pad', 'polysynth', 0.62],
  ['choirpad', 'Pad coro', 'Synth', 'keys', 'pad', 'pad coro', 0.61],
  ['bowed', 'Pad ad arco', 'Synth', 'keys', 'pad', 'pad ad arco|bowed', 0.55],
  ['metallic', 'Pad metallico', 'Synth', 'keys', 'pad', 'metallic', 0.58],
  ['sweep', 'Pad sweep', 'Synth', 'keys', 'pad', 'sweep', 0.53],
  ['rain', 'FX pioggia', 'Effetti e atmosfere', 'keys', 'pad', 'pioggia|rain', 0.6],
  ['soundtrack', 'FX colonna sonora', 'Effetti e atmosfere', 'keys', 'pad', 'soundtrack', 0.6],
  ['crystal', 'FX cristallo', 'Effetti e atmosfere', 'keys', 'bell', 'cristall', 0.36],
  ['atmos', 'FX atmosfera', 'Effetti e atmosfere', 'keys', 'pad', 'atmosfer', 0.58],
  ['brightfx', 'FX brillantezza', 'Effetti e atmosfere', 'keys', 'pad', 'brillantezza', 0.62],
  ['goblins', 'FX goblin', 'Effetti e atmosfere', 'keys', 'pad', 'goblin', 0.58],
  ['echoes', 'FX echi', 'Effetti e atmosfere', 'keys', 'pad', 'echi', 0.62],
  ['scifi', 'FX fantascienza', 'Effetti e atmosfere', 'keys', 'pad', 'sci-?fi|fantascienz', 0.55],
  ['shamisen', 'Shamisen', 'Strumenti del mondo', 'keys', 'pluck', 'shamisen', 0.32],
  ['bagpipe', 'Cornamusa', 'Strumenti del mondo', 'keys', 'lead', 'cornamusa|zampogn|bagpipe', 0.36],
  ['fiddle', 'Violino folk (fiddle)', 'Strumenti del mondo', 'keys', 'lead', 'fiddle', 0.49],
  ['shanai', 'Shehnai', 'Strumenti del mondo', 'keys', 'lead', 'shehnai|shanai', 0.41],
  ['tinkle', 'Campanellini', 'Percussioni melodiche', 'keys', 'bell', 'campanellin', 0.24],
  ['agogomel', 'Agogô intonato', 'Percussioni melodiche', 'keys', 'bell', 'agog', 0.2],
  ['woodmel', 'Woodblock intonato', 'Percussioni melodiche', 'keys', 'pluck', 'woodblock', 0.23],
  ['taiko', 'Taiko', 'Percussioni melodiche', 'keys', 'pluck', 'taiko', 0.24],
  ['mtom', 'Tom melodico', 'Percussioni melodiche', 'keys', 'pluck', 'tom melodic', 0.24],
  ['syndrum', 'Synth drum', 'Percussioni melodiche', 'keys', 'pluck', 'synth drum|syndrum', 0.24],
  ['revcym', 'Piatto al contrario', 'Effetti e atmosfere', 'keys', 'pad', 'reverse|contrario', 0.25],
  [
    'kit_acu',
    'Batteria acustica (cassa, rullante, hi-hat, piatti)',
    'Batterie e percussioni',
    'drums',
    '',
    'batteria (acustica|vera|live)|acoustic drum|live drum|drum kit',
    0.24,
  ],
  [
    'kick_open',
    'Cassa acustica campionata (aperta)',
    'Batterie e percussioni',
    'drums',
    '',
    'cassa (vera|acustica|campionata|reale)|real kick|acoustic kick|kick acustic',
    0.02,
  ],
  [
    'kick_muted',
    'Cassa acustica campionata (stoppata, punchy)',
    'Batterie e percussioni',
    'drums',
    '',
    'cassa (stoppata|smorzata|punchy|secca)|muted kick',
    0.01,
  ],
  [
    'kit_lat',
    'Percussioni latine (conga, bongo, shaker)',
    'Batterie e percussioni',
    'drums',
    '',
    'percussion|conga|bongo|shaker|latin|cowbell|campanaccio',
    0.18,
  ],
  [
    'kit_afro',
    'Percussioni afro e mondo (darbuka, tamburi a cornice)',
    'Batterie e percussioni',
    'drums',
    '',
    'darbuka|tamburi|afro perc|percussioni afro|world|etnic',
    0.19,
  ],
].map(([id, name, cat, kind, fb, kw, mb]) => ({ id, name, cat, kind, fb, kw: new RegExp(kw), mb }));
const SMP = {},
  SMPM = {},
  SDL = {};
let smpDB = null,
  smpNoDB = false;
SPACKS.forEach(p => (SMPM[p.id] = { ...p, inst: false }));
const smpIdb = () =>
  smpDB ||
  (smpDB = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('prt-suoni', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('packs', { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) {
      rej(e);
    }
  }));
const smpTx = async (mode, fn) => {
  const db = await smpIdb();
  return new Promise((res, rej) => {
    const t = db.transaction('packs', mode),
      st = t.objectStore('packs'),
      r = fn(st);
    t.oncomplete = () => res(r?.result);
    t.onerror = () => rej(t.error);
  });
};
let smpDec = null;
const smpCtx = () => smpDec || (smpDec = new OfflineAudioContext(1, 1, 44100));
async function smpDecode(id, notes) {
  const b = {};
  for (const [k, ab] of Object.entries(notes)) {
    try {
      let x = await smpCtx().decodeAudioData(ab.slice(0));
      const d = x.getChannelData(0);
      let i = 0;
      while (i < d.length && Math.abs(d[i]) < 0.003) i++;
      i = Math.max(0, i - 64);
      if (i > 0 && i < x.length - 1000) {
        const y = new AudioBuffer({
          length: x.length - i,
          numberOfChannels: x.numberOfChannels,
          sampleRate: x.sampleRate,
        });
        for (let c = 0; c < x.numberOfChannels; c++) y.copyToChannel(x.getChannelData(c).subarray(i), c);
        x = y;
      }
      b[+k] = x;
    } catch (_) {}
  }
  const z = Object.keys(b)
    .map(Number)
    .sort((a, c) => a - c);
  if (!z.length) throw new Error('nessun campione leggibile');
  let mx = 1e-6;
  Object.values(b).forEach(x => {
    for (let c = 0; c < x.numberOfChannels; c++) {
      const d = x.getChannelData(c);
      for (let i = 0; i < d.length; i += 2) {
        const a = Math.abs(d[i]);
        if (a > mx) mx = a;
      }
    }
  });
  SMP[id] = { b, z, norm: Math.min(20, 0.7 / mx) };
}
const b64ab = s => {
  const t = atob(s),
    u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u.buffer;
};
async function smpBoot() {
  try {
    const all = await smpTx('readonly', st => st.getAll());
    for (const r of all || []) {
      SMPM[r.id] = {
        ...(SMPM[r.id] || {
          id: r.id,
          name: r.name,
          cat: 'I miei suoni',
          kind: r.kind,
          fb: r.kind === 'bass' ? 'elettrico' : 'piano',
          kw: null,
          user: true,
        }),
        inst: true,
      };
      try {
        await smpDecode(r.id, r.notes);
      } catch (_) {}
    }
    if (all?.length) {
      wins.store?.rebuild();
      wins.aibeat?.rebuild();
    }
  } catch (_) {
    smpNoDB = true;
  }
}
async function smpFetch(id, save) {
  const m = SMPM[id];
  SDL[id] = { got: 0, tot: Math.round(m.mb * 1048576) };
  wins.store?.rebuild();
  try {
    const r = await fetch('suoni/' + id + '.json');
    if (!r.ok) throw new Error('il server ha risposto ' + r.status);
    const rd = r.body.getReader(),
      parts = [];
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      parts.push(value);
      SDL[id].got += value.length;
      const pe = $('#sdl-' + id);
      if (pe) pe.style.width = Math.min(100, (SDL[id].got / SDL[id].tot) * 100) + '%';
    }
    const j = JSON.parse(await new Blob(parts).text()),
      notes = {};
    Object.entries(j.notes).forEach(([k, s]) => (notes[k] = b64ab(s)));
    await smpDecode(id, notes);
    if (save) {
      m.inst = true;
      try {
        await smpTx('readwrite', st => st.put({ id, name: m.name, kind: m.kind, notes }));
      } catch (_) {
        smpNoDB = true;
      }
      status(
        'Scaricato: ' +
          m.name +
          (smpNoDB
            ? ' (solo per questa sessione: il browser non permette di salvarlo)'
            : '. Lo trovi nei suoni di AI Beat e nello Strumento campionato.'),
        'ok',
      );
    }
  } catch (e) {
    status('Download non riuscito (' + m.name + '): ' + (e?.message || e), 'err');
    throw e;
  } finally {
    delete SDL[id];
    wins.store?.rebuild();
    wins.aibeat?.rebuild();
  }
}
async function smpRemove(id) {
  const m = SMPM[id];
  m.inst = false;
  delete SMP[id];
  try {
    await smpTx('readwrite', st => st.delete(id));
  } catch (_) {}
  if (m.user) delete SMPM[id];
  status('Rimosso: ' + m.name, 'ok');
  wins.store?.rebuild();
  wins.aibeat?.rebuild();
}
/* voce campionata: il campione più vicino alla nota, trasposto */
function smpPlay(ac, id, n, v, d, w, dest, rel) {
  const S = SMP[id];
  if (!S) return null;
  let k = S.z[0];
  for (const z of S.z) if (Math.abs(z - n) < Math.abs(k - n)) k = z;
  const b = S.b[k],
    s = ac.createBufferSource(),
    g = G(ac, 0),
    rate = Math.pow(2, (n - k) / 12),
    pk = 0.85 * (S.norm || 1) * Math.pow(clamp(v, 0.05, 1), 1.2);
  s.buffer = b;
  s.playbackRate.value = rate;
  s.connect(g);
  g.connect(dest);
  const A = g.gain;
  A.setValueAtTime(0, w);
  A.linearRampToValueAtTime(pk, w + 0.003);
  const natural = w + b.duration / rate;
  let end = natural;
  const vc = {
    end,
    rel(at) {
      at = Math.max(at, w + 0.004);
      A.cancelScheduledValues(at);
      A.setValueAtTime(A.value || pk, at);
      A.setTargetAtTime(0, at, Math.max(0.02, rel / 4));
      vc.end = Math.min(natural, at + rel * 1.6 + 0.05);
      try {
        s.stop(vc.end + 0.02);
      } catch (_) {}
    },
    stop() {
      try {
        s.stop();
      } catch (_) {}
    },
  };
  s.start(w);
  if (d != null) {
    const off = w + Math.max(0.05, d);
    A.setTargetAtTime(0, off, Math.max(0.02, rel / 4));
    vc.end = Math.min(natural, off + rel * 1.6 + 0.05);
    s.stop(vc.end + 0.02);
  } else s.stop(natural + 0.02);
  return vc;
}
/* kit di batteria campionati: suonano solo i colpi che contengono (nota esatta), il resto resta sintetizzato */
function kitPlay(ac, id, n, v, w, dest, S, dec) {
  const K = SMP[id];
  if (!K || !K.b[n]) return null;
  const b = K.b[n],
    s = ac.createBufferSource(),
    g = G(ac, 0),
    pk = (n === 36 ? 1.7 : 0.95) * (K.norm || 1) * Math.pow(clamp(v, 0.05, 1), 1.1);
  s.buffer = b;
  s.connect(g);
  g.connect(dest);
  g.gain.setValueAtTime(pk, w);
  if (n === 42 || n === 44 || n === 46) {
    if (S.ko && S.koEnd > w) {
      S.ko.gain.cancelScheduledValues(w);
      S.ko.gain.setTargetAtTime(0, w, 0.008);
      S.koEnd = w;
    }
    if (n === 46) {
      S.ko = g;
      S.koEnd = w + b.duration;
    }
  }
  let e = w + b.duration;
  if (dec) {
    g.gain.setTargetAtTime(0, w + dec * 0.55, dec / 4);
    e = Math.min(e, w + dec * 1.6 + 0.05);
  }
  s.start(w);
  s.stop(e + 0.02);
  return {
    stop() {
      try {
        s.stop();
      } catch (_) {}
    },
    end: e + 0.05,
  };
}
const smpList = kind =>
  Object.values(SMPM)
    .filter(m => m.inst && (!kind || m.kind === kind || (kind === 'keys' && m.user)))
    .map(m => ['smp:' + m.id, '★ ' + m.name]);
const allWaves = () => [...WAVES, ...smpList('keys')],
  allBass = () => [...BTYPES, ...smpList('bass')],
  allKits = () => [
    ['', 'Elettronica (sintetizzata)'],
    ...smpList('drums').filter(([v]) => !/^smp:kick_/.test(v)),
  ],
  allKicks = () => [
    ['', 'Dal kit (o sintetizzata)'],
    ['synth', 'Sintetizzata (808 / elettronica)'],
    ...smpList('drums').filter(([v]) => SMP[v.slice(4)]?.b[36]),
  ];
const smpFb = (w, def) => (/^smp:/.test(w || '') ? SMPM[w.slice(4)]?.fb || def : w);
/* importa i tuoi suoni: il nome del file dice la nota (C4, F#2, Db3, 60…); un solo file senza nota = Do4 */
const NOTEIX = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function noteFromName(s) {
  s = s.replace(/\.[^.]+$/, '');
  let m = s.match(/(?:^|[^a-z])([a-g])(#|♯|b|♭|s)?(-?\d)(?![0-9])/i);
  if (m) {
    const n =
      NOTEIX[m[1].toLowerCase()] +
      (/[#♯s]/.test(m[2] || '') ? 1 : /[b♭]/.test(m[2] || '') ? -1 : 0) +
      12 * (+m[3] + 1);
    if (n >= 12 && n <= 120) return n;
  }
  m = s.match(/(?:^|[^0-9])(2[1-9]|[3-9]\d|10[0-8])(?![0-9])/);
  return m ? +m[1] : null;
}
async function smpImport(files, name, kind) {
  files = [...files].filter(
    f => /^audio\//.test(f.type) || /\.(wav|mp3|m4a|aac|ogg|flac|aiff?)$/i.test(f.name),
  );
  if (!files.length) {
    status('Scegli uno o più file audio.', 'err');
    return;
  }
  const notes = {};
  let skip = 0;
  files.forEach(f => {
    const n = noteFromName(f.name);
    if (n != null) notes[n] = f;
    else if (files.length === 1) notes[60] = f;
    else skip++;
  });
  if (!Object.keys(notes).length) {
    status('Nei nomi dei file non trovo le note (es. «Piano C4.wav»).', 'err');
    return;
  }
  const id = 'u' + Date.now().toString(36),
    ab = {};
  for (const [k, f] of Object.entries(notes)) ab[k] = await f.arrayBuffer();
  name = (
    name ||
    files[0].name.replace(/\.[^.]+$/, '').replace(/[ _-]*([a-g](#|b)?-?\d|\d{2,3})$/i, '') ||
    'I miei suoni'
  ).slice(0, 40);
  try {
    await smpDecode(id, ab);
  } catch (e) {
    status('File non leggibili: ' + (e?.message || e), 'err');
    return;
  }
  SMPM[id] = {
    id,
    name,
    cat: 'I miei suoni',
    kind,
    fb: kind === 'bass' ? 'elettrico' : 'piano',
    kw: null,
    user: true,
    inst: true,
  };
  try {
    await smpTx('readwrite', st => st.put({ id, name, kind, notes: ab }));
  } catch (_) {
    smpNoDB = true;
  }
  status(
    'Importato «' +
      name +
      '»: ' +
      Object.keys(ab).length +
      ' campioni' +
      (skip ? ' (' + skip + ' file senza nota nel nome, saltati)' : '') +
      '.',
    'ok',
  );
  wins.store?.rebuild();
  wins.aibeat?.rebuild();
}
let smpPrev = null;
async function smpPreview(id) {
  await ensure();
  try {
    if (!SMP[id]) await smpFetch(id, false);
    smpPrev?.stop();
    const m = SMPM[id],
      ns = m.kind === 'bass' ? [36, 43, 48] : m.kind === 'drums' ? SMP[id].z.slice(0, 6) : [60, 64, 67];
    ns.forEach((n, i) => {
      smpPrev = smpPlay(
        ctx,
        id,
        n,
        0.8,
        m.kind === 'drums' ? null : 0.9,
        ctx.currentTime + 0.05 + i * 0.25,
        liveOut(),
        0.3,
      );
    });
  } catch (_) {}
}
function openStore() {
  let q = '';
  shell('store', {
    n: 'Scarica suoni',
    sk: 'lb',
    w: 760,
    title: 'Scarica suoni',
    body: () => {
      const root = el('div', 'store'),
        srch = el('input');
      srch.type = 'search';
      srch.placeholder = 'Cerca: piano, chitarra, archi, sax, coro…';
      srch.setAttribute('aria-label', 'Cerca un suono da scaricare');
      srch.value = q;
      const ni = Object.values(SMPM).filter(m => m.inst),
        mb = ni.reduce((a, m) => a + (m.mb || 0), 0);
      const imp = el('div', 'stimp'),
        nm = el('input', 'pin');
      nm.type = 'text';
      nm.placeholder = 'Nome dello strumento (es. Il mio piano)';
      nm.setAttribute('aria-label', 'Nome dello strumento importato');
      let kind = 'keys';
      const kS = pick(
          [
            ['keys', 'Accordi / melodia'],
            ['bass', 'Basso'],
          ],
          () => kind,
          v => (kind = v),
          'Tipo di strumento',
        ),
        fi = el('input');
      fi.type = 'file';
      fi.multiple = true;
      fi.accept = 'audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aif,.aiff';
      fi.style.display = 'none';
      fi.onchange = () => {
        smpImport(fi.files, nm.value.trim(), kind);
        fi.value = '';
      };
      const ib = el('button', null, 'Importa i tuoi suoni…');
      ib.onclick = () => fi.click();
      imp.append(
        el('b', null, 'I tuoi suoni'),
        row(nm, kS, ib, fi),
        el(
          'p',
          'note',
          'Scegli uno o più file: il nome dice la nota (es. «Piano C4.wav», «Bass F#2.wav» o «60.wav»). Un solo file senza nota viene suonato su tutta la tastiera partendo da Do4. Puoi anche trascinarli qui.',
        ),
      );
      imp.ondragover = e => {
        e.preventDefault();
        e.stopPropagation();
        imp.classList.add('drag');
      };
      imp.ondragleave = () => imp.classList.remove('drag');
      imp.ondrop = e => {
        e.preventDefault();
        e.stopPropagation();
        imp.classList.remove('drag');
        smpImport(e.dataTransfer.files, nm.value.trim(), kind);
      };
      const box = el('div');
      const fill = () => {
        box.replaceChildren();
        const cats = {};
        Object.values(SMPM).forEach(m => {
          if (q && !(m.name + ' ' + m.cat).toLowerCase().includes(q.toLowerCase())) return;
          (cats[m.cat] = cats[m.cat] || []).push(m);
        });
        Object.entries(cats).forEach(([c, ms]) => {
          const sec = el('div', 'libc');
          sec.append(el('div', 'pgt', c + ' · ' + ms.length));
          const gr = el('div', 'stg');
          ms.forEach(m => {
            const it = el('div', 'sti' + (m.inst ? ' on' : '')),
              pl = el('button', 'ib libp', '▶');
            pl.title = 'Ascolta';
            pl.setAttribute('aria-label', 'Ascolta ' + m.name);
            pl.onclick = () => smpPreview(m.id);
            pl.disabled = !!SDL[m.id];
            const info = el('div', 'stn');
            info.append(
              el('b', null, m.name),
              el(
                'span',
                null,
                (m.kind === 'bass'
                  ? 'Basso'
                  : m.kind === 'drums'
                    ? 'Batteria e percussioni'
                    : 'Accordi e melodia') +
                  (m.mb
                    ? ' · ' +
                      (m.mb < 0.1 ? Math.max(1, Math.round(m.mb * 1024)) + ' KB' : m.mb.toFixed(1) + ' MB')
                    : ' · tuo'),
              ),
            );
            let act;
            if (SDL[m.id]) {
              act = el('div', 'stp');
              const bar = el('i');
              bar.id = 'sdl-' + m.id;
              bar.style.width = Math.min(100, (SDL[m.id].got / SDL[m.id].tot) * 100) + '%';
              act.append(bar);
            } else if (m.inst) {
              act = el('button', 'mini', 'Rimuovi');
              act.title = 'Rimuovi dal browser';
              act.setAttribute('aria-label', 'Rimuovi ' + m.name);
              act.onclick = () => smpRemove(m.id);
            } else {
              act = el('button', 'acc mini', 'Scarica');
              act.setAttribute('aria-label', 'Scarica ' + m.name);
              act.onclick = () => smpFetch(m.id, true).catch(() => {});
            }
            it.append(pl, info, act);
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
      const all = el(
        'button',
        null,
        'Scarica tutti (' + SPACKS.reduce((a, p) => a + p.mb, 0).toFixed(0) + ' MB)',
      );
      all.onclick = async () => {
        for (const p of SPACKS)
          if (!SMPM[p.id].inst)
            try {
              await smpFetch(p.id, true);
            } catch (_) {
              break;
            }
      };
      return [
        nameRow(
          'Scarica suoni',
          SPACKS.length +
            ' strumenti campionati veri da scaricare, più i tuoi campioni. Installati: ' +
            ni.length +
            (mb ? ' (' + mb.toFixed(1) + ' MB)' : '') +
            (smpNoDB ? ' · questo browser non permette di salvarli: restano fino alla chiusura' : ''),
        ),
        row(srch, all),
        imp,
        box,
        el(
          'p',
          'note',
          'Usali in AI Beat (Accordi, Melodia, Basso, Batteria: le voci con ★) o su una traccia «Strumento campionato». Campioni: FluidR3_GM di Frank Wen, licenza Creative Commons Attribuzione 3.0; pianoforte Steinway e batterie: Versilian Community Sample Library (VCSL), pubblico dominio CC0.',
        ),
      ];
    },
  });
}
INST.campionatore = {
  n: 'Strumento campionato',
  s: 'Pianoforti, chitarre, archi, fiati e i tuoi campioni scaricati',
  sk: 'lb',
  w: 560,
  def: () => ({ pack: '', vol: 0.8, rel: 0.35, tune: 0 }),
  mk(ac, p, dest) {
    const vol = G(ac, p.vol);
    vol.connect(dest);
    const live = new Map();
    const id = () => {
      const k = p.pack && SMP[p.pack] ? p.pack : Object.keys(SMP)[0];
      return k;
    };
    const play = (w, n, v, d) => {
      const k = id();
      return k ? smpPlay(ac, k, n + (p.tune || 0), v, d, w, vol, p.rel) : null;
    };
    return {
      note: (w, n, v, d) => play(w, n, v, d) || { stop() {}, end: 0 },
      set(q) {
        p = q;
        ST(vol.gain, p.vol, ac);
      },
      on(n, v) {
        const vc = play(ac.currentTime + 0.005, n, v, null);
        if (vc) {
          live.get(n)?.rel(ac.currentTime);
          live.set(n, vc);
        }
      },
      off(n) {
        live.get(n)?.rel(ac.currentTime);
        live.delete(n);
      },
      all() {
        live.forEach(x => x.rel(ac.currentTime));
        live.clear();
      },
    };
  },
  ui(p, ap) {
    const col = '#c9a7ff',
      ls = Object.values(SMPM)
        .filter(m => m.inst)
        .map(m => [m.id, m.name]);
    if (!p.pack && ls.length) {
      p.pack = ls[0][0];
      ap();
    }
    const st = el('button', 'acc', 'Scarica suoni…');
    st.onclick = openStore;
    if (!ls.length) return [row(el('span', 'note', 'Non hai ancora scaricato suoni.'), st)];
    return [
      row(
        el('span', 'plab', 'Suono'),
        pick(
          ls,
          () => p.pack,
          v => {
            p.pack = v;
            ap();
          },
          'Suono campionato',
        ),
        st,
      ),
      kr(
        [
          { k: 'vol', l: 'Volume', min: 0, max: 1, f: pct },
          { k: 'rel', l: 'Rilascio', min: 0.02, max: 3, log: 1, f: v => v.toFixed(2) + ' s' },
          {
            k: 'tune',
            l: 'Trasposizione',
            min: -24,
            max: 24,
            step: 1,
            bi: 1,
            f: v => (v > 0 ? '+' : '') + Math.round(v) + ' st',
          },
        ].map(d => ({ ...d, c: col })),
        p,
        ap,
        'gr',
      ),
      el(
        'p',
        'note',
        SMP[p.pack]
          ? 'Suona con la tastiera del computer, il MIDI o le note della traccia.'
          : 'Sto preparando il suono…',
      ),
    ];
  },
};
smpBoot();

/* ---------- AI Beat: generatore di pattern ---------- */
const GEN = {
  Pop: {
    bpm: 116,
    sc: 'maggiore',
    wave: 'piano',
    lw: 'pluck',
    bt: 'synth',
    sw: 0,
    slide: 0,
    glide: 0.08,
    prog: [
      [0, 4, 5, 3],
      [0, 5, 3, 4],
      [5, 3, 0, 4],
    ],
  },
  'K-Pop': {
    bpm: 120,
    sc: 'maggiore',
    wave: 'pluck',
    lw: 'lead',
    bt: 'synth',
    sw: 0,
    slide: 0,
    glide: 0.06,
    prog: [
      [5, 3, 0, 4],
      [0, 4, 5, 3],
      [3, 4, 2, 5],
    ],
  },
  Rock: {
    bpm: 122,
    sc: 'minore',
    wave: 'guitar',
    lw: 'lead',
    bt: 'elettrico',
    sw: 0,
    slide: 0,
    glide: 0.05,
    prog: [
      [0, 6, 5, 6],
      [0, 3, 6, 4],
      [0, 5, 6, 6],
    ],
  },
  Metal: {
    bpm: 150,
    sc: 'minore',
    wave: 'guitar',
    lw: 'lead',
    bt: 'elettrico',
    sw: 0,
    slide: 0,
    glide: 0.04,
    prog: [
      [0, 5, 6, 0],
      [0, 1, 0, 6],
      [0, 6, 5, 6],
    ],
  },
  Ballata: {
    bpm: 72,
    sc: 'maggiore',
    wave: 'piano',
    lw: 'pad',
    bt: 'elettrico',
    sw: 0,
    slide: 0,
    glide: 0.08,
    prog: [
      [0, 4, 5, 3],
      [0, 2, 3, 4],
      [3, 4, 0, 5],
    ],
  },
  'Folk / Acustico': {
    bpm: 100,
    sc: 'maggiore',
    wave: 'pluck',
    lw: 'piano',
    bt: 'elettrico',
    sw: 0.08,
    slide: 0,
    glide: 0.06,
    prog: [
      [0, 3, 4, 0],
      [0, 4, 5, 3],
      [0, 3, 0, 4],
    ],
  },
  Country: {
    bpm: 110,
    sc: 'maggiore',
    wave: 'pluck',
    lw: 'piano',
    bt: 'elettrico',
    sw: 0.06,
    slide: 0,
    glide: 0.05,
    prog: [
      [0, 3, 4, 0],
      [0, 0, 3, 4],
      [0, 4, 3, 0],
    ],
  },
  Funk: {
    bpm: 104,
    sc: 'minore',
    wave: 'keys',
    lw: 'lead',
    bt: 'elettrico',
    sw: 0.12,
    slide: 0,
    glide: 0.04,
    prog: [
      [0, 0, 3, 3],
      [0, 3, 0, 6],
      [0, 6, 3, 4],
    ],
  },
  Disco: {
    bpm: 120,
    sc: 'minore',
    wave: 'pad',
    lw: 'pluck',
    bt: 'elettrico',
    sw: 0,
    slide: 0,
    glide: 0.05,
    prog: [
      [0, 3, 6, 5],
      [0, 5, 3, 4],
    ],
  },
  'Soul / Gospel': {
    bpm: 84,
    sc: 'maggiore',
    wave: 'piano',
    lw: 'organ',
    bt: 'elettrico',
    sw: 0.2,
    slide: 0,
    glide: 0.06,
    prog: [
      [0, 3, 4, 5],
      [3, 4, 2, 5],
      [1, 4, 0, 0],
    ],
  },
  'R&B': {
    bpm: 78,
    sc: 'minore',
    wave: 'keys',
    lw: 'pluck',
    bt: 'synth',
    sw: 0.15,
    slide: 0.15,
    glide: 0.1,
    prog: [
      [0, 5, 3, 4],
      [3, 4, 0, 5],
      [0, 3, 1, 4],
    ],
  },
  'Jazz / Neo-Soul': {
    bpm: 88,
    sc: 'maggiore',
    wave: 'keys',
    lw: 'piano',
    bt: 'elettrico',
    sw: 0.33,
    slide: 0,
    glide: 0.06,
    prog: [
      [1, 4, 0, 5],
      [1, 4, 0, 0],
      [3, 2, 1, 4],
    ],
  },
  'Lo-fi': {
    bpm: 82,
    sc: 'maggiore',
    wave: 'keys',
    lw: 'pluck',
    bt: 'elettrico',
    sw: 0.3,
    slide: 0,
    glide: 0.08,
    prog: [
      [3, 2, 1, 0],
      [1, 4, 0, 5],
      [0, 5, 3, 4],
    ],
  },
  Cinematico: {
    bpm: 80,
    sc: 'minore',
    wave: 'pad',
    lw: 'piano',
    bt: 'synth',
    sw: 0,
    slide: 0,
    glide: 0.1,
    prog: [
      [0, 5, 2, 6],
      [0, 3, 5, 4],
      [5, 3, 0, 6],
    ],
  },
  Synthwave: {
    bpm: 100,
    sc: 'minore',
    wave: 'pad',
    lw: 'lead',
    bt: 'synth',
    sw: 0,
    slide: 0,
    glide: 0.05,
    prog: [
      [0, 5, 3, 6],
      [0, 3, 5, 4],
    ],
  },
  Reggae: {
    bpm: 76,
    sc: 'minore',
    wave: 'organ',
    lw: 'piano',
    bt: 'elettrico',
    sw: 0.12,
    slide: 0,
    glide: 0.05,
    prog: [
      [0, 3, 0, 4],
      [0, 6, 5, 6],
      [0, 3, 4, 3],
    ],
  },
  Dancehall: {
    bpm: 98,
    sc: 'minore',
    wave: 'pluck',
    lw: 'lead',
    bt: '808',
    sw: 0.05,
    slide: 0.1,
    glide: 0.06,
    prog: [
      [0, 5, 6, 4],
      [0, 3, 4, 3],
    ],
  },
  Reggaeton: {
    bpm: 94,
    sc: 'minore',
    wave: 'pluck',
    lw: 'lead',
    bt: '808',
    sw: 0,
    slide: 0.1,
    glide: 0.06,
    prog: [
      [0, 5, 3, 4],
      [0, 6, 5, 4],
    ],
  },
  Afrobeats: {
    bpm: 104,
    sc: 'maggiore',
    wave: 'keys',
    lw: 'pluck',
    bt: '808',
    sw: 0.12,
    slide: 0.1,
    glide: 0.06,
    prog: [
      [0, 3, 4, 3],
      [0, 5, 3, 4],
      [1, 4, 0, 0],
    ],
  },
  Afroswing: {
    bpm: 102,
    sc: 'minore',
    wave: 'pluck',
    lw: 'bell',
    bt: '808',
    sw: 0.2,
    slide: 0.15,
    glide: 0.06,
    prog: [
      [0, 5, 3, 4],
      [0, 3, 4, 3],
    ],
  },
  'Afro R&B': {
    bpm: 98,
    sc: 'maggiore',
    wave: 'keys',
    lw: 'pluck',
    bt: '808',
    sw: 0.12,
    slide: 0.1,
    glide: 0.08,
    prog: [
      [1, 4, 0, 5],
      [0, 3, 4, 3],
      [3, 4, 2, 5],
    ],
  },
  Amapiano: {
    bpm: 113,
    sc: 'minore',
    wave: 'keys',
    lw: 'pluck',
    bt: '808',
    sw: 0.1,
    slide: 0.35,
    glide: 0.09,
    prog: [
      [1, 4, 0, 5],
      [0, 5, 3, 4],
      [3, 4, 2, 5],
    ],
  },
  'Baile Funk': {
    bpm: 130,
    sc: 'minore',
    wave: 'bell',
    lw: 'lead',
    bt: '808',
    sw: 0,
    slide: 0.15,
    glide: 0.05,
    prog: [
      [0, 0, 5, 5],
      [0, 6, 5, 6],
    ],
  },
  House: {
    bpm: 124,
    sc: 'minore',
    wave: 'organ',
    lw: 'pluck',
    bt: 'synth',
    sw: 0.08,
    slide: 0,
    glide: 0.04,
    prog: [
      [0, 5, 3, 4],
      [0, 3, 5, 6],
      [0, 0, 5, 5],
    ],
  },
  'Deep House': {
    bpm: 122,
    sc: 'minore',
    wave: 'keys',
    lw: 'pluck',
    bt: 'synth',
    sw: 0.1,
    slide: 0,
    glide: 0.05,
    prog: [
      [1, 4, 0, 5],
      [0, 5, 3, 4],
      [0, 6, 5, 4],
    ],
  },
  'Afro House': {
    bpm: 122,
    sc: 'minore',
    wave: 'pad',
    lw: 'pluck',
    bt: 'synth',
    sw: 0.06,
    slide: 0,
    glide: 0.05,
    prog: [
      [0, 5, 3, 6],
      [0, 3, 5, 4],
      [0, 0, 5, 6],
    ],
  },
  'Tech House': {
    bpm: 126,
    sc: 'minore',
    wave: 'organ',
    lw: 'pluck',
    bt: 'synth',
    sw: 0.08,
    slide: 0,
    glide: 0.04,
    prog: [
      [0, 0, 0, 0],
      [0, 0, 5, 5],
      [0, 6, 0, 5],
    ],
  },
  'Afro Tech': {
    bpm: 124,
    sc: 'minore',
    wave: 'lead',
    lw: 'bell',
    bt: 'synth',
    sw: 0.04,
    slide: 0,
    glide: 0.04,
    prog: [
      [0, 0, 0, 0],
      [0, 0, 5, 6],
      [0, 6, 0, 5],
    ],
  },
  Techno: {
    bpm: 130,
    sc: 'minore',
    wave: 'square',
    lw: 'lead',
    bt: 'synth',
    sw: 0,
    slide: 0,
    glide: 0.04,
    prog: [
      [0, 0, 0, 0],
      [0, 0, 5, 5],
      [0, 1, 0, 6],
    ],
  },
  Trance: {
    bpm: 138,
    sc: 'minore',
    wave: 'pluck',
    lw: 'lead',
    bt: 'synth',
    sw: 0,
    slide: 0,
    glide: 0.05,
    prog: [
      [0, 5, 3, 6],
      [5, 3, 0, 6],
      [0, 6, 5, 4],
    ],
  },
  'Future Bass': {
    bpm: 150,
    sc: 'maggiore',
    wave: 'pad',
    lw: 'pluck',
    bt: 'synth',
    sw: 0,
    slide: 0.1,
    glide: 0.08,
    prog: [
      [3, 4, 5, 0],
      [5, 3, 0, 4],
    ],
  },
  Dubstep: {
    bpm: 140,
    sc: 'minore',
    wave: 'square',
    lw: 'lead',
    bt: 'synth',
    sw: 0,
    slide: 0.2,
    glide: 0.06,
    prog: [
      [0, 0, 5, 6],
      [0, 1, 0, 0],
    ],
  },
  'Drum & Bass': {
    bpm: 174,
    sc: 'minore',
    wave: 'pad',
    lw: 'pluck',
    bt: 'synth',
    sw: 0,
    slide: 0.2,
    glide: 0.06,
    prog: [
      [0, 5, 3, 4],
      [0, 3, 5, 6],
    ],
  },
  'Jersey Club': {
    bpm: 140,
    sc: 'minore',
    wave: 'pluck',
    lw: 'bell',
    bt: '808',
    sw: 0,
    slide: 0.15,
    glide: 0.06,
    prog: [
      [0, 5, 3, 4],
      [0, 3, 5, 6],
    ],
  },
  'Hip-Hop': {
    bpm: 90,
    sc: 'minore',
    wave: 'keys',
    lw: 'piano',
    bt: '808',
    sw: 0.25,
    slide: 0,
    glide: 0.08,
    prog: [
      [0, 3, 6, 5],
      [0, 5, 3, 4],
    ],
  },
  Trap: {
    bpm: 140,
    sc: 'minore',
    wave: 'pluck',
    lw: 'bell',
    bt: '808',
    sw: 0,
    slide: 0.35,
    glide: 0.08,
    prog: [
      [0, 5, 3, 4],
      [0, 6, 5, 4],
      [0, 3, 5, 4],
    ],
  },
  Afrotrap: {
    bpm: 108,
    sc: 'minore',
    wave: 'pluck',
    lw: 'bell',
    bt: '808',
    sw: 0.08,
    slide: 0.1,
    glide: 0.06,
    prog: [
      [0, 5, 3, 4],
      [0, 3, 4, 5],
    ],
  },
  Pluggnb: {
    bpm: 150,
    sc: 'maggiore',
    wave: 'keys',
    lw: 'bell',
    bt: '808',
    sw: 0,
    slide: 0.3,
    glide: 0.08,
    prog: [
      [0, 5, 3, 4],
      [3, 4, 0, 5],
    ],
  },
  Rage: {
    bpm: 160,
    sc: 'minore',
    wave: 'lead',
    lw: 'square',
    bt: '808',
    sw: 0,
    slide: 0.5,
    glide: 0.06,
    prog: [
      [0, 0, 5, 5],
      [0, 6, 5, 4],
    ],
  },
  Drill: {
    bpm: 142,
    sc: 'minore',
    wave: 'pad',
    lw: 'pluck',
    bt: '808',
    sw: 0,
    slide: 0.6,
    glide: 0.06,
    prog: [
      [0, 5, 6, 4],
      [0, 3, 5, 4],
      [0, 5, 3, 6],
    ],
  },
  'Afro Drill': {
    bpm: 142,
    sc: 'minore',
    wave: 'pad',
    lw: 'pluck',
    bt: '808',
    sw: 0,
    slide: 0.5,
    glide: 0.06,
    prog: [
      [0, 5, 6, 4],
      [0, 3, 5, 4],
    ],
  },
  Phonk: {
    bpm: 132,
    sc: 'minore',
    wave: 'bell',
    lw: 'lead',
    bt: '808',
    sw: 0,
    slide: 0.25,
    glide: 0.07,
    prog: [
      [0, 0, 5, 4],
      [0, 1, 0, 5],
    ],
  },
  Grime: {
    bpm: 140,
    sc: 'minore',
    wave: 'square',
    lw: 'pluck',
    bt: '808',
    sw: 0,
    slide: 0,
    glide: 0.04,
    prog: [
      [0, 0, 5, 6],
      [0, 1, 0, 6],
    ],
  },
  'UK Garage / 2-Step': {
    bpm: 132,
    sc: 'minore',
    wave: 'organ',
    lw: 'pluck',
    bt: '808',
    sw: 0.22,
    slide: 0,
    glide: 0.05,
    prog: [
      [0, 3, 5, 6],
      [0, 5, 3, 4],
    ],
  },
};
const ARRS = [
    ['full', 'Beat completo'],
    ['strum', 'Strumentale senza batteria'],
    ['mel', 'Solo melodia (accordi + linea)'],
  ],
  MMODES = [
    ['both', 'Accordi + linea melodica'],
    ['chords', 'Solo accordi'],
    ['line', 'Solo linea melodica'],
  ];
const SPREF = {
    piano: ['steinway', 'grand', 'bright'],
    keys: ['rhodes', 'dx'],
    organ: ['hammond'],
    guitar: ['dist'],
    pad: ['strings', 'warmpad'],
    elettrico: ['finger', 'pick', 'fretless'],
    synth: ['synbass'],
  },
  prefSmp = w => {
    const id = (SPREF[w] || []).find(k => SMPM[k]?.inst && SMP[k]);
    return id ? 'smp:' + id : w;
  };
const setGenre = (B, v) => {
  B.genre = v;
  const g = GEN[v];
  B.bpm = g.bpm;
  B.wave = prefSmp(g.wave);
  B.lwave = g.lw === 'piano' ? prefSmp('piano') : g.lw;
  B.scale = g.sc;
  B.swing = g.sw;
  B.glide = g.glide;
  B.btype = prefSmp(g.bt);
  B.kit = prefKit(v);
};
const KITG = {
    kit_acu: /^(Rock|Metal|Ballata|Folk|Country|Funk$|Soul|Jazz|Reggae$|Pop$)/,
    kit_lat: /^(Reggaeton|Dancehall|Baile Funk|Disco|Tech House|House)/,
    kit_afro: /^(Afro|Amapiano)/,
  },
  prefKit = v => {
    for (const [k, re] of Object.entries(KITG)) if (re.test(v) && SMPM[k]?.inst && SMP[k]) return 'smp:' + k;
    return '';
  };
const BEAT = {
  genre: 'Pop',
  key: 0,
  scale: 'maggiore',
  bpm: 116,
  steps: 32,
  swing: 0,
  wave: 'piano',
  lwave: 'pluck',
  btype: 'synth',
  kit: '',
  kick: '',
  arr: 'full',
  mmode: 'both',
  prompt: '',
  seed: 1,
  bars: 8,
  lanes: null,
  mute: {},
  solo: {},
  percN: 37,
  prog: null,
  src: '',
  note: '',
  glide: 0.08,
};
const LANES = [
  ['kick', 'Kick'],
  ['snare', 'Snare'],
  ['clap', 'Clap'],
  ['perc', 'Rim / Perc'],
  ['hat', 'Hi-Hat'],
  ['ohat', 'Open Hat'],
  ['bass', 'Basso'],
  ['mel', 'Accordi'],
  ['lead', 'Linea'],
];
const blankLanes = N => {
  const z = () => Array(N).fill(0),
    n = () => Array(N).fill(null);
  return {
    kick: z(),
    snare: z(),
    clap: z(),
    perc: z(),
    hat: z(),
    roll: Array(N).fill(1),
    ohat: z(),
    bass: n(),
    mel: n(),
    lead: n(),
  };
};
const scDeg = (B, d, oct) => {
  const sc = SCALES[B.scale] || SCALES.minore,
    L = sc.length,
    o = Math.floor(d / L);
  return 12 * (oct + 1) + B.key + sc[((d % L) + L) % L] + 12 * o;
};
const chordAt = (B, s) => (B.prog || [0])[Math.floor(s / 8) % (B.prog || [0]).length];
const triad = (B, d, oct) => [scDeg(B, d, oct), scDeg(B, d + 2, oct), scDeg(B, d + 4, oct)];
function genLocal(B, o) {
  const N = B.steps,
    g = GEN[B.genre] || GEN.Trap,
    R = rnd(1 + (B.seed % 2147483000)),
    ch = p => R() < p,
    pickA = a => a[Math.floor(R() * a.length)],
    L = blankLanes(N),
    bars = N / 16,
    D = o.dens,
    RP = o.roll,
    put = (k, s, v) => {
      if (s >= 0 && s < N) L[k][s] = v;
    };
  B.prog = pickA(g.prog);
  B.percN = B.genre === 'Afrotrap' ? 45 : 37;
  const kicks = T => {
      for (let b = 0; b < bars; b++) pickA(T(b)).forEach(s => put('kick', b * 16 + s, 0.95));
    },
    on = (k, ss, v) => {
      for (let b = 0; b < bars; b++) ss.forEach(s => put(k, b * 16 + s, v));
    };
  const hats8 = (v1, v2, p16, v16) => {
    for (let s = 0; s < N; s++) {
      if (s % 2 === 0) put('hat', s, s % 4 ? v2 : v1);
      else if (ch(p16 * D)) put('hat', s, v16);
    }
  };
  switch (B.genre) {
    case 'Metal':
      for (let s = 0; s < N; s++) if (s % 2 === 0 || ch(0.5 * D)) put('kick', s, s % 4 ? 0.75 : 0.95);
      on('snare', [4, 12], 1);
      on('ohat', [0, 4, 8, 12], 0.45);
      break;
    case 'K-Pop':
      kicks(() => [
        [0, 8],
        [0, 6, 8],
        [0, 4, 8, 12],
      ]);
      on('snare', [4, 12], 0.9);
      on('clap', [4, 12], 0.7);
      hats8(0.6, 0.5, 0.25, 0.3);
      for (let b = 0; b < bars; b++) if (ch(0.4)) put('ohat', b * 16 + 14, 0.5);
      break;
    case 'Soul / Gospel':
      kicks(() => [
        [0, 10],
        [0, 7, 10],
        [0, 3, 8, 10],
      ]);
      on('snare', [4, 12], 0.95);
      on('clap', [4, 12], 0.4);
      hats8(0.55, 0.45, 0.15 * D, 0.3);
      for (let s = 0; s < N; s++) if (s % 2 && !L.snare[s] && ch(0.12 * D)) put('snare', s, 0.18);
      break;
    case 'Cinematico':
      kicks(() => [
        [0, 8],
        [0, 3, 6, 8],
        [0, 6, 8, 12],
      ]);
      on('clap', [8], 0.45);
      for (let b = 0; b < bars; b++) {
        put('ohat', b * 16, b % 2 ? 0 : 0.5);
        if (ch(0.5 * D)) [12, 13, 14, 15].forEach(s => put('perc', b * 16 + s, 0.35 + 0.1 * (s - 12)));
      }
      break;
    case 'Synthwave':
      kicks(() => [
        [0, 8],
        [0, 8, 10],
        [0, 4, 8, 12],
      ]);
      on('snare', [4, 12], 1);
      on('clap', [4, 12], 0.6);
      hats8(0.55, 0.45, 0.3 * D, 0.3);
      break;
    case 'Dancehall':
      kicks(() => [
        [0, 3, 8, 11],
        [0, 8, 11],
      ]);
      on('snare', [4, 12], 0.85);
      hats8(0.5, 0.4, 0.2 * D, 0.3);
      for (let b = 0; b < bars; b++)
        [3, 7, 14].forEach(s => {
          if (ch(0.6)) put('perc', b * 16 + s, 0.55);
        });
      break;
    case 'Afrobeats':
      kicks(() => [
        [0, 3, 8, 11],
        [0, 6, 8, 11],
        [0, 3, 8, 10],
      ]);
      on('clap', [4, 12], 0.7);
      for (let b = 0; b < bars; b++)
        [3, 6, 10, 13].forEach(s => {
          if (ch(0.85)) put('perc', b * 16 + s, 0.6);
        });
      for (let s = 0; s < N; s++) put('hat', s, s % 4 === 2 ? 0.55 : s % 2 ? 0.25 + 0.15 * D * R() : 0.35);
      break;
    case 'Amapiano':
      kicks(() => [[0, 4, 8, 12]]);
      on('clap', [4, 12], 0.55);
      for (let s = 0; s < N; s++) put('hat', s, s % 4 === 2 ? 0.5 : 0.25 + 0.1 * R());
      for (let b = 0; b < bars; b++)
        [3, 7, 10, 14].forEach(s => {
          if (ch(0.5 * D)) put('perc', b * 16 + s, 0.5);
        });
      if (ch(0.5)) put('ohat', N - 2, 0.5);
      break;
    case 'Baile Funk':
      kicks(() => [
        [0, 6, 10],
        [0, 6, 10, 13],
        [0, 3, 6, 10],
      ]);
      on('snare', [3, 8, 12], 0.85);
      on('clap', [8], 0.6);
      for (let s = 0; s < N; s += 2) if (ch(0.6 * D)) put('hat', s, 0.35);
      for (let b = 0; b < bars; b++) if (ch(0.5)) put('perc', b * 16 + 14, 0.5);
      break;
    case 'Tech House':
    case 'Trance':
      kicks(() => [[0, 4, 8, 12]]);
      on('clap', [4, 12], B.genre === 'Trance' ? 0.7 : 0.85);
      on('ohat', [2, 6, 10, 14], 0.6);
      for (let s = 0; s < N; s++) if (s % 2 || B.genre === 'Trance') put('hat', s, 0.2 + 0.15 * D * R());
      if (B.genre === 'Tech House')
        for (let b = 0; b < bars; b++)
          [3, 7, 11, 15].forEach(s => {
            if (ch(0.55)) put('perc', b * 16 + s, 0.5);
          });
      break;
    case 'Future Bass':
    case 'Dubstep':
      kicks(() =>
        B.genre === 'Dubstep'
          ? [
              [0, 10],
              [0, 3, 10],
              [0, 10, 14],
            ]
          : [
              [0, 10],
              [0, 7, 10],
              [0, 6, 10, 11],
            ],
      );
      on('snare', [8], 1);
      on('clap', [8], 0.7);
      hats8(0.5, 0.4, 0.3 * D, 0.3);
      for (let s = 0; s < N; s++) if (L.hat[s] && ch(0.12 * RP)) L.roll[s] = pickA([2, 3]);
      break;
    case 'Jersey Club':
      kicks(() => [
        [0, 4, 8, 10, 12],
        [0, 3, 6, 8, 10, 12],
        [0, 4, 7, 10, 12],
      ]);
      on('clap', [4, 12], 0.85);
      hats8(0.55, 0.45, 0.2 * D, 0.3);
      for (let b = 0; b < bars; b++) if (ch(0.5)) put('perc', b * 16 + pickA([2, 14]), 0.5);
      break;
    case 'Pluggnb':
      kicks(() => [
        [0, 10],
        [0, 7, 10],
        [0, 3, 10],
      ]);
      on('snare', [8], 0.85);
      on('clap', [8], 0.5);
      hats8(0.55, 0.45, 0.2, 0.3);
      for (let s = 0; s < N; s++) if (L.hat[s] && ch(0.08 * RP)) L.roll[s] = 2;
      break;
    case 'Deep House':
      kicks(() => [[0, 4, 8, 12]]);
      on('clap', [4, 12], 0.6);
      on('ohat', [2, 6, 10, 14], 0.45);
      for (let s = 0; s < N; s++) if (s % 2) put('hat', s, 0.18 + 0.12 * D * R());
      for (let b = 0; b < bars; b++)
        [3, 11].forEach(s => {
          if (ch(0.4)) put('perc', b * 16 + s, 0.45);
        });
      break;
    case 'Afro House':
    case 'Afro Tech': {
      const t = B.genre === 'Afro Tech';
      kicks(() => [[0, 4, 8, 12]]);
      on('clap', [4, 12], t ? 0.7 : 0.5);
      on('ohat', t ? [2, 6, 10, 14] : [2, 10], t ? 0.55 : 0.4);
      for (let s = 0; s < N; s++) put('hat', s, s % 4 === 2 ? 0.4 : 0.2 + 0.12 * D * R());
      for (let b = 0; b < bars; b++)
        [3, 6, 10, 13, 14].forEach(s => {
          if (ch(t ? 0.75 : 0.6)) put('perc', b * 16 + s, 0.55);
        });
      break;
    }
    case 'Afroswing':
      kicks(() => [
        [0, 3, 8, 11],
        [0, 6, 8, 11],
        [0, 3, 8],
      ]);
      on('snare', [4, 12], 0.8);
      for (let b = 0; b < bars; b++)
        [3, 6, 10, 13].forEach(s => {
          if (ch(0.6)) put('perc', b * 16 + s, 0.5);
        });
      hats8(0.5, 0.4, 0.25 * D, 0.3);
      break;
    case 'Afro R&B':
      kicks(() => [
        [0, 3, 8, 11],
        [0, 8, 11],
        [0, 3, 8, 10],
      ]);
      on('clap', [4, 12], 0.5);
      for (let b = 0; b < bars; b++)
        [3, 6, 10, 13].forEach(s => {
          if (ch(0.6)) put('perc', b * 16 + s, 0.45);
        });
      for (let s = 0; s < N; s++) put('hat', s, s % 4 === 2 ? 0.4 : s % 2 ? 0.15 + 0.1 * D * R() : 0.25);
      break;
    case 'Afrotrap':
      kicks(() => [
        [0, 3, 6, 10],
        [0, 3, 6, 11, 14],
      ]);
      on('clap', [4, 12], 0.8);
      on('snare', [12], 0.6);
      on('perc', [0, 3, 6, 10, 12], 0.7);
      for (let s = 0; s < N; s++) {
        if (!L.perc[s] && ch(0.15 * D)) put('perc', s, 0.45);
        if (ch(0.85)) put('hat', s, s % 2 ? 0.3 : 0.55);
      }
      break;
    case 'Rage':
    case 'Trap':
      kicks(() => [
        [0, 10],
        [0, 7, 10],
        [0, 3, 10, 13],
        [0, 6, 10, 11],
      ]);
      on('snare', [8], 1);
      on('clap', [8], 0.7);
      for (let b = 0; b < bars; b++) if (ch(0.3)) put('snare', b * 16 + 15, 0.45);
      hats8(0.8, 0.55, 0.3, 0.4);
      for (let s = 0; s < N; s++) if (L.hat[s] && ch(0.2 * RP)) L.roll[s] = pickA([2, 3, 4]);
      if (ch(0.6)) put('ohat', N - 2, 0.6);
      break;
    case 'Afro Drill':
    case 'Drill':
      for (let b = 0; b < bars; b++)
        pickA(
          b % 2
            ? [
                [2, 10],
                [0, 10, 13],
                [2, 7, 10],
              ]
            : [
                [0, 11],
                [0, 6, 11],
                [0, 3, 11, 14],
              ],
        ).forEach(s => put('kick', b * 16 + s, 0.95));
      if (N === 32) {
        put('snare', 8, 1);
        put('snare', 28, 1);
        put('clap', 8, 0.6);
        put('clap', 28, 0.6);
      } else {
        put('snare', 8, 1);
        put('clap', 8, 0.6);
      }
      for (let b = 0; b < bars; b++)
        [0, 3, 6, 8, 11, 14].forEach(s => put('hat', b * 16 + s, s % 8 === 0 ? 0.8 : 0.6));
      for (let s = 0; s < N; s++) {
        if (!L.hat[s] && ch(0.15 * D)) put('hat', s, 0.4);
        if (L.hat[s] && ch(0.28 * RP)) L.roll[s] = ch(0.7) ? 3 : 2;
      }
      for (let b = 0; b < bars; b++)
        if (B.genre === 'Afro Drill')
          [3, 6, 13].forEach(s => {
            if (ch(0.7)) put('perc', b * 16 + s, 0.55);
          });
        else if (ch(0.5)) put('perc', b * 16 + pickA([7, 13, 15]), 0.6);
      break;
    case 'UK Garage / 2-Step': {
      const it = false;
      kicks(() => [
        [0, 10],
        [0, 11],
        [0, 7, 10],
      ]);
      on('snare', [4, 12], 0.9);
      on('clap', [4, 12], 0.6);
      for (let s = 0; s < N; s++) {
        if (s % 4 === 2) put('hat', s, 0.8);
        else if (s % 2 && ch((it ? 0.6 : 0.5) * D)) put('hat', s, 0.35);
      }
      for (let b = 0; b < bars; b++) {
        if (it) {
          [3, 7, 11, 15].forEach(s => {
            if (ch(0.6)) put('perc', b * 16 + s, 0.55);
          });
        } else if (ch(0.6)) put('perc', b * 16 + pickA([7, 15]), 0.6);
        if (ch(0.3)) put('ohat', b * 16 + 14, 0.5);
      }
      break;
    }
    case 'Grime':
      kicks(() => [
        [0, 7],
        [0, 3, 10],
        [0, 10, 13],
      ]);
      on('snare', [8], 1);
      on('clap', [8], 0.5);
      for (let s = 0; s < N; s += 2) if (ch(0.6 * D)) put('hat', s, s % 4 ? 0.4 : 0.6);
      for (let b = 0; b < bars; b++) if (ch(0.5)) put('perc', b * 16 + pickA([5, 13]), 0.6);
      break;
    case 'Phonk':
      kicks(() => [
        [0, 3, 10],
        [0, 7, 10, 11],
        [0, 3, 6, 10],
      ]);
      on('snare', [8], 1);
      on('clap', [8], 0.8);
      hats8(0.65, 0.6, 0.35, 0.4);
      for (let s = 0; s < N; s++) if (L.hat[s] && ch(0.12 * RP)) L.roll[s] = 2;
      for (let b = 0; b < bars; b++) if (ch(0.5)) put('ohat', b * 16 + pickA([6, 14]), 0.55);
      break;

    case 'Hip-Hop':
      kicks(() => [
        [0, 7, 10],
        [0, 3, 10],
        [0, 10, 11],
      ]);
      on('snare', [4, 12], 1);
      hats8(0.65, 0.55, 0.2, 0.3);
      for (let b = 0; b < bars; b++) if (ch(0.3)) put('ohat', b * 16 + 14, 0.5);
      break;
    case 'Rock':
      kicks(() => [
        [0, 8],
        [0, 6, 8],
        [0, 8, 10],
        [0, 7, 8],
      ]);
      on('snare', [4, 12], 1);
      hats8(0.7, 0.5, 0.05 * D, 0.3);
      for (let b = 0; b < bars; b += 4) put('ohat', b * 16, 0.8);
      break;
    case 'Ballata':
      kicks(() => [[0], [0, 10], [0, 7]]);
      on('snare', [8], 0.75);
      hats8(0.45, 0.35, 0, 0);
      break;
    case 'Folk / Acustico':
    case 'Country':
      kicks(() => [
        [0, 8],
        [0, 6, 8],
      ]);
      on('snare', [4, 12], 0.7);
      for (let s = 0; s < N; s++) put('hat', s, s % 2 ? 0.3 : 0.5);
      break;
    case 'Funk':
      kicks(() => [
        [0, 3, 10],
        [0, 7, 10],
        [0, 6, 10, 14],
      ]);
      on('snare', [4, 12], 1);
      for (let s = 0; s < N; s++) {
        put('hat', s, s % 2 ? 0.35 : 0.6);
        if (s % 2 && !L.snare[s] && ch(0.25 * D)) put('snare', s, 0.22);
      }
      for (let b = 0; b < bars; b++) if (ch(0.4)) put('ohat', b * 16 + 14, 0.5);
      break;
    case 'Disco':
    case 'House':
      kicks(() => [[0, 4, 8, 12]]);
      on('clap', [4, 12], 0.85);
      if (B.genre === 'Disco') on('snare', [4, 12], 0.6);
      on('ohat', [2, 6, 10, 14], 0.55);
      for (let s = 0; s < N; s++) if (s % 2 && ch(0.5 * D)) put('hat', s, 0.3);
      if (B.genre === 'House')
        for (let b = 0; b < bars; b++) if (ch(0.5)) put('perc', b * 16 + pickA([3, 7, 11, 15]), 0.5);
      break;
    case 'Techno':
      kicks(() => [[0, 4, 8, 12]]);
      for (let b = 0; b < bars; b++) if (ch(0.7)) put('clap', b * 16 + pickA([4, 12]), 0.6);
      on('ohat', [2, 6, 10, 14], 0.6);
      for (let s = 0; s < N; s++) if (s % 2) put('hat', s, 0.25 + 0.15 * D * R());
      on('perc', [3, 11], 0.45);
      break;
    case 'Drum & Bass':
      kicks(() => [
        [0, 10],
        [0, 10, 11],
        [0, 7, 10],
      ]);
      on('snare', [4, 12], 1);
      for (let s = 0; s < N; s++) if (s % 2 === 0 || ch(0.35 * D)) put('hat', s, s % 2 ? 0.3 : 0.55);
      for (let b = 0; b < bars; b++) if (ch(0.4)) put('snare', b * 16 + pickA([7, 15]), 0.3);
      break;
    case 'Reggae':
      on('kick', [8], 0.95);
      on('perc', [8], 0.8);
      for (let s = 0; s < N; s += 2) put('hat', s, s % 4 ? 0.35 : 0.55);
      break;
    case 'Reggaeton':
      kicks(() => [[0, 4, 8, 12]]);
      on('snare', [3, 6, 11, 14], 0.9);
      hats8(0.5, 0.4, 0.15 * D, 0.3);
      break;
    case 'Jazz / Neo-Soul':
      kicks(() => [
        [0, 10],
        [0, 7, 10],
      ]);
      on('snare', [4, 12], 0.8);
      for (let s = 0; s < N; s++) if (s % 2 && !L.snare[s] && ch(0.2 * D)) put('snare', s, 0.18);
      hats8(0.6, 0.45, 0.2 * D, 0.3);
      break;
    case 'R&B':
      kicks(() => [
        [0, 7, 10],
        [0, 3, 10, 11],
        [0, 10],
      ]);
      on('snare', [4, 12], 0.9);
      on('clap', [4, 12], 0.5);
      hats8(0.55, 0.45, 0.35 * D, 0.35);
      for (let s = 0; s < N; s++) if (L.hat[s] && ch(0.08 * RP)) L.roll[s] = pickA([2, 3]);
      break;
    case 'Lo-fi':
      kicks(() => [
        [0, 7, 10],
        [0, 3, 10],
        [0, 10],
      ]);
      on('snare', [4, 12], 0.75);
      hats8(0.45, 0.35, 0.25 * D, 0.25);
      break;
    default:
      kicks(() =>
        D > 1.2
          ? [[0, 4, 8, 12]]
          : [
              [0, 8],
              [0, 6, 8],
              [0, 8, 11],
            ],
      );
      on('clap', [4, 12], 0.85);
      on('snare', [4, 12], 0.5);
      hats8(0.55, 0.5, 0.2, 0.3);
  }
  if (o.ref) {
    const F = o.ref,
      sn = F.snare.some(x => x),
      ht = F.hat.some(x => x);
    for (let s = 0; s < N; s++) {
      const i = s % 32;
      if (F.kick.some(x => x)) L.kick[s] = F.kick[i];
      if (sn) {
        L.snare[s] = F.snare[i];
        L.clap[s] = F.snare[i] ? +(F.snare[i] * 0.55).toFixed(2) : 0;
      }
      if (ht) {
        L.hat[s] = F.hat[i];
        L.roll[s] = 1;
        L.ohat[s] = 0;
      }
    }
  }
  const BST = {
    Rock: '8',
    ['Folk / Acustico']: '8',
    Disco: 'oct',
    Funk: 'funk',
    ['Jazz / Neo-Soul']: 'walk',
    Reggae: 'drop',
    Ballata: 'whole',
    Metal: '8',
    Synthwave: '8',
    Country: 'rf',
    ['Soul / Gospel']: 'rf',
    Trance: 'off',
    ['Tech House']: 'off',
    ['Afro House']: 'off',
    ['Afro Tech']: 'off',
    Cinematico: 'whole',
    ['Future Bass']: 'whole',
    Dubstep: 'whole',
  }[B.genre];
  if (o.bass && BST) {
    for (let s = 0; s < N; s++) {
      const c = chordAt(B, s),
        r = scDeg(B, c, 1);
      if (BST === '8') {
        if (s % 2 === 0) put('bass', s, { n: r, l: 2, s: false });
      } else if (BST === 'oct') {
        if (s % 2 === 0) put('bass', s, { n: r + (s % 4 ? 12 : 0), l: 1, s: false });
      } else if (BST === 'funk') {
        if ([0, 3, 6, 7, 10, 12, 14].includes(s % 16) && (s % 16 === 0 || ch(0.75)))
          put('bass', s, { n: r + (ch(0.3) ? 12 : 0), l: 1, s: false });
      } else if (BST === 'walk') {
        if (s % 4 === 0) put('bass', s, { n: scDeg(B, c + [0, 2, 4, 5][(s / 4) % 4], 1), l: 4, s: false });
      } else if (BST === 'rf') {
        if (s % 8 === 0) put('bass', s, { n: r, l: 3, s: false });
        else if (s % 8 === 4) put('bass', s, { n: scDeg(B, c + 4, 1), l: 3, s: false });
      } else if (BST === 'off') {
        if (s % 4 === 2) put('bass', s, { n: r, l: 2, s: false });
      } else if (BST === 'drop') {
        if ([2, 6, 8, 11].includes(s % 16) && ch(0.8))
          put('bass', s, { n: scDeg(B, c + pickA([0, 0, 4, 2]), 1), l: 2, s: false });
      } else if (s % 8 === 0) put('bass', s, { n: r, l: 8, s: false });
    }
  } else if (o.bass) {
    const ks = [];
    for (let s = 0; s < N; s++) if (L.kick[s]) ks.push(s);
    const sp = g.slide * o.slide,
      short = /Garage|Grime/.test(B.genre);
    ks.forEach((s, i) => {
      const nx = i + 1 < ks.length ? ks[i + 1] : N + ks[0],
        l = Math.max(1, Math.min(nx - s, short ? 3 : 12)),
        r = scDeg(B, chordAt(B, s), 1);
      put('bass', s, { n: r, l, s: false });
      if (sp > 0 && l >= 4 && ch(sp)) {
        const t2 = s + Math.max(2, Math.floor(l / 2));
        if (t2 < N && !L.kick[t2]) {
          L.bass[s].l = t2 - s;
          put('bass', t2, { n: r + pickA([12, 7, 12, -2]), l: Math.max(1, l - (t2 - s)), s: true });
        }
      }
    });
    if (short)
      for (let s = 0; s < N; s++)
        if (!L.bass[s] && !L.kick[s] && [3, 6, 14].includes(s % 16) && ch(0.35))
          put('bass', s, { n: scDeg(B, chordAt(B, s), 1) + 12, l: 1, s: false });
  }
  if (o.mel) {
    const w = B.wave,
      oc = o.dark ? 3 : 4;
    if (o.chords === false) {
    } else if (B.genre === 'Reggae') {
      for (let s = 0; s < N; s++) if (s % 8 === 4) put('mel', s, { ns: triad(B, chordAt(B, s), oc), l: 1 });
    } else if (w === 'guitar') {
      for (let s = 0; s < N; s += 2)
        if (s % 8 === 0 || ch(0.8))
          put('mel', s, {
            ns: [scDeg(B, chordAt(B, s), 3), scDeg(B, chordAt(B, s) + 4, 3), scDeg(B, chordAt(B, s), 4)],
            l: 2,
          });
    } else if (w === 'piano') {
      for (let s = 0; s < N; s += 4) {
        const t = triad(B, chordAt(B, s), oc);
        put('mel', s, { ns: s % 8 ? t.slice(1) : [scDeg(B, chordAt(B, s), oc - 1), ...t], l: s % 8 ? 3 : 4 });
      }
    } else if (w === 'pad') {
      for (let s = 0; s < N; s += 8) put('mel', s, { ns: triad(B, chordAt(B, s), oc), l: 8 });
    } else if (w === 'keys') {
      for (let s = 0; s < N; s += 8) {
        put('mel', s, { ns: triad(B, chordAt(B, s), oc), l: 6 });
        if (ch(0.4)) put('mel', s + 6, { ns: triad(B, chordAt(B, s), oc).slice(1), l: 2 });
      }
    } else if (w === 'organ') {
      for (let s = 0; s < N; s++)
        if ([3, 6, 11, 14].includes(s % 16) && ch(0.75))
          put('mel', s, { ns: triad(B, chordAt(B, s), oc), l: 1 });
    } else if (w === 'square') {
      for (let s = 0; s < N; s++)
        if ([0, 3, 6, 10, 12].includes(s % 16) && ch(0.7))
          put('mel', s, { ns: [scDeg(B, chordAt(B, s), oc), scDeg(B, chordAt(B, s) + 4, oc)], l: 1 });
    } else if (w === 'bell') {
      const mot = [];
      for (let s = 0; s < 16; s++) if (ch(0.7)) mot.push([s, pickA([0, 2, 4, 7, 4, 2])]);
      for (let s = 0; s < N; s++) {
        const m = mot.find(x => x[0] === s % 16);
        if (m && !(s >= N - 4 && ch(0.4))) put('mel', s, { ns: [scDeg(B, chordAt(B, s) + m[1], oc)], l: 1 });
      }
    } else {
      let d = 0;
      for (let s = 0; s < N; s += 2)
        if (ch(0.6)) {
          d = pickA([0, 2, 4, 7]);
          put('mel', s, { ns: [scDeg(B, chordAt(B, s) + d, oc) + (ch(0.25) ? 12 : 0)], l: ch(0.3) ? 2 : 1 });
        }
    }
  }
  if (o.mel && o.line !== false) genLead(B, L, R, o);
  if (B.arr && B.arr !== 'full') {
    ['kick', 'snare', 'clap', 'perc', 'hat', 'ohat'].forEach(k => L[k].fill(0));
    L.roll.fill(1);
    if (B.arr === 'mel') L.bass.fill(null);
  }
  B.lanes = L;
}
/* linea melodica cantabile: frase domanda/risposta su 2 battute, note dell'accordo sui tempi forti, gradi congiunti in mezzo, chiusura sulla tonica */
function genLead(B, L, R, o) {
  const N = B.steps,
    ch = p => R() < p,
    pickA = a => a[Math.floor(R() * a.length)],
    oc = o.dark ? 4 : 5,
    D = o.dens || 1,
    slow = B.bpm > 150 || /Ballata|Drum/.test(B.genre);
  const rhythm = () => {
    const r = [];
    for (let s = 0; s < 16; s++) {
      const strong = s % 4 === 0,
        p = slow
          ? s % 4 === 0
            ? 0.75
            : s % 2 === 0
              ? 0.25
              : 0
          : strong
            ? 0.8
            : s % 2 === 0
              ? 0.5 * D
              : 0.18 * D;
      if (ch(p)) r.push(s);
    }
    if (!r.includes(0)) r.unshift(0);
    return r;
  };
  const A = rhythm(),
    B2 = ch(0.5) ? A : rhythm();
  let deg = pickA([0, 2, 4]);
  const cont = [];
  for (let bar = 0; bar < N / 16; bar++) {
    const r = bar % 2 ? B2 : A,
      last = bar === N / 16 - 1;
    r.forEach((st, i) => {
      const s = bar * 16 + st,
        c = chordAt(B, s),
        nx = i + 1 < r.length ? r[i + 1] : 16;
      if (st % 8 === 0) {
        const tones = [c, c + 2, c + 4, c + 7].map(x => x - (x > deg + 5 ? 7 : 0));
        deg = tones.reduce((a, x) => (Math.abs(x - deg) < Math.abs(a - deg) ? x : a), tones[0]);
      } else deg = clamp(deg + pickA([-1, 1, -1, 1, 2, -2, 0]), -3, 9);
      if (last && i === r.length - 1) deg = Math.round(deg / 7) * 7;
      const bar0 = bar % 2 === 0 && bar > 1 && cont[st] != null && ch(0.6) ? cont[st] : deg;
      if (bar % 2 === 0) cont[st] = bar0;
      L.lead[s] = { n: scDeg(B, bar0, oc), l: Math.max(1, Math.min(nx - st, slow ? 6 : 4)) };
    });
  }
}
function beatVariation() {
  const B = BEAT,
    keep = B.lanes,
    seed = B.seed;
  B.seed = (Math.random() * 1e9) | 0;
  genLocal(B, {
    dens: 1,
    roll: 1,
    slide: 1,
    mel: true,
    bass: true,
    dark: B._dark,
    ref: REF.use && REF.a ? REF.a : null,
    chords: B.mmode !== 'line',
    line: B.mmode !== 'chords',
  });
  if (!keep.lead) keep.lead = Array(B.steps).fill(null);
  const nw = B.lanes,
    R = rnd((B.seed % 99991) + 7);
  B.lanes = keep;
  Object.keys(keep).forEach(k => {
    if (k === 'snare' || k === 'clap') return;
    for (let s = 0; s < B.steps; s++)
      if (R() < (k === 'mel' || k === 'bass' || k === 'lead' ? 0.18 : 0.25)) {
        keep[k][s] = nw[k][s];
        if (k === 'hat') keep.roll[s] = nw.roll[s];
      }
  });
  B.seed = seed;
}
function parseBeatPrompt(t, B) {
  t = ' ' + t.toLowerCase() + ' ';
  const o = {
      dens: 1,
      roll: 1,
      slide: 1,
      mel: true,
      bass: true,
      dark: false,
      chords: B.mmode !== 'line',
      line: B.mmode !== 'chords',
    },
    g = detectGenre(t);
  if (g && g !== B.genre) setGenre(B, g);
  if (/solo melodi|solo accordi e melodi|senza batteria e basso/.test(t)) B.arr = 'mel';
  else if (/strumental|instrumental|senza batteria|no drum/.test(t)) B.arr = 'strum';
  if (/solo accordi|senza (linea|melodia principale)/.test(t)) {
    o.line = false;
    o.chords = true;
  }
  if (/solo (linea|melodia principale)|senza accordi/.test(t)) {
    o.chords = false;
    o.line = true;
  }
  if (/scur|cup[oa]|dark|tenebr|oscur|trist|malinc/.test(t)) {
    o.dark = true;
    B.scale = 'minore';
  }
  if (/allegr|felic|solar|happy|estiv/.test(t)) B.scale = 'maggiore';
  if (/slide|glide|scivol/.test(t)) o.slide = 2;
  if (/slide (lent|lung)|glide lent/.test(t)) B.glide = 0.18;
  if (/slide (veloc|rapid|cort|svelt)|glide veloc/.test(t)) B.glide = 0.035;
  if (/rullat|\brolls?\b|hi-?hat (veloc|serrat|rapid)|terzin/.test(t)) o.roll = 2.4;
  if (/minimal|vuot|scarn|spogl|essenzial/.test(t)) o.dens = 0.5;
  if (/pien[oa]|dens[oa]|carico|energic/.test(t)) o.dens = 1.6;
  if (/senza melodia|no melod|solo batteria|solo drum/.test(t)) o.mel = false;
  if (/senza (808|basso)/.test(t)) o.bass = false;
  if (/basso elettric|bass guitar/.test(t)) B.btype = 'elettrico';
  else if (/basso synth|synth ?bass/.test(t)) B.btype = 'synth';
  else if (/\b808\b/.test(t)) B.btype = '808';
  const W = [
    [/cowbell|campanaccio|campan/, 'bell'],
    [/organ/, 'organ'],
    [/pianoforte|piano a coda|piano acustic/, 'piano'],
    [/piano|rhodes|keys|tastier/, 'keys'],
    [/\bpad\b|archi|string/, 'pad'],
    [/chitarra elettric|distors|power chord/, 'guitar'],
    [/pluck|arpa|marimba|chitarr/, 'pluck'],
    [/\blead\b|synth solista/, 'lead'],
    [/square|eski|8-?bit|chiptune/, 'square'],
  ].find(([r]) => r.test(t));
  if (W) B.wave = W[1];
  {
    const pk = Object.values(SMPM).filter(m => m.inst && m.kw && m.kw.test(t));
    const kp = pk.find(m => m.kind === 'keys'),
      bp = pk.find(m => m.kind === 'bass'),
      dp = pk.find(m => m.kind === 'drums' && !/^kick_/.test(m.id)),
      cp = pk.find(m => /^kick_/.test(m.id));
    if (dp) B.kit = 'smp:' + dp.id;
    if (cp) B.kick = 'smp:' + cp.id;
    if (kp) B.wave = 'smp:' + kp.id;
    if (bp) B.btype = 'smp:' + bp.id;
  }
  const bm = t.match(/(\d{2,3})\s*bpm/);
  if (bm) B.bpm = clamp(+bm[1], 60, 200);
  else if (/(ritmo|tempo|beat)[^,.]{0,12}(veloc|rapid)/.test(t)) B.bpm = Math.min(200, B.bpm + 8);
  else if (/(ritmo|tempo|beat)[^,.]{0,12}lent/.test(t)) B.bpm = Math.max(60, B.bpm - 8);
  const K = parseKey(t);
  if (K) {
    B.key = K.key;
    B.scale = K.scale;
  }
  return o;
}
const BEAT_SYS = () =>
  'You are a professional beat programmer inside PRT Studio. Reply with ONLY one JSON object, no prose:\n{"genre":"' +
  Object.keys(GEN).join('|') +
  '","bpm":int 60-200,"key":0-11 (0=C),"scale":"minore|maggiore","steps":16|32,"swing":0-0.5,"wave":"' +
  WAVES.map(w => w[0]).join('|') +
  '","lanes":{"kick":[],"snare":[],"clap":[],"perc":[],"hat":[],"hatRoll":[],"ohat":[],"bass":[],"mel":[],"lead":[]},"note":"one short Italian sentence"}\n' +
  'Every lane array has exactly `steps` items (16th notes, 16 per bar). Drum lanes: velocity 0..1 (0 = off). hatRoll: 1 normal, 2 = 1/32 roll, 3 = triplet roll, 4 = 1/64 roll. bass: null or {"n":MIDI 26-50,"l":length in steps,"s":true when the bass glides from the previous note}. mel (chords/accompaniment): null or {"ns":[up to 4 MIDI notes 48-90],"l":steps}. lead (a singable, memorable main melody with question/answer phrasing, mostly stepwise, chord tones on strong beats, ending on the tonic): null or {"n":MIDI 60-90,"l":steps}. If the request is instrumental without drums, leave drum lanes at 0; if only melody, also leave bass null. perc is a rimshot (conga for Afrotrap). Keep everything in the key and scale. If "riferimento" is given, it is the analysis of a reference track the user uploaded: match its tempo, key, energy and drum groove (kick/snare/hat are the hit steps of a 32-step, 2-bar loop) and its density, but write original bass, chords and melody, never a copy. ' +
  'Respect the genre groove: Trap half-time snare on step 8 of every bar, busy hats with rolls, 808 following the kick with slides; UK Drill snares on step 8 and step 28 (3rd and 8th beat over two bars), triplet hat rolls, sliding 808s, dark pads; UK Garage 2-step: kick on 1 and skipping kick around step 10-11, snare/clap on 4 and 12, swung shuffled hats, organ or pluck stabs; Grime 140 sparse kicks, square-wave eski stabs; Phonk: cowbell melody (wave bell) in 16ths, distorted 808, snare on 8; Hip-Hop boom-bap swing, snares on 4 and 12; Pop: claps on 4 and 12, piano chords; Rock: kick 0/8, snare 4/12, straight 8th hats, power-chord guitar (wave guitar), 8th-note electric bass; Ballata: slow, sparse kick, soft snare, piano; Folk / Acustico: train beat, plucked guitar; Funk: 16th hats, ghost snares, syncopated electric bass with octaves, keys stabs; Disco and House: four-on-the-floor kick, offbeat open hats, octave bass (Disco) or synth bass (House), organ or pad; Techno: four-on-the-floor, offbeat open hats, hypnotic one-chord riff; Drum & Bass 170-176 BPM two-step (kick 0/10, snare 4/12), fast hats, rolling synth bass; Reggae one drop (kick and rim on step 8), organ skank on steps 4 and 12, melodic bass; Reggaeton dembow (kick 0/4/8/12, snare 3/6/11/14); Jazz / Neo-Soul: swing, ghost notes, walking bass in quarter notes, ii-V-I in keys; R&B: smooth keys, light hat rolls; Lo-fi: swung, soft drums, jazzy keys; K-Pop: punchy pop drums, bright plucks, big chorus melody; Metal 140-180 BPM double-kick 8ths/16ths, snare 4/12, crash on quarters, palm-muted power chords; Country: train beat, root-fifth bass, plucked guitar; Soul / Gospel: piano chords with passing chords, organ lead, ghost notes; Cinematico: no snare, big taiko-like kicks, tom builds (perc) at bar end, long pads; Synthwave: 80s gated snare 4/12, 8th-note synth bass, pads and saw lead; Dancehall: kick 0/3/8/11, snare 4/12, rim on 3/7/14; Afrobeats 100-112: kick 0/3/8/11, clap 4/12, rim clave on 3/6/10/13, 16th shaker hats, warm keys; Amapiano 110-115: four-on-the-floor, 16th shakers, sliding log-drum bass (808 with slides), jazzy keys; Baile Funk 130: tamborzao (kick 0/6/10, snare 3/8/12), bell/vocal-chop riff; Tech House: four-on-the-floor, offbeat open hats and offbeat bass, organ stabs, perc on 3/7/11/15; Trance 136-140: four-on-the-floor, offbeat bass, 16th pluck arps, uplifting saw lead; Future Bass and Dubstep 140-150 half-time (snare on 8), supersaw pad chords (Future Bass) or square-wave wobble riffs (Dubstep); Jersey Club 140: kick bursts 0/4/8/10/12, clap 4/12; Pluggnb: soft trap at 150, dreamy keys, bell melody, sliding 808; Rage 150-170: trap drums, distorted synth lead (wave lead), heavy sliding 808; Deep House 120-124: four-on-the-floor, soft offbeat hats, jazzy minor-7th Rhodes keys, warm syncopated bass; Afro House 120-124: four-on-the-floor, congas/rim on 3/6/10/13/14, 16th shakers, lush pads, offbeat bass; Afro Tech 122-126: like Afro House but darker and more percussive, hypnotic lead riff; Afroswing 100-105: kick 0/3/8/11, snare 4/12, swung hats, rim clave, sliding 808; Afro R&B 95-100: Afrobeats groove softened, warm keys, smooth melody; Afrotrap 105-110: 3-3-2 kicks, conga/rim clave, claps on 4 and 12, bell melody, sliding 808; Afro Drill: UK drill drums and sliding 808 plus afro percussion (rim on 3/6/13).';
function applyBeatJSON(j) {
  const B = BEAT,
    N = [16, 32].includes(+j.steps) ? +j.steps : B.steps,
    L = blankLanes(N),
    ln = j.lanes || {},
    num = (a, i) => clamp(+(a || [])[i] || 0, 0, 1);
  if (GEN[j.genre]) {
    const sv = [B.bpm, B.wave, B.scale, B.swing];
    setGenre(B, j.genre);
    [B.bpm, B.wave, B.scale, B.swing] = sv;
  }
  if (isFinite(+j.bpm)) B.bpm = Math.round(clamp(+j.bpm, 60, 200));
  if (isFinite(+j.key)) B.key = ((Math.round(+j.key) % 12) + 12) % 12;
  if (j.scale === 'maggiore' || j.scale === 'minore') B.scale = j.scale;
  if (isFinite(+j.swing)) B.swing = clamp(+j.swing, 0, 0.5);
  if (WAVES.some(w => w[0] === j.wave)) B.wave = j.wave;
  B.steps = N;
  ['kick', 'snare', 'clap', 'perc', 'hat', 'ohat'].forEach(k => {
    for (let i = 0; i < N; i++) L[k][i] = num(ln[k], i);
  });
  for (let i = 0; i < N; i++) {
    const r = +(ln.hatRoll || [])[i];
    L.roll[i] = [1, 2, 3, 4].includes(r) ? r : 1;
    const c = (ln.bass || [])[i];
    if (c && isFinite(+c.n))
      L.bass[i] = { n: Math.round(clamp(+c.n, 24, 52)), l: Math.round(clamp(+c.l || 2, 1, N)), s: !!c.s };
    const ld = (ln.lead || [])[i];
    if (ld && isFinite(+ld.n))
      L.lead[i] = { n: Math.round(clamp(+ld.n, 48, 96)), l: Math.round(clamp(+ld.l || 1, 1, N)) };
    const m = (ln.mel || [])[i];
    if (m && Array.isArray(m.ns)) {
      const ns = m.ns
        .map(Number)
        .filter(isFinite)
        .map(x => Math.round(clamp(x, 40, 96)))
        .slice(0, 4);
      if (ns.length) L.mel[i] = { ns, l: Math.round(clamp(+m.l || 1, 1, N)) };
    }
  }
  if (!L.kick.some(x => x) && !L.snare.some(x => x) && !L.mel.some(x => x) && !L.lead.some(x => x))
    throw new Error('pattern vuoto');
  if (B.arr !== 'full') {
    ['kick', 'snare', 'clap', 'perc', 'hat', 'ohat'].forEach(k => L[k].fill(0));
    if (B.arr === 'mel') L.bass.fill(null);
  }
  B.percN = B.genre === 'Afrotrap' ? 45 : 37;
  B.lanes = L;
  B.note = String(j.note || '').slice(0, 200);
}
