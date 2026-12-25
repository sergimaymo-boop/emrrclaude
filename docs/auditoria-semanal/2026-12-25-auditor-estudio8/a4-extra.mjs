// EXTRA: significación del "alfa" (no del apalancamiento), retraso en 63/105, detalles de la ventana nueva, intradía, proxy de sesgo de pertenencia
import fs from "node:fs";
import { load, run, cagr, mdd, mean, sdev, rets, pc, pp, PH, C0, T8, rng } from "./aud-core.mjs";
const REPO = "/Users/sergimaymo/Desktop/Claude Emrr";
const W = load(`${REPO}/data/universe-10y.json`);
const SPLIT = W.first("2022-01-01"), TOC = W.ix("2026-09-01"), E25 = W.first("2026-01-01") - 1;
const sim = (Wx, cfg, from, extra = {}) => run(Wx, { from, cadence: 84, bps: 20, until: TOC, ...cfg, ...extra });
const sec = (t) => console.log(`\n══════ ${t} ══════`);

sec("A. ¿Hay algo más que apalancamiento? bootstrap por bloques (21 sesiones) sobre la media de fases");
{ const n0 = PH.map((f) => sim(W, C0, f).nav), n8 = PH.map((f) => sim(W, T8, f).nav);
  for (const [nm, a] of [["confirm 2022→sep-26", SPLIT], ["2018-05→sep-26", 350 + 84]]) {
    const r0 = [], r8 = []; for (let i = a + 1; i <= TOC; i++) { r0.push(mean(n0.map((n) => n[i] / n[i - 1] - 1))); r8.push(mean(n8.map((n) => n[i] / n[i - 1] - 1))); }
    const n = r0.length; const stat = (x0, x8) => { const m0 = mean(x0), m8 = mean(x8); let cv = 0, v0 = 0, v8 = 0; for (let i = 0; i < x0.length; i++) { cv += (x8[i] - m8) * (x0[i] - m0); v0 += (x0[i] - m0) ** 2; v8 += (x8[i] - m8) ** 2; } const beta = cv / v0, k = Math.sqrt(v8 / v0); let g0 = 0, g8 = 0, gl = 0; for (let i = 0; i < x0.length; i++) { g0 += Math.log(1 + x0[i]); g8 += Math.log(1 + x8[i]); gl += Math.log(1 + k * x0[i]); } const y = x0.length / 252; return { beta, alpha: (m8 - beta * m0) * 252, dSharpe: (m8 / Math.sqrt(v8) - m0 / Math.sqrt(v0)) * Math.sqrt(252 * (x0.length - 1)) / Math.sqrt(1), dlog: (g8 - g0) / y, exLev: (g8 - gl) / y, sh0: m0 / Math.sqrt(v0 / (x0.length - 1)) * Math.sqrt(252), sh8: m8 / Math.sqrt(v8 / (x0.length - 1)) * Math.sqrt(252) }; };
    const s = stat(r0, r8); const r = rng(11), B = 4000, L = 21; const acc = { alpha: [], dS: [], dlog: [], exLev: [] };
    for (let b = 0; b < B; b++) { const x0 = [], x8 = []; while (x0.length < n) { const st = Math.floor(r() * n); for (let j = 0; j < L && x0.length < n; j++) { x0.push(r0[(st + j) % n]); x8.push(r8[(st + j) % n]); } } const t = stat(x0, x8); acc.alpha.push(t.alpha); acc.dS.push(t.sh8 - t.sh0); acc.dlog.push(t.dlog); acc.exLev.push(t.exLev); }
    const ci = (v) => { const z = [...v].sort((p, q) => p - q); return `IC95 [${(z[Math.floor(0.025 * B)] * 100).toFixed(2)}, ${(z[Math.floor(0.975 * B)] * 100).toFixed(2)}] · P(≤0) ${(100 * z.filter((x) => x <= 0).length / B).toFixed(1)}%`; };
    console.log(`${nm}: beta ${s.beta.toFixed(3)} · Sharpe C0 ${s.sh0.toFixed(3)} vs T8 ${s.sh8.toFixed(3)}`);
    console.log(`   diferencia bruta (log/año) ${pp(s.dlog, 2)} · ${ci(acc.dlog)}`);
    console.log(`   alfa (T8 − beta·C0) anual ${pp(s.alpha, 2)} · ${ci(acc.alpha)}`);
    console.log(`   exceso sobre "C0 apalancado a igual volatilidad" (log/año) ${pp(s.exLev, 2)} · ${ci(acc.exLev)}`);
    const zs = [...acc.dS].sort((p, q) => p - q); console.log(`   ΔSharpe ${(s.sh8 - s.sh0).toFixed(3)} · IC95 [${zs[Math.floor(0.025 * B)].toFixed(3)}, ${zs[Math.floor(0.975 * B)].toFixed(3)}] · P(≤0) ${(100 * zs.filter((x) => x <= 0).length / B).toFixed(1)}%`);
  } }

