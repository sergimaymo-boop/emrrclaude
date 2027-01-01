# EMRR — Institutional Trend Dashboard
## Master System Specification · Claude Operating Document

> This file is the single source of truth for all development decisions.
> Read it entirely before making any change. Never contradict it.

---

## 0. PRIME DIRECTIVES

1. **Functionality is sacred.** Never break what works. A visual improvement is not worth a broken scan.
2. **Build must pass before every commit.** Run `npx vite build` and verify zero errors. ⚠️
   `vite build` SOLO compila `src/` — no toca `api/` en absoluto. Si el commit tocó algo en
   `api/`, hace falta ADEMÁS `node scripts/validate-api-endpoints-import.mjs` (ver nota final).
3. **When in doubt, do not change.** Propose first, implement after confirmation.
4. **Update ALL affected files together.** CSS + components + pages + API in one coherent pass.
5. **No mock data in production, ever.** `ENABLE_REAL_API_CALLS=true` is the hard gate.

---

## 1. PROJECT IDENTITY

| Field | Value |
|---|---|
| Name | Emrrclaude |
| Purpose | Real-time global market scanner → scores → ranks → TOP 8 institutional assets |
| Live URL | https://emrrclaude.vercel.app |
| GitHub | https://github.com/sergimaymo-boop/emrrclaude |
| Stack | React 19 + TypeScript + Vite → Vercel Serverless |
| Primary data | **Yahoo Finance PRINCIPAL** (histórico, SPY de referencia; cotizaciones: Finnhub → Yahoo) · TwelveData/FMP/EODHD/Stooq SOLO respaldo, decisión de Sergi 25-sep-2026 (`api/_lib/providerCascade.js`) — EODHD CANCELADO jun-2026 |
| Universo | Estático (`api/_lib/staticUniverse.js`, 605 valores US+EU; el scan mira 592 — los 13 de Lisboa no se escanean) — nunca filtrar por mercado abierto |
| Persistence | Upstash Redis (Vercel integration) |
| Design | Dark navy dashboard, Bloomberg-inspired, optimised for iPhone 16 Pro Max |
| Auth | None — public access, no password |

---

## 2. FULL ARCHITECTURE

```
BROWSER (iPhone / Desktop)
│
├── src/App.tsx
│   ├── LoginPage.tsx          ← splash screen, no auth
│   └── DashboardPage.tsx      ← ALL state lives here
│       ├── StickyMiniHeader   ← sticky: clock, markets, SCAN FULL
│       ├── TechnicalHeader    ← brand + data mode indicator
│       ├── MasterIndicatorsGrid ← SPY/VIX/VVIX/HYG/LQD/TNX/MOVE
│       ├── Top8Grid           ← ranked assets with full scoring data
│       ├── SectorLeaders      ← sector momentum ranking
│       ├── FearGreedPanel     ← sentiment (source pending)
│       ├── ScanStatusPanel    ← coverage bar + batch metadata
│       ├── ActionButtons      ← Compartir TOP 8 + Continue scan
│       └── SystemStatusCards  ← technical debug (bottom)
│
├── services/realDataRefresh.ts ← ALL fetch calls, ALL response types
├── utils/
│   ├── operationalDataPolicy.ts  ← single source of operational logic
│   ├── marketHours.ts            ← isMarketOpen() per exchange
│   ├── export.ts                 ← formatTop8ForExport + shareTop8 (Web Share API)
│   └── systemStatus.ts           ← refreshSystemMarketStatus
├── shared/types/domain.ts     ← ALL TypeScript contracts
└── styles.css                 ← ALL visual styles (navy palette)

VERCEL SERVERLESS FUNCTIONS  (api/) — ⚠️ LÍMITE DURO: 12 funciones (plan Hobby). Ahora 11/12.
El 23-ago-2026 `api/universe.js` se MOVIÓ a `api/_lib/universeResponse.js`: no tenía
`export default` (como endpoint HTTP devolvía 500 y nadie lo llamaba), pero SÍ exporta
`buildUniverseResponse`, del que dependen scan-snapshot, rally-scan y market-breadth.
O sea: ocupaba un hueco de función sin dar servicio HTTP, siendo en realidad una librería.
⚠️ Un fichero en `api/` raíz cuenta como función AUNQUE nadie lo invoque por HTTP; los de
`api/_lib/` no. Antes de borrar un "endpoint muerto", comprobar SIEMPRE quién lo importa
(`grep "from ['\"]./fichero.js"`) — borrarlo habría tumbado los tres scans.
Queda UN hueco libre. Por defecto, toda API nueva se sigue añadiendo como action= dentro de
un handler existente + rewrite en vercel.json (/api/rally-scan/last → ?action=last).

├── scan-snapshot.js   → start/continue/last del SCAN FULL (action=)
├── rally-scan.js      → start/continue/last del Rally + ibk-portfolio GET/POST (snapshot cartera IBK)
├── market-data.js     → fear-greed / market-regime / monetary-cycle / master-indicators / optimal2026 / sp500 (source=)
├── market-breadth.js  → amplitud de mercado
├── visible-top8-quotes.js · sector-leaders-data.js · eps-batch.js
├── claude01-scan.js · fable01.js · fable5.js   → motores auxiliares
└── cron/market-pulse.js → cron Vercel (14:00 y 16:00 UTC L-V)

EXTERNAL SERVICES
├── Yahoo Finance → histórico diario ajustado (primario)
├── Finnhub / Stooq → quotes en cascada (providerCascade.js)
└── Upstash Redis → persistencia scans + cartera IBK (kvStorage.js; TTL 30d scans — desde 29-dic-2026, antes 7d —, 180d cartera)
```

---

## 3. COMPLETE DATA FLOW

### 3.1 On page load (every session)
```
DashboardPage mounts
  │
  ├─ 1. loadSessionCache() → localStorage
  │      If indicators cached → show with LAST_SESSION tag
  │      If top8 cached (coverage=100) → show immediately
  │      If partial scan token → restore scan state
  │
  ├─ 2. fetchMasterIndicators() → GET /api/master-indicators
  │      → EODHD real-time prices (works regardless of market hours)
  │      → SPY LQD HYG VIX VVIX TNX MOVE with color-coded intervals
  │      → saveSessionCache() → localStorage
  │
  └─ 3. fetchLastScanSnapshot() → GET /api/scan-snapshot/last
         → Redis → last completed scan (if any)
         → If found: populate TOP 8 with LAST_SESSION label
         → If not found: show empty TOP 8 state
```

### 3.2 SCAN FULL lifecycle (funciona con mercados abiertos o cerrados: el universo NUNCA se filtra por horario — con mercados cerrados puntúa sobre los últimos cierres asentados, que es el mejor momento para el scan oficial)
```
User presses SCAN FULL
  │
  POST /api/scan-snapshot/start
    │
    ├─ buildUniverseResponse()
    │    └─ EODHD exchange-symbol-list (US + EU exchanges)
    │    └─ isEligibleForUniverse() → filters: market cap, liquidity, spread
    │    └─ Returns: { ok, assets[], summary }
    │    └─ If ok=false → HTTP 409 (markets closed or API error)
    │
    ├─ buildSnapshotPlan()
    │    └─ Sorts assets by priority score
    │    └─ Creates batches of 100 assets
    │    └─ Signs HMAC snapshot token
    │
    ├─ processNextSnapshotBatch()
    │    └─ For each asset in batch:
    │         ├─ fetchHistoricalData() → EODHD (20+ bars)
    │         ├─ runTechnicalEngine() → EMA20 EMA50 RS RVOL ATR Momentum
    │         ├─ runEligibilityEngine() → spread, liquidity, market status
    │         ├─ runScoreEngine() → composite 0-100 score
    │         └─ runCandidateEvaluationEngine() → action + conviction
    │
    └─ Returns: { ok, coveragePercent, snapshotToken, topCandidates, batchesCompleted }

  If coveragePercent < 100:
    Frontend calls POST /api/scan-snapshot/continue (snapshotToken)
    → Repeat until coveragePercent === 100

  When coveragePercent === 100 (dentro del propio start/continue que completa):
    ├─ isGlobalTop8Final = true (batchesCompleted === batchesTotal)
    ├─ saveLastScanSnapshot() → Upstash Redis (30-day TTL) — la escritura la hace
    │  el handler de start/continue al completar; NO existe endpoint finalize
    └─ Respuesta final con scope GLOBAL_TOP8_FINAL (token null, sin continuación)

  Frontend merges:
    ├─ buildDashboardTop8FromScanSnapshot() → Top8Asset[]
    └─ POST /api/visible-top8-quotes → live prices for each ticker
```

### 3.3 HTTP status contract
| Code | Meaning | Frontend action |
|---|---|---|
| 200 | Complete success | Use data |
| 206 | Partial scan batch | Continue scanning |
| 409 | Blocked (closed market, no universe) | Show reason, do not retry automatically |
| 405 | Wrong HTTP method | Code bug — fix immediately |
| 400 | Bad request / invalid token | Code bug — fix immediately |
| 500 | Unhandled server error | Show error toast, allow retry |

---

## 4. STATE MACHINE

### 4.1 DataMode (dashboard-level)
```
         ┌──────────────────┐
         │  DATA_UNAVAILABLE│ ← initial state, no scan, no Redis
         └────────┬─────────┘
                  │ SCAN FULL pressed
         ┌────────▼─────────┐
         │    SCANNING      │ ← scan in progress
         └────────┬─────────┘
          ┌───────┴────────┐
          │                │
  ┌───────▼──────┐  ┌──────▼──────────┐
  │ PARTIAL_DATA │  │      REAL       │ ← coveragePercent=100
  └───────┬──────┘  └──────┬──────────┘
          │ continue        │ markets close
          └────────┐        │
                   │  ┌─────▼─────────┐
                   │  │  LAST_CLOSE   │ ← stale real data
                   │  └───────────────┘
                   │
         ┌─────────▼────────┐
         │  LAST_SESSION    │ ← loaded from Redis on next session
         └──────────────────┘
```

### 4.2 OperationalDataStatus (per-asset)
```
REAL           → all 9 scoreInputIntegrity = "REAL" + market OPEN
LAST_CLOSE     → real data but market now CLOSED
DATA_UNAVAILABLE → missing score inputs or no price data
ERROR          → API failure
```

### 4.3 Action (per-asset)
```
EXEC           → operationalDecisionAllowed=true + market OPEN
WATCH          → good score but market CLOSED or data incomplete
BLOCKED        → scoreInputIntegrity has ERROR inputs
CLOSED_CONTEXT → was EXEC but market just closed
```

---

## 5. SCORING ENGINE (9 inputs, all must be REAL)

| # | Input | Calculation | Interval |
|---|---|---|---|
| 1 | EMA20 | Price / EMA(20) - 1 | Trend proximity |
| 2 | EMA50 | Price / EMA(50) - 1 | Trend direction |
| 3 | RS | Asset return / SPY return (60d) | Relative strength |
| 4 | Momentum | (Price - Price[20]) / Price[20] | Price momentum |
| 5 | Continuity | EMA20 slope % | Trend quality |
| 6 | RVOL | Volume / AvgVolume(20) | Relative volume |
| 7 | Liquidity | AvgDailyValue(20) in USD | Minimum threshold |
| 8 | Spread | (Ask - Bid) / Mid | Execution cost |
| 9 | ATR | ATR(14) / Price | Volatility / risk |

**Final score:** weighted composite 0–100  
**Conviction:** secondary scoring for position sizing context  
**operationalDecisionAllowed = true** only when all 9 = "REAL"

---

## 6. COLOR INTERVALS (data-driven, never arbitrary)

### Master Indicators
| Indicator | Green (low risk) | Yellow (caution) | Red (high risk) |
|---|---|---|---|
| VIX | < 15 | 15 – 20 | > 20 |
| VVIX | < 80 | 80 – 110 | > 110 |
| MOVE | < 80 | 80 – 100 | > 100 |
| TNX | < 3.5% | 3.5 – 4.5% | > 4.5% |
| SPY / HYG / LQD | change > +0.05% | ±0.05% | change < -0.05% |

### Scan / Coverage
| Value | Color |
|---|---|
| 100% | Green — GLOBAL_TOP8_FINAL |
| 50–99% | Amber — PARTIAL_DATA |
| < 50% | Red — insufficient coverage |

### Score
| Value | Color |
|---|---|
| > 70 | Green — strong candidate |
| 40–70 | Amber — moderate |
| < 40 | Red — weak |

---

## 7. ENVIRONMENT VARIABLES

Set in Vercel → Settings → Environment Variables:

```
ENABLE_REAL_API_CALLS = true          # Master gate. false = nothing works.
FINNHUB_API_KEY       = <real key>    # Primary provider (EODHD cancelled June 2026)
VITE_APP_ENV          = production    # Frontend flag
KV_REST_API_URL       = <upstash>     # Auto-set by Vercel Upstash integration
KV_REST_API_TOKEN     = <upstash>     # Auto-set by Vercel Upstash integration
```

**EODHD cancelled June 2026.** No longer needed. Static universe replaces exchange-symbol-list.
**Rule:** Never commit real keys. `.env.example` contains placeholders only.

---

## 8. FILE MAP & SINGLE RESPONSIBILITIES

### Frontend — src/

