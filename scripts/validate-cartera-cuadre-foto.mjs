// La foto de la cartera se contrasta CONSIGO MISMA antes de valorar nada (29-dic-2026).
// Fallo real: el lector de fotos leyó Palo Alto como "ANT 18" en dos fotos seguidas (3-dic y
// 28-dic). La tarjeta de la web valoraba "ANT" con el precio de OTRA empresa (lo probaba como
// valor de EE. UU.) y decía que no había Palo Alto; el agente de los emails dio por buenas
// las 18 acciones y sus cinco valoraciones del 28 y 29-dic salieron infladas un 10%.
// Qué se vigila aquí, por comportamiento y sin red:
//   · Σ acciones × precio de la hora de la foto = valor de mercado de su cabecera (±3%);
//   · un símbolo que no está en el universo NUNCA se valora ni se pide al proveedor;
//   · la fila mal leída se asigna a su valor real y sus acciones se DEDUCEN del valor de la
//     foto (28-dic → 13,97 · 3-dic → 11,63), nunca se dan por buenas las leídas;
//   · decimal perdido (2028 por 20,28) corregido; foto que no cuadra → se dice y no se arregla;
//   · el endpoint /api/rally-test/cuadre: sobre completo, guarda el resultado del espejo y
//     no vuelve a pedir precios; la foto de un dispositivo no se guarda;
//   · el agente del Mac: toma las acciones del cuadre, no confunde una cifra deducida con una
//     venta, no adopta una foto que no cuadra y solo envía valoraciones hacia delante;
//   · la tarjeta: aplica el cuadre y solo enseña órdenes con una cartera fiable.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  assertEnvelope, captureFetch, createMemoryKv, ensureBrowserGlobals, importFrontend, invoke, isolateFromProduction,
  jsonResponse, readRepoFile, repoPath, repoUrl, setFetchResponder, stubModules, stripComments,
} from "./validate-harness.mjs";

isolateFromProduction();
const kv = createMemoryKv();
await stubModules({ "api/_lib/kvStorage.js": kv.stubs });
process.env.ENABLE_REAL_API_CALLS = "true";

const {
  cuadrarFoto, resolverPosicionesFoto, resolverTicker, buildCarteraQuotes, OCR_ALIAS_CARTERA, TOL_CUADRE_INSTANTE, TOL_CUADRE_CIERRE, CUADRE_VERSION,
} = await import(repoUrl("api/_lib/rallyTestCartera.js"));
const { STATIC_ASSETS_BY_EXCHANGE } = await import(repoUrl("api/_lib/staticUniverse.js"));

// ── Las dos fotos reales (lo que dio el lector + precios de mercado de su hora) ──────────
const FOTO_28DIC = {
  loadedAt: "2026-12-28T14:55:34.256Z", navEur: 21874, valMdoEur: 21547.98, cashEur: 325.94,
  positions: [
    { symbol: "MRNA", quantity: 20.28 }, { symbol: "DELL", quantity: 11.4248 }, { symbol: "CORE", quantity: 500 },
    { symbol: "CRWD", quantity: 12.36 }, { symbol: "ANT", quantity: 18 }, { symbol: "AMD", quantity: 8.63 }, { symbol: "MICRO", quantity: 468.9 },
  ],
};
const PRECIOS_28DIC = { MRNA: 231.38, DELL: 358.51, CRWD: 255.56, PANW: 498.16, AMD: 473.43 };
const FX_28DIC = 1.067122;
const leidas = (foto) => foto.positions.map((p) => ({ simbolo: p.symbol, unidades: p.quantity }));
const precios = (tabla) => Object.fromEntries(Object.entries(tabla).map(([t, precio]) => [t, { precio }]));
const de = (r, t) => r.posiciones.find((p) => p.ticker === t);

// ── 1. Símbolos: fuera del universo no se valora; el alias nunca pisa un valor real ──────
assert.equal(resolverTicker("PANW").enUniverso, true);
assert.equal(resolverTicker("ANT").enUniverso, false, "«ANT» no está en el universo: no se valora");
assert.equal(resolverTicker("CORE").enUniverso, false);
assert.ok(Object.isFrozen(OCR_ALIAS_CARTERA));
const codigos = new Set(Object.values(STATIC_ASSETS_BY_EXCHANGE).flat().map((a) => a.Code.toUpperCase()));
for (const [leido, real] of Object.entries(OCR_ALIAS_CARTERA)) {
  assert.ok(!codigos.has(leido), `el alias «${leido}» coincide con un valor del universo: quitarlo`);
  assert.ok(codigos.has(real), `el alias apunta a «${real}», que no está en el universo`);
}
assert.ok(TOL_CUADRE_INSTANTE <= 0.03 && TOL_CUADRE_CIERRE <= 0.06, "tolerancias del cuadre: no aflojar");

