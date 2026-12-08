// Fatturazione: tutto il tempo lavorato e non ancora fatturato, cliente per cliente, in minuti.
// Chi fattura può rettificare i minuti da fatturare (il tempo inserito non cambia: la differenza è "tempo non fatturato"),
// preparare una bozza di fattura e, a fattura emessa, chiudere ore, onorari, pratiche e spese.
import * as D from "./data.js";
import { e, avviso, stato, selectCercabile } from "./ui.js";
import { fmtData, fmtNum, oggiISO, aggiungiGiorni, mandatiDi, TIPI_MANDATO, NOME_MANDATO, freqMandato, periodiFatturazione, aForfait,
  tipoFatturazione, tfDiMandato, importoPratica, tariffaOra, clienteSpeciale, NOME_CATEGORIA, fuoriIva, totaliSpese,
  minutiFatturabili, minutiStralciati, ivaCliente, IVA_NORMALE, parseData, prontoDaFatturare, senzaOre, minutiPrevisti, giorniA } from "./regole.js";
import { carica as caricaScadenze } from "./scadenziario.js";
import { mandatoDiRegistrazione } from "./mandati.js";

let cliSel = null;      // cliente aperto nel dettaglio
let cerca = "";
let ordine = "pronti";
let aperti = new Set();  // dettagli aperti nella scheda (restano aperti dopo una correzione)   // ordine dell'elenco
const GIORNI_FINE_FISSI = 15;   // onorari fissi: si segnalano da 15 giorni prima della fine del periodo
const SOGLIA_OLTRE = 115;
// nome breve del lavoro, al posto di "onorario": Contabilità 3° trimestre 2026, Domiciliazione 2026
const LAVORO = { contabilita: "Contabilità", stipendi: "Stipendi", dichiarazione: "Dichiarazione fiscale", funzione: "Funzione societaria", domiciliazione: "Domiciliazione", intestazione: "Intestazione fiduciaria" };
const nomeLavoro = k => LAVORO[k] || NOME_MANDATO[k] || k;       // ore nel mandato oltre il 115% del previsto: in evidenza