| File | Single Responsibility | Touch when |
|---|---|---|
| `pages/DashboardPage.tsx` | ALL state, ALL useEffect, ALL handlers | Adding features, fixing state bugs |
| `services/realDataRefresh.ts` | Every API fetch + response types | Adding/changing API calls |
| `components/StickyMiniHeader.tsx` | Sticky bar: clock + markets + SCAN FULL | Changing header layout |
| `components/TechnicalHeader.tsx` | Brand bar: EMRR + data mode dot + stats | Changing brand display |
| `components/MasterIndicatorsGrid.tsx` | 7 indicator cards with color intervals + mini charts | Changing indicator display |
| `components/ScanStatusPanel.tsx` | Coverage progress bar + scan metadata | Changing scan status display |
| `components/SystemStatusCards.tsx` | 6-card technical summary | Changing system status display |
| `components/Top8Grid.tsx` | TOP 8 ranked asset cards | Changing asset card layout |
| `components/ActionButtons.tsx` | Share TOP 8 (iOS) + Continue scan | Changing action buttons |
| `utils/export.ts` | formatTop8ForExport + shareTop8 | Changing export format |
| `utils/operationalDataPolicy.ts` | deriveOperationalDataPolicy — SINGLE SOURCE OF TRUTH | Only if policy logic changes |
| `utils/marketHours.ts` | isMarketOpen(exchange) | Only if market hours change |
| `styles.css` | ALL visual styles — navy palette | All visual changes |
| `shared/types/domain.ts` | ALL TypeScript contracts | Adding/changing data shapes |

### API — api/

| File | Single Responsibility |
|---|---|
| `scan-snapshot.js` | SCAN FULL vía `?action=start/continue/last` (rewrites `/api/scan-snapshot/*`); al completar 100% guarda en Redis dentro del propio start/continue — NO existe `finalize` |
| `rally-scan.js` | Rally Leaders vía `?action=start/continue/last` + `?action=ibk-portfolio` GET/POST (snapshot cartera IBK) + las acciones `test-*` de Rally-Test (start/continue/last/news, `test-cartera` y `test-cuadre`: precios y contraste de la foto de cartera) |
| `market-data.js` | Multiplexor vía `?source=fear-greed/market-regime/monetary-cycle/master-indicators/optimal2026/sp500` (rewrites `/api/master-indicators`, `/api/optimal2026`, `/api/sp500`, …) |
| `market-breadth.js` | Amplitud de mercado |
| `visible-top8-quotes.js` | Live prices for TOP 8 post-scan |
| `sector-leaders-data.js` | Ranking de momentum sectorial |
| `eps-batch.js` | EPS por lotes |
| `claude01-scan.js` · `fable01.js` · `fable5.js` | Motores auxiliares |
| `cron/market-pulse.js` | Cron Vercel (14:00 y 16:00 UTC L-V) |
| `_lib/universeResponse.js` | `buildUniverseResponse()` — universo filtrado que consumen scan-snapshot, rally-scan y market-breadth (era `api/universe.js`, movido 23-ago-2026 para liberar un hueco de función) |
| `_lib/scanSnapshot.js` | Batch planning, HMAC tokens, pipeline orchestration |
| `_lib/kvStorage.js` | Redis singleton: save/load scan snapshot · SPY de referencia (solo series completas: `benchmarkSeriesIsCacheable`) |
| `_lib/scoreEngine.js` | Composite score 0–100 |
| `_lib/technicalEngine.js` | EMA, RS, RVOL, ATR, Momentum |
| `_lib/eligibilityEngine.js` | Asset eligibility + execution block rules |
| `_lib/operabilityEngine.js` | Market-open operability per exchange |
| `_lib/candidateEvaluationEngine.js` | Action + conviction per asset |
| `_lib/top8Pipeline.js` | Controlled pipeline execution |
| `_lib/top8BatchPlanner.js` | Batch sizing + prioritisation |

---

## 9. CODING STANDARDS

### TypeScript (frontend + shared)
```
✅ All types in shared/types/domain.ts — never duplicate
✅ Explicit return types on all exported functions
✅ No `any` — use `unknown` + type guard if needed
✅ operationalDataPolicy.ts is the ONLY place that decides operational status
✅ No API calls inside components — always via services/realDataRefresh.ts
✅ Static styles in styles.css — inline styles only for dynamic values
```

### JavaScript (api/)
```
✅ Every endpoint returns { ok: boolean, app, endpoint, timestampUtc }
✅ Every provider call has AbortController with 8000ms timeout
✅ ENABLE_REAL_API_CALLS=true must be checked at function entry
✅ No dynamic import() — use static imports at file top
✅ Redis client as module singleton (not recreated per call)
✅ Batch max provider calls: 150 (safely within Vercel 10s timeout)
```

### Git & Deploy
```
✅ npx vite build → zero errors → then commit
✅ Si el commit tocó api/: node scripts/validate-api-endpoints-import.mjs → zero errors
   (vite build no lo cubre — ver §0.2 y la nota final)
✅ Every commit touches ALL files affected by the change
✅ main branch → Vercel auto-deploys
✅ Commit messages: "feat:", "fix:", "style:", "docs:", "study:", "ux:", "audit:"
✅ Never force push
```

---

## 10. DASHBOARD SECTION ORDER

Orden DICTADO por Sergi (16-ago-2026; Cartera IBK subida al 2º puesto el 13-nov-2026) — no reordenar sin su OK. Separación uniforme 14px entre módulos.

| # | Component | Módulo |
|---|---|---|
| 0 | `RallyTestPanel` | 🧪 Rally-Test (laboratorio, arriba del todo bajo la cabecera — mandato 18-ago-2026; ver §10e) |
| 1 | `PortfolioCard` | 📥 Cartera real IBK — 2º módulo por mandato de Sergi (13-nov-2026): invertido/efectivo + resultado desde la foto + órdenes para igualar el último scan de Rally-Test (§10d) |
| 2 | `StickyMiniHeader` | SCAN EMRR (barra superior, intocable) |
| 3 | `FearGreedPanel` | Fear & Greed |
| 4 | (riesgo) | Riesgo de mercado |
| 5 | `MarketBreadthPanel` | Amplitud de mercado |
| 6 | `SP500Panel` | SP500 |
| 7 | `RallyPanel` | Rally Leaders |
| 8 | `Optimal2026Panel` | Optimal Supreme |
| 9 | `IntraDayFlowsPanel` | Flujos de capital |
| 10 | `TechnicalHeader` | Cabecera EMRR/INSTITUTIONAL (penúltimo por mandato) |
| 11 | `SystemStatusCards` | System Status (último) |

## 10b. RALLY LEADERS ENGINE — v4.0 CERTIFICADA (auditoría conjunta 17-ago-2026)

Motor independiente del TOP 8 (Redis key propia `last_rally_snapshot`, sin compartir rankings).
Config C0 EN PRODUCCIÓN, certificada con triple verificación adversarial — ⚠️ los PARÁMETROS DE
ESTRATEGIA (score, stops, pesos, top-N, cadencia, selección, rotación) están BLOQUEADOS: solo se
cambian si un estudio walk-forward supera los gates pre-registrados (ver §10c). Nunca "a ojo".

| Item | Value |
|---|---|
| Endpoints | POST /api/rally-scan/{start,continue} · GET /api/rally-scan/last (action= vía rewrites) |
| Score v4 | `clamp(50 + 50·tanh(mom9m/75), 0, 100)` — momentum 9 meses puro (189 sesiones, cierre ajustado); desempate por mom9m crudo |
| Selección | Top-10 · revisión ~84 sesiones · SIN filtros por estado (estudio 18-ago: excluir runway BAJO / EN_MAXIMOS / bajo-EMA50 destruye rentabilidad — bajo-EMA50 rinde MÁS, 20,9% vs 11,4% fwd) |
| Trailing stop | por ticker `clamp(12 + 0,35·runwayScore, 15, 45)` %, fijado a la entrada y RE-FIJADO en cada revisión; sobre cierres diarios, no intradía (`suggestedStopPct`) |
| Pesos | M9_RAW: `w_i = clamp(max(1,mom9m_i)·t, 4, 20)` con Σ=100, reparto proporcional exacto (`capNormalizeWeights`); techo 20% INTOCABLE |
| Rotación | al saltar stop → mejor por `0,7·score + 0,3·runwayScore` (`rotationRank`), sin exigir IDEAL; el sustituto hereda el peso |
| Extras emitidos | `dayChangePct` (rentabilidad de la sesión, solo display), `runway`, `entryTiming`, `warningFlags`, `pullbackRisk` NO se emite (estudio 17-ago: sin señal OOS — badge PB dormido en RallyPanel) |
| Backtest canon | **Como cartera real (25-sep-2026)**: full 46,4%/MaxDD 37,7%/MAR 1,23/aciertos 64% · confirmación 2022-26: 44,7%/37,4%/1,19 · 2022-25: 32,9% (dataset REPARADO el 25-sep; `backtests/rally-drift-cost-audit-reparado.json`) — el simulador de `rally-study-lib.mjs` mantenía los pesos FIJOS entre revisiones (rebalanceo diario gratis); las cifras antiguas 47,7/37,7/1,27 y 44,9/36,1/1,24 salen de ahí (`scripts/rally-drift-cost-audit.mjs`). Expectativa realista con stops intradía del bróker: ≈42% (2022-26), ≈30% (2022-25). Universo superviviente: solo comparaciones relativas |
| Frontend | `src/services/rallyRefresh.ts` (RALLY_BACKTEST = cifras canon) · `src/components/RallyPanel.tsx` (layout 2 líneas <680px — no romper) |
| Venta honesta | stops = ROBUSTEZ (no CAGR extra); pesos = concentración en mega-tendencias (en lateral ≈ esquema anterior); nunca prometer rentabilidad futura |

---

## 10c. ESTUDIOS Y BACKTESTS — PROTOCOLO OBLIGATORIO

- **Infraestructura**: `scripts/rally-study-lib.mjs` (réplica de producción + simulador) · `data/universe-10y.json` (603 tickers, 10 años, cierres ajustados) · resultados canon en `backtests/*.json`. ⚠️ La ruta POR DEFECTO del simulador (`simulate` sin opciones) reproduce la config LEGACY (pesos por convicción, sin stops H4 ni salto mezcla); el canon C0 exige pasar explícitamente `widthOf` = stop H4 + `pickJump` = mezcla 70/30 + `weightsOf` = M9_RAW — usar el preset `PRESET_C0(T)` exportado por el lib (y sus helpers `stopH4pct`/`pickJumpMix70`/`capNormalizeTarget`/`segMetrics`), prohibido re-tipear las fórmulas en estudios nuevos.
- **Disciplina**: walk-forward SIEMPRE (elegir en train 2016/17-2021, confirmar en 2022-26), malla 9 celdas (3 fases × 3 cadencias), sin lookahead, determinista. Gate estándar para cambiar producción: batir a C0 en confirmación en CAGR Y peor-celda + mejora material (≥2 pp CAGR o ≥0,08 MAR) + MaxDD ≤ +5 pp + elección por TRAIN entre passers. Sin dominancia → no cambiar (parsimonia).
- **⚠️ TRAMPA DE COSTES (18-ago-2026)**: `simulate()` NO mete los costes de rotación en `dret` — los aplica directo a `eq`. Reconstruir una curva desde `dret` da ~+1,4 pp/año de CAGR fantasma (49,1% vs 47,7% en la celda canónica). Para overlays a nivel de cartera (objetivo de volatilidad, caja, mezclas) derivar la serie de la PROPIA curva: `netRet[i] = curve[i]/curve[i-1] - 1` (reproduce la curva del simulador con diferencia 0,000000%). Comparar una variante reconstruida contra un C0 tomado de `curve` la favorece indebidamente.
- **⚠️ EJECUCIÓN: cierres vs intradía (19-ago-2026)**: el simulador canon evalúa el trailing stop sobre CIERRES diarios; una orden real de bróker persigue el máximo INTRADÍA y salta al TOCAR el nivel dentro de la sesión. Medido con `scripts/../lab (sesión 19-ago)/simulate-intradia.mjs` (réplica en malla 9 celdas): las cifras publicadas (47,7% CAGR / 44,9% confirmación / MAR 1,27) son **2-3 pp/año optimistas** frente a ejecución real (43,5-44,8% / 42,3-43,4% / MAR 1,15-1,25) — dato correcto para el texto del panel, PENDIENTE de aplicar (cambio solo de texto, no de estrategia; requiere OK expreso porque toca Rally Leaders). Validado por reproducción bit a bit del estudio `rally-joint-study.json` (edgePorFase de CAD_63 idéntico en los dos modos). Para adjudicar un retador usar SIEMPRE el **ensemble de 10 fases** (arranques 260..350, sondas P1 ≥7/10 fases + P2 ≥+2pp media) — la malla de 3 fases da falsos negativos (top-8 parecía fallar por el estadístico de peor-celda) y falsos positivos (cadencia 63 parecía ganar con jitter de 3 fases). Con el ensemble de 10 fases: **top-8 (5-25) SUPERA** en los dos modos — cifras ACTUALIZADAS por el estudio 7 (26-ago, dataset refrescado): 10/10 fases +5,0 pp a cierres (20 y 50 pb), 9/10 fases +3,8 pp en intradía (ambas convenciones; las cifras 10/10 +4,2-4,6 del 19-ago eran del dataset viejo) — sigue sin pasar a producción; cadencia 63 sigue REFUTADA en ambos modos. La réplica intradía vive ahora EN EL REPO: `scripts/rally-top8-intradia.mjs` (validada bit a bit contra el simulador canon en modo cierres, Δcurva=0 exacto; la carpeta lab del 19-ago ya no existe).
- **⚠️ LAS 10 FASES NO SON 10 MUESTRAS (auditoría estudio 9, 9-sep-2026)**: la correlación de retornos DIARIOS entre fases del ensemble en confirm es **0,92 de media (mín 0,86)** y la de la diferencia diaria candidato−v1.1 es 0,50 → **n efectivo ≈ 1,8**. Una "t pareada = 6,8 con 10/10 fases" mide robustez al CALENDARIO de rebalanceo, no evidencia independiente: ninguna t entre fases (F30 5,16; cortacircuitos −7,1; ratchet 6,84) es un test de significación. Además `sd` de `rally-study-lib.mjs:46` es POBLACIONAL (÷n): todas las t llevan un ×1,054 extra (no se toca la lib — 10 estudios congelados de producción dependen de ella; se documenta). Consecuencia práctica: los gates se deciden por magnitud y consistencia (peor fase, ambos costes, intradía, leave-one-out por ticker/evento), nunca por la t. Y todo edge grande debe pasar un **leave-one-out por evento**: si quitar UN ticker o UN día lo borra, es una trampa de calendario (el ratchet del estudio 9: +8,7 → +0,25 sin el salto de MU del 17-jul-2026).
- **Tras re-ejecutar cualquier estudio rally-***: correr sus `verify-*` ANTES de leer conclusiones (`verify-joint-recompute.mjs`, `verify-joint-cadence.mjs` a 20 y 50 pb, `verify-coherence-scan-recompute.mjs`, `verify-coherence-data-sanity.mjs`).
- **Estudios CERRADOS — no repetir** (detalles y cifras en la memoria de sesión, archivo `project_emrr_rally_leaders_estrategia_15ago.md`): pullback score (sin señal OOS), ponderar por riesgo (resta), filtros de selección por estado (0/10 pasa), ceñir stops en máximos (resta), cadencia 63 (trampa test-brillante/train-flojo), y **top-8 topes [4,20] absolutos (T8_FIX)** — eliminado con holgura por el estudio 7.
- **ESTUDIO 7 (26-ago-2026, `scripts/rally-top8-study.mjs` + `backtests/rally-top8-*.json`)**: top-8 [5,25] vs C0 con gates pre-registrados G1-G7. Veredicto: **NO PASA → C0 certificado** (G1 peor-celda confirm −0,26 pp y G6 peor-celda train −2,19 pp, ambos en celdas de cadencia 105). Auditoría adversarial independiente confirmó la aritmética bit a bit y RECOMENDÓ MANTENER el veredicto por ética de pre-registro, con acta honesta: significa "no pasa ESTE instrumento", no "candidato refutado" — T8_PROP gana 8/9 celdas confirm, 8/9 train, 10/10 ensemble a 20 y 50 pb y 9/10 en intradía×20pb E intradía×50pb, y sus 3 derrotas se concentran en cadencia 105 (8 posiciones concentradas son más sensibles a revisar tarde; sd de celdas 9,1 vs 6,5 pp). Dos vicios metodológicos MÍOS que el auditor dejó anotados: (a) el pre-registro no era verificable (scripts sin commitear antes de ejecutar) y (b) el fallo de G6 era computable de antemano (las celdas train son bit-idénticas entre datasets — los números que decidían G6 estaban en rally-joint-study.json desde el 17-ago). **Si algún día se corre un ESTUDIO 8**: commitear la cabecera de gates ANTES de ejecutar, eje de cadencia con potencia real (ensemble 10 fases × cadencias 63-105, gate por mayoría+media POR cadencia, no mín-de-9), y esperar datos de mercado genuinamente nuevos (el 10/10 del ensemble re-mide en parte la ventana que nominó al candidato en el estudio 6). Avisos si [5,25] llegara a producción: `assignSuggestedWeights` tiene FLOOR=4/CEIL=20 hardcodeados y `capNormalizeTarget` no tiene las guardas de infactibilidad de producción; además producción redondea el stop a entero % (`suggestedStopPct`) mientras el canon de estudios usa el fraccional — divergencia de display, inmaterial, pero sin documentar hasta hoy.
- **ESTUDIO 10 (26-oct-2026, timing de exposición de Rally-Test, gates `4c53707`)**: recortar en CODICIA extrema (H1) y recortar bajo SPY<EMA200 (H2) NO PASAN (−4 y −15 pp de confirm; H2 baja la caída 53→39% pero pierde 15 pp/año). Invertir en MIEDO (H3) pasa sus gates (+5,3 pp a 63 sesiones, 10/10 fases) pero depende de caídas en V (2020, 2025, 2026) y pierde en la lenta de 2022 (−12%): solo sirve para ESCALONAR la entrada del efectivo, no cambia el motor; propuesta pendiente de una 2.ª auditoría y del OK de Sergi. Estudios cerrados: no repetir H1/H2. Detalle en `docs/auditoria-semanal/2026-10-26-estudio10-timing.md`.
- **ESTUDIO 11 (27-oct-2026, entrada escalonada en 3 tramos, gates `31a1c4a`)**: NO PASA — escalonar cuesta −6,5 pp de retorno del año y no reduce de forma consistente P(año<0) ni la caída antes de 2022. Cerrado: no repetir. Tope de correlación (estudio 9) y volatilidad objetivo también cerrados; el universo no tiene datos de sector (no se inventa un tope por sector).