// ── 2. Foto del 28-dic: cuadra con Palo Alto en 13,97 (ni 18 ni 11,63) ───────────────────
const r28 = cuadrarFoto({ posiciones: leidas(FOTO_28DIC), valMdoEur: FOTO_28DIC.valMdoEur, precios: precios(PRECIOS_28DIC), eurusd: FX_28DIC });
assert.equal(r28.cuadre.cuadra, true, "la foto del 28-dic cuadra una vez deducido Palo Alto");
assert.deepEqual(r28.posiciones.map((p) => p.ticker).sort(), ["AMD", "CRWD", "DELL", "MRNA", "PANW"]);
assert.ok(!r28.posiciones.some((p) => p.ticker === "ANT"), "«ANT» nunca es una posición");
assert.equal(de(r28, "PANW").estado, "DEDUCIDA");
assert.equal(de(r28, "PANW").simboloLeido, "ANT");
assert.equal(de(r28, "PANW").unidadesLeidas, 18);
assert.ok(Math.abs(de(r28, "PANW").unidades - 13.97) <= 0.02, `Palo Alto ≈ 13,97 (sale ${de(r28, "PANW").unidades})`);
for (const [t, u] of [["MRNA", 20.28], ["DELL", 11.4248], ["CRWD", 12.36], ["AMD", 8.63]]) {
  assert.equal(de(r28, t).unidades, u, `${t}: lo bien leído no se toca`);
  assert.equal(de(r28, t).estado, "LEIDA");
}
assert.deepEqual(r28.noReconocidos.map((p) => p.simbolo), ["CORE", "MICRO"]);
assert.ok(Math.abs(r28.cuadre.desvioPct) < 0.002, "con la cifra deducida la foto cuadra al céntimo");
assert.ok(r28.notas.some((n) => /PANW/.test(n) && /13,97/.test(n) && /Confirma en el bróker/.test(n)), "la deducción se explica y se pide confirmarla");
assert.ok(r28.notas.some((n) => /CORE 500/.test(n) && /MICRO 468,9/.test(n)), "lo no reconocido se dice");

// Sensibilidad: con las 18 leídas la foto NO cuadra (+10%), y con las 11,63 antiguas tampoco.
const valor = (uPanw) => (20.28 * 231.38 + 11.4248 * 358.51 + 12.36 * 255.56 + 8.63 * 473.43 + uPanw * 498.16) / FX_28DIC;
assert.ok(valor(18) / FOTO_28DIC.valMdoEur - 1 > 0.08, "dar por buenas las 18 infla la cartera más de un 8%");
assert.ok(valor(11.63) / FOTO_28DIC.valMdoEur - 1 < -TOL_CUADRE_INSTANTE, "con las 11,63 del 3-dic tampoco cuadra");

// ── 3. Foto del 3-dic: el mismo método da las 11,63 que se reconstruyeron a mano ─────────
const r03 = cuadrarFoto({
  posiciones: [["MRNA", 20.28], ["DELL", 11.4248], ["CORE", 500], ["CRWD", 12.36], ["ANT", 18], ["AMD", 8.63], ["MICRO", 1], ["ZF", 3], ["FT", 2], ["SP", 5]].map(([simbolo, unidades]) => ({ simbolo, unidades })),
  valMdoEur: 20570, precios: precios({ MRNA: 246.02, DELL: 376.13, CRWD: 271.58, PANW: 461.96, AMD: 490.29 }), eurusd: 1.0815,
});
assert.equal(r03.cuadre.cuadra, true);
assert.ok(Math.abs(de(r03, "PANW").unidades - 11.63) <= 0.02, `3-dic: Palo Alto ≈ 11,63 (sale ${de(r03, "PANW").unidades})`);
assert.equal(r03.noReconocidos.length, 5);
// Trampa real de esa foto: dividir CRWD entre 10 también la dejaba "cuadrada" (−0,3%). Una
// cifra leída CON decimales no ha perdido el decimal: no se toca.
assert.equal(de(r03, "CRWD").unidades, 12.36, "CRWD no se divide entre 10 por casualidad");
assert.equal(de(r03, "CRWD").estado, "LEIDA");

// ── 4. Foto bien leída: no se toca nada y no hay notas ───────────────────────────────────
const bien = FOTO_28DIC.positions.filter((p) => !["CORE", "MICRO"].includes(p.symbol)).map((p) => (p.symbol === "ANT" ? { simbolo: "PANW", unidades: 13.97 } : { simbolo: p.symbol, unidades: p.quantity }));
const rOk = cuadrarFoto({ posiciones: bien, valMdoEur: FOTO_28DIC.valMdoEur, precios: precios(PRECIOS_28DIC), eurusd: FX_28DIC });
assert.equal(rOk.cuadre.cuadra, true);
assert.ok(rOk.posiciones.every((p) => p.estado === "LEIDA"));
assert.deepEqual(rOk.notas, []);

