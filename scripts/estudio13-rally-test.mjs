/**
 * ESTUDIO 13 — RETADORES DE RALLY-TEST (auditoría semanal del viernes 25-dic-2026)
 * =====================================================================================
 * ⛔ PRE-REGISTRO: esta cabecera (hipótesis, variantes y gates) se commitea y se sube ANTES
 * de ejecutar nada. El commit que la introduce es el sello; los resultados van en un commit
 * posterior. Ninguna cifra de H1 ni de H2 se había calculado al escribir esto.
 *
 * Solo MIDE. Rally-Test (dinero real) está en modo PROTEGIDO: pase lo que pase aquí, la
 * estrategia no cambia. Un retador que lo pase TODO queda NOMINADO en la liga
 * (backtests/liga-semanal.json); solo cuenta si vuelve a pasar en la auditoría siguiente y
 * supera una auditoría adversarial; entonces se redacta como PROPUESTA para Sergi.
 *
 * REFERENCIA: v1.1 = M189s10 · K5 · SCORE[10,40] · R63 · trailing F45 a cierres · RESCAN2.
 * DATOS: canon reparado (data/universe-10y.json, 2016-08-08 → 2026-09-01), ensemble de 10
 * fases (260…350), train = fase → 2021, confirmación = 2022 → 1-sep-2026. Costes 20 y 50 pb
 * por lado: TODO gate debe pasar a AMBOS. Elegir por TRAIN; la confirmación no vota pero no
 * puede perder. Decisión por magnitud y consistencia, nunca por una t (las 10 fases ≈ 1,8
 * muestras independientes, §10c).
 *
 * COVID (mandato de Sergi, 21-dic-2026): cisne negro → cada cifra se da CON y SIN la ventana
 * 2020-02-19 → 2020-08-10 (ida y vuelta completa, empalme de retornos derivados de la curva:
 * lab-excovid.mjs). Es válido aquí porque H1 y H2 mantienen el 100% invertido en la ventana
 * (lección §10e: la lectura sin COVID solo compara estrategias con exposición equivalente).
 * Los gates de train se exigen en LAS DOS lecturas.
 *
 * ── H1 · MOMENTUM ROBUSTO A SALTOS ───────────────────────────────────────────────────────
 * Idea: la señal M189s10 puede deberse a UN solo día (MRNA +177% el 19-ago-2026 la tiene en
 * score 100 durante 189 sesiones). La literatura (Da-Gurun-Warachka 2014; Bali-Cakici-Whitelaw
 * 2011) dice que el momentum hecho de información gradual persiste más que el hecho de un
 * salto. Nunca probado aquí como señal principal (FIP solo entró como mezcla en el asalto 1).
 * Variantes (exactamente dos, sin parámetros libres):
 *   H1a SINMEJOR — mismo momentum de 189 sesiones saltando las 10 últimas, calculado SIN el
 *                  mejor retorno diario de la ventana.
 *   H1b TOPE20   — mismo momentum con cada retorno diario recortado a ±20%.
 * Todo lo demás idéntico a v1.1 (score 50+50·tanh((m−0,75)/0,75), elegible m>0, K5, pesos
 * SCORE[10,40], R63, F45, RESCAN2).
 * Gates H1 (a 20 y 50 pb):
 *   G1 train: trainWorst ≥ v1.1 + 2,0 pp, con COVID y sin COVID.
 *   G2 confirmación: confirmMean ≥ v1.1 y confirmWorst ≥ v1.1 − 1,0 pp.
 *   G3 caída: pico-valle de la peor fase en confirmación ≤ v1.1 + 2,0 pp; en 2020 ≤ v1.1 + 5,0 pp.
 *   G4 anti-colapso: 10/10 fases con trayectoria distinta.
 *   G5 dejar-uno-fuera por TICKER: quitando del universo, uno cada vez, los 8 valores que más
 *      veces selecciona v1.1, la ventaja en trainWorst (20 pb) sigue ≥ +1,0 pp en ≥ 7 de 8 y
 *      en ninguno es negativa.
 *   G6 dejar-fuera por EVENTO: en train, quitando en cada fase los 3 días que más aportan a la
 *      diferencia (retador − v1.1), la diferencia acumulada sigue positiva en ≥ 8 de 10 fases.
 *   G7 intradía (solo a quien pase G1-G4): con el trailing sobre máximos/mínimos intradía,
 *      trainWorst ≥ el de v1.1 en intradía.
 *   Ganador entre H1a y H1b: mayor trainWorst a 20 pb entre los que pasen todo.
 *
 * ── H2 · TRES TRAMOS ESCALONADOS (TRAMOS3) ───────────────────────────────────────────────
 * Idea: el resultado de v1.1 depende mucho de la FECHA de la revisión (entre fases hay ≈7 pp
 * de desviación en el CAGR; la peor fase de confirmación da 56% y la media 65%). Un inversor
 * vive UNA sola fase. Remedio clásico (carteras solapadas de Jegadeesh-Titman): partir el
 * capital en 3 tramos iguales, cada uno exactamente v1.1, con revisiones desfasadas 21
 * sesiones (en vez de revisar todo cada 63, se revisa un tercio cada 21). No busca más
 * rentabilidad media: busca la MISMA con menos lotería y menos caída. Nunca probado (el
 * estudio 11 escalonaba la ENTRADA del efectivo dejando dinero parado; aquí está todo
 * invertido desde el primer día).
 * Definición única: tramos con desfase 0/21/42; cada tramo = v1.1 con su propio trailing;
 * cada 21 sesiones los tres tramos se igualan a 1/3 pagando el coste de lo traspasado
 * (coste × Σ|valor del tramo − total/3|). La cartera empieza cuando los tres tramos están
 * vivos (fase + 42) y v1.1 se mide en los MISMOS tramos de fechas.
 * Gates H2 (a 20 y 50 pb):
 *   G1 no pierde rentabilidad: trainMean ≥ v1.1 − 1,0 pp y confirmMean ≥ v1.1 − 1,0 pp, con
 *      COVID y sin COVID (train).
 *   G2 sube el suelo: trainWorst ≥ v1.1 + 2,0 pp y confirmWorst ≥ v1.1 + 2,0 pp.
 *   G3 menos caída: pico-valle de la peor fase en confirmación ≤ v1.1 − 1,0 pp; en 2020 no
 *      peor que v1.1 + 1,0 pp.
 *   G4 menos lotería: desviación entre fases del CAGR de confirmación ≤ 60% de la de v1.1.
 *   G5 dejar-uno-fuera por TICKER: G1 y G2 (este con umbral +1,0 pp) se mantienen quitando
 *      MRNA, y G2 (+1,0 pp) en ≥ 7 de los 8 valores más seleccionados por v1.1 (20 pb).
 *   Aviso pre-registrado: esto es una APROXIMACIÓN (trailing por tramo, igualación cada 21
 *   sesiones). Si pasa, antes de proponer nada se exige un simulador conjunto exacto (un solo
 *   trailing por ticker, como una orden TRAIL real) en la auditoría siguiente.
 *
 * VENTANA NUEVA (2-sep → 24-dic-2026, dataset extendido): descriptiva, NO vota (un solo
 * camino de ~78 sesiones no decide nada: lección del estudio 12).
 *
 * Uso:  COST_BPS=20 node scripts/estudio13-rally-test.mjs   (y COST_BPS=50)
 *       Con el dataset extendido: ejecutar desde un directorio temporal donde
 *       data/universe-10y.json enlaza a data/universe-10y-ext-<fin>.json y backtests/ al del
 *       repo (las anclas del núcleo deben seguir saliendo bit a bit).
 * Salida: backtests/estudio13-rally-test[-50bp][-ext].json
 */
