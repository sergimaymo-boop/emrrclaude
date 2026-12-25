/**
 * RALLY LEADERS — ESTUDIO 8 (PRE-REGISTRADO): TOP-8 CON TOPES [5,25] FRENTE A C0
 * =====================================================================================
 * Auditoría semanal del viernes 25-dic-2026 (modo AUTÓNOMO: Rally Leaders no lleva dinero real).
 * ⛔ PRE-REGISTRO: esta cabecera se commitea y se sube ANTES de ejecutar. Ninguna cifra de este
 * estudio se había calculado al escribirla. Los resultados van en un commit posterior.
 *
 * POR QUÉ: el estudio 7 (26-ago) dejó a T8_PROP como "no pasa ESTE instrumento, no candidato
 * refutado" (ganaba 8/9 celdas, 10/10 fases a 20 y 50 pb y 9/10 en intradía; cayó por dos
 * estadísticos de peor-celda en cadencia 105). Su acta fijó cómo debía ser un estudio 8 — y
 * así se hace aquí, sin añadir nada a medida:
 *   (1) gates commiteados ANTES de ejecutar;
 *   (2) eje de cadencia con potencia real: ensemble de 10 fases × cadencias 63/84/105 y gate
 *       por MAYORÍA + MEDIA en cada cadencia (no el mínimo de 9 celdas);
 *   (3) datos de mercado genuinamente NUEVOS: la ventana 2-sep → 24-dic-2026 (80 sesiones que
 *       ningún estudio de Rally Leaders había visto).
 * Novedades de método desde entonces, que también se aplican: contabilidad "como cartera real"
 * (pesos a la deriva + coste real Σ|Δpeso| de dos patas: la que publica el panel desde el
 * 25-sep), dataset REPARADO, y dejar-uno-fuera por ticker y por evento (lección del estudio 9).
 *
 * REFERENCIA: C0 = producción (top-10 · topes [4,20] · stops H4 · mezcla 70/30 · M9_RAW).
 * CANDIDATO ÚNICO: T8 = top-8 · topes [5,25] (= [4,20]·10/8: misma concentración RELATIVA).
 * Todo lo demás idéntico (helpers del lib: PRESET_C0 / capNormalizeTarget; simulador = copia
 * de simC0 de rally-drift-cost-audit.mjs en su variante (c), ANCLADA bit a bit a las cifras
 * guardadas en backtests/rally-drift-cost-audit-reparado.json antes de medir nada).
 * T8_FIX (topes [4,20] absolutos) NO se prueba: quedó eliminado con holgura en el estudio 7.
 *
 * DATOS: canon reparado (hasta 2026-09-01), train = fase → 2021, confirmación = 2022 → 1-sep-2026.
 *
 * ══ GATES (todos; si falla uno → C0 se queda, parsimonia) ══
 *  G1 CONFIRMACIÓN por cadencia: en la cadencia de producción (84) T8 gana a C0 en ≥ 7 de 10
 *     fases con ventaja media ≥ +2,0 pp; en 63 y en 105, gana en ≥ 6 de 10 con media ≥ +1,0 pp.
 *  G2 NO COMPRAR TEST CEDIENDO TRAIN: ventaja media de train ≥ −2,0 pp en las tres cadencias, y
 *     en la de 84 T8 ≥ C0 − 2,0 pp en ≥ 7 de 10 fases.
 *  G3 RIESGO (cadencia 84): caída pico-valle en confirmación, media de fases y peor fase,
 *     ≤ la de C0 + 5,0 pp.
 *  G4 SIN 2026 (cadencia 84): en 2022-25 la ventaja media es ≥ 0 y gana en ≥ 6 de 10 fases.
 *  G5 COSTES: G1-G4 también a 50 pb por lado.
 *  G6 DEJAR-UNO-FUERA POR TICKER (84, 20 pb): quitando del universo, uno cada vez, los 8 valores
 *     que más veces selecciona C0, la ventaja media en confirmación sigue ≥ +1,0 pp en ≥ 7 de 8 y
 *     en ninguno es negativa.
 *  G7 DEJAR-FUERA POR EVENTO (84, 20 pb): quitando en cada fase los 3 días que más aportan a la
 *     diferencia T8 − C0 en confirmación, la diferencia sigue positiva en ≥ 7 de 10 fases.
 *  G8 INTRADÍA: scripts/rally-top8-intradia.mjs sobre el dataset actual, a 20 y 50 pb: T8_PROP
 *     gana en ≥ 7 de 10 fases con ventaja media ≥ +2,0 pp.
 *  G9 DATOS NUEVOS (dataset extendido, 84, 20 pb): en la ventana 2-sep → 24-dic la diferencia
 *     media T8 − C0 de las 10 fases es ≥ −2,0 pp (un solo camino de 80 sesiones no puede
 *     demostrar la ventaja, pero sí delatar que se da la vuelta).
 *  Si pasa TODO: queda NOMINADO en backtests/liga-semanal.json (semana 1 de 2). Solo se
 *  implementa si vuelve a pasar en la auditoría siguiente y supera una auditoría adversarial.
 *
 * Uso:  COST_BPS=20 node scripts/rally-estudio8-top8.mjs   (y COST_BPS=50)
 *       Con el dataset extendido: desde un directorio temporal donde data/universe-10y.json
 *       enlaza al extendido y backtests/ al del repo.
 * Salida: backtests/rally-estudio8-top8[-50bp][-ext].json
 */
