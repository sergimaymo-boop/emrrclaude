/**
 * INFORME DE LA CARTERA REAL — herramienta ÚNICA para responder a Sergi (9-sep-2026)
 * ===================================================================================
 * Nació de los dos errores del 9-sep: escribir un script nuevo en /tmp cada vez que
 * pregunta "¿cómo va?" garantizaba repetir fallos. Esto los centraliza y aplica de
 * oficio las NORMAS de la casa:
 *   · precios SOLO por scripts/precios.mjs (validado, ver su cabecera)
 *   · aritmética de cartera = MEDIA PONDERADA (nunca sumar porcentajes)
 *   · las 3 capas obligatorias: rentabilidad sobre capital invertido · movimiento de
 *     los trailings · SUELO GARANTIZADO
 *   · avisos de calidad del dato SIEMPRE visibles (mandato Sergi 9-sep: "avísame
 *     cuando las bases de datos no den bien el dato")
 *   · las cantidades negativas se muestran en % (norma: nunca pérdidas en euros)
 *
 *   node scripts/cartera-informe.mjs
 */
import { cotizar, variacionCartera, maximosDesde } from "./precios.mjs";

// Cartera real: MISMO registro que scripts/cartera_ibk_export.py (REGISTRO) tras las
// compras del 25-sep (HPE nueva, +2.000 €). base = media ponderada de cierres 8-sep y
// compra nueva; coste = precio medio real; entry = desde cuándo se persigue el máximo.
// ⚠ Tras cada rebalanceo hay que actualizar AMBOS ficheros (export.py y este).
// 13-nov-2026 (foto IBK): vendidas por su trailing INTC (30-oct), DELL (5-nov) y WDC (6-nov).
const CARTERA = [
  // 20-dic-2026: reconstruida con la foto de IBK (subida el 3-dic a las 20:25 UTC) y los precios
  // de mercado de ESE momento: las 4 posiciones bien leídas + el valor de mercado de la foto
  // (20.570 €) dan PANW = 11,63 uds (el OCR leyó "18": decimal perdido; con 18 la foto no cuadra
  // por 2.700 €). base = precio de mercado a la hora de la foto; coste real desconocido.
  { t: "MRNA", uds: 20.28,   base: 246.02, coste: 246.02, fx: 1.0815, entry: "2026-12-03" },
  { t: "DELL", uds: 11.4248, base: 376.13, coste: 376.13, fx: 1.0815, entry: "2026-12-03" },
  { t: "CRWD", uds: 12.36,   base: 271.58, coste: 271.58, fx: 1.0815, entry: "2026-12-03" },
  { t: "AMD",  uds: 8.63,    base: 490.29, coste: 490.29, fx: 1.0815, entry: "2026-12-03" },
  // 29-dic-2026: foto del 28-dic (14:55 UTC): valor de mercado 21.548 €, efectivo 326 €. El
  // lector volvió a leer Palo Alto como "ANT 18"; las otras cuatro posiciones, igual que el
  // 3-dic. Lo que falta hasta el valor de la foto da PANW ≈ 13,97 uds (11,63 + ≈2,34 compradas
  // después, a un precio que no consta: cuentan desde el precio de la hora de esa foto,
  // 498,16 $ con el EUR/USD a 1,0671 → base = coste = media ponderada 468,02, fx 1,0789).
  // El MISMO cálculo lo hace el servidor (/api/rally-test/cuadre). Pendiente de que Sergi
  // confirme en IBK el número exacto de acciones.
  { t: "PANW", uds: 13.97,   base: 468.02, coste: 468.02, fx: 1.0789, entry: "2026-12-03" },
];
// Efectivo de la última foto: se muestra solo como contexto del NAV.
const EFECTIVO_EUR = 325.94, FOTO_EFECTIVO = "28-dic-2026", TRAIL = 0.45;
// Avisos fijos de calidad que acompañan a esta cartera hasta que se confirmen.
const AVISOS_CARTERA = [
  "PANW: 13,97 acciones DEDUCIDAS del valor de mercado de la foto del 28-dic (su fila se leyó mal, como «ANT 18»); confírmalas en IBK. Su precio de referencia (468,02 $) es una media aproximada: ≈2,34 acciones se compraron después del 3-dic a un precio que no consta.",
];
const f = (x, d = 2) => `${x >= 0 ? "+" : ""}${x.toFixed(d)}%`;
const eur = (x) => `${x.toLocaleString("es-ES", { maximumFractionDigits: 0 })} €`;

