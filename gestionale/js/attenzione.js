// Riepilogo "Attenzione" che si apre da solo all'accesso (una volta al giorno, o quando compare un nuovo termine scaduto).
// Ognuno vede le proprie cose più urgenti: compiti, pratiche (reclami, ricorsi…), scadenze dello Scadenziario.
// Il back office vede in più le pratiche ferme e i compiti non presi in carico; l'amministratore un riassunto dello studio.
import * as D from "./data.js";
import { e, stato } from "./ui.js";
import { oggiISO, aggiungiGiorni, giorniA, fmtData, aperto, praticaAperta, chiusa, INIZIO_SCADENZIARIO, statoRichieste } from "./regole.js";
import { carica as caricaScadenze } from "./scadenziario.js";
import { avvisiDi } from "./avvisi.js";
import { apriPanoramica } from "./presenze.js";
import { periodiDaFatturare } from "./fatturazione.js";

const MAX = 5;               // voci mostrate (le più gravi)
const GIORNI_FERMA = 7;      // back office: pratica senza movimenti da tanti giorni = ferma
const GIORNI_NON_PRESO = 2;  // back office: compito assegnato e non preso in carico da tanti giorni
let ultimo = null;           // ultimo riepilogo calcolato (per la campanella)

const LIVELLI = [["scaduto", "Termine scaduto"], ["vicino", "Scade oggi o domani"], ["presto", "Entro 5 giorni"]];
const livello = g => g == null ? null : g < 0 ? 0 : g <= 1 ? 1 : g <= 5 ? 2 : null;
const quando = g => g < 0 ? `${-g} ${g === -1 ? "giorno" : "giorni"} fa` : g === 0 ? "oggi" : g === 1 ? "domani" : `tra ${g} giorni`;