import fs from "node:fs";
import { T, dates, D, SPLIT, I2022b, PHASES10, segMetrics, ddReal, retSeg, COST_BPS, isNum, mean, sd } from "./lab-day-core.mjs";
import { PRESET_C0, scoreV4, capNormalizeTarget } from "./rally-study-lib.mjs";

const pb = Math.round(COST_BPS * 1e4);
const idx = (d) => { const k = dates.indexOf(d); if (k < 0) throw new Error(`fecha ${d} fuera del calendario`); return k; };
const TOC = idx("2026-09-01"), TO = D - 1, EXT = TO > TOC;
const I2025b = dates.findIndex((d) => d >= "2026-01-01") - 1;
const OUT = `backtests/rally-estudio8-top8${pb > 30 ? "-50bp" : ""}${EXT ? "-ext" : ""}.json`;
const P = PRESET_C0(T);
const pct = (x, d = 1) => (isNum(x) ? `${(x * 100).toFixed(d)}%` : "—");
const pp = (x, d = 1) => (isNum(x) ? `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)} pp` : "—");
const ok = (b) => (b ? "PASA " : "FALLA");
const CFG = { C0: { topN: 10, lo: 4, hi: 20 }, T8: { topN: 8, lo: 5, hi: 25 } };

// ─── simulador "como cartera real" = variante (c) de simC0 (rally-drift-cost-audit.mjs) ───
// Pesos a la deriva entre revisiones, coste real COST·Σ|Δpeso| (dos patas) en cada revisión,
// venta + compra al peso vigente en cada salto de stop, ejecución al cierre de la señal.
// Parámetros añadidos: topes [lo,hi] y un conjunto de tickers EXCLUIDOS del universo.
function sim({ FROM, review, topN, lo, hi, excl = null, hasta = TO }) {
  const { pickJump, widthOf } = P;
  const weightsOf = (top) => capNormalizeTarget(top.map((c) => Math.max(1, c.f.m9 ?? 1)), lo, hi, 100);
  let eq = 1, closed = 0, wins = 0, jumps = 0;
  const curve = new Array(D).fill(null); curve[FROM] = 1;
  let held = [];
  const sel = new Map();
  const closeTrade = (h, px) => { closed++; if (isNum(px) && isNum(h.entryPx) && px > h.entryPx) wins++; };
  for (let i = FROM + 1; i <= hasta; i++) {
    let r = 0;
    if (held.length) {
      const wsum = held.reduce((s, h) => s + h.w, 0) || 1;
      for (const h of held) { const t = T[h.ti]; const a = t.adj[i], b = t.adj[i - 1]; if (isNum(a) && isNum(b) && b > 0) r += (a / b - 1) * (h.w / wsum); }
    }
    eq *= 1 + r; curve[i] = eq;
    if (held.length) {
      for (const h of held) { const a = T[h.ti].adj[i], b = T[h.ti].adj[i - 1]; if (isNum(a) && isNum(b) && b > 0) h.w *= a / b; }
      const tot = held.reduce((s, h) => s + h.w, 0) || 1;
      for (const h of held) h.w = (h.w / tot) * 100;
    }
    if (held.length) {
      const heldSet = new Set(held.map((h) => h.ti));
      if (excl) for (const x of excl) heldSet.add(x);          // un excluido nunca puede ser el sustituto
      const wsum = held.reduce((s, h) => s + h.w, 0) || 1;
      const next = [];
      for (const h of held) {
        const px = T[h.ti].adj[i];
        if (isNum(px)) {
          if (h.entryPx == null) h.entryPx = px;
          if (px > h.peak) h.peak = px;
          if (px <= h.peak * (1 - h.trailPct)) {
            heldSet.delete(h.ti);
            const rep = pickJump(i, heldSet);
            const fr = rep != null ? T[rep].feat[i] : null;
            const w0 = fr ? widthOf(fr, { gain: 0, peakGain: 0 }) : null;
            if (rep != null) heldSet.add(rep);
            closeTrade(h, px);
            eq *= 1 - COST_BPS * (h.w / wsum);
            if (rep != null) {
              eq *= 1 - COST_BPS * (h.w / wsum);
              jumps++;
              const epx = T[rep].adj[i];
              next.push({ ti: rep, w: h.w, peak: epx, trailPct: isNum(w0) ? w0 : 0.30, entryPx: epx });
            }
            continue;
          }
        }
        next.push(h);
      }
      held = next;
    }
    if ((i - FROM) % review !== 0) continue;
    const cands = [];
    for (let ti = 0; ti < T.length; ti++) {
      if (excl && excl.has(ti)) continue;
      const t = T[ti], f = t.feat[i];
      if (!f || !isNum(t.adj[i])) continue;
      const s = scoreV4(f);
      if (s != null) cands.push({ ti, s, f });
    }
    cands.sort((a, b) => b.s - a.s || (b.f.m9 ?? 0) - (a.f.m9 ?? 0));
    const top = cands.slice(0, topN), ws = weightsOf(top);
    if (i <= TOC) for (const c of top) sel.set(c.ti, (sel.get(c.ti) ?? 0) + 1);
    const prev = new Map(held.map((h) => [h.ti, h]));
    const newSet = new Set(top.map((c) => c.ti));
    for (const h of held) if (!newSet.has(h.ti)) closeTrade(h, T[h.ti].adj[i]);
    const wsum = held.reduce((s, h) => s + h.w, 0) || 1;
    let dw = 0;
    top.forEach((c, j) => { const old = prev.get(c.ti); dw += Math.abs(ws[j] - (old ? (old.w / wsum) * 100 : 0)); });
    for (const h of held) if (!newSet.has(h.ti)) dw += (h.w / wsum) * 100;
    eq *= 1 - COST_BPS * (dw / 100);
    held = top.map((c, j) => {
      const old = prev.get(c.ti);
      const w0 = widthOf(c.f, { gain: 0, peakGain: 0 });
      const px = T[c.ti].adj[i];
      return { ti: c.ti, w: ws[j], peak: Math.max(old?.peak ?? 0, px), trailPct: isNum(w0) ? w0 : 0.30, entryPx: old?.entryPx ?? px };
    });
  }
  let openWins = 0;
  for (const h of held) { let px = null; for (let j = hasta; j > FROM; j--) { if (isNum(T[h.ti].adj[j])) { px = T[h.ti].adj[j]; break; } } if (isNum(px) && px > h.entryPx) openWins++; }
  return { curve, sel, jumps, winrate: (wins + openWins) / Math.max(1, closed + held.length) };
}
const celda = (c, FROM, review, excl = null) => {
  const s = sim({ FROM, review, ...c, excl });
  const cf = segMetrics(s.curve, SPLIT, TOC);
  return { FROM, review, curve: s.curve, sel: s.sel, train: segMetrics(s.curve, FROM, SPLIT).cagr, confirm: cf.cagr, confirmMdd: cf.mdd,
           confirm2225: segMetrics(s.curve, SPLIT, I2025b).cagr, ddReal: ddReal(s.curve, SPLIT, TOC, FROM), ret2022: retSeg(s.curve, SPLIT, I2022b),
           full: segMetrics(s.curve, FROM, TOC) };
};

