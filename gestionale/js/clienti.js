// Modulo Clienti: elenco e scheda cliente a schede.
import * as D from "./data.js";
import { e, avviso, stato, statoData, campo, leggiForm, dataNonValida } from "./ui.js";
import { fmtData, fmtOre, fmtNum, normNome, statoScadenza, campiMancanti, SERVIZI, RUOLI_PERSONA, NAZIONI, formatoIndirizzo, erroreCodicePostale, siglaNazione,
  TIPI_MANDATO, STATI_MANDATO, RUOLI_FUNZIONE, TIPI_DOMICILIO, mandatiDi, statoMandato, daAggiornare, budgetTotale, urgenzaScadenza, praticaAperta, urgenzaPratica,
  STATI_CIVILI, TASSAZIONE_PF, ATTIVITA_PF, DOCUMENTI_DF, TIPI_TITOLI, ISCRIZIONE_TITOLI, FREQ_FATTURAZIONE, freqMandato, senzaOre, OPZIONI_IVA, TARIFFA_BASE, minutiPrevisti, fmtDurata, clienteSpeciale, oggiISO } from "./regole.js";
import { caricaSheetJS } from "./importa.js";
import { prossimeDelCliente } from "./scadenziario.js";

const FORME = ["SA", "Sagl", "Ditta individuale", "SNC", "SAc", "Persona fisica", "Associazione", "Fondazione", "Altro"];

function bloccaDate(form) {
  const el = dataNonValida(form);
  if (!el) return false;
  el.focus(); avviso("Data non valida: usa il formato gg.mm.aaaa"); return true;
}

/** Un'etichetta per ogni mandato attivo: verde se firmato e aggiornato, altrimenti da aggiornare (ambra/rosso se la data si avvicina o è passata). */
function segnaliMandati(c, breve = false) {
  if (clienteSpeciale(c)) return "";
  const mm = mandatiDi(c);
  const att = TIPI_MANDATO.filter(([k]) => mm[k].attivo);
  if (!att.length) return stato("neutro", "Nessun mandato");
  return att.map(([k, n]) => {
    const st = statoMandato(mm[k]);
    const nome = breve ? n.split(" ")[0] : n;
    const extra = k === "funzione" && !breve && mm.funzione.funzioni[0]?.ruolo ? ` · ${mm.funzione.funzioni.map(f => f.ruolo).join(", ")}`
      : k === "intestazione" && !breve && mm.intestazione.numero ? ` · ${fmtNum(mm.intestazione.numero, 0)} ${(mm.intestazione.tipoTitoli || "titoli").toLowerCase()}${mm.intestazione.percentuale ? ` (${mm.intestazione.percentuale}%)` : ""}` : "";
    return stato(st, st === "ok" ? nome + extra : `${nome}${extra}: ${mm[k].stato === "Mancante" ? "mancante" : "da aggiornare"}`);
  }).join("");
}
const haDaAggiornare = c => !clienteSpeciale(c) && TIPI_MANDATO.some(([k]) => daAggiornare(mandatiDi(c)[k]));