const syms = CARTERA.map((p) => p.t);
const q = await cotizar([...syms, "EURUSD=X"]);
const fx = q["EURUSD=X"].precio;
const avisos = Object.values(q).flatMap((x) => x.avisos.map((a) => `${x.sym}: ${a}`));
const enCurso = Object.values(q).some((x) => !x.esCierre && x.sym !== "EURUSD=X");

console.log(`INFORME DE CARTERA · ${new Date().toLocaleString("es-ES")} · ${enCurso ? "⚠ MERCADO ABIERTO (precios en curso, no cierres)" : "cierres de sesión"}`);
console.log(`EUR/USD ${fx.toFixed(4)} · línea base: precios de la foto del 3-dic (PANW: 13,97 uds deducidas de la foto del 28-dic)\n`);

// ── CAPA 1: rentabilidad sobre el capital invertido ───────────────────────────
const vs = (campo) => variacionCartera(CARTERA.map((p) => ({ ticker: p.t, uds: p.uds, precio: q[p.t].precio, precioRef: p[campo] })), fx, fx);
const desdeBase = vs("base"), desdeCoste = vs("coste");
const hoy = variacionCartera(CARTERA.map((p) => ({ ticker: p.t, uds: p.uds, precio: q[p.t].precio, precioRef: q[p.t].cierreAnterior })), fx, fx);

console.log("① RENTABILIDAD SOBRE EL CAPITAL INVERTIDO");
console.log("ticker    uds     base 3-dic    ahora    desde base   hoy      valor      aporta hoy");
for (const p of CARTERA) {
  const b = desdeBase.filas.find((x) => x.ticker === p.t), h = hoy.filas.find((x) => x.ticker === p.t);
  console.log(`${p.t.padEnd(7)} ${String(p.uds).padStart(6)} ${p.base.toFixed(2).padStart(11)} ${q[p.t].precio.toFixed(2).padStart(9)} ${f(b.pct).padStart(11)} ${f(h.pct).padStart(8)} ${eur(b.valor).padStart(10)} ${(h.aportaPp >= 0 ? "+" : "") + h.aportaPp.toFixed(2) + " pp"}`);
}
console.log(`${"CARTERA".padEnd(14)} ${eur(desdeBase.valorRef).padStart(19)} ${eur(desdeBase.valor).padStart(9)} ${f(desdeBase.variacionPct).padStart(11)} ${f(hoy.variacionPct).padStart(8)}`);
console.log(`   (la suma de los % de hoy sería ${f(hoy.sumaPorcentajesINVALIDA)} — NO es una rentabilidad, se ignora)`);
const navHoy = desdeBase.valor + EFECTIVO_EUR;
console.log(`   NAV estimado: ${eur(navHoy)} (invertido ${eur(desdeBase.valor)} + efectivo ${eur(EFECTIVO_EUR)} de la foto del ${FOTO_EFECTIVO}) · umbral de aviso 23.500 €`);
console.log(`   Sobre el capital REALMENTE desembolsado: ${f(desdeCoste.variacionPct)}`);

