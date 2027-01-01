/**
 * ESTUDIO 14 — RETADORES DE RALLY-TEST (auditoría semanal del viernes 1-ene-2027)
 * =====================================================================================
 * ⛔ PRE-REGISTRO: esta cabecera (hipótesis, variantes y gates) se commitea y se sube ANTES
 * de ejecutar nada. El commit que la introduce es el sello; los resultados van en un commit
 * posterior. Ninguna cifra de H1 ni de H2 se había calculado al escribir esto (antes del
 * sello solo se ejecuta SELFTEST=1: anclas del núcleo y pruebas de la función de pesos con
 * datos inventados, sin tocar el mercado).
 *
 * Solo MIDE. Rally-Test (dinero real) está en modo PROTEGIDO: pase lo que pase aquí, la
 * estrategia no cambia. Un retador que lo pase TODO queda NOMINADO en la liga
 * (backtests/liga-semanal.json); solo cuenta si vuelve a pasar gates NUEVOS en la auditoría
 * siguiente y supera una auditoría adversarial; entonces se redacta como PROPUESTA para Sergi.
 *
 * REFERENCIA: v1.1 = M189s10 · K5 · SCORE[10,40] · R63 · trailing F45 a cierres · RESCAN2.
 * DATOS: canon reparado (data/universe-10y.json, 2016-08-08 → 2026-09-01), ensemble de 10
 * fases (260…350), train = fase → 2021, confirmación = 2022 → 1-sep-2026. Costes 20 y 50 pb
 * por lado: TODO gate debe pasar a AMBOS. Elegir por TRAIN; la confirmación no vota pero no
 * puede perder. Decisión por magnitud y consistencia, nunca por una t (las 10 fases ≈ 1,8
 * muestras independientes, §10c).
 *
 * COVID (mandato de Sergi, 21-dic-2026): cada cifra de train se da CON y SIN la ventana
 * 2020-02-19 → 2020-08-10 (ida y vuelta completa, empalme de retornos derivados de la curva).
 * Es válido aquí porque H1 y H2 mantienen el 100% invertido en la ventana (§10e: la lectura
 * sin COVID solo compara estrategias con exposición equivalente).
 *
 * ── H1 · DEJAR CORRER A LOS GANADORES ────────────────────────────────────────────────────
 * Idea: v1.1 devuelve TODOS los pesos a su objetivo en cada revisión trimestral y en cada
 * salto de stop (RESCAN2). Eso vende parte de lo que más ha subido y compra lo que menos,
 * cuando la rentabilidad del momentum sale de unos pocos ganadores grandes; además obliga a
 * cinco órdenes donde podría bastar una. Hipótesis: NO rebalancear lo que continúa en el
 * top-5 (solo vender lo que sale y comprar lo que entra) da más rentabilidad con menos
 * operaciones. Nunca probado: todos los estudios (2, 3, lab-day, 9, 12, 13) reponen los pesos
 * objetivo en cada formación; los «topes de peso» del estudio 9 cambiaban el objetivo, no el
 * rebalanceo. Riesgo conocido de antemano: concentra más (un valor puede pasar del 40%), así
 * que el gate de riesgo y el de «misma volatilidad» son vinculantes (lección 3 del estudio 8).
 * Variantes (exactamente tres; scripts/lab-day-core.mjs → pesosCorrer):
 *   CORRER    — lo que continúa conserva su peso (ya derivado por el mercado); el capital de
 *               lo que sale va a lo que entra en proporción a su peso objetivo. Sin tope.
 *   CORRER40  — igual, pero lo que pase del 40% se recorta (el mismo techo que v1.1 aplica
 *               al formar); lo recortado va a los que entran o, si no entra nadie, a los que
 *               continúan por debajo del tope en proporción a su objetivo.
 *   BANDA10   — rebalanceo por umbral (el clásico): si todos los que continúan están a 10
 *               puntos o menos de su peso objetivo, no se toca ninguno (lo que entra se
 *               reparte lo que deja lo que sale, en proporción a su objetivo); si alguno se
 *               aleja más de 10 puntos, se rebalancea toda la cartera al objetivo, como v1.1.
 * Todo lo demás idéntico a v1.1 (señal, elegibilidad, K5, pesos objetivo SCORE[10,40], R63,
 * F45 a cierres, RESCAN2 sin reiniciar el reloj).
 * Gates H1 (a 20 y 50 pb):
 *  Etapa 1 (criba):
 *   G1 train: trainMean ≥ v1.1 + 2,0 pp y trainWorst ≥ v1.1, con COVID y sin COVID.
 *   G2 confirmación: confirmMean ≥ v1.1 + 2,0 pp, confirmWorst ≥ v1.1 y mejor que v1.1 en
 *      ≥ 8 de 10 fases.
 *   G3 riesgo: caída pico-valle de la peor fase en confirmación ≤ v1.1 + 2,0 pp; en 2020
 *      ≤ v1.1 + 3,0 pp; año 2022 (media de fases) ≥ v1.1 − 3,0 pp.
 *   G4 anti-colapso: 10/10 fases con trayectoria distinta.
 *  Etapa 2 (solo para quien pase la etapa 1; si nadie pasa, no se ejecuta):
 *   G5 misma volatilidad: frente a v1.1 escalada cada día por k = σ(candidato)/σ(v1.1) del
 *      propio tramo (retornos netos derivados de la curva; sin coste de financiación, lo que
 *      favorece a la referencia), la ventaja de CAGR es ≥ +1,0 pp de media y positiva en
 *      ≥ 7 de 10 fases, en confirmación Y en train sin COVID.
 *   G6 dejar-uno-fuera por APORTACIÓN (lección 2 del estudio 8): se toman los 5 valores que
 *      más aportan a la diferencia (candidato − v1.1) en confirmación, sumando las 10 fases.
 *      Quitando del universo cada uno, la ventaja en confirmMean sigue ≥ +1,0 pp en ≥ 4 de 5
 *      y en ninguno es negativa; quitando los 5 a la vez no es negativa.
 *   G7 dejar-fuera por EVENTO: en confirmación, quitando en cada fase los 3 días que más
 *      aportan a la diferencia, la diferencia acumulada sigue positiva en ≥ 8 de 10 fases.
 *   G8 sin 2026: en 2022-2025 la ventaja media es ≥ +1,0 pp y positiva en ≥ 7 de 10 fases.
 *   G9 intradía: con el trailing sobre máximos/mínimos intradía, confirmMean ≥ v1.1 intradía
 *      + 1,0 pp y trainWorst ≥ el de v1.1 intradía.
 *   Ganador entre los que pasen todo: mayor trainWorst a 20 pb.
 *  Informativo (NO vota): rotación anual, órdenes al año, peso máximo alcanzado y número
 *  efectivo de posiciones (1/Σw²) — para decir con cifras cuánto concentra cada variante.
 *
 * ── H2 · SOLO EE. UU. ────────────────────────────────────────────────────────────────────
 * Idea: la cartera real se ejecuta en IBK, donde los valores de EE. UU. admiten fracciones y
 * los europeos no; los europeos traen además otra divisa, otro calendario (revisiones en
 * festivo) y huecos de dato en Yahoo tras el cierre. Pregunta: ¿aportan algo los valores
 * europeos a Rally-Test, o se puede operar solo con EE. UU. sin perder? Nunca probado.
 * Definición única: la misma v1.1 con el universo restringido a los valores «.US».
 * Es una prueba de tipo «NO DAÑA» (no se busca más rentabilidad: sería elegir universo a
 * posteriori). Gates H2 (a 20 y 50 pb):
 *   G1 no pierde rentabilidad: trainMean ≥ v1.1 − 1,0 pp (con COVID y sin COVID) y
 *      confirmMean ≥ v1.1 − 1,0 pp.
 *   G2 no baja el suelo: trainWorst ≥ v1.1 − 1,0 pp (con y sin COVID) y confirmWorst ≥ v1.1 − 1,0 pp.
 *   G3 no añade caída: pico-valle de la peor fase en confirmación ≤ v1.1 + 1,0 pp; en 2020
 *      ≤ v1.1 + 1,0 pp.
 *   G4 anti-colapso: 10/10.
 *   Si pasa: «equivalente y más simple» → NOMINADO como simplificación (semana 1 de 2).
 *   Si falla: Europa se queda y el estudio se cierra.
 *   Se informa (no vota) de cuántas selecciones de v1.1 fueron europeas.
 *
 * VENTANA NUEVA (2-sep → 31-dic-2026, dataset extendido): descriptiva, NO vota (un solo
 * camino de ~84 sesiones no decide nada: lección del estudio 12).
 *
 * Uso:  SELFTEST=1 node scripts/estudio14-rally-test.mjs        (sin datos de mercado)
 *       COST_BPS=20 node scripts/estudio14-rally-test.mjs       (y COST_BPS=50)
 *       Con el dataset extendido: ejecutar desde un directorio temporal donde
 *       data/universe-10y.json enlaza a data/universe-10y-ext-<fin>.json y backtests/ al del
 *       repo (las anclas del núcleo deben seguir saliendo bit a bit).
 * Salida: backtests/estudio14-rally-test[-50bp][-ext].json
 */