- **ESTUDIO 12 (12-nov-2026, régimen de mercado para Rally-Test, gates `ca772a6`, acta `docs/auditoria-semanal/2026-11-12-estudio12.md`)**: trailing según el ciclo **0 de 150** y exposición según el ciclo **0 de 24** (19 estados: EMA50/200, cruce de medias, RSI, Fibonacci, VIX, crédito, Fear&Greed interno, amplitud, estiramiento y RSI del top-5). Esperar una señal con el dinero parado pierde SIEMPRE (0,92-0,99). MIEDO del estudio 10 y "corrección con SPY sobre EMA200" FALLAN en confirm: el "pasa" de H3 era del train/COVID. Auditoría adversarial (reimplementación independiente, 0 diferencias, sin lookahead): los "vientos de cola" son UNA señal = "la estrategia acaba de caer" (9 episodios); solo aguanta K2 (líderes en su media de 50 o por debajo: confirm +10,5 pp, IC [−3; +26]). ⚠ Lecciones: (1) una ventana de 50 sesiones con UN arranque es un camino único — la frase "un trailing 15-25% habría perdido el doble en oct-nov" era falsa en 15 de 20 arranques; (2) el gate "exceso en train y confirm" lo pasa un estado sin información el 5-14% de las veces: exigir dejar-uno-fuera POR TRAMO; (3) la re-ancla de `scfg REGIMEN` afloja el stop base para siempre; (4) un estudio que tarda 5 s no tiene pre-registro verificable. Cerrado: no repetir. Ventana nueva 2-sep→11-nov (dataset extendido `scripts/estudio12-extiende-dataset.mjs`, canon intacto): v1.1 −9,1%, R21·H10 −12,0% (no confirma).
- **Tabla "Momento de mercado" del panel Rally-Test (12-nov-2026, commit `221db91`)**: SOLO contexto. `api/_lib/rallyTestContext.js` (SPY y VIX, sesiones cerradas) + `rsi14` de display en el motor de test; se calcula en el lote que completa el scan y va en el snapshot (`contexto`). Textos en `RALLY_TEST_MOMENTO` (`rallyTestRefresh.ts`): sin etiqueta de compra/venta y sin verdes, por orden del auditor. No entra en score, selección, pesos ni stop.
- **Saltos de trailing (12-nov-2026)**: un trailing tocado YA ha saltado aunque el precio rebote; se detecta por HISTORIA desde la entrada (`maximosDesde` → `saltoCierre`/`saltoIntradia`; `cotizar` de `cartera_ibk_export.py` → `rotoCierre`/`rotoIntradia`) y el aviso lleva texto estable (un email por salto).

- **ESTUDIO 13 (25-dic-2026, Rally-Test, gates `2ce80b0`, acta `docs/auditoria-semanal/2026-12-25.md`)**: dos hipótesis nuevas, las dos NO PASAN → v1.1 se mantiene. **H1 momentum robusto a saltos** (señal sin su mejor día: train peor fase −6,1 pp, caída +5,9 pp; retornos diarios con tope ±20%: train −0,5 pp, confirm −2,0 pp): los saltos SON parte del momentum que funciona en este universo. **H2 tres tramos escalonados** (un tercio revisado cada 21 sesiones): baja la dispersión entre fases al 57% y la caída de 2020 en 5 pp, pero confirm media −1,7 pp y peor fase de train −1,4 pp. Cerrados: no repetir. Dato útil: la media de 30 calendarios (62,9%) queda 1,7 pp bajo la de las 10 fases canónicas (64,6%) — parte de la cifra publicada es suerte de calendario. El script deja además la doble lectura con/sin COVID (train peor fase 53,6% → 43,0%; caída 53,4% → 39,7%; la confirmación no cambia) y la tabla de pérdida frente al capital invertido por día de entrada (mediana −11,1%, p75 −21,2%, p95 −36,5%; sin COVID −8,8% / −16,4% / −27,8%).
- **ESTUDIO 8 (25-dic-2026, Rally Leaders, gates `c212fda`, `scripts/rally-estudio8-top8.mjs`)**: top-8 [5,25] frente a C0 con el diseño que pidió el acta del estudio 7 (10 fases × cadencias 63/84/105, mayoría + media por cadencia, datos nuevos, contabilidad como cartera real anclada bit a bit). **Pasa G1-G9**: confirmación +6,6 / +5,0 / +4,4 pp (10/10, 10/10, 9/10), train +3,5 a +3,9 pp, caída 37,0% vs 36,2%, 2022-25 +3,8 pp, dejar-uno-fuera por ticker +3,7 a +5,1 pp, por evento 10/10, intradía 9/10 y +3,7 pp, ventana nueva sep-dic +1,1 pp (7/10). Queda NOMINADO (semana 1 de 2) en `backtests/liga-semanal.json`, pero la **auditoría adversarial del mismo día lo dejó DEBILITADO**: aritmética confirmada por réplica independiente y sin lookahead, pero es un dial de concentración monótono (N=5 68,9% … N=12 49,1% de confirmación; por train saldría 5, el 8 es arbitrario), frente a C0 con la misma volatilidad queda en +1,6 pp/año (IC95 0,0 a +3,2), cinco valores (WDC, PLTR, MU, VRT, ENR) son el 94% de la diferencia, sin los valores listados después de 2016 cae a +2,4 pp y la ventana nueva es ruido. **No se implementa por repetir G1-G9**: el 1-ene debe pasar los gates nuevos del acta (§C6) o se cierra como decisión de apetito de riesgo. ⚠ Lecciones para todo estudio: (1) un gate que no puede fallar no es un gate — antes de registrarlo, medir cuántas veces habría fallado en la historia (G9: 0,2%); (2) el dejar-uno-fuera se hace sobre los valores que más APORTAN A LA DIFERENCIA, no sobre los más seleccionados; (3) todo candidato que concentra más se compara con la referencia escalada a su misma volatilidad; (4) "ganar dos semanas" re-ejecutando el mismo script con 5 sesiones más es determinista: la segunda semana exige gates nuevos; (5) el simulador canon tiene tres artefactos que mueven los NIVELES publicados (no las comparaciones): el valor parado puede sustituirse a sí mismo (34% de los saltos; sin eso C0 ≈ −2,6 pp), las revisiones en festivo europeo venden los europeos (≈ +0,9 pp al corregirlo) y los huecos de calendario pierden dos retornos (≈ +0,6 pp).
- **Cerrados el 1-ene-2027 — no repetir** (detalle en el bloque «AUDITORÍA SEMANAL 1-ene-2027»): Rally-Test «dejar correr a los ganadores» y «solo EE. UU.» (estudio 14); Rally Leaders top-8 [5,25] (estudio 8b: apetito de riesgo, no mejora); Supreme suelo de volatilidad 8%.
- **Re-auditoría conjunta**: ~feb-2027, o antes si drawdown >25% o cambio de régimen (SPY<EMA200) — en ese caso REPORTAR, no cambiar. ⚠ El cambio de régimen se produjo el 31-dic-2026 (S&P bajo su EMA200): reportado en el acta del 1-ene-2027, sin cambios.
- **Supreme**: `scripts/recalibrate-supreme.mjs` con regla de PERSISTENCIA (un retador solo se recomienda tras ganar 2 recalibraciones consecutivas — nunca churning semanal). Módulo independiente: NUNCA cruzar con Rally ni SP500.
- **Auditoría semanal automática — VIERNES 03:00 Canarias (mandato Sergi 23-oct-2026; antes jueves 15:30 desde el 26-sep)**: tarea `emrr-auditoria-semanal-jueves` (el id conserva el nombre antiguo) en ~/.claude/scheduled-tasks/, cron `0 3 * * 5`. Es la ÚNICA ejecución de la semana que gasta tokens, con el máximo modelo y esfuerzo; el resto de la semana la sesión EMRR-Bolsa no hace nada. Subagentes: máximo 3 y en secuencia (el 22-oct tres en paralelo murieron por el límite mensual de gasto). Las ejecuciones del 15 y 16-oct terminaron en 16 s sin acta: el acta anterior es la lista de pendientes de la siguiente. Audita cada módulo POR SEPARADO.
  - **Rally-Test (dinero real) va en modo PROTEGIDO**: se audita y se prueban retadores, pero la estrategia NUNCA cambia sola. Hace falta una propuesta, el OK de Sergi y aplicarla en la siguiente revisión trimestral.
  - **Módulos sin dinero real** (Rally Leaders, Supreme, SP500, SCAN/TOP 8, paneles descriptivos) **van en modo AUTÓNOMO de mejora continua**, con foco en máxima rentabilidad. Esto levanta el congelado de §10b SOLO por esta vía.
  - **Gates del modo autónomo**: gates commiteados ANTES de ejecutar, walk-forward, ensemble de 10 fases, costes a 20 y 50 pb, leave-one-out por ticker y por evento, auditoría adversarial, y el retador debe ganar 2 semanas SEGUIDAS. Si pasa, se implementa, despliega y verifica.
  - **Registro**: actas en `docs/auditoria-semanal/`; estado de la liga en `backtests/liga-semanal.json`.
  - **Resumen a Sergi** por email, WhatsApp y Telegram (funciones de `scripts/nav_alert.py`).
  - **⭐ Mandato PERMANENTE (22-dic-2026)**: una sola auditoría con sus mejoras a la semana, los viernes; fuera de ella no se audita ni se mejora nada (se contesta y se arreglan fallos). Tiene que hacerse sí o sí y al 100%: cada viernes se VERIFICA ejecución terminada + acta de ese día + aviso enviado. ⚠ Hasta el 22-dic NINGUNA de las 12 ejecuciones automáticas había terminado (corrían en modo de permisos "default" — se quedaban ~49 min esperando un permiso — y sin modelo fijado: Opus 5.5/Haiku 5.5 a esfuerzo medio); las actas del 23-oct, 12-nov y 18-dic se hicieron a mano en la sesión EMRR-Bolsa. Desde el 22-dic la tarea tiene fijado Fable 5.2 a esfuerzo máximo (`update_scheduled_task`); el modo de permisos de la tarea SOLO lo cambia Sergi (Editar en la página de la tarea; lo puso en "Omitir permisos" el 22-dic) y la barra de una conversación NO es la configuración de la tarea. Respaldo: la sesión EMRR-Bolsa comprueba los viernes ~07:00 y, si la automática no terminó, hace ella la auditoría (nunca dos en una semana).
