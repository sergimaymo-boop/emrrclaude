// ATAQUE 7: ventana nueva 2-sep → 24-dic-2026 con el dataset extendido (lectura por ruta absoluta; no escribe nada)
import { load, run, cagr, mdd, mean, sdev, vol, pc, pp, PH, C0, T8 } from "./aud-core.mjs";
const REPO = "/Users/sergimaymo/Desktop/Claude Emrr";
const A = load(`${REPO}/data/universe-10y.json`), W = load(`${REPO}/data/universe-10y-ext-2026-12-24.json`);
const TOC = W.ix("2026-09-01"), TO = W.D - 1, SPLIT = W.first("2022-01-01");
console.log(`canon D=${A.D} (${A.cal[A.D - 1]}) · extendido D=${W.D} (${W.cal[TO]}) · sesiones nuevas ${TO - TOC} · tickers ${A.U.length} vs ${W.U.length}`);
// integridad: ¿el tramo canónico es idéntico?
{ let difPx = 0, difM = 0, n = 0, symDif = new Set(); const mapW = new Map(W.U.map((t) => [t.sym, t]));
  for (const t of A.U) { const w = mapW.get(t.sym); if (!w) { symDif.add(t.sym + "(falta)"); continue; } for (let k = 0; k <= TOC; k++) { n++; const a = t.px[k], b = w.px[k]; if (!(a === b || (a !== a && b !== b))) { difPx++; symDif.add(t.sym); } const c = t.m9[k], d = w.m9[k]; if (!(c === d || (c !== c && d !== d))) difM++; } }
  console.log(`integridad tramo canónico: ${difPx} precios distintos y ${difM} m9 distintos de ${n} · tickers afectados: ${[...symDif].slice(0, 12).join(",") || "ninguno"}`);
  // barras nuevas: huecos y saltos raros
  let sinBarras = 0, gaps = 0, big = []; for (const t of W.U) { let nb = 0; for (let k = TOC + 1; k <= TO; k++) { if (t.px[k] === t.px[k]) { nb++; const p = t.pf[k - 1]; if (p === p && Math.abs(t.px[k] / p - 1) > 0.35) big.push(`${t.sym} ${W.cal[k]} ${pp(t.px[k] / p - 1, 0)}`); } } if (nb === 0) sinBarras++; else if (nb < (TO - TOC) * 0.9) gaps++; }
  console.log(`barras nuevas: ${sinBarras} tickers sin ninguna barra nueva · ${gaps} con <90% de las sesiones · saltos diarios >35%: ${big.slice(0, 10).join(" | ") || "ninguno"}`);
  const spy = W.spy[TO] / W.spy[TOC] - 1; let s = 0, c = 0; for (const t of W.U) { const a = t.pf[TOC], b = t.pf[TO]; if (a === a && b === b) { s += b / a - 1; c++; } } console.log(`contexto ventana: SPY ${pp(spy)} · universo equiponderado ${pp(s / c)}`);
}
const win = (cfg, f, extra = {}) => { const r = run(W, { from: f, cadence: 84, bps: 20, ...cfg, ...extra }); const n = r.nav; let p = 0, m = 0; for (let i = TOC; i <= TO; i++) { if (n[i] > p) p = n[i]; m = Math.max(m, 1 - n[i] / p); } const rr = []; for (let i = TOC + 1; i <= TO; i++) rr.push(n[i] / n[i - 1] - 1); return { ret: n[TO] / n[TOC] - 1, dd: m, vol: sdev(rr) * Math.sqrt(252), r, cf: cagr(n, SPLIT, TOC) }; };
const rep = (name, phases, extra = {}) => { const a = phases.map((f) => win(C0, f, extra)), b = phases.map((f) => win(T8, f, extra)); const d = b.map((x, k) => x.ret - a[k].ret);
  console.log(`${name.padEnd(40)} C0 ${pp(mean(a.map((x) => x.ret)))} (peor ${pp(Math.min(...a.map((x) => x.ret)))}) · T8 ${pp(mean(b.map((x) => x.ret)))} (peor ${pp(Math.min(...b.map((x) => x.ret)))}) · dif ${pp(mean(d), 2)} · T8 mejor en ${d.filter((x) => x > 0).length}/${d.length} · rango [${pp(Math.min(...d))}, ${pp(Math.max(...d))}] · caída ventana ${pc(mean(a.map((x) => x.dd)))} vs ${pc(mean(b.map((x) => x.dd)))} · vol ${pc(mean(a.map((x) => x.vol)))} vs ${pc(mean(b.map((x) => x.vol)))}`); return { a, b, d }; };