// ======================= ELENCO =======================
export async function vistaClienti(el) {
  el.innerHTML = `<div class="vuoto">Caricamento…</div>`;
  const admin = D.isAdmin();
  const [clienti, kycP, persone, kycC] = await Promise.all([D.listaClienti(), D.listaTuttiKycPersone(), D.listaTuttePersone(), D.listaTuttiKycClienti()]);
  const nPers = {}; persone.forEach(p => nPers[p.clienteId] = (nPers[p.clienteId] || 0) + 1);
  const kycPer = Object.fromEntries(kycC.map(k => [k.id, k]));
  const manca = Object.fromEntries(clienti.map(c => [c.id, campiMancanti(c, nPers[c.id] || 0, admin ? (kycPer[c.id] || {}) : null)]));
  const incompleti = clienti.filter(c => manca[c.id].length).length;
  const docPerCliente = {};
  for (const k of kycP) {
    const s = statoScadenza(k.scadenzaDocumento, 60);
    if (s === "scaduto" || s === "urgente") docPerCliente[k.clienteId] = Math.max(docPerCliente[k.clienteId] || 0, s === "scaduto" ? 2 : 1);
  }
  // Ordine dell'elenco: per codice (C001, C002…) o alfabetico per nome; la scelta resta memorizzata sul dispositivo.
  const perCodice = (a, b) => String(a.codice || "").localeCompare(String(b.codice || ""), "it", { numeric: true }) || perNome(a, b);
  const perNome = (a, b) => String(a.ragioneSociale || "").localeCompare(String(b.ragioneSociale || ""), "it", { sensitivity: "base" });
  let ordine = "codice";
  try { ordine = localStorage.getItem("clienti-ordine") === "nome" ? "nome" : "codice"; } catch (_) {}
  const nDaAggiornare = clienti.filter(haDaAggiornare).length;

  el.innerHTML = `
    <div class="testata">
      <div><h1>Clienti</h1><div class="tenue">${clienti.length} clienti · ${nDaAggiornare} con mandati da aggiornare · ${incompleti} con dati da completare</div></div>
      <div class="barra">
        <input type="search" id="cerca" placeholder="Cerca per nome o codice" aria-label="Cerca cliente">
        <select id="ordina" aria-label="Ordine dell'elenco">
          <option value="codice"${ordine === "codice" ? " selected" : ""}>Ordina per codice</option><option value="nome"${ordine === "nome" ? " selected" : ""}>Ordina per nome (A–Z)</option>
        </select>
        <select id="filtro" aria-label="Filtro">
          <option value="">Tutti</option><option value="incompleti">Dati da completare</option><option value="mandato">Mandato da aggiornare</option>
          ${D.isAdmin() ? '<option value="doc">Documenti in scadenza</option>' : ""}
          <option value="funzione">Con funzione societaria</option><option value="domiciliazione">Con domiciliazione</option><option value="intestazione">Con intestazione fiduciaria</option>
          <option value="pf">Persone fisiche</option><option value="soc">Società</option>
        </select>
        ${D.isAdmin() ? '<button class="btn" id="esporta-xls" title="Codice, ragione sociale e IDI dei clienti attivi e sospesi">⬇ Excel</button><button class="btn" id="esporta-csv" title="CSV per il programma delle cartelle: codice;nome;varianti;npa;paese — solo clienti attivi">⬇ CSV</button>' : ""}
        ${D.isAdmin() ? '<button class="btn" id="nuovo-pf">Nuova persona fisica</button><button class="btn primario" id="nuovo">Nuova società</button>' : ""}
      </div>
    </div>
    <table class="tabella"><thead><tr><th><button type="button" class="th-ordina" data-ordine="codice" title="Ordina per codice">Codice<span class="freccia"></span></button></th><th><button type="button" class="th-ordina" data-ordine="nome" title="Ordina per nome">Cliente<span class="freccia"></span></button></th><th>Responsabile</th><th>Servizi</th><th>Segnali</th><th id="col-manca" hidden>Da completare</th></tr></thead><tbody id="righe"></tbody></table>`;

  const disegna = () => {
    const q = normNome(el.querySelector("#cerca").value), f = el.querySelector("#filtro").value;
    // I clienti speciali (es. C000 Clienti occasionali) restano sempre in cima.
    clienti.sort((a, b) => (clienteSpeciale(b) ? 1 : 0) - (clienteSpeciale(a) ? 1 : 0) || (ordine === "nome" ? perNome(a, b) || perCodice(a, b) : perCodice(a, b)));
    el.querySelectorAll(".th-ordina").forEach(b => { const att = b.dataset.ordine === ordine; b.classList.toggle("attivo", att); b.querySelector(".freccia").textContent = att ? " ▲" : ""; b.setAttribute("aria-pressed", att); });
    const righe = clienti.filter(c => {
      if (q && !normNome(`${c.codice} ${c.ragioneSociale}`).includes(q)) return false;
      if (f === "incompleti") return manca[c.id].length > 0;
      if (f === "mandato") return haDaAggiornare(c);
      if (f === "doc") return !!docPerCliente[c.id];
      if (f === "funzione" || f === "domiciliazione" || f === "intestazione") return mandatiDi(c)[f].attivo;
      if (f === "pf") return c.forma === "Persona fisica";
      if (f === "soc") return c.forma !== "Persona fisica" && !clienteSpeciale(c);
      return true;
    });
    const vediManca = f === "incompleti";
    el.querySelector("#col-manca").hidden = !vediManca;
    el.querySelector("#righe").innerHTML = righe.length ? righe.map(c => {
      const nServ = Object.values(c.servizi || {}).filter(Boolean).length;
      const doc = docPerCliente[c.id] ? stato(docPerCliente[c.id] === 2 ? "scaduto" : "urgente", "Documento in scadenza") : "";
      return `<tr class="cliccabile" data-id="${e(c.id)}" tabindex="0"><td>${e(c.codice)}</td><td><strong>${e(c.ragioneSociale)}</strong><div class="tenue">${e([c.forma, c.localita].filter(Boolean).join(" · "))}</div></td>
        <td>${e(c.responsabile || "")}</td><td class="num">${nServ || ""}</td><td><div class="segnali">${segnaliMandati(c, true)}${doc}${!vediManca && manca[c.id].length ? stato("neutro", `${manca[c.id].length} dati da completare`) : ""}</div></td>
        ${vediManca ? `<td>${e(manca[c.id].join(", "))}</td>` : ""}</tr>`;
    }).join("") : `<tr><td colspan="6" class="vuoto">Nessun cliente trovato.</td></tr>`;
  };
  disegna();
  el.querySelector("#cerca").addEventListener("input", disegna);
  el.querySelector("#filtro").addEventListener("change", disegna);
  const impostaOrdine = (o) => {
    ordine = o === "nome" ? "nome" : "codice";
    el.querySelector("#ordina").value = ordine;
    try { localStorage.setItem("clienti-ordine", ordine); } catch (_) {}
    disegna();
  };
  el.querySelector("#ordina").addEventListener("change", ev => impostaOrdine(ev.target.value));
  el.querySelectorAll(".th-ordina").forEach(b => b.addEventListener("click", () => impostaOrdine(b.dataset.ordine)));
  const apri = (tr) => tr?.dataset.id && (location.hash = "#/clienti/" + encodeURIComponent(tr.dataset.id));
  el.querySelector("#righe").addEventListener("click", ev => apri(ev.target.closest("tr")));
  el.querySelector("#righe").addEventListener("keydown", ev => { if (ev.key === "Enter") apri(ev.target.closest("tr")); });
  const nuovo = async (pf) => {
    const max = clienti.map(c => +String(c.codice || "").replace(/\D/g, "") || 0).reduce((a, b) => Math.max(a, b), 0);
    const id = await D.salvaCliente({ codice: "C" + String(max + 1).padStart(3, "0"), ragioneSociale: pf ? "Cognome Nome" : "Nuovo cliente", stato: "Attivo",
      ...(pf ? { forma: "Persona fisica", servizi: { dichiarazione: true }, mandati: { contabilita: { attivo: true, stato: "Mancante" } }, df: {} } : { servizi: {}, mandati: {} }) });
    location.hash = "#/clienti/" + id + "/dati";
  };
  el.querySelector("#nuovo")?.addEventListener("click", () => nuovo(false));
  // Elenco per altri programmi (cartelle documenti, anagrafiche contabili): codice, ragione sociale, IDI; senza clienti cessati e interni
  const righeEsporta = () => clienti.filter(c => !clienteSpeciale(c) && c.stato !== "Cessato")
    .sort((a, b) => (a.codice || "").localeCompare(b.codice || "")).map(c => [c.codice || "", c.ragioneSociale || "", c.idi || ""]);
  const nomeFile = est => { const o = oggiISO(); return `Clienti_${o.slice(8, 10)}.${o.slice(5, 7)}.${o.slice(0, 4)}.${est}`; };
  el.querySelector("#esporta-xls")?.addEventListener("click", async () => {
    const XLSX = await caricaSheetJS();
    const ws = XLSX.utils.aoa_to_sheet([["Codice", "Ragione sociale", "IDI"], ...righeEsporta()]);
    ws["!cols"] = [{ wch: 8 }, { wch: 45 }, { wch: 18 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Clienti"); XLSX.writeFile(wb, nomeFile("xlsx"));
  });
  // CSV per il programma delle cartelle: codice;nome;varianti (separate da |);npa;paese — UTF-8 senza BOM, senza riga vuota finale
  el.querySelector("#esporta-csv")?.addEventListener("click", () => {
    // senza accenti e lettere speciali (Nicolò → Nicolo, Zürich → Zurich, Straße → Strasse), per i nomi delle cartelle
    const LETTERE = { ß: "ss", æ: "ae", Æ: "AE", œ: "oe", Œ: "OE", ø: "o", Ø: "O", đ: "d", Đ: "D", ł: "l", Ł: "L", "’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-" };
    const pulito = v => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[ßæÆœŒøØđĐłŁ’‘“”–—]/g, ch => LETTERE[ch])
      .replace(/[;|\r\n]+/g, " ").replace(/\s+/g, " ").trim();
    // solo i clienti attivi; NPA solo cifre (4 per CH e LI, 5 per IT, DE, FR); paese = sigla, vuoto se manca l'NPA
    const righe = clienti.filter(c => !clienteSpeciale(c) && (c.stato || "Attivo") === "Attivo").sort((a, b) => (a.codice || "").localeCompare(b.codice || "")).map(c => {
      const nome = pulito(c.ragioneSociale);
      const varianti = [...new Set([...(c.aliasNomi || []), c.nomePrecedente].map(pulito).filter(v => v && v.toLowerCase() !== nome.toLowerCase()))];
      const npa = String(c.npa || "").replace(/\D/g, "");
      return [pulito(c.codice), nome, varianti.join("|"), npa, npa ? siglaNazione(c.nazione) : ""];
    });
    const testo = [["codice", "nome", "varianti", "npa", "paese"], ...righe].map(r => r.join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([testo], { type: "text/csv;charset=utf-8" })); a.download = "clienti.csv"; a.click();
  });
  el.querySelector("#nuovo-pf")?.addEventListener("click", () => nuovo(true));
}

// ======================= SCHEDA =======================
const SCHEDE = [["persone", "Persone"], ["dati", "Dati società"], ["mandati", "Mandati"], ["servizi", "Servizi e scadenze"], ["compiti", "Compiti"], ["pratiche", "Pratiche"], ["ore", "Ore e diario"], ["note", "Note"]];

export async function vistaScheda(el, id) {
  const scheda = location.hash.split("/")[3] || "persone";
  const [c, kyc, persone, kycP, collegate, tuttiClienti] = await Promise.all([D.leggiCliente(id), D.leggiKycCliente(id), D.listaPersone(id), D.listaKycPersone(id),
    D.listaPersoneCollegate(id).catch(() => []), D.listaClienti().catch(() => [])]);
  const cliPer = Object.fromEntries(tuttiClienti.map(x => [x.id, x]));
  if (!c) { el.innerHTML = `<div class="pannello">Cliente non trovato. <a href="#/clienti">Torna all'elenco</a></div>`; return; }
  const kycPer = Object.fromEntries(kycP.map(k => [k.id, k]));
  const docScad = kycP.map(k => ({ k, s: statoScadenza(k.scadenzaDocumento, 60) })).filter(x => x.s === "scaduto" || x.s === "urgente");
  const principale = persone.find(p => p.principale) || persone[0];
  const mancanti = campiMancanti(c, persone.length, D.isAdmin() ? (kyc || {}) : null);

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center"><a href="#/clienti" class="tenue">← Clienti</a>
      ${D.isAdmin() ? '<button type="button" class="btn piccolo" id="elimina-cli">Elimina cliente</button>' : ""}</div>
    <section class="riepilogo" style="margin-top:10px">
      <div class="titolo">
        <div><div class="tenue">${e(c.codice)}</div><h1>${e(c.ragioneSociale)}</h1></div>
        <div class="segnali">${segnaliMandati(c)}
          ${docScad.map(x => stato(x.s, "Documento " + (x.s === "scaduto" ? "scaduto" : "in scadenza"))).join("")}
          ${kyc?.prossimaRevisione ? statoData(kyc.prossimaRevisione, "Revisione KYC", 30) : ""}
          ${c.revisione || c.servizi?.revisione ? stato("info", "Revisione") : ""}</div>
      </div>
      <div class="fatti">
        <div><span>${c.forma === "Persona fisica" ? "Tipo" : "Forma"}</span>${e(c.forma || "–")}</div>
        <div><span>Responsabile</span>${e(c.responsabile || "–")}</div>
        <div><span>Contatto</span>${principale ? e(`${principale.nome || ""} ${principale.cognome || ""}`.trim()) : "–"}</div>
        ${c.forma === "Persona fisica" ? `<div><span>Nato/a il</span>${e(fmtData(c.df?.nascita) || "–")}</div><div><span>Stato civile</span>${e(c.df?.statoCivile || "–")}</div>`
          : `<div><span>Chiusura esercizio</span>${e(c.chiusuraEsercizio || "–")}</div>`}
        ${D.isAdmin() && budgetTotale(mandatiDi(c)) ? `<div><span>Onorari annui</span>CHF ${fmtNum(budgetTotale(mandatiDi(c)))}</div>` : ""}
      </div>
      ${c.cartella ? `<div style="font-size:14px">📁 <span class="percorso" title="Cartella dei documenti sul server">${e(c.cartella)}</span> <button type="button" class="btn piccolo" id="copia-cartella">Copia percorso</button></div>` : ""}
      ${collegate.length ? `<div style="font-size:14px">🔗 Collegato a ${collegate.map(x => `<a href="#/clienti/${encodeURIComponent(x.clienteId)}/persone">${e(cliPer[x.clienteId]?.ragioneSociale || "società")}</a>${x.ruolo ? ` <span class="tenue">(${e(x.ruolo)})</span>` : ""}`).join(", ")}</div>` : ""}
      ${mancanti.length ? `<div class="tenue" style="font-size:13px">${stato("neutro", "Da completare")} ${e(mancanti.join(" · "))}</div>` : ""}
    </section>
    <div class="schede" role="tablist">${SCHEDE.map(([k, n]) => `<button role="tab" aria-selected="${k === scheda}" data-k="${k}">${e(k === "dati" && c.forma === "Persona fisica" ? "Dati personali e DF" : n)}${k === "persone" ? ` (${persone.length})` : ""}</button>`).join("")}</div>
    <div id="pannello"></div>`;
  el.querySelectorAll(".schede button").forEach(b => b.addEventListener("click", () => { location.hash = `#/clienti/${encodeURIComponent(id)}/${b.dataset.k}`; }));

  const p = el.querySelector("#pannello");
  const ricarica = () => vistaScheda(el, id);
  el.querySelector("#copia-cartella")?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(c.cartella); avviso("Percorso copiato: incollalo in Esplora file (Windows) o nel Finder (Mac: Vai → Vai alla cartella)"); }
    catch { avviso("Copia non riuscita: seleziona il percorso e copialo a mano"); }
  });
  el.querySelector("#elimina-cli")?.addEventListener("click", async () => {
    // Si elimina solo un cliente vuoto: con ore, compiti o persone collegate si rischierebbe di perdere dati
    const [reg, comp] = await Promise.all([D.listaRegistrazioni(id), D.listaCompiti(id)]);
    if (reg.length || comp.length || persone.length) {
      avviso(`Non si può eliminare: ha ${[reg.length && reg.length + " registrazioni", comp.length && comp.length + " compiti", persone.length && persone.length + " persone"].filter(Boolean).join(", ")}. Puoi metterlo in stato Cessato.`);
      return;
    }
    if (!confirm(`Eliminare definitivamente ${c.codice} · ${c.ragioneSociale}?`)) return;
    await D.eliminaCliente(id); avviso("Cliente eliminato"); location.hash = "#/clienti";
  });
  if (scheda === "persone") return schedaPersone(p, c, persone, kycPer, ricarica, cliPer, tuttiClienti);
  if (scheda === "dati") return schedaDati(p, c, kyc, ricarica);
  if (scheda === "mandati") return schedaMandati(p, c, ricarica, kyc);
  if (scheda === "servizi") return await schedaServizi(p, c, ricarica, persone, cliPer);
  if (scheda === "compiti") return schedaCompiti(p, c);
  if (scheda === "pratiche") return await schedaPratiche(p, c);
  if (scheda === "ore") return schedaOre(p, c);
  if (scheda === "note") return schedaNote(p, c, ricarica);
}

