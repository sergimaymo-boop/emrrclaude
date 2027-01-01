// Cuánto tiempo guarda Redis cada cosa (29-dic-2026, decisión de Sergi: los scans, 30 días).
//   · los TRES scans (TOP 8, Rally Leaders, Rally-Test) se guardan 30 días — con 7, una semana
//     sin escanear dejaba los /last en 404, los paneles vacíos y a los agentes del Mac sin scan;
//   · lo demás conserva su propia caducidad: cartera IBK 180 días, noticias 30 min, SPY 4 h
//     (alargar los scans no puede alargar, de rebote, un dato que debe ser fresco);
//   · cada scan va a su clave: un scan de Rally-Test no pisa el de Rally Leaders.
// Prueba de comportamiento: kvStorage.js REAL contra un Upstash simulado; se mira el comando
// SET que sale hacia Redis (clave y EX). Sin red ni Redis de producción.
import assert from "node:assert/strict";
import { isolateFromProduction, jsonResponse, repoUrl, setFetchResponder } from "./validate-harness.mjs";

isolateFromProduction();
process.env.KV_REST_API_URL = "https://kv.validador.invalid";
process.env.KV_REST_API_TOKEN = "token-de-prueba";

const comandos = [];
setFetchResponder(async (url, init) => {
  if (!url.startsWith(process.env.KV_REST_API_URL)) return undefined;
  const cuerpo = JSON.parse(init.body);
  // El cliente de Upstash agrupa los comandos (POST …/pipeline con una lista de comandos y una
  // lista de respuestas); se admite también la forma suelta (un comando, una respuesta).
  if (Array.isArray(cuerpo[0])) {
    comandos.push(...cuerpo);
    return jsonResponse(cuerpo.map(() => ({ result: "OK" })));
  }
  comandos.push(cuerpo);
  return jsonResponse({ result: "OK" });
});

const kv = await import(repoUrl("api/_lib/kvStorage.js"));
const DIA = 24 * 60 * 60;
const caducidadDe = (clave) => {
  const cmd = comandos.filter((c) => String(c[0]).toLowerCase() === "set" && c[1] === clave).at(-1);
  assert.ok(cmd, `se escribió ${clave}`);
  const i = cmd.findIndex((x) => String(x).toLowerCase() === "ex");
  assert.ok(i > 0, `${clave}: lleva caducidad (EX)`);
  return Number(cmd[i + 1]);
};

assert.equal(await kv.saveLastScanSnapshot({ scanId: "scan-x" }), true);
assert.equal(await kv.saveLastRallySnapshot({ scanId: "rally-x" }), true);
assert.equal(await kv.saveLastRallyTestSnapshot({ scanId: "rallytest-x" }), true);
for (const clave of ["last_scan_snapshot", "last_rally_snapshot", "last_rally_test_snapshot"]) {
  assert.equal(caducidadDe(clave), 30 * DIA, `${clave}: se guarda 30 días`);
}
assert.equal(new Set(comandos.map((c) => c[1])).size, 3, "cada scan va a su propia clave");

assert.equal(await kv.saveLastIBKPortfolio({ nav: 1 }), true);
assert.equal(caducidadDe("last_ibk_portfolio"), 180 * DIA, "la cartera IBK sigue en 180 días");
assert.equal(await kv.saveRallyNews("scan-1", { a: 1 }), true);
assert.equal(caducidadDe("rally_news:scan-1"), 30 * 60, "las noticias siguen en 30 minutos");
assert.equal(await kv.saveBenchmarkBars([{ date: "2026-12-29", close: 1 }]), true);
assert.equal(caducidadDe("benchmark_spy_bars_v2"), 4 * 60 * 60, "el SPY de referencia sigue en 4 horas");

console.log("Scan retention validation OK: los tres scans se guardan 30 días; cartera, noticias y SPY conservan su caducidad.");