// ── 5. Decimal perdido: 2028 por 20,28 ───────────────────────────────────────────────────
const rDec = cuadrarFoto({ posiciones: bien.map((p) => (p.simbolo === "MRNA" ? { ...p, unidades: 2028 } : p)), valMdoEur: FOTO_28DIC.valMdoEur, precios: precios(PRECIOS_28DIC), eurusd: FX_28DIC });
assert.equal(rDec.cuadre.cuadra, true);
assert.equal(de(rDec, "MRNA").estado, "DECIMAL");
assert.ok(Math.abs(de(rDec, "MRNA").unidades - 20.28) < 1e-9);
assert.ok(rDec.notas.some((n) => /MRNA/.test(n) && /decimal perdido/.test(n)));

// Dos correcciones posibles (dos cifras enteras que, divididas, cuadran igual) → no se elige.
const gemelas = [{ simbolo: "MRNA", unidades: 100 }, { simbolo: "DELL", unidades: 100 }];
const rGem = cuadrarFoto({ posiciones: gemelas, valMdoEur: 100 * 50 + 10 * 50, precios: precios({ MRNA: 50, DELL: 50 }), eurusd: 1 });
assert.equal(rGem.cuadre.cuadra, false, "con dos correcciones igual de buenas no se adivina");
assert.ok(rGem.posiciones.every((p) => p.unidades === 100));
// La fila dudosa es RUIDO (las demás ya suman el valor de la foto): no se inventa una posición.
const rRuido = cuadrarFoto({ posiciones: [...leidas(FOTO_28DIC).filter((p) => p.simbolo !== "ANT"), { simbolo: "ANT", unidades: 18 }], valMdoEur: 15023.9, precios: precios(PRECIOS_28DIC), eurusd: FX_28DIC });
assert.equal(rRuido.cuadre.cuadra, true);
assert.ok(!rRuido.posiciones.some((p) => p.ticker === "PANW"), "si las demás ya cuadran, «ANT» no es una posición");
assert.ok(rRuido.noReconocidos.some((p) => p.simbolo === "ANT"));

// ── 6. Falta una posición y no hay fila dudosa: NO cuadra y se dice (no se inventa) ──────
const rMal = cuadrarFoto({ posiciones: bien.filter((p) => p.simbolo !== "AMD"), valMdoEur: FOTO_28DIC.valMdoEur, precios: precios(PRECIOS_28DIC), eurusd: FX_28DIC });
assert.equal(rMal.cuadre.cuadra, false);
assert.ok(rMal.posiciones.every((p) => p.estado === "LEIDA"), "sin fila dudosa no se deduce nada");
assert.ok(rMal.notas.some((n) => n.startsWith("⚠") && /NO cuadra/.test(n) && /NO son fiables/.test(n)));
assert.ok(rMal.notas.some((n) => /Falta alguna posición/.test(n)), "si la suma se queda corta, el aviso dice que falta una posición");
// Una posición de más (leída con otra cifra) y sin fila dudosa: tampoco se arregla a ciegas.
const rDeMas = cuadrarFoto({ posiciones: bien.map((p) => (p.simbolo === "PANW" ? { ...p, unidades: 18 } : p)), valMdoEur: FOTO_28DIC.valMdoEur, precios: precios(PRECIOS_28DIC), eurusd: FX_28DIC });
assert.equal(rDeMas.cuadre.cuadra, false, "PANW leído directamente como 18 no cuadra y no se deduce: se avisa");
assert.equal(de(rDeMas, "PANW").unidades, 18);

// La foto del 3-dic con Palo Alto leído DIRECTAMENTE como 18 (sin fila dudosa): dividir CRWD
// (12,36, con decimales) entre 10 la dejaría "cuadrada" por casualidad. No se hace: se avisa.
const r03directo = cuadrarFoto({
  posiciones: [["MRNA", 20.28], ["DELL", 11.4248], ["CRWD", 12.36], ["PANW", 18], ["AMD", 8.63]].map(([simbolo, unidades]) => ({ simbolo, unidades })),
  valMdoEur: 20570, precios: precios({ MRNA: 246.02, DELL: 376.13, CRWD: 271.58, PANW: 461.96, AMD: 490.29 }), eurusd: 1.0815,
});
assert.equal(r03directo.cuadre.cuadra, false, "una cifra leída con decimales no ha perdido el decimal");
assert.equal(de(r03directo, "CRWD").unidades, 12.36);
assert.ok(r03directo.notas.some((n) => /leído de más/.test(n)), "si la suma se pasa, el aviso dice que algo se ha leído de más");
// Lo mismo, aislado: una única corrección posible, pero sobre una cifra leída con decimales.
const rFrac = cuadrarFoto({ posiciones: [{ simbolo: "MRNA", unidades: 55.5 }, { simbolo: "DELL", unidades: 10 }], valMdoEur: 5.55 * 100 + 10 * 30, precios: precios({ MRNA: 100, DELL: 30 }), eurusd: 1 });
assert.equal(rFrac.cuadre.cuadra, false, "«55,5» no se convierte en 5,55: el lector pierde la coma, no la mueve");
assert.equal(de(rFrac, "MRNA").unidades, 55.5);
const rEntera = cuadrarFoto({ posiciones: [{ simbolo: "MRNA", unidades: 555 }, { simbolo: "DELL", unidades: 10 }], valMdoEur: 5.55 * 100 + 10 * 30, precios: precios({ MRNA: 100, DELL: 30 }), eurusd: 1 });
assert.equal(rEntera.cuadre.cuadra, true, "«555» por 5,55 sí es un decimal perdido");
assert.ok(Math.abs(de(rEntera, "MRNA").unidades - 5.55) < 1e-9);