import fs from "node:fs";
import {
  simular, pesosCorrer, PHASES10, SPLIT, TO, D, dates, T, COST_BPS, I2020a, I2020b, I2022b, spyClose,
  scoreDia, sigM189s10, pesosDe, segMetrics, ddReal, retSeg, mean, sd, isNum, f1,
} from "./lab-day-core.mjs";
import { segMetricsEx, COVID_A, COVID_B } from "./lab-excovid.mjs";

// ─── SELFTEST: pruebas de pesosCorrer con datos inventados (lo único que corre antes del sello) ──
{
  const top = [{ ti: 1 }, { ti: 2 }, { ti: 3 }, { ti: 4 }, { ti: 5 }];
  const obj = [30, 25, 20, 15, 10];
  const P = (o) => new Map(Object.entries(o).map(([k, w]) => [Number(k), { ti: Number(k), w }]));
  const cerca = (a, b, eps = 1e-6) => a.length === b.length && a.every((v, k) => Math.abs(v - b[k]) < eps);
  const suma = (a) => a.reduce((s, v) => s + v, 0);
  const casos = [
    // sin cambios en el top-5: CORRER no opera nada
    ["CORRER sin cambios", pesosCorrer(top, obj, P({ 1: 50, 2: 20, 3: 15, 4: 10, 5: 5 }), { modo: "CORRER", tope: null }), [50, 20, 15, 10, 5]],
    // sale un valor que pesaba 12 (el 5.º es nuevo): el nuevo hereda ese 12
    ["CORRER un entrante", pesosCorrer(top, obj, P({ 1: 48, 2: 20, 3: 12, 4: 8 }), { modo: "CORRER", tope: null }), [48, 20, 12, 8, 12]],
    // dos entrantes se reparten lo libre (30) en proporción a su objetivo (15:10)
    ["CORRER dos entrantes", pesosCorrer(top, obj, P({ 1: 40, 2: 20, 3: 10 }), { modo: "CORRER", tope: null }), [40, 20, 10, 18, 12]],
    // tope 40 sin entrantes: lo recortado (15) va a los que continúan por debajo del tope ∝ objetivo (25:20:15:10)
    ["CORRER40 sin entrantes", pesosCorrer(top, obj, P({ 1: 55, 2: 20, 3: 12, 4: 8, 5: 5 }), { modo: "CORRER", tope: 0.40 }), [40, 20 + 15 * 25 / 70, 12 + 15 * 20 / 70, 8 + 15 * 15 / 70, 5 + 15 * 10 / 70]],
    // tope 40 con entrante: lo recortado (10) + lo libre (12) va al entrante
    ["CORRER40 con entrante", pesosCorrer(top, obj, P({ 1: 50, 2: 20, 3: 10, 4: 8 }), { modo: "CORRER", tope: 0.40 }), [40, 20, 10, 8, 22]],
    // el entrante no puede pasar del tope: el resto va a los que continúan por debajo ∝ objetivo
    ["CORRER40 entrante topa", pesosCorrer(top, obj, P({ 1: 20, 2: 10, 3: 10, 4: 5 }), { modo: "CORRER", tope: 0.40 }), [20 + 15 * 30 / 90, 10 + 15 * 25 / 90, 10 + 15 * 20 / 90, 5 + 15 * 15 / 90, 40]],
    // BANDA10: todos dentro de ±10 → no se opera
    ["BANDA10 dentro", pesosCorrer(top, obj, P({ 1: 38, 2: 22, 3: 18, 4: 14, 5: 8 }), { modo: "BANDA", banda: 10 }), [38, 22, 18, 14, 8]],
    // BANDA10: el 1.º se ha ido a 45 (objetivo 30, 15 puntos de más) → se rebalancea TODO al objetivo
    ["BANDA10 uno fuera", pesosCorrer(top, obj, P({ 1: 45, 2: 20, 3: 15, 4: 12, 5: 8 }), { modo: "BANDA", banda: 10 }), obj],
    // BANDA10: los cuatro que continúan están dentro y entra uno nuevo: hereda lo libre (12)
    ["BANDA10 dentro + entrante", pesosCorrer(top, obj, P({ 1: 36, 2: 22, 3: 18, 4: 12 }), { modo: "BANDA", banda: 10 }), [36, 22, 18, 12, 12]],
    // BANDA10: uno fuera de banda y además entra uno nuevo → todo al objetivo
    ["BANDA10 fuera + entrante", pesosCorrer(top, obj, P({ 1: 52, 2: 18, 3: 16, 4: 14 }), { modo: "BANDA", banda: 10 }), obj],
    // justo en el borde (10 puntos exactos) cuenta como dentro
    ["BANDA10 en el borde", pesosCorrer(top, obj, P({ 1: 40, 2: 25, 3: 15, 4: 12, 5: 8 }), { modo: "BANDA", banda: 10 }), [40, 25, 15, 12, 8]],
    // cartera nueva entera: iguala a los objetivos
    ["CORRER cartera nueva", pesosCorrer(top, obj, P({}), { modo: "CORRER", tope: 0.40 }), obj],
    ["BANDA cartera nueva", pesosCorrer(top, obj, P({}), { modo: "BANDA", banda: 10 }), obj],
  ];
  for (const [n, got, exp] of casos) {
    if (!cerca(got, exp) || Math.abs(suma(got) - 100) > 1e-6) throw new Error(`SELFTEST pesosCorrer FALLA en «${n}»: ${JSON.stringify(got)} ≠ ${JSON.stringify(exp)}`);
  }
  console.log(`SELFTEST OK — pesosCorrer: ${casos.length} casos inventados, todos suman 100.`);
  if (process.env.SELFTEST === "1") { console.log("SELFTEST=1: no se ejecuta ninguna hipótesis."); process.exit(0); }
}

