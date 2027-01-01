/**
 * Optimal2026Panel — ⚡ OPTIMAL SUPREME · módulo ÚNICO consolidado (24-jul-2026)
 *
 * Funcionalidades (independientes del resto del dashboard):
 *   1. Señales intraday (pullbackRisk 0-100 + acción HOLD/TIGHTEN/ROTATE/EXIT)
 *   2. Cartera IBK — CSV o FOTO (OCR local) → P&L + acción por posición
 *   3. Auto-scan 15:00 Canarias + botón de scan manual con barra de progreso
 *   4. Precios EN VIVO vs ÚLTIMO CIERRE + alarma roja si mercado abierto y precios obsoletos
 *   5. Backtest del campeón — SOLO cifras reproducibles (SUPREME_BACKTEST en optimal2026Refresh.ts)
 *
 * ⚠️ Corrección 25-sep-2026 (aprobada por Sergi): hasta hoy se publicaba "CAGR OOS 52,2% ·
 * MaxDD 26,9% · MAR 1,94" más una tabla "solo mensual 61,6% / SPY 14,7%". Ni se reproduce
 * ni era fuera de muestra: selección in-sample entre 118 variantes sobre toda la muestra.
 * Reproducido hoy con scripts/recalibrate-supreme.mjs: 45,9% / 38,0% / MAR 1,21, y entre
 * descargas de datos el mismo campeón mide ~39-51% / caída 27-38%. El `oos` que envía el
 * API ya no se sirve (sustituido por `backtest`, en muestra).
 */

import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from "react";
import { getOptimal2026FetchHealth, subscribeOptimal2026FetchHealth, SUPREME_BACKTEST, type Optimal2026Result } from "../services/optimal2026Refresh";
import { deriveOptimal2026Display, type Optimal2026ItemWithSignal, type ActionRec, type RiskLevel } from "../services/optimal2026IntradayEngine";
import { getRegionalMarketStates } from "../utils/marketHours";

// ── Palette ────────────────────────────────────────────────────────────────────
// Exportada: PortfolioCard.tsx (Cartera IBK, extraída a su propia tarjeta en la
// reordenación de módulos) reutiliza la MISMA paleta — nunca una copia que pueda
// desincronizarse visualmente del resto de OPTIMAL SUPREME.
export const ACCENT = "#f59e0b";
export const ACCENT_GLOW = "rgba(245,158,11,0.15)";
export const ACCENT_BORDER = "rgba(245,158,11,0.25)";
export const GREEN = "#10b981";
export const RED = "#f87171";
export const ORANGE = "#fb923c";
export const YELLOW = "#fbbf24";
export const GRAY = "#64748b";
export const TEXT = "#e2e8f0";

// ── Helper: Canary Islands time ───────────────────────────────────────────────
function getCanaryHourMin(): { h: number; m: number } {
  const parts = new Intl.DateTimeFormat("es", {
    timeZone: "Atlantic/Canary",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date());
  const h = parseInt(parts.find(p => p.type === "hour")?.value ?? "0");
  const m = parseInt(parts.find(p => p.type === "minute")?.value ?? "0");
  return { h, m };
}

function minutesToNext15(): number {
  const { h, m } = getCanaryHourMin();
  if (h < 15) return (15 - h - 1) * 60 + (60 - m);
  if (h === 15 && m <= 4) return 0; // dentro de la ventana
  return (24 - h + 14) * 60 + (60 - m); // próximo día ~14h
}

// ── Action colors ─────────────────────────────────────────────────────────────
function actionColor(action: ActionRec): string {
  switch (action) {
    case "HOLD": return GREEN;
    case "TIGHTEN": return YELLOW;
    case "ROTATE": return ORANGE;
    case "EXIT": return RED;
  }
}

function riskColor(level: RiskLevel): string {
  switch (level) {
    case "LOW": return GREEN;
    case "MODERATE": return YELLOW;
    case "HIGH": return ORANGE;
    case "CRITICAL": return RED;
  }
}

// ── Sub-components ────────────────────────────────────────────────────────────

function PullbackGauge({ risk, level }: { risk: number; level: RiskLevel }) {
  const color = riskColor(level);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1, minWidth: 38 }}>
      <div style={{ position: "relative", width: 34, height: 17, overflow: "hidden" }}>
        <div style={{
          position: "absolute", bottom: 0, left: 0,
          width: 34, height: 34,
          borderRadius: "50%",
          background: `conic-gradient(${color} ${risk * 1.8}deg, rgba(255,255,255,0.06) 0deg)`,
        }} />
        <div style={{
          position: "absolute", bottom: 0, left: 4, width: 26, height: 26,
          borderRadius: "50%",
          background: "#0f172a",
          display: "flex", alignItems: "flex-end", justifyContent: "center",
          paddingBottom: 3,
        }}>
          <span style={{ fontSize: 8, fontWeight: 800, color, lineHeight: 1 }}>{risk}</span>
        </div>
      </div>
      <span style={{ fontSize: 7, color, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase" }}>
        {level === "CRITICAL" ? "CRIT" : level === "HIGH" ? "ALTO" : level === "MODERATE" ? "MOD" : "BAJO"}
      </span>
    </div>
  );
}

