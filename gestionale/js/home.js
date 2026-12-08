// Dashboard per tutti: la mia settimana (ore e presenze), i miei prossimi impegni.
// Chi fattura vede in più i clienti pronti da fatturare; l'amministratore i numeri chiave della Direzione.
// Nessun importo e nessun dato degli altri per chi non ne ha diritto.
import * as D from "./data.js";
import { e, stato } from "./ui.js";
import { fmtData, fmtDurata, fmtNum, oggiISO, aggiungiGiorni, riepilogoPresenze, conVacanze, tipoFatturazione, chiusa, fineDelPeriodo, INIZIO_SCADENZIARIO, festiviTicino } from "./regole.js";
import { carica as caricaScadenze } from "./scadenziario.js";
import { avvisiDi, htmlAvvisi } from "./avvisi.js";
import { riepilogoAttenzione } from "./attenzione.js";
import { apriGiorno } from "./registro.js";
import { apriSettimana } from "./presenze.js";

const h = m => fmtDurata(Math.round(m || 0));
const lunedi = iso => { const d = new Date(iso + "T12:00:00"); const g = (d.getDay() + 6) % 7; return aggiungiGiorni(iso, -g); };

export async function vistaDashboard(el) {
  const u = D.utenteCorrente(), oggi = oggiISO(), lun = lunedi(oggi), dom = aggiungiGiorni(lun, 6), ieri = aggiungiGiorni(oggi, -1);
  el.innerHTML = `<div class="testata"><div><h1>Buongiorno ${e(u.nome || "")}</h1><div class="tenue">${e(fmtData(oggi))}</div></div></div><div class="pannello vuoto">Carico…</div>`;
  const anno = +oggi.slice(0, 4);
  const [prof, pres, reg, vac, att, sc, compiti] = await Promise.all([D.leggiProfilo(u.uid).catch(() => ({})), D.listaPresenze(u.uid, lun, dom).catch(() => []),
    D.listaRegistrazioniPeriodo(lun, dom).catch(() => []), D.listaVacanze().catch(() => []), riepilogoAttenzione(),
    caricaScadenze([anno - 1, anno]).catch(() => ({ tutte: [] })), D.listaCompiti().catch(() => [])]);
  const profilo = prof || {};
  // --- la mia settimana (fino a oggi) ---
  const presMap = conVacanze(Object.fromEntries(pres.map(p => [p.data, p])), vac, u.uid, profilo);
  const dal = profilo.inizioPresenze || pres.map(p => p.data).sort()[0] || lun;
  // giornate concluse: fino a ieri (oggi è ancora in corso)
  const fino = ieri < lun ? null : ieri;
  const rp = fino ? riepilogoPresenze(presMap, profilo, lun, fino, dal < lun ? lun : dal) : { dovute: 0, lavorate: 0, credito: 0 };
  const miei = reg.filter(r => r.autoreUid === u.uid && r.tipo !== "nota" && (r.minuti || 0) > 0 && (!fino || r.data <= fino) && fino);
  const regMin = miei.reduce((s, r) => s + r.minuti, 0);
  const extraMin = miei.filter(r => tipoFatturazione(r) === "extra").reduce((s, r) => s + r.minuti, 0);
  const lav = rp.lavorate + rp.credito, dov = rp.dovute;
  const daReg = Math.max(0, rp.lavorate - regMin);
  const av = await avvisiDi(u.uid, profilo).catch(() => ({ mancanti: [], buchi: [], minBuchi: 0 }));
  const pc = (a, b) => b ? Math.min(100, Math.round(a / b * 100)) : 0;

  // --- lavori dello Scadenziario ancora aperti (periodo finito, non segnati Fatto): l'amministratore vede lo studio, gli altri i propri ---
  const admin0 = D.isAdmin();
  const uniche = [...new Map((sc.tutte || []).map(o => [o.id, o])).values()];
  const aperti = uniche.filter(o => !chiusa(o) && !(o.data < INIZIO_SCADENZIARIO && !o.salvato) && (fineDelPeriodo(o.periodo) || o.data) < oggi && (admin0 || o.respUid === u.uid));
  const VOCI = [["df-pf", "Dichiarazioni fiscali persone fisiche", o => o.servizio === "dichiarazione" && o.cliente.forma === "Persona fisica"],
    ["df-pg", "Dichiarazioni fiscali società", o => o.servizio === "dichiarazione" && o.cliente.forma !== "Persona fisica"],
    ["iva", "Rendiconti IVA", o => o.servizio === "iva"], ["ivaRiconciliazione", "Riconciliazioni IVA", o => o.servizio === "ivaRiconciliazione"],
    ["contabilita", "Contabilità", o => o.servizio === "contabilita"], ["stipendi", "Stipendi", o => o.servizio === "stipendi"],
    ["avs", "AVS, IF, LPP", o => ["avsLainfIpg", "ifTrimestrale", "ifAnnuale", "lpp"].includes(o.servizio)],
    ["assemblea", "Verbali e revisioni", o => ["assemblea", "revisione"].includes(o.servizio)], ["kyc", "Revisioni KYC", o => o.servizio === "kyc"]];
  // avanzamento dell'anno: lavori con scadenza nell'anno e periodo già finito, fatti o ancora aperti
  const dovuti = uniche.filter(o => (admin0 || o.respUid === u.uid) && (fineDelPeriodo(o.periodo) || o.data) < oggi && (o.data >= `${anno}-01-01` || !chiusa(o)));
  const fattoO = o => chiusa(o) || (o.data < INIZIO_SCADENZIARIO && !o.salvato);
  const AV = [["Contabilità", o => o.servizio === "contabilita"], ["IVA", o => o.servizio === "iva" || o.servizio === "ivaRiconciliazione"], ["Stipendi", o => o.servizio === "stipendi"],
    ["DF", o => o.servizio === "dichiarazione"], ["Altri", o => !["contabilita", "iva", "ivaRiconciliazione", "stipendi", "dichiarazione"].includes(o.servizio)]]
    .map(([n, f]) => { const l = dovuti.filter(f); return { n, tot: l.length, fatti: l.filter(fattoO).length }; }).filter(x => x.tot);
  const totAv = AV.reduce((s, x) => s + x.tot, 0), fattiAv = AV.reduce((s, x) => s + x.fatti, 0), percAv = totAv ? Math.round(fattiAv / totAv * 100) : 100;
  const lavori = VOCI.map(([k, n, f]) => { const l = aperti.filter(f); return { k, n, tot: l.length, scad: l.filter(o => o.data < oggi).length }; }).filter(x => x.tot);
  // --- grafico dei giorni della settimana: ore fatturabili e non fatturabili ---
  const giorni = [...Array(7)].map((_, i) => aggiungiGiorni(lun, i)).filter((d, i) => i < 5 || reg.some(r => r.autoreUid === u.uid && r.data === d) || pres.some(p => p.data === d && p.minuti));
  const perG = giorni.map(d => { const rr = reg.filter(r => r.autoreUid === u.uid && r.data === d && r.tipo !== "nota" && (r.minuti || 0) > 0);
    const non = rr.filter(r => tipoFatturazione(r) === "non").reduce((s, r) => s + r.minuti, 0), tot = rr.reduce((s, r) => s + r.minuti, 0);
    return { d, fatt: tot - non, non, pres: pres.find(p => p.data === d)?.minuti || 0 }; });
  const maxG = Math.max(60, ...perG.map(g => Math.max(g.fatt + g.non, g.pres)));
  const GG = ["lu", "ma", "me", "gi", "ve", "sa", "do"];
  const fest = { ...festiviTicino(+lun.slice(0, 4)), ...festiviTicino(+dom.slice(0, 4)) };

  // --- notifiche: vacanze da approvare (amministratore), richieste di aiuto e deleghe ricevute (tutti) ---
  const apertoK = k => (k.stato || "Da fare") !== "Fatto";
  const notifiche = [];
  if (admin0) {
    const rich = vac.filter(v => v.stato === "Richiesta").sort((a, b) => a.dal.localeCompare(b.dal));
    rich.forEach(v => notifiche.push({ ic: "🌴", cl: "urg", testo: `${v.nome || ""} chiede ${String(v.tipo || "vacanza").toLowerCase()} dal ${fmtData(v.dal)} al ${fmtData(v.al)}`, azione: "Approva o rifiuta", link: "#/vacanze" }));
    const fra14 = aggiungiGiorni(oggi, 14);
    const prossime = vac.filter(v => v.stato !== "Richiesta" && v.stato !== "Rifiutata" && v.al >= oggi && v.dal <= fra14).sort((a, b) => a.dal.localeCompare(b.dal));
    if (prossime.length) notifiche.push({ ic: "📅", cl: "info", testo: `Assenze nei prossimi 14 giorni: ${prossime.map(v => `${v.nome || ""} ${fmtData(v.dal).slice(0, 5)}–${fmtData(v.al).slice(0, 5)}`).join(", ")}`, azione: "Calendario", link: "#/vacanze" });
  } else {
    vac.filter(v => v.uid === u.uid && v.stato === "Richiesta").forEach(v => notifiche.push({ ic: "🌴", cl: "info", testo: `La tua richiesta di ${String(v.tipo || "vacanza").toLowerCase()} dal ${fmtData(v.dal)} è in attesa di approvazione`, azione: "Vacanze", link: "#/vacanze" }));
  }
  compiti.filter(k => apertoK(k) && k.aiuto && k.autoreUid === u.uid && k.assegnatoUid !== u.uid).forEach(k => notifiche.push({ ic: "🙋", cl: "urg",
    testo: `${k.assegnatoNome || "Un collega"} chiede aiuto su "${k.titolo}"${k.praticaTitolo ? ` (pratica ${k.praticaTitolo})` : ""}${k.aiutoTesto ? `: ${k.aiutoTesto}` : ""}`, azione: "Rispondi", link: `#/compiti/${encodeURIComponent(k.id)}` }));
  compiti.filter(k => apertoK(k) && (k.stato || "Da fare") === "Da fare" && k.assegnatoUid === u.uid && k.autoreUid && k.autoreUid !== u.uid).forEach(k => notifiche.push({ ic: "📨", cl: "",
    testo: `${k.autoreNome || "Un collega"} ti ha delegato "${k.titolo}"${k.scadenza ? ` · entro ${fmtData(k.scadenza)}` : ""}${k.praticaTitolo ? ` · pratica ${k.praticaTitolo}` : ""}`, azione: "Prendi in carico", link: `#/compiti/${encodeURIComponent(k.id)}` }));

  // --- i miei prossimi impegni (dal riepilogo Attenzione) ---
  const LIV = ["scaduto", "urgente", "info"];
  const impegni = (att?.mie || []).slice(0, 6);

  // --- chi fattura / amministratore ---
  const fatt = D.puoFatturare(), admin = D.isAdmin();

  el.innerHTML = `
  <div class="testata"><div><h1>Buongiorno ${e(u.nome || "")}</h1><div class="tenue">${e(fmtData(oggi))} · settimana ${e(fmtData(lun))}–${e(fmtData(dom))}</div></div>
    <div class="barra"><a class="btn primario" href="#/registro">+ Registra ore</a><a class="btn" href="#/presenze">Presenze</a></div></div>
  <div class="home-alto">
  <section class="pannello home-not"><div class="testa-d"><h2>Notifiche${notifiche.length ? ` <span class="conta-n">${notifiche.length}</span>` : ""}</h2></div>
    ${notifiche.length ? `<ul>${notifiche.slice(0, 6).map(n => `<li class="${n.cl}"><span class="ic" aria-hidden="true">${n.ic}</span><span class="tx" title="${e(n.testo)}">${e(n.testo)}</span><a class="link-btn" href="${n.link}">${e(n.azione)} →</a></li>`).join("")}</ul>
      ${notifiche.length > 6 ? `<p class="tenue" style="font-size:12px;margin:4px 0 0">e altre ${notifiche.length - 6} · <a href="#/compiti">Compiti</a></p>` : ""}` : `<p class="tenue" style="margin:0">${stato("ok", "Nessuna notifica")}</p>`}</section>
  <section class="pannello home-av"><div class="testa-d"><h2>Avanzamento lavori ${anno}</h2><a class="link-btn" href="#/scadenziario">Scadenziario →</a></div>
    <div class="av-corpo">
      <div class="av-anello" style="--p:${percAv}" role="img" aria-label="${percAv}% dei lavori dovuti completati"><strong>${percAv}%</strong><span>fatto</span></div>
      <div class="av-barre">${AV.map(x => `<div class="av-r"><span class="av-n">${e(x.n)}</span><span class="av-b"><i style="width:${Math.round(x.fatti / x.tot * 100)}%"></i></span><span class="av-c">${x.fatti}/${x.tot}</span></div>`).join("")}
        <div class="tenue" style="font-size:12px;margin-top:6px">${fattiAv} fatti su ${totAv} dovuti · ${totAv - fattiAv ? `<strong class="neg">${totAv - fattiAv} da completare</strong>` : "tutto in ordine"}</div></div>
    </div></section>
  </div>
  <div class="home-griglia">
    <section class="pannello home-sett"><div class="testa-d"><h2>${admin0 ? "Lavori aperti nello studio" : "I miei lavori aperti"}</h2><a class="link-btn" href="#/scadenziario">Scadenziario →</a></div>
      ${lavori.length ? `<table class="tabella home-lav"><thead><tr><th>Periodo finito, non ancora fatto</th><th class="num">Aperti</th><th class="num">di cui scaduti</th></tr></thead><tbody>
        ${lavori.map(x => `<tr><td><a href="#/scadenziario">${e(x.n)}</a></td><td class="num"><strong>${x.tot}</strong></td><td class="num">${x.scad ? `<span class="neg">${x.scad}</span>` : '<span class="tenue">–</span>'}</td></tr>`).join("")}</tbody></table>`
        : `<p>${stato("ok", "Nessun lavoro arretrato")}</p>`}
      <h3 class="sotto-f" style="margin-top:16px">Le mie ore questa settimana <span class="tenue" style="font-weight:400;font-size:12px">${h(perG.reduce((s, g) => s + g.fatt, 0))} fatturabili · ${h(perG.reduce((s, g) => s + g.non, 0))} non fatturabili</span></h3>
      <div class="home-gg">${perG.map((g, i) => `<div class="gg${g.d === oggi ? " oggi" : ""}${fest[g.d] ? " festivo" : ""}" title="${e(fmtData(g.d))}${fest[g.d] ? ` · ${e(fest[g.d])} (festivo)` : ""}: fatturabili ${h(g.fatt)}, non fatturabili ${h(g.non)}${g.pres ? `, presenza ${h(g.pres)}` : ""}">
        <div class="gg-col">${g.pres ? `<i class="gg-pres" style="bottom:${g.pres / maxG * 100}%"></i>` : ""}<span class="gg-non" style="height:${g.non / maxG * 100}%"></span><span class="gg-fatt" style="height:${g.fatt / maxG * 100}%"></span></div>
        <div class="gg-num">${g.fatt + g.non ? h(g.fatt + g.non) : fest[g.d] ? "festivo" : "–"}</div><div class="gg-eti">${GG[(new Date(g.d + "T12:00:00").getDay() + 6) % 7]} ${e(fmtData(g.d).slice(0, 5))}</div></div>`).join("")}</div>
      <div class="legenda-h"><span><i class="gg-fatt"></i>fatturabili</span><span><i class="gg-non"></i>non fatturabili</span><span><i class="gg-pres-l"></i>presenza</span>
        ${av.mancanti.length || av.buchi.length ? `<a href="#/presenze" class="neg" style="margin-left:auto">${[av.mancanti.length && `${av.mancanti.length} ${av.mancanti.length === 1 ? "giorno" : "giorni"} senza presenza`, av.buchi.length && "ore non registrate"].filter(Boolean).join(" · ")} →</a>` : ""}</div>
    </section>
    <section class="pannello home-imp"><div class="testa-d"><h2>I miei prossimi impegni</h2><a class="link-btn" href="#/compiti">Compiti →</a></div>
      ${impegni.length ? `<ul class="home-lista">${impegni.map(v => `<li class="liv${v.liv}"><a href="${v.link}">${e(v.testo)}</a><div class="tenue">${e(v.tipo)} · ${e(v.sotto)}</div></li>`).join("")}</ul>`
        : `<p>${stato("ok", "Nessun termine scaduto o in scadenza")}</p>`}
      ${att && (att.nuovi || att.solleciti) ? `<p class="tenue" style="font-size:13px;margin:8px 0 0">${[att.nuovi && `${att.nuovi} ${att.nuovi === 1 ? "nuovo compito" : "nuovi compiti"} per te`, att.solleciti && `${att.solleciti} ${att.solleciti === 1 ? "sollecito" : "solleciti"} da fare`].filter(Boolean).join(" · ")}</p>` : ""}
    </section>
  </div>
  ${fatt ? `<section class="pannello home-dir" id="home-dir"><div class="testa-d"><h2>${admin ? "Studio in breve" : "Fatturazione"}</h2>${admin ? '<a class="link-btn" href="#/direzione">Direzione →</a>' : '<a class="link-btn" href="#/fatturazione">Fatturazione →</a>'}</div>
    <div class="kpi-mini" id="home-kpi"><div class="kpi-b"><span class="tenue">Carico i numeri…</span></div></div></section>` : ""}`;


  // numeri chiave (dopo, per non rallentare la pagina)
  if (fatt) {
    const box = el.querySelector("#home-kpi");
    try {
      if (admin) {
        const { kpiDirezione, htmlKpi } = await import("./dashboard.js");
        box.outerHTML = htmlKpi(await kpiDirezione());
      } else {
        const { contaProntiDaFatturare } = await import("./fatturazione.js");
        const n = await contaProntiDaFatturare();
        box.innerHTML = `<a class="kpi-b" href="#/fatturazione"><span class="tenue">Pronti da fatturare</span><strong>${n}</strong><span class="tenue">${n === 1 ? "cliente" : "clienti"} con i lavori chiusi</span></a>`;
      }
    } catch (x) { console.error(x); box.innerHTML = '<div class="kpi-b"><span class="tenue">Numeri non disponibili</span></div>'; }
  }
}