const pb = Math.round(COST_BPS * 1e4);
const FIN_CANON = "2026-09-01";
let TOC = TO; for (let i = D - 1; i >= 0; i--) if (dates[i] <= FIN_CANON) { TOC = i; break; }
const EXT = TOC < TO;                                   // dataset extendido: hay ventana nueva
let I2025b = TOC; for (let i = D - 1; i >= 0; i--) if (dates[i] <= "2025-12-31") { I2025b = i; break; }
const OUT = `backtests/estudio14-rally-test${pb > 30 ? "-50bp" : ""}${EXT ? "-ext" : ""}.json`;
const V11 = { R: 63, K: 5, wcfg: { modo: "SCORE" }, scfg: { tipo: "FIJO", w: 0.45 }, modoStop: "RESCAN2", cooldown: 0 };
const N = T.length;
const pp = (x, d = 1) => (isNum(x) ? `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)} pp` : "—");
const ok = (b) => (b ? "PASA " : "FALLA");
const esUS = T.map((t) => /\.US$/.test(t.sym));

// ─── evaluación de una configuración en las 10 fases (segmentos hasta el fin del CANON) ──
function celdas(cfg) {
  return PHASES10.map((FROM) => {
    const stats = { rot: 0, ordenes: 0, formaciones: 0, dias: 0, pesoMaxSum: 0, pesoMax: 0, nefSum: 0 };
    const s = simular({ ...cfg, FROM, stats });
    const anios = (TO - FROM) / 252;
    return {
      FROM, curve: s.curve, stopsY: s.stopsY,
      train: segMetrics(s.curve, FROM, SPLIT).cagr, confirm: segMetrics(s.curve, SPLIT, TOC).cagr,
      confirm2225: segMetrics(s.curve, SPLIT, I2025b).cagr,
      trainEx: segMetricsEx(s.curve, FROM, SPLIT).cagr, fullEx: segMetricsEx(s.curve, FROM, TOC),
      full: segMetrics(s.curve, FROM, TOC),
      ddConfirm: ddReal(s.curve, SPLIT, TOC, FROM), dd2020: ddReal(s.curve, Math.max(I2020a, FROM), I2020b, FROM),
      ret2022: retSeg(s.curve, SPLIT, I2022b),
      rotAnio: stats.rot / anios, ordenesAnio: stats.ordenes / anios,
      pesoMaxMedio: stats.pesoMaxSum / Math.max(1, stats.dias), pesoMax: stats.pesoMax, nef: stats.nefSum / Math.max(1, stats.dias),
    };
  });
}
function resumen(cells) {
  const g = (k) => cells.map((c) => c[k]).filter(isNum);
  return {
    trainMean: mean(g("train")), trainWorst: Math.min(...g("train")),
    trainExMean: mean(g("trainEx")), trainExWorst: Math.min(...g("trainEx")),
    confirmMean: mean(g("confirm")), confirmWorst: Math.min(...g("confirm")), confirmSd: sd(g("confirm")),
    confirm2225Mean: mean(g("confirm2225")),
    fullMean: mean(cells.map((c) => c.full.cagr)), fullExMean: mean(cells.map((c) => c.fullEx.cagr)),
    ddFull: Math.max(...cells.map((c) => c.full.mdd)), ddFullEx: Math.max(...cells.map((c) => c.fullEx.mdd)),
    ddConfirm: Math.max(...g("ddConfirm")), dd2020: Math.max(...g("dd2020")), ret2022: mean(g("ret2022")),
    stopsY: mean(g("stopsY")), fasesDistintas: new Set(g("confirm").map((v) => Math.round(v * 1e10))).size,
    rotAnio: mean(g("rotAnio")), ordenesAnio: mean(g("ordenesAnio")), pesoMaxMedio: mean(g("pesoMaxMedio")), pesoMax: Math.max(...g("pesoMax")), nef: mean(g("nef")),
  };
}
const linea = (nombre, r) => `${nombre.padEnd(22)} train ${f1(r.trainMean).padStart(6)}/${f1(r.trainWorst).padStart(6)} · sin COVID ${f1(r.trainExMean).padStart(6)}/${f1(r.trainExWorst).padStart(6)} ‖ confirm ${f1(r.confirmMean).padStart(6)}/${f1(r.confirmWorst).padStart(6)} · 2022-25 ${f1(r.confirm2225Mean).padStart(6)} ‖ caída conf. ${f1(r.ddConfirm)} · 2020 ${f1(r.dd2020)} · 2022 ${f1(r.ret2022)}${r.fasesDistintas < 10 ? ` ⚠COLAPSO ${r.fasesDistintas}/10` : ""}`;
const operativa = (r) => `rotación ${(r.rotAnio * 100).toFixed(0)}% del capital/año · ${r.ordenesAnio.toFixed(1)} órdenes/año · saltos ${r.stopsY.toFixed(2)}/año · peso del mayor valor: medio ${r.pesoMaxMedio.toFixed(0)}%, máximo ${r.pesoMax.toFixed(0)}% · posiciones efectivas ${r.nef.toFixed(2)}`;