async function raccogli() {
  const u = D.utenteCorrente(), admin = D.isAdmin(), oggi = oggiISO(), anno = +oggi.slice(0, 4);
  const [compiti, pratiche, clienti, sc, profilo, utenti] = await Promise.all([
    D.listaCompiti().catch(() => []), D.listaPratiche().catch(() => []), D.listaClienti().catch(() => []),
    caricaScadenze([anno - 1, anno, anno + 1]).catch(() => ({ tutte: [] })), D.leggiProfilo(u.uid).catch(() => ({})), D.listaUtenti().catch(() => [])]);
  const nomeCli = Object.fromEntries(clienti.map(c => [c.id, `${c.codice} ${c.ragioneSociale}`]));
  const nomeUt = Object.fromEntries(utenti.map(x => [x.id, x.nome || x.id]));
  const voci = [];   // { liv, g, tipo, testo, sotto, link, uid }
  // compiti: assegnati alla persona (o suoi senza assegnatario)
  for (const k of compiti.filter(aperto)) {
    const g = giorniA(k.scadenza), l = livello(g); if (l == null) continue;
    voci.push({ liv: l, g, uid: k.assegnatoUid || k.autoreUid, tipo: "Compito", testo: k.titolo || "Compito", sotto: [nomeCli[k.clienteId], `entro ${fmtData(k.scadenza)} (${quando(g)})`].filter(Boolean).join(" · "), link: `#/compiti/${encodeURIComponent(k.id)}` });
  }
  // pratiche: termine per concludere (reclami, ricorsi), controlli da fare, pratiche ferme o non avviate.
  // Una sola voce per pratica, con il motivo più grave e gli altri motivi sotto.
  const statoPr = {};
  for (const p of pratiche.filter(praticaAperta)) {
    const sp = statoPratica(p); statoPr[p.id] = sp;
    if (!sp.motivi.length) continue;
    const m = sp.motivi.slice().sort((a, b) => a.liv - b.liv || a.g - b.g);
    voci.push({ liv: m[0].liv, g: m[0].g, uid: p.responsabileUid, tipo: "Pratica", testo: `${p.titolo || p.tipo}: ${m[0].testo}`,
      sotto: [nomeCli[p.clienteId], ...m.slice(1).map(x => x.testo), sp.termine].filter(Boolean).join(" · "), link: `#/pratiche/${encodeURIComponent(p.id)}` });
  }
  // scadenze dello Scadenziario (IVA, dichiarazioni, stipendi…): al responsabile
  for (const o of (sc.tutte || [])) {
    if (chiusa(o) || (o.data < INIZIO_SCADENZIARIO && !o.salvato)) continue;
    const g = giorniA(o.data), l = livello(g); if (l == null) continue;
    voci.push({ liv: l, g, uid: o.respUid, tipo: "Scadenza", testo: o.etichetta, sotto: [`${o.cliente.codice} ${o.cliente.ragioneSociale}`, `${fmtData(o.data)} (${quando(g)})`].join(" · "), link: `#/scadenziario/${encodeURIComponent(o.id)}` });
  }
  const PESO = { Pratica: 0, Compito: 1, Scadenza: 2 };   // a parità di gravità prima pratiche (reclami, ricorsi), poi compiti
  voci.sort((a, b) => a.liv - b.liv || PESO[a.tipo] - PESO[b.tipo] || a.g - b.g);
  const mie = voci.filter(v => v.uid === u.uid || (!v.uid && admin));
  // informazioni
  const nuovi = compiti.filter(k => aperto(k) && k.assegnatoUid === u.uid && k.autoreUid !== u.uid && (k.stato || "Da fare") === "Da fare").length;
  const aiuto = compiti.filter(k => aperto(k) && k.aiuto && k.autoreUid === u.uid).length;
  const solleciti = compiti.filter(k => aperto(k) && (k.assegnatoUid === u.uid || k.autoreUid === u.uid)).reduce((s, k) => s + statoRichieste(k).daSollecitare, 0);
  const av = await avvisiDi(u.uid, profilo || {}).catch(() => ({ mancanti: [], buchi: [], minBuchi: 0 }));
  // back office: pratiche ferme e compiti non presi in carico (di tutto lo studio)
  let fermi = [];
  if (profilo?.backoffice) {
    for (const p of pratiche.filter(praticaAperta)) {
      const sp = statoPr[p.id], m = sp.nonAvviata ? `non presa in carico da ${sp.ferma} giorni` : sp.ferma >= GIORNI_FERMA && !sp.attesaOk ? `ferma da ${sp.ferma} giorni` : null;
      if (m) fermi.push({ g: -sp.ferma, testo: `${p.titolo || p.tipo}: ${m}`, sotto: [nomeCli[p.clienteId], nomeUt[p.responsabileUid] || p.responsabileNome || "senza responsabile", sp.termine].filter(Boolean).join(" · "), link: `#/pratiche/${encodeURIComponent(p.id)}` });
    }
    for (const k of compiti.filter(k => aperto(k) && (k.stato || "Da fare") === "Da fare" && k.assegnatoUid && k.assegnatoUid !== k.autoreUid)) {
      const da = -giorniA(String(k.creato || "").slice(0, 10));
      if (da >= GIORNI_NON_PRESO) fermi.push({ g: -da, testo: `${k.titolo}: non preso in carico da ${da} giorni`, sotto: [nomeCli[k.clienteId], `assegnato a ${nomeUt[k.assegnatoUid] || k.assegnatoNome || "?"}`].filter(Boolean).join(" · "), link: `#/compiti/${encodeURIComponent(k.id)}` });
    }
    fermi.sort((a, b) => a.g - b.g);
  }
  // amministratore: riassunto dello studio (termini scaduti e in scadenza per persona)
  let studio = [];
  if (admin) {
    const per = {};
    voci.filter(v => v.uid && v.uid !== u.uid && v.liv <= 1).forEach(v => { const x = per[v.uid] ||= { nome: nomeUt[v.uid] || "?", scaduti: 0, vicini: 0 }; x[v.liv === 0 ? "scaduti" : "vicini"]++; });
    studio = Object.values(per).sort((a, b) => b.scaduti - a.scaduti || b.vicini - a.vicini);
  }
  // amministratore: chi ha presenze o ore da sistemare (il dettaglio è in Presenze › Tutto lo studio)
  let presDaSist = [];
  if (admin) {
    const [regA, vac] = await Promise.all([D.listaRegistrazioniPeriodo(aggiungiGiorni(oggi, -56), aggiungiGiorni(oggi, -1)).catch(() => []), D.listaVacanze().catch(() => [])]);
    const res = await Promise.all(utenti.filter(x => x.attivo !== false && x.ruolo && x.id !== u.uid).map(async x => [x, await avvisiDi(x.id, x, { reg: regA, vacanze: vac }).catch(() => null)]));
    presDaSist = res.filter(([, a]) => a && (a.mancanti.length || a.buchi.length)).map(([x]) => x.nome || x.id);
  }
  // chi fattura: clienti con i lavori del periodo chiusi nello Scadenziario, pronti da fatturare
  let pronti = 0;
  if (D.puoFatturare()) {
    const fatture = await D.listaFatture().catch(() => []);
    pronti = new Set(periodiDaFatturare(clienti, fatture, sc.tutte || [], oggi).filter(x => x.pronto && (!x.anticipo || x.fisso)).map(x => x.clienteId)).size;
  }
  return { pronti, presDaSist, mie, nuovi, aiuto, solleciti, av, fermi, studio, nome: u.nome, oggi };
}

