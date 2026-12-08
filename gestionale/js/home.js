// Dashboard per tutti: la mia settimana (ore e presenze), i miei prossimi impegni.
// Chi fattura vede in più i clienti pronti da fatturare; l'amministratore i numeri chiave della Direzione.
// Nessun importo e nessun dato degli altri per chi non ne ha diritto.
import * as D from "./data.js";
import { e, stato } from "./ui.js";
import { fmtData, fmtDurata, fmtNum, oggiISO, aggiungiGiorni, riepilogoPresenze, conVacanze, tipoFatturazione } from "./regole.js";
import { avvisiDi, htmlAvvisi } from "./avvisi.js";
import { riepilogoAttenzione } from "./attenzione.js";
import { apriGiorno } from "./registro.js";
import { apriSettimana } from "./presenze.js";

const h = m => fmtDurata(Math.round(m || 0));
const lunedi = iso => { const d = new Date(iso + "T12:00:00"); const g = (d.getDay() + 6) % 7; return aggiungiGiorni(iso, -g); };

export async function vistaDashboard(el) {
  const u = D.utenteCorrente(), oggi = oggiISO(), lun = lunedi(oggi), dom = aggiungiGiorni(lun, 6), ieri = aggiungiGiorni(oggi, -1);
  el.innerHTML = `<div class="testata"><div><h1>Buongiorno ${e(u.nome || "")}</h1><div class="tenue">${e(fmtData(oggi))}</div></div></div><div class="pannello vuoto">Carico…</div>`;
  const [prof, pres, reg, vac, att] = await Promise.all([D.leggiProfilo(u.uid).catch(() => ({})), D.listaPresenze(u.uid, lun, dom).catch(() => []),
    D.listaRegistrazioniPeriodo(lun, dom).catch(() => []), D.listaVacanze().catch(() => []), riepilogoAttenzione()]);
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

  // --- i miei prossimi impegni (dal riepilogo Attenzione) ---
  const LIV = ["scaduto", "urgente", "info"];
  const impegni = (att?.mie || []).slice(0, 6);

  // --- chi fattura / amministratore ---
  const fatt = D.puoFatturare(), admin = D.isAdmin();

  el.innerHTML = `
  <div class="testata"><div><h1>Buongiorno ${e(u.nome || "")}</h1><div class="tenue">${e(fmtData(oggi))} · settimana ${e(fmtData(lun))}–${e(fmtData(dom))}</div></div>
    <div class="barra"><a class="btn primario" href="#/registro">+ Registra ore</a><a class="btn" href="#/presenze">Presenze</a></div></div>
  <div class="home-griglia">
    <section class="pannello home-sett"><div class="testa-d"><h2>La mia settimana</h2><a class="link-btn" href="#/presenze">Dettaglio →</a></div>
      <div class="home-num"><strong>${h(lav)}</strong><span class="tenue">${fino ? `lavorate su ${h(dov)} dovute, fino a ieri` : "la settimana è appena iniziata"}</span></div>
      <div class="home-barra" title="Lavorate rispetto alle dovute"><span style="width:${pc(lav, Math.max(dov, lav))}%"></span></div>
      <div class="home-righe">
        <div><span class="pt c-mand"></span>Registrate sui clienti<strong>${h(regMin)}</strong></div>
        ${extraMin ? `<div><span class="pt c-extra"></span>di cui extra da fatturare<strong>${h(extraMin)}</strong></div>` : ""}
        <div><span class="pt c-nr"></span>Presenza non registrata<strong class="${daReg >= 30 ? "neg" : ""}">${h(daReg)}</strong></div>
        <div><span class="pt c-non"></span>Saldo settimana<strong class="${lav - dov < 0 ? "neg" : "pos"}">${lav - dov < 0 ? "−" : "+"}${h(Math.abs(lav - dov))}</strong></div>
      </div>
      ${av.mancanti.length || av.buchi.length ? `<div class="avvisi-d avvisi-sobri">${htmlAvvisi(av, { sobrio: true })}</div>` : `<p class="tenue" style="font-size:13px;margin:8px 0 0">${stato("ok", "Presenze e ore in ordine")}</p>`}
    </section>
    <section class="pannello home-imp"><div class="testa-d"><h2>I miei prossimi impegni</h2><a class="link-btn" href="#/compiti">Compiti →</a></div>
      ${impegni.length ? `<ul class="home-lista">${impegni.map(v => `<li class="liv${v.liv}"><a href="${v.link}">${e(v.testo)}</a><div class="tenue">${e(v.tipo)} · ${e(v.sotto)}</div></li>`).join("")}</ul>`
        : `<p>${stato("ok", "Nessun termine scaduto o in scadenza")}</p>`}
      ${att && (att.nuovi || att.solleciti) ? `<p class="tenue" style="font-size:13px;margin:8px 0 0">${[att.nuovi && `${att.nuovi} ${att.nuovi === 1 ? "nuovo compito" : "nuovi compiti"} per te`, att.solleciti && `${att.solleciti} ${att.solleciti === 1 ? "sollecito" : "solleciti"} da fare`].filter(Boolean).join(" · ")}</p>` : ""}
    </section>
  </div>
  ${fatt ? `<section class="pannello home-dir" id="home-dir"><div class="testa-d"><h2>${admin ? "Studio in breve" : "Fatturazione"}</h2>${admin ? '<a class="link-btn" href="#/direzione">Direzione →</a>' : '<a class="link-btn" href="#/fatturazione">Fatturazione →</a>'}</div>
    <div class="kpi-mini" id="home-kpi"><div class="kpi-b"><span class="tenue">Carico i numeri…</span></div></div></section>` : ""}`;

  // giorno senza presenza → la settimana nelle Presenze; ore non registrate → il giorno nel Registro
  el.querySelectorAll("[data-vai-giorno]").forEach(b => b.addEventListener("click", () => av.mancanti.includes(b.dataset.vaiGiorno) ? apriSettimana(b.dataset.vaiGiorno) : apriGiorno(b.dataset.vaiGiorno)));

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