// ─── utilidades de las pruebas de robustez ───────────────────────────────────
/** Diferencia acumulada en log (retador − referencia) en [a,b] y la misma sin los k días que más aportan. */
function difSinTopDias(cRet, cRef, a, b, k = 3) {
  const d = [];
  for (let t = a + 1; t <= b; t++) {
    const x1 = cRet[t], x0 = cRet[t - 1], y1 = cRef[t], y0 = cRef[t - 1];
    if (![x1, x0, y1, y0].every((v) => isNum(v) && v > 0)) continue;
    d.push(Math.log(x1 / x0) - Math.log(y1 / y0));
  }
  const tot = d.reduce((s, v) => s + v, 0);
  const top = [...d].sort((p, q) => q - p).slice(0, k).reduce((s, v) => s + v, 0);
  return { total: tot, sinTop: tot - top, anios: d.length / 252 };
}
/** Retornos diarios netos derivados de la curva en (a,b], opcionalmente sin la ventana COVID. */
function rets(curve, a, b, sinCovid = false) {
  const r = [];
  for (let i = a + 1; i <= b; i++) {
    if (sinCovid && i > COVID_A && i <= COVID_B) { r.push(null); continue; }
    const p = curve[i - 1], c = curve[i];
    r.push(isNum(p) && isNum(c) && p > 0 ? c / p - 1 : null);
  }
  return r;
}
/** G5: CAGR del candidato menos CAGR de la referencia escalada a su misma volatilidad diaria. */
function ventajaMismaVol(cX, cR, a, b, sinCovid) {
  const x = rets(cX, a, b, sinCovid), y = rets(cR, a, b, sinCovid);
  const xs = [], ys = [];
  for (let k = 0; k < x.length; k++) if (x[k] != null && y[k] != null) { xs.push(x[k]); ys.push(y[k]); }
  if (xs.length < 60) return null;
  const k = sd(xs) / sd(ys);
  const cagr = (r) => Math.pow(r.reduce((e, v) => e * (1 + v), 1), 252 / r.length) - 1;
  return { ventaja: cagr(xs) - cagr(ys.map((v) => v * k)), k };
}
const sinTickers = (fn, set) => (ti, i) => (set.has(ti) ? null : fn(ti, i));
/** Aportación por valor a la diferencia (candidato − v1.1) en confirmación, sumando las 10 fases. */
function aportacionDiferencia(cfgX, cfgR) {
  const dif = new Map();
  for (const FROM of PHASES10) {
    const mx = new Map(), mr = new Map();
    simular({ ...cfgX, FROM, aporte: { a: SPLIT, b: TOC, m: mx } });
    simular({ ...cfgR, FROM, aporte: { a: SPLIT, b: TOC, m: mr } });
    for (const ti of new Set([...mx.keys(), ...mr.keys()])) dif.set(ti, (dif.get(ti) ?? 0) + (mx.get(ti) ?? 0) - (mr.get(ti) ?? 0));
  }
  return [...dif.entries()].sort((a, b) => b[1] - a[1]).map(([ti, v]) => ({ ti, sym: T[ti].sym, aporte: v / PHASES10.length }));
}