/** Situazione di una pratica aperta: motivi di attenzione (termine, controllo, ferma, non avviata). */
function statoPratica(p) {
  const motivi = [];
  const gT = giorniA(p.concludereEntro), lT = livello(gT);
  if (lT != null) motivi.push({ liv: lT, g: gT, testo: gT < 0 ? `termine scaduto ${quando(gT)}` : `termine ${quando(gT)}` });
  const gC = giorniA(p.prossimoControllo);
  if (gC != null && gC < 0) motivi.push({ liv: 1, g: gC, testo: `da sollecitare (controllo del ${fmtData(p.prossimoControllo)})` });
  else if (gC != null && gC <= 1) motivi.push({ liv: 1, g: gC, testo: `controllo ${quando(gC)}` });
  const ultimo = [...(p.passi || []).map(x => String(x.quando || "").slice(0, 10)), p.apertaIl || "", String(p.aggiornato || "").slice(0, 10)].filter(Boolean).sort().pop();
  const ferma = ultimo ? Math.max(0, -giorniA(ultimo)) : 0;
  const nonAvviata = !(p.passi || []).length && (p.fase || "In preparazione") === "In preparazione" && ferma >= GIORNI_NON_PRESO;
  // in attesa dell'ente con un controllo ancora futuro: è normale che non si muova
  const attesaOk = p.fase !== "In preparazione" && gC != null && gC >= 0;
  if (nonAvviata) motivi.push({ liv: 1, g: -ferma, testo: `non ancora avviata (aperta ${ferma} giorni fa)` });
  else if (ferma >= GIORNI_FERMA && !attesaOk) motivi.push({ liv: 1, g: -ferma, testo: `ferma da ${ferma} giorni` });
  // termine lontano: lo mostro comunque come informazione accanto agli altri motivi
  const termine = p.concludereEntro && lT == null && gT > 5 ? `termine ${fmtData(p.concludereEntro)}` : "";
  return { motivi, ferma, nonAvviata, attesaOk, termine };
}

/** Riepilogo per la Dashboard: l'ultimo calcolato all'accesso, altrimenti lo calcola. */
export async function riepilogoAttenzione() {
  if (!ultimo) ultimo = await raccogli().catch(() => null);
  return ultimo;
}

/** Numero per la campanella: scaduti + in scadenza oggi/domani. */
export const numeroAttenzione = () => ultimo ? ultimo.mie.filter(v => v.liv <= 1).length : 0;

/** Controlla e, se serve, apre il riepilogo. forza = aperto dalla campanella. */
export async function controllaAttenzione(forza = false) {
  const r = await raccogli().catch(err => { console.error(err); return null; });
  if (!r) return;
  ultimo = r;
  document.dispatchEvent(new CustomEvent("attenzione-aggiornata"));
  const scaduti = r.mie.filter(v => v.liv === 0).map(v => v.link).sort().join("|");
  const chiave = `attenzione-${D.utenteCorrente().uid}`;
  let visto = {};
  try { visto = JSON.parse(localStorage.getItem(chiave) || "{}"); } catch (_) {}
  const qualcosa = r.mie.length || r.fermi.length || r.studio.length || r.pronti;
  if (!forza && (!qualcosa || (visto.giorno === r.oggi && visto.scaduti === scaduti))) return;
  apri(r, () => { try { localStorage.setItem(chiave, JSON.stringify({ giorno: r.oggi, scaduti })); } catch (_) {} });
}

