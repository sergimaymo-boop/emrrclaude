// Valores que Yahoo sirve con un símbolo distinto del ticker real de su bolsa, y líneas que
// Yahoo dejó de servir (29-dic-2026, decisión de Sergi tras la auditoría del 25-dic: eran los
// cuatro "tickersFallidos" de cada scan).
//   · toYahooSymbol aplica los alias (ROG.SW → ROP.SW, BT.LSE → BT-A.L) y no toca el resto;
//     Roche NUNCA se pide como RO.SW (acción al portador: otra clase, casi sin volumen);
//   · la descarga real del histórico (cascadeHistory) pide a Yahoo el símbolo del alias y
//     devuelve las velas bajo el ticker real;
//   · cada alias corresponde a un valor que SÍ está en el universo (sin alias huérfanos);
//   · las líneas muertas no vuelven: MT.PA y APAM.BR fuera; ArcelorMittal y Aperam en Ámsterdam;
//   · ningún valor repetido dentro de una bolsa y ningún par de valores que pida a Yahoo lo mismo;
//   · el plan de cartera resuelve "MT", "APAM", "ROG" y "BT" a la línea viva;
//   · las copias de Python (informe semanal y agente de cartera) llevan los MISMOS alias.
// Sin red: Yahoo se simula.
import assert from "node:assert/strict";
import { isolateFromProduction, jsonResponse, readRepoFile, repoUrl, setFetchResponder } from "./validate-harness.mjs";

isolateFromProduction();
const { toYahooSymbol, cascadeHistory, YAHOO_EQUITY_ALIASES } = await import(repoUrl("api/_lib/providerCascade.js"));
const { STATIC_ASSETS_BY_EXCHANGE } = await import(repoUrl("api/_lib/staticUniverse.js"));
const { resolverTicker } = await import(repoUrl("api/_lib/rallyTestCartera.js"));

// ── 1. Traducción a Yahoo ────────────────────────────────────────────────────
assert.ok(Object.isFrozen(YAHOO_EQUITY_ALIASES), "los alias no se pueden alterar en caliente");
assert.equal(toYahooSymbol("ROG.SW"), "ROP.SW", "Roche (bono de disfrute) se pide a Yahoo como ROP.SW");
assert.notEqual(toYahooSymbol("ROG.SW"), "RO.SW", "RO.SW es la acción al portador: otra clase, no vale");
assert.equal(toYahooSymbol("BT.LSE"), "BT-A.L", "BT Group se pide a Yahoo como BT-A.L");
for (const [real, yahoo] of [
  ["NESN.SW", "NESN.SW"], ["SHEL.LSE", "SHEL.L"], ["AAPL.US", "AAPL"], ["SIE.XETRA", "SIE.DE"],
  ["MT.AS", "MT.AS"], ["APAM.AS", "APAM.AS"], ["MC.PA", "MC.PA"], ["VIX.INDX", "^VIX"], ["MOVE.INDX", "^MOVE"],
]) assert.equal(toYahooSymbol(real), yahoo, `${real} no cambia`);

// ── 2. La descarga real usa el alias ─────────────────────────────────────────
const DIA = 86_400;
const yahooChart = (sesiones = 320) => {
  const fin = Math.floor(Date.UTC(2026, 11, 29, 16, 30) / 1000);
  const timestamp = Array.from({ length: sesiones }, (_, i) => fin - (sesiones - 1 - i) * DIA);
  const close = timestamp.map((_, i) => 100 + i * 0.1);
  return {
    chart: { error: null, result: [{
      meta: { currency: "CHF", currentTradingPeriod: { regular: { start: fin - 8 * 3600, end: fin } } },
      timestamp,
      indicators: {
        quote: [{ open: close, high: close.map((c) => c + 1), low: close.map((c) => c - 1), close, volume: close.map(() => 1_000_000) }],
        adjclose: [{ adjclose: close }],
      },
    }] },
  };
};
for (const [real, yahoo] of Object.entries(YAHOO_EQUITY_ALIASES)) {
  const pedidos = [];
  setFetchResponder(async (url) => {
    const m = /\/v8\/finance\/chart\/([^?]+)/.exec(url);
    if (!m) return undefined;                                   // cualquier otro proveedor: bloqueado
    const simbolo = decodeURIComponent(m[1]);
    pedidos.push(simbolo);
    return simbolo === yahoo ? jsonResponse(yahooChart()) : jsonResponse({ chart: { result: null, error: { description: "No data found, symbol may be delisted" } } }, 404);
  });
  const r = await cascadeHistory(real, 400, {});
  assert.equal(r.ok, true, `${real}: el histórico llega`);
  assert.equal(r.provider, "Yahoo");
  assert.ok(r.bars.length >= 300, `${real}: velas suficientes (${r.bars.length})`);
  assert.deepEqual([...new Set(pedidos)], [yahoo], `${real}: a Yahoo solo se le pide ${yahoo}`);
}
setFetchResponder(null);