// ─── pérdida frente al capital INVERTIDO según el día de entrada (concepto de Sergi) ───
function perdidaVsInvertido(curves, horizonte = Infinity) {
  const peor = [];
  for (const { curve, a, b } of curves) {
    for (let e = a; e < b; e++) {
      const v0 = curve[e]; if (!isNum(v0) || v0 <= 0) continue;
      let mn = Infinity;
      const fin = Math.min(b, e + horizonte);
      for (let t = e + 1; t <= fin; t++) { const v = curve[t]; if (isNum(v) && v < mn) mn = v; }
      if (mn < Infinity) peor.push(Math.min(0, mn / v0 - 1));
    }
  }
  peor.sort((x, y) => y - x);
  const q = (p) => peor[Math.min(peor.length - 1, Math.floor(p * peor.length))];
  return { n: peor.length, mediana: q(0.5), p75: q(0.75), p95: q(0.95), max: peor.at(-1), mas30: peor.filter((x) => x <= -0.30).length / peor.length, mas50: peor.filter((x) => x <= -0.50).length / peor.length };
}
function curvaSinCovid(curve, a, b) {
  const out = []; let eq = 1; out.push(eq);
  for (let i = a + 1; i <= b; i++) {
    if (i > COVID_A && i <= COVID_B) continue;
    const p = curve[i - 1], c = curve[i];
    if (!isNum(p) || !isNum(c) || p <= 0) continue;
    eq *= c / p; out.push(eq);
  }
  return out;
}

// ═══ EJECUCIÓN ═══════════════════════════════════════════════════════════════
console.log(`\nESTUDIO 14 · ${pb} pb/lado · dataset ${dates[0]} → ${dates[TO]}${EXT ? ` (extendido; los gates se miden hasta ${dates[TOC]})` : ""} · COVID ${dates[COVID_A]} → ${dates[COVID_B]}\n`);
const out = { ranAt: new Date().toISOString(), costBps: pb, dataset: { from: dates[0], to: dates[TO], finGates: dates[TOC] }, covid: { desde: dates[COVID_A], hasta: dates[COVID_B] } };

// 0) referencia v1.1, con y sin COVID
const cRef = celdas(V11), R = resumen(cRef);
console.log("REFERENCIA (media / peor fase)");
console.log(linea("v1.1", R));
console.log(`   10 años: CAGR medio ${f1(R.fullMean)} con COVID · ${f1(R.fullExMean)} sin COVID · caída pico-valle peor fase ${f1(R.ddFull)} con COVID · ${f1(R.ddFullEx)} sin COVID`);
console.log(`   operativa: ${operativa(R)}`);
const curvasCon = cRef.map((c) => ({ curve: c.curve, a: c.FROM, b: TOC }));
const curvasSin = cRef.map((c) => { const x = curvaSinCovid(c.curve, c.FROM, TOC); return { curve: x, a: 0, b: x.length - 1 }; });
const pv = { con: perdidaVsInvertido(curvasCon), sin: perdidaVsInvertido(curvasSin) };
const lp = (x) => `mediana ${f1(x.mediana)} · 3 de cada 4 entradas no pasan de ${f1(x.p75)} · 19 de cada 20 de ${f1(x.p95)} · peor ${f1(x.max)} · entradas con −30% o peor ${f1(x.mas30)}`;
console.log("PÉRDIDA FRENTE AL CAPITAL INVERTIDO según el día de entrada (v1.1, 10 fases)");
console.log(`   con COVID: ${lp(pv.con)}`);
console.log(`   sin COVID: ${lp(pv.sin)}`);
out.v11 = { ...R, perdidaVsInvertido: pv, fases: cRef.map(({ curve, ...c }) => c) };

