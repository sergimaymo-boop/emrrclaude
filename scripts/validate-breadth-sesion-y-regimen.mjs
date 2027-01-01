// Amplitud de mercado y Optimal Supreme dicen DE QUÉ SESIÓN son sus cierres y deciden el
// régimen del S&P con una media de 200 sesiones calentada (1-ene-2027).
//
// Qué pasó: el 31-dic-2026 el cron diario corrió a las 01:57 UTC; Yahoo no servía aún la vela
// del día y los dos paneles se calcularon con los cierres del 30 mostrando solo la hora del
// cálculo. Además el régimen salía de 251 velas de SPY (EMA200 sin calentar): en el MISMO
// cálculo amplitud decía «alcista» y Optimal «defensivo».
//
// Prueba de comportamiento: el handler VIVO de /api/market-breadth (inicio + continuaciones)
// con históricos sintéticos, sin red ni Redis. Se comprueba:
//   1. `sessionDates` = la fecha de la última vela MÁS FRECUENTE en cada región, contando TODOS
//      los lotes (la cuenta viaja en el token), en la respuesta de amplitud, en el GET cacheado
//      y en el snapshot de Optimal con candidatos.
//   2. El régimen usa la serie de 2 años del histórico de SPY (no la de 1 año del SPY de
//      referencia): con una serie en la que 1 año diría «alcista» y 2 años «bajista», amplitud
//      publica spyBullish:false y Optimal RISK_OFF — los dos coinciden.
//   3. Si el histórico profundo no llega, se usa la serie de 1 año como antes (no se rompe).
import assert from "node:assert/strict";
import { ALL_CLOSED_UTC, invoke, loadOperableUniverse, prepareScanFixtures, repoUrl, syntheticBars, symbolTrend, withFrozenNow } from "./validate-harness.mjs";

const fixture = await prepareScanFixtures();
const LOTE = 50;
const universo = (await loadOperableUniverse()).map((x) => x.providerSymbol);
const nLotes = Math.ceil(universo.length / LOTE);
assert.ok(nLotes >= 4, "el universo ocupa varios lotes");
const regionDe = (sym) => (/\.US$/i.test(sym) || !sym.includes(".") ? "USA" : "Europe");

// Cada LOTE lleva su propia fecha de última vela: el 1.º la más reciente y cada lote siguiente
// un día laborable anterior distinto. Así la fecha más frecuente depende de contar TODOS los
// lotes: si el inicio no metiese su cuenta en el token, o una continuación la perdiese, o se
// publicase la del último lote, saldría otra fecha.
const FIN = "2026-06-05";
const fechasLote = syntheticBars({ count: nLotes, endDate: FIN }).map((b) => b.date).reverse();   // [FIN, día anterior, …]
const loteDe = new Map(universo.map((sym, k) => [sym, Math.floor(k / LOTE)]));
const fechaDe = (sym) => fechasLote[loteDe.get(sym) ?? 0];
// Fecha esperada por región, con la misma regla que producción (más frecuente; a igualdad, la más reciente).
function modas(simbolos) {
  const cuenta = { USA: {}, Europe: {} };
  for (const s of simbolos) { const r = regionDe(s), d = fechaDe(s); cuenta[r][d] = (cuenta[r][d] ?? 0) + 1; }
  const moda = (o) => { const e = Object.entries(o).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? 1 : -1)); return e.length ? e[0][0] : null; };
  return { usa: moda(cuenta.USA), europe: moda(cuenta.Europe) };
}
const ESPERADA = modas(universo);
const distinta = (a, b) => a.usa !== b.usa || a.europe !== b.europe;
assert.ok(distinta(ESPERADA, modas(universo.slice(LOTE))), "la prueba distingue un inicio que no cuenta sus fechas");
assert.ok(distinta(ESPERADA, modas(universo.slice((nLotes - 1) * LOTE))), "la prueba distingue contar solo el último lote");

// Barras con tendencia propia de cada valor y un vaivén diario de ±1% (Optimal descarta las
// series sin volatilidad: sin vaivén no habría candidatos y no se probaría su snapshot real).
function barrasDe(sym) {
  return syntheticBars({ count: 320, dailyPct: symbolTrend(sym, 0), endDate: fechaDe(sym) }).map((b, k) => {
    const f = 1 + (k % 2 ? 0.01 : -0.01);
    return { ...b, open: b.open * f, high: b.high * f, low: b.low * f, close: b.close * f };
  });
}
// Serie de régimen: un año a 150, 200 sesiones a 100 y las últimas 51 a 103.
//   1 año (251 velas): EMA200 ≈ 101,2 → 103 por ENCIMA (alcista) · 2 años: ≈ 105,3 → por DEBAJO.
const spyProfundo = syntheticBars({ count: 501, start: 100, dailyPct: 0, endDate: FIN })
  .map((b, k) => { const c = k < 250 ? 150 : k < 450 ? 100 : 103; return { ...b, open: c, high: c, low: c, close: c }; });