// ---------- Persone ----------
function schedaPersone(p, c, persone, kycPer, ricarica, cliPer = {}, tuttiClienti = []) {
  const admin = D.isAdmin();
  persone.sort((a, b) => (b.principale ? 1 : 0) - (a.principale ? 1 : 0) || (a.cognome || "").localeCompare(b.cognome || ""));
  p.innerHTML = `<div class="pannello">
    <div class="testata" style="margin-bottom:12px"><h2 style="font-size:16px">Persone e contatti</h2><button class="btn" id="nuova">Aggiungi persona</button></div>
    <div class="elenco-persone">${persone.length ? persone.map(x => {
      const k = kycPer[x.id];
      return `<div class="persona"><div class="testa"><div><strong>${e(`${x.nome || ""} ${x.cognome || ""}`.trim() || "Senza nome")}</strong> <span class="tenue">· ${e(x.ruolo || "")}</span></div>
        <div class="segnali">${x.clientePF && cliPer[x.clientePF] ? `<a class="stato info" href="#/clienti/${encodeURIComponent(x.clientePF)}/dati" title="Cliente persona fisica per la dichiarazione fiscale privata">DF privata · ${e(cliPer[x.clientePF].codice)}</a>` : ""}${x.principale ? stato("info", "Contatto principale") : ""}${admin && k?.scadenzaDocumento ? statoData(k.scadenzaDocumento, (k.tipoDocumento || "Documento") + " scade", 60) : ""}
        <button class="btn piccolo" data-mod="${e(x.id)}">Modifica</button></div></div>
        <div class="tenue">${[x.email && `✉ ${e(x.email)}`, x.telefono && `☎ ${e(x.telefono)}`, x.canale && `Preferisce: ${e(x.canale)}`, x.lingua && e(x.lingua), x.firma && `Firma: ${e(x.firma)}`].filter(Boolean).join(" · ")}</div></div>`;
    }).join("") : `<div class="vuoto">Nessuna persona inserita.</div>`}</div></div>`;
  const pf = tuttiClienti.filter(y => y.forma === "Persona fisica" && y.id !== c.id).sort((a, b) => (a.ragioneSociale || "").localeCompare(b.ragioneSociale || ""));
  p.querySelector("#nuova").addEventListener("click", () => cassettoPersona({ clienteId: c.id }, null, ricarica, pf, tuttiClienti));
  p.querySelectorAll("[data-mod]").forEach(b => b.addEventListener("click", () => {
    const x = persone.find(y => y.id === b.dataset.mod); cassettoPersona(x, kycPer[x.id] || {}, ricarica, pf, tuttiClienti);
  }));
}

