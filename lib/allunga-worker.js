/* Allunga, intona e ritocca un pezzo audio fuori dalla pagina, così l'app non si blocca.
   Riceve { id, src: {n, ch, sr} (solo se è un audio nuovo), e: ritocchi }, risponde { id, ch } oppure { id, err }.
   Ritocchi: t durata (1 = uguale), p semitoni, m modo (musica, voce, batteria, nastro),
   rev, norm, g volume in dB, fi e fo dissolvenze in secondi. */

/* ---------- trasformata di Fourier, sul posto ---------- */
function creaFFT(N) {
  const cos = new Float64Array(N / 2),
    sin = new Float64Array(N / 2),
    giro = new Uint32Array(N),
    bit = Math.log2(N);
  for (let i = 0; i < N / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / N);
    sin[i] = -Math.sin((2 * Math.PI * i) / N);
  }
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < bit; b++) r |= ((i >> b) & 1) << (bit - 1 - b);
    giro[i] = r;
  }
  return (re, im) => {
    for (let i = 0; i < N; i++) {
      const j = giro[i];
      if (j > i) {
        let t = re[i];
        re[i] = re[j];
        re[j] = t;
        t = im[i];
        im[i] = im[j];
        im[j] = t;
      }
    }
    for (let L = 2; L <= N; L <<= 1) {
      const h = L >> 1,
        s = N / L;
      for (let i = 0; i < N; i += L)
        for (let k = 0, w = 0; k < h; k++, w += s) {
          const a = i + k,
            b = a + h,
            xr = re[b] * cos[w] - im[b] * sin[w],
            xi = re[b] * sin[w] + im[b] * cos[w];
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
    }
  };
}
const hann = N => Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
function mono(ch) {
  if (ch.length < 2) return ch[0];
  const m = new Float32Array(ch[0].length);
  for (const d of ch) for (let i = 0; i < m.length; i++) m[i] += d[i] / ch.length;
  return m;
}

/* ---------- legge a velocità v (v = 2: un'ottava sopra, metà durata), con filtro contro l'aliasing ---------- */
function ricampiona(x, v, len) {
  const taglio = Math.min(1, 1 / v) * (v > 1 ? 0.96 : 1),
    mezza = Math.ceil(16 / taglio),
    PASSI = 512,
    tab = new Float32Array(mezza * PASSI + 2);
  for (let i = 0; i < tab.length; i++) {
    const d = i / PASSI,
      a = Math.PI * d * taglio,
      w = d < mezza ? 0.42 + 0.5 * Math.cos((Math.PI * d) / mezza) + 0.08 * Math.cos((2 * Math.PI * d) / mezza) : 0;
    tab[i] = (d === 0 ? 1 : Math.sin(a) / a) * w * taglio;
  }
  const o = new Float32Array(len),
    n = x.length;
  for (let i = 0; i < len; i++) {
    const q = i * v,
      c = Math.floor(q);
    let s = 0;
    for (let j = Math.max(0, c - mezza + 1), z = Math.min(n - 1, c + mezza); j <= z; j++) {
      const d = Math.abs(q - j) * PASSI,
        k = d | 0;
      s += x[j] * (tab[k] + (tab[k + 1] - tab[k]) * (d - k));
    }
    o[i] = s;
  }
  return o;
}

/* ---------- attacchi: dove il livello sale di colpo ---------- */
function attacchi(x, sr, salto) {
  const passo = Math.round(sr * 0.005),
    F = 4,
    n = Math.floor(x.length / passo),
    e = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * passo; j < (i + 1) * passo; j++) s += x[j] * x[j];
    e[i] = s / passo;
  }
  /* finestra di 20 ms: un basso a 50 Hz non sembra una fila di colpi */
  const L = new Float64Array(n);
  let top = -200;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < F && i + j < n; j++) s += e[i + j];
    L[i] = 10 * Math.log10(s / F + 1e-12);
    top = Math.max(top, L[i]);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    let m = -200;
    for (let j = Math.max(0, i - 8); j <= i - F; j++) m = Math.max(m, L[j]);
    if (i < F) m = -120;
    if (L[i] < top - 45 || L[i] - m < salto) continue;
    /* la salita dura più finestre: si prende il campione in cui il suono parte davvero */
    const a = i * passo,
      z = Math.min(x.length, a + (F + 1) * passo);
    let pk = 0;
    for (let j = a; j < z; j++) pk = Math.max(pk, Math.abs(x[j]));
    let q = a;
    while (q < z && Math.abs(x[q]) < pk * 0.15) q++;
    if (!out.length || q - out[out.length - 1] > sr * 0.045) out.push(q);
    i += F;
  }
  return out;
}

