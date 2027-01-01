/**
 * ESTUDIO 8b — RALLY LEADERS · top-8 [5,25] frente a C0: LOS GATES NUEVOS DEL AUDITOR
 * (auditoría semanal del viernes 1-ene-2027; segunda y última semana del candidato)
 * =====================================================================================
 * ⛔ PRE-REGISTRO: esta cabecera se commitea y se sube ANTES de ejecutar. Los resultados van en
 * un commit posterior.
 *
 * HONESTIDAD SOBRE EL PRE-REGISTRO (lección del estudio 7): este pre-registro es FORMAL, NO
 * CIEGO. La auditoría adversarial del 25-dic (acta §C6, scripts en
 * docs/auditoria-semanal/2026-12-25-auditor-estudio8/) ya midió sobre estos mismos datos casi
 * todo lo que aquí se exige y sus cifras están publicadas. Por eso los umbrales NO se eligen
 * hoy: son el estándar de la casa (§10c: «mejora material ≥ 2 pp», mayoría de 7 de 10 fases) y
 * lo que quedó escrito el 25-dic en backtests/liga-semanal.json («≥ +1 pp y 7/10», «misma
 * volatilidad», «sin los listados después de 2016», «84 fases con un día de retraso»,
 * «intradía con contabilidad de cartera real», «justificar N=8»). Lo que este script aporta es
 * la adjudicación con una regla fija y una sola salida reproducible.
 *
 * QUÉ SE DECIDE: T8 ganó G1-G9 el 25-dic (semana 1). Repetir G1-G9 es determinista y no cuenta.
 * Solo se implementa si pasa los SEIS gates de abajo. Si falla alguno, se CIERRA como lo que
 * dijo el auditor que parecía: un dial de concentración (menos valores = más rentabilidad y más
 * riesgo), es decir, una decisión de apetito de riesgo y no una mejora. No se vuelve a abrir
 * sin al menos un año de datos nuevos.
 *
 * SIMULADOR: el núcleo INDEPENDIENTE del auditor (aud-core.mjs): contabilidad por VALOR de
 * cada posición (cartera real, pesos a la deriva), costes sobre lo operado, stops H4 y
 * sustitución 70/30 como producción. C0 = top-10 [4,20]; T8 = top-8 [5,25]. Cadencia 84,
 * ensemble de 10 fases (260…350), train = fase → 2021, confirmación = 2022 → 1-sep-2026,
 * canon reparado (data/universe-10y.json).
 *
 * GATES (ventaja = T8 − C0 en CAGR; «fases» = nº de fases con ventaja positiva):
 *   N1 MISMA VOLATILIDAD. Frente a C0 escalada cada día por k = σ(T8)/σ(C0) del propio tramo
 *      (sin coste de financiación, lo que favorece a C0): ventaja media ≥ +2,0 pp y ≥ 7/10
 *      fases, en confirmación Y en train sin el año 2020. A 20 y 50 pb.
 *   N2 SIN LOS 5 QUE MÁS APORTAN. Se ordenan los valores por su aportación a la diferencia en
 *      confirmación (suma de las 10 fases). Quitando del universo los 5 primeros: ventaja media
 *      ≥ +1,0 pp y ≥ 7/10 fases. A 20 y 50 pb.
 *   N3 SIN LOS LISTADOS DESPUÉS DE 2016 (primera barra posterior al 12-ago-2016; están en el
 *      universo porque triunfaron): ventaja en confirmación ≥ +2,0 pp y ≥ 7/10; y en 2022-2025
 *      ≥ +1,0 pp y ≥ 7/10. A 20 y 50 pb.
 *   N4 84 FASES CON UN DÍA DE RETRASO (señal con el cierre de un día, operación al cierre
 *      siguiente; fases 260…343): ventaja media ≥ +2,0 pp y positiva en ≥ 68 de 84. A 20 pb.
 *   N5 INTRADÍA CON CONTABILIDAD DE CARTERA REAL (stop sobre máximos/mínimos del día, relleno
 *      pesimista): ventaja media ≥ +2,0 pp y ≥ 7/10 fases. A 20 y 50 pb.
 *   N6 POR QUÉ 8. Con topes proporcionales [40/N, 200/N] para N ∈ {5,6,7,8,9,10,12}, se mide en
 *      TRAIN la ventaja de cada N frente a C0 a igual volatilidad. El 8 debe (a) ganar a C0 por
 *      ≥ +2,0 pp y (b) ser el mejor o quedar a ≤ 0,5 pp del mejor. Si otro N gana con claridad
 *      o la ventaja no existe a igual riesgo, el 8 es arbitrario. A 20 pb.
 *   VEREDICTO: los seis → T8 queda aprobado para implementarse (con auditoría adversarial ya
 *   hecha el 25-dic). Cualquier fallo → CERRADO como decisión de apetito de riesgo.
 *
 * VENTANA NUEVA (2-sep → 31-dic-2026, dataset extendido): descriptiva, NO vota.
 *
 * Uso:  node scripts/rally-estudio8b-top8-gates-nuevos.mjs
 *       (con el dataset extendido: desde un directorio temporal donde data/universe-10y.json
 *        enlaza al extendido y backtests/ al del repo)
 * Salida: backtests/rally-estudio8b-top8-gates[-ext].json
 */
