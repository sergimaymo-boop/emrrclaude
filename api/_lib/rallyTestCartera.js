/**
 * RALLY-TEST — PRECIOS PARA EL PLAN DE CARTERA (13-nov-2026, mandato de Sergi)
 * ===========================================================================
 * Para la tabla de la tarjeta "Cartera IBK": por cada ticker de la foto y del top-5
 * del último scan de Rally-Test, el CIERRE en la fecha de la foto, el cierre en la
 * fecha del scan y el último cierre disponible, más el EUR/USD de esas fechas.
 * Solo sesiones CERRADAS (la vela en curso se descarta). Si un ticker no tiene dato,
 * va con `error` y la tabla lo dice: nunca se inventa un precio.
 * Módulo propio de Rally-Test: no importa motores de otros módulos.
 *
 * CUADRE DE LA FOTO (29-dic-2026). El lector de fotos falla a veces en una fila: dos fotos
 * seguidas (3-dic y 28-dic) leyó Palo Alto como "ANT 18". La tarjeta valoraba "ANT" con el
 * precio de OTRA empresa (se probaba como valor de EE. UU.) y decía que no había Palo Alto;
 * el agente de los emails dio por buenas las 18 acciones e infló la cartera un 10%.
 * Ahora la foto se contrasta consigo misma, aquí y solo aquí (la tarjeta y el agente del Mac
 * preguntan a este módulo, así dan siempre lo mismo): Σ acciones × precio de la HORA de la
 * foto tiene que dar el valor de mercado de su cabecera (VAL.MDO.), que sí se lee bien.
 *   · símbolo que no está en el universo → no se valora, se lista como no reconocido;
 *   · fila de lectura mala conocida (OCR_ALIAS_CARTERA) → se asigna a su valor real y, si
 *     la foto no cuadra, sus acciones se DEDUCEN: lo que falta hasta el VAL.MDO. ÷ su precio;
 *   · sin fila dudosa, un decimal perdido (2028 por 20,28) se corrige solo si la cifra leída
 *     no tiene decimales y hay una única corrección que deja la foto cuadrada;
 *   · en cualquier otro caso → se dice que NO cuadra. Nunca se da por buena.
 */
import { cascadeHistory, toYahooSymbol } from "./providerCascade.js";
import { STATIC_ASSETS_BY_EXCHANGE } from "./staticUniverse.js";

const TIMEOUT_MS = 8000;
const isNum = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Lecturas del OCR que se sabe que son OTRO símbolo. La clave nunca es un valor del universo. */
export const OCR_ALIAS_CARTERA = Object.freeze({ ANT: "PANW" });
/** Tolerancia del cuadre: ±3% con precios de la hora de la foto; ±6% si solo hay cierres diarios. */
export const TOL_CUADRE_INSTANTE = 0.03;
export const TOL_CUADRE_CIERRE = 0.06;
const MAX_POSICIONES_FOTO = 40;
const TIMEOUT_5M_MS = 4500;            // deja margen para el respaldo dentro de los 10 s de Vercel
const MARGEN_EN_SESION_MS = 20 * 60_000;
/**
 * Acciones que el usuario ha CONFIRMADO mirando el bróker, por foto (clave = loadedAt).
 * Mandan sobre la lectura y sobre la deducción. Al añadir una, subir CUADRE_VERSION.
 */
export const UNIDADES_CONFIRMADAS = Object.freeze({});
/** Versión del cálculo: forma parte de la clave con la que se guarda el cuadre de una foto. */
export const CUADRE_VERSION = "v1";

/** "MU" → { providerSymbol: "MU.US", name, currency } buscando en el universo estático (prioridad EE. UU.). */
export function resolverTicker(raw) {
  const t = String(raw ?? "").trim().toUpperCase();
  if (!t) return null;
  if (t.includes(".")) {
    const [code, ex] = t.split(".");
    const a = (STATIC_ASSETS_BY_EXCHANGE[ex] ?? []).find((x) => x.Code.toUpperCase() === code);
    return { ticker: code, providerSymbol: t, name: a?.Name ?? code, currency: a?.Currency ?? (ex === "US" ? "USD" : "EUR"), enUniverso: Boolean(a) };
  }
  const orden = ["US", ...Object.keys(STATIC_ASSETS_BY_EXCHANGE).filter((e) => e !== "US")];
  for (const ex of orden) {
    const a = (STATIC_ASSETS_BY_EXCHANGE[ex] ?? []).find((x) => x.Code.toUpperCase() === t);
    if (a) return { ticker: t, providerSymbol: `${a.Code}.${ex}`, name: a.Name, currency: a.Currency ?? "USD", enUniverso: true };
  }
  // Fuera del universo: NO se valora (29-dic-2026). Antes se probaba como valor de EE. UU. y
  // "ANT" (Palo Alto mal leído) salía con el precio de otra empresa: un precio inventado.
  return { ticker: t, providerSymbol: `${t}.US`, name: t, currency: "USD", enUniverso: false };
}