sec("B. RETRASO de 1 día por cadencia y coste (gates G1/G4 re-evaluados)");
for (const bps of [20, 50]) for (const cad of [63, 84, 105]) {
  const L = PH.map((f) => { const a = sim(W, C0, f, { cadence: cad, lag: 1, bps }), b = sim(W, T8, f, { cadence: cad, lag: 1, bps }); return { cf: cagr(b.nav, SPLIT, TOC) - cagr(a.nav, SPLIT, TOC), cf25: cagr(b.nav, SPLIT, E25) - cagr(a.nav, SPLIT, E25), tr: cagr(b.nav, f, SPLIT) - cagr(a.nav, f, SPLIT), dd: mdd(b.nav, SPLIT, TOC) - mdd(a.nav, SPLIT, TOC) }; });
  console.log(`${bps} pb · cad ${String(cad).padStart(3)} · retraso 1: ventaja confirm ${pp(mean(L.map((x) => x.cf)), 2)} gana ${L.filter((x) => x.cf > 0).length}/10 (peor ${pp(Math.min(...L.map((x) => x.cf)))}) · 2022-25 ${pp(mean(L.map((x) => x.cf25)), 2)} gana ${L.filter((x) => x.cf25 > 0).length}/10 · train ${pp(mean(L.map((x) => x.tr)), 2)} (≥−2 en ${L.filter((x) => x.tr >= -0.02).length}/10) · Δcaída ${pp(mean(L.map((x) => x.dd)), 2)}`);
}
{ const L = []; for (let f = 260; f < 344; f++) { const a = sim(W, C0, f, { lag: 1 }), b = sim(W, T8, f, { lag: 1 }); L.push(cagr(b.nav, SPLIT, TOC) - cagr(a.nav, SPLIT, TOC)); } console.log(`84 fases · cad 84 · retraso 1: ventaja confirm media ${pp(mean(L), 2)} · gana ${L.filter((x) => x > 0).length}/84 · mín ${pp(Math.min(...L), 2)} · sd ${(sdev(L) * 100).toFixed(2)}`); }

