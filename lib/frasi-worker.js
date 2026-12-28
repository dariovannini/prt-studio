/* PRT Studio · da una frase libera alle scelte più probabili (multilingual-e5-small, ONNX Runtime Web).
   Il modello trasforma la frase in 384 numeri, un classificatore lineare già calcolato dà un punto a ogni scelta.
   Pesi, soglie e prove: docs/prova-ia-somiglianza/prepara.mjs */
import { InferenceSession, Tensor, env } from './ort-bundle.js';
let sess = null,
  tok = null,
  G = null;
/* vocabolario Unigram di XLM-R: la divisione in pezzi con la probabilità più alta */
function creaVocab(j) {
  const M = new Map();
  let min = 0,
    lung = 0;
  j.model.vocab.forEach(([s, p], i) => {
    M.set(s, [i, p]);
    if (p < min) min = p;
    if (s.length > lung) lung = s.length;
  });
  const ignoto = j.model.unk_id,
    pena = min - 10;
  lung = Math.min(lung, 40);
  return t => {
    const s = '▁' + t.normalize('NFKC').replace(/\s+/g, ' ').trim().replace(/ /g, '▁'),
      n = s.length,
      best = new Float64Array(n + 1).fill(-Infinity),
      da = new Int32Array(n + 1),
      id = new Int32Array(n + 1);
    best[0] = 0;
    for (let i = 0; i < n; i++) {
      for (let k = 1; k <= lung && i + k <= n; k++) {
        const e = M.get(s.slice(i, i + k));
        /* i primi 4 numeri sono segni speciali, non parole */
        if (e && e[0] > 3 && best[i] + e[1] > best[i + k]) {
          best[i + k] = best[i] + e[1];
          da[i + k] = i;
          id[i + k] = e[0];
        }
      }
      if (best[i] + pena > best[i + 1]) {
        best[i + 1] = best[i] + pena;
        da[i + 1] = i;
        id[i + 1] = ignoto;
      }
    }
    const o = [];
    for (let i = n; i > 0; i = da[i]) o.push(id[i]);
    return [0, ...o.reverse(), 2];
  };
}
async function numeri(t) {
  const ids = tok('query: ' + t),
    n = ids.length,
    big = a => new Tensor('int64', BigInt64Array.from(a, BigInt), [1, n]),
    r = await sess.run({
      input_ids: big(ids),
      attention_mask: big(ids.map(() => 1)),
      token_type_ids: big(ids.map(() => 0)),
    }),
    h = r[sess.outputNames[0]],
    d = h.dims[2],
    v = new Float64Array(d);
  for (let i = 0; i < n; i++) for (let k = 0; k < d; k++) v[k] += h.data[i * d + k];
  const q = Math.sqrt(v.reduce((a, x) => a + x * x, 0));
  return v.map(x => x / q);
}
function scegli(g, x) {
  const { classi, soglia, media, pesi } = G[g],
    d = media.length,
    z = x.map((a, k) => a - media[k]),
    q = Math.sqrt(z.reduce((a, b) => a + b * b, 0)),
    r = classi
      .map((c, j) => {
        let s = 0;
        for (let k = 0; k < d; k++) s += z[k] * pesi[j * d + k];
        return [c, s / q];
      })
      .sort((a, b) => b[1] - a[1]),
    distacco = r[0][1] - r[1][1];
  return { top: r.slice(0, 3).map(a => a[0]), distacco, sicuro: distacco >= soglia };
}
const f32 = b => new Float32Array(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer);
onmessage = async ({ data: m }) => {
  try {
    if (m.cmd === 'load') {
      env.wasm.numThreads = 1;
      env.wasm.wasmBinary = m.wasm;
      env.wasm.wasmPaths = {
        mjs: new URL('./ort-glue.js', import.meta.url).href,
        wasm: new URL('./ort.wasm', import.meta.url).href,
      };
      const r = await fetch(new URL('../modelli/frasi-pesi.json', import.meta.url));
      if (!r.ok) throw new Error('manca un file del sito (frasi-pesi.json, ' + r.status + ')');
      G = (await r.json()).g;
      for (const k in G) Object.assign(G[k], { media: f32(G[k].media), pesi: f32(G[k].pesi) });
      tok = creaVocab(JSON.parse(new TextDecoder().decode(m.vocab)));
      sess = await InferenceSession.create(new Uint8Array(m.modello), { executionProviders: ['wasm'] });
      postMessage({ ok: 'load' });
      return;
    }
    const x = await numeri(m.t);
    postMessage({ id: m.id, r: Object.fromEntries(m.g.map(g => [g, scegli(g, x)])) });
  } catch (e) {
    postMessage({ id: m.id, err: String(e?.message || e) });
  }
};