function cassettoPersona(x, k, ricarica, pf = [], tuttiClienti = []) {
  const nomePF = id => { const y = pf.find(z => z.id === id); return y ? `${y.codice} · ${y.ragioneSociale}` : ""; };
  const admin = D.isAdmin();
  const velo = document.createElement("div"); velo.className = "velo";
  const box = document.createElement("aside"); box.className = "cassetto"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Persona");
  box.innerHTML = `<form><h2 style="font-size:18px;margin-bottom:14px">${x.id ? "Modifica persona" : "Nuova persona"}</h2>
    <div class="griglia">
      ${campo("cognome", "Cognome", x.cognome)}${campo("nome", "Nome", x.nome)}
      ${campo("ruolo", "Ruolo", x.ruolo, "select", RUOLI_PERSONA)}${campo("firma", "Diritto di firma", x.firma, "select", ["Individuale", "Collettiva a due", "Nessuno"])}
      ${campo("email", "Email", x.email, "email")}${campo("telefono", "Telefono", x.telefono, "tel")}
      ${campo("canale", "Canale preferito", x.canale, "select", ["Email", "Telefono", "WhatsApp", "Posta"])}${campo("lingua", "Lingua", x.lingua, "select", ["Italiano", "Tedesco", "Francese", "Inglese"])}
      ${campo("principale", "Contatto principale", x.principale, "checkbox", [], true)}
      <div class="largo sezione-df"><label for="f_pf">Dichiarazione fiscale privata: cliente persona fisica</label>
        <div style="display:flex;gap:8px"><input id="f_pf" list="lista-pf" autocomplete="off" placeholder="Vuoto = non facciamo la sua dichiarazione" value="${e(nomePF(x.clientePF))}" style="flex:1">
        ${D.isAdmin() ? '<button type="button" class="btn" id="crea-pf" title="Crea il cliente persona fisica con il nome e l\'email di questa persona">+ Crea cliente PF</button>' : ""}</div>
        <datalist id="lista-pf">${pf.map(y => `<option value="${e(`${y.codice} · ${y.ragioneSociale}`)}"></option>`).join("")}</datalist>
        <div class="tenue" style="font-size:12px;margin-top:4px">Se allo studio fa anche la dichiarazione fiscale personale, collegala al suo cliente persona fisica: la società la vede nei Servizi.</div></div>
      ${campo("note", "Note", x.note, "textarea", [], true)}
    </div>
    ${admin ? `<div class="sezione riservato"><h3>Identificazione (KYC)</h3><div class="griglia">
      ${campo("k.nazionalita", "Nazionalità", k?.nazionalita)}${campo("k.domicilio", "Paese di domicilio", k?.domicilio)}
      ${campo("k.tipoDocumento", "Tipo documento", k?.tipoDocumento, "select", ["Passaporto", "Carta d'identità", "Permesso B", "Permesso C", "Permesso G", "Permesso L", "Altro"])}
      ${campo("k.scadenzaDocumento", "Scadenza documento", k?.scadenzaDocumento, "date")}
      ${campo("k.copiaArchivio", "Copia del documento in archivio", k?.copiaArchivio, "checkbox", [], true)}
      <p class="tenue largo" style="margin:0;font-size:12px">Il numero del documento non si registra qui: resta solo nella copia in archivio.</p></div></div>` : ""}
    <div class="azioni">${x.id ? '<button type="button" class="btn" id="elimina" style="margin-right:auto">Elimina</button>' : ""}<button type="button" class="btn" id="annulla">Annulla</button><button class="btn primario">Salva</button></div></form>`;
  document.body.append(velo, box);
  const chiudi = () => { velo.remove(); box.remove(); };
  velo.addEventListener("click", chiudi); box.querySelector("#annulla").addEventListener("click", chiudi);
  box.querySelector("#elimina")?.addEventListener("click", async () => {
    if (!confirm("Eliminare questa persona?")) return;
    await D.eliminaPersona(x.id); chiudi(); avviso("Persona eliminata"); ricarica();
  });
  box.querySelector("form").addEventListener("submit", async ev => {
    ev.preventDefault();
    if (bloccaDate(ev.target)) return;
    const { k: kd, ...dati } = leggiForm(ev.target);
    const testoPF = box.querySelector("#f_pf").value.trim();
    const sceltoPF = testoPF ? pf.find(y => `${y.codice} · ${y.ragioneSociale}` === testoPF || normNome(y.ragioneSociale) === normNome(testoPF)) : null;
    if (testoPF && !sceltoPF) { box.querySelector("#f_pf").focus(); avviso("Scegli il cliente persona fisica dall'elenco o usa + Crea cliente PF"); return; }
    dati.clientePF = sceltoPF?.id || null;
    const id = await D.salvaPersona({ ...x, ...dati });
    if (admin && kd) await D.salvaKycPersona(id, { ...kd, clienteId: x.clienteId });
    chiudi(); avviso("Persona salvata"); ricarica();
  });
  box.querySelector("#crea-pf")?.addEventListener("click", async () => {
    const f = box.querySelector("form"), cog = f.cognome.value.trim(), nom = f.nome.value.trim();
    if (!cog) { f.cognome.focus(); avviso("Scrivi prima il cognome"); return; }
    const rs = `${cog} ${nom}`.trim();
    const esiste = pf.find(y => normNome(y.ragioneSociale) === normNome(rs));
    if (esiste) { box.querySelector("#f_pf").value = `${esiste.codice} · ${esiste.ragioneSociale}`; avviso("Esiste già: collegato"); return; }
    const max = tuttiClienti.reduce((m, y) => Math.max(m, /^C\d+$/.test(y.codice || "") ? +y.codice.slice(1) : 0), 0);
    const codice = "C" + String(max + 1).padStart(3, "0");
    const nuovo = { codice, ragioneSociale: rs, forma: "Persona fisica", stato: "Attivo", emailGenerale: f.email.value.trim(), servizi: { dichiarazione: true }, mandati: {}, df: {} };
    const idPF = await D.salvaCliente(nuovo);
    pf.push({ id: idPF, ...nuovo }); tuttiClienti.push({ id: idPF, ...nuovo });
    box.querySelector("#lista-pf").insertAdjacentHTML("beforeend", `<option value="${e(`${codice} · ${rs}`)}"></option>`);
    box.querySelector("#f_pf").value = `${codice} · ${rs}`;
    avviso(`Creato ${codice} · ${rs} (dichiarazione fiscale): salva la persona per collegarlo`);
  });
  box.querySelector("input,select")?.focus();
}