// La fila dudosa se resuelve ANTES de sospechar de las demás. Aquí, dividir MRNA entre 10
// también dejaría la foto cuadrada (12 × 370,37 + 10 × 500 = 1,2 × 370,37 + 18 × 500): con el
// orden cambiado saldría «MRNA 1,2 y Palo Alto 18», que es falso.
const rOrden = cuadrarFoto({ posiciones: [{ simbolo: "MRNA", unidades: 12 }, { simbolo: "ANT", unidades: 18 }], valMdoEur: 12 * 370.37 + 10 * 500, precios: precios({ MRNA: 370.37, PANW: 500 }), eurusd: 1 });
assert.equal(rOrden.cuadre.cuadra, true);
assert.equal(de(rOrden, "MRNA").unidades, 12, "una cifra bien leída no se toca mientras haya una fila dudosa sin resolver");
assert.equal(de(rOrden, "MRNA").estado, "LEIDA");
assert.equal(de(rOrden, "PANW").unidades, 10);
assert.equal(de(rOrden, "PANW").estado, "DEDUCIDA");
// Dos cosas mal a la vez (fila dudosa que no se puede deducir + un decimal perdido en otra):
// hay más de una forma de dejarla cuadrada, así que no se adivina ninguna.
const rDos = cuadrarFoto({ posiciones: [{ simbolo: "MRNA", unidades: 2028 }, { simbolo: "DELL", unidades: 10 }, { simbolo: "ANT", unidades: 18 }], valMdoEur: 20.28 * 100 + 10 * 30 + 18 * 500, precios: precios({ MRNA: 100, DELL: 30, PANW: 500 }), eurusd: 1 });
assert.equal(rDos.cuadre.cuadra, false, "con una fila dudosa que no se puede deducir no se corrige nada más: se dice que no cuadra");
assert.equal(de(rDos, "MRNA").unidades, 2028);
assert.equal(de(rDos, "PANW").estado, "LEIDA");

// ── 7. Sin valor de la foto o sin precio: no se ha podido contrastar (ni bien ni mal) ────
const rSinVal = cuadrarFoto({ posiciones: leidas(FOTO_28DIC), valMdoEur: null, precios: precios(PRECIOS_28DIC), eurusd: FX_28DIC });
assert.equal(rSinVal.cuadre.cuadra, null);
assert.equal(de(rSinVal, "PANW").unidades, 18, "sin contraste no se deduce nada");
assert.equal(de(rSinVal, "PANW").simboloLeido, "ANT", "pero la fila dudosa queda señalada");
const { AMD: _sinAmd, ...sinAmd } = PRECIOS_28DIC;
const rSinPx = cuadrarFoto({ posiciones: leidas(FOTO_28DIC), valMdoEur: FOTO_28DIC.valMdoEur, precios: precios(sinAmd), eurusd: FX_28DIC });
assert.equal(rSinPx.cuadre.cuadra, null);
assert.ok(rSinPx.notas.some((n) => /Sin precio/.test(n) && /AMD/.test(n)));

// ── 8. El alias solo vale si el valor real no está ya bien leído en la misma foto ────────
const conLosDos = resolverPosicionesFoto([...bien, { simbolo: "ANT", unidades: 18 }]);
assert.equal(conLosDos.filas.find((f) => f.ticker === "PANW").unidades, 13.97);
assert.deepEqual(conLosDos.noReconocidos.map((p) => p.simbolo), ["ANT"]);

// ── 9. Acciones confirmadas por el usuario: mandan sobre lectura y deducción ─────────────
const rConf = cuadrarFoto({ posiciones: leidas(FOTO_28DIC), valMdoEur: FOTO_28DIC.valMdoEur, precios: precios(PRECIOS_28DIC), eurusd: FX_28DIC, confirmadas: { PANW: 14 } });
assert.equal(de(rConf, "PANW").estado, "CONFIRMADA");
assert.equal(de(rConf, "PANW").unidades, 14);
assert.equal(rConf.cuadre.cuadra, true);