- **Informe semanal de Rally Leaders por email** (mandato 28-ago-2026): launchd `com.emrr.rally-weekly` ejecuta `scripts/rally_weekly_report.py` los **viernes 22:00 Canarias** (tras el cierre US) y envía por Mail.app a sergimaymo@gmail.com la evolución de los 10 tickers: rentabilidad de la semana por ticker (cierres AJUSTADOS) y de la cartera ponderada, comparación vs S&P 500 / Nasdaq 100 / SOXX, **cambios de composición** (quién entró y quién salió respecto al informe anterior, vía `state.json`), proximidad al trailing stop y avisos del motor. Solo GET a producción y a Yahoo: cero escrituras, no toca estrategia (§10c). Dedupe por semana ISO → un único email aunque launchd redispare al despertar el Mac; si Mail.app falla NO marca el estado, así que reintenta. Estado/logs en `~/Library/Application Support/RallyWeekly/`. ⚠️ Igual que CarteraIBK, el script que CORRE vive en `…/RallyWeekly/bin/` (TCC de macOS bloquea ejecutar desde el Escritorio): tras tocar el del repo hay que correr `bash scripts/sync-rally-weekly-agent.sh`.

---

## 10d. SISTEMA CARTERA IBK (fotos + export automático)

- **Carga por fotos** (`PortfolioCard` + `src/services/optimal2026Refresh.ts`): OCR client-side (tesseract.js), EXIF + downscale 2200px + PNG antes de OCR (verificado: MÁS preciso que full-res), etiqueta y valor en LÍNEAS DISTINTAS en la UI de IBK, identidad `NAV = VAL.MDO. + EXCESO LIQ. (±3%)` autocorrige, posiciones con separador decimal perdido se reconstruyen por valor÷precio. Foto de cabecera sola (0 posiciones) = carga VÁLIDA. UI: solo % invertido/efectivo + barra — SIN listado por ticker (mandato 16-ago). El input file va SIN atributo accept (compatibilidad iPhone).
- **Semántica IBK**: invertido = Σ(Posición × Último) = VAL.MDO. · efectivo = EXCESO LIQ. · total = NAV. Posiciones US cotizan en USD, totales de cuenta en EUR → FX implícito = VAL.MDO. / Σ(valores USD).
- **Resultado y órdenes frente al último scan (13-nov-2026, mandato de Sergi)**: `src/components/CarteraPlan.tsx` + `src/services/carteraPlan.ts` + `GET /api/rally-test/cartera` (action `test-cartera`, `api/_lib/rallyTestCartera.js`: cierres en la fecha de la foto y del scan + EUR/USD, solo sesiones cerradas). Cartera = foto de este dispositivo o, si no hay, el espejo del servidor. **Antes de calcular nada, la foto se contrasta con su propio valor de mercado en el servidor (`/api/rally-test/cuadre`, 29-dic-2026 — ver el bloque del final)**; `sanearUnidades` queda solo como respaldo si el servidor no contesta. Órdenes = acciones a vender/comprar para igualar los pesos del top-5 con el capital de las posiciones + el efectivo que el usuario elija añadir (0/25/50/100%/cifra); ventas primero; 2 decimales en EE. UU., enteras en Europa. Pérdidas SOLO en %. Botón propio "⟳ Escanear Rally-Test"; el evento `RALLY_TEST_ACTUALIZADO` sincroniza panel y tarjeta. Es información: el protocolo solo rebalancea en la revisión trimestral o si salta un stop, y la tabla lo dice.
- **Espejo servidor**: al cargar fotos con éxito, POST fire-and-forget a `/api/rally-scan/ibk-portfolio` (Redis 180d). Endpoint sin auth (riesgo aceptado, sin datos identificativos).
- **Export automático — REHECHO el 25-sep-2026 (decisión de Sergi: sigue RALLY-TEST, su estrategia real desde el 8-sep)**: launchd `com.emrr.cartera-ibk` (cada 5 min) ejecuta `scripts/cartera_ibk_export.py`. Solo propone OPERAR cuando lo manda el protocolo: **revisión trimestral** (fecha del servidor, `/api/rally-test/last → review`) o **salto de stop** (posición que desaparece/reduce en la foto, o cierre bajo el trailing 45%) → plan RESCAN2 sobre el **capital del módulo** (no el NAV) con `Cartera_RallyTest_<fecha>_<hora>.{xlsx,pdf}` por email. El resto de días: email de VALORACIÓN tras el cierre de EE. UU. (y al subir una foto nueva) con las 3 capas de la norma suprema + calidad del dato, pérdidas solo en %. **De la foto solo se usan unidades, NAV y efectivo** (el OCR metía la PyG como precio); precios de Yahoo validados. ⚠ Tras cada rebalanceo trimestral hay que actualizar `ENTRY_DATE`/`BASE_FX`/`REGISTRO` del script y `RALLY_TEST_LAST_REBALANCE` en `api/_lib/rallyScoreEngineTest.js`, y correr `bash scripts/sync-cartera-agent.sh`. Estado/logs en `~/Library/Application Support/CarteraIBK/` (estado v2). FORMATO PERMANENTE: importes € SIN decimales (round() real).
- **⚠ Unidades del OCR: cuadrarlas SIEMPRE con el total de la foto (20-dic-2026)**: la foto del 3-dic trajo símbolos que no eran posiciones (CORE, MICRO, ZF, FT, SP) y PANW como "ANT 18". Se registró 18 sin comprobar y el vigilante mandó un aviso FALSO de ">23.500 €". Reconstrucción correcta: precios de mercado de la HORA de la foto (`loadedAt`) × unidades bien leídas, y lo que falte hasta el VAL.MDO. ÷ precio = unidades de la posición dudosa (PANW ≈11,63). El agente solo acepta símbolos del `REGISTRO`. ⚠ Desde el 29-dic-2026 esa reconstrucción ya no se hace a mano ni con tablas por foto (`OCR_ALIAS` y `OCR_UNITS_FOTO` se han RETIRADO: la del 28-dic volvió a leer «ANT 18» y nadie lo corrigió): la hace el servidor para todos (`cuadrarFoto`, ver el bloque del final). Registros que deben coincidir: `REGISTRO`, `scripts/cartera-informe.mjs`, `NavAlert/posiciones.json` y `CarteraIBK/state.json`.

---

## 10e. RALLY-TEST — MÓDULO DE LABORATORIO (18-ago-2026)

Mandato de Sergi: *"haz una copia del módulo Rally Leaders que se llame Rally-Test para hacer pruebas
sobre este último **sin tocar nada** del módulo de Rally Leaders"*. **Rally Leaders (§10b) queda
CONGELADO**: todo experimento se hace aquí.