// ---------- Dati e mandato ----------
// Indirizzo con nazione (Svizzera se non indicata): NPA/Cantone o CAP/Provincia secondo la nazione
function campiIndirizzo(c) {
  const naz = c.nazione || "Svizzera", f = formatoIndirizzo(naz);
  return `${campo("nazione", "Nazione", naz, "select", NAZIONI)}${campo("indirizzo", "Indirizzo", c.indirizzo)}${campo("npa", f.npa, c.npa)}${campo("localita", "Località", c.localita)}${campo("cantone", f.regione, c.cantone)}`;
}
function collegaNazione(form) {
  const sel = form.querySelector('[name="nazione"]'); if (!sel) return;
  const agg = () => { const f = formatoIndirizzo(sel.value); const l1 = form.querySelector('label[for="f_npa"]'), l2 = form.querySelector('label[for="f_cantone"]'); if (l1) l1.textContent = f.npa; if (l2) l2.textContent = f.regione; };
  sel.addEventListener("change", agg); agg();
}
/** Controllo del codice postale prima di salvare: true = fermati. */
function bloccaIndirizzo(form) {
  const err = erroreCodicePostale(form.querySelector('[name="nazione"]')?.value, form.querySelector('[name="npa"]')?.value);
  if (err) { avviso(err); form.querySelector('[name="npa"]').focus(); return true; }
  return false;
}

function schedaDati(p, c, kyc, ricarica) {
  if (c.forma === "Persona fisica") return schedaDatiPF(p, c, kyc, ricarica);
  const admin = D.isAdmin();
  p.innerHTML = `<form class="pannello"><fieldset ${admin ? "" : "disabled"} style="border:0;padding:0;margin:0">
    <h3 style="font-size:14px;margin-bottom:10px">Società</h3>
    <div class="griglia">
      ${campo("codice", "Codice cliente", c.codice)}${campo("ragioneSociale", "Ragione sociale", c.ragioneSociale)}
      ${campo("forma", "Forma giuridica", c.forma, "select", FORME)}${campo("idi", "IDI", c.idi)}
      ${campo("responsabile", "Responsabile interno", c.responsabile)}${campo("sostituto", "Sostituto", c.sostituto)}
      ${campo("stato", "Stato", c.stato, "select", ["Attivo", "Sospeso", "Cessato"])}${campo("chiusuraEsercizio", "Chiusura esercizio (gg.mm)", c.chiusuraEsercizio)}
      ${campiIndirizzo(c)}
      ${campo("emailGenerale", "Email generale", c.emailGenerale, "email")}${campo("lingua", "Lingua corrispondenza", c.lingua, "select", ["Italiano", "Tedesco", "Francese", "Inglese"])}
    </div>
    <div class="sezione"><h3>Archivio e fatturazione</h3><div class="griglia">
      ${campo("cartella", "Cartella dei documenti sul server (es. \\\\SERVER\\Clienti\\C005 Base Camp Europe)", c.cartella, "text", [], true)}
      ${campo("ivaFattura", "IVA in fattura", c.ivaFattura || "8.1%", "select", OPZIONI_IVA)}
    </div></div>
    </fieldset>
    ${admin ? `<div class="sezione riservato"><h3>KYC e rischio</h3><div class="griglia">
      ${campo("kyc.stato", "Stato KYC", kyc?.stato, "select", ["Completo", "Da completare", "Da aggiornare"])}${campo("kyc.rischio", "Rischio", kyc?.rischio, "select", ["Basso", "Medio", "Elevato"])}
      ${campo("kyc.ultimaVerifica", "Ultima verifica", kyc?.ultimaVerifica, "date")}${campo("kyc.prossimaRevisione", "Prossima revisione", kyc?.prossimaRevisione, "date")}
    </div></div><div class="azioni"><button class="btn primario">Salva</button></div>` : `<p class="tenue" style="margin-top:14px">Solo gli amministratori possono modificare questi dati.</p>`}
  </form>`;
  collegaNazione(p.querySelector("form"));
  if (!admin) return;
  p.querySelector("form").addEventListener("submit", async ev => {
    ev.preventDefault();
    if (bloccaDate(ev.target) || bloccaIndirizzo(ev.target)) return;
    const { kyc: k, ...dati } = leggiForm(ev.target);
    await D.salvaCliente({ ...c, ...dati });
    await D.salvaKycCliente(c.id, k);
    avviso("Dati salvati"); ricarica();
  });
}

// ---------- Persona fisica: dati personali e base per la dichiarazione ----------
function rigaFiglio(i, f = {}) {
  return `<div class="griglia riga-figlio" data-i="${i}">${campo(`df.figli.${i}.nome`, "Nome del figlio/a", f.nome)}${campo(`df.figli.${i}.nascita`, "Data di nascita", f.nascita, "date")}
    ${campo(`df.figli.${i}.situazione`, "Situazione", f.situazione, "select", ["A carico, a scuola", "In formazione / apprendistato", "Agli studi", "Non più a carico"])}</div>`;
}
function schedaDatiPF(p, c, kyc, ricarica) {
  const admin = D.isAdmin(), df = c.df || {}, figli = df.figli || [];
  const coniugato = ["Coniugato/a", "Unione domestica registrata"].includes(df.statoCivile);
  p.innerHTML = `<form class="pannello"><fieldset ${admin ? "" : "disabled"} style="border:0;padding:0;margin:0">
    <h3 style="font-size:14px;margin-bottom:10px">Persona</h3>
    <div class="griglia">
      ${campo("codice", "Codice cliente", c.codice)}${campo("ragioneSociale", "Cognome e nome", c.ragioneSociale)}
      ${campo("forma", "Tipo", c.forma, "select", FORME)}${campo("df.nascita", "Data di nascita", df.nascita, "date")}
      ${campo("df.statoCivile", "Stato civile", df.statoCivile, "select", STATI_CIVILI)}${campo("df.attivita", "Attività", df.attivita, "select", ATTIVITA_PF)}
      ${campo("df.tassazione", "Tassazione", df.tassazione, "select", TASSAZIONE_PF)}${campo("df.comune", "Comune di domicilio fiscale", df.comune)}
      ${campiIndirizzo(c)}
      ${campo("emailGenerale", "Email", c.emailGenerale, "email")}${campo("lingua", "Lingua corrispondenza", c.lingua, "select", ["Italiano", "Tedesco", "Francese", "Inglese"])}
      ${campo("responsabile", "Responsabile interno", c.responsabile)}${campo("stato", "Stato", c.stato, "select", ["Attivo", "Sospeso", "Cessato"])}
    </div>
    <div class="sezione" id="box-coniuge"${coniugato ? "" : " hidden"}><h3>Coniuge / partner</h3><div class="griglia">
      ${campo("df.coniuge.nome", "Cognome e nome", df.coniuge?.nome)}${campo("df.coniuge.nascita", "Data di nascita", df.coniuge?.nascita, "date")}
      ${campo("df.coniuge.attivita", "Attività", df.coniuge?.attivita, "select", ATTIVITA_PF)}
    </div></div>
    <div class="sezione"><h3>Figli</h3><div id="figli">${figli.map((f, i) => rigaFiglio(i, f)).join("")}</div>
      ${admin ? '<button type="button" class="btn piccolo" id="add-figlio">+ Aggiungi figlio/a</button>' : ""}${!figli.length ? '<p class="tenue" style="font-size:13px">Nessun figlio inserito.</p>' : ""}</div>
    <div class="sezione"><h3>Documenti da raccogliere ogni anno per la dichiarazione</h3>
      <p class="tenue" style="font-size:13px;margin:0 0 8px">Spunta quelli che riguardano questo cliente: nello Scadenziario, per ogni dichiarazione, si segneranno man mano quelli ricevuti.</p>
      <div class="servizi">${DOCUMENTI_DF.map(([k, n]) => `<label><input type="checkbox" name="df.documenti.${k}"${df.documenti?.[k] ? " checked" : ""}> ${e(n)}</label>`).join("")}</div></div>
    <div class="sezione"><h3>Note per la dichiarazione</h3>${campo("df.note", "Particolarità (es. immobile in Italia, deduzioni ricorrenti, proroga abituale)", df.note, "textarea", [], true)}</div>
    <div class="sezione"><h3>Archivio e fatturazione</h3><div class="griglia">${campo("cartella", "Cartella dei documenti sul server (es. \\\\SERVER\\Clienti\\C005 Base Camp Europe)", c.cartella, "text", [], true)}${campo("ivaFattura", "IVA in fattura", c.ivaFattura || "8.1%", "select", OPZIONI_IVA)}</div></div>
    </fieldset>
    ${admin ? `<div class="sezione riservato"><h3>KYC e rischio</h3><div class="griglia">
      ${campo("kyc.stato", "Stato KYC", kyc?.stato, "select", ["Completo", "Da completare", "Da aggiornare"])}${campo("kyc.rischio", "Rischio", kyc?.rischio, "select", ["Basso", "Medio", "Elevato"])}
      ${campo("kyc.ultimaVerifica", "Ultima verifica", kyc?.ultimaVerifica, "date")}${campo("kyc.prossimaRevisione", "Prossima revisione", kyc?.prossimaRevisione, "date")}
    </div></div><div class="azioni"><button class="btn primario">Salva</button></div>` : `<p class="tenue" style="margin-top:14px">Solo gli amministratori possono modificare questi dati.</p>`}
  </form>`;
  collegaNazione(p.querySelector("form"));
  if (!admin) return;
  const form = p.querySelector("form");
  form["df.statoCivile"].addEventListener("change", ev => { p.querySelector("#box-coniuge").hidden = !["Coniugato/a", "Unione domestica registrata"].includes(ev.target.value); });
  p.querySelector("#add-figlio").addEventListener("click", () => {
    const box = p.querySelector("#figli"); box.insertAdjacentHTML("beforeend", rigaFiglio(box.children.length)); box.lastElementChild.querySelector("input").focus();
  });
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    if (bloccaDate(form) || bloccaIndirizzo(form)) return;
    const { kyc: k, df, ...dati } = leggiForm(form);
    df.figli = Object.values(df.figli || {}).filter(f => f.nome);
    if (!["Coniugato/a", "Unione domestica registrata"].includes(df.statoCivile)) df.coniuge = null;
    await D.salvaCliente({ ...c, ...dati, df: { ...(c.df || {}), ...df } });
    await D.salvaKycCliente(c.id, k);
    avviso("Dati salvati"); ricarica();
  });
}

