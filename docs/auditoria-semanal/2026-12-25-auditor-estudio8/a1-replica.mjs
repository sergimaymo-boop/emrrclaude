// ATAQUE 1+2: réplica independiente vs cifras del estudio; factibilidad de pesos; retraso de 1 día; huecos; auto-recompra
import fs from "node:fs";
import { load, run, cagr, mdd, mean, pc, pp, PH, C0, T8 } from "./aud-core.mjs";
const REPO = "/Users/sergimaymo/Desktop/Claude Emrr";
const W = load();
const SPLIT = W.first("2022-01-01"), TOC = W.ix("2026-09-01"), E25 = W.first("2026-01-01") - 1;
const bps = Number(process.env.BPS ?? 20);
const J = JSON.parse(fs.readFileSync(`${REPO}/backtests/rally-estudio8-top8${bps > 30 ? "-50bp" : ""}.json`, "utf8"));
console.log(`D=${W.D} tickers=${W.U.length} SPLIT=${SPLIT} (${W.cal[SPLIT]}) TOC=${TOC} bps=${bps}`);

const cell = (cfg, from, cadence, extra = {}) => { const r = run(W, { from, cadence, ...cfg, bps, until: TOC, ...extra }); return { r, tr: cagr(r.nav, from, SPLIT), cf: cagr(r.nav, SPLIT, TOC), cf25: cagr(r.nav, SPLIT, E25), dd: mdd(r.nav, SPLIT, TOC), full: cagr(r.nav, from, TOC), ddF: mdd(r.nav, from, TOC) }; };
for (const cad of [63, 84, 105]) {
  const a = PH.map((f) => cell(C0, f, cad)), b = PH.map((f) => cell(T8, f, cad));
  const j = J.cadencias[cad];
  const eC = b.map((x, k) => x.cf - a[k].cf), eT = b.map((x, k) => x.tr - a[k].tr);
  const dC = eC.map((x, k) => x - j.ventajaConfirm[k]), dT = eT.map((x, k) => x - j.ventajaTrain[k]);
  console.log(`\ncad ${cad}: MÍO C0 train ${pc(mean(a.map((x) => x.tr)), 2)} confirm ${pc(mean(a.map((x) => x.cf)), 2)} peor ${pc(Math.min(...a.map((x) => x.cf)), 2)} DDc ${pc(mean(a.map((x) => x.dd)), 2)}/${pc(Math.max(...a.map((x) => x.dd)), 2)} full ${pc(mean(a.map((x) => x.full)), 2)} DDfull peor ${pc(Math.max(...a.map((x) => x.ddF)), 2)}`);
  console.log(`        SUYO C0 train ${pc(j.c0.trainMean, 2)} confirm ${pc(j.c0.confirmMean, 2)} peor ${pc(j.c0.confirmWorst, 2)} DDc ${pc(j.c0.confirmMddMean, 2)}/${pc(j.c0.confirmMddWorst, 2)} full ${pc(j.c0.fullMean, 2)} DDfull peor ${pc(j.c0.fullMddWorst, 2)}`);
  console.log(`        MÍO T8 train ${pc(mean(b.map((x) => x.tr)), 2)} confirm ${pc(mean(b.map((x) => x.cf)), 2)} peor ${pc(Math.min(...b.map((x) => x.cf)), 2)} DDc ${pc(mean(b.map((x) => x.dd)), 2)}/${pc(Math.max(...b.map((x) => x.dd)), 2)} full ${pc(mean(b.map((x) => x.full)), 2)} DDfull peor ${pc(Math.max(...b.map((x) => x.ddF)), 2)}`);
  console.log(`        SUYO T8 train ${pc(j.t8.trainMean, 2)} confirm ${pc(j.t8.confirmMean, 2)} peor ${pc(j.t8.confirmWorst, 2)} DDc ${pc(j.t8.confirmMddMean, 2)}/${pc(j.t8.confirmMddWorst, 2)} full ${pc(j.t8.fullMean, 2)} DDfull peor ${pc(j.t8.fullMddWorst, 2)}`);
  console.log(`        ventaja confirm MÍA ${pp(mean(eC), 2)} (gana ${eC.filter((x) => x > 0).length}/10) SUYA ${pp(mean(j.ventajaConfirm), 2)} · máx |dif por fase| ${(Math.max(...dC.map(Math.abs)) * 100).toFixed(3)}pp ‖ train MÍA ${pp(mean(eT), 2)} SUYA ${pp(mean(j.ventajaTrain), 2)} · máx |dif| ${(Math.max(...dT.map(Math.abs)) * 100).toFixed(3)}pp ‖ 2022-25 MÍA ${pp(mean(b.map((x, k) => x.cf25 - a[k].cf25)), 2)} SUYA ${pp(mean(j.ventaja2225), 2)}`);
  if (cad === 84) {
    console.log(`        stops C0 ${mean(a.map((x) => x.r.stops)).toFixed(1)} (auto-recompra ${mean(a.map((x) => x.r.selfRep)).toFixed(1)}) · T8 ${mean(b.map((x) => x.r.stops)).toFixed(1)} (auto-recompra ${mean(b.map((x) => x.r.selfRep)).toFixed(1)}) · rotación Σ|Δw| C0 ${mean(a.map((x) => x.r.turn)).toFixed(1)} T8 ${mean(b.map((x) => x.r.turn)).toFixed(1)} (veces el patrimonio en ${((TOC - 300) / 252).toFixed(1)} años)`);
  }
}
// factibilidad pesos
for (const [n, c] of [["C0", C0], ["T8", T8]]) {
  const wc = { n: 0, maxErr: 0, minW: 9, maxW: 0, minN: 99, atHi: 0, atLo: 0, slots: 0 };
  for (const f of PH) for (const cad of [63, 84, 105]) run(W, { from: f, cadence: cad, ...c, bps, until: TOC, wcheck: wc });
  console.log(`\nPESOS ${n}: ${wc.n} revisiones · máx |Σw−1| ${wc.maxErr.toExponential(2)} · w mín ${pc(wc.minW, 3)} máx ${pc(wc.maxW, 3)} · nº mín de valores ${wc.minN} · en el techo ${(100 * wc.atHi / wc.slots).toFixed(1)}% de los huecos · en el suelo ${(100 * wc.atLo / wc.slots).toFixed(1)}%`);
}
// variantes de ejecución (cadencia 84)
const variant = (name, extra) => {
  const a = PH.map((f) => cell(C0, f, 84, extra)), b = PH.map((f) => cell(T8, f, 84, extra));
  const eC = b.map((x, k) => x.cf - a[k].cf), eT = b.map((x, k) => x.tr - a[k].tr), e25 = b.map((x, k) => x.cf25 - a[k].cf25);
  console.log(`${name.padEnd(34)} C0 confirm ${pc(mean(a.map((x) => x.cf)))} train ${pc(mean(a.map((x) => x.tr)))} · T8 ${pc(mean(b.map((x) => x.cf)))} / ${pc(mean(b.map((x) => x.tr)))} ‖ ventaja confirm ${pp(mean(eC), 2)} gana ${eC.filter((x) => x > 0).length}/10 [${pp(Math.min(...eC))}, ${pp(Math.max(...eC))}] · train ${pp(mean(eT), 2)} (${eT.filter((x) => x > 0).length}/10) · 2022-25 ${pp(mean(e25), 2)} (${e25.filter((x) => x > 0).length}/10) · DDc ${pc(mean(a.map((x) => x.dd)))} vs ${pc(mean(b.map((x) => x.dd)))}`);
};
console.log("\nVARIANTES (cadencia 84):");
variant("base (opera al cierre de la señal)", {});
variant("RETRASO 1 día", { lag: 1 });
variant("RETRASO 2 días", { lag: 2 });
variant("precios arrastrados en huecos", { ffill: true });
variant("sin auto-recompra tras stop", { noSelf: true });
variant("invertido desde el día 0", { investAtStart: true });
variant("retraso 1 + arrastre + sin auto", { lag: 1, ffill: true, noSelf: true });