// ─── ANCLAS: la copia reproduce BIT A BIT la variante (c) guardada (solo a 20 pb) ───
if (pb === 20) {
  const g = JSON.parse(fs.readFileSync("backtests/rally-drift-cost-audit-reparado.json", "utf8"));
  const can = g.c0Canonica["hasta_2026-09-01"].m9raw.c, ens = g.c0Ensemble10.c;
  const s = sim({ FROM: 260, review: 84, ...CFG.C0, hasta: TOC });
  const m = { full: segMetrics(s.curve, 260, TOC).cagr, confirm: segMetrics(s.curve, SPLIT, TOC).cagr, train: segMetrics(s.curve, 260, SPLIT).cagr };
  for (const k of ["full", "confirm", "train"]) if (Math.abs(m[k] - can[k].cagr) > 1e-12) throw new Error(`ANCLA canónica FALLA en ${k}: ${m[k]} vs ${can[k].cagr}`);
  const cs = PHASES10.map((FROM) => celda(CFG.C0, FROM, 84));
  const e = { trainMean: mean(cs.map((c) => c.train)), trainWorst: Math.min(...cs.map((c) => c.train)), confirmMean: mean(cs.map((c) => c.confirm)), confirmWorst: Math.min(...cs.map((c) => c.confirm)) };
  for (const k of Object.keys(e)) if (Math.abs(e[k] - ens[k]) > 1e-12) throw new Error(`ANCLA ensemble FALLA en ${k}: ${e[k]} vs ${ens[k]}`);
  console.log(`ANCLAS OK — la copia reproduce BIT A BIT C0 "como cartera real": canónica full ${pct(m.full, 2)} / confirm ${pct(m.confirm, 2)} · ensemble confirm ${pct(e.confirmMean, 2)} / peor ${pct(e.confirmWorst, 2)}`);
}