// ---------- Mandati ----------
function rigaFunzione(i, f = {}) {
  return `<div class="griglia riga-funzione" data-i="${i}">
    ${campo(`mandati.funzione.funzioni.${i}.ruolo`, "Ruolo", f.ruolo, "select", RUOLI_FUNZIONE)}
    ${campo(`mandati.funzione.funzioni.${i}.persona`, "Persona dello studio", f.persona)}
    ${campo(`mandati.funzione.funzioni.${i}.firma`, "Diritto di firma", f.firma, "select", ["Individuale", "Collettiva a due", "Nessuno"])}
    ${campo(`mandati.funzione.funzioni.${i}.inizio`, "Dal", f.inizio, "date")}</div>`;
}

function schedaMandati(p, c, ricarica, kyc) {
  const admin = D.isAdmin(), mm = mandatiDi(c);
  const comuni = (k) => `
      ${k === "stipendi" ? "" : `${campo(`mandati.${k}.stato`, "Stato del mandato firmato", mm[k].stato, "select", STATI_MANDATO)}
      ${campo(`mandati.${k}.dataFirma`, "Data firma", mm[k].dataFirma, "date")}
      ${campo(`mandati.${k}.aggiornareEntro`, "Aggiornare entro", mm[k].aggiornareEntro, "date")}`}
      ${admin ? campo(`mandati.${k}.budget`, "Onorario annuo CHF (prezzo del mandato)", mm[k].budget, "number") + (senzaOre(k) ? `<div class="tenue" style="font-size:13px;align-self:center">Compenso fisso, senza ore previste. Le ore lavorate si fatturano come extra.</div>` : `<div class="ore-prev" data-k="${k}"></div>`) : ""}
      ${k !== "contabilita" && k !== "dichiarazione" ? campo(`mandati.${k}.fatturazione`, "Fatturazione", mm[k].fatturazione || freqMandato(k, {}), "select", FREQ_FATTURAZIONE) : ""}`;
  const specifici = {
    contabilita: `${admin ? campo("mandati.contabilita.tariffa", "Tariffa concordata con il cliente CHF/h (vuoto = tariffa di chi lavora)", mm.contabilita.tariffa, "number") : ""}
      ${campo("mandati.contabilita.fatturazione", "Fatturazione", mm.contabilita.fatturazione || "Trimestrale", "select", FREQ_FATTURAZIONE)}`,
    funzione: "",
    dichiarazione: `<p class="tenue largo" style="margin:0 0 6px;font-size:13px">Dichiarazione fiscale (DF) della persona fisica, con il suo onorario. Si fattura una volta all'anno, quando la dichiarazione è segnata Fatto nello Scadenziario.</p>`,
    stipendi: `<p class="tenue largo" style="margin:0 0 6px;font-size:13px">Stesso mandato firmato della contabilità (stato e date si aggiornano lì). Qui solo l'onorario degli stipendi, tenuto separato nei ricavi e nel budget. Le ore segnate con "Stipendi" vanno qui.</p>`,
    domiciliazione: `${campo("mandati.domiciliazione.tipo", "Tipo", mm.domiciliazione.tipo, "select", TIPI_DOMICILIO)}${campo("mandati.domiciliazione.dal", "Dal", mm.domiciliazione.dal, "date")}`,
    intestazione: `${campo("mandati.intestazione.tipoTitoli", "Titoli intestati", mm.intestazione.tipoTitoli, "select", TIPI_TITOLI)}
      ${campo("mandati.intestazione.numero", "Numero di azioni / quote", mm.intestazione.numero, "number")}
      ${campo("mandati.intestazione.valoreNominale", "Valore nominale unitario CHF", mm.intestazione.valoreNominale, "number")}
      ${campo("mandati.intestazione.percentuale", "Quota del capitale %", mm.intestazione.percentuale, "number")}
      ${campo("mandati.intestazione.intestatario", "Intestate a (persona o società dello studio)", mm.intestazione.intestatario)}
      ${campo("mandati.intestazione.dal", "Intestate dal", mm.intestazione.dal, "date")}
      ${campo("mandati.intestazione.contratto", "Contratto fiduciario", mm.intestazione.contratto, "select", ["Firmato", "Da firmare", "Da aggiornare"])}
      ${campo("mandati.intestazione.iscrizione", "Libro azioni / Registro di commercio", mm.intestazione.iscrizione, "select", ISCRIZIONE_TITOLI)}
      ${admin ? `<div class="largo riservato-campo">${campo("kyc.intestazione.fiduciante", "Fiduciante: per conto di chi sono detenute (visibile solo agli amministratori)", kyc?.intestazione?.fiduciante, "text", [], true)}</div>` : ""}`
  };
  const funzioni = mm.funzione.funzioni.length ? mm.funzione.funzioni : [{}];
  p.innerHTML = `<form class="pannello"><fieldset ${admin ? "" : "disabled"} style="border:0;padding:0;margin:0">
    <p class="tenue" style="margin:0 0 14px">Ogni mandato ha il suo stato, le sue date e il suo budget. Attiva solo quelli che lo studio svolge per questo cliente.</p>
    <div class="mandati">${TIPI_MANDATO.filter(([k]) => k !== "dichiarazione" || c.forma === "Persona fisica" || mm[k].attivo).map(([k, n]) => {
      const st = statoMandato(mm[k]);
      return `<section class="mandato${mm[k].attivo ? "" : " spento"}" data-k="${k}">
        <div class="testa"><label class="interruttore"><input type="checkbox" name="mandati.${k}.attivo"${mm[k].attivo ? " checked" : ""}> <strong>${e(n)}</strong></label>
          ${st ? stato(st, st === "ok" ? "Firmato e aggiornato" : mm[k].stato === "Mancante" ? "Mandato mancante" : "Da aggiornare") : '<span class="tenue">Non attivo</span>'}</div>
        <div class="corpo">
          ${k === "funzione" ? `<div id="funzioni">${funzioni.map((f, i) => rigaFunzione(i, f)).join("")}</div>${admin ? '<button type="button" class="btn piccolo" id="aggiungi-funzione" style="margin:8px 0 12px">+ Aggiungi funzione</button>' : ""}` : ""}
          <div class="griglia">${specifici[k]}${comuni(k)}${campo(`mandati.${k}.note`, "Note", mm[k].note, "text", [], true)}</div>
        </div></section>`;
    }).join("")}</div></fieldset>
    ${admin ? `<div class="fatti" style="margin-top:14px"><div><span>Onorari annui totali</span><strong>CHF ${fmtNum(budgetTotale(mm))}</strong></div></div>
      <div class="azioni"><button class="btn primario">Salva</button></div>` : '<p class="tenue" style="margin-top:14px">Solo gli amministratori possono modificare i mandati.</p>'}
  </form>`;
  if (!admin) return;
  const form = p.querySelector("form");
  // Ore previste: onorario ÷ tariffa concordata (o CHF 150), aggiornate mentre si scrive
  const orePrev = () => form.querySelectorAll(".ore-prev").forEach(box => {
    const on = Number(form[`mandati.${box.dataset.k}.budget`]?.value), t = Number(form["mandati.contabilita.tariffa"]?.value) || TARIFFA_BASE;
    box.innerHTML = on > 0 ? `<span class="tenue">Ore previste</span><strong>${fmtDurata(minutiPrevisti(on, t))}</strong><span class="tenue">all'anno (CHF ${fmtNum(on, 0)} ÷ ${fmtNum(t, 0)}/h)</span>` : "";
  });
  form.addEventListener("input", orePrev); orePrev();
  form.querySelectorAll(".interruttore input").forEach(cb => cb.addEventListener("change", () => cb.closest(".mandato").classList.toggle("spento", !cb.checked)));
  p.querySelector("#aggiungi-funzione")?.addEventListener("click", () => {
    const box = p.querySelector("#funzioni");
    box.insertAdjacentHTML("beforeend", rigaFunzione(box.querySelectorAll(".riga-funzione").length));
  });
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    if (bloccaDate(form)) return;
    const { mandati, kyc: k } = leggiForm(form);
    mandati.funzione.funzioni = Object.values(mandati.funzione.funzioni || {}).filter(f => f.ruolo || f.persona);
    await D.salvaCliente({ ...c, mandati });
    if (k?.intestazione) await D.salvaKycCliente(c.id, { ...(kyc || {}), intestazione: k.intestazione });
    avviso("Mandati salvati"); ricarica();
  });
}