// ── 10. Un símbolo desconocido no se pide al proveedor (el fallo original de la tarjeta) ──
const pedidos = [];
const DIA = 86_400;
const velasDiarias = (cierre) => {
  const fin = Math.floor(Date.UTC(2026, 11, 29, 21, 0) / 1000);
  const timestamp = Array.from({ length: 320 }, (_, i) => fin - (319 - i) * DIA);
  const close = timestamp.map(() => cierre);
  return { chart: { error: null, result: [{ meta: { currency: "USD", currentTradingPeriod: { regular: { start: fin - 6.5 * 3600, end: fin } } }, timestamp,
    indicators: { quote: [{ open: close, high: close, low: close, close, volume: close.map(() => 1e6) }], adjclose: [{ adjclose: close }] } }] } };
};
// Velas de 5 min: la última AÚN no ha cerrado a la hora de la foto y lleva un precio absurdo
// (×`enCurso`): si el cálculo la usara, la foto dejaría de cuadrar.
const velas5m = (precio, instanteMs, enCurso = 1.5) => {
  const fin = Math.floor(instanteMs / 1000);
  const base = fin - (fin % 300);
  const timestamp = [base - 900, base - 600, base - 300, base];
  return { chart: { error: null, result: [{ meta: {}, timestamp, indicators: { quote: [{ close: [precio * 0.99, precio * 0.995, precio, precio * enCurso] }] } }] } };
};
const INSTANTE = Date.parse(FOTO_28DIC.loadedAt);
setFetchResponder(async (url) => {
  const m = /\/v8\/finance\/chart\/([^?]+)/.exec(url);
  if (!m) return undefined;
  const simbolo = decodeURIComponent(m[1]);
  pedidos.push({ simbolo, cincoMin: /interval=5m/.test(url) });
  if (/interval=5m/.test(url)) {
    if (simbolo === "EURUSD=X") return jsonResponse(velas5m(FX_28DIC, INSTANTE, 1));
    const px = PRECIOS_28DIC[simbolo];
    return px ? jsonResponse(velas5m(px, INSTANTE)) : jsonResponse({ chart: { result: null, error: { description: "No data found" } } }, 404);
  }
  return jsonResponse(velasDiarias(simbolo === "EURUSD=X" ? FX_28DIC : 100));
});
const quotes = await buildCarteraQuotes({ tickers: ["ANT", "CORE", "PANW"], fechaFoto: "2026-12-28", fechaScan: "2026-12-29" }, {});
assert.match(quotes.precios.find((p) => p.ticker === "ANT").error, /no reconocido/);
assert.equal(quotes.precios.find((p) => p.ticker === "ANT").cierreFoto, undefined, "«ANT» no lleva precio");
assert.ok(quotes.precios.find((p) => p.ticker === "PANW").cierreFoto, "PANW sí se valora");
assert.ok(!pedidos.some((p) => p.simbolo === "ANT" || p.simbolo === "CORE"), "al proveedor no se le pide un símbolo desconocido");

// ── 11. Endpoint /api/rally-test/cuadre ──────────────────────────────────────────────────
const { default: handler } = await import(repoUrl("api/rally-scan.js"));
const pide = (opts) => invoke(handler, { query: { action: "test-cuadre" }, ...opts });

let res = await pide({ method: "GET" });
assert.equal(res.status, 404, "sin foto guardada → 404");
assert.equal(res.body.error, "NO_PORTFOLIO");
assertEnvelope(res, "cuadre sin foto");
assert.equal((await pide({ method: "PUT" })).status, 405);

kv.store.set("last_ibk_portfolio", FOTO_28DIC);
pedidos.length = 0;
res = await pide({ method: "GET" });
assert.equal(res.status, 200);
assertEnvelope(res, "cuadre del espejo");
assert.equal(res.body.endpoint, "RALLY_TEST_CUADRE");
assert.equal(res.body.origen, "SERVIDOR");
assert.equal(res.body.guardado, false);
assert.equal(res.body.definitivo, true);
assert.equal(res.body.metodoPrecio, "5m");
assert.equal(res.body.cuadre.cuadra, true);
assert.ok(Math.abs(res.body.posiciones.find((p) => p.ticker === "PANW").unidades - 13.97) <= 0.02, "usa la última vela de 5 min YA CERRADA, no la que está en curso");
assert.equal(pedidos.filter((p) => p.cincoMin).length, 6, "cinco valores + el EUR/USD, a la hora de la foto");
assert.ok(pedidos.every((p) => p.cincoMin), "con velas de 5 min no hace falta la serie diaria");
const clave = `ibk_cuadre:${CUADRE_VERSION}:${FOTO_28DIC.loadedAt}`;
assert.ok(kv.store.has(clave), "el cuadre definitivo del espejo queda guardado");

