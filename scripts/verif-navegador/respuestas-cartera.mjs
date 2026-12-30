// Respuestas guardadas para ver la tarjeta «Cartera real IBK» con pagina.mjs (29-dic-2026).
//  · Lo que la web pide a módulos NO tocados se LEE de producción (solo GET).
//  · /api/rally-test/cuadre y /api/rally-test/cartera los contesta el CÓDIGO DEL REPO, en local,
//    con un Redis en memoria que lleva la foto real del espejo, y con precios reales de Yahoo.
// Casos: real (la foto del servidor) · nocuadra (falta una posición) · sincuadre (el servidor
// no puede contrastar: 500) · dispositivo (foto guardada en el navegador, sin espejo).
//
//   node scripts/verif-navegador/respuestas-cartera.mjs <salida.json> <pedidas.json>
//
// pedidas.json = { caso: [{ clave: "GET /api/…", cuerpo?: "…" }] }: lo que apuntó la página en
// window.__pedidas (primera pasada sin respuestas). Nunca se escribe nada en producción.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createMemoryKv, invoke, repoUrl, stubModules } from "../validate-harness.mjs";

const [, , SALIDA, PEDIDAS] = process.argv;
if (!SALIDA || !PEDIDAS) { process.stderr.write("uso: node scripts/verif-navegador/respuestas-cartera.mjs <salida.json> <pedidas.json>\n"); process.exit(2); }
const PROD = "https://emrrclaude.vercel.app";
const LOCALES = { "/api/rally-test/cuadre": "test-cuadre", "/api/rally-test/cartera": "test-cartera" };
process.env.ENABLE_REAL_API_CALLS = "true";
const kv = createMemoryKv();
await stubModules({ "api/_lib/kvStorage.js": kv.stubs });
const { default: handler } = await import(repoUrl("api/rally-scan.js"));

const pedidas = JSON.parse(readFileSync(PEDIDAS, "utf8"));
const previo = existsSync(SALIDA) ? JSON.parse(readFileSync(SALIDA, "utf8")) : {};
const out = { real: previo.real ?? {}, __localStorage: {} };

// 1) producción, solo lectura
for (const lista of Object.values(pedidas)) for (const p of lista) {
  const [metodo, ruta] = p.clave.split(" ");
  if (metodo !== "GET" || LOCALES[ruta.split("?")[0]] || out.real[p.clave]) continue;
  const r = await fetch(PROD + ruta, { headers: { accept: "application/json" } });
  let body; try { body = await r.json(); } catch { body = { ok: false, error: "NO_JSON" }; }
  out.real[p.clave] = { status: r.status, body };
  process.stdout.write(`producción  ${r.status}  ${p.clave}\n`);
}

// 2) la foto que Redis tendría guardada en cada caso
const sobre = out.real["GET /api/rally-scan/ibk-portfolio"]?.body;
const espejo = sobre?.portfolio ?? null;
if (!espejo) throw new Error("producción no devolvió la foto del espejo (GET /api/rally-scan/ibk-portfolio debe estar en pedidas.real)");
// Para el caso «nocuadra» hace falta una foto SIN fila dudosa: se toma lo que el propio código
// reconoce de la foto real y se le quita una posición.
kv.store.set("last_ibk_portfolio", espejo);
const cuadreReal = (await invoke(handler, { method: "GET", query: { action: "test-cuadre" } })).body;
const bienLeida = { ...espejo, positions: (cuadreReal?.posiciones ?? []).map((x) => ({ symbol: x.ticker, quantity: x.unidades, currency: x.currency })) };
const FOTOS = {
  real: espejo,
  sincuadre: espejo,
  nocuadra: { ...bienLeida, positions: bienLeida.positions.filter((_, i) => i !== 1) },   // sin la 2.ª posición
  dispositivo: null,
};
out.__localStorage = { dispositivo: { optimal2026_ibk_portfolio_v1: {
  positions: espejo.positions.map((x) => ({ symbol: x.symbol, name: null, quantity: x.quantity, avgCost: null, currentPrice: null, marketValue: null, unrealizedPnL: null, currency: x.currency ?? "USD" })),
  loadedAt: espejo.loadedAt, source: "IBK_PHOTO", cashBalance: espejo.cashEur, accountTotal: espejo.navEur, investedValue: espejo.valMdoEur,
} } };

// 3) el código del repo, en local
for (const [caso, lista] of Object.entries(pedidas)) {
  if (!(caso in FOTOS)) throw new Error(`caso desconocido: ${caso} (hay: ${Object.keys(FOTOS).join(", ")})`);
  out[caso] = caso === "real" ? out.real : {};
  const foto = FOTOS[caso];
  kv.store.clear();
  if (foto) kv.store.set("last_ibk_portfolio", foto);
  if (caso !== "real") out[caso]["GET /api/rally-scan/ibk-portfolio"] = foto ? { status: 200, body: { ...sobre, portfolio: foto } } : { status: 404, body: { ...sobre, ok: false, portfolio: null, error: "NO_PORTFOLIO" } };
  for (const p of lista) {
    const [metodo, ruta] = p.clave.split(" ");
    const [path, qs = ""] = ruta.split("?");
    const action = LOCALES[path];
    if (!action) continue;
    let r;
    if (caso === "sincuadre" && action === "test-cuadre") r = { status: 500, body: { ok: false, error: "INTERNAL_ERROR", app: sobre.app, endpoint: "RALLY_TEST_CUADRE", timestampUtc: new Date().toISOString() } };
    else r = await invoke(handler, { method: metodo, query: { action, ...Object.fromEntries(new URLSearchParams(qs)) }, body: p.cuerpo ? JSON.parse(p.cuerpo) : undefined });
    out[caso][p.clave] = { status: r.status, body: r.body };
    if (caso !== "real") out[caso][`${metodo} ${path}`] = out[caso][p.clave];     // por si la web lo pide con otros parámetros
    const b = r.body ?? {};
    process.stdout.write(`local [${caso}] ${r.status} ${p.clave.slice(0, 80)}` + (action === "test-cuadre" && b.cuadre ? ` · cuadra=${b.cuadre.cuadra} · ${(b.posiciones ?? []).map((x) => `${x.ticker}:${x.unidades}:${x.estado}`).join(" ")}` : "") + "\n");
  }
}
writeFileSync(SALIDA, JSON.stringify(out));
process.stdout.write(`guardado ${SALIDA} · casos: ${Object.keys(out).filter((k) => !k.startsWith("__")).join(", ")}\n`);
