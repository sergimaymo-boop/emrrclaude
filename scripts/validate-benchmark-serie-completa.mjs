// El SPY de referencia solo se guarda si la serie está COMPLETA, y el régimen de mercado se
// decide con una media de 200 sesiones CALENTADA (1-ene-2027).
//
// Qué pasó: Yahoo deja en blanco la última vela diaria durante unas horas tras el cierre (llega
// la fecha con volumen, pero sin precio). El 31-dic-2026 el cron de amplitud corrió a las 01:57
// UTC, recibió el SPY sin la vela del día y esa serie quedó guardada 4 horas: amplitud decía
// «S&P alcista» con el cierre del 30 cuando el del 31 ya estaba bajo su media de 200. Además el
// endpoint de régimen calculaba la EMA200 con 251 velas (sin calentar: 724,95 frente a 727,44).
//
// Prueba de comportamiento, sin red ni Redis de producción:
//   1. kvStorage.js REAL contra un Upstash simulado: una serie con la última sesión en blanco o
//      con la vela del día en curso NO produce ningún SET; una completa sí (clave v2, 4 h).
//   2. providerCascade.js REAL contra un Yahoo simulado con el hueco: la serie llega marcada
//      (gapDates) y kvStorage la rechaza; sin hueco, la acepta.
//   3. Los tres sitios que guardan el SPY pasan la información de sesión del proveedor.
//   4. /api/market-regime pide la profundidad de 2 años y responde con ella (una serie en la
//      que 1 año diría BULLISH y 2 años dicen BEARISH).
import assert from "node:assert/strict";
import { invoke, isolateFromProduction, jsonResponse, readRepoFile, repoUrl, setFetchResponder, stripComments } from "./validate-harness.mjs";

isolateFromProduction();
process.env.KV_REST_API_URL = "https://kv.validador.invalid";
process.env.KV_REST_API_TOKEN = "token-de-prueba";
process.env.ENABLE_REAL_API_CALLS = "true";

// ── Yahoo simulado ───────────────────────────────────────────────────────────
// Días laborables hasta AYER (UTC), a las 14:30 UTC; precios fijados por `serie(k, n)`.
function diasLaborables(n) {
  const out = [];
  const c = new Date(); c.setUTCHours(14, 30, 0, 0); c.setUTCDate(c.getUTCDate() - 1);
  while (out.length < n) { const d = c.getUTCDay(); if (d !== 0 && d !== 6) out.unshift(Math.floor(c.getTime() / 1000)); c.setUTCDate(c.getUTCDate() - 1); }
  return out;
}
const TS = diasLaborables(501);
const fecha = (t) => new Date(t * 1000).toISOString().slice(0, 10);
// Serie de régimen: un año a 150, 200 sesiones a 100 y las últimas 51 a 103.
//   · con 1 año (251 velas): EMA200 ≈ 101,2 → 103 queda POR ENCIMA (diría BULLISH)
//   · con 2 años (501 velas): EMA200 ≈ 105,3 → 103 queda POR DEBAJO (BEARISH)
const precio = (k) => (k < 250 ? 150 : k < 450 ? 100 : 103);
let hueco = false;              // true → la última vela llega con volumen pero sin cierre
const pedidas = [];
function chart(rango) {
  const n = rango === "2y" ? 501 : rango === "1y" ? 251 : 64;
  const desde = 501 - n;
  const ts = TS.slice(desde);
  const close = ts.map((_, i) => precio(desde + i));
  if (hueco) close[close.length - 1] = null;
  const q = { open: close.slice(), high: close.slice(), low: close.slice(), close, volume: ts.map(() => 1_000_000) };
  const fin = ts.at(-1);
  return { chart: { result: [{
    meta: { regularMarketPrice: precio(500), regularMarketTime: fin + 23400, currentTradingPeriod: { regular: { start: fin, end: fin + 23400 } } },
    timestamp: ts, indicators: { quote: [q], adjclose: [{ adjclose: close.slice() }] },
  }], error: null } };
}
const comandos = [];
setFetchResponder(async (url, init) => {
  if (url.startsWith(process.env.KV_REST_API_URL)) {
    const cuerpo = JSON.parse(init.body);
    if (Array.isArray(cuerpo[0])) { comandos.push(...cuerpo); return jsonResponse(cuerpo.map(() => ({ result: "OK" }))); }
    comandos.push(cuerpo); return jsonResponse({ result: "OK" });
  }
  const m = /finance\.yahoo\.com\/v8\/finance\/chart\/([^?]+)\?.*range=(\w+)/.exec(url);
  if (m) { pedidas.push({ simbolo: decodeURIComponent(m[1]), rango: m[2] }); return jsonResponse(chart(m[2])); }
  return undefined;
});

