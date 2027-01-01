/**
 * OPTIMAL SUPREME — ESTUDIO DEL SUELO DE VOLATILIDAD (auditoría semanal del 1-ene-2027)
 * =====================================================================================
 * ⛔ PRE-REGISTRO: esta cabecera se commitea y se sube ANTES de ejecutar. Los resultados van en
 * un commit posterior. Al escribir esto no se ha calculado ninguna cifra de este estudio.
 *
 * EL PROBLEMA (acta del 25-dic, §C2; sigue vivo hoy): el motor puntúa el momentum dividido
 * entre la volatilidad. Un valor con una OPA en efectivo cotiza clavado al precio de la oferta
 * (Intertek, 60 £ de EQT: volatilidad del 3% anual), le sale la mejor nota y el reparto le da
 * el 82% de lo invertido. No tiene recorrido: es un artefacto. El filtro de «valor muerto» del
 * motor solo excluye por debajo del 2% de volatilidad.
 *
 * HIPÓTESIS (una sola, sin barrido): subir ese suelo de elegibilidad del 2% al 8% anual
 * (volatilidad de 63 sesiones). No busca más rentabilidad: busca no elegir valores
 * inmovilizados. Por eso es una prueba de tipo «NO DAÑA» + RECUENTO de casos. El 8% es el
 * umbral del aviso que el panel ya enseña desde el 25-dic («precio inmovilizado»); no se
 * prueban otros umbrales.
 *
 * AVISO SOBRE LO QUE ESTE BACKTEST PUEDE Y NO PUEDE DECIR: el universo es de supervivientes y
 * casi no contiene empresas opadas (desaparecen al completarse la compra), así que el backtest
 * INFRAVALORA el beneficio del suelo. Un «no daña» con pocos casos es el resultado esperable;
 * el argumento a favor es de diseño (un valor sin recorrido no es un candidato de momentum),
 * no de rentabilidad medida.
 *
 * MÉTODO: el MISMO código de la recalibración (scripts/recalibrate-supreme.mjs en modo
 * estudio: solo el campeón b200_r21_h1.1, sin veredicto ni estado de persistencia), datos de
 * 10 años descargados hoy (una sola descarga, cacheada: las dos variantes usan los mismos
 * datos), 5 fases de arranque (sesiones 240, 244, 248, 252 y 256 → cinco calendarios de
 * revisión distintos), 20 pb por lado.
 *
 * GATES (media de las 5 fases; «actual» = suelo 2%):
 *   S1 rentabilidad: CAGR medio con suelo 8% ≥ actual − 1,0 pp, y en ninguna fase cae más de 3,0 pp.
 *   S2 caída: caída máxima media ≤ actual + 1,0 pp, y en ninguna fase sube más de 3,0 pp.
 *   S3 rentabilidad por riesgo: MAR medio ≥ actual − 0,05.
 *   S4 RECUENTO (informa, no vota): cuántas veces entró el campeón en un valor con volatilidad
 *      < 8% en 10 años, en cuáles, con qué peso y qué hizo el valor en las 21 sesiones
 *      siguientes; y cuántos días-valor elegibles caen entre el 2% y el 8%.
 *   VEREDICTO: S1-S3 → NOMINADO (semana 1 de 2). Solo se implementa si repite la semana
 *   siguiente con una descarga nueva y supera una revisión adversarial (cambia la selección:
 *   regla de persistencia). Si falla → cerrado; queda el aviso del panel.
 *
 * Uso:  node scripts/supreme-estudio-suelo-vol.mjs      (descarga ~600 valores si no hay caché)
 * Salida: backtests/supreme-estudio-suelo-vol.json
 */
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const FASES = [240, 244, 248, 252, 256];
const SUELOS = [0.02, 0.08];
function corre(volFloor, from) {
  const salida = execFileSync("node", ["scripts/recalibrate-supreme.mjs"], {
    env: { ...process.env, SUPREME_ESTUDIO: "1", SUPREME_VOL_FLOOR: String(volFloor), SUPREME_FROM: String(from) },
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60 * 1000,
  });
  const linea = salida.split("\n").find((l) => l.startsWith("ESTUDIO_JSON "));
  if (!linea) throw new Error("el modo estudio no devolvió ESTUDIO_JSON:\n" + salida.slice(-600));
  return JSON.parse(linea.slice("ESTUDIO_JSON ".length));
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const pp = (x, d = 1) => `${x >= 0 ? "+" : ""}${x.toFixed(d)} pp`;
const ok = (b) => (b ? "PASA " : "FALLA");

const R = {};
for (const s of SUELOS) R[s] = FASES.map((f) => corre(s, f));
const base = R[0.02], cand = R[0.08];
console.log(`\nOPTIMAL SUPREME · suelo de volatilidad 2% (actual) vs 8% · campeón b200_r21_h1.1 · ${base[0].tickers} valores · ${base[0].desde} → ${base[0].hasta} · 5 fases\n`);
console.log("fase   actual: CAGR / caída / MAR      suelo 8%: CAGR / caída / MAR     diferencia");
for (let k = 0; k < FASES.length; k++) {
  const a = base[k], b = cand[k];
  console.log(`${String(FASES[k]).padStart(4)}   ${String(a.cagr).padStart(5)}% / ${String(a.maxDD).padStart(5)}% / ${String(a.mar).padStart(5)}        ${String(b.cagr).padStart(5)}% / ${String(b.maxDD).padStart(5)}% / ${String(b.mar).padStart(5)}      ${pp(b.cagr - a.cagr)} · caída ${pp(b.maxDD - a.maxDD)}`);
}
const m = (arr, k) => mean(arr.map((x) => x[k]));
const dC = cand.map((x, k) => x.cagr - base[k].cagr), dD = cand.map((x, k) => x.maxDD - base[k].maxDD);
const g = {
  S1: mean(dC) >= -1.0 && Math.min(...dC) >= -3.0,
  S2: mean(dD) <= 1.0 && Math.max(...dD) <= 3.0,
  S3: m(cand, "mar") - m(base, "mar") >= -0.05,
};
console.log(`\nmedia  ${m(base, "cagr").toFixed(1)}% / ${m(base, "maxDD").toFixed(1)}% / ${m(base, "mar").toFixed(2)}        ${m(cand, "cagr").toFixed(1)}% / ${m(cand, "maxDD").toFixed(1)}% / ${m(cand, "mar").toFixed(2)}`);
console.log(`S1 rentabilidad ${ok(g.S1)} (media ${pp(mean(dC))}, peor fase ${pp(Math.min(...dC))}; se admite −1,0 de media y −3,0 en una fase)`);
console.log(`S2 caída ${ok(g.S2)} (media ${pp(mean(dD))}, peor fase ${pp(Math.max(...dD))}; se admite +1,0 de media y +3,0 en una fase)`);
console.log(`S3 MAR ${ok(g.S3)} (${(m(cand, "mar") - m(base, "mar")).toFixed(2)}; se admite −0,05)`);

// S4 recuento (con el suelo actual, que es quien puede elegir esos valores)
const bv = base[0].bajaVol;
const entradas = new Map();
for (const x of base) for (const e of x.bajaVol.entradas) entradas.set(`${e.fecha}|${e.sym}`, e);
const lista = [...entradas.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
console.log(`\nS4 RECUENTO (suelo actual): ${bv.diasValor} días-valor elegibles con volatilidad entre el 2% y el 8% (${bv.valores.length} valores distintos: ${bv.valores.slice(0, 30).join(", ")}${bv.valores.length > 30 ? "…" : ""})`);
console.log(`   entradas del campeón en un valor con volatilidad < 8% (uniendo las 5 fases): ${lista.length}`);
for (const e of lista.slice(0, 40)) console.log(`   ${e.fecha}  ${e.sym.padEnd(10)} volatilidad ${(e.vol * 100).toFixed(1)}% · peso ${(e.peso * 100).toFixed(0)}% · 21 sesiones después: ${e.ret21 == null ? "—" : (e.ret21 >= 0 ? "+" : "") + (e.ret21 * 100).toFixed(1) + "%"}`);
const pasa = g.S1 && g.S2 && g.S3;
console.log(`\nVEREDICTO: ${pasa ? "NO DAÑA → NOMINADO (semana 1 de 2); no se implementa hoy" : "NO PASA → cerrado; queda el aviso del panel"}`);
fs.writeFileSync("backtests/supreme-estudio-suelo-vol.json", JSON.stringify({
  ranAt: new Date().toISOString(), campeon: "b200_r21_h1.1", datos: { desde: base[0].desde, hasta: base[0].hasta, tickers: base[0].tickers }, fases: FASES,
  actual: base.map(({ bajaVol, ...x }) => x), suelo8: cand.map(({ bajaVol, ...x }) => x),
  medias: { actual: { cagr: m(base, "cagr"), maxDD: m(base, "maxDD"), mar: m(base, "mar") }, suelo8: { cagr: m(cand, "cagr"), maxDD: m(cand, "maxDD"), mar: m(cand, "mar") } },
  gates: g, pasa, recuento: { diasValor: bv.diasValor, valores: bv.valores, entradas: lista },
}, null, 1));
console.log("Guardado backtests/supreme-estudio-suelo-vol.json");