import fs from "node:fs";
import {
  simular, PHASES10, SPLIT, TO, D, dates, T, COST_BPS, I2020a, I2020b, I2022b,
  mom, squash, memo, scoreDia, sigM189s10, pesosDe, segMetrics, ddReal, retSeg, mean, sd, isNum, f1,
} from "./lab-day-core.mjs";
import { segMetricsEx, COVID_A, COVID_B } from "./lab-excovid.mjs";

const pb = Math.round(COST_BPS * 1e4);
const FIN_CANON = "2026-09-01";
let TOC = TO; for (let i = D - 1; i >= 0; i--) if (dates[i] <= FIN_CANON) { TOC = i; break; }
const EXT = TOC < TO;                                   // dataset extendido: hay ventana nueva
const OUT = `backtests/estudio13-rally-test${pb > 30 ? "-50bp" : ""}${EXT ? "-ext" : ""}.json`;
const V11 = { R: 63, K: 5, wcfg: { modo: "SCORE" }, scfg: { tipo: "FIJO", w: 0.45 }, modoStop: "RESCAN2", cooldown: 0 };
const N = T.length;
const pp = (x, d = 1) => (isNum(x) ? `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)} pp` : "—");
const ok = (b) => (b ? "PASA " : "FALLA");

// ─── H1: momentum robusto a saltos ───────────────────────────────────────────
/** Momentum de 189 sesiones saltando las 10 últimas, compuesto día a día entre barras
 *  válidas consecutivas. modo "BASE" (sin tocar; debe igualar a mom()), "SINMEJOR" (sin el
 *  mejor retorno diario) o "TOPE20" (cada retorno recortado a ±20%). Misma elegibilidad que
 *  mom(): precio válido en los dos extremos de la ventana. */