// ---------- Servizi ----------
async function schedaServizi(p, c, ricarica, persone = [], cliPer = {}) {
  const s = c.servizi || {};
  const puo = true; // tutti gli utenti attivi: lo fa direttamente il responsabile del mandato
  const prossime = await prossimeDelCliente(c).catch(() => []);
  // Dichiarazioni fiscali private delle persone della società (collegate al loro cliente persona fisica)
  const conDF = persone.filter(x => x.clientePF && cliPer[x.clientePF]);
  const dfProssime = await Promise.all(conDF.map(x => prossimeDelCliente(cliPer[x.clientePF]).then(l => l.find(o => o.servizio === "dichiarazione" || /dichiarazione/i.test(o.etichetta))).catch(() => null)));
  const agg = c.serviziAggiornati;
  p.innerHTML = `<form class="pannello"><fieldset ${puo ? "" : "disabled"} style="border:0;padding:0;margin:0">
    <h3 style="font-size:14px;margin-bottom:10px">Servizi svolti dallo studio</h3>
    <div class="servizi">${SERVIZI.map(([k, n]) => `<label><input type="checkbox" name="servizi.${k}" ${s[k] || (k === "revisione" && c.revisione) ? "checked" : ""}> ${e(n)}</label>`).join("")}</div>
    <div class="sezione"><h3>Dati per il calcolo delle scadenze</h3><div class="griglia">
      ${campo("contabilitaPeriodicita", "Contabilità registrata", c.contabilitaPeriodicita || "Mensile", "select", ["Mensile", "Trimestrale"])}
      ${campo("iva.regime", "Regime IVA", c.iva?.regime, "select", ["Non assoggettato", "Effettivo", "Aliquote saldo", "Aliquote forfetarie"])}
      ${campo("iva.periodicita", "Periodicità IVA", c.iva?.periodicita, "select", ["Trimestrale", "Semestrale", "Mensile", "Annuale"])}
      ${campo("giornoPaga", "Giorno di paga stipendi (1–31)", c.giornoPaga, "number")}
      ${campo("dipendenti", "N. dipendenti", c.dipendenti, "number")}${campo("cassaAvs", "Cassa AVS", c.cassaAvs)}
      ${campo("lainf", "Assicuratore LAINF", c.lainf)}${campo("lpp", "Istituto LPP", c.lpp)}
    </div></div></fieldset>
    ${puo ? `<div class="azioni">${agg ? `<span class="tenue" style="font-size:13px;margin-right:auto">Ultima modifica: ${e(agg.da || "")} il ${e(fmtData((agg.il || "").slice(0, 10)))}</span>` : ""}<button class="btn primario">Salva</button></div>` : ""}</form>
    <div class="pannello" style="margin-top:14px"><h3 style="font-size:14px;margin-bottom:10px">Prossime scadenze</h3>
      ${prossime.length ? `<ul class="prossime-s">${prossime.map(o => { const g = urgenzaScadenza(o); return `<li><span class="d">${e(fmtData(o.data))}</span><span style="flex:1">${e(o.etichetta)}</span>${g ? stato(g === "preavviso" ? "info" : g, g === "scaduto" ? "Scaduta" : g === "urgente" ? "Entro 5 giorni" : "Preavviso") : ""}${o.stato !== "Da fare" ? stato("neutro", o.stato) : ""}</li>`; }).join("")}</ul>`
        : '<p class="tenue">Nessuna scadenza aperta. Spunta i servizi qui sopra per generarle.</p>'}
      <div class="azioni"><a class="btn" href="#/scadenziario/${encodeURIComponent(c.id)}">Apri nello Scadenziario</a></div></div>
    ${c.forma !== "Persona fisica" ? `<div class="pannello" style="margin-top:14px"><h3 style="font-size:14px;margin-bottom:10px">Dichiarazioni fiscali private</h3>
      ${conDF.length ? `<table class="tabella"><thead><tr><th>Persona</th><th>Ruolo</th><th>Cliente persona fisica</th><th>Prossima scadenza dichiarazione</th></tr></thead><tbody>
        ${conDF.map((x, i) => { const y = cliPer[x.clientePF], o = dfProssime[i], g = o ? urgenzaScadenza(o) : null; return `<tr><td>${e(`${x.cognome || ""} ${x.nome || ""}`.trim())}</td><td>${e(x.ruolo || "")}</td>
          <td><a href="#/clienti/${encodeURIComponent(y.id)}/dati">${e(y.codice)} · ${e(y.ragioneSociale)}</a></td>
          <td>${o ? `${e(fmtData(o.data))} ${o.stato !== "Da fare" ? stato("neutro", o.stato) : ""}${g ? stato(g === "preavviso" ? "info" : g, g === "scaduto" ? "Scaduta" : g === "urgente" ? "Entro 5 giorni" : "Preavviso") : ""}` : '<span class="tenue">–</span>'}</td></tr>`; }).join("")}</tbody></table>`
        : '<p class="tenue">Nessuna. Per collegarne una: scheda Persone → Modifica → "Dichiarazione fiscale privata".</p>'}</div>` : ""}`;
  if (!puo) return;
  p.querySelector("form").addEventListener("submit", async ev => {
    ev.preventDefault();
    const d = leggiForm(ev.target);
    if (d.giornoPaga != null && (d.giornoPaga < 1 || d.giornoPaga > 31 || !Number.isInteger(d.giornoPaga))) { avviso("Giorno di paga: un numero da 1 a 31"); return; }
    const u = D.utenteCorrente();
    await D.salvaServiziCliente(c.id, { ...d, revisione: !!d.servizi.revisione, iva: { ...c.iva, ...d.iva }, serviziAggiornati: { da: u.nome, il: new Date().toISOString() } });
    avviso("Servizi salvati"); ricarica();
  });
}