// ═══ EJECUCIÓN ═══════════════════════════════════════════════════════════════
console.log(`\nESTUDIO 8 · ${pb} pb/lado · dataset ${dates[0]} → ${dates[TO]}${EXT ? ` (extendido; gates hasta ${dates[TOC]})` : ""} · contabilidad "como cartera real"\n`);
const out = { ranAt: new Date().toISOString(), costBps: pb, dataset: { from: dates[0], to: dates[TO], finGates: dates[TOC] }, cadencias: {}, gates: {} };
const G = {};
const porCad = {};
for (const review of [63, 84, 105]) {
  const c0 = PHASES10.map((FROM) => celda(CFG.C0, FROM, review)), t8 = PHASES10.map((FROM) => celda(CFG.T8, FROM, review));
  const eC = t8.map((c, k) => c.confirm - c0[k].confirm), eT = t8.map((c, k) => c.train - c0[k].train), e25 = t8.map((c, k) => c.confirm2225 - c0[k].confirm2225);
  porCad[review] = { c0, t8, eC, eT, e25 };
  console.log(`cadencia ${String(review).padStart(3)} · C0 confirm ${pct(mean(c0.map((c) => c.confirm)))}/${pct(Math.min(...c0.map((c) => c.confirm)))} · T8 ${pct(mean(t8.map((c) => c.confirm)))}/${pct(Math.min(...t8.map((c) => c.confirm)))} (media/peor) ‖ ventaja confirm ${pp(mean(eC))} · gana ${eC.filter((x) => x > 0).length}/10 · rango [${pp(Math.min(...eC))}, ${pp(Math.max(...eC))}] ‖ ventaja train ${pp(mean(eT))} · T8 ≥ C0−2 en ${eT.filter((x) => x >= -0.02).length}/10 ‖ 2022-25 ${pp(mean(e25))} · gana ${e25.filter((x) => x > 0).length}/10`);
  out.cadencias[review] = {
    c0: { trainMean: mean(c0.map((c) => c.train)), trainWorst: Math.min(...c0.map((c) => c.train)), confirmMean: mean(c0.map((c) => c.confirm)), confirmWorst: Math.min(...c0.map((c) => c.confirm)), confirmMddMean: mean(c0.map((c) => c.confirmMdd)), confirmMddWorst: Math.max(...c0.map((c) => c.confirmMdd)), confirm2225Mean: mean(c0.map((c) => c.confirm2225)), fullMean: mean(c0.map((c) => c.full.cagr)), fullMddWorst: Math.max(...c0.map((c) => c.full.mdd)) },
    t8: { trainMean: mean(t8.map((c) => c.train)), trainWorst: Math.min(...t8.map((c) => c.train)), confirmMean: mean(t8.map((c) => c.confirm)), confirmWorst: Math.min(...t8.map((c) => c.confirm)), confirmMddMean: mean(t8.map((c) => c.confirmMdd)), confirmMddWorst: Math.max(...t8.map((c) => c.confirmMdd)), confirm2225Mean: mean(t8.map((c) => c.confirm2225)), fullMean: mean(t8.map((c) => c.full.cagr)), fullMddWorst: Math.max(...t8.map((c) => c.full.mdd)) },
    ventajaConfirm: eC, ventajaTrain: eT, ventaja2225: e25,
  };
}
const a = porCad[84];
G.G1 = a.eC.filter((x) => x > 0).length >= 7 && mean(a.eC) >= 0.02 && [63, 105].every((r) => porCad[r].eC.filter((x) => x > 0).length >= 6 && mean(porCad[r].eC) >= 0.01);
G.G2 = [63, 84, 105].every((r) => mean(porCad[r].eT) >= -0.02) && a.eT.filter((x) => x >= -0.02).length >= 7;
const m0 = out.cadencias[84].c0, m8 = out.cadencias[84].t8;
G.G3 = m8.confirmMddMean <= m0.confirmMddMean + 0.05 && m8.confirmMddWorst <= m0.confirmMddWorst + 0.05;
G.G4 = mean(a.e25) >= 0 && a.e25.filter((x) => x > 0).length >= 6;
console.log(`\nG1 confirmación por cadencia ${ok(G.G1)} · G2 no ceder train ${ok(G.G2)} · G3 riesgo ${ok(G.G3)} (caída confirm media ${pct(m8.confirmMddMean)} vs ${pct(m0.confirmMddMean)} · peor ${pct(m8.confirmMddWorst)} vs ${pct(m0.confirmMddWorst)}) · G4 sin 2026 ${ok(G.G4)}`);
console.log(`   10 años (cadencia 84): CAGR medio ${pct(m8.fullMean)} vs ${pct(m0.fullMean)} · peor caída ${pct(m8.fullMddWorst)} vs ${pct(m0.fullMddWorst)}`);