// 1) H1 — DEJAR CORRER
console.log("\n── H1 · DEJAR CORRER A LOS GANADORES ──");
const VARIANTES = { CORRER: { modo: "CORRER", tope: null }, CORRER40: { modo: "CORRER", tope: 0.40 }, BANDA10: { modo: "BANDA", banda: 10 } };
out.h1 = {};
for (const [nombre, correr] of Object.entries(VARIANTES)) {
  const cfg = { ...V11, correr };
  const cs = celdas(cfg), r = resumen(cs);
  console.log(linea(`H1 ${nombre}`, r));
  console.log(`   operativa: ${operativa(r)}`);
  const ganaFases = cs.filter((c, k) => c.confirm > cRef[k].confirm).length;
  const g = {
    G1: r.trainMean >= R.trainMean + 0.02 && r.trainWorst >= R.trainWorst && r.trainExMean >= R.trainExMean + 0.02 && r.trainExWorst >= R.trainExWorst,
    G2: r.confirmMean >= R.confirmMean + 0.02 && r.confirmWorst >= R.confirmWorst && ganaFases >= 8,
    G3: r.ddConfirm <= R.ddConfirm + 0.02 && r.dd2020 <= R.dd2020 + 0.03 && r.ret2022 >= R.ret2022 - 0.03,
    G4: r.fasesDistintas === 10,
  };
  console.log(`   G1 train ${ok(g.G1)} (media ${pp(r.trainMean - R.trainMean)} · peor ${pp(r.trainWorst - R.trainWorst)} · sin COVID: media ${pp(r.trainExMean - R.trainExMean)} · peor ${pp(r.trainExWorst - R.trainExWorst)}; se exige media +2,0 y peor ≥ 0 en las dos lecturas)`);
  console.log(`   G2 confirm ${ok(g.G2)} (media ${pp(r.confirmMean - R.confirmMean)} · peor ${pp(r.confirmWorst - R.confirmWorst)} · mejor en ${ganaFases}/10 fases; se exige +2,0, ≥ 0 y ≥ 8)`);
  console.log(`   G3 riesgo ${ok(g.G3)} (caída confirm ${pp(r.ddConfirm - R.ddConfirm)} · 2020 ${pp(r.dd2020 - R.dd2020)} · año 2022 ${pp(r.ret2022 - R.ret2022)}; se admite +2,0 / +3,0 / −3,0) · G4 ${ok(g.G4)} (${r.fasesDistintas}/10)`);
  const etapa1 = g.G1 && g.G2 && g.G3 && g.G4;
  // Cálculos baratos que se dan SIEMPRE como información (solo VOTAN si se pasa la etapa 1)
  const mvC = cs.map((c, k) => ventajaMismaVol(c.curve, cRef[k].curve, SPLIT, TOC, false));
  const mvT = cs.map((c, k) => ventajaMismaVol(c.curve, cRef[k].curve, c.FROM, SPLIT, true));
  const ev = cs.map((c, k) => difSinTopDias(c.curve, cRef[k].curve, SPLIT, TOC));
  const d2225 = cs.map((c, k) => c.confirm2225 - cRef[k].confirm2225);
  const info = {
    mismaVolConfirm: { media: mean(mvC.map((m) => m.ventaja)), fases: mvC.filter((m) => m.ventaja > 0).length, k: mean(mvC.map((m) => m.k)) },
    mismaVolTrainSinCovid: { media: mean(mvT.map((m) => m.ventaja)), fases: mvT.filter((m) => m.ventaja > 0).length, k: mean(mvT.map((m) => m.k)) },
    evento: { fases: ev.filter((e) => e.sinTop > 0).length, mediaAnio: mean(ev.map((e) => e.total / e.anios)), mediaAnioSinTop: mean(ev.map((e) => e.sinTop / e.anios)) },
    sin2026: { media: mean(d2225), fases: d2225.filter((v) => v > 0).length },
  };
  console.log(`   (información) misma volatilidad: confirm ${pp(info.mismaVolConfirm.media)} en ${info.mismaVolConfirm.fases}/10 fases (k=${info.mismaVolConfirm.k.toFixed(2)}) · train sin COVID ${pp(info.mismaVolTrainSinCovid.media)} en ${info.mismaVolTrainSinCovid.fases}/10 (k=${info.mismaVolTrainSinCovid.k.toFixed(2)})`);
  console.log(`   (información) sin sus 3 mejores días: positiva en ${info.evento.fases}/10 fases (${pp(info.evento.mediaAnio)}/año → ${pp(info.evento.mediaAnioSinTop)}/año) · 2022-25: ${pp(info.sin2026.media)} en ${info.sin2026.fases}/10 fases`);
  if (etapa1) {
    g.G5 = info.mismaVolConfirm.media >= 0.01 && info.mismaVolConfirm.fases >= 7 && info.mismaVolTrainSinCovid.media >= 0.01 && info.mismaVolTrainSinCovid.fases >= 7;
    g.G7 = info.evento.fases >= 8;
    g.G8 = info.sin2026.media >= 0.01 && info.sin2026.fases >= 7;
    console.log(`   ETAPA 2 · G5 misma volatilidad ${ok(g.G5)} · G7 por evento ${ok(g.G7)} · G8 sin 2026 ${ok(g.G8)}`);
    if (pb <= 30) {
      const ap = aportacionDiferencia(cfg, V11).slice(0, 5);
      const ventajaSin = (set) => {
        const a = resumen(celdas({ ...V11, signalFn: sinTickers(sigM189s10, set), sigKey: `M189s10-sin${[...set].join("_")}` }));
        const b = resumen(celdas({ ...cfg, signalFn: sinTickers(sigM189s10, set), sigKey: `M189s10-sin${[...set].join("_")}` }));
        return b.confirmMean - a.confirmMean;
      };
      const loo = ap.map((x) => ({ sym: x.sym, aporte: x.aporte, ventaja: ventajaSin(new Set([x.ti])) }));
      const todos = ventajaSin(new Set(ap.map((x) => x.ti)));
      g.G6 = loo.filter((l) => l.ventaja >= 0.01).length >= 4 && loo.every((l) => l.ventaja >= 0) && todos >= 0;
      console.log(`   G6 por aportación ${ok(g.G6)} (ventaja de confirm sin cada uno: ${loo.map((l) => `${l.sym.replace(".US", "")} ${pp(l.ventaja)}`).join(" · ")} · sin los 5: ${pp(todos)})`);
      info.loo = loo; info.sinLos5 = todos;
    }
  } else console.log("   ETAPA 2: no se ejecuta (no pasa la criba; así estaba pre-registrado).");
  out.h1[nombre] = { ...r, gates: g, etapa1, info, fases: cs.map(({ curve, ...c }) => c), _cs: cs, _cfg: cfg };
}

