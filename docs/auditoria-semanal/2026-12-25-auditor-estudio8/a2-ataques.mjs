// ATAQUES 3 (dial de concentración/riesgo), 4 (calendario), 5 (dejar fuera año/ticker/evento) + bootstrap
import { load, run, cagr, mdd, mean, sdev, vol, sharpe, rets, pc, pp, PH, C0, T8, rng } from "./aud-core.mjs";
const W = load();
const SPLIT = W.first("2022-01-01"), TOC = W.ix("2026-09-01"), E22 = W.first("2023-01-01") - 1, E25 = W.first("2026-01-01") - 1, I20a = W.first("2020-01-01"), I20b = W.first("2021-01-01") - 1;
const YRS = (TOC - SPLIT) / 252;
const sim = (cfg, from, extra = {}) => run(W, { from, cadence: 84, bps: 20, until: TOC, ...cfg, ...extra });
const q = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
const sec = (t) => console.log(`\n══════ ${t} ══════`);

// ───────── 3. DIAL ─────────
sec("3. DIAL DE CONCENTRACIÓN: topN con topes proporcionales [40/N, 200/N] · 10 fases · cadencia 84 · 20 pb");
const dial = (name, cfg) => {
  const R = PH.map((f) => { const r = sim(cfg, f), r50 = sim(cfg, f, { bps: 50 }); const n = r.nav;
    return { tr: cagr(n, f, SPLIT), cf: cagr(n, SPLIT, TOC), cf25: cagr(n, SPLIT, E25), full: cagr(n, f + 84, TOC), ddC: mdd(n, SPLIT, TOC), ddF: mdd(n, f, TOC), dd20: mdd(n, I20a, I20b, f), volC: vol(n, SPLIT, TOC), volF: vol(n, f + 84, TOC), r22: n[E22] / n[SPLIT] - 1, shC: sharpe(n, SPLIT, TOC), shF: sharpe(n, f + 84, TOC), cf50: cagr(r50.nav, SPLIT, TOC), nav: n }; });
  const m = (k) => mean(R.map((x) => x[k]));
  console.log(`${name.padEnd(16)} train ${pc(m("tr"))} | confirm ${pc(m("cf"))} (peor ${pc(Math.min(...R.map((x) => x.cf)))}; 50pb ${pc(m("cf50"))}; 22-25 ${pc(m("cf25"))}) | 10a ${pc(m("full"))} | caída confirm ${pc(m("ddC"))}/${pc(Math.max(...R.map((x) => x.ddC)))} · 10a peor ${pc(Math.max(...R.map((x) => x.ddF)))} · 2020 ${pc(m("dd20"))}/${pc(Math.max(...R.map((x) => x.dd20)))} | vol confirm ${pc(m("volC"))} 10a ${pc(m("volF"))} | 2022 ${pc(m("r22"))} | Sharpe c ${m("shC").toFixed(3)} 10a ${m("shF").toFixed(3)} | CAGR/caída c ${(m("cf") / m("ddC")).toFixed(2)} 10a ${(m("full") / mean(R.map((x) => x.ddF))).toFixed(2)} | CAGR/vol c ${(m("cf") / m("volC")).toFixed(2)}`);
  return R;
};
const DIAL = {};
for (const N of [5, 6, 7, 8, 9, 10, 12, 15]) DIAL[N] = dial(`N=${N} [${(40 / N).toFixed(1)},${(200 / N).toFixed(1)}]`, { N, lo: 40 / N, hi: 200 / N });
console.log("— descomposición (¿es N o son los topes?) —");
dial("N=10 [4,25]", { N: 10, lo: 4, hi: 25 });
dial("N=10 [4,100]", { N: 10, lo: 4, hi: 100 });
dial("N=8 [5,20]", { N: 8, lo: 5, hi: 20 });
dial("N=8 [4,20]FIX", { N: 8, lo: 4, hi: 20 });
dial("N=8 iguales", { N: 8, lo: 12.5, hi: 12.5 });
dial("N=10 iguales", { N: 10, lo: 10, hi: 10 });
dial("N=5 iguales", { N: 5, lo: 20, hi: 20 });