import fs from "node:fs";
import { load, run, cagr, mdd, rets, mean, sdev, pc, pp, PH, C0, T8 } from "../docs/auditoria-semanal/2026-12-25-auditor-estudio8/aud-core.mjs";

const W = load("data/universe-10y.json");
const SPLIT = W.first("2022-01-01"), TOC = W.ix("2026-09-01"), E25 = W.first("2026-01-01") - 1;
const I20a = W.first("2020-01-01"), I20b = W.first("2021-01-01") - 1;
const EXT = TOC < W.D - 1;
const OUT = `backtests/rally-estudio8b-top8-gates${EXT ? "-ext" : ""}.json`;
const ok = (b) => (b ? "PASA " : "FALLA");
const sim = (cfg, from, bps, extra = {}) => run(W, { from, cadence: 84, bps, until: W.D - 1, ...cfg, ...extra });
const cagrDe = (r) => Math.pow(r.reduce((e, v) => e * (1 + v), 1), 252 / r.length) - 1;
/** Retornos diarios de (a,b] que cumplen el filtro de índice. */
const retsSi = (nav, a, b, filtro) => { const r = []; for (let i = a + 1; i <= b; i++) if (filtro(i)) r.push(nav[i] / nav[i - 1] - 1); return r; };
/** Ventaja de X sobre R escalada a la volatilidad de X en el tramo. */
function ventajaMismaVol(navX, navR, a, b, filtro = () => true) {
  const x = retsSi(navX, a, b, filtro), y = retsSi(navR, a, b, filtro);
  const k = sdev(x) / sdev(y);
  return { ventaja: cagrDe(x) - cagrDe(y.map((v) => v * k)), k };
}
const resumenVentaja = (L) => ({ media: mean(L), fases: L.filter((v) => v > 0).length, de: L.length, peor: Math.min(...L) });
const txt = (r) => `${pp(r.media, 2)} · ${r.fases}/${r.de} fases · peor ${pp(r.peor, 1)}`;
const sin2020 = (i) => i < I20a || i > I20b;   // el retorno del día i no pertenece al año natural 2020

console.log(`\nESTUDIO 8b · Rally Leaders · top-8 [5,25] vs C0 · dataset ${W.cal[0]} → ${W.cal[W.D - 1]}${EXT ? ` (extendido; los gates se miden hasta ${W.cal[TOC]})` : ""}\n`);
const out = { ranAt: new Date().toISOString(), dataset: { from: W.cal[0], to: W.cal[W.D - 1], finGates: W.cal[TOC] }, gates: {} };