export function ActionBadge({ action }: { action: ActionRec }) {
  const color = actionColor(action);
  const label = action === "HOLD" ? "MANTENER" : action === "TIGHTEN" ? "APRETAR" : action === "ROTATE" ? "ROTAR" : "SALIR";
  return (
    <span style={{
      fontSize: 9, fontWeight: 800, color,
      background: `${color}18`,
      border: `1px solid ${color}40`,
      borderRadius: 4, padding: "2px 6px",
      letterSpacing: "0.06em",
    }}>
      {label}
    </span>
  );
}

function MetricChip({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 1, alignItems: "center" }}>
      <span style={{ fontSize: 7, color: GRAY, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</span>
      <span style={{ fontSize: 9.5, fontWeight: 700, color, fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </span>
  );
}

function AlignDots({ align }: { align: number | null }) {
  const n = align ?? 0;
  return (
    <span style={{ display: "inline-flex", gap: 2 }}>
      {[0, 1, 2].map((i) => (
        <span key={i} style={{
          width: 5, height: 5, borderRadius: "50%",
          background: i < n ? ACCENT : "rgba(255,255,255,0.12)",
          display: "inline-block",
        }} />
      ))}
    </span>
  );
}

function AllocationBar({ pct }: { pct: number }) {
  return (
    <div style={{ height: 3, background: "rgba(255,255,255,0.07)", borderRadius: 2, marginTop: 3, overflow: "hidden" }}>
      <div style={{
        height: "100%", width: `${Math.max(0, Math.min(100, pct))}%`,
        background: `linear-gradient(90deg, ${ACCENT}, #fbbf24)`,
        borderRadius: 2, transition: "width 0.4s ease",
      }} />
    </div>
  );
}

function fmt(v: number | null | undefined, d = 1): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toFixed(d);
}
function fmtPct(v: number | null | undefined, d = 1): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`;
}
const LIVE_MAX_AGE_MS = 5 * 60 * 1000;

// "2026-12-31" → "31-dic": la sesión de los cierres con los que se calculó el snapshot.
const MESES_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
function fmtSesion(d?: string | null): string | null {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  return `${Number(d.slice(8, 10))}-${MESES_ES[Number(d.slice(5, 7)) - 1]}`;
}
function textoSesiones(s?: { usa: string | null; europe: string | null } | null): string {
  const us = fmtSesion(s?.usa), eu = fmtSesion(s?.europe);
  if (!us && !eu) return "";
  if (us && eu && us !== eu) return ` · cierres: EE. UU. ${us} · Europa ${eu}`;
  return ` · cierres del ${us ?? eu}`;
}

function fmtDateTime(ms: number | string | null | undefined): string | null {
  if (ms == null) return null;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function fmtAge(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} días`;
}

export function pctColor(v: number | null): string {
  if (v == null) return GRAY;
  return v >= 0 ? GREEN : RED;
}