function momRobusto(ti, i, modo) {
  return memo(`MR${modo}:${ti}:${i}`, () => {
    const a = i - 10, b = i - 10 - 189, adj = T[ti].adj;
    const pa = adj[a], pb0 = adj[b];
    if (!isNum(pa) || !isNum(pb0) || pb0 <= 0) return null;
    let prev = pb0, logSum = 0, best = -Infinity;
    for (let k = b + 1; k <= a; k++) {
      const p = adj[k];
      if (!isNum(p) || p <= 0) continue;
      let r = p / prev - 1; prev = p;
      if (modo === "TOPE20") r = Math.max(-0.20, Math.min(0.20, r));
      if (r > best) best = r;
      logSum += Math.log(1 + r);
    }
    if (modo === "SINMEJOR" && best > -Infinity) logSum -= Math.log(1 + best);
    return Math.exp(logSum) - 1;
  });
}
const sigDe = (modo) => (ti, i) => {
  const m = momRobusto(ti, i, modo);
  return m == null || m <= 0 ? null : { score: squash(m, 0.75, 0.75), mRaw: m };
};
// autocomprobación: el modo BASE reproduce mom() (misma señal que v1.1)
{ let n = 0, mx = 0;
  for (const i of [300, 900, 1500, 2100, TOC]) for (let ti = 0; ti < N; ti += 7) {
    const m0 = mom(ti, i, 189, 10), m1 = momRobusto(ti, i, "BASE");
    if (m0 == null) { if (m1 != null) throw new Error("ANCLA H1: elegibilidad distinta"); continue; }
    n++; mx = Math.max(mx, Math.abs(m0 - m1));
  }
  if (mx > 1e-9) throw new Error(`ANCLA H1 FALLA: momRobusto(BASE) difiere de mom() en ${mx}`);
  console.log(`ANCLA H1 OK — momRobusto(BASE) ≡ mom(189,10) en ${n} puntos (dif. máx. ${mx.toExponential(1)})`);
}