// ── base: las dos estrategias en las 10 fases, a 20 y 50 pb ──────────────────
const base = {};
for (const bps of [20, 50]) {
  base[bps] = PH.map((f) => ({ f, c0: sim(C0, f, bps), t8: sim(T8, f, bps) }));
  const c0 = base[bps].map((x) => cagr(x.c0.nav, SPLIT, TOC)), t8 = base[bps].map((x) => cagr(x.t8.nav, SPLIT, TOC));
  const tr0 = base[bps].map((x) => cagr(x.c0.nav, x.f, SPLIT)), tr8 = base[bps].map((x) => cagr(x.t8.nav, x.f, SPLIT));
  console.log(`BASE ${bps} pb · confirmación: C0 ${pc(mean(c0))} · T8 ${pc(mean(t8))} · ventaja ${txt(resumenVentaja(t8.map((v, k) => v - c0[k])))} ‖ train: C0 ${pc(mean(tr0))} · T8 ${pc(mean(tr8))} · ventaja ${txt(resumenVentaja(tr8.map((v, k) => v - tr0[k])))}`);
  console.log(`          caída pico-valle en confirmación (peor fase): C0 ${pc(Math.max(...base[bps].map((x) => mdd(x.c0.nav, SPLIT, TOC, x.f))))} · T8 ${pc(Math.max(...base[bps].map((x) => mdd(x.t8.nav, SPLIT, TOC, x.f))))} · volatilidad anual en confirmación: C0 ${pc(mean(base[bps].map((x) => sdev(rets(x.c0.nav, SPLIT, TOC)) * Math.sqrt(252))))} · T8 ${pc(mean(base[bps].map((x) => sdev(rets(x.t8.nav, SPLIT, TOC)) * Math.sqrt(252))))}`);
  out[`base${bps}`] = { confirmC0: mean(c0), confirmT8: mean(t8), trainC0: mean(tr0), trainT8: mean(tr8) };
}

// ── N1 misma volatilidad ─────────────────────────────────────────────────────
{
  const g = { pasa: true };
  for (const bps of [20, 50]) {
    const cf = resumenVentaja(base[bps].map((x) => ventajaMismaVol(x.t8.nav, x.c0.nav, SPLIT, TOC).ventaja));
    const tr = resumenVentaja(base[bps].map((x) => ventajaMismaVol(x.t8.nav, x.c0.nav, x.f, SPLIT, sin2020).ventaja));
    const k = mean(base[bps].map((x) => ventajaMismaVol(x.t8.nav, x.c0.nav, SPLIT, TOC).k));
    const p = cf.media >= 0.02 && cf.fases >= 7 && tr.media >= 0.02 && tr.fases >= 7;
    g[bps] = { confirm: cf, trainSin2020: tr, k, pasa: p }; g.pasa = g.pasa && p;
    console.log(`N1 misma volatilidad · ${bps} pb: confirmación ${txt(cf)} (k=${k.toFixed(3)}) · train sin 2020 ${txt(tr)} → ${ok(p)} (se exige +2,0 pp y 7/10 en las dos)`);
  }
  out.gates.N1 = g;
}

// ── N2 sin los 5 que más aportan a la diferencia ─────────────────────────────
{
  const dif = new Float64Array(W.U.length);
  for (const f of PH) {
    const a8 = new Float64Array(W.U.length), a0 = new Float64Array(W.U.length);
    sim(T8, f, 20, { attr: { arr: a8, a: SPLIT, b: TOC } }); sim(C0, f, 20, { attr: { arr: a0, a: SPLIT, b: TOC } });
    for (let u = 0; u < dif.length; u++) dif[u] += (a8[u] - a0[u]) / PH.length;
  }
  const orden = [...dif.keys()].sort((x, y) => dif[y] - dif[x]);
  const top5 = orden.slice(0, 5), totalPos = [...dif].filter((v) => v > 0).reduce((s, v) => s + v, 0), neto = [...dif].reduce((s, v) => s + v, 0);
  console.log(`N2 los 5 que más aportan a la diferencia en confirmación: ${top5.map((u) => `${W.U[u].sym.replace(".US", "")} (${pp(dif[u], 1)})`).join(" · ")} — suman ${pp(top5.reduce((s, u) => s + dif[u], 0), 1)} de una diferencia neta de ${pp(neto, 1)} (aportaciones aritméticas acumuladas, media de fases)`);
  const g = { top5: top5.map((u) => ({ sym: W.U[u].sym, aporte: dif[u] })), netoAritmetico: neto, positivoTotal: totalPos, pasa: true };
  const skip = new Set(top5);
  for (const bps of [20, 50]) {
    const v = resumenVentaja(PH.map((f) => cagr(sim(T8, f, bps, { skip }).nav, SPLIT, TOC) - cagr(sim(C0, f, bps, { skip }).nav, SPLIT, TOC)));
    const p = v.media >= 0.01 && v.fases >= 7;
    g[bps] = { ...v, pasa: p }; g.pasa = g.pasa && p;
    console.log(`N2 sin esos 5 · ${bps} pb: ventaja en confirmación ${txt(v)} → ${ok(p)} (se exige +1,0 pp y 7/10)`);
  }
  out.gates.N2 = g;
}