console.log("\nVENTANA NUEVA (cadencia 84 salvo indicación):");
const base = rep("10 fases canónicas (estudio: +1,1pp, 7/10)", PH);
console.log("   por fase: " + PH.map((f, k) => `${f}: C0 ${pp(base.a[k].ret)} T8 ${pp(base.b[k].ret)} (${pp(base.d[k])})`).join(" | "));
rep("las 84 fases posibles", Array.from({ length: 84 }, (_, k) => 260 + k));
rep("10 fases · retraso 1 día", PH, { lag: 1 });
rep("10 fases · cadencia 63", PH, { cadence: 63 });
rep("10 fases · cadencia 105", PH, { cadence: 105 });
rep("10 fases · 50 pb", PH, { bps: 50 });
// revisiones dentro de la ventana y cartera al inicio
console.log("\nrevisiones dentro de la ventana por fase (cad 84): " + PH.map((f) => { const d = []; for (let i = TOC + 1; i <= TO; i++) if ((i - f) % 84 === 0) d.push(W.cal[i]); return `${f}:${d.join(",") || "—"}`; }).join(" | "));
// atribución de la diferencia en la ventana
{ const A8 = PH.map((f) => { const arr = new Float64Array(W.U.length); run(W, { from: f, cadence: 84, bps: 20, ...T8, attr: { arr, a: TOC, b: TO } }); return arr; });
  const A0 = PH.map((f) => { const arr = new Float64Array(W.U.length); run(W, { from: f, cadence: 84, bps: 20, ...C0, attr: { arr, a: TOC, b: TO } }); return arr; });
  const Dm = W.U.map((t, u) => ({ s: t.sym.replace(".US", ""), d: mean(PH.map((_, k) => A8[k][u] - A0[k][u])), a0: mean(A0.map((x) => x[u])), a8: mean(A8.map((x) => x[u])) })).filter((x) => Math.abs(x.d) > 1e-9 || Math.abs(x.a0) > 1e-9).sort((x, y) => y.d - x.d);
  console.log(`atribución de la diferencia en la ventana (media de fases): ${Dm.slice(0, 6).map((x) => `${x.s} ${pp(x.d, 2)}`).join(" · ")} … ${Dm.slice(-6).map((x) => `${x.s} ${pp(x.d, 2)}`).join(" · ")}`);
  console.log(`aportación al nivel de C0 en la ventana: ${[...Dm].sort((x, y) => y.a0 - x.a0).slice(0, 6).map((x) => `${x.s} ${pp(x.a0, 1)}`).join(" · ")} … ${[...Dm].sort((x, y) => x.a0 - y.a0).slice(0, 6).map((x) => `${x.s} ${pp(x.a0, 1)}`).join(" · ")}`);
}
// correlación entre fases de la diferencia diaria en la ventana
{ const ds = PH.map((f, k) => { const a = base.a[k].r.nav, b = base.b[k].r.nav; const d = []; for (let i = TOC + 1; i <= TO; i++) d.push(Math.log(b[i] / b[i - 1]) - Math.log(a[i] / a[i - 1])); return d; });
  const cor = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; for (let i = 0; i < x.length; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return a / Math.sqrt(b * c); };
  let s = 0, n = 0; for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) { s += cor(ds[i], ds[j]); n++; }
  const dbar = ds[0].map((_, j) => mean(ds.map((d) => d[j]))); const t = mean(dbar) / (sdev(dbar) / Math.sqrt(dbar.length));
  console.log(`correlación media entre fases de la diferencia diaria en la ventana: ${(s / n).toFixed(3)} → n efectivo ≈ ${(10 / (1 + 9 * s / n)).toFixed(1)} · t diaria ingenua de la diferencia media ${t.toFixed(2)} (${dbar.length} sesiones) · error típico de la diferencia de la ventana ≈ ${pp(sdev(dbar) * Math.sqrt(dbar.length), 2)}`);
  // confirm extendido: 2022 → 24-dic
  const e = PH.map((f, k) => cagr(base.b[k].r.nav, SPLIT, TO) - cagr(base.a[k].r.nav, SPLIT, TO)); console.log(`confirmación extendida 2022 → 24-dic-2026: ventaja media ${pp(mean(e), 2)} · gana ${e.filter((x) => x > 0).length}/10 (hasta 1-sep: ${pp(mean(PH.map((f, k) => base.b[k].cf - base.a[k].cf)), 2)})`);
}