sec("C. VENTANA NUEVA: detalles");
{ const X = load(`${REPO}/data/universe-10y-ext-2026-12-24.json`); const TO = X.D - 1; const mapA = new Map(W.U.map((t) => [t.sym, t]));
  const aph = X.U.find((t) => t.sym === "APH.US"), aphA = mapA.get("APH.US"); const dif = []; for (let k = 0; k <= TOC; k++) if (aph.px[k] !== aphA.px[k] && !(aph.px[k] !== aph.px[k] && aphA.px[k] !== aphA.px[k])) dif.push(`${X.cal[k]} canon ${aphA.px[k].toFixed(2)} → ext ${aph.px[k].toFixed(2)}`);
  console.log(`APH.US difiere en el tramo canónico: ${dif.join(" | ")}`);
  const none = X.U.filter((t) => { for (let k = TOC + 1; k <= TO; k++) if (t.px[k] === t.px[k]) return false; return true; }).map((t) => t.sym);
  console.log(`tickers sin barras nuevas: ${none.join(", ")}`);
  const few = X.U.filter((t) => { let n = 0; for (let k = TOC + 1; k <= TO; k++) if (t.px[k] === t.px[k]) n++; return n > 0 && n < (TO - TOC) * 0.9; }).map((t) => t.sym); console.log(`tickers con <90% de barras nuevas: ${few.join(", ")}`);
  const iM = X.U.findIndex((t) => t.sym === "MRNA.US");
  console.log(`MRNA en la ventana: ${pp(X.U[iM].pf[TO] / X.U[iM].pf[TOC] - 1)} · máx subida diaria ${pp(Math.max(...Array.from({ length: TO - TOC }, (_, j) => X.U[iM].pf[TOC + 1 + j] / X.U[iM].pf[TOC + j] - 1)))}`);
  const w = (cfg, f, extra = {}) => { const r = run(X, { from: f, cadence: 84, bps: 20, ...cfg, ...extra }); return r.nav[TO] / r.nav[TOC] - 1; };
  // peso de MRNA a 1-sep en cada fase
  const wM = (cfg, f) => { const r = run(X, { from: f, cadence: 84, bps: 20, ...cfg, until: TOC }); const tot = r.book.reduce((p, h) => p + h.val, 0); const h = r.book.find((x) => x.u === iM); return h ? h.val / tot : 0; };
  console.log(`peso de MRNA a 1-sep-2026 por fase: C0 ${PH.map((f) => (wM(C0, f) * 100).toFixed(0)).join("/")} % · T8 ${PH.map((f) => (wM(T8, f) * 100).toFixed(0)).join("/")} %`);
  for (const [nm, S] of [["sin MRNA en el universo", new Set([iM])]]) { const d = PH.map((f) => w(T8, f, { skip: S }) - w(C0, f, { skip: S })); const d84 = Array.from({ length: 84 }, (_, k) => w(T8, 260 + k, { skip: S }) - w(C0, 260 + k, { skip: S })); console.log(`${nm}: diferencia en la ventana 10 fases ${pp(mean(d), 2)} (T8 mejor en ${d.filter((x) => x > 0).length}/10) · 84 fases ${pp(mean(d84), 2)} (${d84.filter((x) => x > 0).length}/84)`); }
  // potencia del gate G9: distribución de la diferencia en TODAS las ventanas históricas de 80 sesiones
  const n0 = PH.map((f) => sim(W, C0, f).nav), n8 = PH.map((f) => sim(W, T8, f).nav); const ds = [];
  for (let s = 350 + 84; s + 80 <= TOC; s += 5) ds.push(mean(PH.map((_, k) => n8[k][s + 80] / n8[k][s] - n0[k][s + 80] / n0[k][s])));
  const z = [...ds].sort((p, q) => p - q); console.log(`histórico: diferencia T8−C0 en ventanas de 80 sesiones (media de fases, ${ds.length} ventanas solapadas): media ${pp(mean(ds), 2)} · sd ${(sdev(ds) * 100).toFixed(2)}pp · p5 ${pp(z[Math.floor(0.05 * z.length)], 2)} · mín ${pp(z[0], 2)} · ventanas con diferencia < −2pp: ${(100 * ds.filter((x) => x < -0.02).length / ds.length).toFixed(1)}% · < 0: ${(100 * ds.filter((x) => x < 0).length / ds.length).toFixed(1)}% · ≥ +1,09pp: ${(100 * ds.filter((x) => x >= 0.0109).length / ds.length).toFixed(1)}%`);
}

sec("D. INTRADÍA (G8): qué simulador usa y cifras guardadas");
{ const src = fs.readFileSync(`${REPO}/scripts/rally-top8-intradia.mjs`, "utf8");
  console.log(`usa simulate() del lib como referencia: ${/simulate\(T, D/.test(src)} · menciona 'deriva'/'drift': ${/deriva|drift/i.test(src)} · coste por 'turn': ${/turn \/ Math.max\(topN|turn\s*\//.test(src)}`);
  for (const f of ["rally-estudio8-intradia.json", "rally-estudio8-intradia-50bp.json"]) { const j = JSON.parse(fs.readFileSync(`${REPO}/backtests/${f}`, "utf8")); for (const [m, o] of Object.entries(j.modes)) { const ks = Object.keys(o.ensemble); const c = o.ensemble[ks[0]], t = o.ensemble[ks[ks.length - 1]]; const e = t.map((x, k) => x.confirm.cagr - c[k].confirm.cagr), et = t.map((x, k) => x.train.cagr - c[k].train.cagr); console.log(`   ${f} · ${m} · ${ks.join(" vs ")}: C0 confirm ${pc(mean(c.map((x) => x.confirm.cagr)))} T8 ${pc(mean(t.map((x) => x.confirm.cagr)))} · ventaja ${pp(mean(e), 2)} gana ${e.filter((x) => x > 0).length}/10 · train ${pp(mean(et), 2)} · caída confirm ${pc(mean(c.map((x) => x.confirm.mdd)))} vs ${pc(mean(t.map((x) => x.confirm.mdd)))}`); } }
}