fixture.spyBars = spyProfundo.slice(-251);
let profundoDisponible = true;
fixture.barsFor = (sym) => (sym === "SPY.US" ? (profundoDisponible ? spyProfundo : []) : barrasDe(sym));

const { default: handler } = await import(repoUrl("api/market-breadth.js"));
async function scanCompleto() {
  return withFrozenNow(ALL_CLOSED_UTC, async () => {
    let r = await invoke(handler, { method: "POST", query: { action: "start" }, body: {} });
    let pasos = 1;
    while (r.body?.isFinal === false && r.body?.breadthToken && pasos < 40) {
      r = await invoke(handler, { method: "POST", query: { action: "continue" }, body: { breadthToken: r.body.breadthToken } });
      pasos++;
    }
    return { r, pasos };
  });
}

// ── 1 y 2: scan completo con la serie profunda disponible ────────────────────
const a = await scanCompleto();
assert.equal(a.r.status, 200, "el scan de amplitud termina");
assert.equal(a.r.body.isFinal, true);
assert.equal(a.pasos, nLotes, "una llamada por lote");
assert.deepEqual(a.r.body.sessionDates, ESPERADA, "amplitud dice la sesión de los cierres de cada región (la más frecuente, contando todos los lotes)");
assert.equal(a.r.body.spyBullish, false, "amplitud: régimen con la serie de 2 años (bajista); con 1 año habría dicho alcista");
const optimal = fixture.kv.store.get("optimal2026_v1");
assert.ok(optimal, "Optimal Supreme guarda su snapshot");
assert.ok(Array.isArray(optimal.items) && optimal.items.length > 0, "el snapshot de Optimal trae candidatos (se prueba la rama real, no la de caja)");
assert.deepEqual(optimal.sessionDates, ESPERADA, "Optimal dice la sesión de sus cierres");
assert.equal(optimal.regime, "RISK_OFF", "Optimal: mismo régimen que amplitud (serie de 2 años)");

// lo que se sirve después por GET lleva el mismo dato
const get = await invoke(handler, { method: "GET" });
assert.deepEqual(get.body.sessionDates, ESPERADA, "el GET cacheado conserva la sesión de los datos");

// ── 3: sin serie profunda, se usa la de 1 año (comportamiento anterior, sin romper) ──
profundoDisponible = false;
const b = await scanCompleto();
assert.equal(b.r.body.isFinal, true);
assert.equal(b.r.body.spyBullish, true, "sin serie profunda decide con la de 1 año, como antes");
assert.equal(fixture.kv.store.get("optimal2026_v1").regime, "RISK_ON");
assert.deepEqual(b.r.body.sessionDates, ESPERADA);

// ── 4: el histórico (oscilador McClellan y aciertos) guarda UN registro por sesión ──
// Dos scans completos de la misma sesión (a y b) no pueden dejar dos registros; y un registro
// antiguo sin sesión, calculado el mismo día, también se sustituye. Uno de otra sesión se queda.
const hist = fixture.kv.store.get("market_breadth_history_v1");
assert.ok(Array.isArray(hist) && hist.length === 1, `un solo registro tras dos scans de la misma sesión (hay ${hist?.length})`);
assert.equal(hist[0].session, ESPERADA.usa, "el registro dice de qué sesión es");
fixture.kv.store.set("market_breadth_history_v1", [
  { timestampUtc: "2026-06-03T21:31:00.000Z", session: "2026-06-03", adNet: 5, score: 50 },
  { timestampUtc: "2026-06-06T01:57:00.000Z", adNet: 40, score: 60 },      // antiguo, sin sesión, mismo día UTC que el reloj congelado
  { timestampUtc: "2026-06-06T03:16:00.000Z", adNet: 41, score: 61 },      // ídem (scan repetido)
]);
const c = await scanCompleto();
assert.equal(c.r.body.isFinal, true);
const hist2 = fixture.kv.store.get("market_breadth_history_v1");
assert.deepEqual(hist2.map((h) => h.session ?? "sin"), ["2026-06-03", ESPERADA.usa], "los repetidos del día se sustituyen; la sesión anterior se conserva");

console.log("Breadth validation OK: amplitud y Optimal publican la sesión de sus cierres y deciden el régimen con la media de 200 calentada.");