// ── N3 sin los listados después de 2016 ──────────────────────────────────────
{
  const tarde = new Set(W.U.map((t, u) => (t.firstDate > "2016-08-12" ? u : -1)).filter((u) => u >= 0));
  const g = { excluidos: tarde.size, pasa: true };
  for (const bps of [20, 50]) {
    const L = PH.map((f) => { const a = sim(C0, f, bps, { skip: tarde }), b = sim(T8, f, bps, { skip: tarde }); return { cf: cagr(b.nav, SPLIT, TOC) - cagr(a.nav, SPLIT, TOC), cf25: cagr(b.nav, SPLIT, E25) - cagr(a.nav, SPLIT, E25) }; });
    const cf = resumenVentaja(L.map((x) => x.cf)), c25 = resumenVentaja(L.map((x) => x.cf25));
    const p = cf.media >= 0.02 && cf.fases >= 7 && c25.media >= 0.01 && c25.fases >= 7;
    g[bps] = { confirm: cf, c2225: c25, pasa: p }; g.pasa = g.pasa && p;
    console.log(`N3 sin los ${tarde.size} listados después de 2016 · ${bps} pb: confirmación ${txt(cf)} · 2022-25 ${txt(c25)} → ${ok(p)} (se exige +2,0 pp y 7/10; y +1,0 pp y 7/10)`);
  }
  out.gates.N3 = g;
}

// ── N4 84 fases con un día de retraso ────────────────────────────────────────
{
  const L = []; for (let f = 260; f < 344; f++) L.push(cagr(sim(T8, f, 20, { lag: 1 }).nav, SPLIT, TOC) - cagr(sim(C0, f, 20, { lag: 1 }).nav, SPLIT, TOC));
  const v = resumenVentaja(L), p = v.media >= 0.02 && v.fases >= 68;
  console.log(`N4 84 fases con un día de retraso · 20 pb: ventaja en confirmación ${txt(v)} → ${ok(p)} (se exige +2,0 pp y 68/84)`);
  out.gates.N4 = { ...v, pasa: p };
}

// ── N5 intradía con contabilidad de cartera real ─────────────────────────────
{
  const g = { pasa: true };
  for (const bps of [20, 50]) {
    const v = resumenVentaja(PH.map((f) => cagr(sim(T8, f, bps, { intra: "pes" }).nav, SPLIT, TOC) - cagr(sim(C0, f, bps, { intra: "pes" }).nav, SPLIT, TOC)));
    const p = v.media >= 0.02 && v.fases >= 7;
    g[bps] = { ...v, pasa: p }; g.pasa = g.pasa && p;
    console.log(`N5 intradía (relleno pesimista), cartera real · ${bps} pb: ventaja en confirmación ${txt(v)} → ${ok(p)} (se exige +2,0 pp y 7/10)`);
  }
  out.gates.N5 = g;
}