sec("3b. ¿T8 = C0 apalancado? regresión de retornos diarios T8 sobre C0 (confirmación y 10 años, por fase)");
for (const [nm, a, bFn] of [["confirm", () => SPLIT, () => TOC], ["10 años", (f) => f + 84, () => TOC]]) {
  const o = PH.map((f, k) => { const r8 = rets(DIAL[8][k].nav, a(f), bFn()), r0 = rets(DIAL[10][k].nav, a(f), bFn()); const m8 = mean(r8), m0 = mean(r0); let cv = 0, v0 = 0, v8 = 0; for (let i = 0; i < r8.length; i++) { cv += (r8[i] - m8) * (r0[i] - m0); v0 += (r0[i] - m0) ** 2; v8 += (r8[i] - m8) ** 2; } const beta = cv / v0, al = m8 - beta * m0; const res = r8.map((x, i) => x - al - beta * r0[i]); const t = al / (sdev(res) / Math.sqrt(res.length));
    const k2 = Math.sqrt(v8 / v0); let e = 1; for (const x of r0) e *= 1 + k2 * x; const lev = Math.pow(e, 252 / r0.length) - 1; let e8 = 1; for (const x of r8) e8 *= 1 + x; const c8 = Math.pow(e8, 252 / r8.length) - 1;
    return { beta, alpha: al * 252, t, corr: cv / Math.sqrt(v0 * v8), k2, lev, c8 }; });
  const m = (k) => mean(o.map((x) => x[k]));
  console.log(`${nm}: beta ${m("beta").toFixed(3)} · correlación ${m("corr").toFixed(4)} · alfa anual ${pp(m("alpha"), 2)} (t ingenua media ${m("t").toFixed(2)}; rango alfa [${pp(Math.min(...o.map((x) => x.alpha)))}, ${pp(Math.max(...o.map((x) => x.alpha)))}]) · vol T8/C0 ${m("k2").toFixed(3)} · C0 apalancado a la vol de T8: CAGR ${pc(m("lev"))} vs T8 ${pc(m("c8"))} → exceso de T8 sobre "C0 apalancado" ${pp(m("c8") - m("lev"), 2)} (gana ${o.filter((x) => x.c8 > x.lev).length}/10)`);
}

sec("3c. Rentabilidad a 84 sesiones por PUESTO del ranking m9 (todas las fechas cada 5 sesiones, sin stops)");
{
  const acc = { train: Array.from({ length: 15 }, () => []), confirm: Array.from({ length: 15 }, () => []) };
  for (let i = 260; i + 84 <= TOC; i += 5) {
    const c = []; for (let u = 0; u < W.U.length; u++) { const t = W.U[u]; if (t.m9[i] === t.m9[i] && t.px[i] === t.px[i]) c.push(u); }
    c.sort((x, y) => W.U[y].m9[i] - W.U[x].m9[i]);
    const per = i + 84 <= SPLIT ? "train" : i >= SPLIT ? "confirm" : null; if (!per) continue;
    for (let k = 0; k < 15; k++) { const t = W.U[c[k]]; acc[per][k].push(t.pf[i + 84] / t.pf[i] - 1); }
  }
  for (const per of ["train", "confirm"]) {
    console.log(`${per.padEnd(7)} media por puesto 1..15: ${acc[per].map((a) => (mean(a) * 100).toFixed(1)).join(" ")}  | n=${acc[per][0].length}`);
    console.log(`${"".padEnd(7)} mediana            : ${acc[per].map((a) => (q(a, 0.5) * 100).toFixed(1)).join(" ")}`);
    const g = (lo, hi) => mean(acc[per].slice(lo, hi).map(mean));
    console.log(`${"".padEnd(7)} media puestos 1-8 ${pc(g(0, 8))} · 9-10 ${pc(g(8, 10))} · 11-12 ${pc(g(10, 12))} · 13-15 ${pc(g(12, 15))}`);
  }
}

// ───────── 4. CALENDARIO ─────────
sec("4. CALENDARIO");
const adv = (from, extra = {}) => { const a = sim(C0, from, extra), b = sim(T8, from, extra); return { cf: cagr(b.nav, SPLIT, TOC) - cagr(a.nav, SPLIT, TOC), cf25: cagr(b.nav, SPLIT, E25) - cagr(a.nav, SPLIT, E25), tr: cagr(b.nav, from, SPLIT) - cagr(a.nav, from, SPLIT), dd: mdd(b.nav, SPLIT, TOC) - mdd(a.nav, SPLIT, TOC) }; };
const resume = (name, L) => { for (const k of ["cf", "cf25", "tr"]) { const v = L.map((x) => x[k]); console.log(`${name.padEnd(46)} ${k.padEnd(4)}: gana ${v.filter((x) => x > 0).length}/${v.length} · media ${pp(mean(v), 2)} · mediana ${pp(q(v, 0.5), 2)} · sd ${(sdev(v) * 100).toFixed(2)} · mín ${pp(Math.min(...v), 2)} · p10 ${pp(q(v, 0.1), 2)} · p25 ${pp(q(v, 0.25), 2)} · máx ${pp(Math.max(...v), 2)}`); } console.log(`${"".padEnd(46)} Δcaída confirm: media ${pp(mean(L.map((x) => x.dd)), 2)} · máx ${pp(Math.max(...L.map((x) => x.dd)), 2)}`); };
{ const L = []; for (let f = 260; f < 344; f++) L.push(adv(f)); resume("(a) LAS 84 fases posibles, cadencia 84", L);
  const neg = L.map((x, k) => [260 + k, x.cf]).filter((x) => x[1] <= 0.01); console.log(`     fases con ventaja confirm ≤ +1pp: ${neg.map((x) => `${x[0]}:${pp(x[1])}`).join(" ") || "ninguna"}`); }