const kv = await import(repoUrl("api/_lib/kvStorage.js"));
const cascade = await import(repoUrl("api/_lib/providerCascade.js"));
const sets = () => comandos.filter((c) => String(c[0]).toLowerCase() === "set" && c[1] === "benchmark_spy_bars_v2");

// ── 1. kvStorage: serie completa o nada ──────────────────────────────────────
const barras = [{ date: "2026-12-29", close: 736.27 }, { date: "2026-12-30", close: 729.61 }];
assert.equal(await kv.saveBenchmarkBars(barras, { gapDates: ["2026-12-31"], lastBarForming: false }), false, "última sesión en blanco: no se guarda");
assert.equal(await kv.saveBenchmarkBars(barras, { gapDates: [], lastBarForming: true }), false, "vela del día en curso: no se guarda");
assert.equal(await kv.saveBenchmarkBars([], {}), false, "serie vacía: no se guarda");
assert.equal(sets().length, 0, "ninguna de las tres ha llegado a Redis");
assert.equal(await kv.saveBenchmarkBars(barras, { gapDates: ["2026-12-24"], lastBarForming: false }), true, "un hueco ANTERIOR a la última barra no impide guardar");
assert.equal(await kv.saveBenchmarkBars(barras, { gapDates: [], lastBarForming: false }), true, "serie completa: se guarda");
assert.equal(await kv.saveBenchmarkBars(barras), true, "sin información de sesión (proveedor de respaldo): se guarda como antes");
assert.equal(sets().length, 3, "las tres completas sí llegan a Redis");
const ex = sets().at(-1); assert.equal(Number(ex[ex.findIndex((x) => String(x).toLowerCase() === "ex") + 1]), 4 * 60 * 60, "caducidad de 4 horas");
assert.equal(comandos.some((c) => c[1] === "benchmark_spy_bars"), false, "la clave antigua ya no se usa");

// ── 2. proveedor real con el hueco de Yahoo ──────────────────────────────────
hueco = true;
const conHueco = await cascade.raceBenchmarkHistory(270, {});
assert.equal(conHueco.ok, true);
assert.equal(conHueco.bars.at(-1).date, fecha(TS.at(-2)), "con el hueco, la serie acaba en la sesión anterior");
assert.deepEqual(conHueco.gapDates, [fecha(TS.at(-1))], "y el proveedor dice qué sesión viene en blanco");
assert.equal(kv.benchmarkSeriesIsCacheable(conHueco.bars, conHueco), false, "esa serie no es guardable");
hueco = false;
const sinHueco = await cascade.raceBenchmarkHistory(270, {});
assert.equal(sinHueco.bars.at(-1).date, fecha(TS.at(-1)));
assert.equal(kv.benchmarkSeriesIsCacheable(sinHueco.bars, sinHueco), true, "la serie completa y cerrada sí es guardable");

// ── 3. los tres sitios que guardan el SPY pasan la información del proveedor ──
for (const [fichero, patron] of [
  ["api/_lib/rallyBatchProcessor.js", /saveBenchmarkBars\(result\.bars,\s*result\)/],
  ["api/_lib/rallyBatchProcessorTest.js", /saveBenchmarkBars\(result\.bars,\s*result\)/],
  ["api/scan-snapshot.js", /saveBenchmarkBars\(bars,\s*spyResult\)/],
]) {
  const src = stripComments(readRepoFile(fichero));
  assert.match(src, patron, `${fichero}: guarda el SPY pasando gapDates/lastBarForming`);
  assert.equal((src.match(/saveBenchmarkBars\(/g) ?? []).length, 1, `${fichero}: un único punto de guardado`);
}

// ── 4. /api/market-regime: media de 200 calentada (2 años) ───────────────────
pedidas.length = 0;
const { handler: regimen } = await import(repoUrl("api/_lib/marketRegimeHandler.js"));
const r = await invoke(regimen, { method: "GET" });
assert.equal(r.status, 200);
assert.equal(r.body.ok, true);
assert.ok(pedidas.some((p) => p.simbolo === "SPY" && p.rango === "2y"), "pide 2 años de SPY");
assert.equal(r.body.regime, "BEARISH", "con 2 años la EMA200 (≈105,3) queda sobre el precio (103); con 1 año (≈101,2) habría dicho BULLISH");

console.log("Benchmark validation OK: el SPY incompleto o en curso no se guarda y el régimen usa la media de 200 calentada (2 años).");