function cierreEn(bars, fecha) {
  if (!fecha) return null;
  let r = null;
  for (const b of bars) { if (b.date <= fecha) r = b; else break; }
  return r ? { fecha: r.date, precio: r.close } : null;
}

async function eurusdBars() {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/EURUSD%3DX?range=1y&interval=1d", { headers: { "User-Agent": "Mozilla/5.0" }, signal: ctl.signal });
    if (!r.ok) return [];
    const res = (await r.json())?.chart?.result?.[0];
    const ts = res?.timestamp ?? [], c = res?.indicators?.quote?.[0]?.close ?? [];
    const out = [];
    for (let i = 0; i < ts.length; i++) if (isNum(c[i])) out.push({ date: new Date(ts[i] * 1000).toISOString().slice(0, 10), close: c[i] });
    return out;
  } catch { return []; } finally { clearTimeout(t); }
}

export async function buildCarteraQuotes({ tickers, fechaFoto, fechaScan }, env = {}) {
  const lista = [...new Set((tickers ?? []).map((x) => String(x).trim().toUpperCase()).filter(Boolean))].slice(0, 25);
  const foto = ISO.test(fechaFoto ?? "") ? fechaFoto : null;
  const scan = ISO.test(fechaScan ?? "") ? fechaScan : null;
  const [fx, ...hist] = await Promise.all([
    eurusdBars(),
    ...lista.map(async (raw) => {
      const r = resolverTicker(raw);
      if (!r.enUniverso) return { ...r, error: "símbolo no reconocido (no está en el universo de EMRR)" };
      try {
        const h = await cascadeHistory(r.providerSymbol, 400, env);
        let bars = (h?.ok ? h.bars : []).filter((b) => isNum(b?.close));
        if (h?.lastBarForming) bars = bars.slice(0, -1);
        if (!bars.length) return { ...r, error: "sin datos del proveedor" };
        const ult = bars.at(-1);
        return { ...r, cierreFoto: cierreEn(bars, foto), cierreScan: cierreEn(bars, scan), ultimo: { fecha: ult.date, precio: ult.close }, fuente: h.provider };
      } catch { return { ...r, error: "fallo de descarga" }; }
    }),
  ]);
  const avisos = [];
  if (!fx.length) avisos.push("EUR/USD no disponible: los importes en € de valores en dólares no se pueden calcular");
  for (const q of hist) if (q.error) avisos.push(`${q.ticker}: ${q.error}`);
  return {
    ok: hist.some((q) => !q.error),
    fechaFoto: foto, fechaScan: scan,
    eurusd: { foto: cierreEn(fx, foto), scan: cierreEn(fx, scan), ultimo: fx.length ? { fecha: fx.at(-1).date, precio: fx.at(-1).close } : null },
    precios: hist, avisos,
  };
}

// ─── CUADRE DE LA FOTO ───────────────────────────────────────────────────────

/**
 * Última vela de 5 minutos ya CERRADA en o antes del instante (sesión regular). Fuera de
 * sesión devuelve el último precio regular anterior. null si la fuente no la da (Yahoo solo
 * guarda velas de 5 min de los últimos ~60 días).
 */
