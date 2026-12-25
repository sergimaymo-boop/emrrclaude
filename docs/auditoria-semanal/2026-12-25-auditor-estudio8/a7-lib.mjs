// Solo lectura: usa simulate() del lib (pesos FIJOS entre revisiones, contabilidad antigua) para ver la ventaja a cierres en ESA contabilidad
import { loadUniverse, simulate, PRESET_C0, capNormalizeTarget, segMetrics, mean } from "/Users/sergimaymo/Desktop/Claude Emrr/scripts/rally-study-lib.mjs";
const { T, dates, D } = loadUniverse({ adjustedSignals: true });
const SPLIT = dates.findIndex((d) => d >= "2022-01-01"), TO = D - 1; const P = PRESET_C0(T);
const mkW = (lo, hi) => (top) => capNormalizeTarget(top.map((c) => Math.max(1, c.f.m9 ?? 1)), lo, hi, 100);
for (const review of [63, 84, 105]) { const e = [], et = []; let c0m = 0, t8m = 0;
  for (const FROM of [260, 270, 280, 290, 300, 310, 320, 330, 340, 350]) { const a = simulate(T, D, { FROM, review, topN: 10, ...P }), b = simulate(T, D, { FROM, review, topN: 8, ...P, weightsOf: mkW(5, 25) }); const ca = segMetrics(a.curve, SPLIT, TO).cagr, cb = segMetrics(b.curve, SPLIT, TO).cagr; e.push(cb - ca); et.push(segMetrics(b.curve, FROM, SPLIT).cagr - segMetrics(a.curve, FROM, SPLIT).cagr); c0m += ca / 10; t8m += cb / 10; }
  console.log(`lib simulate (pesos fijos) · CIERRES · cad ${review}: C0 confirm ${(c0m * 100).toFixed(1)}% T8 ${(t8m * 100).toFixed(1)}% · ventaja ${(mean(e) * 100).toFixed(2)}pp gana ${e.filter((x) => x > 0).length}/10 · train ${(mean(et) * 100).toFixed(2)}pp`); }