if (pb === 20) {
  // G6: dejar-uno-fuera por ticker (los 8 más seleccionados por C0 en las 10 fases, cadencia 84)
  const cnt = new Map();
  for (const c of a.c0) for (const [ti, k] of c.sel) cnt.set(ti, (cnt.get(ti) ?? 0) + k);
  const top8 = [...cnt.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 8).map(([ti, k]) => ({ ti, sym: T[ti].sym, veces: k }));
  const loo = top8.map((x) => {
    const ex = new Set([x.ti]);
    const e = PHASES10.map((FROM) => celda(CFG.T8, FROM, 84, ex).confirm - celda(CFG.C0, FROM, 84, ex).confirm);
    return { sym: x.sym, veces: x.veces, ventaja: mean(e), gana: e.filter((v) => v > 0).length };
  });
  G.G6 = loo.filter((l) => l.ventaja >= 0.01).length >= 7 && loo.every((l) => l.ventaja >= 0);
  console.log(`G6 dejar-uno-fuera por ticker ${ok(G.G6)} · ${loo.map((l) => `${l.sym.replace(".US", "")} ${pp(l.ventaja)} (${l.gana}/10)`).join(" · ")}`);
  // G7: dejar-fuera por evento
  const ev = a.t8.map((c, k) => {
    const d = [];
    for (let t = SPLIT + 1; t <= TOC; t++) d.push(Math.log(c.curve[t] / c.curve[t - 1]) - Math.log(a.c0[k].curve[t] / a.c0[k].curve[t - 1]));
    const tot = d.reduce((s, v) => s + v, 0), top = [...d].sort((p, q) => q - p).slice(0, 3).reduce((s, v) => s + v, 0);
    return { total: tot, sinTop3: tot - top };
  });
  G.G7 = ev.filter((e) => e.sinTop3 > 0).length >= 7;
  console.log(`G7 dejar-fuera por evento ${ok(G.G7)} · diferencia en confirmación sin sus 3 mejores días positiva en ${ev.filter((e) => e.sinTop3 > 0).length}/10 fases (media anual ${pp(mean(ev.map((e) => e.total)) / ((TOC - SPLIT) / 252))} → ${pp(mean(ev.map((e) => e.sinTop3)) / ((TOC - SPLIT) / 252))})`);
  out.loo = loo; out.evento = ev;
  // celda canónica con el periodo que publica el panel (260 · 84 · hasta 2026-08-07)
  const TP = idx("2026-08-07");
  out.panel = {};
  for (const [n, c] of Object.entries(CFG)) {
    const s = sim({ FROM: 260, review: 84, ...c, hasta: TP });
    const f = segMetrics(s.curve, 260, TP), cf = segMetrics(s.curve, SPLIT, TP);
    out.panel[n] = { full: f, confirm: cf, confirm2225: segMetrics(s.curve, SPLIT, I2025b).cagr, winrate: s.winrate };
    console.log(`   cifras estilo panel (260·84, hasta 7-ago) ${n}: full ${pct(f.cagr)} / caída ${pct(f.mdd)} / MAR ${f.mar.toFixed(2)} / aciertos ${pct(s.winrate, 0)} · confirm ${pct(cf.cagr)} / ${pct(cf.mdd)} / ${cf.mar.toFixed(2)} · 2022-25 ${pct(out.panel[n].confirm2225)}`);
  }
}