/* ---------- a ogni istante dell'uscita, quale istante dell'originale ----------
   Intorno a ogni attacco (da -prima a +dopo) si va a velocità normale, così il colpo resta secco;
   il tempo in più o in meno lo prende il resto. Gli attacchi cadono esattamente a posto · F. */
function mappa(n, F, att, prima, dopo) {
  const A = [0],
    B = [0],
    punto = (a, b) => {
      if (a > A[A.length - 1] + 1 && b > B[B.length - 1] + 1) {
        A.push(a);
        B.push(b);
      }
    },
    P = [...att.filter(a => a > 0 && a < n - 1), n];
  let da = 0,
    inizio = att[0] === 0;
  const zone = [];
  if (inizio) zone.push(0);
  P.forEach((a, i) => {
    const seg = a - da,
      posto = seg * Math.min(1, F),
      d = da === 0 && !inizio ? 0 : Math.min(dopo, posto * 0.45),
      p = i === P.length - 1 ? 0 : Math.min(prima, posto * 0.35);
    if (d) punto(da + d, da * F + d);
    if (p) {
      punto(a - p, a * F - p);
      zone.push(a - p);
    }
    punto(a, a * F);
    da = a;
  });
  if (A[A.length - 1] < n) {
    A[A.length - 1] = n;
    B[B.length - 1] = n * F;
  }
  let k = 0;
  /* da chiamare con istanti crescenti */
  const da0 = o => {
    if (o <= 0) return o;
    while (k < B.length - 2 && o > B[k + 1]) k++;
    return A[k] + ((o - B[k]) * (A[k + 1] - A[k])) / (B[k + 1] - B[k]);
  };
  return { da0, zone };
}

/* ---------- musica: phase vocoder con le fasi agganciate ai picchi ----------
   Sinistra e destra ricevono la stessa rotazione, così l'immagine stereo resta ferma.
   Le due trasformate dei canali viaggiano impacchettate in una sola (sinistra + i · destra). */