async function precioEnInstante(yahooSymbol, instanteMs) {
  const p2 = Math.floor(instanteMs / 1000) + 60;
  const p1 = p2 - 6 * 86400;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_5M_MS);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?period1=${p1}&period2=${p2}&interval=5m&includePrePost=false`;
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", accept: "application/json" }, signal: ctl.signal });
    if (!r.ok) return null;
    const res = (await r.json())?.chart?.result?.[0];
    const ts = res?.timestamp ?? [], c = res?.indicators?.quote?.[0]?.close ?? [];
    let out = null;
    for (let i = 0; i < ts.length; i++) {
      const fin = (ts[i] + 300) * 1000;
      if (isNum(c[i]) && fin <= instanteMs + 60_000) out = { utc: new Date(fin).toISOString(), precio: c[i], enSesion: instanteMs - fin <= MARGEN_EN_SESION_MS };
    }
    return out;
  } catch { return null; } finally { clearTimeout(t); }
}

/** Las filas de la foto → posiciones del universo (con el alias de lecturas malas) + lo no reconocido. */
export function resolverPosicionesFoto(posiciones) {
  const limpias = (posiciones ?? [])
    .map((p) => ({ simbolo: String(p?.simbolo ?? "").trim().toUpperCase(), unidades: Number(p?.unidades) }))
    .filter((p) => p.simbolo && Number.isFinite(p.unidades) && p.unidades > 0)
    .slice(0, MAX_POSICIONES_FOTO);
  const leidos = new Set(limpias.map((p) => p.simbolo));
  const filas = [], noReconocidos = [];
  for (const p of limpias) {
    const alias = OCR_ALIAS_CARTERA[p.simbolo];
    // El alias solo vale si su valor real no está ya bien leído en la misma foto.
    const usaAlias = Boolean(alias) && !leidos.has(alias);
    const r = resolverTicker(usaAlias ? alias : p.simbolo);
    if (!r?.enUniverso) { noReconocidos.push(p); continue; }
    const ya = filas.find((f) => f.ticker === r.ticker);
    if (ya) { ya.unidadesLeidas += p.unidades; ya.unidades += p.unidades; continue; }
    filas.push({ ticker: r.ticker, providerSymbol: r.providerSymbol, name: r.name, currency: r.currency,
      simboloLeido: p.simbolo, unidadesLeidas: p.unidades, unidades: p.unidades, dudosa: usaAlias, estado: "LEIDA" });
  }
  return { filas, noReconocidos };
}

const eurosTxt = (v) => `${Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")} €`;
const udsTxt = (v) => String(+Number(v).toFixed(4)).replace(".", ",");
const pctTxt = (v) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1).replace(".", ",")}%`;

/**
 * Función PURA. Contrasta las posiciones leídas con el valor de mercado de la propia foto.
 *   posiciones: [{ simbolo, unidades }] tal como las dio el lector
 *   precios:    { TICKER: { precio } } — precio de la hora de la foto (en la divisa del valor)
 *   eurusd:     EUR/USD de esa hora · valMdoEur: VAL.MDO. de la cabecera
 * Devuelve { posiciones, noReconocidos, cuadre: { cuadra: true|false|null, … }, notas }.
 * cuadra = null → no se ha podido contrastar (falta el valor de la foto o algún precio).
 */
export function cuadrarFoto({ posiciones, valMdoEur, precios, eurusd, tolerancia = TOL_CUADRE_INSTANTE, confirmadas = null }) {
  const { filas, noReconocidos } = resolverPosicionesFoto(posiciones);
  const notas = [];
  for (const f of filas) {
    const u = Number(confirmadas?.[f.ticker]);
    if (Number.isFinite(u) && u > 0) { f.unidades = u; f.estado = "CONFIRMADA"; f.dudosa = false; }
  }
  const fx = (cur) => (cur === "EUR" ? 1 : cur === "USD" ? (isNum(eurusd) ? eurusd : null) : null);
  const valor = (f, uds = f.unidades) => {
    const px = precios?.[f.ticker]?.precio, k = fx(f.currency);
    return isNum(px) && isNum(k) ? (uds * px) / k : null;
  };
  const total = () => filas.reduce((s, f) => s + (valor(f) ?? 0), 0);
  const salida = (cuadra, extra = {}) => ({
    posiciones: filas.map(({ dudosa, ...f }) => ({ ...f, valorFotoEur: valor(f) })),
    noReconocidos,
    cuadre: { valorFotoEur: isNum(valMdoEur) ? valMdoEur : null, valorCalculadoEur: total(), desvioPct: isNum(valMdoEur) ? total() / valMdoEur - 1 : null, tolerancia, cuadra, ...extra },
    notas,
  });
  const leidosSinReconocer = noReconocidos.map((p) => `${p.simbolo} ${udsTxt(p.unidades)}`).join(" · ");
  if (leidosSinReconocer) notas.push(`Símbolos de la foto que no se reconocen y no entran en el cálculo: ${leidosSinReconocer}`);
  if (!isNum(valMdoEur)) {
    notas.push("La foto no trae su valor de mercado (VAL.MDO.): las acciones leídas no se han podido contrastar");
    return salida(null);
  }
  const sinPrecio = filas.filter((f) => valor(f) == null).map((f) => f.ticker);
  if (sinPrecio.length) {
    notas.push(`Sin precio de la hora de la foto para ${sinPrecio.join(", ")}: las acciones leídas no se han podido contrastar`);
    return salida(null);
  }
  const desvio = () => total() / valMdoEur - 1;
  if (Math.abs(desvio()) <= tolerancia) return salida(true);

  const dudosas = filas.filter((f) => f.dudosa);
  if (dudosas.length === 1) {
    // Una fila de lectura mala conocida. Sus acciones leídas no valen: salen del valor de la
    // foto (lo que falta hasta el VAL.MDO. ÷ su precio). Esto se hace ANTES de sospechar de
    // las demás filas: el 3-dic, dividir CRWD entre 10 también "cuadraba" por casualidad.
    const f = dudosas[0];
    const resto = total() - valor(f);
    if (Math.abs(resto / valMdoEur - 1) <= tolerancia) {
      // Las demás posiciones ya dan el valor de la foto: esa fila es ruido, no una posición.
      filas.splice(filas.indexOf(f), 1);
      noReconocidos.push({ simbolo: f.simboloLeido, unidades: f.unidadesLeidas });
      notas.push(`«${f.simboloLeido} · ${udsTxt(f.unidadesLeidas)}» de la foto no es una posición: las demás ya suman el valor de mercado de la foto`);
      return salida(true);
    }
    const exactas = ((valMdoEur - resto) * fx(f.currency)) / precios[f.ticker].precio;
    const uds = f.currency === "USD" ? Math.round(exactas * 100) / 100 : Math.round(exactas);
    if (Number.isFinite(uds) && uds > 0) {
      notas.push(`${f.ticker}: esa fila de la foto se lee mal («${f.simboloLeido} · ${udsTxt(f.unidadesLeidas)} acciones» no cuadra con el valor de mercado de la foto, ${eurosTxt(valMdoEur)}); se usan ${udsTxt(uds)} acciones, deducidas de ese valor. Confirma en el bróker cuántas son`);
      f.unidades = uds;
      f.estado = "DEDUCIDA";
      if (Math.abs(desvio()) <= tolerancia) return salida(true);
      f.unidades = f.unidadesLeidas;      // (acciones enteras en Europa: el redondeo puede no cuadrar)
      f.estado = "LEIDA";
      notas.pop();
    }
  } else if (dudosas.length === 0) {
    // Decimal perdido (2028 por 20,28): solo puede haberle pasado a una cifra leída SIN
    // decimales, y solo se corrige si hay UNA única forma de dejar la foto cuadrada.
    const candidatas = [];
    for (const f of filas) {
      if (f.estado !== "LEIDA" || !Number.isInteger(f.unidadesLeidas)) continue;
      for (const k of [10, 100, 1000]) {
        const err = Math.abs((total() - valor(f) + valor(f, f.unidades / k)) / valMdoEur - 1);
        if (err <= tolerancia) candidatas.push({ f, k });
      }
    }
    if (candidatas.length === 1) {
      const { f, k } = candidatas[0];
      notas.push(`${f.ticker}: la foto dice ${udsTxt(f.unidades)} acciones y no cuadra con su valor de mercado; se usan ${udsTxt(f.unidades / k)} (decimal perdido en la lectura)`);
      f.unidades = f.unidades / k;
      f.estado = "DECIMAL";
      return salida(true);
    }
  }

  // No cuadra y no se puede arreglar con seguridad: se dice. Nunca se da por buena.
  const d = desvio();
  notas.push(`⚠ La foto NO cuadra con su propio valor de mercado: las posiciones leídas suman ${eurosTxt(total())} y la foto marca ${eurosTxt(valMdoEur)} (${pctTxt(d)}). ${d < 0 ? (noReconocidos.length ? "Falta alguna posición entre los símbolos no reconocidos. " : "Falta alguna posición en la foto o alguna se ha leído de menos. ") : "Alguna posición se ha leído de más (una coma perdida, por ejemplo). "}El resultado y las órdenes NO son fiables hasta corregirlo`);
  return salida(false);
}

/**
 * Cuadre completo de una foto: { loadedAt, valMdoEur, navEur, cashEur, positions: [{ symbol, quantity }] }.
 * Precios de la hora de la foto (velas de 5 min); si no los hay, cierre diario de su fecha
 * con tolerancia más ancha. Solo lectura.
 */
export async function buildCuadreFoto(foto, env = {}) {
  const loadedAt = typeof foto?.loadedAt === "string" ? foto.loadedAt : null;
  const instante = loadedAt ? Date.parse(loadedAt) : NaN;
  if (!Number.isFinite(instante)) return { ok: false, error: "FOTO_SIN_FECHA" };
  const fecha = new Date(instante).toISOString().slice(0, 10);
  const posiciones = (foto?.positions ?? []).map((p) => ({ simbolo: p?.symbol, unidades: Number(p?.quantity) }));
  const { filas } = resolverPosicionesFoto(posiciones);
  const precioDe = async (f) => {
    const vivo = await precioEnInstante(toYahooSymbol(f.providerSymbol), instante);
    if (vivo) return { utc: vivo.utc, precio: vivo.precio, metodo: vivo.enSesion ? "5m" : "ultimo" };
    try {
      const h = await cascadeHistory(f.providerSymbol, 400, env);
      let bars = (h?.ok ? h.bars : []).filter((b) => isNum(b?.close));
      if (h?.lastBarForming) bars = bars.slice(0, -1);
      const c = cierreEn(bars, fecha);
      return c ? { utc: null, fecha: c.fecha, precio: c.precio, metodo: "cierre" } : null;
    } catch { return null; }
  };
  const [fxVivo, ...px] = await Promise.all([precioEnInstante("EURUSD=X", instante), ...filas.map(precioDe)]);
  let eurusd = fxVivo ? { utc: fxVivo.utc, precio: fxVivo.precio, metodo: "5m" } : null;
  if (!eurusd) {
    const c = cierreEn(await eurusdBars(), fecha);
    if (c) eurusd = { utc: null, fecha: c.fecha, precio: c.precio, metodo: "cierre" };
  }
  const precios = {};
  filas.forEach((f, i) => { if (px[i]) precios[f.ticker] = px[i]; });
  // "5m" = precio de la hora de la foto con el mercado abierto · "ultimo" = la foto se hizo con
  // ese mercado cerrado (vale su último precio) · "cierre" = ya no hay velas de 5 min (>60 días).
  const todoInstante = eurusd?.metodo === "5m" && filas.every((f) => precios[f.ticker]?.metodo === "5m");
  const hayCierre = eurusd?.metodo === "cierre" || filas.some((f) => precios[f.ticker]?.metodo === "cierre");
  const tolerancia = todoInstante ? TOL_CUADRE_INSTANTE : TOL_CUADRE_CIERRE;
  const out = cuadrarFoto({ posiciones, valMdoEur: foto?.valMdoEur, precios, eurusd: eurusd?.precio ?? null, tolerancia, confirmadas: UNIDADES_CONFIRMADAS[loadedAt] ?? null });
  if (hayCierre && out.cuadre.cuadra != null) out.notas.push("Contrastado con cierres diarios (ya no hay precios de la hora exacta de la foto): tolerancia ±6%");
  return {
    ok: true, version: CUADRE_VERSION, loadedAt, fecha,
    navEur: isNum(foto?.navEur) ? foto.navEur : null, valMdoEur: isNum(foto?.valMdoEur) ? foto.valMdoEur : null,
    cashEur: typeof foto?.cashEur === "number" && Number.isFinite(foto.cashEur) ? foto.cashEur : null,
    eurusd, precios, metodoPrecio: todoInstante ? "5m" : hayCierre ? "cierre" : "ultimo",
    // Definitivo = contrastado con precios de la hora de la foto: se puede guardar y no cambia.
    definitivo: out.cuadre.cuadra != null && !hayCierre,
    ...out,
  };
}