// ---------- Compiti ----------
async function schedaCompiti(p, c) {
  const comp = (await D.listaCompiti(c.id)).sort((a, b) => (a.completatoIl ? 1 : 0) - (b.completatoIl ? 1 : 0) || (a.scadenza || "9").localeCompare(b.scadenza || "9"));
  p.innerHTML = `<div class="pannello"><h3 style="font-size:14px;margin-bottom:10px">Compiti del cliente</h3>
    ${comp.length ? `<table class="tabella"><thead><tr><th>Compito</th><th>Assegnato</th><th>Scadenza</th><th>Stato</th></tr></thead><tbody>${comp.map(k => `<tr>
      <td>${e(k.titolo)}</td><td>${e(k.assegnatoNome || "")}</td><td>${e(fmtData(k.scadenza))}</td>
      <td>${k.completatoIl || k.stato === "Fatto" ? stato("ok", "Fatto") : `${stato("neutro", k.stato || "Aperto")} ${k.scadenza ? statoData(k.scadenza, "Entro", 5) : ""}`}</td></tr>`).join("")}</tbody></table>`
      : `<div class="vuoto">Nessun compito.</div>`}
    <div class="azioni"><a class="btn" href="#/compiti/${encodeURIComponent(c.id)}">Apri e gestisci nei Compiti</a></div></div>`;
}

// ---------- Pratiche ----------
async function schedaPratiche(p, c) {
  const l = (await D.listaPratiche(c.id)).sort((a, b) => (praticaAperta(b) ? 1 : 0) - (praticaAperta(a) ? 1 : 0) || String(b.apertaIl || "").localeCompare(String(a.apertaIl || "")));
  const eti = { sollecitare: ["scaduto", "Da sollecitare"], oggi: ["urgente", "Controllo a breve"], ritardo: ["urgente", "Oltre la data prevista"] };
  p.innerHTML = `<div class="pannello"><h3 style="font-size:14px;margin-bottom:10px">Pratiche amministrative (fuori mandato)</h3>
    ${l.length ? `<table class="tabella"><thead><tr><th>Pratica</th><th>Ente</th><th>Fase</th><th>Prossimo controllo</th><th>Responsabile</th></tr></thead><tbody>${l.map(x => { const g = urgenzaPratica(x); return `<tr>
      <td>${e(x.titolo || x.tipo)}</td><td>${e(x.ente || "")}</td><td>${x.fase === "Conclusa" ? stato("ok", "Conclusa") : stato("neutro", x.fase)} ${g ? stato(eti[g][0], eti[g][1]) : ""}</td>
      <td>${e(fmtData(x.prossimoControllo))}</td><td>${e(x.responsabileNome || "")}</td></tr>`; }).join("")}</tbody></table>`
      : `<div class="vuoto">Nessuna pratica.</div>`}
    <div class="azioni"><a class="btn" href="#/pratiche/${encodeURIComponent(c.id)}">Apri e gestisci nelle Pratiche</a></div></div>`;
}

// ---------- Ore e diario ----------
async function schedaOre(p, c) {
  const reg = (await D.listaRegistrazioni(c.id)).sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  const tot = reg.reduce((s, r) => s + (r.minuti || 0), 0), fat = reg.filter(r => r.fatturabile).reduce((s, r) => s + (r.minuti || 0), 0);
  p.innerHTML = `<div class="pannello">
    <div class="fatti" style="margin-bottom:14px"><div><span>Ore registrate</span><strong>${fmtOre(tot)}</strong></div><div><span>Di cui fatturabili</span><strong>${fmtOre(fat)}</strong></div><div><span>Voci</span>${reg.length}</div></div>
    ${reg.length ? `<table class="tabella"><thead><tr><th>Data</th><th>Descrizione</th><th>Chi</th><th class="num">Ore</th></tr></thead><tbody>${reg.map(r => `<tr>
      <td style="white-space:nowrap">${e(fmtData(r.data))}</td><td>${r.tipo === "nota" ? stato("info", "Nota") + " " : ""}${e(r.descrizione).replace(/\n/g, "<br>")}</td>
      <td>${e(r.autoreNome || "")}</td><td class="num">${r.minuti ? fmtOre(r.minuti) : ""}${r.fatturabile === false && r.minuti ? '<div class="tenue">non fatt.</div>' : ""}</td></tr>`).join("")}</tbody></table>`
      : `<div class="vuoto">Nessuna registrazione.</div>`}
    <p class="tenue" style="margin-top:12px">${D.isAdmin() ? "" : "Vedi solo le tue registrazioni. "}L'inserimento delle ore passa nel nuovo Registro ore (fase 2).</p></div>`;
}

// ---------- Note ----------
function schedaNote(p, c, ricarica) {
  const admin = D.isAdmin();
  p.innerHTML = `<form class="pannello"><label for="f_note">Note sul cliente</label><textarea id="f_note" name="note" rows="8" ${admin ? "" : "disabled"}>${e(c.note)}</textarea>
    ${admin ? '<div class="azioni"><button class="btn primario">Salva</button></div>' : ""}</form>`;
  if (!admin) return;
  p.querySelector("form").addEventListener("submit", async ev => {
    ev.preventDefault(); await D.salvaCliente({ ...c, note: ev.target.note.value }); avviso("Note salvate"); ricarica();
  });
}
