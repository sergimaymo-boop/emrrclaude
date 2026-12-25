import { load, run, cagr, mdd, mean, sdev, pc, pp, PH, C0, T8 } from "./aud-core.mjs";
const REPO = "/Users/sergimaymo/Desktop/Claude Emrr";
const W = load(`${REPO}/data/universe-10y.json`);
const SPLIT = W.first("2022-01-01"), TOC = W.ix("2026-09-01"), E25 = W.first("2026-01-01") - 1;
const sim = (Wx, cfg, from, extra = {}) => run(Wx, { from, cadence: 84, bps: 20, until: TOC, ...cfg, ...extra });
// 1. revisiones en festivo europeo (bolsa de EE. UU. abierta)
const eu = W.U.filter((t) => !t.sym.endsWith(".US")); const cov = new Float64Array(W.D); for (let k = 0; k < W.D; k++) { let n = 0; for (const t of eu) if (t.px[k] === t.px[k]) n++; cov[k] = n / eu.length; }
const low = []; for (let k = 260; k <= TOC; k++) if (cov[k] < 0.8) low.push(k);
console.log(`días (desde la sesión 260) en que <80% de los ${eu.length} valores europeos tienen barra: ${low.length} de ${TOC - 259} (${(100 * low.length / (TOC - 259)).toFixed(1)}%) · p.ej. ${low.slice(-8).map((k) => `${W.cal[k]}(${(cov[k] * 100).toFixed(0)}%)`).join(" ")}`);
let hit = []; for (const cad of [63, 84, 105]) for (const f of PH) for (let i = f + cad; i <= TOC; i += cad) if (cov[i] < 0.8) hit.push(`${cad}/${f}:${W.cal[i]}(${(cov[i] * 100).toFixed(0)}%)`);
console.log(`revisiones del estudio (30 celdas) que caen en uno de esos días: ${hit.length} → ${hit.join(" ")}`);
// 2. variante: rasgos y precio arrastrados (un valor sin barra hoy sigue siendo candidato con su último cierre)
const ff = (arr) => { const o = new Float64Array(arr.length).fill(NaN); let last = NaN, age = 99; for (let k = 0; k < arr.length; k++) { if (arr[k] === arr[k]) { last = arr[k]; age = 0; } else age++; o[k] = age <= 4 ? last : NaN; } return o; };
const W2 = { ...W, U: W.U.map((t) => ({ ...t, px: ff(t.px), m9: ff(t.m9), rw: ff(t.rw) })) };
for (const [nm, Wx] of [["base", W], ["candidatos con último cierre (arrastre ≤4 sesiones)", W2]]) for (const cad of [63, 84, 105]) { const L = PH.map((f) => { const a = sim(Wx, C0, f, { cadence: cad }), b = sim(Wx, T8, f, { cadence: cad }); return { c0: cagr(a.nav, SPLIT, TOC), cf: cagr(b.nav, SPLIT, TOC) - cagr(a.nav, SPLIT, TOC), tr: cagr(b.nav, f, SPLIT) - cagr(a.nav, f, SPLIT), cf25: cagr(b.nav, SPLIT, E25) - cagr(a.nav, SPLIT, E25) }; }); console.log(`${nm.padEnd(52)} cad ${cad}: C0 confirm ${pc(mean(L.map((x) => x.c0)))} · ventaja ${pp(mean(L.map((x) => x.cf)), 2)} (${L.filter((x) => x.cf > 0).length}/10, peor ${pp(Math.min(...L.map((x) => x.cf)))}) · 22-25 ${pp(mean(L.map((x) => x.cf25)), 2)} (${L.filter((x) => x.cf25 > 0).length}/10) · train ${pp(mean(L.map((x) => x.tr)), 2)}`); }
// 3. por año natural y captura al alza / a la baja (media de fases, cadencia 84)
const n0 = PH.map((f) => sim(W, C0, f).nav), n8 = PH.map((f) => sim(W, T8, f).nav);
const yrs = []; for (let Y = 2018; Y <= 2026; Y++) { const a = W.first(`${Y}-01-01`) - 1, b = Math.min(TOC, W.first(`${Y + 1}-01-01`) - 1 < 0 ? TOC : W.first(`${Y + 1}-01-01`) - 1); const r0 = mean(n0.map((n, k) => (PH[k] + 84 <= a ? n[b] / n[a] - 1 : NaN)).filter((x) => x === x)), r8 = mean(n8.map((n, k) => (PH[k] + 84 <= a ? n[b] / n[a] - 1 : NaN)).filter((x) => x === x)); const w = n8.map((n, k) => (PH[k] + 84 <= a ? (n[b] / n[a] > n0[k][b] / n0[k][a] ? 1 : 0) : NaN)).filter((x) => x === x); yrs.push(`${Y}: C0 ${pp(r0, 1)} T8 ${pp(r8, 1)} (dif ${pp(r8 - r0, 1)}; gana ${w.reduce((p, q) => p + q, 0)}/${w.length})`); }
console.log("por año natural (media de fases ya invertidas): " + yrs.join(" | "));
{ const up = [], dn = []; for (let a = 350 + 84; a + 21 <= TOC; a += 21) { const r0 = mean(n0.map((n) => n[a + 21] / n[a] - 1)), r8 = mean(n8.map((n) => n[a + 21] / n[a] - 1)); (r0 >= 0 ? up : dn).push([r0, r8]); }
  const s = (L) => `n=${L.length} · C0 ${pp(mean(L.map((x) => x[0])), 2)} · T8 ${pp(mean(L.map((x) => x[1])), 2)} · dif ${pp(mean(L.map((x) => x[1] - x[0])), 2)} · T8 mejor en ${L.filter((x) => x[1] > x[0]).length}/${L.length} · captura ${(mean(L.map((x) => x[1])) / mean(L.map((x) => x[0]))).toFixed(3)}`;
  console.log(`bloques de 21 sesiones (2018-05→sep-26): C0 al alza → ${s(up)}`); console.log(`                                          C0 a la baja → ${s(dn)}`);
  const worst = [...up, ...dn].sort((x, y) => x[0] - y[0]).slice(0, 10); console.log(`   en los 10 peores bloques de C0: C0 ${pp(mean(worst.map((x) => x[0])), 2)} · T8 ${pp(mean(worst.map((x) => x[1])), 2)} · T8 peor en ${worst.filter((x) => x[1] < x[0]).length}/10`); }