// ─── evaluación de una configuración en las 10 fases (segmentos hasta el fin del CANON) ──
function celdas(cfg) {
  return PHASES10.map((FROM) => {
    const s = simular({ ...cfg, FROM });
    return {
      FROM, curve: s.curve, stopsY: s.stopsY,
      train: segMetrics(s.curve, FROM, SPLIT).cagr, confirm: segMetrics(s.curve, SPLIT, TOC).cagr,
      trainEx: segMetricsEx(s.curve, FROM, SPLIT).cagr, fullEx: segMetricsEx(s.curve, FROM, TOC),
      full: segMetrics(s.curve, FROM, TOC),
      ddConfirm: ddReal(s.curve, SPLIT, TOC, FROM), dd2020: ddReal(s.curve, Math.max(I2020a, FROM), I2020b, FROM),
      ret2022: retSeg(s.curve, SPLIT, I2022b),
    };
  });
}
function resumen(cells) {
  const g = (k) => cells.map((c) => c[k]).filter(isNum);
  return {
    trainMean: mean(g("train")), trainWorst: Math.min(...g("train")),
    trainExMean: mean(g("trainEx")), trainExWorst: Math.min(...g("trainEx")),
    confirmMean: mean(g("confirm")), confirmWorst: Math.min(...g("confirm")), confirmSd: sd(g("confirm")),
    fullMean: mean(cells.map((c) => c.full.cagr)), fullExMean: mean(cells.map((c) => c.fullEx.cagr)),
    ddFull: Math.max(...cells.map((c) => c.full.mdd)), ddFullEx: Math.max(...cells.map((c) => c.fullEx.mdd)),
    ddConfirm: Math.max(...g("ddConfirm")), dd2020: Math.max(...g("dd2020")), ret2022: mean(g("ret2022")),
    stopsY: mean(g("stopsY")), fasesDistintas: new Set(g("confirm").map((v) => Math.round(v * 1e10))).size,
  };
}
const linea = (nombre, r) => `${nombre.padEnd(26)} train ${f1(r.trainMean).padStart(6)}/${f1(r.trainWorst).padStart(6)} · sin COVID ${f1(r.trainExMean).padStart(6)}/${f1(r.trainExWorst).padStart(6)} ‖ confirm ${f1(r.confirmMean).padStart(6)}/${f1(r.confirmWorst).padStart(6)} (sd ${f1(r.confirmSd)}) ‖ caída conf. ${f1(r.ddConfirm)} · 2020 ${f1(r.dd2020)} · 2022 ${f1(r.ret2022)}${r.fasesDistintas < 10 ? ` ⚠COLAPSO ${r.fasesDistintas}/10` : ""}`;

// ─── H2: tres tramos escalonados ─────────────────────────────────────────────
function tramos3(cfg, FROM) {
  const sims = [0, 21, 42].map((o) => simular({ ...cfg, FROM: FROM + o }));
  const S = FROM + 42;
  const curve = new Array(D).fill(null); curve[S] = 1;
  let V = [1 / 3, 1 / 3, 1 / 3], traspasos = 0;
  for (let t = S + 1; t <= TO; t++) {
    for (let k = 0; k < 3; k++) V[k] *= sims[k].curve[t] / sims[k].curve[t - 1];
    let tot = V[0] + V[1] + V[2];
    if ((t - S) % 21 === 0) {                         // igualación de tramos, con coste
      const mv = V.reduce((s, v) => s + Math.abs(v - tot / 3), 0);
      traspasos += mv / tot;
      tot -= COST_BPS * mv;
      V = [tot / 3, tot / 3, tot / 3];
    }
    curve[t] = tot;
  }
  return { curve, S, ref: sims[0].curve, traspasosAnio: traspasos / ((TO - S) / 252) };
}
function celdasTramos(cfg) {
  return PHASES10.map((FROM) => {
    const t = tramos3(cfg, FROM), S = t.S;
    const m = (c) => ({
      curve: c,
      train: segMetrics(c, S, SPLIT).cagr, confirm: segMetrics(c, SPLIT, TOC).cagr,
      trainEx: segMetricsEx(c, S, SPLIT).cagr, fullEx: segMetricsEx(c, S, TOC), full: segMetrics(c, S, TOC),
      ddConfirm: ddReal(c, SPLIT, TOC, S), dd2020: ddReal(c, Math.max(I2020a, S), I2020b, S),
      ret2022: retSeg(c, SPLIT, I2022b), stopsY: null,
    });
    return { FROM, S, tramos: m(t.curve), ref: m(t.ref), traspasosAnio: t.traspasosAnio };
  });
}

