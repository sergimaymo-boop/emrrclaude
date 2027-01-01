import { Redis } from "@upstash/redis";

const KV_KEY = "last_scan_snapshot";
const KV_RALLY_KEY = "last_rally_snapshot";
// Caducidad de los tres scans guardados (TOP 8, Rally Leaders, Rally-Test): 30 días.
// 29-dic-2026, decisión de Sergi (antes 7 días): con 7, una semana sin escanear dejaba los
// tres /last en 404, los paneles vacíos y a CarteraIBK y RallyWeekly sin scan (pasó el 24-dic).
// Un scan viejo no engaña a nadie: cada panel rotula su antigüedad ("hace N d · DATO ANTIGUO").
// La comprueba scripts/validate-scan-retention-30d.mjs.
const KV_TTL_SECONDS = 30 * 24 * 60 * 60;

// Singleton — create client once per cold start, not on every call
let _redis = null;

function getRedis() {
  if (_redis) return _redis;
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  _redis = new Redis({ url, token });
  return _redis;
}

export async function saveLastScanSnapshot(snapshot) {
  try {
    const redis = getRedis();
    if (!redis) return false;
    await redis.set(KV_KEY, snapshot, { ex: KV_TTL_SECONDS });
    return true;
  } catch (e) {
    console.error("[kvStorage] write failed:", e?.message ?? e);
    return false;
  }
}

export async function loadLastScanSnapshot() {
  try {
    const redis = getRedis();
    if (!redis) return null;
    const data = await redis.get(KV_KEY);
    return data ?? null;
  } catch (e) {
    console.error("[kvStorage] read failed:", e?.message ?? e);
    return null;
  }
}

// ─── Rally Leaders Engine persistence ────────────────────────────────────────

export async function saveLastRallySnapshot(snapshot) {
  try {
    const redis = getRedis();
    if (!redis) return false;
    await redis.set(KV_RALLY_KEY, snapshot, { ex: KV_TTL_SECONDS });
    return true;
  } catch (e) {
    console.error("[kvStorage] write failed:", e?.message ?? e);
    return false;
  }
}

// strict: lanza si Redis no está configurado o falla (25-sep-2026) — así /last distingue
// "no hay scan guardado" (null → 404) de "no se pudo leer el almacén" (→ 503).
export async function loadLastRallySnapshot({ strict = false } = {}) {
  try {
    const redis = getRedis();
    if (!redis) {
      if (strict) throw new Error("KV_NOT_CONFIGURED");
      return null;
    }
    const data = await redis.get(KV_RALLY_KEY);
    return data ?? null;
  } catch (e) {
    console.error("[kvStorage] read failed:", e?.message ?? e);
    if (strict) throw e;
    return null;
  }
}

// ─── RALLY-TEST (laboratorio) persistence ────────────────────────────────────
// Clave SEPARADA de la de producción: un scan de Rally-Test NUNCA sobrescribe el
// último scan de Rally Leaders (del que dependen la banda de alineación y el
// export CarteraIBK del Mac).
const KV_RALLY_TEST_KEY = "last_rally_test_snapshot";

export async function saveLastRallyTestSnapshot(snapshot) {
  try {
    const redis = getRedis();
    if (!redis) return false;
    await redis.set(KV_RALLY_TEST_KEY, snapshot, { ex: KV_TTL_SECONDS });
    return true;
  } catch (e) {
    console.error("[kvStorage] write failed:", e?.message ?? e);
    return false;
  }
}

// strict: lanza si Redis no está configurado o falla (25-sep-2026) — así /last distingue
// "no hay scan guardado" (null → 404) de "no se pudo leer el almacén" (→ 503).
export async function loadLastRallyTestSnapshot({ strict = false } = {}) {
  try {
    const redis = getRedis();
    if (!redis) {
      if (strict) throw new Error("KV_NOT_CONFIGURED");
      return null;
    }
    const data = await redis.get(KV_RALLY_TEST_KEY);
    return data ?? null;
  } catch (e) {
    console.error("[kvStorage] read failed:", e?.message ?? e);
    if (strict) throw e;
    return null;
  }
}

// ─── Caché de "motivo del movimiento" del módulo Rally (solo display) ────────
// TTL corto: la noticia relevante cambia durante la sesión. Si Redis no está,
// simplemente no hay caché y se consulta en vivo.
const KV_RALLY_NEWS_TTL = 30 * 60;

export async function saveRallyNews(scanId, payload) {
  try {
    const redis = getRedis();
    if (!redis || !scanId) return false;
    await redis.set(`rally_news:${scanId}`, payload, { ex: KV_RALLY_NEWS_TTL });
    return true;
  } catch (e) {
    console.error("[kvStorage] write failed:", e?.message ?? e);
    return false;
  }
}

export async function loadRallyNews(scanId) {
  try {
    const redis = getRedis();
    if (!redis || !scanId) return null;
    return (await redis.get(`rally_news:${scanId}`)) ?? null;
  } catch (e) {
    console.error("[kvStorage] read failed:", e?.message ?? e);
    return null;
  }
}

// ─── IBK portfolio snapshot (canal lateral de lectura externa, p.ej. Mac) ────
// Solo persistencia: NO participa en ningún cálculo de módulos (Rally/Supreme/SP500).
const KV_IBK_KEY = "last_ibk_portfolio";
const KV_IBK_TTL_SECONDS = 180 * 24 * 60 * 60; // 180 días

