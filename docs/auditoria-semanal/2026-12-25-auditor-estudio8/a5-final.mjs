import { load, run, cagr, mdd, mean, sdev, pc, pp, PH, C0, T8 } from "./aud-core.mjs";
const REPO = "/Users/sergimaymo/Desktop/Claude Emrr";
const W = load(`${REPO}/data/universe-10y.json`);
const SPLIT = W.first("2022-01-01"), TOC = W.ix("2026-09-01"), E25 = W.first("2026-01-01") - 1;
const sim = (Wx, cfg, from, extra = {}) => run(Wx, { from, cadence: 84, bps: 20, until: TOC, ...cfg, ...extra });
const rep = (nm, Wx, extra = {}, phases = PH) => { const L = phases.map((f) => { const a = sim(Wx, C0, f, extra), b = sim(Wx, T8, f, extra); return { c0: cagr(a.nav, SPLIT, TOC), t8: cagr(b.nav, SPLIT, TOC), cf: cagr(b.nav, SPLIT, TOC) - cagr(a.nav, SPLIT, TOC), cf25: cagr(b.nav, SPLIT, E25) - cagr(a.nav, SPLIT, E25), tr: cagr(b.nav, f, SPLIT) - cagr(a.nav, f, SPLIT), tr0: cagr(a.nav, f, SPLIT), dd: mdd(b.nav, SPLIT, TOC) - mdd(a.nav, SPLIT, TOC), st0: a.stops, st8: b.stops }; });
  console.log(`${nm.padEnd(50)} C0 ${pc(mean(L.map((x) => x.tr0)))}/${pc(mean(L.map((x) => x.c0)))} T8 confirm ${pc(mean(L.map((x) => x.t8)))} ‖ confirm ${pp(mean(L.map((x) => x.cf)), 2)} gana ${L.filter((x) => x.cf > 0).length}/${L.length} (peor ${pp(Math.min(...L.map((x) => x.cf)))}) · 22-25 ${pp(mean(L.map((x) => x.cf25)), 2)} (${L.filter((x) => x.cf25 > 0).length}/${L.length}) · train ${pp(mean(L.map((x) => x.tr)), 2)} (≥−2: ${L.filter((x) => x.tr >= -0.02).length}) · Δcaída ${pp(mean(L.map((x) => x.dd)), 2)} · stops ${mean(L.map((x) => x.st0)).toFixed(0)}/${mean(L.map((x) => x.st8)).toFixed(0)}`); return L; };
console.log("══ 1. SUB-UNIVERSOS POR FECHA DE PRIMERA BARRA (sesgo de pertenencia: los listados tarde están en el universo porque triunfaron) ══");
const late = W.U.filter((t) => t.firstDate > "2016-08-12").sort((a, b) => a.firstDate.localeCompare(b.firstDate));
console.log(`valores cuya primera barra es posterior a 12-ago-2016 (${late.length}): ${late.map((t) => `${t.sym.replace(".US", "")}(${t.firstDate.slice(0, 7)})`).join(" ")}`);
rep("universo completo", W);
for (const cut of ["2016-08-12", "2017-01-01", "2018-01-01", "2019-01-01", "2020-01-01"]) { const U = W.U.filter((t) => t.firstDate <= cut); for (const cad of cut === "2016-08-12" ? [63, 84, 105] : [84]) rep(`primera barra ≤ ${cut} (${U.length}) · cad ${cad}`, { ...W, U }, { cadence: cad }); }
{ const U = W.U.filter((t) => t.firstDate <= "2016-08-12"); rep("primera barra ≤ 2016-08-12 · 84 fases · cad 84", { ...W, U }, {}, Array.from({ length: 84 }, (_, k) => 260 + k)); rep("primera barra ≤ 2016-08-12 · cad 84 · 50 pb", { ...W, U }, { bps: 50 }); }
console.log("\n══ 2. INTRADÍA con contabilidad 'como cartera real' (modelo propio: PES = pico con el máximo de hoy y hueco al mínimo; OPT = contra el pico de ayer y hueco a min(nivel, máximo)) ══");
for (const bps of [20, 50]) for (const m of ["pes", "opt"]) for (const cad of [63, 84, 105]) rep(`${m.toUpperCase()} · ${bps} pb · cad ${cad}`, W, { intra: m, bps, cadence: cad });
rep("PES · 20 pb · cad 84 · 84 fases", W, { intra: "pes" }, Array.from({ length: 84 }, (_, k) => 260 + k));
rep("OPT · 20 pb · cad 84 · 84 fases", W, { intra: "opt" }, Array.from({ length: 84 }, (_, k) => 260 + k));
console.log("\n══ 3. APH en el dataset extendido ══");
{ const X = load(`${REPO}/data/universe-10y-ext-2026-12-24.json`); const a = W.U.find((t) => t.sym === "APH.US"), x = X.U.find((t) => t.sym === "APH.US"); const k0 = W.ix("2026-08-14");
  console.log("canon: " + Array.from({ length: 13 }, (_, j) => `${W.cal[k0 + j].slice(5)}:${a.px[k0 + j] === a.px[k0 + j] ? a.px[k0 + j].toFixed(1) : "—"}`).join(" "));
  console.log("ext  : " + Array.from({ length: 16 }, (_, j) => `${X.cal[k0 + j].slice(5)}:${x.px[k0 + j] === x.px[k0 + j] ? x.px[k0 + j].toFixed(1) : "—"}`).join(" "));
  let big = []; for (let k = 1; k < X.D; k++) { const p = x.pf[k - 1], q = x.px[k]; if (p === p && q === q && Math.abs(q / p - 1) > 0.2) big.push(`${X.cal[k]} ${pp(q / p - 1, 0)}`); } console.log(`saltos >20% de APH en ext: ${big.join(" | ") || "ninguno"} · barras canon ${a.nbars} ext ${x.nbars}`);
  // saltos diarios > 40% en barras NUEVAS de cualquier ticker y nº de tickers con m9 del 24-dic
  let c = 0; for (const t of X.U) if (t.m9[X.D - 1] === t.m9[X.D - 1]) c++; console.log(`tickers con rasgos el ${X.cal[X.D - 1]}: ${c}/${X.U.length}`);
}