| Item | Value |
|---|---|
| Endpoints | POST /api/rally-test/{start,continue} · GET /api/rally-test/{last,news} → rewrites a `/api/rally-scan?action=test-*` (NO se crea función nueva: el plan Hobby está en su tope de 12) |
| 🪞 Paridad VISUAL (7-sep-2026) | Mandato Sergi: misma información por ticker que Rally Leaders SIN tocar el motor. Implementado como display puro: `computeEntryTimingTest`/`computeRunwayTest` (copias PROPIAS en `rallyScoreEngineTest.js` — no se importa nada de producción) emiten zona de entrada + recorrido; métricas nuevas mom126/prox52w/ext50; motivo del movimiento vía `?action=test-news` (handler `handleTestNews`, caché Redis `rally_news:test:<scanId>` — jamás pisa la de producción) + punto ● violeta y `MotivoDelMovimiento` propio en el panel; parrilla del desplegable reescrita con las métricas reales de LAB-M189 (la heredada pedía mom9m/rs3m/ATR/RVOL de producción y pintaba "—"); tooltip del stop corregido: FIJO 45%, no el adaptativo de producción. Tipos propios `RallyTestMetrics`/`RallyTestAsset` en `rallyTestRefresh.ts`. NADA entra en score/selección/pesos/stop. Auditoría multi-agente del mismo día (5 dimensiones + refutadores): display-only DEMOSTRADO con sondas (pesos bit-idénticos con/sin campos nuevos; runway=35 → stop sigue 45), producción byte-idéntica, y 2 fixes aplicados sobre la primera versión — EMA50 re-sembrada con la convención de producción (SMA-50 + serie desde barra 50; la semilla por primer-cierre volteaba el recorrido mostrado en tickers de ~200-250 barras, 0/510 divergencias tras el fix) y umbral `isNarrow` 748→780 (los +19px del punto dejaban la banda 748-762 con el chevron recortado). |
| ⚠️ REGLA DE EDICIÓN de `api/rally-scan.js` | Ese fichero contiene los handlers de PRODUCCIÓN y los de TEST, que son copias casi idénticas → **los anclajes de texto son ambiguos POR CONSTRUCCIÓN**. El 4-sep-2026 un parche ancló en un destructuring compartido y aterrizó en `handleContinue` de PRODUCCIÓN (violando la norma suprema: código muerto desplegado en Rally Leaders y HTTP 500 en el laboratorio por variable fuera de alcance). Regla desde entonces: todo parche sobre ese fichero debe anclarse con contexto que incluya un identificador `*Test*` (`fetchSpyBarsTest`, `runRallyTestBatch`, `saveLastRallyTestSnapshot`…), y tras editar, verificar que las funciones de producción quedan BYTE-IDÉNTICAS (`git diff` por función) ANTES de commitear — y siempre scan real de verificación del start Y del continue (el 500 solo aparecía en continue). |
| Backend | handlers `handleTest*` en `api/rally-scan.js` (los de producción NO se tocan) · token con versión propia `RALLY_TEST_V2_LABM189` (v2 desde 2-sep-2026: un token del motor viejo muere limpio) |
| Motor | **LAB-M189 v1.0 — motor PROPIO del laboratorio desde el 2-sep-2026** (mandato expreso de Sergi: "la fórmula de cálculo la ganas tú por tu cuenta"; ya NO es copia de producción). `api/_lib/rallyScoreEngineTest.js`: señal = momentum 189 sesiones SALTANDO las últimas 10 (descuenta eventos binarios tipo MRNA); score = 50+50·tanh((m−0,75)/0,75), elegible solo m>0, escala FIJA por ticker (sin normalización cruzada — restricción del scan por lotes); top-10 mostrado, INVERTIDOS los 5 primeros con pesos ∝(score−40) topes [10,40] Σ=100, puestos 6-10 = RESERVA a 0%; revisión ~63 sesiones; **v1.1 (mismo día, a petición de Sergi "sin stop loss no tienes red"): trailing stop 45% a cierres por posición — al saltar, RE-ESCANEAR y reinvertir todo según los pesos nuevos (modo RESCAN2: sin resetear el reloj del rebalanceo)**. Elegido por walk-forward en `scripts/rally-test-engine-study{,2,3}.mjs` (240+72 configs × 10 fases; asalto 1 — Sharpe-momentum/calidad/suavidad — quedó a la MITAD de C0; estudio 3: stops ceñidos 15-25% = whipsaw destructivo −28% en 2022 y 22 saltos/año, el 45% salta ~0,8/año y mejora train+confirm+DD+2022 a la vez; el modo RESCAN con reset de reloj COLAPSA las 10 fases del ensemble en 1 trayectoria — detectado y descartado, cuidado con reutilizarlo) |
| Backtest LAB-M189 v1.1 | Confirm 2022-26: media 64,6% · peor fase 56,1% · DD real pico-valle 38,8% · año 2022 −11,6% (v1.0 sin stops: 64,1% · 53,6% · 42,9% · −16,5%; C0: 53,3% · 43,7% · 36,9% · −12,9% — con pesos fijos; C0 como cartera real, comparable con LAB-M189 que ya deja derivar los pesos, dataset reparado: 52,9% · 42,9% · 37,9% · −13,6%); a 50 pb: 62,3% · 54,0% y el ganador por train se mantiene. **ACTA DE LA AUDITORÍA ADVERSARIAL (2-sep-2026)**: mecánica limpia (sin lookahead — sobrevive a lag +1 día —, costes de 2 patas correctos, bit-reproducible, 8/10 fases), PERO el edge es de la CONCENTRACIÓN K=5, no del motor (a K=10 pierde 64/64 vs C0); riesgo des-ventaneado: peor fase −42,9% pico-valle, año 2022 −34,5% vs −18,7% de C0; train nominal inflado ~3 pp por el arranque vacío de 84 sesiones del canon (edge de train honesto +10,7); esperanza honesta tras descuentos: **+2 a +4 pp/año comprando más drawdown**. Resultados: `backtests/rally-test-engine-study2{,-50bp}.json` |
| Jornada lab-day (3-sep-2026) | Mandato "pruébalo todo, tienes el día": ~90 configuraciones en 6 ejes con núcleo único `scripts/lab-day-core.mjs` (anclas BIT A BIT contra los estudios 2/3, anti-colapso integrado) + fases B-F (`scripts/lab-day-fase*.mjs`, JSONs en backtests/). **Resultado: v1.1 SOBREVIVE TODO** — señales (30: ventana×salto fino, RS vs SPY, prox máximos, consistencia, aceleración: la señal M189s10 es óptimo local en meseta), construcción (K3-K7, 5 pesos, stops 40-50/adaptativos, cooldowns), overlay de exposición por amplitud del universo (REFUTADO: el peaje de market-timing destroza el train y la caja llega tarde al crash — el agujero COVID −50% es ESTRUCTURAL a un top-5 momentum sin cortos), y cadencia×histéresis. **CANDIDATO NOMINADO, NO adoptado: R21·H10** (re-rank cada 21 sesiones, mantener mientras siga en top-10, vender al caer) — pasó el gate del día a 20 pb, pero la auditoría adversarial lo tumbó: edge de confirm estadísticamente CERO (t pareada 0,28), a 50 pb falla el gate estricto (−0,19 pp; precedente estudio 7: −0,26 mantuvo un NO PASA) y quien lo pasa a 50 pb es la variante SIN stop (el F45 cuesta −1,05 pp de cfMean), el eje R es un PICO dentado (R28 queda 8,8 pp bajo v1.1 — con cadencia manual irregular el edge se borra; R35 cae en la trampa de colapso), 58 comparaciones en el día sin pre-registro commiteado (vicio (a) del estudio 7, reincidente), y NO es operable a mano (el panel da 0% a los ranks 6-10 donde viviría ~85% del libro retenido — exigiría motor consciente del libro). **Si se re-examina**: gates commiteados ANTES, datos genuinamente nuevos, robustez con cadencia ALEATORIA R∼U[21,35], gate de 50 pb vinculante, y probar R21·H10 SIN stop (el mejor resultado no adjudicado del día: pasa el gate a ambos costes). Auditoría: código del núcleo certificado bit-exacto por referencia independiente (histéresis, caja virtual, 10 fases × 2 costes). |
| Auditoría del STOP (3-sep-2026) | Sergi preguntó por qué "se quitó" el trailing (malentendido: NUNCA se quitó — v1.1 lo lleva desde ayer y el panel lo muestra en los 10 tickers). Auditoría exhaustiva igualmente (`scripts/lab-stop-audit.mjs` + `backtests/lab-stop-audit{,-50bp}.json`): 14 anchuras (fijas 25-70%, adaptativas kv 0,75-1,5) × 10 fases × 2 costes, con **test PAREADO por fase** (la métrica correcta: sd entre fases ≈7 pp aplasta las medias sueltas). **VEREDICTO: F45 confirmado, el stop es prácticamente GRATIS** — coste en confirmación −0,4 pp con t=−0,43 (estadísticamente CERO), mejor trainWorst de todas (52,5%), **mejor DD real de todas (38,8% vs 39,6% sin stop)**, y meseta ancha 42-49% (no es un pico de suerte: trainWorst 52,3-52,7% y DD 38,8% idéntico en todo el rango). ⚠ TRAMPA DETECTADA: F30 luce +8,7 pp de confirm con t=5,16 (9/10 fases) pero es el patrón test-brillante/train-flojo que refutó la cadencia 63 — pierde en train (42,0% vs 52,5%), **empeora** el DD (42,4%) y hunde 2022 (−19,6% vs −11,6%). Rechazado por disciplina (elegir por TRAIN). Stops ceñidos ≤25% siguen siendo whipsaw (6,7 saltos/año, 2022 −21,9%). |
| ⚠️ EX-COVID — mandato Sergi (3-sep-2026) y su HALLAZGO | Sergi ordenó excluir el COVID de todo análisis del laboratorio ("cisne negro que altera los resultados"). Implementado en `scripts/lab-excovid.mjs`: ventana definida POR LOS DATOS (pico SPY 2020-02-19 → recuperación del mismo nivel 2020-08-10, 120 sesiones, 4,7% de la muestra), **ida y vuelta COMPLETA** (excluir solo el desplome y quedarse el rebote sería sesgo grosero), empalmando retornos derivados de la CURVA (incluye costes de rotación — la convención correcta de §10c). **DOS HALLAZGOS QUE INVIERTEN LA PREMISA**: (1) la ventana COVID cae **ENTERAMENTE DENTRO DEL TRAIN** (acaba ago-2020; el split es ene-2022) → **la confirmación 2022-26, que es la cifra out-of-sample que se publica y en la que se confía, NUNCA contuvo el COVID: todas las cifras de confirm de §10e ya eran ex-COVID** (delta medido: 0,0 pp en las 11 anchuras). (2) Para esta estrategia el COVID fue **NETO POSITIVO: +42,5% de media en el round-trip** (desplome −47% dentro de la ventana, pero el rebote de momentum lo compensó con creces) → excluirlo **EMPEORA** el train (−5 a −10 pp de peor-fase), no lo mejora. Ranking ex-COVID por train: F35 (45,0%) > F45 (41,8%) ≈ sin-stop (41,4%), pero con DD PEOR (43,8% vs 39,0% de F45) y 3× más saltos; a 50 pb F35 42,4% > F45 39,6% con el mismo patrón. **DECISIÓN: F45 se mantiene** — la ventaja de F35 en train (~3 pp) está dentro del ruido entre fases (sd ~6 pp) y se mide sobre un train 11% más corto (más ruidoso), mientras que la ventaja de F45 en drawdown es consistente en ambos niveles de coste y en ambas lecturas. Cambiar por 3 pp de un estadístico más ruidoso es exactamente el sobreajuste que la casa evita. |
| 🛑 CORTACIRCUITOS DE CARTERA — REFUTADO (4-sep-2026) | Sergi pidió "red para dormir tranquilos". Diagnóstico correcto: el trailing 45% protege POSICIÓN a posición, no la cartera (en COVID: −53% CON el stop puesto). Se construyó y estudió un cortacircuitos de EQUITY (`scripts/lab-red-dormir.mjs`, 26 configs: caída 10-25% × reentrada por espera o por amplitud). El resultado preliminar parecía oro — DD 53,4%→37,3% a "coste cero" (−1,05 pp, t=−0,6) — y la **auditoría adversarial lo tumbó demostrando un ERROR METODOLÓGICO MÍO**: medí el BENEFICIO con COVID incluido y el COSTE con COVID excluido. Durante esa ventana v1.1 hizo **+42,5%** (invertida en el rebote) y el cortacircuitos **−6,2%** (en caja): excluirla le regalaba **48,6 pp**. Con contabilidad coherente el coste real es **−8,27 pp/año, t=−7,1, pierde 10/10 fases**. Además: **colapso de fases 1/10** (toda regla a nivel de cartera liquida en las mismas fechas en todas las fases → n efectivo = 1) y **pico dentado** (1 punto de umbral mueve el coste 2-7 pp). **VEREDICTO: NO adoptar.** ⚠️ LECCIONES GRABADAS: (1) `segMetricsEx` (ex-COVID) SOLO vale para comparar estrategias con EXPOSICIÓN EQUIVALENTE en la ventana — para cualquier regla que cambie la exposición, beneficio y coste deben medirse en la MISMA muestra COMPLETA, porque el beneficio de protegerse vive dentro del crash que se excluiría; la premisa "el round-trip es neutral" es cierta para el SPY y FALSA para una cartera de momentum. (2) Todo estudio debe llamar a `evaluar()` o replicar su guarda `fasesDistintas` — `lab-red-dormir.mjs` la puenteaba. (3) Bug corregido: `lab-excovid.mjs` ejecutaba su estudio COMO EFECTO DE IMPORTACIÓN y pisaba su propio JSON. |
| 📊 Amplitud del universo (observable) | Lo ÚNICO que quedó en pie del estudio anterior, y sí está implementado: el scan de test cuenta cuántos tickers del universo tienen tendencia positiva (`amplitud: {analizados, positivos}` en `rallyBatchProcessorTest.js`, acumulado en los handlers, publicado en el snapshot) y el panel lo pinta con semáforo (≥55% ancho / ≥35% mixto / <35% estrecho). **Es CONTEXTO, no una regla**: no entra en score, pesos, selección ni dispara nada. Sirve para que Sergi vea la salud del mercado y acumule observación fuera de muestra — con 9 eventos en 10 años (de los cuales uno decidía todo) no hay base para automatizar nada. |
| 📉 DOS CAÍDAS — reportar SIEMPRE ambas (concepto Sergi 4-sep-2026) | (a) **pico-valle del patrimonio** (max DD estándar): Rally-Test 53,4% con-COVID, 37,9% en 2022. (b) **pérdida vs capital INVERTIDO** (lo que de verdad pierde el inversor, depende del día de entrada): entrada en día aleatorio → mediana del peor bache −10,6%, p75 −20,7%, p95 −41,4%, ≥50% = 0% de días salvo entrar en el pico pre-crash. El trailing 45% amortigua (b) vía el colchón de ganancias previas, NO por salir en ganancia (solo 10% de 73 saltos cierran en verde; salto medio −18,8% vs entrada, porque el stop es ancho y trailea desde el pico). Nunca dar (a) como "lo que perderías": dar las dos. Instrumentación: `cfg.registro` en lab-day-core.mjs (libro de saltos entryPx/exitPx/peak). |
| 🔬 ESTUDIO 9 (9-sep-2026) — "la máxima rentabilidad posible", PRE-REGISTRO SELLADO | Mandato Sergi: buscar el modelo más ganador con máxima libertad y trailing siempre. Primer estudio de la casa con gates COMMITEADOS ANTES de ejecutar (`e30e162`; auditor: integridad SÓLIDA — diff vacío, gates rederivados flag a flag, logs posteriores al commit). `scripts/lab-estudio9.mjs` + veredicto + `lab-leaderboard.mjs` (ranking global de 431 configs; los "89% de confirm" del estudio 3 eran COLAPSO 1/10 y ahora se marcan). Núcleo extendido con 3 opciones (RATCHET, corrCap, intradía HIGH/LOW) sin romper anclas. 22 configs en 5 ejes NUNCA probados: ratchet de ganancia, tope de clúster por correlación, momentum residual/composite, vol-target, topes de peso. **RESULTADO: NADIE pasa G1 (+2 pp train) a 20 ni 50 pb → v1.1 re-certificada (3ª vez) — solo en sentido NEGATIVO.** Lo más cercano: CAPS [8,45] +1,9 pp train (10/10 fases) sin ganar confirm — es el dial de concentración K5 ya conocido ([2,70] sería "mejor"), no un edge. ⚠️ **TRAMPA CATALOGADA — RATCHET 45→30@+100%**: confirm +8,7 pp con t=6,84 y 10/10 fases, train +0,3 (NO train-flojo)… y la auditoría adversarial lo redujo a **UN ticker, UN evento, UN día**: MU cierra el 17-jul-2026 a −30,03% de su pico, el ratchet dispara por 3 centésimas, RESCAN2 reforma ESE día y mete MRNA al 19% en 9/10 fases (v1.1: 2/10) justo antes de su +177% del 19-ago. Leave-one-out sin el salto de MU: +8,7 → +0,25 pp. Anchura 29% → 67,4%, 30% → 73,2%, 31% → 64,7%: pico de UN día. Además el ratchet implementado NO "asegura ganancias": el 85-93% de sus saltos se RECOMPRAN el mismo día (el ticker sigue en el top-5) con pico y entrada reseteados → el stop queda a −62% del pico previo. El "ratchet honesto" exigiría prohibir la recompra — y eso YA perdió (cooldown 10/21 en fase C: train 45,8 vs 52,5). **LECCIONES NUEVAS del auditor** (ver §10c): (1) el "confirm intradía sube 5 pp" de v1.1 es el MISMO billete (WDC intradía salta el 17-jul → misma reforma → MRNA); ex-MRNA intradía − cierres = **−2,0 pp**, y el relleno al nivel es de media PEOR que el cierre (−6,2 pp/fase en 56 saltos): la ejecución intradía real cuesta **2-4 pp/año y +50% de saltos, el 61% recomprados el mismo día**; (2) las cifras de v1.1 dependen de MRNA y de 8 meses de 2026: **confirm 64,6% → 54,4% ex-2026; train peor 52,5% → 46,2% ex-MRNA** — cifra honesta para Sergi: **confirm 2022-25 ≈ 52-54%, 2026 aparte**; (3) el modelo intradía (sin apertura en el dataset) es optimista ≤2 pp — cota pesimista "todo al LOW": 44,7/68,6. Nunca comunicar el 69,6% intradía ni el +8,7 del ratchet. |
| Persistencia | Redis `last_rally_test_snapshot` (clave propia: un scan de test NUNCA pisa `last_rally_snapshot`) |
| Frontend | `src/services/rallyTestRefresh.ts` (fórmula/cifras en `RALLY_TEST_BASELINE`; próxima revisión = la calcula el SERVIDOR desde el último rebalanceo real, 63 sesiones de NYSE — `RALLY_TEST_LAST_REBALANCE` en `rallyScoreEngineTest.js` → `/last → review`; antes "scan + 91 días", que nunca llegaba) · `src/components/RallyTestPanel.tsx` (violeta `#a855f7`; el pie publica el acta del auditor, incluidas las cifras de riesgo real) |
| Aislamiento UI | Desde 2-sep-2026 SÍ se registra en el bus de SCAN EMRR (mandato: el botón grande también lo escanea; conserva su botón propio) — pero sigue SIN disparar `RALLY_SCAN_UPDATED_EVENT`: ni la banda de alineación de cartera ni el export CarteraIBK ven un scan de test |
| Regla | El top-10 de Rally-Test YA NO coincide con Rally Leaders (motores distintos; ~7-8/10 solapan por leer ambos momentum largo). **PROHIBIDO proponer LAB-M189 (o cualquier variante) para producción sin estudio con gates PRE-REGISTRADOS Y COMMITEADOS antes de ejecutar** (lección de los estudios 7 y LAB-M189: ninguno de los dos los tenía) — diseño exigido en §10c (estudio 8) |

---

## 10f. MOTIVO DEL MOVIMIENTO — "¿por qué se ha movido este ticker?" (20-ago-2026)

- **Solo Rally Leaders, solo display.** `api/_lib/tickerNews.js` elige UN titular por ticker
  de entre los devueltos por el buscador de Yahoo (sin clave); NO participa en score,
  pesos, stops, selección ni rotación — si falla, el módulo funciona exactamente igual.
