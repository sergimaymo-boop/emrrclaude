// AUDITOR — implementación INDEPENDIENTE (no copia sim() del estudio 8 ni loadUniverse del lib).
// Contabilidad por VALOR de cada posición (no por pesos normalizados). Rasgos recalculados desde las barras crudas.
import fs from "node:fs";

export function load(path = "data/universe-10y.json") {
  const raw = JSON.parse(fs.readFileSync(path, "utf8")).series;
  const cal = raw["SPY.US"].bars.map((b) => b.d);
  const pos = new Map(cal.map((d, i) => [d, i]));
  const D = cal.length;
  const U = [];
  for (const [sym, o] of Object.entries(raw)) {
    if (sym === "SPY.US") continue;
    const bars = o.bars;
    if (!bars || bars.length < 300) continue;
    const n = bars.length, a = bars.map((b) => b.a);
    const px = new Float64Array(D).fill(NaN), m9 = new Float64Array(D).fill(NaN), rw = new Float64Array(D).fill(NaN), hiA = new Float64Array(D).fill(NaN), loA = new Float64Array(D).fill(NaN);
    let ema = NaN, streak = 0, s50 = 0;
    for (let i = 0; i < n; i++) {
      if (i < 50) { s50 += a[i]; if (i === 49) ema = s50 / 50; } else ema = a[i] * (2 / 51) + ema * (1 - 2 / 51);
      streak = i >= 49 && a[i] >= ema ? streak + 1 : 0;
      const k = pos.get(bars[i].d);
      if (k === undefined) continue;
      px[k] = a[i];
      { const fct = bars[i].c > 0 ? a[i] / bars[i].c : 1; if (typeof bars[i].h === "number") hiA[k] = bars[i].h * fct; if (typeof bars[i].l === "number") loA[k] = bars[i].l * fct; }
      if (i < 200) continue;
      if (!(a[i - 189] > 0)) continue;
      let hi = 0; for (let q = i - Math.min(i, 252) + 1; q <= i; q++) if (a[q] > hi) hi = a[q];
      const prox = a[i] / hi, ext = (a[i] - ema) / ema;
      let s = 50 + (streak < 40 ? 25 : streak < 100 ? 5 : -5) + (ext < 0.05 ? 20 : ext < 0.15 ? 5 : ext > 0.30 ? -10 : 0) - (prox > 0.997 ? 15 : 0);
      m9[k] = (a[i] / a[i - 189] - 1) * 100;
      rw[k] = Math.max(0, Math.min(100, s));
    }
    // precio "arrastrado" (para medir el efecto de los retornos perdidos en huecos de calendario)
    const pf = new Float64Array(D).fill(NaN); let last = NaN;
    for (let k = 0; k < D; k++) { if (px[k] === px[k]) last = px[k]; pf[k] = last; }
    U.push({ sym, px, pf, m9, rw, hi: hiA, lo: loA, firstDate: bars[0].d, nbars: n });
  }
  const spy = Float64Array.from(raw["SPY.US"].bars.map((b) => b.a));
  return { cal, D, U, spy, ix: (d) => { const k = cal.indexOf(d); if (k < 0) throw new Error("fecha " + d); return k; }, first: (d) => cal.findIndex((x) => x >= d) };
}

// pesos ∝ bruto con suelo/techo, Σ = 1 (bisección lineal en log t; algoritmo propio)
export function capw(rawv, lo, hi) {
  const n = rawv.length; if (!n) return [];
  const g = (t) => rawv.reduce((s, v) => s + Math.min(hi, Math.max(lo, v * t)), 0);
  let x0 = -40, x1 = 40;
  for (let k = 0; k < 120; k++) { const m = (x0 + x1) / 2; if (g(Math.exp(m)) < 1) x0 = m; else x1 = m; }
  const t = Math.exp((x0 + x1) / 2);
  return rawv.map((v) => Math.min(hi, Math.max(lo, v * t)));
}
const width = (r) => Math.max(15, Math.min(45, 12 + 0.35 * r)) / 100;
const sc = (m) => Math.max(0, Math.min(100, 50 + 50 * Math.tanh(m / 75)));

/**
 * o: from, until, cadence | isReview(i), N, lo, hi (en %), bps, lag (0 = opera al cierre de la señal; 1 = al cierre siguiente),
 *    skip (Set de índices excluidos), ffill, investAtStart, attr {arr, a, b}, log
 */