// 2) H2 — SOLO EE. UU.
console.log("\n── H2 · SOLO EE. UU. ──");
{
  let tot = 0, eu = 0;
  for (const FROM of PHASES10) for (let i = FROM; i <= TOC; i += 63) for (const c of scoreDia(i, sigM189s10, "M189s10").slice(0, 5)) { tot++; if (!esUS[c.ti]) eu++; }
  const sigUS = (ti, i) => (esUS[ti] ? sigM189s10(ti, i) : null);
  const cfg = { ...V11, signalFn: sigUS, sigKey: "M189s10-US" };
  const cs = celdas(cfg), r = resumen(cs);
  console.log(`   universo: ${esUS.filter(Boolean).length} valores de EE. UU. de ${N} · selecciones europeas en el top-5 de v1.1 (revisiones de las 10 fases): ${eu} de ${tot} (${(eu / tot * 100).toFixed(1)}%)`);
  console.log(linea("H2 SOLO EE. UU.", r));
  const g = {
    G1: r.trainMean >= R.trainMean - 0.01 && r.trainExMean >= R.trainExMean - 0.01 && r.confirmMean >= R.confirmMean - 0.01,
    G2: r.trainWorst >= R.trainWorst - 0.01 && r.trainExWorst >= R.trainExWorst - 0.01 && r.confirmWorst >= R.confirmWorst - 0.01,
    G3: r.ddConfirm <= R.ddConfirm + 0.01 && r.dd2020 <= R.dd2020 + 0.01,
    G4: r.fasesDistintas === 10,
  };
  console.log(`   G1 no pierde ${ok(g.G1)} (train media ${pp(r.trainMean - R.trainMean)} · sin COVID ${pp(r.trainExMean - R.trainExMean)} · confirm media ${pp(r.confirmMean - R.confirmMean)}; se admite hasta −1,0)`);
  console.log(`   G2 no baja el suelo ${ok(g.G2)} (train peor ${pp(r.trainWorst - R.trainWorst)} · sin COVID ${pp(r.trainExWorst - R.trainExWorst)} · confirm peor ${pp(r.confirmWorst - R.confirmWorst)}; se admite hasta −1,0)`);
  console.log(`   G3 no añade caída ${ok(g.G3)} (confirm ${pp(r.ddConfirm - R.ddConfirm)} · 2020 ${pp(r.dd2020 - R.dd2020)}; se admite +1,0) · G4 ${ok(g.G4)} (${r.fasesDistintas}/10)`);
  out.h2 = { ...r, gates: g, pasa: g.G1 && g.G2 && g.G3 && g.G4, seleccionesEuropeas: { n: eu, de: tot }, fases: cs.map(({ curve, ...c }) => c), _cs: cs };
}