- **Guardas duras** (nacidas de fallos reales vistos en producción el 20-ago): el titular
  DEBE nombrar a la empresa (Yahoo devolvía noticias de otras compañías para tickers
  europeos) y DEBE describir un catalizador real — resultados, FDA, fusión, cambio de
  recomendación (una opinión de tertuliano o un patrocinio de eSports NO cuentan).
  Convocatorias/agenda ("celebrará conferencia...") restan y topan la puntuación.
  Sin catalizador → `null` → "sin motivo identificado", nunca se inventa una explicación.
- **SIEMPRE en español** (norma de Sergi, 20-ago-2026): traducción con MyMemory (gratuita,
  sin clave) + `GLOSARIO_ES` propio — los traductores automáticos destrozan la jerga
  financiera ("upgrades"→"actualiza") y los nombres propios ("Target"→"el objetivo");
  se protegen con testigos antes de traducir y se restauran después. Si la traducción
  falla se sirve el original y `idioma:"en"` lo delata (visible en el título/tooltip).
- **Endpoint**: `GET /api/rally-scan/news` (rewrite de `?action=news`, sin función nueva en
  Vercel) sobre el ÚLTIMO scan persistido; caché Redis 30 min por scanId (`?fresh=1` la
  salta, solo para verificación). Consulta SIEMPRE por símbolo Y por nombre de empresa y
  fusiona — Yahoo devuelve un conjunto rotatorio, la misma noticia entra y sale del top
  entre refrescos.
- **⚠️ VENTANA TEMPORAL −48h/+96h (api/_lib/tickerNews.js línea ~256): SOLO explica el
  movimiento DEL DÍA DEL SCAN, NUNCA un catalizador antiguo.** Un titular fuera de esa
  ventana se descarta y el módulo devuelve el mejor catalizador RECIENTE disponible —
  que puede ser una noticia real pero DISTINTA y NO relacionada con un salto de precio
  de hace más de ~4 días. Error real cometido el 28-ago-2026: consultado el motivo de
  MRNA días después de su +177% del 19-ago (evento Fase 3 melanoma Moderna/Merck,
  INTerpath-001 — verificado por WebSearch contra CNBC/Axios/Forbes/Motley Fool), el
  endpoint sirvió un titular real pero SIN RELACIÓN sobre una vacuna COVID (correcto:
  estaba dentro de SU ventana, respondía a la pregunta que SÍ contesta — el −4,6% de
  ESE día, no el +177% de 8 sesiones antes) y se presentó como si explicara el salto
  histórico. **Regla operativa: para el motivo de un movimiento de más de un par de
  días, o cuando hay dinero real en juego, verificar con WebSearch contra fuentes
  externas (CNBC, Reuters, Yahoo Finance, Motley Fool…) ANTES de afirmar un
  catalizador — nunca fiarse solo de este endpoint para eventos ya rotados fuera de
  su ventana.**
- **UI**: nota de una línea en el desplegable de cada ticker (`RallyPanel.tsx`) — verde si
  el ticker sube en la sesión del scan, roja si baja, gris si no hay motivo. El color lo
  marca el PRECIO, no el tono de la noticia (no se mide sentimiento).
- **AVISO EN LA FILA COLAPSADA (mandato 27-ago-2026)**: punto `●` ÁMBAR junto al chevron
  cuando ese ticker TIENE motivo; si no lo hay, NINGÚN símbolo (orden expresa de Sergi:
  antes había que desplegar los 10 uno a uno para saber cuáles tenían catalizador). Ámbar
  y no verde/rojo porque el aviso es de PRESENCIA, no de dirección — la dirección ya la da
  el % de sesión al lado. El hueco (width 9) se reserva SIEMPRE aunque no haya motivo: la
  regla de columnas fijas (§ mandato 11-ago) exige que ninguna fila se desplace respecto a
  la de arriba (verificado en producción: chevron a la MISMA x en las 10 filas, móvil y
  escritorio). Tooltip con el titular (se lee sin desplegar en escritorio) + leyenda de una
  línea en el bloque de metodología, que solo aparece si algún ticker del top-10 tiene
  motivo. Solo Rally Leaders: `RallyTestPanel` tiene su propia copia de la fila (§10e).

- **Aviso de patrimonio (mandato 9-sep-2026)**: launchd `com.emrr.nav-alert` ejecuta `scripts/nav_alert.py` **cada 30 min** y envía email (Mail.app → sergimaymo@gmail.com) cuando el NAV total de la cuenta IBK supera **23.500 €** (antirrebote: una sola vez; se re-arma solo si baja de 23.200 €). ⚠️ **NO hay conexión con Interactive Brokers**: el NAV se RECONSTRUYE = efectivo de la última foto + Σ(uds × precio Yahoo)/EURUSD, con las posiciones de `~/Library/Application Support/NavAlert/posiciones.json`. **Cada operación de Sergi (stop, rebalanceo, aporte) obliga a actualizar ese JSON** o el vigilante miente; el script tiene guarda propia (si un ticker cae bajo su trailing estimado avisa una vez de "cartera posiblemente desactualizada"). Canal móvil (iMessage a +34648423777) es best-effort y quedó SIN verificar el 9-sep (osascript de Messages colgado por TCC); WhatsApp es imposible sin la API de negocio de pago. Igual que CarteraIBK y RallyWeekly, el script que CORRE vive en `.../NavAlert/bin/`: tras tocar el del repo, `bash scripts/sync-nav-alert-agent.sh`.

- **⛔ PRECIOS DE MERCADO — FUENTE ÚNICA VALIDADA (9-sep-2026)**: todo análisis con dinero real usa `scripts/precios.mjs`; **prohibido llamar a Yahoo directamente** desde un script de cartera, y para el informe existe `node scripts/cartera-informe.mjs` (prohibido improvisar uno en /tmp — así nacieron los dos fallos). Origen: (1) `meta.chartPreviousClose` **depende del rango pedido** (DELL: 533,88 con `1d`, **425,00 con `5d`**, 453,77 con `1mo`) y produjo una variación diaria falsa de +9,7%; (2) se grabó como "cierre" un precio EN CURSO con el mercado abierto → la línea base de la cartera real nació con 0,77% de error (corregida). Garantías del módulo: cierre anterior con FECHA desde la serie · etiqueta `esCierre` · contraste del cierre con OTRO RANGO (aborta si difiere, G3a) · contraste con la vela de 1 minuto (G3b) · aborta si hay variación >15% sin confirmar (G4) · `cotizarCierres()` se niega a devolver datos con el mercado abierto. `variacionCartera()` calcula media ponderada y expone la suma de porcentajes marcada como **INVÁLIDA** (sumar los % de varios tickers no es una rentabilidad). Regresión: `node scripts/test-precios.mjs` (10 comprobaciones) tras tocar el módulo. **Mandato Sergi: avisar SIEMPRE cuando una fuente falle** — todo informe lleva bloque de calidad del dato y `nav_alert.py` manda su propio email si los precios no son fiables.

- **🔎 AUDITORÍA COMPLETA 25-sep-2026 — Fases 1 y 2 aplicadas (commits `26b278c`, `1d47ca1`)**. Norma de Sergi: *datos reales siempre; con mercado cerrado, el último cierre rotulado; si un dato no se puede actualizar, SE DICE*. Contratos nuevos que no hay que romper:
  - `providerCascade._parseYahooBars` devuelve `{ bars, gapDates, lastBarForming }`: `lastBarForming` = la última vela es de una sesión AÚN ABIERTA (precio intradía, nunca "cierre"), según `meta.currentTradingPeriod` de Yahoo. Los motores Rally/Rally-Test emiten `metrics.lastBarDate / lastBarForming / missingSessions` y los paneles los pintan ("sesión 25-sep · EN CURSO"). Yahoo es PRINCIPAL (decisión de Sergi); si entra un respaldo, `lastBarForming` se DEDUCE del horario de la bolsa (`deriveLastBarForming`).
  - Cotizaciones (`fetchYahooQuote`): % del día DERIVADO de la serie fechada con `priceDate`; nada de `chartPreviousClose` ni `regularMarketChangePercent`. Indicadores con `priceDate` anterior a hoy → "CIERRE dd/mm", nunca LIVE (MOVE se publica solo al cierre).
  - Cachés: histórico en memoria **15 min** (era 24 h y servía precios de la mañana por la tarde); SPY en Redis **4 h** (era 72 h) y la fuerza relativa se calcula con el SPY **alineado por fecha** (copia propia en `rallyScoreEngine.js` y en `technicalEngine.js` — módulos independientes, NUNCA un helper compartido entre módulos).
  - Rally y Rally-Test publican `tickersFallidos` (descargas fallidas; antes desaparecían con cobertura 100%). Pesos de Rally-Test por mayor resto → Σ = 100,0 exacto. Fear & Greed sin CNN y con <4/7 componentes → `ok:false` (nunca un 50 inventado). SP500 calcula la señal solo con cierres (descarta la vela en curso). Calendario de mercado (front `marketHours.ts` y back `_lib/scanSnapshot.js`) con horario de verano UE/UK, festivos y cierres anticipados.
  - `rallyTestRefresh.ts` tiene sus PROPIAS utilidades (fetch, antigüedad, sesión); de `rallyRefresh.ts` solo toma tipos e `initialRallyState`.
  - **Honestidad de cifras y estudios nuevos (25-sep-2026, todo aprobado por Sergi)**: Optimal Supreme publica solo lo que se reproduce (45,9% CAGR / DD 38,0% / MAR 1,21, EN MUESTRA; rango ~39-51% / 27-38%; la API sirve `backtest`, ya no `oos`). VIX: describe riesgo, no "mejor esperar" (1990-2026: con VIX ≥21 las caídas bruscas triplican pero la rentabilidad posterior no es peor — `backtests/vix-risk-2026-09-25.json`). Primeros backtests de Fear & Greed (solo el miedo extremo tiene ventaja), ciclo monetario (sin valor: ≈144 cambios de fase/año; etiquetas "tensión/distensión diaria") y Sectores/Flujos (describe, no predice; "Vol x" retirado; filtro 4 de Señal Óptima sin valor) — scripts `backtest-{fear-greed,monetary-cycle,sector-flows}.mjs`. ATR con OHLC ajustado. `/last` de Rally responde 503 si Redis falla (antes el mismo 404 que "no hay scan").
  - **Dataset de 10 años REPARADO (25-sep-2026)**: `data/universe-10y.json` tenía datos corruptos — MNST (barras antes/después de su split mezcladas), AVB (fusión con EQR), STLAP (relleno previo a la fusión Stellantis), CPG (cambio de divisa), HOLN (escisión), SOLB/ALTR/UNI (ajustes de dividendo falsos) y 265 barras europeas del 2-sep bajadas A MEDIA SESIÓN. Series corregidas o recortadas (nunca ratios inventados); copia previa en `data/universe-10y.backup-2026-09-25.json`. Efecto: confirmaciones de C0 y LAB-M189 IDÉNTICAS; solo baja el full de C0 (~−0,3 pp: STLAP era su 1.ª elección en abr-2021 por dato falso). `scripts/verify-coherence-data-sanity.mjs` revisa ya los 604 tickers (antes 11) con lista blanca de eventos reales. ⚠ Re-bajar el universo (`rally-fetch-universe.mjs`) puede reintroducir errores así (p. ej. el split de APH): pasar SIEMPRE el comprobador después. Los estudios antiguos guardados en `backtests/` se midieron sobre el dataset anterior; para re-medir con el reparado, `rally-drift-cost-audit.mjs --datos-reparados`.
  - **Validadores**: 66/67 en verde (`npm run validate:all` ejecuta ya TODOS, en paralelo, sin parar en el primer fallo; el 67.º es la prueba contra producción, solo con `--include-network`). Se borraron 13 obsoletos y se reescribieron 41 como pruebas de comportamiento (`scripts/validate-harness.mjs`, sin red ni Redis). Destapó un bug real ya corregido: `scan-snapshot` continue no comprobaba que el universo fuese el mismo que en el start (lotes cortados por posición → un despliegue a mitad de scan saltaba tickers con cobertura "100%"); ahora huella SHA-256 del universo ORDENADO y 409 `SNAPSHOT_UNIVERSE_CHANGED`.
  - ⚠ Las rutinas en la NUBE no sirven para auditar datos: su red bloquea `emrrclaude.vercel.app` y Yahoo (CONNECT 403). Auditar siempre desde el Mac.