function apri(r, segnaVisto) {
  document.querySelector(".attenzione-velo")?.remove();
  const velo = document.createElement("div"); velo.className = "attenzione-velo";
  // le 5 più gravi, ma con almeno 2 pratiche se ce ne sono (le pratiche non devono restare ferme)
  let mostrate = r.mie.slice(0, MAX);
  const pr = r.mie.filter(v => v.tipo === "Pratica"), mancano = Math.min(2, pr.length) - mostrate.filter(v => v.tipo === "Pratica").length;
  if (mancano > 0) {
    const fuori = pr.filter(v => !mostrate.includes(v)).slice(0, mancano), via = mostrate.filter(v => v.tipo !== "Pratica").slice(-mancano);
    mostrate = mostrate.filter(v => !via.includes(v)).concat(fuori).sort((a, b) => r.mie.indexOf(a) - r.mie.indexOf(b));
  }
  const gruppi = LIVELLI.map(([k, n], i) => [n, mostrate.filter(v => v.liv === i), r.mie.filter(v => v.liv === i).length]).filter(([, l]) => l.length);
  const giorno = new Date().toLocaleDateString("it-CH", { weekday: "long" });
  const info = [r.nuovi && `${r.nuovi} ${r.nuovi === 1 ? "nuovo compito assegnato" : "nuovi compiti assegnati"} a te`, r.aiuto && `${r.aiuto} ${r.aiuto === 1 ? "richiesta" : "richieste"} di aiuto`,
    r.solleciti && `${r.solleciti} ${r.solleciti === 1 ? "sollecito" : "solleciti"} da fare`, r.av.mancanti.length && `${r.av.mancanti.length} ${r.av.mancanti.length === 1 ? "giorno" : "giorni"} senza presenza`,
    r.av.buchi.length && "ore di presenza non registrate"].filter(Boolean);
  const voce = v => `<li><a href="${v.link}" data-chiudi>${e(v.testo)}</a><div class="tenue">${e(v.tipo)} · ${e(v.sotto)}</div></li>`;
  velo.innerHTML = `<div class="attenzione" role="dialog" aria-modal="true" aria-labelledby="att-tit">
    <h2 id="att-tit">${r.mie.some(v => v.liv === 0) ? "⚠ Attenzione" : "Da tenere d'occhio"}, ${e(r.nome)}</h2>
    <div class="tenue" style="margin-bottom:10px">${e(giorno.charAt(0).toUpperCase() + giorno.slice(1))} ${e(fmtData(r.oggi))}</div>
    ${gruppi.length ? gruppi.map(([n, l, tot], i) => `<div class="att-gruppo liv${LIVELLI.findIndex(x => x[1] === n)}"><h3>${e(n)} <span>${tot}</span></h3><ul>${l.map(voce).join("")}</ul></div>`).join("")
      : `<p>${stato("ok", "Nessun termine scaduto o in scadenza per te")}</p>`}
    ${r.mie.length > MAX ? `<p class="tenue" style="font-size:13px">e altre ${r.mie.length - MAX} voci meno urgenti</p>` : ""}
    ${r.fermi.length ? `<div class="att-gruppo liv1"><h3>Pratiche e compiti fermi <span>${r.fermi.length}</span></h3><ul>${r.fermi.slice(0, MAX).map(v => voce({ ...v, tipo: "Back office" })).join("")}</ul></div>` : ""}
    ${r.studio.length ? `<div class="att-gruppo"><h3>Nello studio</h3><ul class="att-studio">${r.studio.map(x => `<li><strong>${e(x.nome)}</strong>: ${[x.scaduti && `${x.scaduti} ${x.scaduti === 1 ? "termine scaduto" : "termini scaduti"}`, x.vicini && `${x.vicini} in scadenza oggi o domani`].filter(Boolean).join(" · ")}</li>`).join("")}</ul></div>` : ""}
    ${r.pronti ? `<p class="att-info"><strong>${r.pronti} ${r.pronti === 1 ? "cliente pronto" : "clienti pronti"} da fatturare</strong>: i lavori del periodo sono chiusi nello Scadenziario · <a href="#/fatturazione" data-chiudi>apri Fatturazione</a></p>` : ""}
    ${r.presDaSist.length ? `<p class="att-info">Presenze o ore da sistemare: ${e(r.presDaSist.join(", "))} · <button type="button" class="link" id="att-pres">vedi in Presenze</button></p>` : ""}
    ${info.length ? `<p class="att-info">${info.map(e).join(" · ")}</p>` : ""}
    <div class="azioni"><a class="btn" href="#/compiti" data-chiudi>Apri i compiti</a><button type="button" class="btn primario" id="att-ok">Ho visto</button></div></div>`;
  document.body.append(velo);
  const chiudi = () => { segnaVisto(); velo.remove(); };
  velo.querySelector("#att-ok").addEventListener("click", chiudi);
  velo.querySelector("#att-pres")?.addEventListener("click", () => { chiudi(); apriPanoramica(); });
  velo.querySelectorAll("[data-chiudi]").forEach(a => a.addEventListener("click", chiudi));
  velo.addEventListener("click", ev => { if (ev.target === velo) chiudi(); });
  velo.addEventListener("keydown", ev => { if (ev.key === "Escape") chiudi(); });
  velo.querySelector("#att-ok").focus();
}