// ── N6 por qué 8 ─────────────────────────────────────────────────────────────
{
  const NS = [5, 6, 7, 8, 9, 10, 12], fila = {};
  for (const N of NS) {
    const cfg = { N, lo: 40 / N, hi: 200 / N };
    const L = PH.map((f, k) => { const x = sim(cfg, f, 20), r = base[20][k].c0; return { tr: ventajaMismaVol(x.nav, r.nav, f, SPLIT).ventaja, trBruta: cagr(x.nav, f, SPLIT) - cagr(r.nav, f, SPLIT), cf: ventajaMismaVol(x.nav, r.nav, SPLIT, TOC).ventaja, cfBruta: cagr(x.nav, SPLIT, TOC) - cagr(r.nav, SPLIT, TOC), vol: sdev(rets(x.nav, f, SPLIT)) * Math.sqrt(252), dd20: mdd(x.nav, Math.max(I20a, f), I20b, f) }; });
    fila[N] = { trainMismaVol: mean(L.map((x) => x.tr)), trainBruta: mean(L.map((x) => x.trBruta)), confirmMismaVol: mean(L.map((x) => x.cf)), confirmBruta: mean(L.map((x) => x.cfBruta)), volTrain: mean(L.map((x) => x.vol)), caida2020: Math.max(...L.map((x) => x.dd20)) };
  }
  console.log("N6 dial de nº de valores (topes proporcionales), ventaja frente a C0:");
  console.log("   N    train bruta  train = vol.  confirm bruta  confirm = vol.  volatilidad train  caída 2020");
  for (const N of NS) { const r = fila[N]; console.log(`   ${String(N).padStart(2)}   ${pp(r.trainBruta, 1).padStart(9)}   ${pp(r.trainMismaVol, 1).padStart(9)}    ${pp(r.confirmBruta, 1).padStart(9)}     ${pp(r.confirmMismaVol, 1).padStart(9)}        ${pc(r.volTrain).padStart(6)}         ${pc(r.caida2020).padStart(6)}`); }
  const mejor = NS.reduce((b, N) => (fila[N].trainMismaVol > fila[b].trainMismaVol ? N : b), NS[0]);
  const p = fila[8].trainMismaVol >= 0.02 && fila[8].trainMismaVol >= fila[mejor].trainMismaVol - 0.005;
  console.log(`N6 por qué 8: en train, a igual volatilidad, el 8 da ${pp(fila[8].trainMismaVol, 2)} y el mejor es N=${mejor} con ${pp(fila[mejor].trainMismaVol, 2)} → ${ok(p)} (se exige ≥ +2,0 pp y quedar a ≤ 0,5 pp del mejor)`);
  out.gates.N6 = { dial: fila, mejorN: mejor, pasa: p };
}

const todos = ["N1", "N2", "N3", "N4", "N5", "N6"].every((k) => out.gates[k].pasa);
out.veredicto = todos ? "PASA LOS SEIS" : "NO PASA";
console.log(`\nVEREDICTO: ${["N1", "N2", "N3", "N4", "N5", "N6"].map((k) => `${k} ${out.gates[k].pasa ? "pasa" : "FALLA"}`).join(" · ")} → ${todos ? "T8 APROBADO para implementarse" : "T8 CERRADO como decisión de apetito de riesgo (no es una mejora)"}`);

// ── ventana nueva (solo con el dataset extendido) — descriptiva, no vota ─────
if (EXT) {
  const FIN = W.D - 1;
  const w0 = base[20].map((x) => x.c0.nav[FIN] / x.c0.nav[TOC] - 1), w8 = base[20].map((x) => x.t8.nav[FIN] / x.t8.nav[TOC] - 1);
  const f = (x) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
  console.log(`\nVENTANA NUEVA ${W.cal[TOC]} → ${W.cal[FIN]} (${FIN - TOC} sesiones, descriptiva, NO vota): C0 ${f(mean(w0))} (peor fase ${f(Math.min(...w0))}) · T8 ${f(mean(w8))} (peor ${f(Math.min(...w8))}) · T8 mejor en ${w8.filter((v, k) => v > w0[k]).length}/10 fases · S&P 500 ${f(W.spy[FIN] / W.spy[TOC] - 1)}`);
  out.ventanaNueva = { desde: W.cal[TOC], hasta: W.cal[FIN], c0: mean(w0), t8: mean(w8), c0Peor: Math.min(...w0), t8Peor: Math.min(...w8), spy: W.spy[FIN] / W.spy[TOC] - 1 };
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(`\nGuardado ${OUT}`);