// 3) G9 intradía para quien pase la etapa 1 y G5-G8 de H1
const pasanH1 = Object.entries(out.h1).filter(([, v]) => v.etapa1 && v.gates.G5 && v.gates.G7 && v.gates.G8 && v.gates.G6 !== false);
if (pasanH1.length) {
  console.log("\n── G9 · réplica INTRADÍA (trailing sobre máximos y mínimos del día) ──");
  const raw = JSON.parse(fs.readFileSync("data/universe-10y.json", "utf8")).series;
  const dateIdx = new Map(dates.map((d, i) => [d, i]));
  const H = [], L = [];
  for (let ti = 0; ti < N; ti++) {
    const h = new Array(D).fill(null), l = new Array(D).fill(null);
    for (const b of (raw[T[ti].sym]?.bars ?? [])) {
      const k = dateIdx.get(b.d);
      if (k == null || !isNum(b.h) || !isNum(b.l) || !isNum(b.c) || b.c <= 0 || !isNum(b.a)) continue;
      const f = b.a / b.c, adj = T[ti].adj[k];
      let hh = b.h * f, ll = b.l * f;
      if (isNum(adj)) { if (hh < adj) hh = adj; if (ll > adj) ll = adj; }
      h[k] = hh; l[k] = ll;
    }
    H.push(h); L.push(l);
  }
  const intradia = { H, L };
  const ri = resumen(celdas({ ...V11, intradia }));
  console.log(linea("v1.1 intradía", ri));
  for (const [nombre, v] of pasanH1) {
    const r = resumen(celdas({ ...v._cfg, intradia }));
    v.gates.G9 = r.confirmMean >= ri.confirmMean + 0.01 && r.trainWorst >= ri.trainWorst;
    v.intradia = r;
    console.log(linea(`H1 ${nombre} intradía`, r));
    console.log(`   G9 ${ok(v.gates.G9)} (confirm media ${pp(r.confirmMean - ri.confirmMean)} · peor fase de train ${pp(r.trainWorst - ri.trainWorst)})`);
  }
  out.v11Intradia = ri;
} else console.log("\nG9 intradía: nadie de H1 llega hasta aquí → no se ejecuta (así estaba pre-registrado).");

// 4) ventana nueva (solo con el dataset extendido) — descriptiva, no vota
if (EXT) {
  const dd = (c, a, b) => { let p = 0, m = 0; for (let i = a; i <= b; i++) { if (c[i] > p) p = c[i]; m = Math.max(m, 1 - c[i] / p); } return m; };
  const f = (x) => (isNum(x) ? `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%` : "—");
  console.log(`\n── VENTANA NUEVA ${dates[TOC]} → ${dates[TO]} (${TO - TOC} sesiones) — descriptiva, NO vota ──`);
  const w = (cs) => cs.map((c) => c.curve[TO] / c.curve[TOC] - 1);
  const v = { "v1.1": w(cRef), CORRER: w(out.h1.CORRER._cs), CORRER40: w(out.h1.CORRER40._cs), BANDA10: w(out.h1.BANDA10._cs), "SOLO EE. UU.": w(out.h2._cs) };
  const ddv = { "v1.1": cRef.map((c) => dd(c.curve, TOC, TO)) };
  for (const [k, a] of Object.entries(v)) console.log(`   ${k.padEnd(13)} media ${f(mean(a))} · peor ${f(Math.min(...a))} · mejor ${f(Math.max(...a))}${ddv[k] ? ` · caída dentro de la ventana, media ${f(-mean(ddv[k]))}` : ""}`);
  const spy0 = spyClose[TOC], spy1 = spyClose[TO];
  if (isNum(spy0) && isNum(spy1)) console.log(`   S&P 500 (SPY) en la ventana: ${f(spy1 / spy0 - 1)}`);
  out.ventanaNueva = { desde: dates[TOC], hasta: dates[TO], sesiones: TO - TOC, retornos: v, caidas: ddv, spy: isNum(spy0) && isNum(spy1) ? spy1 / spy0 - 1 : null };
  const i3 = dates.indexOf("2026-12-03");
  if (i3 > 0) {
    const sel = scoreDia(i3, sigM189s10, "M189s10").slice(0, 5), ws = pesosDe(sel, i3, { modo: "SCORE" });
    const s = simular({ ...V11, FROM: i3 });
    console.log(`   modelo desde el cierre del 3-dic: ${sel.map((c, k) => `${T[c.ti].sym.replace(".US", "")} ${ws[k].toFixed(0)}%`).join(" · ")} → ${f(s.curve[TO] - 1)} hasta el ${dates[TO]} (caída máx. ${f(-dd(s.curve, i3, TO))})`);
    out.ventanaNueva.desde3dic = { top5: sel.map((c, k) => ({ sym: T[c.ti].sym, peso: ws[k] })), retorno: s.curve[TO] - 1, caida: dd(s.curve, i3, TO) };
  }
  const selHoy = scoreDia(TO, sigM189s10, "M189s10").slice(0, 10), wsHoy = pesosDe(selHoy.slice(0, 5), TO, { modo: "SCORE" });
  console.log(`   top-10 del modelo al cierre del ${dates[TO]}: ${selHoy.map((c, k) => `${T[c.ti].sym.replace(".US", "")}${k < 5 ? ` ${wsHoy[k].toFixed(0)}%` : ""}`).join(" · ")}`);
}

for (const v of Object.values(out.h1)) { delete v._cs; delete v._cfg; }
delete out.h2._cs;
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(`\nGuardado ${OUT}`);