- **🔎 AUDITORÍA SEMANAL 25-dic-2026 (primera automática que termina) — contratos y lecciones nuevas**:
  - **Los scans guardados caducaban a los 7 días** (`KV_TTL_SECONDS` en `kvStorage.js`): si nadie escaneaba en una semana, `/last` de TOP 8, Rally y Rally-Test daban 404, el panel quedaba vacío, CarteraIBK perdía el top-5 y RallyWeekly no podía enviar su informe. Pasó el 24-dic (último scan: 17-dic). **Resuelto el 29-dic: ahora 30 días** (ver el bloque del 29-dic). **Cada auditoría de los viernes sigue dejando un scan real nuevo de los tres** (start + continue): dato fresco y verificación.
  - **CarteraIBK ya no depende del scan para valorar**: sin scan sigue, lo dice en el bloque de calidad y usa la última fecha de revisión conocida (`state.lastReview`); si toca operar sin scan avisa UNA vez (`state.sinScanEvento`). La valoración diaria es la de la última sesión CERRADA (`state.lastValuationDate` = fecha de la sesión, no "hoy"): se recupera sola si el Mac dormía al cierre. Los rótulos salen de `ENTRY_DATE`.
  - **El plugin de privacidad no deja ejecutar desde Bash el script de CarteraIBK** (contiene el correo): no insistir. Sintaxis con un `ast.parse` genérico de `scripts/*.py`, sincronizar con `bash scripts/sync-cartera-agent.sh` y verificar con la pasada real del agente (log + `state.json`).
  - **`tickersFallidos: 4`** eran siempre los mismos: MT.PA, APAM.BR, ROG.SW y BT.LSE, líneas que Yahoo ya no sirve. No alteraban rankings (momentum +1% a +30% frente al +90% del 10.º). **Resuelto el 29-dic con el OK de Sergi** (ver el bloque del 29-dic; ⚠ la línea viva de Roche es ROP.SW, no RO.SW como proponía esta nota). Además el scan y el dataset de backtests difieren: el dataset lleva 13 valores de Lisboa que el scan no mira. Valores muertos aún en el universo: EA, AVB, EQR, REC.MI.
  - **Dataset**: el canon NO se re-descarga (anclas bit a bit); se extiende con `estudio12-extiende-dataset.mjs --end <última sesión cerrada>` → `data/universe-10y-ext-<fecha>.json`, y los estudios se corren desde un directorio temporal que enlaza `data/universe-10y.json` al extendido.
  - **Sobre `{ok, app, endpoint, timestampUtc}` completo** en todos los endpoints de lectura (optimal2026, sp500, master-indicators, fear-greed, monetary-cycle, rally-scan/last, scan-snapshot/last).
  - **SP500 publica lo que reproduce el motor** (`sp500-verify-engine.mjs`, desvío 0,0): 10,1/19,4 · 10,9/22,7 · 12,9/27,2 · 17,1/37,4 (antes las del estudio original, hasta 0,7 pp mejores).
  - **Optimal Supreme**: recalibración 25-dic → campeón 43,3% / 33,6% / MAR 1,29 (dentro del rango publicado); el retador de agosto no repitió. ⚠ El motor puntúa arriba a valores bajo OPA en efectivo (precio clavado, volatilidad ~3%: Intertek con el 83% el 25-dic) porque divide entre la volatilidad y su suelo de "valor muerto" es el 2%. El panel ya avisa (vol. < 8%); subir el suelo cambia la selección → gates (tipo "no daña" + recuento: el universo superviviente casi no contiene opadas).
  - **Motivo del movimiento**: los artículos de relleno ("up X% since last earnings report: can it continue?", "earnings estimates rising: will it gain?") ya no cuentan como catalizador (`AGENDA_U_OPINION` en `tickerNews.js`).
  - **"Le falta subir" se mide desde el PRECIO de hoy** (corrección del respaldo del 25-dic, commit `99cbf26`): `cartera-informe.mjs` y el email diario de `cartera_ibk_export.py` lo medían desde el máximo perseguido y se quedaban cortos cuando el valor cotiza bajo su máximo (MRNA 58% → 78%). La rama "ya asegura ganancia / ya no puede cerrar en pérdida" se sigue decidiendo por el máximo (stop ≥ coste). No volver a la base del máximo.
  - **El vigilante de las 07:17 (sesión EMRR-Bolsa) verifica cada viernes** la ejecución automática: run `succeeded`, acta completa y subida, email en el buzón, build/typecheck/validador, producción, que el motor de Rally-Test no cambió y que la cartera cuadra con `cartera-informe.mjs`. Lo deja escrito en el apartado F del acta. No es una segunda auditoría.

- **🔧 29-dic-2026 — las dos decisiones del acta del 25-dic, aplicadas con el OK expreso de Sergi ("ok a las dos decisiones, hazlo")**:
  - **Los tres scans se guardan 30 días** (`KV_TTL_SECONDS` en `kvStorage.js`; antes 7). Un scan viejo sigue rotulado en los paneles ("hace N d · DATO ANTIGUO"). Una semana sin escanear ya no vacía los paneles ni deja a CarteraIBK y RallyWeekly sin top. La cartera IBK (180 d), las noticias (30 min) y el SPY de referencia (4 h) NO cambian. Lo vigila `validate-scan-retention-30d.mjs`, que mira el comando SET real contra un Upstash simulado (ojo: el cliente agrupa los comandos en `…/pipeline`).
  - **`tickersFallidos` pasa de 4 a 0.** Universo: 605 valores, 592 escaneados (antes 606 / 593). MT.PA retirada (ArcelorMittal ya estaba por MT.AS); Aperam movida de Bruselas a Ámsterdam (APAM.AS); Roche y BT conservan su ticker real (ROG.SW, BT.LSE) y solo cambia lo que se pide a Yahoo: `YAHOO_EQUITY_ALIASES` en `providerCascade.js` (ROG.SW → ROP.SW, BT.LSE → BT-A.L). Alias y no cambio de código porque el ticker real es el que enseña el bróker (el plan de cartera casa posiciones por símbolo) y el que usan los proveedores de respaldo.
  - **⚠ Roche es ROP.SW, NO RO.SW.** El acta del 25-dic proponía RO.SW sin mirar el volumen: es la acción al portador (otra clase, ~15 M CHF/día, con prima del 2-6%). ROP.SW es el bono de disfrute, la línea del SMI (~440 M CHF/día), y sigue al ADR RHHBY ×8 con menos de un 1% de diferencia en dos años. **Lección: antes de dar por buena una línea sustituta, comprobar volumen, clase de acción y un contraste independiente (ADR u otra bolsa).**
  - **Copias que deben coincidir** con `YAHOO_EQUITY_ALIASES`: `YAHOO_ALIAS` en `scripts/rally_weekly_report.py` y en `scripts/cartera_ibk_export.py` (tras tocarlas, `sync-rally-weekly-agent.sh` / `sync-cartera-agent.sh`). Lo vigila `validate-yahoo-equity-aliases.mjs`, que además impide que las líneas muertas vuelvan y que dos valores pidan a Yahoo lo mismo. `api/_lib/yahooProvider.js` es un fichero sin uso (nadie lo importa): su `toYahooSymbol` propio NO lleva los alias.
  - **Efectos que hay que conocer**: (a) los scripts que descargan el universo en vivo (`recalibrate-supreme.mjs`, `backtest-optimal-supreme.mjs`, `rally-fetch-universe.mjs`, `rank-tickers.mjs`…) ven ahora tres valores más con datos (Aperam, Roche, BT) y uno muerto menos: una recalibración de Supreme puede moverse por eso; (b) el dataset canon `data/universe-10y.json` NO se toca: conserva MT.PA (serie muerta) y no tiene Aperam, Roche ni BT; (c) siguen en el universo cuatro valores muertos que no cuentan como fallidos: EA, AVB, EQR, REC.MI; (d) para la cartera real no cambia nada: ninguno de los cuatro está cerca del top-10 y no hay que operar.

- **🧮 29-dic-2026 (2) — FALLO de valoración de la cartera real corregido: la foto de IBK se contrasta consigo misma (commit `06858da`)**:
  - **Qué pasó**: la foto del 28-dic (14:55 UTC) volvió a traer Palo Alto como «ANT 18» y los símbolos fantasma CORE y MICRO. El agente de los emails dio por buenas 18 acciones (la corrección de `OCR_UNITS_FOTO` valía solo para la foto del 3-dic y el contraste de ±30% no lo veía) y mandó **cinco valoraciones infladas ≈10%** (23.452 → 24.156 €, cuando la propia foto marcaba NAV 21.874 €). La tarjeta de la web valoraba «ANT» con el precio de OTRA empresa (se probaba como `ANT.US`) y proponía «vender ANT, comprar PANW». Y el 29-dic salieron tres valoraciones en una noche (Yahoo perdió un rato la vela del día y la condición era "distinta de la última").
  - **Contrato nuevo — UN solo sitio**: `cuadrarFoto` / `buildCuadreFoto` en `api/_lib/rallyTestCartera.js`, servido por `GET|POST /api/rally-test/cuadre` (action `test-cuadre` de `rally-scan.js`, sin función nueva; GET = foto del espejo, POST = foto del dispositivo). Σ acciones × precio de la HORA de la foto (velas de 5 min de Yahoo: última vela ya CERRADA en o antes de `loadedAt`; EUR/USD igual) tiene que dar el VAL.MDO. de la cabecera: ±3% con precios de esa hora, ±6% si solo quedan cierres diarios (fotos de más de ~60 días). Respuesta: `posiciones[{ticker, unidades, unidadesLeidas, simboloLeido, estado}]` con estado `LEIDA | DECIMAL | DEDUCIDA | CONFIRMADA`, `noReconocidos`, `cuadre.cuadra` = `true | false | null` (null = no se pudo contrastar), `notas`, `metodoPrecio`, `definitivo`. La tarjeta y el agente del Mac preguntan ahí: dan siempre lo mismo.
  - **Reglas**: (1) un símbolo fuera del universo NO se valora nunca (`enUniverso:false`, también en `/api/rally-test/cartera`); (2) lecturas malas conocidas en `OCR_ALIAS_CARTERA` (hoy solo `ANT → PANW`; el alias vale solo si el valor real no está ya leído en la misma foto) → sus acciones se DEDUCEN del valor de la foto (lo que falta hasta el VAL.MDO. ÷ su precio); si las demás ya suman el valor, esa fila es ruido; (3) un decimal perdido solo se corrige en cifras leídas SIN decimales y si hay UNA única corrección que cuadra (el 3-dic, dividir CRWD entre 10 "cuadraba" por casualidad: por eso la fila dudosa se resuelve ANTES); (4) en cualquier otro caso → «NO cuadra» y no se da por buena.
  - **Tarjeta** (`CarteraPlan.tsx`, `carteraPlan.ts`: `fetchCuadreFoto`, `aplicarCuadre`): ≈ en las acciones deducidas; titular «NO FIABLE» si no cuadra y «PARCIAL» si falta algún precio; sin órdenes en esos dos casos; si el servidor no contesta, aviso ámbar y la lectura tal cual (sin valorar símbolos desconocidos).
  - **Agente** (`cartera_ibk_export.py`): unidades SOLO del cuadre (`cuadre_de_la_foto`, con copia local del resultado definitivo en `state.cuadres`); foto que no cuadra o sin contrastar → no se adopta y se reintenta; una cifra deducida no cuenta como venta (no dispara STOP); la valoración diaria solo avanza (`lastValuationDate < sesion`).
  - **Cuando el usuario confirme en IBK las acciones de una fila deducida**: apuntarlas en `UNIDADES_CONFIRMADAS[loadedAt]` y SUBIR `CUADRE_VERSION` (el cuadre definitivo del espejo se guarda 180 días en Redis como `ibk_cuadre:<versión>:<loadedAt>`).
  - **Cartera vigente (foto del 28-dic)**: NAV 21.874 € · invertido 21.548 € · efectivo 326 € · MRNA 20,28 · DELL 11,4248 · CRWD 12,36 · AMD 8,63 · **PANW ≈13,97** (deducida, cuadra al céntimo; 11,63 el 3-dic + ≈2,34 compradas después a un precio que no consta; base 468,02 $ aproximada; PENDIENTE de confirmar). Al cierre del 29-dic: posiciones 22.231 €, NAV ≈22.557 € (los tres sitios coinciden: tarjeta, `cartera-informe.mjs` y NavAlert).
  - **⚠ Límites conocidos**: (a) con UNA fila dudosa el cuadre no puede saber si además falta otra posición: lo que falte se lo atribuye a la dudosa (por eso lleva ≈ y pide confirmación); (b) una posición real que no esté en el universo de EMRR deja la foto sin cuadrar (se dice; habría que añadirla al universo o a un alias); (c) el lector de fotos sigue leyendo mal esa fila: cada foto nueva la volverá a deducir.
  - **Verificación**: `validate-cartera-cuadre-foto.mjs` (las dos fotos reales, el endpoint, la tarjeta y el agente) y `node scripts/mutaciones-cuadre-foto.mjs`, que provoca 21 cambios dañinos y comprueba que el validador los detecta todos (la primera pasada ordenada dejó escapar 3 y el validador se reforzó; correrlo tras tocar el cuadre) y, antes de desplegar, la tarjeta vista en el navegador con datos reales sin tocar producción: `scripts/verif-navegador/` (receta en `.claude/skills/verify/SKILL.md`). ⚠ Un servidor propio lanzado con `preview_start` se quedó colgado en una ventana de permiso de macOS que solo puede contestar el usuario.