sec("E. PROXY del sesgo de pertenencia: solo EE. UU. y filtro de liquidez CONOCIDA EN CADA FECHA (volumen en $ de 63 sesiones)");
{ const raw = JSON.parse(fs.readFileSync(`${REPO}/data/universe-10y.json`, "utf8")).series; const pos = new Map(W.cal.map((d, i) => [d, i]));
  const us = W.U.filter((t) => t.sym.endsWith(".US")); console.log(`tickers EE. UU.: ${us.length} de ${W.U.length}`);
  const dv = us.map((t) => { const bars = raw[t.sym].bars; const out = new Float64Array(W.D).fill(NaN); let s = 0; const q = []; for (let i = 0; i < bars.length; i++) { const x = (bars[i].c ?? 0) * (bars[i].v ?? 0); q.push(x); s += x; if (q.length > 63) s -= q[q.length - 64]; const k = pos.get(bars[i].d); if (k !== undefined && i >= 62) out[k] = s / 63; } return out; });
  const mk = (frac) => { const elig = us.map(() => new Uint8Array(W.D)); for (let k = 0; k < W.D; k++) { const v = []; for (let u = 0; u < us.length; u++) if (dv[u][k] === dv[u][k]) v.push(dv[u][k]); if (!v.length) continue; v.sort((a, b) => b - a); const thr = v[Math.min(v.length - 1, Math.floor(frac * v.length))]; for (let u = 0; u < us.length; u++) if (dv[u][k] >= thr) elig[u][k] = 1; } return { ...W, U: us.map((t, u) => ({ ...t, m9: Float64Array.from(t.m9, (x, k) => (elig[u][k] ? x : NaN)) })) }; };
  const rep = (nm, Wx) => { const L = PH.map((f) => { const a = sim(Wx, C0, f), b = sim(Wx, T8, f); return { c0: cagr(a.nav, SPLIT, TOC), t8: cagr(b.nav, SPLIT, TOC), cf: cagr(b.nav, SPLIT, TOC) - cagr(a.nav, SPLIT, TOC), cf25: cagr(b.nav, SPLIT, E25) - cagr(a.nav, SPLIT, E25), tr: cagr(b.nav, f, SPLIT) - cagr(a.nav, f, SPLIT), tr0: cagr(a.nav, f, SPLIT) }; }); console.log(`${nm.padEnd(44)} C0 train ${pc(mean(L.map((x) => x.tr0)))} confirm ${pc(mean(L.map((x) => x.c0)))} · T8 confirm ${pc(mean(L.map((x) => x.t8)))} ‖ ventaja confirm ${pp(mean(L.map((x) => x.cf)), 2)} gana ${L.filter((x) => x.cf > 0).length}/10 (peor ${pp(Math.min(...L.map((x) => x.cf)))}) · 2022-25 ${pp(mean(L.map((x) => x.cf25)), 2)} (${L.filter((x) => x.cf25 > 0).length}/10) · train ${pp(mean(L.map((x) => x.tr)), 2)} (${L.filter((x) => x.tr > 0).length}/10)`); };
  rep("universo completo (referencia)", W);
  rep("solo EE. UU.", { ...W, U: us });
  rep("solo Europa", { ...W, U: W.U.filter((t) => !t.sym.endsWith(".US")) });
  rep("EE. UU. · 50% más negociado en la fecha", mk(0.5));
  rep("EE. UU. · 33% más negociado en la fecha", mk(0.33));
  rep("EE. UU. · 25% más negociado en la fecha", mk(0.25));
  // listados desde el inicio del dataset (sin salidas a bolsa posteriores)
  const old = W.U.filter((t) => t.px[0] === t.px[0] || t.px[1] === t.px[1] || t.px[2] === t.px[2]); rep(`solo valores con historia desde ago-2016 (${old.length})`, { ...W, U: old });
}
