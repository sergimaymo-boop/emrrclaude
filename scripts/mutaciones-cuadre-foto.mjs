// ¿EL VALIDADOR DEL CUADRE DE LA FOTO VIGILA DE VERDAD? (30-dic-2026)
// ===================================================================
// Provoca, uno a uno, cambios dañinos en el código que contrasta la foto de la cartera
// (servidor, endpoint, tarjeta y agente del Mac) y comprueba que
// scripts/validate-cartera-cuadre-foto.mjs se pone en rojo con cada uno. Un cambio que el
// validador NO detecta es un hueco: se cierra añadiendo el caso al validador.
//
//   node scripts/mutaciones-cuadre-foto.mjs        (≈2 min; termina en error si alguno se escapa)
//
// Toca los ficheros de verdad durante unos segundos y los restaura siempre. Por eso se niega
// a correr si alguno tiene cambios sin commitear (así `git checkout` los recupera pase lo que
// pase) y NO se llama validate-*: no debe entrar en `npm run validate:all`, que corre en paralelo.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
const agente = "scripts/" + readdirSync("scripts").find((f) => f.endsWith("_ibk_export.py"));
const SERV = "api/_lib/rallyTestCartera.js", HAND = "api/rally-scan.js", TARJ = "src/components/CarteraPlan.tsx", SVC = "src/services/carteraPlan.ts";
const M = [
  ["servidor: valorar símbolos desconocidos", SERV, `      if (!r.enUniverso) return { ...r, error: "símbolo no reconocido (no está en el universo de EMRR)" };\n`, ""],
  ["servidor: dar por buenas las acciones leídas", SERV, `  if (Math.abs(desvio()) <= tolerancia) return salida(true);\n\n  const dudosas`, `  return salida(true);\n\n  const dudosas`],
  ["servidor: tolerancia del 15%", SERV, `export const TOL_CUADRE_INSTANTE = 0.03;`, `export const TOL_CUADRE_INSTANTE = 0.15;`],
  ["servidor: usar la vela de 5 min en curso", SERV, `if (isNum(c[i]) && fin <= instanteMs + 60_000)`, `if (isNum(c[i]) && ts[i] * 1000 <= instanteMs + 60_000)`],
  ["servidor: elegir entre dos correcciones iguales", SERV, `if (candidatas.length === 1) {`, `if (candidatas.length >= 1) {`],
  ["servidor: inventar posición con la fila-ruido", SERV, `if (Math.abs(resto / valMdoEur - 1) <= tolerancia) {`, `if (false) {`],
  ["servidor: decimal perdido en cifras con decimales", SERV, `if (f.estado !== "LEIDA" || !Number.isInteger(f.unidadesLeidas)) continue;`, `if (f.estado !== "LEIDA") continue;`],
  ["servidor: alias aunque el valor real ya esté leído", SERV, `const usaAlias = Boolean(alias) && !leidos.has(alias);`, `const usaAlias = Boolean(alias);`],
  ["servidor: decimal perdido ANTES que la fila dudosa", SERV, `  const dudosas = filas.filter((f) => f.dudosa);\n`,
    `  { const cs = []; for (const f of filas) { if (f.estado !== "LEIDA" || !Number.isInteger(f.unidadesLeidas)) continue; for (const k of [10, 100, 1000]) { if (Math.abs((total() - valor(f) + valor(f, f.unidades / k)) / valMdoEur - 1) <= tolerancia) cs.push({ f, k }); } }\n    if (cs.length === 1) { cs[0].f.unidades /= cs[0].k; cs[0].f.estado = "DECIMAL"; return salida(true); } }\n  const dudosas = filas.filter((f) => f.dudosa);\n`],
  ["servidor: corregir otra fila con una dudosa sin resolver", SERV, `} else if (dudosas.length === 0) {`, `}\n  {`],
  ["endpoint: guardar un cuadre no definitivo", HAND, `if (esEspejo && out.definitivo) await kvSet(`, `if (esEspejo) await kvSet(`],
  ["endpoint: servir lo guardado a otra foto", HAND, `if (esEspejo && foto.loadedAt) {`, `if (foto.loadedAt) {`],
  ["endpoint: tratar la foto del dispositivo como el espejo", HAND, `if (!espejo || !body.loadedAt || body.loadedAt !== espejo.loadedAt) { foto = body; esEspejo = false; }`, ``],
  ["endpoint: aceptar un cuerpo inválido", HAND, `if (invalidReason) return sendJson(res, 400, { ok: false, error: invalidReason }, 'RALLY_TEST_CUADRE');`, ``],
  ["agente: una cifra deducida cuenta como venta", agente, `if ahora > 0 and t in deducidas:`, `if False:`],
  ["agente: adoptar una foto que no cuadra", agente, `    if cuadra is False:\n        calidad.append("⚠ Foto de IBK NO adoptada`, `    if False:\n        calidad.append("⚠ Foto de IBK NO adoptada`],
  ["agente: valoración que puede repetirse", agente, `toca_diaria = tras_cierre and (state.get("lastValuationDate") or "") < sesion`, `toca_diaria = tras_cierre and state.get("lastValuationDate") != sesion`],
  ["agente: aceptar símbolos fuera del registro", agente, `        if t not in REGISTRO:\n            ignorados.append(`, `        if False:\n            ignorados.append(`],
  ["tarjeta: órdenes con una foto que no cuadra", TARJ, `const ordenesFiables = cuadra === true || (cuadra === null && sinPrecioEnFoto.length === 0);`, `const ordenesFiables = true;`],
  ["tarjeta: cifra parcial presentada como resultado", TARJ, `              : sinPrecioEnFoto.length > 0\n`, `              : false\n`],
  ["web: aceptar una respuesta del cuadre con otra forma", SVC, `  if (!okForma) throw new Error("CUADRE_INVALIDO");\n`, ``],
];
const corre = () => spawnSync("node", ["scripts/validate-cartera-cuadre-foto.mjs"], { encoding: "utf8" }).status === 0;
const sucios = spawnSync("git", ["status", "--porcelain", "--", ...new Set(M.map((m) => m[1]))], { encoding: "utf8" }).stdout.trim();
if (sucios) { console.log("hay cambios sin commitear en los ficheros que se van a tocar; commitea o guarda antes:\n" + sucios); process.exit(2); }
if (!corre()) { console.log("el validador no está en verde antes de empezar"); process.exit(2); }
let det = 0, no = 0, omit = 0;
for (const [nombre, fichero, de, a] of M) {
  if (de == null) { omit++; continue; }
  const original = readFileSync(fichero, "utf8");
  const n = original.split(de).length - 1;
  if (n !== 1) { console.log(`?? ancla no única (${n}) — ${nombre}`); omit++; continue; }
  writeFileSync(fichero, original.replace(de, a));
  let verde;
  try { verde = corre(); } finally { writeFileSync(fichero, original); }
  if (readFileSync(fichero, "utf8") !== original) throw new Error("no restaurado: " + fichero);
  if (verde) { no++; console.log(`✗ NO DETECTADA — ${nombre}`); } else { det++; console.log(`✓ detectada — ${nombre}`); }
}
const verdeAlFinal = corre();
console.log(`\n${det} detectadas · ${no} sin detectar · ${omit} omitidas · validador tras restaurar: ${verdeAlFinal ? "verde" : "ROJO"}`);
process.exit(no === 0 && omit === 0 && verdeAlFinal ? 0 : 1);
