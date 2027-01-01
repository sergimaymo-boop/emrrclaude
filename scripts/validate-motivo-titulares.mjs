// «Motivo del movimiento»: solo cuenta como motivo un HECHO de la empresa, no un artículo de
// opinión, una pregunta de análisis ni una noticia de otra compañía (display de Rally Leaders y
// de Rally-Test; no entra en ningún score). Prueba de comportamiento sobre puntuarTitular() con
// titulares REALES vistos en producción: los que se colaron (20-ago, 25-dic-2026 y 1-ene-2027)
// no deben llegar al mínimo de catalizador (4), y los hechos de verdad sí. Sin red.
import assert from "node:assert/strict";
import { repoUrl } from "./validate-harness.mjs";

const { puntuarTitular, mencionaEmpresa } = await import(repoUrl("api/_lib/tickerNews.js"));
const MINIMO = 4;
const nota = (titular, nombre, ticker) => puntuarTitular(titular, { nombre, ticker, horasDesde: 6 });

const NO_SON_MOTIVO = [
  ["Is Dell Technologies (DELL) Fully Valued Following Strong Results And AI Backlog Growth?", "Dell Technologies", "DELL"],
  ["CBRS Hyperscaler Deals Lift Demand Visibility: Can It Beat AMD & INTC?", "Advanced Micro Devices", "AMD"],
  ["Bill Ackman Warns of “a Massive Global Cyber Security Problem.” That’s Great News for Palo Alto", "Palo Alto Networks", "PANW"],
  ["Why Is Dell (DELL) Up 21.5% Since Last Earnings Report?", "Dell Technologies", "DELL"],
  ["Earnings Estimates Rising for NetApp (NTAP): Will It Gain?", "NetApp", "NTAP"],
  ["Dell Technologies to Hold Conference Call September 1 to Discuss Second Quarter Results", "Dell Technologies", "DELL"],
  ["Is CrowdStrike Overvalued After Its Earnings Beat", "CrowdStrike", "CRWD"],
  ["Analyst says Moderna results could disappoint", "Moderna", "MRNA"],
];
for (const [t, nombre, ticker] of NO_SON_MOTIVO) {
  assert.ok(nota(t, nombre, ticker).catalizador < MINIMO, `no es un motivo: «${t}»`);
}

const SI_SON_MOTIVO = [
  ["Moderna and Merck cancer vaccine cuts risk of recurrence in Phase 3 trial", "Moderna", "MRNA"],
  ["Palo Alto Networks beats earnings estimates and raises full-year guidance", "Palo Alto Networks", "PANW"],
  ["FDA approves Moderna's combination flu and COVID vaccine", "Moderna", "MRNA"],
  ["Humana to be acquired by Cigna in $60 billion merger", "Humana", "HUM"],
  ["AMD cuts revenue outlook on export curbs", "Advanced Micro Devices", "AMD"],
  ["Dell Technologies downgraded by Morgan Stanley on margin pressure", "Dell Technologies", "DELL"],
];
for (const [t, nombre, ticker] of SI_SON_MOTIVO) {
  assert.ok(nota(t, nombre, ticker).catalizador >= MINIMO, `sí es un motivo: «${t}»`);
}

// Un resumen de varias empresas trae la palabra catalizadora pero no dice de quién: no llega al
// listón de especificidad (8), aunque nombre el ticker y sea de hoy.
const resumen = nota("Wall Street Wrap: Analysts Back SPCX, SHOP and ANT– GEV, PANW, PEP Draw Downgrades", "Palo Alto Networks", "PANW");
assert.ok(resumen.total < 8, `un resumen de varias empresas no es el motivo de ninguna (total ${resumen.total})`);
const concreto = nota("Palo Alto Networks downgraded to neutral at Goldman Sachs", "Palo Alto Networks", "PANW");
assert.ok(concreto.catalizador >= MINIMO && concreto.total >= 8, "la rebaja contada en un titular propio sí es un motivo");

// Una noticia que no nombra a la empresa nunca puntúa, diga lo que diga.
assert.equal(mencionaEmpresa("ATRenew reports record quarterly results", { nombre: "Saipem", ticker: "SPM" }), false);
assert.equal(nota("ATRenew reports record quarterly results", "Saipem", "SPM").total, -Infinity);

console.log(`Motivo validation OK: ${NO_SON_MOTIVO.length} titulares de opinión o relleno rechazados y ${SI_SON_MOTIVO.length} hechos aceptados.`);
