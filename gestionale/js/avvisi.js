// Avvisi per ogni collaboratore: giorni di presenza non compilati e ore di presenza non registrate nel Registro ore.
// Li vedono il collaboratore (Dashboard e Presenze) e l'amministratore (per tutto lo studio).
import * as D from "./data.js";
import { e, stato } from "./ui.js";
import { oggiISO, aggiungiGiorni, lavoraIl, conVacanze, fmtData, fmtDurata } from "./regole.js";

const SOGLIA = 15;          // minuti di presenza non registrati oltre i quali il giorno viene segnalato
const GIORNI_BUCHI = 56;    // le ore non registrate si controllano sulle ultime 8 settimane

/** Calcola gli avvisi di una persona. pres/reg/vacanze si possono passare se già caricati. */
export async function avvisiDi(uid, profilo, dati = {}) {
  const oggi = oggiISO(), ieri = aggiungiGiorni(oggi, -1);
  const da = aggiungiGiorni(oggi, -120);
  const [presL, regL, vac] = await Promise.all([
    dati.pres || D.listaPresenze(uid, da, ieri).catch(() => []),
    dati.reg || D.listaRegistrazioniPeriodo(aggiungiGiorni(oggi, -GIORNI_BUCHI), ieri).catch(() => []),
    dati.vacanze || D.listaVacanze().catch(() => [])]);
  const pres = conVacanze(Object.fromEntries(presL.map(p => [p.data, p])), vac, uid, profilo);
  // si controlla solo da quando la persona compila le presenze
  const dal = profilo?.inizioPresenze || presL.map(p => p.data).sort()[0];
  if (!dal) return { mancanti: [], buchi: [], minBuchi: 0 };
  const inizio = dal > da ? dal : da;
  const mancanti = [];
  for (let d = inizio; d < oggi; d = aggiungiGiorni(d, 1)) {
    const p = pres[d];
    if (lavoraIl(profilo, d) && !(p && (p.minuti != null || p.assenza))) mancanti.push(d);
  }
  const buchi = [];
  if (!profilo?.backoffice) {
    const regGiorno = {};
    regL.filter(r => r.autoreUid === uid && r.tipo !== "nota").forEach(r => { regGiorno[r.data] = (regGiorno[r.data] || 0) + (r.minuti || 0); });
    const daB = aggiungiGiorni(oggi, -GIORNI_BUCHI);
    for (const [d, p] of Object.entries(pres)) {
      if (d < daB || d >= oggi || d < dal || !p.minuti) continue;
      const vuoto = p.minuti - (regGiorno[d] || 0);
      if (vuoto >= SOGLIA) buchi.push({ data: d, min: vuoto, presenza: p.minuti, registrate: regGiorno[d] || 0 });
    }
    buchi.sort((a, b) => b.data.localeCompare(a.data));
  }
  return { mancanti, buchi, minBuchi: buchi.reduce((s, x) => s + x.min, 0) };
}

/** Riquadro degli avvisi (compatto). Ritorna "" se non c'è niente da segnalare e ok = false. */
export function htmlAvvisi(av, { ok = true, link = true, sobrio = false } = {}) {
  if (sobrio) {
    // versione discreta, sotto la tabella delle Presenze: due righe di testo con i giorni cliccabili
    const giorni = (lista, testo) => lista.map(x => `<button type="button" class="link-g" data-vai-giorno="${x.data || x}">${e(testo(x))}</button>`).join(", ");
    const r = [];
    if (av.mancanti.length) r.push(`<p><span class="punto-r" aria-hidden="true"></span>${av.mancanti.length} ${av.mancanti.length === 1 ? "giorno" : "giorni"} senza presenza: ${giorni(av.mancanti.slice(-8).reverse(), d => fmtData(d).slice(0, 5))}${av.mancanti.length > 8 ? " …" : ""}</p>`);
    if (av.buchi.length) r.push(`<p><span class="punto-r" aria-hidden="true"></span>${fmtDurata(av.minBuchi)} di presenza non registrate nel Registro ore: ${giorni(av.buchi.slice(0, 8), b => `${fmtData(b.data).slice(0, 5)} (${fmtDurata(b.min)})`)}${av.buchi.length > 8 ? " …" : ""}</p>`);
    return r.length ? r.join("") : `<p class="tenue">✓ Presenze e ore in ordine</p>`;
  }
  const righe = [];
  if (av.mancanti.length) righe.push(`<div class="avv-riga">${stato("urgente", `${av.mancanti.length} ${av.mancanti.length === 1 ? "giorno" : "giorni"} senza presenza`)}
    <div class="avv-date">${av.mancanti.slice(-6).reverse().map(d => `<button type="button" class="chip-g" data-vai-giorno="${d}">${e(fmtData(d).slice(0, 5))}</button>`).join("")}${av.mancanti.length > 6 ? `<span class="tenue">e altri ${av.mancanti.length - 6}</span>` : ""}</div></div>`);
  if (av.buchi.length) righe.push(`<div class="avv-riga">${stato("urgente", `${fmtDurata(av.minBuchi)} di presenza non registrate nel Registro ore`)}
    <div class="avv-date">${av.buchi.slice(0, 6).map(b => `<button type="button" class="chip-g" data-vai-giorno="${b.data}" title="Presenza ${fmtDurata(b.presenza)} · registrate ${fmtDurata(b.registrate)}">${e(fmtData(b.data).slice(0, 5))} · ${fmtDurata(b.min)}</button>`).join("")}${av.buchi.length > 6 ? `<span class="tenue">e altri ${av.buchi.length - 6} giorni</span>` : ""}</div></div>`);
  if (!righe.length) return ok ? `<div class="avv-riga">${stato("ok", "✓ Presenze e ore in ordine")}</div>` : "";
  return righe.join("") + (link ? '<div class="tenue" style="font-size:12px;margin-top:4px">Clic su un giorno per aprirlo.</div>' : "");
}