const rnd = rng(20261225);
{ const L = []; for (let k = 0; k < 30; k++) L.push(adv(260 + Math.floor(rnd() * 161))); resume("(b) 30 arranques aleatorios [260,420], cad 84", L); }
{ const L = []; const used = []; for (let k = 0; k < 30; k++) { const f = 260 + Math.floor(rnd() * 161), c = 63 + Math.floor(rnd() * 43); used.push(c); L.push(adv(f, { cadence: c })); } resume("(c) 30 arranques + cadencia fija aleatoria 63-105", L); }
{ const L = []; for (let k = 0; k < 30; k++) { const f = 260 + Math.floor(rnd() * 161); const S = new Set(); let d = f; while (d <= TOC) { d += 63 + Math.floor(rnd() * 43); S.add(d); } L.push(adv(f, { isReview: (i) => S.has(i) })); } resume("(d) 30 arranques + intervalos IRREGULARES 63-105", L); }
{ console.log("(e) por cadencia (10 fases c/u): cadencia → ventaja confirm media (gana/10) · train media");
  const rows = []; for (let c = 42; c <= 126; c += 7) { const L = PH.map((f) => adv(f, { cadence: c })); rows.push(`${c}: ${pp(mean(L.map((x) => x.cf)))} (${L.filter((x) => x.cf > 0).length}) tr ${pp(mean(L.map((x) => x.tr)))}`); } console.log("    " + rows.join(" | ")); }

// ───────── 5. DEJAR FUERA ─────────
sec("5a. DEJAR FUERA POR AÑO (10 fases, cadencia 84): suma de la diferencia logarítmica diaria T8−C0");
const base0 = PH.map((f) => sim(C0, f, { selUntil: TOC, attr: { arr: new Float64Array(W.U.length), a: SPLIT, b: TOC } }));
const base8 = PH.map((f) => sim(T8, f, { attr: { arr: new Float64Array(W.U.length), a: SPLIT, b: TOC } }));
const dlog = (k, i) => Math.log(base8[k].nav[i] / base8[k].nav[i - 1]) - Math.log(base0[k].nav[i] / base0[k].nav[i - 1]);
for (const [per, y0, y1] of [["confirm", 2022, 2026], ["train", 2017, 2021]]) {
  for (let Y = y0; Y <= y1; Y++) {
    const res = PH.map((f, k) => { let inY = 0, out = 0, nOut = 0, nIn = 0; const a = per === "confirm" ? SPLIT : f + 84, b = per === "confirm" ? TOC : SPLIT; for (let i = a + 1; i <= b; i++) { const d = dlog(k, i); if (Number(W.cal[i].slice(0, 4)) === Y) { inY += d; nIn++; } else { out += d; nOut++; } } return { inY, loo: out / (nOut / 252), nIn }; });
    console.log(`${per} ${Y}: aportación del año ${pp(mean(res.map((x) => x.inY)), 2)} (log; positiva en ${res.filter((x) => x.inY > 0).length}/10 fases; ${res[0].nIn} sesiones) → ventaja anual SIN ese año ${pp(mean(res.map((x) => x.loo)), 2)} · positiva en ${res.filter((x) => x.loo > 0).length}/10 · peor fase ${pp(Math.min(...res.map((x) => x.loo)), 2)}`);
  }
}