- **🔎 AUDITORÍA SEMANAL 1-ene-2027 — contratos y lecciones nuevas** (acta `docs/auditoria-semanal/2027-01-01.md`):
  - **Hueco de Yahoo, medido.** Al acabar la sesión ampliada de cada bolsa (≈23:00 UTC en la Europa continental, ≈01:00 UTC en EE. UU.) Yahoo deja la última vela diaria con volumen pero SIN cierre durante una o varias horas (en medias sesiones, hasta el día siguiente); su cotización (`meta.regularMarketPrice`) sí trae el cierre. El 31-dic el cron de amplitud (GitHub, 21:30 UTC) corrió a las 01:57 con 4,5 h de retraso, dentro del hueco: amplitud y Optimal se calcularon con los cierres del 30 sin decirlo. **Hora segura para un scan con los cierres de EE. UU.: a partir de las 03:00 UTC.** Rellenar la vela con la cotización NO está hecho: es una propuesta pendiente de Sergi (toca el lector de precios de todos los módulos, también el de Rally-Test).
  - **`sessionDates: { usa, europe }`** en las respuestas de `/api/market-breadth` y `/api/optimal2026`: fecha de la última vela MÁS FRECUENTE por región, contada en todos los lotes (viaja en el token como `fechas`). Los paneles la pintan junto a la hora («cierres: EE. UU. 31-dic · Europa 30-dic»).
  - **El SPY de referencia solo se guarda completo**: `saveBenchmarkBars(bars, info)` con `info = { gapDates, lastBarForming }` del proveedor; `benchmarkSeriesIsCacheable` rechaza una serie con la última sesión en blanco o con la vela en curso. Clave Redis `benchmark_spy_bars_v2`. Los tres sitios que lo guardan (`rallyBatchProcessor.js`, `rallyBatchProcessorTest.js`, `scan-snapshot.js`) pasan esa información.
  - **La EMA200 del S&P necesita calentamiento**: con 251 velas daba 724,95 o 731,23 según la fórmula (real 727,44) y amplitud y Optimal se contradecían en el mismo cálculo. El régimen usa ahora 2 años de SPY en `marketRegimeHandler.js` (lookback 400), en `market-breadth.js` (`fetchSpyRegimeBars` → `regimeBars`, que decide `spyBullish`, FABLE01 y el régimen de Optimal, igual que su backtest). La fuerza relativa sigue con la serie de 1 año (`spyBars`): no cambia ninguna selección.
  - **El histórico de amplitud guarda UN registro por sesión** (`dropSameSessionTail`; cada registro lleva `session`). Repetir el scan ya no mueve el oscilador McClellan. El cron de amplitud tiene una segunda pasada a las 04:00 UTC (martes a sábado) que corrige una primera pasada caída en el hueco. El rótulo del veredicto solo dice «sobrecompra» con ≥75% de valores sobre su media de 50.
  - **Motivo del movimiento** (`tickerNews.js`): no cuentan un titular que termina en «?», una valoración («fully valued»), un «great news for» ni un resumen de varias empresas («Wall Street Wrap»); sí casan «downgraded/upgraded/acquired/approves».
  - **Validadores: 72 en verde** (nuevos: `validate-benchmark-serie-completa`, `validate-breadth-sesion-y-regimen`, `validate-motivo-titulares`; los dos primeros con 14 mutaciones cazadas de 14).
  - **Régimen de mercado: el S&P 500 cerró 2026 bajo su EMA200 (cruce el 31-dic; 10 años al 5,20%).** Disparador de §10c: se INFORMA y no se cambia (estudios 10 y 12).
  - **ESTUDIO 14 (Rally-Test, gates `e19347d`)**: «dejar correr a los ganadores» (no rebalancear lo que continúa: sin tope, con tope 40% y por umbral de 10 puntos) y «solo EE. UU.» NO PASAN. Dejar correr resta 2-3 pp en train, no aporta en confirmación y sin tope sube la caída 9 pp: **el rebalanceo trimestral completo de v1.1 aporta**; y Europa aporta (27% de las selecciones históricas; sin ella −2,4 pp de confirmación y −6 pp en 2022-25). Cerrados: no repetir. El núcleo del laboratorio gana opciones que no alteran el camino original: `cfg.correr` (`pesosCorrer`), `cfg.stats` (rotación, órdenes, concentración) y `cfg.aporte`. Dato: v1.1 rota el 493% del capital al año en ≈35 órdenes; el mayor valor pesa de media el 31% (máximo 55%).
  - **ESTUDIO 8b (Rally Leaders, gates `0f8d0c7`, `scripts/rally-estudio8b-top8-gates-nuevos.mjs`, sobre el núcleo independiente del auditor)**: top-8 [5,25] falla 3 de los 6 gates nuevos — a igual volatilidad no gana en train sin 2020 (−0,3 pp), sin los listados después de 2016 queda en +1,1 pp en 2022-25 (5/10) y a igual riesgo el 8 (+1,3 pp) no es mejor que el 7 o el 5 (+2,2 pp). **CERRADO como decisión de apetito de riesgo, no una mejora**; no reabrir sin ≥1 año de datos nuevos. C0 se mantiene.
  - **Supreme, suelo de volatilidad 8% (gates `b48b689`, `scripts/supreme-estudio-suelo-vol.mjs`)**: NO PASA el «no daña» (−2,7 pp de CAGR, +2,8 pp de caída). En 10 años el único valor inmovilizado elegido fue Intertek (sep-dic 2026) y estar aparcado ahí ayudó por casualidad. Cerrado; queda el aviso del panel. `recalibrate-supreme.mjs` tiene un modo estudio por entorno (`SUPREME_ESTUDIO=1`, `SUPREME_VOL_FLOOR`, `SUPREME_FROM`) que no emite veredicto ni toca el estado de persistencia.
  - ⚠ Lecciones: (1) un pre-registro cuyas cifras ya se conocen (las midió un auditor) debe declararse «formal, no ciego» y tomar los umbrales de una norma anterior; (2) un «no daña» puede fallar por un único episodio: decirlo tal cual, sin forzar el cambio por el argumento de diseño; (3) antes de repetir un cálculo que escribe en un histórico, comprobar si añade o sustituye; (4) dos fórmulas de la misma media con poco histórico son dos indicadores distintos.

---

## 11. OPERATIONAL INVARIANTS (never violate)

These are absolute rules. No exception, no workaround:

```
INV-01  GLOBAL_TOP8_FINAL ← only when coveragePercent === 100
INV-02  operationalDecisionAllowed ← only when all 9 scoreInputIntegrity = "REAL"
INV-03  Redis save ← only when the completing start/continue batch confirms GLOBAL_TOP8_FINAL
INV-04  No mock data in production ← ENABLE_REAL_API_CALLS=true is the gate
INV-05  HTTP 409 when markets closed ← correct behavior, not a bug
INV-06  snapshotToken ← HMAC-signed, never forge or skip validation
INV-07  Never mix REAL + PARTIAL in same TOP 8 response
INV-08  Build must pass ← never push a broken build
INV-09  All 6 env vars must be set ← app silently degrades without them
INV-10  Batch provider calls ≤ 150 ← stay within 10s Vercel timeout
```

---

## 12. VERCEL CONSTRAINTS (Hobby plan)

| Constraint | Value | Impact |
|---|---|---|
| Function timeout | 10 seconds | Batch calls capped at 150 |
| Function size | 50 MB | No heavy npm packages |
| Bandwidth | 100 GB/month | Not a concern |
| Deployments | Unlimited | Auto on every push to main |
| Redis (Upstash free) | 500k commands/month | ~1000 scans/month safe |

**If timeout is hit:** snapshotToken allows seamless continuation. Frontend retries automatically.

---

## 13. MARKET HOURS

> User is in **Canary Islands (WET = UTC+0 winter, UTC+1 summer)** — always use Canary Islands time.

| Market | Exchanges | Open (CET) | Close (CET) | Open (Canarias) | Close (Canarias) |
|---|---|---|---|---|---|
| Europe | XETRA, EPA, AMS, BME | 08:00 | 17:30 | **07:00** | **16:30** |
| US | NYSE, NASDAQ | 14:30 | 21:00 | **13:30** | **20:00** |
| Both open | — | 14:30 | 17:30 | **13:30** | **16:30** |

**Morning scan (before 13:30 Canarias):** only European tickers (XETRA, Euronext, BME)  
**Afternoon scan (13:30–16:30 Canarias):** both EU + US — maximum universe, best coverage  
**Master Indicators:** work any time (EODHD returns last-close outside market hours)

---

## 14. PERSISTENCE SCHEMA

### Upstash Redis
```
Key:    "last_scan_snapshot"
Type:   JSON object (ScanSnapshotResponse)
TTL:    2592000 seconds (30 days — desde el 29-dic-2026, decisión de Sergi; antes 7)
Write:  POST /api/scan-snapshot/{start,continue} al completar (isGlobalTop8Final === true) — NO existe endpoint finalize
Read:   GET /api/scan-snapshot/last → on every dashboard load
Client: Redis singleton in api/_lib/kvStorage.js
```

### Browser localStorage
```
Key: "emrr_session_cache"
  → masterIndicators: MasterIndicator[] + timestamp + dataMode
  → top8Result: Top8Asset[] + scanState (if coverage=100)
  → sessionTimestamp: ISO string

Key: "emrr_scan_state"
  → Partial<ScanState> (scanId, snapshotToken, coveragePercent, batches)
  → Deleted when coverage reaches 100 or scan resets
```

---

## 15. ERROR HANDLING PATTERNS

### API endpoints
```javascript
// Pattern for every endpoint handler:
try {
  // work
  return sendJson(response, 200, { ok: true, ...data });
} catch (error) {
  return sendJson(response, 500, { ok: false, error: "INTERNAL_ERROR" });
}
```

### Frontend fetch calls
```typescript
// Pattern in services/realDataRefresh.ts:
// 1. AbortController with 8000ms timeout
// 2. Throw on !response.ok (triggers catch in DashboardPage)
// 3. DashboardPage .catch() shows toast + sets ERROR state

// Silent catch ONLY for non-critical background loads:
fetchLastScanSnapshot().catch(() => showToast("Sin datos de sesión anterior", "info"));
```

### Provider calls (EODHD / Finnhub)
```javascript
// Pattern in api/_lib/ providers:
// 1. AbortController 8000ms
// 2. Return { ok: false, reason: string } on failure — never throw
// 3. Caller checks ok before using data
// 4. Provider failure = DATA_UNAVAILABLE, not ERROR
```

---

## 16. VISUAL DESIGN SYSTEM

```
Background:    #0f0f1a   (deep navy)
Panel:         #16162a   (card background)
Card:          #1c1c32   (inner cards)
Elevated:      #222240   (modals / elevated)

Gold accent:   #f59e0b   (primary actions, highlights)
Gold soft:     #fbbf24   (hover states)
Green:         #10b981   (positive, operational)
Red:           #ef4444   (negative, error)
Amber:         #eab308   (warning, partial)

Text primary:  #f0ece0
Text muted:    #9ca3af
Text dim:      #6b7280
Text very dim: #4b5563

Border:        rgba(255,255,255,0.06)
Border gold:   rgba(245,158,11,0.25)

Radius large:  12px   (section blocks)
Radius medium: 10px   (cards)
Radius small:  6px    (buttons, badges)
Radius pill:   999px  (market pills)
```

### Grid breakpoints
| Width | Status grid | Indicator grid |
|---|---|---|
| ≤ 460px (iPhone) | 2 cols | 2 cols |
| 461–979px (tablet) | 3 cols | 4 cols |
| ≥ 980px (desktop) | 3 cols | 7 cols |

### Touch targets (iOS requirement)
- Minimum height: 48px for all interactive elements
- `touch-action: manipulation` on all buttons (removes 300ms delay)
- `-webkit-tap-highlight-color: transparent` on all buttons

---

## 17. WHAT CLAUDE MUST NEVER DO

```
❌ Push code without running npx vite build first
❌ Change api/_lib/scanSnapshot.js token logic without full understanding
❌ Remove the HMAC signature from snapshot tokens
❌ Allow mock data to reach production
❌ Promote a partial scan (coveragePercent < 100) to GLOBAL_TOP8_FINAL
❌ Add setTimeout/setInterval without a corresponding clearTimeout/clearInterval
❌ Use console.log in production code
❌ Add new npm packages without checking bundle impact
❌ Change shared/types/domain.ts without updating all consumers
❌ Partial file updates — always update all affected files together
❌ Break the { ok, app, endpoint, timestampUtc } API response envelope
❌ Crear archivos nuevos en api/ raíz (límite 12 funciones Vercel — usar action= en handlers existentes)
❌ Cambiar parámetros de estrategia (score, stops, pesos, top-N, cadencia, selección) sin estudio walk-forward que supere los gates de §10c
❌ Confiar en `npx tsc --noEmit` a secas — el typecheck real es `npx tsc -p tsconfig.app.json --noEmit` (ver nota final)
```

---

## 18. WHAT CLAUDE MUST ALWAYS DO

```
✅ Read CLAUDE.md at the start of every session
✅ Run npx vite build before every commit
✅ Update ALL affected files in one pass (CSS + components + API)
✅ Verify the change doesn't break existing functionality
✅ Respetar el orden del §10 en DashboardPage (dictado por Sergi 16-ago — no reordenar sin su OK)
✅ Use operationalDataPolicy.ts as the single authority for operational status
✅ Keep all API calls in services/realDataRefresh.ts
✅ Keep all types in shared/types/domain.ts
✅ Surface errors to the user via showToast — never swallow silently
✅ Test the golden path mentally: load → indicators → scan → TOP 8 → share
```

---

## 19. GOLDEN PATH (manual test checklist)

Run this mental checklist before every deploy:

```
□ Page loads → MasterIndicators show real EODHD prices
□ SCAN FULL button visible in sticky header
□ With markets closed → scan shows reason, does not crash
□ With markets open → scan starts, shows progress bar
□ Coverage bar advances as batches complete
□ At 100% coverage → TOP 8 appears with scores
□ Compartir TOP 8 → iOS share sheet opens
□ Reload page → MasterIndicators persist from localStorage
□ If previous scan exists → TOP 8 loads from Redis
□ Logout → returns to splash screen
```


## Typecheck (IMPORTANTE)
`npx tsc --noEmit` a secas es un NO-OP en este repo (tsconfig.json raíz solo tiene
references y files:[]). El typecheck REAL es:
```
npx tsc -p tsconfig.app.json --noEmit
```
El 11-ago-2026 este no-op ocultó dos identificadores sin importar en la ruta de subida
de fotos (Optimal2026Panel), rotos en producción durante ~1 semana. Vite build NO
typechecka: no confiar en que "compila" signifique "tipos correctos".

## Validación de api/ (IMPORTANTE)
La misma trampa, versión backend: `npx vite build` NO toca `api/` en absoluto — solo
compila `src/`. Un import roto o un endpoint sin `export default` en `api/` pasa el
build limpio y solo revienta en runtime, en producción. El 23-ago-2026 esto casi tumbó
scan-snapshot, rally-scan y market-breadth al mover `api/universe.js` a `_lib/`: el
build no dio ningún aviso, y solo grepear "quién importa este fichero" destapó el riesgo
a tiempo. El validador que lo habría cazado solo:
```
node scripts/validate-api-endpoints-import.mjs
```
Carga en runtime CADA función de `api/` raíz + `api/cron/` (import real, sin ejecutar
ningún handler ni tocar Redis/proveedores) y falla si algún import no resuelve o falta
`export default`. También avisa si se supera el límite de 12 funciones del plan Hobby.
Ejecutar SIEMPRE que un commit toque algo dentro de `api/` — se descubre automáticamente
en `npm run validate:all` por el prefijo `validate-`, o suelto con
`npm run validate-api-endpoints-import`.
