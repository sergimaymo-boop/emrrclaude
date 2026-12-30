// VER UN CAMBIO EN EL NAVEGADOR ANTES DE DESPLEGARLO (29-dic-2026)
// ================================================================
// `npm run dev` no ejecuta api/ y no tiene datos; y el navegador integrado de Claude abre un
// fichero del proyecto pero NO sirve sus ficheros hermanos (ni /assets ni JSON). Esto compone
// páginas de UN solo fichero: el paquete real de la web (el mismo código que se va a
// desplegar) + los estilos + las respuestas de /api incrustadas. Nada sale a la red y nada se
// escribe en producción: toda llamada a /api se contesta con lo guardado, o con un 404.
//
//   node scripts/verif-navegador/pagina.mjs <respuestas.json> [caso …]
//   → dist/verify/caso-<caso>.html (dist/ no va a git; el siguiente `vite build` lo borra)
//
// respuestas.json = { real: { "GET /api/x?y": { status, body } }, <caso>: { … },
//                     __localStorage: { <caso>: { clave: valor } } }
// Cada caso hereda de `real` lo que no define. La página apunta en window.__pedidas todo lo
// que la web pide (clave, cuerpo, si tenía respuesta): con una primera pasada sin respuestas
// se sabe qué hay que guardar. Receta completa: .claude/skills/verify/SKILL.md.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const [, , ficheroRespuestas, ...casosPedidos] = process.argv;
if (!ficheroRespuestas) { process.stderr.write("uso: node scripts/verif-navegador/pagina.mjs <respuestas.json> [caso …]\n"); process.exit(2); }

const dir = join(ROOT, "dist/verify");
await build({ configFile: false, root: ROOT, base: "./", plugins: [react()], logLevel: "warn",
  build: { outDir: dir, emptyOutDir: true, cssCodeSplit: false, modulePreload: false, rollupOptions: { output: { inlineDynamicImports: true } } } });

const assets = readdirSync(join(dir, "assets"));
const js = assets.filter((f) => f.endsWith(".js")), css = assets.filter((f) => f.endsWith(".css"));
if (js.length !== 1 || css.length !== 1) throw new Error(`se esperaba un .js y un .css, hay: ${assets.join(", ")}`);
const crudo = readFileSync(join(dir, "assets", js[0]), "utf8");
if (/<!--/.test(crudo)) throw new Error("el paquete contiene «<!--»: no se puede incrustar tal cual en un <script>");
const codigo = crudo.replace(/<\/script/gi, "<\\/script");
const estilos = readFileSync(join(dir, "assets", css[0]), "utf8").replace(/<\/style/gi, "<\\/style");
const respuestas = existsSync(ficheroRespuestas) ? JSON.parse(readFileSync(ficheroRespuestas, "utf8")) : { real: {} };
const incrustable = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const casos = casosPedidos.length ? casosPedidos : Object.keys(respuestas).filter((k) => !k.startsWith("__"));

for (const caso of casos.length ? casos : ["real"]) {
  const html = `<!doctype html><html lang="es"><head><meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>EMRR verificación · ${caso}</title>
<script>
window.__RESPUESTAS = ${incrustable(respuestas)};
(function () {
  var real = window.fetch.bind(window), R = window.__RESPUESTAS, caso = ${JSON.stringify(caso)};
  window.__caso = caso; window.__pedidas = [];
  var siembra = (R.__localStorage || {})[caso];
  try { localStorage.clear(); if (siembra) Object.keys(siembra).forEach(function (k) { localStorage.setItem(k, JSON.stringify(siembra[k])); }); } catch (e) { window.__sinStorage = String(e); }
  window.fetch = function (input, init) {
    var u = new URL(typeof input === "string" ? input : input.url, "https://emrr.verificacion");
    if (u.pathname.indexOf("/api/") !== 0) return real(input, init);
    var metodo = ((init && init.method) || "GET").toUpperCase();
    var clave = metodo + " " + u.pathname + u.search, corta = metodo + " " + u.pathname;
    var delCaso = R[caso] || {}, base = R.real || {};
    var f = delCaso[clave] || delCaso[corta] || base[clave] || base[corta];
    window.__pedidas.push({ clave: clave, cuerpo: init && init.body ? String(init.body).slice(0, 4000) : null, servida: !!f });
    var r = f || { status: 404, body: { ok: false, error: "SIN_RESPUESTA_GUARDADA" } };
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } }));
  };
})();
</script>
<style>${estilos}</style></head>
<body><div id="root"></div>
<script type="module">${codigo}</script>
</body></html>`;
  const destino = join(dir, `caso-${caso}.html`);
  writeFileSync(destino, html);
  process.stdout.write(`${pathToFileURL(destino).href} · ${(html.length / 1024).toFixed(0)} kB\n`);
}