sec("5b. DEJAR FUERA POR TICKER");
{ const cnt = new Map(); for (const r of base0) for (const [u, k] of r.picks) cnt.set(u, (cnt.get(u) ?? 0) + k);
  const top20 = [...cnt.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 20);
  const loo = (S) => { const L = PH.map((f) => adv(f, { skip: S })); return L; };
  const out = []; for (const [u, k] of top20) { const L = loo(new Set([u])); out.push({ s: W.U[u].sym, k, cf: mean(L.map((x) => x.cf)), win: L.filter((x) => x.cf > 0).length, min: Math.min(...L.map((x) => x.cf)), cf25: mean(L.map((x) => x.cf25)), tr: mean(L.map((x) => x.tr)) }); }
  console.log("20 más seleccionados por C0 (ventaja confirm media · gana/10 · peor fase · 22-25 · train):");
  for (const o of out) console.log(`   sin ${o.s.padEnd(11)} (${String(o.k).padStart(2)} sel) ${pp(o.cf, 2)} · ${o.win}/10 · ${pp(o.min, 2)} · ${pp(o.cf25, 2)} · ${pp(o.tr, 2)}`);
  console.log(`   → mínimo ${pp(Math.min(...out.map((o) => o.cf)), 2)} (${out.find((o) => o.cf === Math.min(...out.map((p) => p.cf))).s}) · ≥+1pp en ${out.filter((o) => o.cf >= 0.01).length}/20 · ≥+2pp en ${out.filter((o) => o.cf >= 0.02).length}/20`);
  // atribución de la DIFERENCIA por ticker
  const dif = new Float64Array(W.U.length); for (let k = 0; k < PH.length; k++) for (let u = 0; u < W.U.length; u++) dif[u] += (base8[k].attr_ ?? 0);
  const A8 = PH.map((f) => { const arr = new Float64Array(W.U.length); sim(T8, f, { attr: { arr, a: SPLIT, b: TOC } }); return arr; });
  const A0 = PH.map((f) => { const arr = new Float64Array(W.U.length); sim(C0, f, { attr: { arr, a: SPLIT, b: TOC } }); return arr; });
  const D = W.U.map((t, u) => ({ u, s: t.sym, d: mean(PH.map((_, k) => A8[k][u] - A0[k][u])), a8: mean(A8.map((a) => a[u])), a0: mean(A0.map((a) => a[u])) }));
  D.sort((x, y) => y.d - x.d);
  const totD = D.reduce((p, x) => p + x.d, 0);
  console.log(`Atribución aritmética de la diferencia en confirmación (suma de w·r diario, media de fases): total ${pp(totD, 1)} en ${YRS.toFixed(2)} años`);
  console.log(`   mayores contribuyentes a T8−C0: ${D.slice(0, 12).map((x) => `${x.s.replace(".US", "")} ${pp(x.d, 1)}`).join(" · ")}`);
  console.log(`   mayores detractores: ${D.slice(-8).reverse().map((x) => `${x.s.replace(".US", "")} ${pp(x.d, 1)}`).join(" · ")}`);
  console.log(`   los 3 primeros suman ${pp(D.slice(0, 3).reduce((p, x) => p + x.d, 0), 1)} · los 5 primeros ${pp(D.slice(0, 5).reduce((p, x) => p + x.d, 0), 1)} · positivos ${D.filter((x) => x.d > 1e-9).length} tickers / negativos ${D.filter((x) => x.d < -1e-9).length}`);
  console.log(`   mayores contribuyentes al nivel de C0: ${[...D].sort((x, y) => y.a0 - x.a0).slice(0, 8).map((x) => `${x.s.replace(".US", "")} ${pp(x.a0, 0)}`).join(" · ")}`);
  for (const n of [1, 2, 3, 5, 8, 10]) { const S = new Set(D.slice(0, n).map((x) => x.u)); const L = loo(S); console.log(`   SIN los ${n} mayores contribuyentes a la diferencia (${D.slice(0, n).map((x) => x.s.replace(".US", "")).join(",")}): ventaja confirm ${pp(mean(L.map((x) => x.cf)), 2)} · gana ${L.filter((x) => x.cf > 0).length}/10 · peor ${pp(Math.min(...L.map((x) => x.cf)), 2)} · 22-25 ${pp(mean(L.map((x) => x.cf25)), 2)} · train ${pp(mean(L.map((x) => x.tr)), 2)}`); }
  for (const x of D.slice(0, 6)) { const L = loo(new Set([x.u])); console.log(`   sin ${x.s.padEnd(10)} solo: ${pp(mean(L.map((y) => y.cf)), 2)} · ${L.filter((y) => y.cf > 0).length}/10 · peor ${pp(Math.min(...L.map((y) => y.cf)), 2)}`); }
}