function vocoder(ch, sr, F, len, avanza) {
  const N = 2 ** Math.round(Math.log2(sr * 0.085)),
    H = N / 4,
    M = N / 2,
    n = ch[0].length,
    S = ch.length > 1,
    x0 = ch[0],
    x1 = S ? ch[1] : null,
    fft = creaFFT(N),
    w = hann(N),
    { da0, zone } = mappa(n, F, attacchi(mono(ch), sr, 9), M, M),
    out = ch.map(() => new Float64Array(len + N)),
    peso = new Float64Array(len + N),
    v = k => new Float64Array(k),
    [ar, ai, br, bi, yr, yi] = [v(N), v(N), v(N), v(N), v(N), v(N)],
    /* spettri separati: L e R adesso, un passo prima, e quelli scritti al giro precedente */
    [Lr, Li, Rr, Ri, PLr, PLi, PRr, PRi] = Array.from({ length: 8 }, () => v(M + 1)),
    mag = v(M + 1),
    pic = new Int32Array(M + 1),
    carica = (c, re, im) => {
      const da = Math.max(0, M - c),
        a = Math.min(N, n + M - c);
      re.fill(0);
      im.fill(0);
      for (let i = da; i < a; i++) {
        re[i] = x0[c - M + i] * w[i];
        if (S) im[i] = x1[c - M + i] * w[i];
      }
      fft(re, im);
    };
  let z = 0,
    prima = true;
  for (let o = 0; o < len + M; o += H) {
    const c = Math.round(da0(o));
    carica(c, ar, ai);
    let nuovo = prima,
      tot = 0;
    while (z < zone.length && c >= zone[z]) {
      nuovo = true;
      z++;
    }
    for (let k = 0; k <= M; k++) {
      const j = (N - k) & (N - 1);
      Lr[k] = (ar[k] + ar[j]) / 2;
      Li[k] = (ai[k] - ai[j]) / 2;
      Rr[k] = (ai[k] + ai[j]) / 2;
      Ri[k] = (ar[j] - ar[k]) / 2;
      mag[k] = Lr[k] * Lr[k] + Li[k] * Li[k] + Rr[k] * Rr[k] + Ri[k] * Ri[k];
      tot += mag[k];
    }
    if (tot < 1e-9) nuovo = true;
    if (!nuovo) {
      carica(c - H, br, bi);
      /* picchi dello spettro: ogni riga ruota insieme al picco più vicino */
      let np = 0;
      for (let k = 0; k <= M; k++) {
        const m = mag[k];
        if (
          m > 0 &&
          (k < 1 || m >= mag[k - 1]) &&
          (k < 2 || m > mag[k - 2]) &&
          (k > M - 1 || m > mag[k + 1]) &&
          (k > M - 2 || m > mag[k + 2])
        )
          pic[np++] = k;
      }
      if (!np) pic[np++] = 0;
      let da = 0;
      for (let q = 0; q < np; q++) {
        const k = pic[q],
          j = (N - k) & (N - 1),
          destra = Rr[k] * Rr[k] + Ri[k] * Ri[k] > Lr[k] * Lr[k] + Li[k] * Li[k];
        let fino = M;
        if (q < np - 1) {
          /* il confine è il punto più basso tra due picchi */
          let mn = Infinity;
          fino = k;
          for (let i = k; i < pic[q + 1]; i++)
            if (mag[i] < mn) {
              mn = mag[i];
              fino = i;
            }
        }
        /* rotazione = fase scritta prima − fase dell'originale un passo prima: niente angoli da calcolare */
        const pr = destra ? PRr[k] : PLr[k],
          pi = destra ? PRi[k] : PLi[k],
          qr = destra ? (bi[k] + bi[j]) / 2 : (br[k] + br[j]) / 2,
          qi = destra ? (br[j] - br[k]) / 2 : (bi[k] - bi[j]) / 2;
        let cs = pr * qr + pi * qi,
          sn = pi * qr - pr * qi;
        const g = Math.sqrt(cs * cs + sn * sn);
        if (g > 1e-18) {
          cs /= g;
          sn /= g;
        } else {
          cs = 1;
          sn = 0;
        }
        for (let i = da; i <= fino; i++) {
          let a = Lr[i],
            b = Li[i];
          Lr[i] = a * cs - b * sn;
          Li[i] = a * sn + b * cs;
          a = Rr[i];
          b = Ri[i];
          Rr[i] = a * cs - b * sn;
          Ri[i] = a * sn + b * cs;
        }
        da = fino + 1;
      }
    }
    prima = false;
    PLr.set(Lr);
    PLi.set(Li);
    PRr.set(Rr);
    PRi.set(Ri);
    /* inversa = trasformata del coniugato: si prepara già coniugato */
    for (let k = 0; k <= M; k++) {
      yr[k] = Lr[k] - Ri[k];
      yi[k] = -(Li[k] + Rr[k]);
      if (k && k < M) {
        yr[N - k] = Lr[k] + Ri[k];
        yi[N - k] = Li[k] - Rr[k];
      }
    }
    fft(yr, yi);
    for (let i = 0; i < N; i++) {
      const q = o + i;
      out[0][q] += (yr[i] / N) * w[i];
      if (S) out[1][q] -= (yi[i] / N) * w[i];
      peso[q] += w[i] * w[i];
    }
    if (avanza) avanza(o / len);
  }
  return out.map(d => {
    const y = new Float32Array(len);
    for (let i = 0; i < len; i++) y[i] = peso[i + M] > 1e-3 ? d[i + M] / peso[i + M] : 0;
    return y;
  });
}