const min = m => `${Math.round(m || 0)} min`;
const hh = m => { m = Math.round(m || 0); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}`; };
const r05 = x => Math.round(x * 20) / 20;           // arrotondamento ai 5 centesimi
const r2 = x => Math.round(x * 100) / 100;
const TIPI_RETT = [["extra", "Extra"], ["mandato", "Nel mandato"], ["non", "Non fatturabile"]];

// Categorie della fattura, nell'ordine in cui compaiono
const CATEGORIE = [...TIPI_MANDATO.map(([k, n]) => [k, n]), ["consulenza", "Consulenza e prestazioni fuori mandato"], ["pratiche", "Pratiche"], ["spese", "Spese"], ["acconti", "Acconti"]];
const NOME_CAT = Object.fromEntries(CATEGORIE);
/** Categoria di una registrazione extra: la consulenza resta consulenza; le ore su un mandato vanno sotto quel mandato. */
const categoriaDi = r => r.extra || r.mand === "nonAttribuito" || !NOME_MANDATO[r.mand] ? "consulenza" : r.mand;
/** Condensa le voci: testo breve per ogni prestazione, senza doppioni, al massimo 12. */
function condensa(testi) {
  const visti = new Set(), out = [];
  for (let t of testi) {
    t = (t || "").replace(/\s+/g, " ").trim().replace(/[.;,]+$/, "");
    if (!t) continue;
    if (t.length > 90) t = t.slice(0, 90).replace(/\s+\S*$/, "") + "…";
    const k = t.toLowerCase();
    if (visti.has(k)) continue;
    visti.add(k); out.push(t.charAt(0).toUpperCase() + t.slice(1));
  }
  const max = 12;
  return out.length > max ? `${out.slice(0, max).join("; ")}; e altre ${out.length - max} prestazioni` : out.join("; ");
}

/**
 * Periodi di onorario da fatturare (finiti) e il primo in anticipo per ogni mandato a forfait.
 * Ognuno dice se è pronto: lavori del periodo chiusi nello Scadenziario (contabilità + IVA, stipendi mensili).
 */
export function periodiDaFatturare(clienti, fatture, scadenze, oggi) {
  const fattPer = new Set(fatture.filter(f => f.stato === "Fatturata").map(f => f.id)), anno = +oggi.slice(0, 4), out = [];
  const scadPer = {}; scadenze.forEach(o => { (scadPer[o.clienteId] ||= new Map()).set(o.id, o); });
  for (const c of clienti) {
    if (clienteSpeciale(c) || c.stato === "Cessato") continue;
    const mm = mandatiDi(c), sc = [...(scadPer[c.id]?.values() || [])];
    for (const [k] of TIPI_MANDATO) {
      const m = mm[k]; if (!m.attivo || !aForfait(m)) continue;
      let unAnticipo = false;   // in anticipo si propone solo il primo periodo non ancora fatturato
      for (const y of [anno - 1, anno, anno + 1]) for (const p of periodiFatturazione(freqMandato(k, m), y)) {
        const id = `${c.id}_${k}_${p.periodo}`;
        // periodo finito = da fatturare; periodo in corso (o che inizia entro 31 giorni) = si può fatturare in anticipo
        const anticipo = p.a >= oggi, df = k === "dichiarazione";
        // la DF di un anno si fattura l'anno dopo, quando è depositata: dal 2025; mai in anticipo
        if (fattPer.has(id) || p.a < (df ? "2025-01-01" : "2026-01-01") || (anticipo && (df || unAnticipo || p.da > aggiungiGiorni(oggi, 31)))) continue;
        if (anticipo) unAnticipo = true;
        // onorari fissi (funzione, domiciliazione, intestazione): fattura separata, da fatturare negli ultimi 15 giorni del periodo
        const fisso = senzaOre(k), st = prontoDaFatturare(k, p, sc, oggi);
        if (fisso) st.pronto = giorniA(p.a, new Date(oggi + "T12:00:00")) <= GIORNI_FINE_FISSI;
        if (df && st.lavori.length && st.lavori.every(o => o.prima)) continue;   // DF chiusa prima dell'avvio: già fatturata allora
        out.push({ id, clienteId: c.id, k, p, importo: r2(Number(m.budget) * p.quota), anticipo, fisso, ...st });
      }
    }
  }
  return out;
}

/** Quanti clienti hanno qualcosa pronto da fatturare (per la Dashboard di chi fattura). */
export async function contaProntiDaFatturare() {
  const anno = +oggiISO().slice(0, 4);
  const [clienti, fatture, sc] = await Promise.all([D.listaClienti(), D.listaFatture().catch(() => []), caricaScadenze([anno - 1, anno, anno + 1]).catch(() => ({ tutte: [] }))]);
  return new Set(periodiDaFatturare(clienti, fatture, sc.tutte || [], oggiISO()).filter(x => x.pronto && (!x.anticipo || x.fisso)).map(x => x.clienteId)).size;
}

/** Carica e prepara tutti i dati aperti. */
async function carica() {
  const annoC = +oggiISO().slice(0, 4);
  const [clienti, utenti, reg, fatture, pratiche, spese, sc] = await Promise.all([D.listaClienti(), D.listaUtenti().catch(() => []),
    D.listaRegistrazioniPeriodo("2000-01-01", "2999-12-31", true), D.listaFatture().catch(() => []), D.listaPratiche().catch(() => []), D.listaSpese().catch(() => []),
    caricaScadenze([annoC - 1, annoC, annoC + 1]).catch(() => ({ tutte: [] }))]);
  const cliPer = Object.fromEntries(clienti.map(c => [c.id, c]));
  const mmDi = Object.fromEntries(clienti.map(c => [c.id, mandatiDi(c)]));
  const tariffeUt = Object.fromEntries(utenti.filter(x => x.tariffa).map(x => [x.id, Number(x.tariffa)]));
  const oggi = oggiISO(), anno = +oggi.slice(0, 4);
  const lavoro = reg.filter(r => r.tipo !== "nota" && (r.minuti || 0) > 0 && cliPer[r.clienteId] && !clienteSpeciale(cliPer[r.clienteId])).map(r => {
    const mand = r.praticaId ? "pratica" : mandatoDiRegistrazione(r, mmDi[r.clienteId]);
    const tf = tfDiMandato(tipoFatturazione(r), mand);
    const tfOrig = tfDiMandato(tipoFatturazione({ ...r, rett: null }), mand);
    // gruppo per la fatturazione: le ore "nel mandato" di un mandato senza onorario a forfait si fatturano a ore
    const gruppo = tf === "pratica" ? "pratica" : tf === "non" ? "non" : tf === "extra" || mand === "nonAttribuito" || !aForfait(mmDi[r.clienteId]?.[mand]) ? "extra" : "mandato";
    const tariffa = tariffaOra(r, mmDi[r.clienteId], tariffeUt);
    return { ...r, mand, tf, tfOrig, gruppo, tariffa, fatt: minutiFatturabili(r), strac: minutiStralciati(r) };
  });
  // onorari a forfait dei periodi già finiti e non ancora fatturati (quest'anno e l'anno scorso)
  const fattPer = new Set(fatture.filter(f => f.stato === "Fatturata").map(f => f.id));
  // ore nel mandato di un periodo già fatturato (anche in anticipo): sono coperte dall'onorario, non restano aperte
  const periodoDi = (c, k, data) => { const m = mmDi[c]?.[k]; if (!m || !aForfait(m)) return null; const p = periodiFatturazione(freqMandato(k, m), +data.slice(0, 4)).find(x => data >= x.da && data <= x.a); return p ? `${c}_${k}_${p.periodo}` : null; };
  const aperte = lavoro.filter(r => !r.fatturataIl && !((r.gruppo === "mandato" || r.gruppo === "non") && fattPer.has(periodoDi(r.clienteId, r.mand, r.data))));
  const forfait = periodiDaFatturare(clienti, fatture, sc.tutte || [], oggi).map(x => {
    const nelPer = aperte.filter(r => r.clienteId === x.clienteId && r.mand === x.k && (r.gruppo === "mandato" || r.gruppo === "non") && r.data >= x.p.da && r.data <= x.p.a);
    // consumo: ore nel mandato del periodo contro le ore previste dall'onorario (onorario del periodo ÷ tariffa)
    // effettive = minuti del mandato dopo le correzioni di chi fattura; il resto è tempo sforato non fatturato
    const lavorate = nelPer.reduce((t, r) => t + r.minuti, 0), usati = nelPer.filter(r => r.gruppo === "mandato").reduce((t, r) => t + r.fatt, 0);
    const previsti = x.fisso ? 0 : minutiPrevisti(x.importo, mmDi[x.clienteId]?.contabilita.tariffa);
    return { ...x, ids: nelPer.map(r => r.id), lavorate, usati, previsti, oltre: previsti ? usati - previsti : 0, perc: previsti ? Math.round(usati / previsti * 100) : null };
  });
  const minPrat = {}; lavoro.filter(r => r.praticaId).forEach(r => { minPrat[r.praticaId] = (minPrat[r.praticaId] || 0) + r.fatt; });
  const pratDaFatt = pratiche.filter(p => p.fase === "Conclusa" && p.fatturazione?.modo !== "Non fatturare" && p.fatturazione?.stato !== "Fatturata" && cliPer[p.clienteId])
    .map(p => ({ ...p, importo: importoPratica({ ...p, fatturazione: { ...p.fatturazione, tariffa: Number(p.fatturazione?.tariffa) || Number(mmDi[p.clienteId]?.contabilita.tariffa) || 150 } }, minPrat[p.id] || 0) }));
  const speseAperte = spese.filter(x => x.riaddebito && !x.fatturataIl && cliPer[x.clienteId]);
  const bozze = fatture.filter(f => f.stato === "Bozza");
  // acconti fatturati e non ancora dedotti da una fattura successiva
  const accontiAperti = fatture.filter(f => f.stato === "Emessa" && Number(f.accontoTot) > 0 && !f.accontoDedotto);
  const emesse = fatture.filter(f => f.stato === "Emessa").sort((a, b) => (b.fatturataIl || "").localeCompare(a.fatturataIl || "") || (b.numero || "").localeCompare(a.numero || ""));
  const pratPer = Object.fromEntries(pratiche.map(p => [p.id, p]));
  const stralciAnno = lavoro.filter(r => r.strac > 0 && r.data >= `${anno}-01-01`);
  const titoloPrat = Object.fromEntries(pratiche.map(p => [p.id, p.titolo]));
  return { clienti, cliPer, mmDi, utenti, lavoro, aperte, forfait, pratDaFatt, speseAperte, bozze, emesse, pratPer, stralciAnno, oggi, titoloPrat, accontiAperti };
}

export async function vistaFatturazione(el) {
  if (!D.puoFatturare()) { el.innerHTML = '<div class="pannello">Questa pagina è per chi fattura.</div>'; return; }
  el.innerHTML = '<div class="vuoto">Caricamento…</div>';
  const dati = await carica();
  if (cliSel && dati.cliPer[cliSel]) return dettaglio(el, dati);
  cliSel = null;
  elenco(el, dati);
}

// ---------- elenco dei clienti ----------
/** Etichetta breve di un periodo: "T3 2026", "11.2026", "S1 2026", "2026". */
const breve = p => { const [y, x] = String(p.periodo).split("-"); return !x ? y : /^\d+$/.test(x) ? `${x}.${y}` : `${x} ${y}`; };
/** Periodi chiusi in poche parole: "T3 2026" oppure "3 periodi, fino a T3 2026". */
const periodiBrevi = l => { const u = [...new Map(l.map(x => [x.p.periodo, x])).values()].sort((a, b) => a.p.a.localeCompare(b.p.a)); return u.length === 1 ? breve(u[0].p) : `${u.length} periodi, fino a ${breve(u[u.length - 1].p)}`; };
const ORDINI = [["pronti", "Lavori chiusi, poi più ore extra"], ["extra", "Più ore extra"], ["oltre", "Più ore oltre il previsto"], ["fissi", "Funzione e domiciliazione da fatturare"], ["minuti", "Più minuti aperti"]];
function elenco(el, d) {
  const perCli = {};
  const voce = id => perCli[id] ||= { id, extra: 0, extraF: 0, chf: 0, minAperti: 0, forf: 0, prat: 0, spese: 0, pronti: [], inCorso: 0, fissi: [], oltre: null };
  d.aperte.forEach(r => {
    if (r.gruppo === "non") return;
    const v = voce(r.clienteId);
    v.minAperti += r.minuti;
    if (r.gruppo === "extra") { v.extra += r.minuti; v.extraF += r.fatt; v.chf += r.fatt / 60 * r.tariffa; }
  });
  d.forfait.forEach(x => {
    if (x.fisso) { if (x.pronto) { const v = voce(x.clienteId); v.fissi.push(x); v.forf += x.importo; } return; }
    // ore nel mandato oltre il previsto: anche nel periodo in corso, per accorgersene subito
    if (x.perc != null && x.usati && (x.perc > 100 || !x.anticipo)) { const v = voce(x.clienteId); if (!v.oltre || x.perc > v.oltre.perc) v.oltre = x; }
    if (x.anticipo) return;
    const v = voce(x.clienteId); v.forf += x.importo;
    if (x.pronto) v.pronti.push(x); else v.inCorso++;
  });
  d.pratDaFatt.forEach(p => { voce(p.clienteId).prat += p.importo; });
  d.speseAperte.forEach(x => { voce(x.clienteId).spese += Number(x.importo) || 0; });
  const bozzaDi = Object.fromEntries(d.bozze.map(b => [b.clienteId, b]));
  const nomeCli = id => `${d.cliPer[id].codice} · ${d.cliPer[id].ragioneSociale}`;
  const q = cerca.trim().toLowerCase();
  const ORD = {
    pronti: (a, b) => (b.pronti.length > 0) - (a.pronti.length > 0) || b.extraF - a.extraF || b.daFatt - a.daFatt,
    extra: (a, b) => b.extraF - a.extraF || b.daFatt - a.daFatt,
    oltre: (a, b) => (b.oltre?.oltre || -1e9) - (a.oltre?.oltre || -1e9),
    fissi: (a, b) => b.fissi.length - a.fissi.length || b.daFatt - a.daFatt,
    minuti: (a, b) => b.minAperti - a.minAperti };
  const righe = Object.values(perCli).map(v => ({ ...v, daFatt: r2(v.chf) + v.forf + v.prat + v.spese }))
    .filter(v => !q || nomeCli(v.id).toLowerCase().includes(q)).sort(ORD[ordine] || ORD.pronti);
  const T = righe.reduce((t, v) => ({ extraF: t.extraF + v.extraF, chf: t.chf + v.chf, daFatt: t.daFatt + v.daFatt }), { extraF: 0, chf: 0, daFatt: 0 });
  const nPronti = righe.filter(v => v.pronti.length).length, nFissi = righe.filter(v => v.fissi.length).length, nOltre = righe.filter(v => v.oltre?.perc > SOGLIA_OLTRE).length;
  const stralcio = d.stralciAnno.reduce((s, r) => s + r.strac, 0);
  const oltreTxt = x => !x ? "–" : `<span class="${x.perc > SOGLIA_OLTRE ? "neg" : x.perc > 100 ? "att-o" : "tenue"}">${x.oltre > 0 ? "+" : "−"}${hh(Math.abs(x.oltre))} (${x.perc}%)</span><div class="tenue" style="font-size:11px">${e(x.k === "contabilita" ? "Contabilità" : NOME_MANDATO[x.k])} · ${e(breve(x.p))}</div>`;

  el.innerHTML = `
  <div class="testata"><div><h1>Fatturazione</h1><div class="tenue">Cosa c'è da fatturare, cliente per cliente</div></div>
    <div class="barra"><input type="search" id="cerca-f" placeholder="Cerca cliente" value="${e(cerca)}" aria-label="Cerca cliente">
      <select id="ord-f" aria-label="Ordina">${ORDINI.map(([k, n]) => `<option value="${k}"${k === ordine ? " selected" : ""}>${e(n)}</option>`).join("")}</select>
      <select id="apri-cli" aria-label="Apri un cliente (anche senza nulla di aperto, per acconti o fatture anticipate)"><option value="">Apri un cliente…</option>${d.clienti.filter(c => !clienteSpeciale(c) && c.stato !== "Cessato").sort((a, b) => (a.codice || "").localeCompare(b.codice || "")).map(c => `<option value="${e(c.id)}">${e(c.codice)} · ${e(c.ragioneSociale)}</option>`).join("")}</select></div></div>
  <div class="kpi-mini">
    <div class="kpi-b"><span class="tenue">Lavori chiusi</span><strong>${nPronti}</strong><span class="tenue">${nPronti === 1 ? "cliente pronto" : "clienti pronti"} da fatturare</span></div>
    <div class="kpi-b kpi-extra"><span class="tenue">Ore extra da fatturare</span><strong>${hh(T.extraF)}</strong><span class="tenue">CHF ${fmtNum(r2(T.chf))}</span></div>
    <div class="kpi-b"><span class="tenue">Oltre il previsto</span><strong class="${nOltre ? "neg" : ""}">${nOltre}</strong><span class="tenue">${nOltre === 1 ? "cliente" : "clienti"} oltre il ${SOGLIA_OLTRE}% delle ore</span></div>
    <div class="kpi-b"><span class="tenue">Funzione, domicilio</span><strong>${nFissi}</strong><span class="tenue">da fatturare a fine periodo</span></div>
    <div class="kpi-b"><span class="tenue">Totale da fatturare</span><strong>CHF ${fmtNum(r2(T.daFatt))}</strong><span class="tenue">IVA esclusa</span></div>
    <div class="kpi-b"><span class="tenue">Non fatturato ${d.oggi.slice(0, 4)}</span><strong>${min(stralcio)}</strong><span class="tenue">rettifiche</span></div>
  </div>
  <div class="pannello" style="padding:0"><table class="tabella fatt-el"><colgroup><col style="width:30%"><col style="width:15%"><col style="width:10%"><col style="width:15%"><col style="width:11%"><col style="width:9%"><col style="width:10%"></colgroup>
    <thead><tr><th>Cliente</th><th>Lavori chiusi</th><th class="num">Ore extra</th><th class="num">Mandato / previsto</th><th>Funzione, domicilio</th><th class="num">Pratiche, spese</th><th class="num">Totale CHF</th></tr></thead><tbody>
    ${righe.map(v => `<tr data-cli="${e(v.id)}" tabindex="0"${v.pronti.length ? ' class="riga-pronta"' : ""}><td title="${e(nomeCli(v.id))}"><a href="#" data-apri="${e(v.id)}">${e(nomeCli(v.id))}</a></td>
      <td title="${v.pronti.length ? e(periodiBrevi(v.pronti)) : ""}">${v.pronti.length ? stato("ok", `fino a ${breve(v.pronti.reduce((m, x) => x.p.a > m.p.a ? x : m).p)}`) : v.inCorso ? stato("neutro", "In corso") : ""}</td>
      <td class="num">${v.extraF ? `<strong class="extra-f">${hh(v.extraF)}</strong><div class="tenue" style="font-size:12px">CHF ${fmtNum(r2(v.chf))}</div>` : "–"}</td>
      <td class="num">${oltreTxt(v.oltre)}</td>
      <td title="${v.fissi.map(x => NOME_MANDATO[x.k]).join(", ")}">${v.fissi.length ? stato("info", `${v.fissi.length} · ${breve(v.fissi[0].p)}`) : ""}</td>
      <td class="num">${v.prat + v.spese ? fmtNum(r2(v.prat + v.spese)) : "–"}</td>
      <td class="num"><strong>${v.daFatt ? fmtNum(r2(v.daFatt)) : "–"}</strong>${bozzaDi[v.id] ? `<div>${stato("info", "Bozza")}</div>` : ""}</td></tr>`).join("") || '<tr><td colspan="7" class="vuoto">Niente da fatturare.</td></tr>'}
  </tbody><tfoot><tr><td>Totale</td><td></td><td class="num">${hh(T.extraF)}</td><td></td><td></td><td></td><td class="num">${fmtNum(r2(T.daFatt))}</td></tr></tfoot></table></div>
  ${d.emesse.length ? `<section class="pannello" style="margin-top:16px"><div class="testa-d"><h2>Fatture emesse</h2><span class="tenue" style="font-size:13px">le ultime ${Math.min(d.emesse.length, 30)}${D.isAdmin() ? " · solo l'amministratore può annullarle" : ""}</span></div>
    <div class="scorri"><table class="tabella"><thead><tr><th>Numero</th><th>Data</th><th>Cliente</th><th class="num">Totale CHF</th><th>Emessa da</th><th></th></tr></thead><tbody>
    ${d.emesse.slice(0, 30).map(f => `<tr><td>${e(f.numero || "")}</td><td>${e(fmtData(f.fatturataIl))}</td><td>${d.cliPer[f.clienteId] ? e(nomeCli(f.clienteId)) : "–"}</td><td class="num">${fmtNum(f.totale || 0)}</td><td>${e(f.fatturataDa || "")}</td>
      <td style="white-space:nowrap"><button class="btn piccolo" data-ristampa="${e(f.id)}">👁 Vedi</button>${D.isAdmin() ? ` <button class="btn piccolo" data-annulla="${e(f.id)}">Annulla fattura</button>` : ""}</td></tr>`).join("")}
    </tbody></table></div></section>` : ""}
  <p class="tenue" style="font-size:13px;margin-top:8px">Lavori chiusi = contabilità e IVA del periodo, o i mesi degli stipendi, segnati Fatto nello Scadenziario. "Nel mandato rispetto al previsto" = ore registrate nel mandato contro le ore previste per il periodo (importo del periodo ÷ tariffa); oltre il ${SOGLIA_OLTRE}% in rosso. Funzione societaria, domiciliazione e intestazione fiduciaria si fatturano a parte e compaiono negli ultimi ${GIORNI_FINE_FISSI} giorni del periodo.</p>`;
  let t;
  el.querySelector("#cerca-f").addEventListener("input", ev => { clearTimeout(t); t = setTimeout(() => { cerca = ev.target.value; elenco(el, d); const c = el.querySelector("#cerca-f"); c.focus(); c.setSelectionRange(c.value.length, c.value.length); }, 250); });
  el.querySelector("#ord-f").addEventListener("change", ev => { ordine = ev.target.value; elenco(el, d); });
  const apri = id => { cliSel = id; dettaglio(el, d); window.scrollTo(0, 0); };
  const sc = el.querySelector("#apri-cli"); selectCercabile(sc); sc.addEventListener("change", () => sc.value && apri(sc.value));
  el.querySelectorAll("[data-ristampa]").forEach(b => b.addEventListener("click", () => { const f = d.emesse.find(x => x.id === b.dataset.ristampa); stampaBozza(d.cliPer[f.clienteId], f); }));
  el.querySelectorAll("[data-annulla]").forEach(b => b.addEventListener("click", async () => {
    const f = d.emesse.find(x => x.id === b.dataset.annulla);
    if (f.accontoDedotto) { avviso(`Questo acconto è già dedotto nella fattura ${f.accontoDedotto.numero}: annulla prima quella`); return; }
    if (!confirm(`Annullare la fattura ${f.numero} del ${fmtData(f.fatturataIl)} (CHF ${fmtNum(f.totale || 0)})?\n\nTutto quello che aveva chiuso torna aperto: ore, periodi dei mandati, pratiche e spese. La fattura torna una bozza, che puoi rifare o eliminare.\nRicorda di annullarla anche nel vostro programma di fatturazione.`)) return;
    b.disabled = true;
    await annullaFattura(f, d);
    avviso(`Fattura ${f.numero} annullata: torna come bozza`); vistaFatturazione(el);
  }));
  el.querySelectorAll("[data-apri]").forEach(a => a.addEventListener("click", ev => { ev.preventDefault(); apri(a.dataset.apri); }));
  el.querySelectorAll("tr[data-cli]").forEach(tr => tr.addEventListener("keydown", ev => { if (ev.key === "Enter") apri(tr.dataset.cli); }));
}

// ---------- dettaglio di un cliente ----------
function dettaglio(el, d) {
  const c = d.cliPer[cliSel], u = D.utenteCorrente();
  const righe = d.aperte.filter(r => r.clienteId === c.id).sort((a, b) => a.data.localeCompare(b.data));
  const forf = d.forfait.filter(x => x.clienteId === c.id).sort((a, b) => a.anticipo - b.anticipo || a.p.da.localeCompare(b.p.da)), acc = d.accontiAperti.filter(f => f.clienteId === c.id), prat = d.pratDaFatt.filter(p => p.clienteId === c.id), spese = d.speseAperte.filter(x => x.clienteId === c.id);
  const bozza = d.bozze.find(b => b.clienteId === c.id);
  const nomePrat = d.titoloPrat;
  const iva = ivaCliente(c);

  const rigaReg = (r, conSel) => {
    const rett = r.rett;
    return `<tr data-r="${e(r.id)}" class="${rett ? "rettificata" : ""}">
      ${conSel ? `<td><input type="checkbox" class="sel-r" data-id="${e(r.id)}"${r.gruppo === "extra" && r.fatt > 0 ? " checked" : ""} aria-label="In fattura"></td>` : "<td></td>"}
      <td style="white-space:nowrap">${e(fmtData(r.data))}</td><td>${e(r.autoreNome || "")}</td>
      <td class="desc-r"><div class="testo-r">${e(r.descrizione || "")}</div>${r.praticaId ? `<div class="tenue" style="font-size:12px">Pratica: ${e(r.praticaTitolo || nomePrat[r.praticaId] || "")}</div>` : ""}</td>
      <td class="num">${r.minuti}</td>
      <td class="num">${r.gruppo === "extra" || r.gruppo === "pratica" || r.gruppo === "mandato" ? `<input type="number" class="m-f" min="0" max="${r.minuti}" step="1" value="${r.fatt}" aria-label="Minuti da fatturare">` : `<span class="tenue">${r.gruppo === "non" ? 0 : r.minuti}</span>`}</td>
      <td class="num">${r.strac ? `<strong class="neg">${r.strac}</strong>` : "–"}</td>
      <td><select class="t-r" aria-label="Tipo">${(r.praticaId ? [["extra", "Pratica"], ["non", "Non fatturabile"]] : TIPI_RETT).map(([k, n]) => `<option value="${k}"${(r.rett?.tipo || (r.tf === "pratica" ? "extra" : r.tf)) === k ? " selected" : ""}>${n}</option>`).join("")}</select></td>
      <td><input class="n-r" value="${e(rett?.nota || "")}" placeholder="Motivo (facoltativo)" aria-label="Nota della rettifica">
        ${rett ? `<div class="tenue" style="font-size:11px">rettificata da ${e(rett.da || "")} il ${e(fmtData((rett.il || "").slice(0, 10)))}${r.tfOrig !== r.tf ? ` · era ${e((TIPI_RETT.find(([k]) => k === r.tfOrig) || [, r.tfOrig])[1])}` : ""}</div>` : ""}</td></tr>`;
  };
  // tabella di registrazioni; key = gruppo per la ripartizione del totale
  const liste = {};
  const tabella = (rr, modificabile, key) => {
    if (!rr.length) return "";
    liste[key] = rr;
    const ins = rr.reduce((s, r) => s + r.minuti, 0), fat = rr.reduce((s, r) => s + (r.gruppo === "non" ? 0 : r.fatt), 0), str = rr.reduce((s, r) => s + r.strac, 0);
    return `<div><table class="tabella tab-f"><colgroup><col style="width:3%"><col style="width:9%"><col style="width:9%"><col style="width:33%"><col style="width:7%"><col style="width:10%"><col style="width:6%"><col style="width:11%"><col style="width:12%"></colgroup><thead><tr><th></th><th>Data</th><th>Chi</th><th>Descrizione</th><th class="num">Inseriti</th><th class="num">Da fatturare</th><th class="num">Non fatt.</th><th>Tipo</th><th>Nota</th></tr></thead>
      <tbody>${rr.map(r => rigaReg(r, modificabile)).join("")}</tbody>
      <tfoot><tr><td></td><td colspan="3">Totale</td><td class="num">${ins}</td><td class="num">${modificabile ? `<input type="number" class="tot-g" min="0" max="${ins}" step="1" value="${fat}" aria-label="Minuti da fatturare in totale"> <button type="button" class="btn piccolo" data-ripart="${key}" title="Divide i minuti tolti sulle righe in proporzione">Applica</button>` : fat}</td>
        <td class="num">${str ? `<strong class="neg">${str}</strong>` : "–"}</td><td colspan="2"></td></tr></tfoot></table></div>`;
  };
  const stPer = x => x.anticipo && !(x.fisso && x.pronto) ? stato("info", "in anticipo") : x.pronto ? stato("ok", x.fisso ? (x.anticipo ? `Fine periodo il ${fmtData(x.p.a)}: da fatturare` : "Da fatturare") : "Lavori chiusi")
    : stato("urgente", `Manca: ${x.mancano.map(o => o.etichetta.replace(/\s\d{4}$/, "")).join(", ")}`);
  const rigaPer = x => `<tr${x.anticipo && !x.pronto ? ' class="anticipo-f"' : ""}><td><input type="checkbox" class="sel-x" data-tipo="forf" data-id="${e(x.id)}"${x.pronto && (!x.anticipo || x.fisso) ? " checked" : ""} aria-label="In fattura"></td>
    <td>${e(nomeLavoro(x.k))} ${e(x.p.etichetta)} <span class="tenue">(${e(fmtData(x.p.da))}–${e(fmtData(x.p.a))})</span> ${stPer(x)}
      ${x.lavori.length && !x.mancano.length ? `<span class="tenue lav-f" title="${e(x.lavori.map(o => `✓ ${o.etichetta}`).join("\n"))}">✓ ${x.lavori.length} ${x.lavori.length === 1 ? "lavoro" : "lavori"}</span>` : ""}</td>
    <td class="num">CHF ${fmtNum(x.importo)}</td></tr>`;
  // ore del mandato nel periodo, da aprire e correggere: effettive (in "Da fatturare") e sforate non fatturate
  const orePeriodo = x => righe.filter(r => r.mand === x.k && (r.gruppo === "mandato" || r.gruppo === "non") && r.data >= x.p.da && r.data <= x.p.a);
  const dettPer = x => { const rr = orePeriodo(x); if (!rr.length) return "";
    const str = rr.reduce((t, r) => t + r.strac, 0), non = rr.filter(r => r.gruppo === "non").reduce((t, r) => t + r.minuti, 0);
    return `<tr class="ore-per"><td></td><td colspan="2"><details class="nel-f" data-k="${e(x.id)}"${aperti.has(x.id) ? " open" : ""}><summary>Ore del periodo: ${rr.length} registrazioni · lavorate ${hh(x.lavorate)} · effettive nel mandato <strong>${hh(x.usati)}</strong>${x.previsti ? ` su ${hh(x.previsti)} previste` : ""}${str || non ? ` · <span class="neg">non fatturate ${hh(str + non)}</span>` : ""} — apri per correggere</summary>
      <p class="tenue" style="font-size:12px;margin:6px 0">In "Da fatturare" scrivi i minuti effettivi da contare nel mandato: la differenza resta come tempo sforato non fatturato. Con "Tipo" sposti una riga in extra (fatturata a parte) o non fatturabile.</p>
      ${tabella(rr, true, "per_" + x.id)}</details></td></tr>`; };
  const rigaConsumo = x => `${!x.fisso && x.previsti && x.usati ? `<tr class="consumo-f${x.perc > SOGLIA_OLTRE ? " oltre" : ""}"><td></td><td colspan="2">
      <div class="consumo-b"><span style="width:${Math.min(100, x.usati / Math.max(x.usati, x.previsti) * 100)}%"></span>${x.oltre > 0 ? `<i style="left:${x.previsti / x.usati * 100}%"></i>` : ""}</div>
      <div style="font-size:13px">${e(x.p.etichetta)}${x.anticipo ? " (in corso)" : ""}: nel mandato ${hh(x.usati)} effettive su ${hh(x.previsti)} previste (${x.perc}%)${x.oltre > 0 ? ` · <strong class="${x.perc > SOGLIA_OLTRE ? "neg" : ""}">${hh(x.oltre)} oltre il previsto</strong>` : ""}</div>
      ${x.oltre > 0 ? `<label class="sup-f"><input type="checkbox" class="sel-sup" data-id="${e(x.id)}"> Fattura le ore supplementari: <input type="number" class="min-sup" min="1" step="1" value="${x.oltre}" aria-label="Minuti supplementari"> min × CHF ${fmtNum(tarCli)}/h
        <span class="tenue">— solo se il lavoro in più è del cliente, non un nostro ritardo</span></label>` : ""}</td></tr>` : ""}`;

  // blocchi per mandato: periodi dell'onorario, ore extra sul mandato, ore nel mandato (da aprire)
  const tarCli = Number(d.mmDi[c.id].contabilita.tariffa) || 150;
  const mandati = TIPI_MANDATO.map(([k, n]) => {
    const tutti = forf.filter(x => x.k === k && !x.fisso), per = tutti.filter(x => !x.anticipo), cons = tutti.filter(x => x.previsti && x.usati);
    const ext = righe.filter(r => r.gruppo === "extra" && !r.praticaId && categoriaDi(r) === k);
    // ore del mandato che non stanno in nessun periodo mostrato (restano qui sotto)
    const inPer = new Set(tutti.flatMap(x => orePeriodo(x).map(r => r.id)));
    const nel = righe.filter(r => r.mand === k && (r.gruppo === "mandato" || r.gruppo === "non") && !inPer.has(r.id));
    if (!per.length && !ext.length && !nel.length && !cons.length) return "";
    const m = d.mmDi[c.id][k], minExt = ext.reduce((t, r) => t + r.fatt, 0);
    return `<section class="pannello sez-f mand-f"><div class="testa-d"><h2>${e(n)}</h2><span class="tenue" style="font-size:13px">${aForfait(m) ? `annuo CHF ${fmtNum(Number(m.budget))} · fatturazione ${e(freqMandato(k, m).toLowerCase())}` : "a ore"}</span></div>
      ${per.length || cons.length ? `<table class="tabella per-f"><tbody>${per.map(x => rigaPer(x) + (x.previsti && x.usati && !x.anticipo ? rigaConsumo(x) : "") + dettPer(x)).join("")}${cons.filter(x => x.anticipo).map(x => rigaConsumo(x) + dettPer(x)).join("")}</tbody></table>` : ""}
      ${ext.length ? `<h3 class="sotto-f">Ore extra su questo mandato <span class="extra-f">${hh(minExt)} · CHF ${fmtNum(r2(ext.reduce((t, r) => t + r.fatt / 60 * r.tariffa, 0)))}</span></h3>${tabella(ext, true, "ext_" + k)}` : ""}
      ${nel.length ? `<details class="nel-f"><summary>Altre ore nel mandato: ${nel.length} registrazioni · ${hh(nel.reduce((t, r) => t + r.minuti, 0))}</summary>${tabella(nel, true, "nel_" + k)}</details>` : ""}
    </section>`;
  }).join("");
  const consul = righe.filter(r => r.gruppo === "extra" && !r.praticaId && categoriaDi(r) === "consulenza");
  const regPr = righe.filter(r => r.gruppo === "pratica" || (r.praticaId && r.gruppo !== "non"));
  const nonAltri = righe.filter(r => r.gruppo === "non" && !NOME_MANDATO[r.mand]);
  const fissi = forf.filter(x => x.fisso);
  // periodi non chiusi o in corso: nascosti, si aprono solo per fatturare in anticipo
  const altri = forf.filter(x => !x.fisso && x.anticipo), fissiAltri = fissi.filter(x => !x.pronto);

  el.innerHTML = `
  <div class="testata"><div><button class="btn piccolo" id="indietro">← Tutti i clienti</button><h1 style="margin-top:8px">${e(c.codice)} · ${e(c.ragioneSociale)}</h1>
    <div class="tenue">Tariffa ${fmtNum(tarCli)} CHF/h · IVA ${iva ? `${iva}%` : "esente (cliente all'estero)"}${iva && c.nazione && c.nazione !== "Svizzera" ? ` ${stato("urgente", `Cliente in ${c.nazione}: verifica l'IVA nella scheda`)}` : ""}</div></div>
    <div class="barra">${bozza ? `<button class="btn" id="apri-bozza">📄 Apri la bozza</button>` : ""}<button class="btn primario" id="crea-bozza">${bozza ? "Rifai la bozza" : "Crea bozza di fattura"}</button></div></div>
  <div class="barra" style="margin:0 0 10px"><span class="tenue" style="font-size:13px">Seleziona:</span><button type="button" class="btn piccolo" id="sel-pronti">Tutto il pronto</button><button type="button" class="btn piccolo" id="sel-extra">Solo ore extra</button>
    <span class="tenue" style="font-size:12px;margin-left:auto">I minuti inseriti non cambiano: correggi "Da fatturare" o "Tipo", si salva da solo.</span></div>
  <div id="zona-lavori">
  ${mandati}
  ${consul.length ? `<section class="pannello sez-f"><div class="testa-d"><h2>Consulenza e prestazioni fuori mandato <span class="extra-f">${hh(consul.reduce((t, r) => t + r.fatt, 0))}</span></h2></div>${tabella(consul, true, "consulenza")}</section>` : ""}
  ${prat.length || regPr.length ? `<section class="pannello sez-f"><div class="testa-d"><h2>Pratiche</h2><span class="tenue" style="font-size:13px">si fatturano quando la pratica è conclusa</span></div>
    ${prat.length ? `<table class="tabella"><tbody>${prat.map(p => `<tr><td><input type="checkbox" class="sel-x" data-tipo="prat" data-id="${e(p.id)}" checked aria-label="In fattura"></td><td>${e(p.titolo)} ${stato("ok", "Conclusa")}</td><td>${e(p.fatturazione?.modo || "")}</td><td class="num">CHF ${fmtNum(p.importo)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${regPr.length ? `<details class="nel-f"><summary>Ore sulle pratiche: ${regPr.length} registrazioni · ${hh(regPr.reduce((t, r) => t + r.minuti, 0))}</summary>${tabella(regPr, true, "pratiche")}</details>` : ""}</section>` : ""}
  <section class="pannello sez-f"><div class="testa-d"><h2>Spese e acconti</h2></div>
    <table class="tabella"><tbody>
    ${spese.map(x => `<tr><td><input type="checkbox" class="sel-x" data-tipo="spesa" data-id="${e(x.id)}" checked aria-label="In fattura"></td><td>Spesa ${e(fmtData(x.data))}</td><td>${e(NOME_CATEGORIA[x.categoria] || "")}${x.descrizione ? " – " + e(x.descrizione) : ""}${fuoriIva(x) ? ' <span class="tenue">(fuori IVA)</span>' : ""}</td><td class="num">CHF ${fmtNum(x.importo)}</td></tr>`).join("")}
    ${acc.map(f => `<tr><td><input type="checkbox" class="sel-x" data-tipo="acc" data-id="${e(f.id)}" aria-label="Deduci in fattura"></td><td>Deduzione acconto ${stato("urgente", "da dedurre")}</td><td>Fattura ${e(f.numero || "")} del ${e(fmtData(f.fatturataIl))}${(f.righe || []).filter(x => x.cat === "acconti").map(x => ` – ${e(x.testo)}`).join("")}</td><td class="num neg">CHF −${fmtNum(f.accontoTot)}</td></tr>`).join("")}
    <tr class="acconto-f"><td></td><td>Acconto</td><td><input id="acc-testo" placeholder="es. Acconto contabilità 1° trimestre ${+d.oggi.slice(0, 4) + 1}" aria-label="Descrizione dell'acconto" style="width:100%"></td>
      <td class="num">CHF <input id="acc-importo" inputmode="decimal" style="width:110px;text-align:right" placeholder="0.00" aria-label="Importo dell'acconto"></td></tr>
    </tbody></table></section>
  ${altri.length ? `<details class="nel-f pannello"><summary>Periodi in corso: ${altri.length} — apri per fatturare in anticipo</summary>
    <table class="tabella per-f"><tbody>${altri.map(rigaPer).join("")}</tbody></table></details>` : ""}
  ${nonAltri.length ? `<details class="nel-f pannello"><summary>Altre ore non fatturabili: ${nonAltri.length} registrazioni · ${hh(nonAltri.reduce((t, r) => t + r.minuti, 0))}</summary>${tabella(nonAltri, false, "non")}</details>` : ""}
  </div>
  ${fissi.length ? `<section class="pannello sez-f" id="zona-fissi"><div class="testa-d"><h2>Funzione, domiciliazione, intestazione — fattura separata</h2><button type="button" class="btn" id="crea-bozza-fissi">Crea bozza separata</button></div>
    ${fissi.some(x => x.pronto) ? `<table class="tabella per-f"><tbody>${fissi.filter(x => x.pronto).map(rigaPer).join("")}</tbody></table>` : '<p class="tenue" style="font-size:13px">Niente da fatturare ora.</p>'}
    ${fissiAltri.length ? `<details class="nel-f"><summary>Periodi in corso: ${fissiAltri.length} — apri per fatturare in anticipo</summary><table class="tabella per-f"><tbody>${fissiAltri.map(rigaPer).join("")}</tbody></table></details>` : ""}
    <p class="tenue" style="font-size:12px;margin:6px 0 0">Funzione societaria, domiciliazione e intestazione fiduciaria si fatturano a parte: compaiono "da fatturare" negli ultimi ${GIORNI_FINE_FISSI} giorni del periodo. Le ore lavorate su questi mandati sono extra e stanno sopra, con il lavoro.</p></section>` : ""}
  <div id="zona-bozza"></div>`;

  el.querySelector("#indietro").addEventListener("click", () => { cliSel = null; vistaFatturazione(el); });
  // testi lunghi: 3 righe, clic per aprire
  el.querySelectorAll(".testo-r").forEach(t => { if (t.scrollHeight > t.clientHeight + 2) { t.classList.add("taglia"); t.title = "Clic per leggere tutto"; t.addEventListener("click", () => t.classList.toggle("aperto")); } });

  const salvaRett = async (r, minuti, tipo, nota) => {
    const tipoOrig = r.tfOrig === "pratica" ? "extra" : r.tfOrig;
    const pulita = (minuti == null || minuti === r.minuti) && (!tipo || tipo === tipoOrig) && !nota;
    const rett = pulita ? null : { minuti: tipo === "non" ? 0 : (minuti ?? r.minuti), tipo: tipo && tipo !== tipoOrig ? tipo : null, nota: nota || "", da: u.nome, il: new Date().toISOString() };
    await D.aggiornaRegistrazioni([r.id], { rett });
  };
  const ricarica = async () => { const y = window.scrollY; aperti = new Set([...el.querySelectorAll("details[data-k][open]")].map(x => x.dataset.k)); await vistaFatturazione(el); window.scrollTo(0, y); };
  el.querySelectorAll("tr[data-r]").forEach(tr => {
    const r = righe.find(x => x.id === tr.dataset.r);
    const leggi = () => {
      const mf = tr.querySelector(".m-f"), v = mf ? Math.round(Number(mf.value)) : null;
      return { minuti: mf ? v : null, tipo: tr.querySelector(".t-r").value, nota: tr.querySelector(".n-r").value.trim() };
    };
    const salva = async () => {
      const x = leggi();
      if (x.minuti != null && (Number.isNaN(x.minuti) || x.minuti < 0 || x.minuti > r.minuti)) { avviso(`Minuti da fatturare tra 0 e ${r.minuti}`); return; }
      await salvaRett(r, x.minuti, x.tipo, x.nota); avviso("Rettifica salvata"); ricarica();
    };
    tr.querySelector(".m-f")?.addEventListener("change", salva);
    tr.querySelector(".t-r").addEventListener("change", salva);
    tr.querySelector(".n-r").addEventListener("change", salva);
  });
  // ripartizione del totale di un gruppo sulle righe, in proporzione ai minuti inseriti
  el.querySelectorAll("[data-ripart]").forEach(b => b.addEventListener("click", async () => {
    const tab = b.closest("table"), rr = liste[b.dataset.ripart] || [];
    const ins = rr.reduce((s, r) => s + r.minuti, 0), T = Math.round(Number(tab.querySelector(".tot-g").value));
    if (Number.isNaN(T) || T < 0 || T > ins) { avviso(`Scrivi un totale tra 0 e ${ins} minuti`); return; }
    const quote = rr.map(r => ({ r, esatto: r.minuti * T / ins })).map(x => ({ ...x, m: Math.floor(x.esatto) }));
    let resto = T - quote.reduce((s, x) => s + x.m, 0);
    [...quote].sort((a, b) => (b.esatto - b.m) - (a.esatto - a.m)).forEach(x => { if (resto > 0) { x.m++; resto--; } });
    if (!confirm(`Fatturare ${T} minuti su ${ins} (${ins - T} minuti diventano tempo non fatturato), divisi sulle ${rr.length} righe in proporzione?`)) return;
    for (const x of quote) await salvaRett(x.r, x.m, x.r.rett?.tipo || null, x.r.rett?.nota || (T < ins ? "Riduzione sul totale" : ""));
    avviso("Minuti ripartiti sulle righe"); ricarica();
  }));

  // selezioni rapide: tutto quello che è pronto, oppure solo le ore extra
  const zL = el.querySelector("#zona-lavori");
  el.querySelector("#sel-extra").addEventListener("click", () => {
    zL.querySelectorAll(".sel-x, .sel-sup").forEach(x => { x.checked = false; });
    zL.querySelectorAll(".sel-r").forEach(x => { x.checked = !x.closest("details") && righe.find(r => r.id === x.dataset.id)?.fatt > 0; });
    el.querySelector("#acc-importo").value = ""; avviso("Selezionate solo le ore extra");
  });
  el.querySelector("#sel-pronti").addEventListener("click", () => {
    zL.querySelectorAll('.sel-x[data-tipo="forf"]').forEach(x => { const f = forf.find(y => y.id === x.dataset.id); x.checked = !!(f?.pronto && !f.anticipo); });
    zL.querySelectorAll('.sel-x[data-tipo="prat"], .sel-x[data-tipo="spesa"]').forEach(x => { x.checked = true; });
    zL.querySelectorAll(".sel-r").forEach(x => { const r = righe.find(y => y.id === x.dataset.id); x.checked = r?.gruppo === "extra" && r.fatt > 0; });
    avviso("Selezionato tutto quello che è pronto");
  });

  // ---------- bozza ----------
  const componi = (zona) => {
    const regSel = [...zona.querySelectorAll(".sel-r:checked")].map(x => righe.find(r => r.id === x.dataset.id)).filter(r => r && r.fatt > 0);
    const sel = t => [...zona.querySelectorAll(`.sel-x[data-tipo="${t}"]:checked`)].map(x => x.dataset.id);
    // ore supplementari oltre il previsto, fatturate accanto all'onorario del periodo
    const supSel = [...zona.querySelectorAll(".sel-sup:checked")].map(x => ({ x: forf.find(f => f.id === x.dataset.id), m: Math.round(Number(x.closest("label").querySelector(".min-sup").value)) })).filter(s => s.x && s.m > 0);
    const fSel = forf.filter(x => sel("forf").includes(x.id)), aSel = acc.filter(f => sel("acc").includes(f.id)), pSel = prat.filter(p => sel("prat").includes(p.id)), sSel = spese.filter(x => sel("spesa").includes(x.id));
    const righeF = [];
    // per ogni categoria: onorario del periodo, poi le ore con le voci condensate (una riga per tariffa)
    for (const [cat] of CATEGORIE.filter(([k]) => k !== "pratiche" && k !== "spese")) {
      fSel.filter(x => x.k === cat).forEach(x => righeF.push({ cat, testo: `${nomeLavoro(cat)} ${x.p.etichetta}`, importo: x.importo, iva: true }));
      supSel.filter(s => s.x.k === cat).forEach(s => righeF.push({ cat, testo: `Ore supplementari ${nomeLavoro(cat).toLowerCase()} ${s.x.p.etichetta}: ${hh(s.m)} (${s.m} minuti) a CHF ${fmtNum(tarCli)}/h`,
        dettaglio: `Ore impiegate ${hh(s.x.usati)} su ${hh(s.x.previsti)} previste`, importo: r2(s.m / 60 * tarCli), iva: true, minuti: s.m, tariffa: tarCli }));
      const perTar = {};
      regSel.filter(r => !r.praticaId && categoriaDi(r) === cat).forEach(r => { (perTar[r.tariffa] ||= []).push(r); });
      Object.entries(perTar).sort((a, b) => b[0] - a[0]).forEach(([t, rr]) => {
        const m = rr.reduce((s, r) => s + r.fatt, 0);
        righeF.push({ cat, testo: `${cat === "consulenza" ? "Prestazioni" : "Prestazioni supplementari"}: ${hh(m)} (${m} minuti) a CHF ${fmtNum(Number(t))}/h`,
          dettaglio: condensa(rr.map(r => r.voceFattura || r.descrizione)), importo: r2(m / 60 * Number(t)), iva: true, minuti: m, tariffa: Number(t) });
      });
    }
    pSel.forEach(p => {
      const rr = righe.filter(r => r.praticaId === p.id), m = rr.reduce((s, r) => s + r.fatt, 0);
      righeF.push({ cat: "pratiche", testo: `${p.titolo}${m ? ` – ${hh(m)} (${m} minuti)` : ""}`, dettaglio: condensa(rr.map(r => r.voceFattura || r.descrizione)), importo: p.importo, iva: true, minuti: m });
    });
    const accImp = r2(Number(String(zona.querySelector("#acc-importo")?.value || "").replace(/'/g, "").replace(",", ".")) || 0);
    if (accImp > 0) righeF.push({ cat: "acconti", testo: zona.querySelector("#acc-testo").value.trim() || "Acconto", importo: accImp, iva: true, acconto: true });
    aSel.forEach(f => righeF.push({ cat: "acconti", testo: `Dedotto acconto fattura ${f.numero || ""} del ${fmtData(f.fatturataIl)}`, importo: -Number(f.accontoTot), iva: true }));
    sSel.forEach(x => righeF.push({ cat: "spese", testo: `${NOME_CATEGORIA[x.categoria] || "Spesa"}${x.descrizione ? " – " + x.descrizione : ""} (${fmtData(x.data)})`, importo: Number(x.importo) || 0, iva: !fuoriIva(x) }));
    const base = r2(righeF.filter(x => x.iva).reduce((s, x) => s + x.importo, 0)), fuori = r2(righeF.filter(x => !x.iva).reduce((s, x) => s + x.importo, 0));
    const ivaChf = r05(base * iva / 100), totale = r2(base + ivaChf + fuori);
    // registrazioni delle pratiche scelte: si chiudono anche quelle
    const regPrat = righe.filter(r => r.praticaId && pSel.some(p => p.id === r.praticaId));
    // periodo della fattura: dai periodi degli onorari scelti, altrimenti dalle date delle ore
    const date = [...fSel.flatMap(x => [x.p.da, x.p.a]), ...supSel.flatMap(s => [s.x.p.da, s.x.p.a]), ...regSel.map(r => r.data), ...regPrat.map(r => r.data)].sort();
    const periodo = date.length ? { da: date[0], a: date[date.length - 1], etichetta: [...new Set(fSel.map(x => x.p.etichetta))].join(", ") } : null;
    return { periodo, supplementi: supSel.map(s => ({ id: s.x.id, k: s.x.k, etichetta: s.x.p.etichetta, minuti: s.m, usati: s.x.usati, previsti: s.x.previsti })), accontoTot: accImp, accontiDedotti: aSel.map(f => f.id), righe: righeF, base, fuori, iva, ivaChf, totale, regIds: [...new Set([...regSel.filter(r => !r.praticaId).map(r => r.id), ...regPrat.map(r => r.id)])],
      distinta: [...regSel.filter(r => !r.praticaId), ...regPrat].map(r => ({ data: r.data, chi: r.autoreNome || "", cat: r.praticaId ? "pratiche" : categoriaDi(r), testo: r.voceFattura || r.descrizione || "", minuti: r.fatt }))
        .sort((a, b) => CATEGORIE.findIndex(([k]) => k === a.cat) - CATEGORIE.findIndex(([k]) => k === b.cat) || a.data.localeCompare(b.data)),
      forfait: fSel.map(x => ({ id: x.id, k: x.k, periodo: x.p.periodo, etichetta: x.p.etichetta, da: x.p.da, a: x.p.a, anticipo: !!x.anticipo, importo: x.importo, ids: x.ids })),
      incluse: righe.filter(r => fSel.some(x => x.ids.includes(r.id)) && r.gruppo === "mandato" && r.fatt > 0).map(r => ({ data: r.data, chi: r.autoreNome || "", cat: r.mand, testo: r.voceFattura || r.descrizione || "", minuti: r.fatt })).sort((a, b) => a.data.localeCompare(b.data)),
      pratiche: pSel.map(p => ({ id: p.id, titolo: p.titolo, importo: p.importo })), spese: sSel.map(x => x.id) };
  };
  const mostraBozza = (b) => {
    const z = el.querySelector("#zona-bozza");
    z.innerHTML = `<section class="pannello bozza-f" id="bozza"><div class="testa-d"><h2>Bozza di fattura</h2>${b.periodo ? `<span><strong>Periodo:</strong> ${b.periodo.etichetta ? e(b.periodo.etichetta) + " · " : ""}${e(fmtData(b.periodo.da))}–${e(fmtData(b.periodo.a))}</span>` : ""}<span class="tenue" style="font-size:13px">creata da ${e(b.creataDa || "")} il ${e(fmtData((b.creataIl || "").slice(0, 10)))}</span></div>
      <table class="tabella"><tbody>${perCategoria(b.righe).map(([cat, rr]) => `<tr class="cat-f"><td colspan="2">${e(NOME_CAT[cat] || "Altro")}</td></tr>
        ${rr.map(x => `<tr><td>${e(x.testo)}${x.iva ? "" : ' <span class="tenue">(fuori IVA)</span>'}
          ${x.dettaglio != null ? `<textarea class="det-f" data-i="${b.righe.indexOf(x)}" rows="2" aria-label="Descrizione in fattura">${e(x.dettaglio)}</textarea>` : ""}</td><td class="num">${fmtNum(x.importo)}</td></tr>`).join("")}
        ${rr.length > 1 ? `<tr class="sub-f"><td>Totale ${e((NOME_CAT[cat] || "").toLowerCase())}</td><td class="num">${fmtNum(r2(rr.reduce((s, x) => s + x.importo, 0)))}</td></tr>` : ""}`).join("")}</tbody>
      <tfoot><tr><td>Totale prestazioni soggette a IVA</td><td class="num">${fmtNum(b.base)}</td></tr>
        <tr><td>${b.iva ? `IVA ${b.iva}%` : "IVA: prestazione a cliente all'estero, non soggetta (art. 8 LIVA)"}</td><td class="num">${fmtNum(b.ivaChf)}</td></tr>
        ${b.fuori ? `<tr><td>Tasse ed emolumenti anticipati (fuori IVA)</td><td class="num">${fmtNum(b.fuori)}</td></tr>` : ""}
        <tr class="tot-f"><td>Totale CHF</td><td class="num">${fmtNum(b.totale)}</td></tr></tfoot></table>
      <div class="azioni" style="justify-content:flex-start;flex-wrap:wrap">
        <button class="btn" id="stampa-b">👁 Vedi la fattura</button><button class="btn" id="rapporto-b">📋 Rapporto delle prestazioni</button>
        <span style="flex:1"></span>
        <label for="num-f" style="margin:0">N. fattura</label><input id="num-f" style="width:130px" placeholder="es. 2026-0153">
        <label for="data-f" style="margin:0">del</label><input id="data-f" style="width:110px" value="${e(fmtData(d.oggi))}" inputmode="decimal">
        <button class="btn primario" id="emessa">✓ Fattura emessa</button>
        <button class="btn" id="elimina-b">Elimina bozza</button></div>
      <p class="tenue" style="font-size:12px;margin:6px 0 0">Prepara la fattura nel vostro programma con questi importi. Poi scrivi qui il numero e premi "Fattura emessa": le ore, i periodi dei mandati, le pratiche e le spese incluse si chiudono.</p></section>`;
    z.querySelector("#stampa-b").addEventListener("click", () => stampaBozza(c, b));
    z.querySelector("#rapporto-b").addEventListener("click", () => stampaRapporto(c, b));
    // le descrizioni condensate si possono ritoccare: si salvano nella bozza
    z.querySelectorAll(".det-f").forEach(t => t.addEventListener("change", async () => {
      b.righe[+t.dataset.i].dettaglio = t.value.trim();
      await D.salvaFattura({ id: b.id, righe: b.righe }); avviso("Testo della fattura salvato");
    }));
    z.querySelector("#elimina-b").addEventListener("click", async () => { if (!confirm("Eliminare la bozza?")) return; await D.eliminaFattura(b.id).catch(() => D.salvaFattura({ id: b.id, stato: "Annullata" })); avviso("Bozza eliminata"); ricarica(); });
    z.querySelector("#emessa").addEventListener("click", () => emetti(b));
    z.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const creaBozza = async (zona, tipo) => {
    if (!zona) return;
    const x = componi(zona);
    if (!x.righe.length) { avviso("Niente di selezionato da mettere in fattura"); return; }
    const b = { id: bozza?.id || `B_${c.id}_${Date.now()}`, clienteId: c.id, stato: "Bozza", tipo, creataDa: u.nome, creataIl: new Date().toISOString(), ...x };
    await D.salvaFattura(b);
    d.bozze = [...d.bozze.filter(y => y.id !== b.id), b];
    el.querySelector("#crea-bozza").textContent = "Rifai la bozza";
    avviso(tipo === "fissi" ? "Bozza separata salvata (funzione, domiciliazione, intestazione)" : "Bozza salvata"); mostraBozza(b);
  };
  el.querySelector("#crea-bozza").addEventListener("click", () => creaBozza(el.querySelector("#zona-lavori"), "lavori"));
  el.querySelector("#crea-bozza-fissi")?.addEventListener("click", () => creaBozza(el.querySelector("#zona-fissi"), "fissi"));
  el.querySelector("#apri-bozza")?.addEventListener("click", () => mostraBozza(bozza));

  const emetti = async (b) => {
    const num = el.querySelector("#num-f").value.trim(), data = parseData(el.querySelector("#data-f").value);
    if (!num) { el.querySelector("#num-f").focus(); avviso("Scrivi il numero della fattura"); return; }
    if (!data) { avviso("Data non valida: gg.mm.aaaa"); return; }
    const n = { ore: (b.regIds || []).length + (b.forfait || []).reduce((s, f) => s + f.ids.length, 0), per: (b.forfait || []).length, prat: (b.pratiche || []).length, sp: (b.spese || []).length };
    const elenco = [n.per && `${n.per} ${n.per === 1 ? "periodo" : "periodi"} di mandato`, n.ore && `${n.ore} registrazioni di ore`, n.prat && `${n.prat} ${n.prat === 1 ? "pratica" : "pratiche"}`, n.sp && `${n.sp} ${n.sp === 1 ? "spesa" : "spese"}`, (b.accontiDedotti || []).length && `${b.accontiDedotti.length} ${b.accontiDedotti.length === 1 ? "acconto dedotto" : "acconti dedotti"}`].filter(Boolean).join(", ");
    if (!confirm(`ATTENZIONE: operazione definitiva\n\nFattura ${num} del ${fmtData(data)} – ${c.ragioneSociale}\nTotale CHF ${fmtNum(b.totale)}\n\nSi chiudono: ${elenco}.\nLe ore chiuse non si possono più modificare e non compaiono più tra quelle da fatturare.\n${D.isAdmin() ? "Potrai annullarla dall'elenco \"Fatture emesse\"." : "Solo l'amministratore potrà annullarla."}\n\nConfermi che la fattura è stata emessa?`)) return;
    for (const f of b.forfait || []) {
      await D.salvaFattura({ id: f.id, clienteId: c.id, mandato: f.k, periodo: f.periodo, importo: f.importo, stato: "Fatturata", fatturataIl: data, fatturataDa: u.nome, numero: num, rifBozza: b.id, registrazioni: f.ids });
      if (f.ids.length) await D.aggiornaRegistrazioni(f.ids, { fatturataIl: data, fatturaRif: f.id });
    }
    if (b.regIds?.length) await D.aggiornaRegistrazioni(b.regIds, { fatturataIl: data, fatturaRif: b.id });
    for (const p of b.pratiche || []) {
      const orig = d.pratDaFatt.find(x => x.id === p.id);
      await D.salvaPratica({ id: p.id, fatturazione: { ...(orig?.fatturazione || {}), stato: "Fatturata", fatturataIl: data, importoFatturato: p.importo, numeroFattura: num } });
    }
    if (b.spese?.length) await D.aggiornaSpese(b.spese, { fatturataIl: data, fatturaRif: b.id });
    for (const id of b.accontiDedotti || []) await D.salvaFattura({ id, accontoDedotto: { in: b.id, numero: num, il: data } });
    await D.salvaFattura({ ...b, stato: "Emessa", numero: num, fatturataIl: data, fatturataDa: u.nome });
    avviso(`Fattura ${num} registrata`); cliSel = null; vistaFatturazione(el);
  };
}

/** Righe della fattura raggruppate per categoria, nell'ordine delle categorie. */
function perCategoria(righe) {
  const g = {};
  righe.forEach(x => { (g[x.cat || "consulenza"] ||= []).push(x); });
  return CATEGORIE.map(([k]) => k).filter(k => g[k]).map(k => [k, g[k]]).concat(Object.keys(g).filter(k => !NOME_CAT[k]).map(k => [k, g[k]]));
}

/** Annulla una fattura emessa: riapre ore, onorari, pratiche e spese che aveva chiuso; la fattura torna bozza. */
async function annullaFattura(f, d) {
  const regFattura = d.lavoro.filter(r => r.fatturaRif === f.id).map(r => r.id);
  const ids = [...new Set([...(f.regIds || []), ...regFattura])];
  if (ids.length) await D.aggiornaRegistrazioni(ids, { fatturataIl: null, fatturaRif: null });
  for (const x of f.forfait || []) {
    const idsP = [...new Set([...(x.ids || []), ...d.lavoro.filter(r => r.fatturaRif === x.id && r.fatturataIl === f.fatturataIl).map(r => r.id)])];
    if (idsP.length) await D.aggiornaRegistrazioni(idsP, { fatturataIl: null, fatturaRif: null });
    await D.eliminaFattura(x.id);
  }
  for (const p of f.pratiche || []) {
    const orig = d.pratPer[p.id];
    if (orig) await D.salvaPratica({ id: p.id, fatturazione: { ...(orig.fatturazione || {}), stato: "Da fatturare", fatturataIl: null, importoFatturato: null, numeroFattura: null } });
  }
  if (f.spese?.length) await D.aggiornaSpese(f.spese, { fatturataIl: null, fatturaRif: null });
  for (const id of f.accontiDedotti || []) await D.salvaFattura({ id, accontoDedotto: null });
  await D.salvaFattura({ ...f, stato: "Bozza", numero: null, fatturataIl: null, fatturataDa: null, annullata: { numero: f.numero, il: new Date().toISOString(), da: D.utenteCorrente().nome } });
}

/** Apre in un'altra pagina la fattura (bozza o emessa) con la distinta delle prestazioni, per vedere come è fatta. */
function stampaBozza(c, b) {
  const w = window.open("", "_blank");
  if (!w) { avviso("Il browser ha bloccato la finestra: consenti i pop-up per questo sito"); return; }
  const totMin = (b.distinta || []).reduce((s, x) => s + x.minuti, 0);
  w.document.write(`<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>Bozza fattura ${e(c.ragioneSociale)}</title>
  <style>body{font-family:Arial,sans-serif;font-size:12px;margin:36px;color:#1A1A18}h1{font-size:18px;margin:24px 0 4px}h2{font-size:14px;margin:28px 0 6px}
  table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border-bottom:1px solid #ccc;padding:6px 4px;text-align:left;vertical-align:top}th{font-size:11px;color:#555}
  .n{text-align:right;white-space:nowrap}tfoot td{font-weight:bold}.tot td{border-top:2px solid #1A1A18;font-size:13px}.mitt{font-weight:bold;font-size:14px}.dest{margin-top:28px;line-height:1.5}
  .bozza{color:#B42318;font-weight:bold;letter-spacing:.05em}tr.cat td{font-weight:bold;padding-top:14px;border-bottom:1px solid #1A1A18}.det{font-size:11px;color:#444;margin-top:3px}tr.sub td{font-style:italic;color:#444}.salto{page-break-before:always}</style></head><body>
  <div class="mitt">Conta Plus Fiduciaria SA</div>
  <div class="dest">${e(c.ragioneSociale)}<br>${e(c.indirizzo || "")}<br>${e([c.npa, c.localita].filter(Boolean).join(" "))}${c.nazione && c.nazione !== "Svizzera" ? `<br>${e(c.nazione.toUpperCase())}` : ""}</div>
  <h1>Fattura ${b.stato === "Emessa" ? e(b.numero || "") : '<span class="bozza">BOZZA</span>'}</h1><div>Data: ${e(fmtData(b.fatturataIl || (b.creataIl || "").slice(0, 10)))} · Cliente ${e(c.codice)}</div>${b.periodo ? `<div>Periodo: ${b.periodo.etichetta ? e(b.periodo.etichetta) + " · " : ""}${e(fmtData(b.periodo.da))}–${e(fmtData(b.periodo.a))}</div>` : ""}
  <table><thead><tr><th>Prestazione</th><th class="n">CHF</th></tr></thead><tbody>
  ${perCategoria(b.righe).map(([cat, rr]) => `<tr class="cat"><td colspan="2">${e(NOME_CAT[cat] || "Altro")}</td></tr>
    ${rr.map(x => `<tr><td>${e(x.testo)}${x.iva ? "" : " *"}${x.dettaglio ? `<div class="det">${e(x.dettaglio)}</div>` : ""}</td><td class="n">${fmtNum(x.importo)}</td></tr>`).join("")}
    ${rr.length > 1 ? `<tr class="sub"><td>Totale ${e((NOME_CAT[cat] || "").toLowerCase())}</td><td class="n">${fmtNum(r2(rr.reduce((s, x) => s + x.importo, 0)))}</td></tr>` : ""}`).join("")}</tbody>
  <tfoot><tr><td>Totale prestazioni soggette a IVA</td><td class="n">${fmtNum(b.base)}</td></tr>
  <tr><td>${b.iva ? `IVA ${b.iva}%` : "IVA: prestazione a cliente all'estero, non soggetta"}</td><td class="n">${fmtNum(b.ivaChf)}</td></tr>
  ${b.fuori ? `<tr><td>* Tasse ed emolumenti anticipati a nome e per conto del cliente (fuori IVA)</td><td class="n">${fmtNum(b.fuori)}</td></tr>` : ""}
  <tr class="tot"><td>Totale CHF</td><td class="n">${fmtNum(b.totale)}</td></tr></tfoot></table>
  ${b.distinta?.length ? `<div class="salto"></div><h2>Distinta delle prestazioni</h2><div>${e(c.ragioneSociale)} (${e(c.codice)})</div>
  <table><thead><tr><th>Data</th><th>Prestazione</th><th class="n">Minuti</th></tr></thead><tbody>
  ${perCategoria(b.distinta).map(([cat, rr]) => `<tr class="cat"><td colspan="3">${e(NOME_CAT[cat] || "Altro")}</td></tr>
    ${rr.map(x => `<tr><td style="white-space:nowrap">${e(fmtData(x.data))}</td><td>${e(x.testo)}</td><td class="n">${x.minuti}</td></tr>`).join("")}
    <tr class="sub"><td></td><td>Totale ${e((NOME_CAT[cat] || "").toLowerCase())}</td><td class="n">${rr.reduce((s, x) => s + x.minuti, 0)} (${hh(rr.reduce((s, x) => s + x.minuti, 0))})</td></tr>`).join("")}</tbody>
  <tfoot><tr><td></td><td>Totale</td><td class="n">${totMin} (${hh(totMin)})</td></tr></tfoot></table>` : ""}
  </body></html>`);
  w.document.close();
}

/** Rapporto delle prestazioni del periodo fatturato, da dare al cliente: ore comprese negli onorari e ore fatturate a parte. */
function stampaRapporto(c, b) {
  const w = window.open("", "_blank");
  if (!w) { avviso("Il browser ha bloccato la finestra: consenti i pop-up per questo sito"); return; }
  const P = b.periodo;
  const tab = (l, titolo, nota) => {
    if (!l?.length) return "";
    const tot = l.reduce((s, x) => s + x.minuti, 0);
    return `<h2>${e(titolo)}</h2>${nota ? `<div class="nota">${e(nota)}</div>` : ""}<table><thead><tr><th>Data</th><th>Collaboratore</th><th>Prestazione</th><th class="n">Ore</th></tr></thead><tbody>
      ${perCategoria(l).map(([cat, rr]) => `<tr class="cat"><td colspan="4">${e(NOME_CAT[cat] || "Altro")}</td></tr>
        ${rr.map(x => `<tr><td style="white-space:nowrap">${e(fmtData(x.data))}</td><td>${e(x.chi)}</td><td>${e(x.testo)}</td><td class="n">${hh(x.minuti)}</td></tr>`).join("")}
        <tr class="sub"><td></td><td></td><td>Totale ${e((NOME_CAT[cat] || "").toLowerCase())}</td><td class="n">${hh(rr.reduce((s, x) => s + x.minuti, 0))}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td></td><td></td><td>Totale</td><td class="n">${hh(tot)}</td></tr></tfoot></table>`;
  };
  const onorari = (b.forfait || []).map(f => `${nomeLavoro(f.k)} ${f.etichetta}${f.anticipo ? " (in anticipo)" : ""}`);
  w.document.write(`<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>Rapporto delle prestazioni ${e(c.ragioneSociale)}</title>
  <style>body{font-family:Arial,sans-serif;font-size:12px;margin:36px;color:#1A1A18}h1{font-size:18px;margin:24px 0 4px}h2{font-size:14px;margin:26px 0 4px}
  table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border-bottom:1px solid #ccc;padding:5px 4px;text-align:left;vertical-align:top}th{font-size:11px;color:#555}
  .n{text-align:right;white-space:nowrap}tfoot td{font-weight:bold;border-top:2px solid #1A1A18}tr.cat td{font-weight:bold;padding-top:12px;border-bottom:1px solid #1A1A18}tr.sub td{font-style:italic;color:#444}.nota{color:#555;font-size:11px}.mitt{font-weight:bold;font-size:14px}</style></head><body>
  <div class="mitt">Conta Plus Fiduciaria SA</div>
  <h1>Rapporto delle prestazioni</h1>
  <div>${e(c.ragioneSociale)} (${e(c.codice)})</div>
  ${P ? `<div>Periodo: ${P.etichetta ? e(P.etichetta) + " · " : ""}${e(fmtData(P.da))}–${e(fmtData(P.a))}</div>` : ""}
  <div>${b.stato === "Emessa" ? `Allegato alla fattura ${e(b.numero || "")} del ${e(fmtData(b.fatturataIl))}` : "Allegato alla fattura (bozza)"}</div>
  ${onorari.length ? `<p>Periodi fatturati: ${onorari.map(e).join("; ")}.</p>` : ""}
  ${tab(b.incluse, "Prestazioni comprese nel mandato", "Lavoro svolto nel periodo, compreso nell'importo concordato.")}
  ${tab(b.distinta, "Prestazioni fatturate a parte", "Ore supplementari, consulenze e pratiche, come indicate in fattura.")}
  ${!(b.incluse?.length || b.distinta?.length) ? "<p>Nessuna ora registrata per questa fattura.</p>" : ""}
  </body></html>`);
  w.document.close();
}