pedidos.length = 0;
res = await pide({ method: "GET" });
assert.equal(res.body.guardado, true, "la segunda vez sale de lo guardado");
assert.equal(pedidos.length, 0, "y no vuelve a pedir precios");
assert.ok(Math.abs(res.body.posiciones.find((p) => p.ticker === "PANW").unidades - 13.97) <= 0.02);
assertEnvelope(res, "cuadre guardado");

// POST con la MISMA foto que el espejo → es el espejo. Con otra → se calcula y no se guarda.
res = await pide({ method: "POST", body: { ...FOTO_28DIC, positions: FOTO_28DIC.positions.slice(0, 2) } });
assert.equal(res.body.origen, "SERVIDOR", "misma foto que el espejo: manda lo guardado");
assert.equal(res.body.posiciones.length, 5);
const escriturasAntes = kv.writes.length;
const otra = { ...FOTO_28DIC, loadedAt: "2026-12-28T14:55:40.000Z" };
res = await pide({ method: "POST", body: otra });
assert.equal(res.status, 200);
assert.equal(res.body.origen, "DISPOSITIVO");
assert.equal(res.body.cuadre.cuadra, true);
assert.equal(kv.writes.length, escriturasAntes, "la foto de un dispositivo no se guarda en el servidor");
// Lo guardado es de la foto del espejo: una foto de dispositivo se calcula SIEMPRE con lo que trae.
const otraFecha = "2026-12-28T14:55:50.000Z";
const claveAjena = `ibk_cuadre:${CUADRE_VERSION}:${otraFecha}`;
kv.store.set(claveAjena, { ok: true, marca: "GUARDADO_DE_OTRA_FOTO", posiciones: [], noReconocidos: [], notas: [], cuadre: { cuadra: true } });
res = await pide({ method: "POST", body: { ...FOTO_28DIC, loadedAt: otraFecha } });
assert.equal(res.body.origen, "DISPOSITIVO", "a una foto de dispositivo no se le sirve un cuadre guardado");
assert.equal(res.body.marca, undefined);
assert.equal(res.body.posiciones.length, 5);
kv.store.delete(claveAjena);
res = await pide({ method: "POST", body: { positions: "no" } });
assert.equal(res.status, 400);
assertEnvelope(res, "cuadre con cuerpo inválido");
// Los límites del cuerpo se comprueban ANTES de pedir un solo precio (el endpoint no lleva clave).
pedidos.length = 0;
res = await pide({ method: "POST", body: { ...otra, positions: Array.from({ length: 51 }, () => ({ symbol: "MRNA", quantity: 1, currency: "USD" })) } });
assert.equal(res.status, 400);
assert.equal(res.body.error, "TOO_MANY_POSITIONS");
res = await pide({ method: "POST", body: { ...otra, positions: [{ symbol: "MRNA", quantity: "veinte", currency: "USD" }] } });
assert.equal(res.status, 400);
assert.equal(res.body.error, "INVALID_POSITION_QUANTITY");
res = await pide({ method: "POST", body: { ...otra, valMdoEur: "mucho" } });
assert.equal(res.status, 400);
assert.equal(res.body.error, "INVALID_VAL_MDO_EUR");
assert.equal(pedidos.length, 0, "un cuerpo inválido no llega a pedir precios");

// Sin velas de 5 min (foto de hace meses): cierres diarios, tolerancia ancha y NO se guarda.
kv.store.set("last_ibk_portfolio", { ...FOTO_28DIC, loadedAt: "2026-06-02T15:00:00.000Z" });
setFetchResponder(async (url) => {
  const m = /\/v8\/finance\/chart\/([^?]+)/.exec(url);
  if (!m) return undefined;
  if (/interval=5m/.test(url)) return jsonResponse({ chart: { result: null, error: { description: "5m data not available" } } }, 422);
  const simbolo = decodeURIComponent(m[1]);
  const px = simbolo === "EURUSD=X" ? FX_28DIC : PRECIOS_28DIC[simbolo];
  return px ? jsonResponse(velasDiarias(px)) : jsonResponse({ chart: { result: null, error: {} } }, 404);
});
const guardadasAntes = kv.store.size;
res = await pide({ method: "GET" });
assert.equal(res.status, 200);
assert.equal(res.body.metodoPrecio, "cierre");
assert.equal(res.body.definitivo, false);
assert.equal(res.body.cuadre.tolerancia, TOL_CUADRE_CIERRE);
assert.equal(res.body.cuadre.cuadra, true);
assert.ok(res.body.notas.some((n) => /cierres diarios/.test(n)));
assert.equal(kv.store.size, guardadasAntes, "un cuadre con cierres diarios no es definitivo: no se guarda");

// ── 12. La ruta existe y no ocupa una función nueva ──────────────────────────────────────
const vercel = JSON.parse(readRepoFile("vercel.json"));
assert.ok(vercel.rewrites.some((r) => r.source === "/api/rally-test/cuadre" && r.destination === "/api/rally-scan?action=test-cuadre"));