// ── CAPA 2 y 3: trailings y suelo garantizado ─────────────────────────────────
console.log("\n② TRAILINGS (persiguen el MÁXIMO desde la entrada; IBK ancla al máximo intradía)   ③ SUELO GARANTIZADO si saltasen hoy");
console.log("ticker   máx.intradía (fecha)    stop     margen    suelo vs coste   le falta subir (desde el precio de hoy)");
const maxs = await maximosDesde(syms, Object.fromEntries(CARTERA.map((p) => [p.t, p.entry])));
let sueloEur = 0, costeEur = 0;
const saltados = [];
for (const p of CARTERA) {
  const m = maxs[p.t];
  if (m.saltoCierre || m.saltoIntradia) {
    // un trailing tocado ya ha saltado, aunque el precio haya rebotado después
    const c = m.saltoCierre, i = m.saltoIntradia;
    saltados.push(p.t);
    console.log(`${p.t.padEnd(7)} ⚠ TRAILING SALTADO — ${c ? `cerró el ${c.fecha.slice(5)} a ${c.cierre.toFixed(2)} (nivel ${c.nivel.toFixed(2)})` : ""}${c && i ? " · " : ""}${i ? `la orden TRAIL de IBK habría saltado el ${i.fecha.slice(5)} al tocar ${i.nivel.toFixed(2)}` : ""} · hoy ${q[p.t].precio.toFixed(2)}`);
    sueloEur += p.uds * q[p.t].precio / fx; costeEur += p.uds * p.coste / p.fx;   // ya no hay suelo: cuenta a precio de hoy
    continue;
  }
  const ancla = Math.max(m.maxIntradia, q[p.t].precio);     // el trailing solo SUBE: nunca por debajo del máximo
  const stop = ancla * (1 - TRAIL);
  sueloEur += p.uds * stop / fx; costeEur += p.uds * p.coste / p.fx;
  // 25-dic-2026: "le falta subir" se mide desde el PRECIO de hoy. Antes se medía desde el máximo
  // perseguido y se quedaba corto cuando el valor cotiza por debajo de su máximo (MRNA: 58% vs 78%).
  const faltaMax = (p.coste / (1 - TRAIL) / ancla - 1) * 100;          // ≤ 0 → el stop ya está en el coste o por encima
  const falta = (p.coste / (1 - TRAIL) / q[p.t].precio - 1) * 100;     // subida que necesita el PRECIO desde hoy
  console.log(`${p.t.padEnd(7)} ${ancla.toFixed(2).padStart(9)} (${m.fechaMaxIntradia.slice(5)}) ${stop.toFixed(2).padStart(9)} ${f((stop / q[p.t].precio - 1) * 100).padStart(9)} ${f((stop / p.coste - 1) * 100).padStart(14)}   ${faltaMax > 0 ? `${falta.toFixed(0)}%` : "YA ASEGURA GANANCIA ✓"}`);
}
if (saltados.length) console.log(`⚠ ${saltados.join(", ")}: según el protocolo de Rally-Test, al saltar un trailing se RE-ESCANEA y se reinvierte todo con los pesos nuevos. Comprueba en IBK si las órdenes TRAIL se ejecutaron y sube una foto nueva.`);
console.log(`CARTERA: si saltasen TODOS los stops hoy → ${f((sueloEur / costeEur - 1) * 100)} sobre el capital desembolsado`);

// ── CALIDAD DEL DATO (mandato de Sergi) ───────────────────────────────────────
console.log("\n④ CALIDAD DEL DATO");
if (!avisos.length) console.log("   ✅ Sin incidencias: precios validados (cierre fechado, contraste por rango y por vela de 1 minuto).");
else { console.log("   ⚠️ AVISOS DE LAS FUENTES — comunicar a Sergi:"); for (const a of avisos) console.log(`      · ${a}`); }
if (enCurso) console.log("   ℹ️ Mercado abierto: los precios cambiarán hasta el cierre. Para la línea base usar SIEMPRE cierres.");
for (const a of AVISOS_CARTERA) console.log(`   ⚠️ ${a}`);