export function run(W, o) {
  const { U, D } = W;
  const { from, until = D - 1, cadence = 84, N = 10, lo = 4, hi = 20, bps = 20, lag = 0, skip = null, ffill = false,
    investAtStart = false, attr = null, isReview = null, wcheck = null, noSelf = false, intra = null } = o;
  const fee = bps / 1e4, key = ffill ? "pf" : "px";
  const nav = new Float64Array(D).fill(NaN); nav[from] = 1;
  let book = [], cash = 1, stops = 0, selfRep = 0, turn = 0, revs = 0;
  const picks = new Map();
  const review = isReview ?? ((i) => (i - from) % cadence === 0);
  const pick = (s, i, taken) => {
    let best = -1, bv = -Infinity;
    for (let u = 0; u < U.length; u++) {
      if (taken.has(u)) continue;
      const t = U[u]; const m = t.m9[s];
      if (!(m === m) || !(t.px[s] === t.px[s])) continue;
      if (lag && !(t[key][i] === t[key][i])) continue;
      const v = 0.7 * sc(m) + 0.3 * t.rw[s];
      if (v > bv) { bv = v; best = u; }
    }
    return best;
  };
  const doReview = (s, i) => {
    const c = [];
    for (let u = 0; u < U.length; u++) {
      if (skip && skip.has(u)) continue;
      const t = U[u]; const m = t.m9[s];
      if (!(m === m) || !(t.px[s] === t.px[s])) continue;
      if (lag && !(t[key][i] === t[key][i])) continue;
      c.push(u);
    }
    c.sort((x, y) => U[y].m9[s] - U[x].m9[s] || x - y);
    const top = c.slice(0, N);
    const w = capw(top.map((u) => Math.max(1, U[u].m9[s])), lo / 100, hi / 100);
    if (wcheck) { const sm = w.reduce((p, q) => p + q, 0); wcheck.n++; wcheck.maxErr = Math.max(wcheck.maxErr, Math.abs(sm - 1)); wcheck.minW = Math.min(wcheck.minW, ...w); wcheck.maxW = Math.max(wcheck.maxW, ...w); wcheck.minN = Math.min(wcheck.minN, top.length); wcheck.atHi += w.filter((x) => x > hi / 100 - 1e-9).length; wcheck.atLo += w.filter((x) => x < lo / 100 + 1e-9).length; wcheck.slots += w.length; }
    const tot = cash + book.reduce((p, h) => p + h.val, 0);
    const prev = new Map(book.map((h) => [h.u, h]));
    const inTop = new Set(top);
    let dw = 0;
    top.forEach((u, j) => { dw += Math.abs(w[j] - (prev.has(u) ? prev.get(u).val / tot : 0)); });
    for (const h of book) if (!inTop.has(h.u)) dw += h.val / tot;
    const after = tot * (1 - fee * dw);
    turn += dw; revs++;
    if (i <= (o.selUntil ?? D)) for (const u of top) picks.set(u, (picks.get(u) ?? 0) + 1);
    book = top.map((u, j) => { const old = prev.get(u); const p = U[u][key][i]; return { u, val: w[j] * after, top: Math.max(old ? old.top : 0, p), band: width(U[u].rw[s]), entry: old ? old.entry : p }; });
    cash = 0;
  };
  if (investAtStart) doReview(from - lag, from);
  for (let i = from + 1; i <= until; i++) {
    let inv = 0; const navPrev = nav[i - 1];
    for (const h of book) {
      const a = U[h.u][key][i], b = U[h.u][key][i - 1];
      if (a === a && b === b && b > 0) { if (attr && i > attr.a && i <= attr.b) attr.arr[h.u] += (h.val / navPrev) * (a / b - 1); h.val *= a / b; }
      inv += h.val;
    }
    nav[i] = cash + inv;
    const s = i - lag;
    if (book.length) {
      const taken = new Set(book.map((h) => h.u)); if (skip) for (const x of skip) taken.add(x);
      const nb = [];
      for (const h of book) {
        const q = U[h.u].px[s];
        if (q === q) {
          let trig = false, fill = q;
          const H = intra ? U[h.u].hi[i] : NaN, Lw = intra ? U[h.u].lo[i] : NaN;
          if (intra && H === H && Lw === Lw) {
            if (intra === "pes") { if (H > h.top) h.top = H; const lev = h.top * (1 - h.band); if (Lw <= lev) { trig = true; fill = H < lev ? Lw : lev; } }
            else { const lev = h.top * (1 - h.band); if (Lw <= lev) { trig = true; fill = Math.min(lev, H); } else if (H > h.top) h.top = H; }
          } else { if (q > h.top) h.top = q; trig = q <= h.top * (1 - h.band); }
          if (trig) {
            if (fill !== q) h.val *= fill / q;
            if (!noSelf) taken.delete(h.u);
            const r = pick(s, i, taken);
            if (noSelf) taken.delete(h.u);
            stops++;
            let cashOut = h.val * (1 - fee); turn += h.val / nav[i];
            if (r >= 0) { taken.add(r); if (r === h.u) selfRep++; cashOut *= 1 - fee; turn += h.val / nav[i]; const p = U[r][key][i]; nb.push({ u: r, val: cashOut, top: p, band: width(U[r].rw[s]), entry: p }); }
            else cash += cashOut;
            continue;
          }
        }
        nb.push(h);
      }
      book = nb;
    }
    if (review(i)) doReview(s, i);
  }
  return { nav, stops, selfRep, turn, revs, picks, book };
}

// ── métricas ──
export const cagr = (nav, a, b) => Math.pow(nav[b] / nav[a], 252 / (b - a)) - 1;
export function mdd(nav, a, b, peakFrom = a) { let p = 0, m = 0; for (let i = peakFrom; i <= b; i++) { const v = nav[i]; if (!(v === v)) continue; if (v > p) p = v; if (i >= a) m = Math.max(m, 1 - v / p); } return m; }
export function rets(nav, a, b) { const r = []; for (let i = a + 1; i <= b; i++) r.push(nav[i] / nav[i - 1] - 1); return r; }
export const mean = (x) => x.reduce((p, q) => p + q, 0) / (x.length || 1);
export const sdev = (x) => { const m = mean(x); return Math.sqrt(x.reduce((p, q) => p + (q - m) ** 2, 0) / Math.max(1, x.length - 1)); };
export const vol = (nav, a, b) => sdev(rets(nav, a, b)) * Math.sqrt(252);
export const sharpe = (nav, a, b) => { const r = rets(nav, a, b); return (mean(r) * 252) / (sdev(r) * Math.sqrt(252)); };
export const pc = (x, d = 1) => (x * 100).toFixed(d) + "%";
export const pp = (x, d = 1) => (x >= 0 ? "+" : "") + (x * 100).toFixed(d) + "pp";
export const PH = [260, 270, 280, 290, 300, 310, 320, 330, 340, 350];
export const C0 = { N: 10, lo: 4, hi: 20 }, T8 = { N: 8, lo: 5, hi: 25 };
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