// ─── utilidades de dejar-uno-fuera ───────────────────────────────────────────
const sinTicker = (fn, x) => (ti, i) => (ti === x ? null : fn(ti, i));
const _refSin = new Map();                             // v1.1 sin un ticker: se calcula una vez
const refSin = (x) => { if (!_refSin.has(x)) _refSin.set(x, resumen(celdas({ ...V11, signalFn: sinTicker(sigM189s10, x), sigKey: `M189s10-sin${x}` }))); return _refSin.get(x); };
function masSeleccionados(n) {
  const cnt = new Map();
  for (const FROM of PHASES10) for (let i = FROM; i <= TOC; i += 63) {
    for (const c of scoreDia(i, sigM189s10, "M189s10").slice(0, 5)) cnt.set(c.ti, (cnt.get(c.ti) ?? 0) + 1);
  }
  return [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, n).map(([ti, k]) => ({ ti, sym: T[ti].sym, veces: k }));
}
/** Diferencia acumulada en log (retador − referencia) en [a,b] y la misma sin los 3 días que más aportan. */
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
  peor.sort((x, y) => y - x);                          // de menor pérdida a mayor
  const q = (p) => peor[Math.min(peor.length - 1, Math.floor(p * peor.length))];
  return { n: peor.length, mediana: q(0.5), p75: q(0.75), p95: q(0.95), max: peor.at(-1), mas30: peor.filter((x) => x <= -0.30).length / peor.length, mas50: peor.filter((x) => x <= -0.50).length / peor.length };
}
/** Curva con la ventana COVID empalmada fuera (para la lectura sin COVID de las pérdidas). */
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
console.log(`\nESTUDIO 13 · ${pb} pb/lado · dataset ${dates[0]} → ${dates[TO]}${EXT ? ` (extendido; los gates se miden hasta ${dates[TOC]})` : ""} · COVID ${dates[COVID_A]} → ${dates[COVID_B]}\n`);
const out = { ranAt: new Date().toISOString(), costBps: pb, dataset: { from: dates[0], to: dates[TO], finGates: dates[TOC] }, covid: { desde: dates[COVID_A], hasta: dates[COVID_B] } };

// 0) referencia v1.1, con y sin COVID
const cRef = celdas(V11), R = resumen(cRef);
console.log("REFERENCIA (media / peor fase)");
console.log(linea("v1.1", R));
console.log(`   10 años: CAGR medio ${f1(R.fullMean)} con COVID · ${f1(R.fullExMean)} sin COVID · caída pico-valle peor fase ${f1(R.ddFull)} con COVID · ${f1(R.ddFullEx)} sin COVID · saltos/año ${R.stopsY.toFixed(2)}`);
const curvasCon = cRef.map((c) => ({ curve: c.curve, a: c.FROM, b: TOC }));
const curvasSin = cRef.map((c) => { const x = curvaSinCovid(c.curve, c.FROM, TOC); return { curve: x, a: 0, b: x.length - 1 }; });
const pv = { con: perdidaVsInvertido(curvasCon), sin: perdidaVsInvertido(curvasSin), con1a: perdidaVsInvertido(curvasCon, 252), sin1a: perdidaVsInvertido(curvasSin, 252) };
const lp = (x) => `mediana ${f1(x.mediana)} · 3 de cada 4 entradas no pasan de ${f1(x.p75)} · 19 de cada 20 de ${f1(x.p95)} · peor ${f1(x.max)} · entradas con −30% o peor ${f1(x.mas30)} · con −50% o peor ${f1(x.mas50)}`;
console.log("PÉRDIDA FRENTE AL CAPITAL INVERTIDO según el día de entrada (v1.1, 10 fases)");
console.log(`   con COVID, sin límite de plazo: ${lp(pv.con)}`);
console.log(`   sin COVID, sin límite de plazo: ${lp(pv.sin)}`);
console.log(`   con COVID, primer año:          ${lp(pv.con1a)}`);
console.log(`   sin COVID, primer año:          ${lp(pv.sin1a)}`);
out.v11 = { ...R, perdidaVsInvertido: pv, fases: cRef.map(({ curve, ...c }) => c) };