if (EXT) {
  const w = (cs) => cs.map((c) => c.curve[TO] / c.curve[TOC] - 1);
  const dd = (c) => { let p = 0, m = 0; for (let i = TOC; i <= TO; i++) { if (c[i] > p) p = c[i]; m = Math.max(m, 1 - c[i] / p); } return m; };
  const r0 = w(a.c0), r8 = w(a.t8), dif = r8.map((x, k) => x - r0[k]);
  G.G9 = mean(dif) >= -0.02;
  console.log(`\nVENTANA NUEVA ${dates[TOC]} → ${dates[TO]} (${TO - TOC} sesiones, cadencia 84): C0 media ${pct(mean(r0))} (peor ${pct(Math.min(...r0))}) · T8 media ${pct(mean(r8))} (peor ${pct(Math.min(...r8))}) · diferencia ${pp(mean(dif))} · T8 mejor en ${dif.filter((x) => x > 0).length}/10 · caída en la ventana C0 ${pct(mean(a.c0.map((c) => dd(c.curve))))} · T8 ${pct(mean(a.t8.map((c) => dd(c.curve))))}`);
  console.log(`G9 datos nuevos ${ok(G.G9)} (se exige diferencia media ≥ −2,0 pp)`);
  out.ventanaNueva = { desde: dates[TOC], hasta: dates[TO], c0: r0, t8: r8, diferencia: dif };
}
out.gates = G;
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(`\nGuardado ${OUT}`);