sec("5c. DEJAR FUERA POR EVENTO (días)");
{ const per = PH.map((_, k) => { const d = []; for (let i = SPLIT + 1; i <= TOC; i++) d.push(dlog(k, i)); return d; });
  for (const n of [0, 3, 5, 10, 20, 40]) { const r = per.map((d) => { const s = [...d].sort((a, b) => b - a); return (d.reduce((p, x) => p + x, 0) - s.slice(0, n).reduce((p, x) => p + x, 0)) / YRS; }); console.log(`   sin los ${String(n).padStart(2)} mejores días de la diferencia (por fase): media anual ${pp(mean(r), 2)} · positiva en ${r.filter((x) => x > 0).length}/10 · peor fase ${pp(Math.min(...r), 2)}`); }
  for (const n of [5, 10, 20]) { const r = per.map((d) => { const s = [...d].sort((a, b) => b - a); return (d.reduce((p, x) => p + x, 0) - s.slice(0, n).reduce((p, x) => p + x, 0) - s.slice(-n).reduce((p, x) => p + x, 0)) / YRS; }); console.log(`   recortando ${n} mejores Y ${n} peores: media anual ${pp(mean(r), 2)} · positiva en ${r.filter((x) => x > 0).length}/10`); }
  const dbar = per[0].map((_, j) => mean(per.map((d) => d[j])));
  const idx = dbar.map((v, j) => [j, v]).sort((a, b) => b[1] - a[1]);
  console.log(`   10 mejores días (media de fases): ${idx.slice(0, 10).map(([j, v]) => `${W.cal[SPLIT + 1 + j]} ${pp(v, 2)}`).join(" · ")}`);
  console.log(`   10 peores días: ${idx.slice(-10).reverse().map(([j, v]) => `${W.cal[SPLIT + 1 + j]} ${pp(v, 2)}`).join(" · ")}`);
  const tot = dbar.reduce((p, x) => p + x, 0); console.log(`   total medio ${pp(tot, 1)} (log, ${YRS.toFixed(2)} años) · días positivos ${dbar.filter((x) => x > 0).length}/${dbar.length} · mediana diaria ${(q(dbar, 0.5) * 1e4).toFixed(2)} pb · sin los 10 mejores días COMUNES ${pp((tot - idx.slice(0, 10).reduce((p, x) => p + x[1], 0)) / YRS, 2)}/año · sin los 20 ${pp((tot - idx.slice(0, 20).reduce((p, x) => p + x[1], 0)) / YRS, 2)}/año`);
  // correlación entre fases de la diferencia diaria y n efectivo
  let sc = 0, nc = 0; const cor = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; for (let i = 0; i < x.length; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return a / Math.sqrt(b * c); };
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) { sc += cor(per[i], per[j]); nc++; }
  const rho = sc / nc; console.log(`   correlación media entre fases de la diferencia diaria: ${rho.toFixed(3)} → n efectivo ≈ ${(10 / (1 + 9 * rho)).toFixed(1)} de 10`);
  // bootstrap por bloques de la diferencia media (confirm) y de train+confirm
  const boot = (series, B = 4000, L = 21) => { const r = rng(7); const n = series.length; const outs = []; for (let b = 0; b < B; b++) { let s = 0, c = 0; while (c < n) { const st = Math.floor(r() * n); for (let j = 0; j < L && c < n; j++, c++) s += series[(st + j) % n]; } outs.push(s / (n / 252)); } outs.sort((a, b) => a - b); return { lo: outs[Math.floor(0.025 * B)], lo5: outs[Math.floor(0.05 * B)], med: outs[Math.floor(0.5 * B)], hi: outs[Math.floor(0.975 * B)], pneg: outs.filter((x) => x <= 0).length / B }; };
  for (const L of [21, 63]) { const b = boot(dbar, 4000, L); console.log(`   bootstrap por bloques de ${L} sesiones (confirm, diferencia media de fases): mediana ${pp(b.med, 2)}/año · IC95 [${pp(b.lo, 2)}, ${pp(b.hi, 2)}] · P(≤0) = ${(b.pneg * 100).toFixed(1)}%`); }
  const full = []; for (let i = 350 + 84 + 1; i <= TOC; i++) full.push(mean(PH.map((_, k) => dlog(k, i))));
  for (const L of [21, 63]) { const b = boot(full, 4000, L); console.log(`   bootstrap bloques ${L} (2018→2026 completo): mediana ${pp(b.med, 2)}/año · IC95 [${pp(b.lo, 2)}, ${pp(b.hi, 2)}] · P(≤0) = ${(b.pneg * 100).toFixed(1)}%`); }
}