// 1) H1
console.log("\n── H1 · MOMENTUM ROBUSTO A SALTOS ──");
const top8 = masSeleccionados(8);
console.log(`   8 valores más seleccionados por v1.1: ${top8.map((x) => `${x.sym.replace(".US", "")} (${x.veces})`).join(", ")}`);
out.h1 = {};
for (const modo of ["SINMEJOR", "TOPE20"]) {
  const cfg = { ...V11, signalFn: sigDe(modo), sigKey: `H1:${modo}` };
  const cs = celdas(cfg), r = resumen(cs);
  console.log(linea(`H1 ${modo}`, r));
  const g = {
    G1: r.trainWorst >= R.trainWorst + 0.02 && r.trainExWorst >= R.trainExWorst + 0.02,
    G2: r.confirmMean >= R.confirmMean && r.confirmWorst >= R.confirmWorst - 0.01,
    G3: r.ddConfirm <= R.ddConfirm + 0.02 && r.dd2020 <= R.dd2020 + 0.05,
    G4: r.fasesDistintas === 10,
  };
  console.log(`   G1 train ${ok(g.G1)} (peor fase ${pp(r.trainWorst - R.trainWorst)} · sin COVID ${pp(r.trainExWorst - R.trainExWorst)}; se exige +2,0 en las dos)`);
  console.log(`   G2 confirm ${ok(g.G2)} (media ${pp(r.confirmMean - R.confirmMean)} · peor ${pp(r.confirmWorst - R.confirmWorst)})`);
  console.log(`   G3 caída ${ok(g.G3)} (confirm ${pp(r.ddConfirm - R.ddConfirm)} · 2020 ${pp(r.dd2020 - R.dd2020)}) · G4 ${ok(g.G4)} (${r.fasesDistintas}/10)`);
  // G6 por evento (siempre se calcula: es barato)
  const ev = cs.map((c, k) => difSinTopDias(c.curve, cRef[k].curve, c.FROM, SPLIT));
  g.G6 = ev.filter((e) => e.sinTop > 0).length >= 8;
  console.log(`   G6 por evento ${ok(g.G6)} (diferencia en train positiva sin sus 3 mejores días en ${ev.filter((e) => e.sinTop > 0).length}/10 fases; media ${pp(mean(ev.map((e) => e.total / e.anios)))}/año → ${pp(mean(ev.map((e) => e.sinTop / e.anios)))}/año)`);
  // G5 por ticker (solo a 20 pb, como está pre-registrado)
  let loo = null;
  if (pb <= 30) {
    loo = top8.map((x) => {
      const a = refSin(x.ti);
      const b = resumen(celdas({ ...V11, signalFn: sinTicker(sigDe(modo), x.ti), sigKey: `H1:${modo}-sin${x.ti}` }));
      return { sym: x.sym, ventaja: b.trainWorst - a.trainWorst, ventajaConfirm: b.confirmMean - a.confirmMean };
    });
    g.G5 = loo.filter((l) => l.ventaja >= 0.01).length >= 7 && loo.every((l) => l.ventaja >= 0);
    console.log(`   G5 por ticker ${ok(g.G5)} (ventaja en trainWorst sin cada valor: ${loo.map((l) => `${l.sym.replace(".US", "")} ${pp(l.ventaja)}`).join(" · ")})`);
  }
  out.h1[modo] = { ...r, gates: g, loo, evento: ev, fases: cs.map(({ curve, ...c }) => c), _cs: cs };
}