// ── 13. Tarjeta de la web: aplica el cuadre y solo enseña órdenes con cartera fiable ─────
ensureBrowserGlobals();
const { plan } = await importFrontend({ plan: "src/services/carteraPlan.ts" });
const carteraServidor = { fecha: "2026-12-28", cargadaEn: FOTO_28DIC.loadedAt, origen: "SERVIDOR", efectivoEur: 325.94, invertidoEur: 21547.98, navEur: 21874,
  posiciones: FOTO_28DIC.positions.map((p) => ({ ticker: p.symbol, unidades: p.quantity, currency: "USD" })) };
const aplicada = plan.aplicarCuadre(carteraServidor, r28);
assert.deepEqual(aplicada.posiciones.map((p) => p.ticker).sort(), ["AMD", "CRWD", "DELL", "MRNA", "PANW"]);
assert.ok(Math.abs(aplicada.posiciones.find((p) => p.ticker === "PANW").unidades - 13.97) <= 0.02);
assert.equal(aplicada.efectivoEur, 325.94);
let peticiones = captureFetch(() => jsonResponse({ ok: true, ...r28, loadedAt: FOTO_28DIC.loadedAt }));
await plan.fetchCuadreFoto(carteraServidor);
assert.deepEqual(peticiones.map((p) => [p.method, p.url]), [["GET", "/api/rally-test/cuadre"]], "foto del servidor: se contrasta allí");
peticiones = captureFetch(() => jsonResponse({ ok: true, ...r28, loadedAt: FOTO_28DIC.loadedAt }));
await plan.fetchCuadreFoto({ ...carteraServidor, origen: "DISPOSITIVO", efectivoEur: -5 });
assert.equal(peticiones[0].method, "POST");
assert.equal(peticiones[0].body.loadedAt, FOTO_28DIC.loadedAt);
assert.equal(peticiones[0].body.valMdoEur, 21547.98);
assert.equal(peticiones[0].body.cashEur, null, "un efectivo negativo no se envía (el servidor lo rechazaría entero)");
assert.equal(peticiones[0].body.positions.length, 7);
// Una respuesta con otra forma (despliegue a medias, error del servidor con ok:true…) no
// llega a la tarjeta: se trata como "no se pudo contrastar".
for (const rota of [{ ok: true }, { ok: true, posiciones: [], noReconocidos: [], notas: [] }, { ok: false, ...r28 }, { ok: true, ...r28, cuadre: { cuadra: "sí" } }, { ok: true, ...r28, posiciones: [{ ticker: "PANW", currency: "USD", unidades: -1 }] }]) {
  captureFetch(() => jsonResponse(rota));
  await assert.rejects(() => plan.fetchCuadreFoto(carteraServidor), /CUADRE_INVALIDO/, `respuesta inválida aceptada: ${JSON.stringify(rota).slice(0, 60)}`);
}
captureFetch(() => jsonResponse({ ok: false, error: "NO_PORTFOLIO" }, 404));
await assert.rejects(() => plan.fetchCuadreFoto(carteraServidor), /HTTP 404/);
const tarjeta = stripComments(readRepoFile("src/components/CarteraPlan.tsx"));
assert.match(tarjeta, /sinPrecioEnFoto\.length > 0\s*\?\s*<span[^>]*>PARCIAL/, "con posiciones sin precio el titular no puede ser una cifra parcial presentada como resultado");
assert.match(tarjeta, /fetchCuadreFoto\(base\)/, "la tarjeta contrasta la foto antes de calcular");
assert.match(tarjeta, /const ordenesFiables = cuadra === true \|\| \(cuadra === null && sinPrecioEnFoto\.length === 0\)/, "regla de órdenes fiables");
assert.match(tarjeta, /\{ordenesFiables && \(<>/, "la tabla de órdenes solo sale con cartera fiable");
assert.match(tarjeta, /NO FIABLE — la foto no cuadra/, "con la foto descuadrada el resultado no se da por bueno");

// ── 14. Agente del Mac (Python): mismas reglas ───────────────────────────────────────────
const cuadre28 = { cuadra: true, notas: r28.notas, posiciones: r28.posiciones.map(({ ticker, unidades, simboloLeido, unidadesLeidas, estado }) => ({ ticker, unidades, simboloLeido, unidadesLeidas, estado })) };
const PRUEBA_PY = String.raw`
import glob, importlib.util, json, sys
ruta = glob.glob(sys.argv[1] + "/scripts/*_ibk_export.py")[0]
spec = importlib.util.spec_from_file_location("agente", ruta)
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
c = json.loads(sys.argv[2])
vivo_mal = {"MRNA": {"units": 20.28}, "DELL": {"units": 11.4248}, "CRWD": {"units": 12.36}, "AMD": {"units": 8.63}, "PANW": {"units": 18.0}}
out = {}
cal = []
u, ded = m.unidades_desde_cuadre(c, vivo_mal, cal)
out["unidades"], out["deducidas"], out["calidad"] = u, sorted(ded), cal
out["eventos_con_deducidas"] = m.detectar_eventos(u, vivo_mal, [], ded)
out["eventos_sin_deducidas"] = m.detectar_eventos(u, vivo_mal, [], set())
sin_panw = {k: v for k, v in u.items() if k != "PANW"}
out["eventos_panw_vendido"] = m.detectar_eventos(sin_panw, vivo_mal, [], ded)
cal2 = []
out["no_cuadra"] = m.unidades_desde_cuadre({**c, "cuadra": False}, vivo_mal, cal2)[0]
out["calidad_no_cuadra"] = cal2
cal3 = []
leido = {**c, "cuadra": None, "posiciones": [dict(p, unidades=p["unidadesLeidas"], estado="LEIDA") for p in c["posiciones"]]}
out["sin_contraste"] = m.unidades_desde_cuadre(leido, {**vivo_mal, "PANW": {"units": 13.97}}, cal3)[0]
out["calidad_sin_contraste"] = cal3
cal4 = []
con_nuevo = {**c, "posiciones": c["posiciones"] + [{"ticker": "HUM", "unidades": 3.0, "simboloLeido": "HUM", "unidadesLeidas": 3.0, "estado": "LEIDA"}]}
out["con_nuevo"] = m.unidades_desde_cuadre(con_nuevo, vivo_mal, cal4)[0]
out["calidad_con_nuevo"] = cal4
out["registro_panw"] = m.REGISTRO["PANW"]["units"]
out["tablas_viejas"] = [n for n in ("OCR_ALIAS", "OCR_UNITS_FOTO") if hasattr(m, n)]
print(json.dumps(out))
`;
const py = spawnSync("python3", ["-c", PRUEBA_PY, repoPath("."), JSON.stringify(cuadre28)], { encoding: "utf8" });
assert.equal(py.status, 0, `el agente de cartera no se pudo probar: ${py.stderr?.slice(0, 600)}`);
const ag = JSON.parse(py.stdout.trim().split("\n").pop());
assert.ok(Math.abs(ag.unidades.PANW - 13.97) <= 0.02, "el agente toma las acciones del cuadre, no las 18 leídas");
assert.deepEqual(Object.keys(ag.unidades).sort(), ["AMD", "CRWD", "DELL", "MRNA", "PANW"]);
assert.deepEqual(ag.deducidas, ["PANW"]);
assert.ok(ag.calidad.some((n) => /PANW/.test(n) && /Confirma en el bróker/.test(n)), "la deducción llega al bloque de calidad del email");
assert.ok(ag.calidad.every((n) => n.startsWith("⚠")), "las notas del cuadre van como aviso");
assert.deepEqual(ag.eventos_con_deducidas, [], "una cifra deducida (18 → 13,97) NO es un salto de stop");
assert.equal(ag.eventos_sin_deducidas.length, 1, "sensibilidad: sin esa guarda habría salido un STOP falso");
assert.equal(ag.eventos_panw_vendido.length, 1, "si la posición desaparece de la foto, sí es un evento");
assert.equal(ag.eventos_panw_vendido[0][0], "STOP");
assert.equal(ag.no_cuadra, null, "una foto que no cuadra no se adopta");
assert.ok(ag.calidad_no_cuadra.some((n) => /NO adoptada/.test(n)));
assert.equal(ag.sin_contraste.PANW, 13.97, "fila dudosa sin contrastar: manda el registro, no las 18 leídas");
assert.ok(ag.calidad_sin_contraste.some((n) => /no se ha podido contrastar/.test(n)));
assert.ok(!("HUM" in ag.con_nuevo), "un valor que no está en el registro de la cartera no se valora a ciegas");
assert.ok(ag.calidad_con_nuevo.some((n) => /HUM/.test(n) && /actualizar el registro/.test(n)));
assert.ok(Math.abs(ag.registro_panw - 13.97) <= 0.02, "el registro de mano lleva las acciones de la última foto");
assert.deepEqual(ag.tablas_viejas, [], "las correcciones a mano por foto ya no existen: un solo sitio (el servidor)");
const agente = readRepoFile("scripts/cartera_ibk_export.py");
assert.match(agente, /toca_diaria = tras_cierre and \(state\.get\("lastValuationDate"\) or ""\) < sesion/, "la valoración diaria solo avanza (no repite una sesión anterior)");
assert.match(agente, /if unidades_foto and cuadra is None and finite\(foto\.get\("valMdoEur"\)\)/, "el contraste ±30% con precios de hoy queda solo como respaldo");

console.log("OK validate-cartera-cuadre-foto: la foto se contrasta con su propio valor de mercado (28-dic → PANW 13,97; 3-dic → 11,63), lo desconocido no se valora, el endpoint guarda el cuadre del espejo, y la tarjeta y el agente usan el mismo resultado");