export async function saveLastIBKPortfolio(snapshot) {
  try {
    const redis = getRedis();
    if (!redis) return false;
    await redis.set(KV_IBK_KEY, snapshot, { ex: KV_IBK_TTL_SECONDS });
    return true;
  } catch (e) {
    console.error("[kvStorage] write failed:", e?.message ?? e);
    return false;
  }
}

export async function loadLastIBKPortfolio() {
  try {
    const redis = getRedis();
    if (!redis) return null;
    const data = await redis.get(KV_IBK_KEY);
    return data ?? null;
  } catch (e) {
    console.error("[kvStorage] read failed:", e?.message ?? e);
    return null;
  }
}

// ─── SPY Benchmark cache (4h TTL) — ensures RS is always calculable ───────────
// Clave v2 (1-ene-2027): la v1 llegó a guardar 4 h una serie con la última sesión en blanco.
const KV_SPY_KEY = "benchmark_spy_bars_v2";
// 4 h (25-sep-2026; antes 72 h): un SPY de hace 3 sesiones falseaba la fuerza relativa.
// Cada motor alinea además el SPY por fecha (copia propia en cada módulo): si aun así el SPY
// cacheado se queda atrás más de 4 días, la fuerza relativa sale null, no inventada.
const KV_SPY_TTL_SECONDS = 4 * 60 * 60;

// SERIE COMPLETA O NADA (1-ene-2027). `info` = lo que devuelve el proveedor junto a las barras
// ({ gapDates, lastBarForming }). No se guarda una serie cuya última sesión viene en blanco
// (hueco de Yahoo: fecha sin cierre POSTERIOR a la última barra válida) ni una con la vela del
// día aún en curso: durante 4 h todos los módulos habrían calculado con un SPY de otra sesión
// (visto el 1-ene-2027: amplitud decía «S&P alcista» con el cierre del 30-dic mientras el del
// 31-dic ya estaba bajo su media de 200). Sin guardar, la siguiente llamada vuelve a pedirla.
export function benchmarkSeriesIsCacheable(bars, info = {}) {
  if (!Array.isArray(bars) || bars.length === 0) return false;
  if (info?.lastBarForming === true) return false;
  const ultima = bars[bars.length - 1]?.date;
  if (Array.isArray(info?.gapDates) && typeof ultima === "string" && info.gapDates.some((d) => typeof d === "string" && d > ultima)) return false;
  return true;
}

export async function saveBenchmarkBars(bars, info = {}) {
  try {
    if (!benchmarkSeriesIsCacheable(bars, info)) return false;
    const redis = getRedis();
    if (!redis) return false;
    await redis.set(KV_SPY_KEY, { bars, cachedAtUtc: new Date().toISOString() }, { ex: KV_SPY_TTL_SECONDS });
    return true;
  } catch (e) {
    console.error("[kvStorage] write failed:", e?.message ?? e);
    return false;
  }
}

export async function loadBenchmarkBars() {
  try {
    const redis = getRedis();
    if (!redis) return null;
    const data = await redis.get(KV_SPY_KEY);
    if (!data || !Array.isArray(data.bars) || data.bars.length < 61) return null;
    return data.bars;
  } catch (e) {
    console.error("[kvStorage] read failed:", e?.message ?? e);
    return null;
  }
}

// ─── Optimal2026 persistence ──────────────────────────────────────────────────
const KV_OPTIMAL2026_KEY = "optimal2026_v1";

export async function saveOptimal2026Snapshot(snapshot) {
  try {
    const redis = getRedis();
    if (!redis) return false;
    await redis.set(KV_OPTIMAL2026_KEY, snapshot, { ex: KV_TTL_SECONDS });
    return true;
  } catch (e) {
    console.error("[kvStorage] write failed:", e?.message ?? e);
    return false;
  }
}

export async function loadOptimal2026Snapshot() {
  try {
    const redis = getRedis();
    if (!redis) return null;
    const data = await redis.get(KV_OPTIMAL2026_KEY);
    return data ?? null;
  } catch (e) {
    console.error("[kvStorage] read failed:", e?.message ?? e);
    return null;
  }
}

// ─── Generic KV helpers (monetary cycle, EPS cache, etc.) ───────────────────

export async function kvGet(key) {
  try {
    const redis = getRedis();
    if (!redis) return null;
    return await redis.get(key);
  } catch (e) {
    console.error("[kvStorage] read failed:", e?.message ?? e);
    return null;
  }
}

export async function kvSet(key, value, exSeconds) {
  try {
    const redis = getRedis();
    if (!redis) return false;
    await redis.set(key, value, { ex: exSeconds });
    return true;
  } catch (e) {
    console.error("[kvStorage] write failed:", e?.message ?? e);
    return false;
  }
}

/**
 * Acquire ATÓMICO (SET NX): escribe la clave SOLO si no existe. Devuelve true si la adquirió
 * (el caller puede continuar), false si ya existía (otro proceso la tiene). Cierra la ventana de
 * carrera del patrón read-then-write. Si no hay KV o hay error → true (fail-open: ante un fallo de
 * infraestructura es preferible continuar/entregar que bloquear silenciosamente).
 */
export async function kvSetNx(key, value, exSeconds) {
  try {
    const redis = getRedis();
    if (!redis) return true;
    const res = await redis.set(key, value, { nx: true, ex: exSeconds });
    return res === "OK";
  } catch (e) {
    console.error("[kvStorage] setnx failed:", e?.message ?? e);
    return true;
  }
}

export async function kvDel(key) {
  try {
    const redis = getRedis();
    if (!redis) return false;
    await redis.del(key);
    return true;
  } catch (e) {
    console.error("[kvStorage] del failed:", e?.message ?? e);
    return false;
  }
}