// ── 3. Universo: alias con dueño, líneas muertas fuera, nada repetido ────────
const tiene = (bolsa, codigo) => (STATIC_ASSETS_BY_EXCHANGE[bolsa] ?? []).some((a) => a.Code === codigo);
for (const real of Object.keys(YAHOO_EQUITY_ALIASES)) {
  const [codigo, bolsa] = real.split(".");
  assert.ok(tiene(bolsa, codigo), `alias ${real}: el valor está en el universo`);
}
assert.equal(tiene("PA", "MT"), false, "MT.PA (línea muerta en Yahoo desde 2018) no está en el universo");
assert.equal(tiene("AS", "MT"), true, "ArcelorMittal se sigue por Ámsterdam");
assert.equal(tiene("BR", "APAM"), false, "APAM.BR (Yahoo ya no la sirve) no está en el universo");
assert.equal(tiene("AS", "APAM"), true, "Aperam se sigue por Ámsterdam");

const pedidosYahoo = new Map();
for (const [bolsa, valores] of Object.entries(STATIC_ASSETS_BY_EXCHANGE)) {
  const codigos = valores.map((a) => a.Code);
  assert.equal(new Set(codigos).size, codigos.length, `${bolsa}: ningún código repetido`);
  for (const a of valores) {
    const real = `${a.Code}.${bolsa}`;
    const y = toYahooSymbol(real);
    assert.ok(y, `${real}: tiene símbolo de Yahoo`);
    assert.equal(pedidosYahoo.has(y), false, `${real} y ${pedidosYahoo.get(y)} pedirían a Yahoo lo mismo (${y})`);
    pedidosYahoo.set(y, real);
  }
}

// ── 4. El plan de cartera resuelve a la línea viva ───────────────────────────
assert.equal(resolverTicker("MT").providerSymbol, "MT.AS");
assert.equal(resolverTicker("APAM").providerSymbol, "APAM.AS");
assert.equal(toYahooSymbol(resolverTicker("ROG").providerSymbol), "ROP.SW");
assert.equal(toYahooSymbol(resolverTicker("BT").providerSymbol), "BT-A.L");

// ── 5. Copias de Python: mismos alias y se aplican antes del sufijo ──────────
for (const [fichero, funcion] of [["scripts/rally_weekly_report.py", "to_yahoo"], ["scripts/cartera_ibk_export.py", "yahoo_symbol"]]) {
  const fuente = readRepoFile(fichero);
  const dic = /^YAHOO_ALIAS\s*=\s*(\{[^}]*\})/m.exec(fuente);
  assert.ok(dic, `${fichero}: define YAHOO_ALIAS`);
  assert.deepEqual(JSON.parse(dic[1]), { ...YAHOO_EQUITY_ALIASES }, `${fichero}: mismos alias que providerCascade.js`);
  const cuerpo = new RegExp(`def ${funcion}\\(provider_symbol[^)]*\\):\\n\\s+if provider_symbol in YAHOO_ALIAS:\\n\\s+return YAHOO_ALIAS\\[provider_symbol\\]\\n`).test(fuente);
  assert.ok(cuerpo, `${fichero}: ${funcion}() mira el alias antes de aplicar el sufijo`);
}

console.log(`Yahoo equity aliases validation OK: ${Object.keys(YAHOO_EQUITY_ALIASES).length} alias, ${pedidosYahoo.size} valores con símbolo único y las líneas muertas fuera del universo.`);