// 2) H2
console.log("\n── H2 · TRES TRAMOS ESCALONADOS ──");
const ct = celdasTramos(V11);
const rT = resumen(ct.map((c) => c.tramos)), rR = resumen(ct.map((c) => c.ref));
console.log(linea("v1.1 (mismos tramos)", rR));
console.log(linea("H2 TRAMOS3", rT));
const g2 = {
  G1: rT.trainMean >= rR.trainMean - 0.01 && rT.confirmMean >= rR.confirmMean - 0.01 && rT.trainExMean >= rR.trainExMean - 0.01,
  G2: rT.trainWorst >= rR.trainWorst + 0.02 && rT.confirmWorst >= rR.confirmWorst + 0.02,
  G3: rT.ddConfirm <= rR.ddConfirm - 0.01 && rT.dd2020 <= rR.dd2020 + 0.01,
  G4: rT.confirmSd <= 0.6 * rR.confirmSd,
};
console.log(`   G1 no pierde ${ok(g2.G1)} (train media ${pp(rT.trainMean - rR.trainMean)} · sin COVID ${pp(rT.trainExMean - rR.trainExMean)} · confirm media ${pp(rT.confirmMean - rR.confirmMean)}; se admite hasta −1,0)`);
console.log(`   G2 sube el suelo ${ok(g2.G2)} (train peor ${pp(rT.trainWorst - rR.trainWorst)} · confirm peor ${pp(rT.confirmWorst - rR.confirmWorst)}; se exige +2,0 en las dos)`);
console.log(`   G3 menos caída ${ok(g2.G3)} (confirm ${pp(rT.ddConfirm - rR.ddConfirm)}; se exige −1,0 · 2020 ${pp(rT.dd2020 - rR.dd2020)})`);
console.log(`   G4 menos lotería ${ok(g2.G4)} (desviación entre fases ${f1(rT.confirmSd)} vs ${f1(rR.confirmSd)} = ${(rT.confirmSd / rR.confirmSd * 100).toFixed(0)}%; se exige ≤ 60%)`);
console.log(`   10 años: CAGR medio ${f1(rT.fullMean)} vs ${f1(rR.fullMean)} · sin COVID ${f1(rT.fullExMean)} vs ${f1(rR.fullExMean)} · caída peor fase ${f1(rT.ddFull)} vs ${f1(rR.ddFull)} · traspasos entre tramos ${(mean(ct.map((c) => c.traspasosAnio)) * 100).toFixed(1)}% del capital/año`);
let loo2 = null;
if (pb <= 30) {
  const iM = T.findIndex((t) => t.sym === "MRNA.US");
  const lista = [{ ti: iM, sym: "MRNA.US" }, ...top8.filter((x) => x.ti !== iM)];
  loo2 = lista.map((x) => {
    const c = celdasTramos({ ...V11, signalFn: sinTicker(sigM189s10, x.ti), sigKey: `M189s10-sin${x.ti}` });
    const a = resumen(c.map((z) => z.ref)), b = resumen(c.map((z) => z.tramos));
    return { sym: x.sym, dTrainMean: b.trainMean - a.trainMean, dConfirmMean: b.confirmMean - a.confirmMean, dTrainWorst: b.trainWorst - a.trainWorst, dConfirmWorst: b.confirmWorst - a.confirmWorst };
  });
  const m = loo2[0];
  const g1m = m.dTrainMean >= -0.01 && m.dConfirmMean >= -0.01, g2m = m.dTrainWorst >= 0.01 && m.dConfirmWorst >= 0.01;
  const resto = loo2.filter((l) => top8.some((x) => x.sym === l.sym));
  g2.G5 = g1m && g2m && resto.filter((l) => l.dTrainWorst >= 0.01 && l.dConfirmWorst >= 0.01).length >= 7;
  console.log(`   G5 por ticker ${ok(g2.G5)} · sin MRNA: media train ${pp(m.dTrainMean)} · media confirm ${pp(m.dConfirmMean)} · peor train ${pp(m.dTrainWorst)} · peor confirm ${pp(m.dConfirmWorst)}`);
  console.log(`      sin cada uno de los 8: ${resto.map((l) => `${l.sym.replace(".US", "")} ${pp(l.dTrainWorst)}/${pp(l.dConfirmWorst)}`).join(" · ")}  (peor train / peor confirm)`);
}
const pvT = { con: perdidaVsInvertido(ct.map((c) => ({ curve: c.tramos.curve, a: c.S, b: TOC }))), ref: perdidaVsInvertido(ct.map((c) => ({ curve: c.ref.curve, a: c.S, b: TOC }))) };
console.log(`   pérdida frente a lo invertido (con COVID): TRAMOS3 ${lp(pvT.con)}`);
console.log(`                                              v1.1    ${lp(pvT.ref)}`);
out.h2 = { tramos: rT, ref: rR, gates: g2, loo: loo2, perdidaVsInvertido: pvT, fases: ct.map((c) => ({ FROM: c.FROM, tramos: (({ curve, ...z }) => z)(c.tramos), ref: (({ curve, ...z }) => z)(c.ref) })) };