function ItemRow({
  item,
  deployPct,
  isLive,
  isPricesStale,
}: {
  item: Optimal2026ItemWithSignal;
  deployPct: number | null | undefined;
  isLive: boolean;
  isPricesStale?: boolean;
}) {
  const market = item.symbol.includes(".US") ? "US" : item.symbol.includes(".") ? "EU" : "US";
  const ticker = item.symbol.split(".")[0];
  const isTop = item.rank === 1;
  const isInvested = item.allocationPct > 0;
  const isOnBench = !isInvested;

  // Stop to show: adjusted if action !== HOLD, otherwise base
  const showStopPct = item.action !== "HOLD" ? item.adjustedStopPct : item.stopPct;
  const showStopPrice = item.action !== "HOLD" ? item.adjustedStopPrice : item.stopPrice;
  const stopChanged = item.action !== "HOLD" && item.adjustedStopPct !== item.stopPct;

  return (
    <div style={{
      padding: "9px 12px",
      background: isTop ? "rgba(245,158,11,0.04)" : "transparent",
      borderBottom: "1px solid rgba(255,255,255,0.05)",
      borderLeft: isTop ? `2px solid ${ACCENT}` : isOnBench ? "2px solid rgba(100,116,139,0.3)" : "2px solid transparent",
      opacity: isOnBench ? 0.7 : 1,
    }}>
      {/* ── Line 1: rank | ticker | market | name | alloc | intraday signals | %day | price ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{
          fontSize: 9, fontWeight: 800, color: isOnBench ? GRAY : ACCENT,
          background: isOnBench ? "rgba(100,116,139,0.1)" : ACCENT_GLOW,
          border: `1px solid ${isOnBench ? "rgba(100,116,139,0.2)" : ACCENT_BORDER}`,
          borderRadius: 4, padding: "1px 5px", minWidth: 18, textAlign: "center",
        }}>
          #{item.rank}
        </span>
        <span style={{ fontSize: 13, fontWeight: 900, color: TEXT, letterSpacing: "0.02em" }}>{ticker}</span>
        <span style={{
          fontSize: 8, fontWeight: 700,
          color: market === "US" ? "#60a5fa" : "#a78bfa",
          background: market === "US" ? "rgba(96,165,250,0.1)" : "rgba(167,139,250,0.1)",
          border: `1px solid ${market === "US" ? "rgba(96,165,250,0.2)" : "rgba(167,139,250,0.2)"}`,
          borderRadius: 3, padding: "1px 4px",
        }}>
          {market}
        </span>
        <span style={{ fontSize: 10, color: "#94a3b8", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {item.name}
        </span>

        {/* Allocation */}
        <span style={{
          fontSize: 12, fontWeight: 800, color: isOnBench ? GRAY : ACCENT,
          background: isOnBench ? "rgba(100,116,139,0.08)" : ACCENT_GLOW,
          border: `1px solid ${isOnBench ? "rgba(100,116,139,0.2)" : ACCENT_BORDER}`,
          borderRadius: 4, padding: "2px 6px",
        }}>
          {isOnBench ? "BANCA" : `${fmt(item.allocationPct, 0)}%`}
        </span>

        {/* Intraday signals — solo si está invertido */}
        {isInvested && (
          <span style={{ opacity: isPricesStale ? 0.35 : 1, position: "relative" }} title={isPricesStale ? "⚠ Precios no actualizados — señal no fiable" : undefined}>
            <PullbackGauge risk={item.pullbackRisk} level={item.riskLevel} />
            <ActionBadge action={isPricesStale ? "HOLD" : item.action} />
            {isPricesStale && (
              <span style={{ position: "absolute", top: -4, right: -4, fontSize: 9, color: RED }}>⚠</span>
            )}
          </span>
        )}

        {/* % day — "—" si el proveedor no lo da; nunca el % viejo del scan junto a un precio nuevo */}
        <span
          style={{ fontSize: 11, fontWeight: 700, color: pctColor(item.pctDay), minWidth: 48, textAlign: "right" }}
          title={item.pctDay == null ? "Variación del día no disponible en el proveedor" : undefined}
        >
          {fmtPct(item.pctDay)}
        </span>
      </div>

      {/* ── Precio SIEMPRE en su propia línea, encima de la barra (fix 25-jul: en móvil
          el wrap lo colocaba inconsistente — WDC encima de la barra, MU arriba a la derecha) ── */}
      {item.price != null && (
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 2 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: TEXT, fontVariantNumeric: "tabular-nums" }}>
            {item.price.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <PriceTag isLive={isLive} priceRefreshedAt={item.priceRefreshedAt ?? null} />
        </div>
      )}

      <AllocationBar pct={item.allocationPct} />

      {/* ── Line 2: action detail + metrics ── */}
      {isInvested && item.action !== "HOLD" && !isPricesStale && (
        <div style={{
          marginTop: 4, padding: "3px 8px",
          background: `${actionColor(item.action)}10`,
          border: `1px solid ${actionColor(item.action)}25`,
          borderRadius: 4, fontSize: 9, color: actionColor(item.action), fontWeight: 600,
        }}>
          ▶ {item.actionDetail}
          {item.rotationTarget && (
            <span style={{ marginLeft: 8, color: ORANGE, fontWeight: 800 }}>→ {item.rotationTarget}</span>
          )}
        </div>
      )}

      {/* Aviso de honestidad (25-dic-2026): una volatilidad anual por debajo del 8% casi siempre
          es un valor bajo OPA en efectivo, clavado en el precio de la oferta (Intertek con la
          de EQT a 60 £: vol. 3%, 83% de asignación). El motor lo puntúa alto porque divide el
          momentum entre la volatilidad; no tiene recorrido. Solo aviso: no cambia el cálculo. */}
      {item.vol63 != null && item.vol63 < 8 && (
        <div style={{
          marginTop: 4, padding: "3px 8px", background: `${ORANGE}12`, border: `1px solid ${ORANGE}35`,
          borderRadius: 4, fontSize: 9, color: ORANGE, fontWeight: 600, lineHeight: 1.35,
        }}>
          ⚠ Precio inmovilizado (volatilidad {fmt(item.vol63, 0)}% anual): suele ser una OPA en efectivo ya
          anunciada, con el recorrido limitado al precio de la oferta. Sale arriba porque el motor divide
          entre la volatilidad; compruébalo antes de tomarlo como oportunidad.
        </div>
      )}

      {/* ── Line 3: metrics strip ── */}
      <div style={{ display: "flex", gap: 10, marginTop: 5, flexWrap: "wrap", alignItems: "center" }}>
        <MetricChip label="RAdjMom" value={fmt(item.riskAdjMom, 2)} color={item.riskAdjMom != null && item.riskAdjMom > 0 ? ACCENT : GRAY} />
        <MetricChip label="Ret9m" value={item.retLong != null ? fmtPct(item.retLong) : "—"} color={item.retLong != null && item.retLong > 0 ? GREEN : RED} />
        <MetricChip label="RS/SPY" value={item.rsLong != null ? fmtPct(item.rsLong) : "—"} color={item.rsLong != null && item.rsLong > 0 ? GREEN : GRAY} />
        <MetricChip label="Vol3m" value={item.vol63 != null ? `${fmt(item.vol63, 0)}%` : "—"} color={GRAY} />
        <MetricChip label="R²" value={fmt(item.r2, 2)} color={item.r2 != null && item.r2 > 0.7 ? GREEN : GRAY} />
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <span style={{ fontSize: 8, color: GRAY, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>EMA</span>
          <AlignDots align={item.align} />
        </span>
        {/* Stop — ajustado si action !== HOLD */}
        <span style={{ marginLeft: "auto", fontSize: 9, color: "#94a3b8" }}>
          <span style={{ color: GRAY }}>Stop </span>
          <span style={{ color: stopChanged ? actionColor(item.action) : RED, fontWeight: 700 }}>
            {showStopPct != null ? `-${fmt(showStopPct)}%` : "—"}
            {stopChanged && <span style={{ marginLeft: 2, fontSize: 7 }}>↕</span>}
          </span>
          {showStopPrice != null && (
            <span style={{ color: GRAY }}> @ {showStopPrice.toFixed(2)}</span>
          )}
          {item.stopBand && (
            <span style={{
              marginLeft: 4, fontSize: 8, fontWeight: 700,
              color: item.stopBand === "TR" ? GREEN : item.stopBand === "TA" ? RED : YELLOW,
              background: "rgba(255,255,255,0.05)", borderRadius: 3, padding: "1px 3px",
            }}>
              {item.stopBand}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}


// Etiqueta de frescura del precio de cada fila: EN VIVO solo si el refresco es reciente.
function PriceTag({ isLive, priceRefreshedAt }: { isLive: boolean; priceRefreshedAt: string | null }) {
  const t = priceRefreshedAt ? new Date(priceRefreshedAt).getTime() : NaN;
  if (!Number.isFinite(t)) {
    return <span style={{ fontSize: 9, color: YELLOW, fontWeight: 700 }}>precio del scan (sin cotización actual)</span>;
  }
  const age = Date.now() - t;
  if (isLive && age <= LIVE_MAX_AGE_MS) {
    return <span style={{ fontSize: 9, color: GREEN, fontWeight: 700 }}>● EN VIVO</span>;
  }
  if (isLive) {
    return <span style={{ fontSize: 9, color: RED, fontWeight: 700 }}>⚠ precio de {fmtDateTime(t)} (hace {fmtAge(age)})</span>;
  }
  return <span style={{ fontSize: 9, color: GRAY, fontWeight: 600 }}>último cierre · consultado {fmtDateTime(t)}</span>;
}

// ── Countdown 15:00 Canarias ──────────────────────────────────────────────────

function AutoScanCountdown({ onAutoScan }: { onAutoScan: () => void }) {
  const [minsLeft, setMinsLeft] = useState(minutesToNext15);
  const [inWindow, setInWindow] = useState(false);
  const firedRef = useRef(false);

  useEffect(() => {
    const tick = () => {
      const mins = minutesToNext15();
      setMinsLeft(mins);
      const win = mins === 0;
      setInWindow(win);
      if (win && !firedRef.current) {
        firedRef.current = true;
        // Check both markets open before firing
        const mkt = getRegionalMarketStates();
        if (mkt.europe === "OPEN" && mkt.unitedStates === "OPEN") {
          const todayKey = new Date().toISOString().slice(0, 10);
          try {
            const lastKey = localStorage.getItem("o26_auto_scan_15h_date");
            if (lastKey !== todayKey) {
              localStorage.setItem("o26_auto_scan_15h_date", todayKey);
              onAutoScan();
            }
          } catch { onAutoScan(); } // fail-open: fire even if localStorage unavailable
        }
      }
      // Reset firedRef when window exits (>4 min after 15h)
      if (!win) firedRef.current = false;
    };
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [onAutoScan]);

  const h = Math.floor(minsLeft / 60);
  const m = minsLeft % 60;
  const label = inWindow ? "AUTO-SCAN ACTIVO" : h > 0 ? `${h}h ${m}m` : `${m}m`;

  return (
    <span style={{
      fontSize: 9, fontWeight: 800,
      color: inWindow ? GREEN : GRAY,
      background: inWindow ? "rgba(16,185,129,0.12)" : "rgba(255,255,255,0.04)",
      border: `1px solid ${inWindow ? "rgba(16,185,129,0.3)" : "rgba(255,255,255,0.08)"}`,
      borderRadius: 4, padding: "2px 7px",
    }}>
      {inWindow ? "●" : "⏱"} 15:00 Canarias: {label}
    </span>
  );
}

// ── Market mode badge ─────────────────────────────────────────────────────────

function MarketModeBadge({ isPricesStale }: { isPricesStale?: boolean }) {
  const mkt = getRegionalMarketStates();
  const isLive = mkt.marketHours === "OPEN";
  const color = isPricesStale ? RED : isLive ? GREEN : GRAY;
  const bg = isPricesStale ? "rgba(248,113,113,0.12)" : isLive ? "rgba(16,185,129,0.1)" : "rgba(100,116,139,0.1)";
  const border = isPricesStale ? "rgba(248,113,113,0.4)" : isLive ? "rgba(16,185,129,0.25)" : "rgba(100,116,139,0.2)";
  const label = isPricesStale ? "⚠ PRECIO OBSOLETO" : isLive ? "● EN VIVO" : "◉ ÚLTIMO CIERRE";
  return (
    <span style={{ fontSize: 8, fontWeight: 700, color, background: bg, border: `1px solid ${border}`, borderRadius: 3, padding: "1px 5px" }}>
      {label}
    </span>
  );
}

// ── Backtest Stat ─────────────────────────────────────────────────────────────

function BacktestStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 1, alignItems: "center" }}>
      <span style={{ fontSize: 7, color: GRAY, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</span>
      <span style={{ fontSize: 10, fontWeight: 700, color }}>{value}</span>
    </span>
  );
}

// ── Backtest honesto (corrección 25-sep-2026) ─────────────────────────────────
// Cifras SOLO de SUPREME_BACKTEST (reproducidas con scripts/recalibrate-supreme.mjs).
// Nada de las cifras antiguas (52,2 / 26,9 / 1,94): ni se reproducen ni eran fuera de muestra.

function SupremeBacktestNote() {
  const b = SUPREME_BACKTEST;
  const r = b.reproducido;
  return (
    <div>
      <div style={{ fontSize: 8, color: ACCENT, fontWeight: 700, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>
        Backtest in-sample · NO es fuera de muestra
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 5 }}>
        <BacktestStat label="CAGR" value={`+${r.cagr}%`} color={ACCENT} />
        <BacktestStat label="Caída máx" value={`-${r.maxDD}%`} color={RED} />
        <BacktestStat label="MAR" value={r.mar} color={ACCENT} />
        <BacktestStat label="Sharpe" value={r.sharpe} color={TEXT} />
        <BacktestStat label="Ops/año" value={`~${r.opsAno}`} color={GRAY} />
        <BacktestStat label="Muestra" value={b.muestraCorta} color={GRAY} />
      </div>
      <div style={{ fontSize: 9, color: "#94a3b8", lineHeight: 1.55 }}>
        Reproducido el {b.medidoEl} ({b.tickers} tickers, costes {b.costes}). El modelo se eligió entre{" "}
        {b.variantes} variantes mirando la muestra completa, sin tramo de validación: cifras optimistas.
        Según la descarga de datos, el mismo modelo mide <strong style={{ color: TEXT }}>{b.rango.cagr} anual</strong>{" "}
        con caída máxima del <strong style={{ color: TEXT }}>{b.rango.maxDD}</strong> ({b.rango.periodo}).
        Por tercios: {b.tercios} anual — depende mucho de 2023-26. Universo de supervivientes, stops
        ejecutados justo en su nivel y sin IRPF: sobrestima. <strong style={{ color: TEXT }}>Rentabilidad
        pasada no garantiza la futura.</strong>
      </div>
    </div>
  );
}

// ── Stale data alarm ─────────────────────────────────────────────────────────
// Se muestra cuando el mercado está ABIERTO pero los precios no se han actualizado
// en los últimos 5 min (>3 ciclos de enriquecimiento fallidos). En ese caso los
// análisis intraday (HOLD/TIGHTEN/ROTATE/EXIT) no son fiables y se bloquean.

function StaleDataAlarm() {
  return (
    <div style={{
      padding: "10px 14px",
      background: "rgba(248,113,113,0.12)",
      borderTop: "none",
      borderBottom: "3px solid #f87171",
      borderLeft: "4px solid #f87171",
      borderRight: "none",
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <span style={{ fontSize: 22, lineHeight: 1, flexShrink: 0, marginTop: 1 }}>🚨</span>
        <div>
          <div style={{ fontSize: 12, fontWeight: 900, color: "#f87171", letterSpacing: "0.03em" }}>
            ALERTA — MERCADO ABIERTO: PRECIOS NO EN TIEMPO REAL
          </div>
          <div style={{ fontSize: 9, color: "#fca5a5", marginTop: 3, lineHeight: 1.6 }}>
            Los precios llevan <strong style={{ color: "#f87171" }}>más de 5 minutos sin actualizarse</strong>.
            Las señales intraday (HOLD / TIGHTEN / ROTATE / EXIT), trailing stops ajustados y
            recomendaciones de cartera IBK están basadas en precios obsoletos y{" "}
            <strong style={{ color: "#f87171" }}>NO SON FIABLES</strong>.
            Comprueba la conexión o pulsa "⟳ Scan O26" para recargar.
          </div>
        </div>
        <span style={{
          marginLeft: "auto", flexShrink: 0,
          fontSize: 8, fontWeight: 800, color: "#f87171",
          background: "rgba(248,113,113,0.15)",
          border: "1px solid rgba(248,113,113,0.4)",
          borderRadius: 4, padding: "3px 7px",
          animation: "pulse 1.5s infinite",
        }}>
          ⛔ NO FIABLE
        </span>
      </div>
    </div>
  );
}

// ── Scan button + progress bar ────────────────────────────────────────────────

function ScanProgressBar({ progress }: { progress: number }) {
  return (
    <div style={{ padding: "6px 14px", borderBottom: `1px solid ${ACCENT_BORDER}`, background: "rgba(245,158,11,0.05)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <span style={{ fontSize: 9, color: ACCENT, fontWeight: 700 }}>
          ⟳ Escaneando universo Optimal2026…
        </span>
        <span style={{ fontSize: 9, color: ACCENT, fontWeight: 800, marginLeft: "auto" }}>{progress}%</span>
      </div>
      <div style={{ height: 4, background: "rgba(255,255,255,0.07)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{
          height: "100%",
          width: `${progress}%`,
          background: `linear-gradient(90deg, ${ACCENT}, #fbbf24)`,
          borderRadius: 2,
          transition: "width 0.3s ease",
        }} />
      </div>
    </div>
  );
}

// ── Main Panel ────────────────────────────────────────────────────────────────

interface Optimal2026PanelProps {
  data: Optimal2026Result;
  onAutoScan?: () => void;
  onScan?: () => Promise<void>;
  scanProgress?: number | null;
}

export function Optimal2026Panel({ data, onAutoScan, onScan, scanProgress }: Optimal2026PanelProps) {
  // Fuerza re-render cada 60s para re-evaluar staleness aunque no lleguen nuevos datos
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick(n => n + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const isScanning = scanProgress !== null && scanProgress !== undefined;

  const handleAutoScan = useCallback(() => {
    onAutoScan?.();
  }, [onAutoScan]);

  // Cartera IBK: extraída a su propia tarjeta (PortfolioCard.tsx), renderizada por
  // DashboardPage justo ENCIMA de este panel. items/isPricesStale/deployPct salen
  // de la MISMA función compartida para que ambas tarjetas nunca puedan divergir.
  const { items, isLive, isPricesStale, deployPct, latestPriceRefreshMs } = deriveOptimal2026Display(data);
  const health = useSyncExternalStore(subscribeOptimal2026FetchHealth, getOptimal2026FetchHealth);
  const snapshotFailed = health.snapshotFailAt != null
    && (health.snapshotOkAt == null || health.snapshotFailAt > health.snapshotOkAt);
  const quotesFailed = items.length > 0 && health.quotesFailAt != null
    && (health.quotesOkAt == null || health.quotesFailAt > health.quotesOkAt);

  const badge = data.badge;
  const regime = data.regime ?? null;

  const rc = regime === "RISK_ON"
    ? { label: "RÉGIMEN: RISK-ON (SPY > EMA200)", color: GREEN, bg: "rgba(16,185,129,0.08)", border: "rgba(16,185,129,0.2)", icon: "▲" }
    : regime === "RISK_OFF"
      ? { label: "RÉGIMEN: RISK-OFF (SPY < EMA200) — DEFENSIVO", color: "#fb923c", bg: "rgba(251,146,60,0.08)", border: "rgba(251,146,60,0.2)", icon: "▼" }
      : { label: "RÉGIMEN: SIN DATOS", color: GRAY, bg: "rgba(100,116,139,0.06)", border: "rgba(100,116,139,0.2)", icon: "—" };
  const snapshotAt = fmtDateTime(data.cachedAtUtc ?? null);
  const pricesAt = fmtDateTime(latestPriceRefreshMs);
  const scanAgeMs = data.cachedAtUtc ? Date.now() - new Date(data.cachedAtUtc).getTime() : null;

  const timestamp = data.cachedAtUtc
    ? new Date(data.cachedAtUtc).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;

  const badgeColor = badge == null ? GRAY : badge >= 66 ? GREEN : badge >= 45 ? YELLOW : badge >= 25 ? ORANGE : RED;

  return (
    <section style={{
      background: "rgba(255,255,255,0.02)",
      border: `1px solid ${ACCENT_BORDER}`,
      borderRadius: 10,
      margin: "0 0 14px 0",
      overflow: "hidden",
      boxShadow: `0 0 24px rgba(245,158,11,0.06)`,
    }}>
      {/* ── Header ── */}
      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "10px 14px 8px",
        borderBottom: `1px solid ${ACCENT_BORDER}`,
        background: ACCENT_GLOW,
        flexWrap: "wrap",
      }}>
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, fontWeight: 900, color: ACCENT, letterSpacing: "0.05em" }}>
              ⚡ OPTIMAL SUPREME
            </span>
            <span style={{ fontSize: 9, color: "#94a3b8", fontWeight: 600 }}>
              Dual Momentum · Top 2 · Régimen + VT30 · Trailing bandas · Rotación
            </span>
            <MarketModeBadge isPricesStale={isPricesStale} />
          </div>
          {timestamp && (
            <div style={{ fontSize: 8, color: GRAY, marginTop: 2 }}>
              Actualizado {timestamp}{textoSesiones(data.sessionDates)}
              {data.universeCount != null && (
                <span style={{ marginLeft: 6, color: "#475569" }}>· {data.universeCount.toLocaleString()} tickers</span>
              )}
            </div>
          )}
        </div>

        {/* Botón scan manual */}
        <button
          onClick={() => { if (!isScanning) onScan?.(); }}
          disabled={isScanning}
          title="Escanear universo Optimal2026 ahora (con barra de progreso)"
          style={{
            fontSize: 10, fontWeight: 800,
            color: isScanning ? GRAY : ACCENT,
            background: isScanning ? "rgba(100,116,139,0.08)" : ACCENT_GLOW,
            border: `1px solid ${isScanning ? "rgba(100,116,139,0.2)" : ACCENT_BORDER}`,
            borderRadius: 5, padding: "4px 10px",
            cursor: isScanning ? "not-allowed" : "pointer",
            opacity: isScanning ? 0.7 : 1,
          }}
        >
          {isScanning ? `⟳ ${scanProgress ?? 0}%` : "⟳ Scan O26"}
        </button>

        {/* 15:00 countdown */}
        <AutoScanCountdown onAutoScan={handleAutoScan} />

        {/* Badge reliability */}
        {badge != null && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
            <span style={{ fontSize: 7, color: GRAY, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>Fiabilidad</span>
            <span style={{ fontSize: 16, fontWeight: 900, color: badgeColor, lineHeight: 1 }}>
              {badge}<span style={{ fontSize: 9 }}>/100</span>
            </span>
          </div>
        )}

        {/* Backtest: RANGO entre descargas de datos, nunca un único "CAGR OOS" (corrección 25-sep-2026) */}
        <div
          title={`Backtest in-sample (NO fuera de muestra): el mismo modelo mide ${SUPREME_BACKTEST.rango.cagr} anual según la descarga de datos (${SUPREME_BACKTEST.rango.periodo}). Reproducido el ${SUPREME_BACKTEST.medidoEl}: ${SUPREME_BACKTEST.reproducido.cagr}%. Rentabilidad pasada no garantiza la futura.`}
          style={{
            display: "flex", flexDirection: "column", alignItems: "center", gap: 1,
            padding: "4px 8px",
            background: "rgba(245,158,11,0.08)",
            border: `1px solid ${ACCENT_BORDER}`,
            borderRadius: 6,
          }}>
          <span style={{ fontSize: 7, color: GRAY, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>CAGR backtest</span>
          <span style={{ fontSize: 15, fontWeight: 900, color: ACCENT, lineHeight: 1 }}>{SUPREME_BACKTEST.rango.cagr}</span>
          <span style={{ fontSize: 7, color: GRAY, fontWeight: 600 }}>in-sample</span>
        </div>
      </div>

      {/* ── Barra de progreso del scan manual ── */}
      {isScanning && <ScanProgressBar progress={scanProgress ?? 0} />}

      {/* ── Aviso de carga fallida: lo que se ve NO es el último dato ── */}
      {(snapshotFailed || quotesFailed) && (
        <div style={{
          padding: "7px 14px", background: "rgba(234,179,8,0.10)",
          borderBottom: "1px solid rgba(234,179,8,0.35)", borderLeft: "3px solid #eab308",
          fontSize: 10, fontWeight: 800, color: "#eab308", lineHeight: 1.5,
        }}>
          {snapshotFailed && (
            <div>
              ⚠ SIN ACTUALIZAR · dato de {snapshotAt ?? "fecha desconocida"}
              <span style={{ fontWeight: 600, color: "#fde68a" }}> — la última carga falló ({health.snapshotError ?? "error"}, {fmtDateTime(health.snapshotFailAt)})</span>
            </div>
          )}
          {quotesFailed && (
            <div>
              ⚠ PRECIOS SIN ACTUALIZAR · último precio {pricesAt ?? "del scan"}
              <span style={{ fontWeight: 600, color: "#fde68a" }}> — fallo de cotizaciones {fmtDateTime(health.quotesFailAt)}</span>
            </div>
          )}
        </div>
      )}

      {/* ── Mercado cerrado: edad del dato visible ── */}
      {!isLive && items.length > 0 && (
        <div style={{ padding: "5px 14px", fontSize: 10, color: "#94a3b8", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
          Mercado cerrado · scan de {snapshotAt ?? "fecha desconocida"}
          {scanAgeMs != null && Number.isFinite(scanAgeMs) && <> (hace {fmtAge(scanAgeMs)})</>}
          {" · "}precios {pricesAt ? `consultados ${pricesAt}` : "del scan"}
        </div>
      )}

      {/* ── Alarma roja: mercado abierto + precios obsoletos ── */}
      {isPricesStale && <StaleDataAlarm />}

      {/* ── Regime banner ── */}
      <div style={{
        display: "flex", alignItems: "center", gap: 8, justifyContent: "space-between",
        padding: "6px 14px",
        background: rc.bg, borderBottom: `1px solid ${rc.border}`,
        flexWrap: "wrap",
      }}>
        <span style={{ fontSize: 10, fontWeight: 800, color: rc.color }}>
          {rc.icon} {rc.label}
        </span>
        {data.regimeReason && (
          <span style={{ fontSize: 9, color: "#94a3b8" }}>{data.regimeReason}</span>
        )}
        <span style={{
          fontSize: 9, fontWeight: 700,
          color: deployPct == null ? GRAY : deployPct === 100 ? GREEN : deployPct === 0 ? RED : YELLOW,
          background: "rgba(255,255,255,0.05)", borderRadius: 4, padding: "2px 6px",
        }}>
          Capital desplegado: {deployPct == null ? "— (sin datos)" : `${deployPct}%`}
        </span>
      </div>

      {/* ── Items with signals ── */}
      {items.length === 0 && (
        <div style={{ padding: "24px 14px", textAlign: "center" }}>
          <div style={{ fontSize: 11, color: GRAY }}>Sin datos aún.</div>
          <div style={{ fontSize: 10, color: "#475569", marginTop: 4 }}>
            Ejecuta un scan completo (botón "Scan Todo") para calcular Optimal2026.
          </div>
        </div>
      )}

      {items.map((item) => (
        <ItemRow key={item.symbol} item={item} deployPct={deployPct} isLive={isLive} isPricesStale={isPricesStale} />
      ))}

      {/* Cartera IBK: ver <PortfolioCard> — su propia tarjeta, renderizada por
          DashboardPage justo ENCIMA de este panel (reordenación ago-2026). */}

      {/* ── Footer: backtest honesto (SUPREME_BACKTEST) + metodología ── */}
      {items.length > 0 && (
        <div style={{
          padding: "8px 14px 10px",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          background: "rgba(0,0,0,0.15)",
        }}>
          <SupremeBacktestNote />

          <div style={{ fontSize: 8, color: "#475569", lineHeight: 1.5, marginTop: 8 }}>
            <strong style={{ color: ACCENT }}>⚡ OPTIMAL SUPREME</strong> — módulo único consolidado: selecciona los{" "}
            <strong>2</strong> activos con mayor momentum risk-adjusted [(ret9m − ret2m) / vol3m], filtro momentum 9m
            positivo + EMA align ≥ 2. Régimen binario SPY/EMA200 (100%/30%) + <strong>vol-target 30%</strong> (ventana
            10d) que recorta exposición si la volatilidad del top-2 se dispara. <strong>Trailing ATR por bandas</strong>{" "}
            (TR 2.5× / TN 3.0× / TA 4.0×) con rotación inmediata al mejor candidato al saltar el stop, más{" "}
            <strong>revisión mensual con histéresis 1.10</strong>: rotar una posición SOLO si otro candidato la supera
            en &gt;10% de score. Señales intraday a las <strong>15:00 Canarias</strong>. Ideas, NO asesoramiento
            financiero.
          </div>
        </div>
      )}
    </section>
  );
}