/* ---------- voce e batteria: finestre spostate dove l'onda combacia (WSOLA) ---------- */
function finestre(ch, sr, F, len, dur, cerca, dopo, avanza) {
  const H = Math.round((sr * dur) / 2),
    N = H * 2,
    n = ch[0].length,
    w = hann(N),
    mm = mono(ch),
    { da0, zone } = mappa(n, F, attacchi(mm, sr, 6), N, Math.round(sr * dopo)),
    R = Math.round(sr * cerca),
    PASSO = 4,
    out = ch.map(() => new Float32Array(len + N));
  let prec = null,
    z = 0;
  const somiglia = (a, b, salto) => {
    let s = 0,
      e = 1e-9;
    for (let i = 0; i < H; i += salto) {
      const p = mm[a + i] || 0,
        q = mm[b + i] || 0;
      s += p * q;
      e += q * q;
    }
    return s / Math.sqrt(e);
  };
  for (let o = -H; o < len; o += H) {
    const meta = Math.round(o < 0 ? o : da0(o));
    let a = meta;
    /* all'ingresso di un attacco si va al punto esatto; altrove si cerca la continuazione migliore */
    let fermo = prec == null;
    while (z < zone.length && meta >= zone[z]) {
      fermo = true;
      z++;
    }
    if (!fermo) {
      const cont = prec + H;
      if (Math.abs(cont - meta) <= 1) a = cont;
      else {
        let best = -Infinity;
        for (let d = -R; d <= R; d += PASSO) {
          const v = somiglia(cont, meta + d, 3);
          if (v > best) {
            best = v;
            a = meta + d;
          }
        }
        const c = a;
        best = -Infinity;
        for (let d = -PASSO; d <= PASSO; d++) {
          const v = somiglia(cont, c + d, 1);
          if (v > best) {
            best = v;
            a = c + d;
          }
        }
      }
    }
    for (let k = 0; k < ch.length; k++) {
      const x = ch[k],
        y = out[k];
      for (let i = 0; i < N; i++) {
        const p = o + i,
          q = a + i;
        if (p >= 0 && p < len && q >= 0 && q < n) y[p] += x[q] * w[i];
      }
    }
    prec = a;
    if (avanza) avanza(Math.max(0, o) / len);
  }
  return out.map(d => d.slice(0, len));
}

function tempo(ch, sr, F, len, m, avanza) {
  if (Math.abs(F - 1) < 1e-4) return ch.map(d => ricopia(d, len));
  if (m === 'voce') return finestre(ch, sr, F, len, 0.04, 0.0125, 0.02, avanza);
  if (m === 'batteria') return finestre(ch, sr, F, len, 0.03, 0.01, 0.05, avanza);
  return vocoder(ch, sr, F, len, avanza);
}
function ricopia(d, len) {
  const y = new Float32Array(len);
  y.set(d.subarray(0, Math.min(len, d.length)));
  return y;
}

function ritocca({ ch, sr }, e, avanza) {
  const n = ch[0].length,
    len = Math.max(1, Math.round(n * e.t)),
    r = e.m === 'nastro' ? 1 : 2 ** (e.p / 12);
  let y;
  if (e.m === 'nastro') y = Math.abs(e.t - 1) < 1e-6 ? ch.map(d => d.slice()) : ch.map(d => ricampiona(d, 1 / e.t, len));
  else if (Math.abs(r - 1) < 1e-6) y = tempo(ch, sr, e.t, len, e.m, avanza);
  /* si passa sempre dalla strada più corta: verso l'alto prima si accorcia, verso il basso prima si allunga */
  else if (r > 1) {
    const q = ch.map(d => ricampiona(d, r, Math.max(1, Math.round(n / r))));
    y = tempo(q, sr, len / q[0].length, len, e.m, avanza);
  } else {
    const m = Math.max(1, Math.round(len * r));
    y = tempo(ch, sr, m / n, m, e.m, avanza).map(d => ricampiona(d, m / len, len));
  }
  if (e.rev) y.forEach(d => d.reverse());
  let k = 10 ** ((e.g || 0) / 20);
  if (e.norm) {
    let pk = 0;
    y.forEach(d => {
      for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i]));
    });
    if (pk > 1e-5) k *= 10 ** (-1 / 20) / pk;
  }
  const fi = Math.min(len, Math.round((e.fi || 0) * sr)),
    fo = Math.min(len, Math.round((e.fo || 0) * sr));
  y.forEach(d => {
    if (k !== 1) for (let i = 0; i < len; i++) d[i] *= k;
    for (let i = 0; i < fi; i++) d[i] *= Math.sin(((i / fi) * Math.PI) / 2) ** 2;
    for (let i = 0; i < fo; i++) d[len - 1 - i] *= Math.sin(((i / fo) * Math.PI) / 2) ** 2;
  });
  return y;
}

if (typeof WorkerGlobalScope !== 'undefined') {
  let src = null;
  onmessage = ({ data: { id, src: s, e } }) => {
    try {
      if (s) src = s;
      let detto = 0;
      const y = ritocca(src, e, k => {
        const t = Date.now();
        if (t - detto > 200) {
          detto = t;
          postMessage({ id, k });
        }
      });
      postMessage(
        { id, ch: y },
        y.map(d => d.buffer),
      );
    } catch (err) {
      postMessage({ id, err: String(err?.message || err) });
    }
  };
}