// 3) G7 intradía para quien pase G1-G4 de H1
const pasanH1 = Object.entries(out.h1).filter(([, v]) => v.gates.G1 && v.gates.G2 && v.gates.G3 && v.gates.G4);
if (pasanH1.length) {
  console.log("\n── G7 · réplica INTRADÍA (trailing sobre máximos y mínimos del día) ──");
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
  for (const [modo, v] of pasanH1) {
    const r = resumen(celdas({ ...V11, signalFn: sigDe(modo), sigKey: `H1:${modo}`, intradia }));
    v.gates.G7 = r.trainWorst >= ri.trainWorst;
    v.intradia = r;
    console.log(linea(`H1 ${modo} intradía`, r));
    console.log(`   G7 ${ok(v.gates.G7)} (peor fase de train ${pp(r.trainWorst - ri.trainWorst)})`);
  }
  out.v11Intradia = ri;
} else console.log("\nG7 intradía: nadie de H1 pasa G1-G4 → no se ejecuta (así estaba pre-registrado).");

// 4) ventana nueva (solo con el dataset extendido) — descriptiva, no vota
if (EXT) {
  const dd = (c, a, b) => { let p = 0, m = 0; for (let i = a; i <= b; i++) { if (c[i] > p) p = c[i]; m = Math.max(m, 1 - c[i] / p); } return m; };
  const f = (x) => (isNum(x) ? `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%` : "—");
  console.log(`\n── VENTANA NUEVA ${dates[TOC]} → ${dates[TO]} (${TO - TOC} sesiones) — descriptiva, NO vota ──`);
  const w = (cs) => cs.map((c) => c.curve[TO] / c.curve[TOC] - 1);
  const v = { v11: w(cRef), SINMEJOR: w(out.h1.SINMEJOR._cs), TOPE20: w(out.h1.TOPE20._cs), TRAMOS3: ct.map((c) => c.tramos.curve[TO] / c.tramos.curve[TOC] - 1) };
  const ddv = { v11: cRef.map((c) => dd(c.curve, TOC, TO)), TRAMOS3: ct.map((c) => dd(c.tramos.curve, TOC, TO)) };
  for (const [k, a] of Object.entries(v)) console.log(`   ${k.padEnd(9)} media ${f(mean(a))} · peor ${f(Math.min(...a))} · mejor ${f(Math.max(...a))}${ddv[k] ? ` · caída dentro de la ventana, media ${f(-mean(ddv[k]))}` : ""}`);
  out.ventanaNueva = { desde: dates[TOC], hasta: dates[TO], sesiones: TO - TOC, retornos: v, caidas: ddv };
  // el modelo arrancando el día de la compra real (3-dic)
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

for (const v of Object.values(out.h1)) delete v._cs;
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(`\nGuardado ${OUT}`);
