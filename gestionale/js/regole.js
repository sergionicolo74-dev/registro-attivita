// Regole e formati: funzioni pure, senza Firebase né interfaccia.
// Si possono riusare in qualsiasi altro sistema e sono coperte da test (test/regole.test.mjs).

/** "2026-11-15" -> "15.11.2026" */
export function fmtData(iso) {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso);
}

/** "15.11.2026" o "15.11.26" -> "2026-11-15"; accetta anche ISO e Date. Ritorna null se non valida. */
export function parseData(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date && !isNaN(v)) {
    const y = v.getFullYear(), mo = v.getMonth() + 1, d = v.getDate();
    return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // accetta anche 17-11-2026, 17 11 2026, 17,11,26 (tastiera del telefono), 17112026, 171126 e 17.11 (anno in corso)
  // anche con il mese scritto: 4 gennaio 2027, 4 gen 27, 4.gen.2027
  const MESE_TXT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  const mt = /^(\d{1,2})\s*[.\-\/ ]?\s*([a-zà-ü]{3,})\.?\s*[.\-\/ ]?\s*(\d{2}|\d{4})?$/i.exec(s);
  if (mt && MESE_TXT.includes(mt[2].slice(0, 3).toLowerCase())) return parseData(`${mt[1]}.${MESE_TXT.indexOf(mt[2].slice(0, 3).toLowerCase()) + 1}${mt[3] ? "." + mt[3] : ""}`);
  m = /^(\d{1,2})\s*[.\/\-, ]+\s*(\d{1,2})(?:\s*[.\/\-, ]+\s*(\d{2}|\d{4}))?\.?$/.exec(s)
    || /^(\d{2})(\d{2})(\d{4}|\d{2})$/.exec(s)
    || /^(\d)(\d{2})(\d{4})$/.exec(s);   // 4012027 = 4.01.2027
  if (!m) return null;
  let y = m[3] ? +m[3] : new Date().getFullYear(); if (y < 100) y += 2000;
  const d = +m[1], mo = +m[2];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** 100000 -> "100'000.00" */
export function fmtNum(n, dec = 2) {
  if (n == null || n === "" || isNaN(n)) return "";
  const neg = n < 0;
  const [int, fr] = Math.abs(Number(n)).toFixed(dec).split(".");
  const intF = int.replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  return (neg ? "-" : "") + intF + (dec > 0 ? "." + fr : "");
}

/** minuti -> "1.25" ore */
export function fmtOre(min) { return fmtNum((min || 0) / 60, 2); }

/** Normalizza un nome per confronti: minuscole, senza spazi doppi né punteggiatura finale. */
export function normNome(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9&]+/g, " ").trim();
}

/** Giorni tra oggi e una data ISO (negativo = passata). */
export function giorniA(iso, oggi = new Date()) {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  const o = Date.UTC(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  return Math.round((t - o) / 864e5);
}

/** Stato di una data di scadenza: scaduto, urgente (<= soglia giorni), ok. */
export function statoScadenza(iso, soglia = 30, oggi = new Date()) {
  const g = giorniA(iso, oggi);
  if (g == null) return null;
  if (g < 0) return "scaduto";
  if (g <= soglia) return "urgente";
  return "ok";
}

// Servizi dello studio: chiave interna -> etichetta (stessi nomi delle colonne Excel)
export const SERVIZI = [
  ["contabilita", "Contabilità"], ["iva", "IVA"], ["stipendi", "Stipendi"],
  ["ifTrimestrale", "IF trimestrale"], ["ifAnnuale", "IF conguaglio annuale"],
  ["dichiarazione", "Dichiarazione fiscale"], ["avsLainfIpg", "AVS / LAINF / IPG"],
  ["lpp", "LPP"], ["domiciliazione", "Domiciliazione"], ["revisione", "Revisione"]
];

export const RUOLI_PERSONA = ["Socio", "Amministratore", "Socio e amministratore", "Gerente", "Socio e gerente",
  "Membro CdA", "Direttore", "Avente diritto economico", "Procuratore", "Contatto contabilità", "Contatto salari", "Altro"];

/** Dati mancanti di un cliente, per la tabella "Da completare". kyc = null se l'utente non è amministratore. */
/** Cliente "speciale": clienti occasionali (C000) o lavori interni dello studio. Niente scadenze, mandati, dati mancanti. */
export const clienteSpeciale = c => c?.codice === "C000" || !!c?.interno;
export const ID_INTERNO = "_interno";
export const CLIENTE_INTERNO = { codice: "S000", ragioneSociale: "Lavori interni dello studio", forma: "Altro", stato: "Attivo", interno: true, servizi: {}, mandati: {} };
export function campiMancanti(c, nPersone, kyc) {
  if (clienteSpeciale(c)) return [];
  const m = [];
  const vuoto = v => v == null || String(v).trim() === "";
  const pf = c.forma === "Persona fisica";
  if (vuoto(c.forma)) m.push("Forma giuridica");
  if (!pf && vuoto(c.idi)) m.push("IDI");
  if (vuoto(c.responsabile)) m.push("Responsabile");
  if (vuoto(c.indirizzo) || vuoto(c.npa) || vuoto(c.localita)) m.push("Indirizzo");
  if (!pf && vuoto(c.chiusuraEsercizio)) m.push("Chiusura esercizio");
  const mm = mandatiDi(c);
  const attivi = TIPI_MANDATO.filter(([k]) => mm[k].attivo);
  if (!attivi.length) m.push("Mandati");
  for (const [k, n] of attivi) if (vuoto(mm[k].stato)) m.push(`Stato mandato ${n}`);
  if (mm.funzione.attivo && !mm.funzione.funzioni.some(f => f.ruolo)) m.push("Ruolo nella funzione societaria");
  if (mm.domiciliazione.attivo && vuoto(mm.domiciliazione.tipo)) m.push("Tipo di domiciliazione");
  if (mm.intestazione.attivo && (vuoto(mm.intestazione.tipoTitoli) || vuoto(mm.intestazione.numero))) m.push("Titoli dell'intestazione fiduciaria");
  if (mm.intestazione.attivo && mm.intestazione.contratto !== "Firmato") m.push("Contratto fiduciario");
  if (!Object.values(c.servizi || {}).some(Boolean)) m.push("Servizi");
  if (c.servizi?.iva && vuoto(c.iva?.periodicita)) m.push("Periodicità IVA");
  if (c.servizi?.stipendi && vuoto(c.giornoPaga)) m.push("Giorno di paga");
  if (pf) {
    if (vuoto(c.df?.nascita)) m.push("Data di nascita");
    if (vuoto(c.df?.statoCivile)) m.push("Stato civile");
    if (vuoto(c.df?.comune)) m.push("Comune di domicilio fiscale");
    if (c.servizi?.dichiarazione && !documentiDF(c).length) m.push("Documenti per la dichiarazione");
  }
  if (!nPersone && !pf) m.push("Persone di contatto");
  if (kyc !== null && (vuoto(kyc?.stato) || vuoto(kyc?.rischio))) m.push("KYC e rischio");
  return m;
}

/** Data di oggi in ISO, ora locale. */
export function oggiISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Aggiunge giorni a una data ISO. */
export function aggiungiGiorni(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
/** Lunedì della settimana di una data ISO. */
export function lunedi(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const g = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domenica
  return aggiungiGiorni(iso, g === 0 ? -6 : 1 - g);
}
/** 90 -> "1h 30", 45 -> "0h 45" */
export function fmtDurata(min) {
  min = Math.round(min || 0);
  return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}`;
}
export const GIORNI = ["Lu", "Ma", "Me", "Gi", "Ve", "Sa", "Do"];

// ---------- Mandati ----------
// Un cliente può avere fino a tre mandati, ognuno con stato, date e budget propri.
export const TIPI_MANDATO = [
  ["contabilita", "Contabilità e Tax"],
  ["stipendi", "Stipendi"],
  ["dichiarazione", "Dichiarazione fiscale"],   // solo persone fisiche (per le società la DF è compresa nella contabilità)
  ["funzione", "Funzione societaria"],
  ["domiciliazione", "Domiciliazione"],
  ["intestazione", "Intestazione fiduciaria"]
];
export const TIPI_TITOLI = ["Azioni", "Quote sociali"];
export const ISCRIZIONE_TITOLI = ["Libro delle azioni aggiornato", "Iscritto a Registro di commercio", "Da aggiornare"];
export const NOME_MANDATO = Object.fromEntries(TIPI_MANDATO);
export const STATI_MANDATO = ["Firmato aggiornato", "Da aggiornare", "Mancante"];
export const RUOLI_FUNZIONE = ["Amministratore unico", "Membro CdA", "Presidente CdA", "Gerente", "Presidente dei gerenti", "Direttore", "Nessuna funzione (responsabile)"];
export const TIPI_DOMICILIO = ["Domicilio con ufficio proprio", "Recapito c/o"];

const RUOLO_VECCHIO = { "Amministratore": "Amministratore unico", "Membro CdA / gerenza": "Membro CdA", "Senza funzione - responsabile": "Nessuna funzione (responsabile)" };

/** Mandati del cliente nella struttura nuova; ricava quelli dei dati vecchi (mandato/funzione/onorario/servizi). */
export function mandatiDi(c) {
  const base = { attivo: false, stato: "", dataFirma: null, aggiornareEntro: null, budget: null, note: "" };
  // Stipendi: ricavo e budget separati, ma stesso mandato firmato della contabilità (stato e date si leggono da lì)
  const firmaDi = m => ({ stato: m.stato, dataFirma: m.dataFirma, aggiornareEntro: m.aggiornareEntro });
  // Dichiarazione fiscale (DF): mandato proprio per le persone fisiche. Se non ancora impostato, una persona fisica
  // con il solo mandato "contabilità" (senza contabilità, IVA o stipendi nei servizi) lo ha in realtà per la DF.
  const pf = c.forma === "Persona fisica", sv = c.servizi || {};
  const dfDa = (cont, salvata) => {
    if (salvata) return [cont, { ...base, fatturazione: "", ...salvata }];
    if (pf && cont.attivo && !(sv.contabilita || sv.iva || sv.stipendi)) return [{ ...cont, attivo: false }, { ...base, fatturazione: "", attivo: true, stato: cont.stato, dataFirma: cont.dataFirma, aggiornareEntro: cont.aggiornareEntro, budget: cont.budget, note: "" }];
    return [cont, { ...base, fatturazione: "" }];
  };
  if (c.mandati) {
    const [contabilita, dichiarazione] = dfDa({ ...base, budgetOre: null, tariffa: null, fatturazione: "", ...c.mandati.contabilita }, c.mandati.dichiarazione);
    return {
      contabilita,
      stipendi: { ...base, fatturazione: "", ...c.mandati.stipendi, ...firmaDi(contabilita), inclusoIn: "contabilita" },
      dichiarazione,
      funzione: { ...base, ...c.mandati.funzione, funzioni: c.mandati.funzione?.funzioni || [] },
      domiciliazione: { ...base, tipo: "", dal: null, ...c.mandati.domiciliazione },
      intestazione: { ...base, tipoTitoli: "", numero: null, valoreNominale: null, percentuale: null, intestatario: "", dal: null, contratto: "", iscrizione: "", ...c.mandati.intestazione }
    };
  }
  const m = c.mandato || {}, s = c.servizi || {}, o = c.onorario || {}, f = c.funzione || {};
  const comune = { stato: m.stato || "", dataFirma: m.dataFirma || null, aggiornareEntro: m.aggiornareEntro || null };
  const conTipo = (...t) => t.includes(m.tipo);
  const [contabilita, dichiarazione] = dfDa({ ...base, ...comune, attivo: !!(s.contabilita || s.dichiarazione || s.iva || s.stipendi || conTipo("Contabilità e fiscale", "Completo")),
      budget: o.forfait ?? null, budgetOre: o.budgetOre ?? null, tariffa: o.tariffa ?? null, fatturazione: o.fatturazione || "" }, null);
  return {
    contabilita,
    dichiarazione,
    stipendi: { ...base, fatturazione: "", ...firmaDi(contabilita), inclusoIn: "contabilita" },
    funzione: { ...base, ...(conTipo("Amministrazione fiduciaria", "Completo") ? comune : { aggiornareEntro: m.aggiornareEntro || null }),
      attivo: !!(f.tipo || conTipo("Amministrazione fiduciaria", "Completo")),
      funzioni: f.tipo ? [{ ruolo: RUOLO_VECCHIO[f.tipo] || f.tipo, persona: f.persona || "", firma: f.firma || "", inizio: f.inizio || null }] : [] },
    domiciliazione: { ...base, ...(conTipo("Domiciliazione", "Completo") ? comune : { aggiornareEntro: m.aggiornareEntro || null }),
      attivo: !!(s.domiciliazione || conTipo("Domiciliazione", "Completo")), tipo: "", dal: null },
    intestazione: { ...base, tipoTitoli: "", numero: null, valoreNominale: null, percentuale: null, intestatario: "", dal: null, contratto: "", iscrizione: "" }
  };
}

/** Stato sintetico di un mandato attivo: ok | urgente | scaduto | neutro (da aggiornare/mancante senza urgenza). */
export function statoMandato(m, oggi = new Date()) {
  if (!m.attivo) return null;
  if (m.stato === "Firmato aggiornato") return "ok";
  const s = statoScadenza(m.aggiornareEntro, 45, oggi);
  return s === "scaduto" || s === "urgente" ? s : "neutro";
}
export const daAggiornare = (m) => m.attivo && !m.inclusoIn && m.stato !== "Firmato aggiornato";
export const budgetTotale = (mm) => TIPI_MANDATO.reduce((s, [k]) => s + (mm[k].attivo ? Number(mm[k].budget) || 0 : 0), 0);

// ---------- Compiti ----------
export const STATI_COMPITO = ["Da fare", "Preso in carico", "In attesa", "In attesa riscontro", "Fatto"];
export const CATEGORIE_COMPITO = ["Promemoria", "Delega", "Reclamo fiscale", "Richiesta documenti", "Pratica amministrativa",
  "Apertura conto", "Presentazione", "Attesa riscontro", "Richiesta interna", "Da fare", "Altro"];
export const GIORNI_FERMO = 5;
/** Priorità di un compito: [chiave, nome]. Ordine = importanza. */
export const PRIORITA = [["urgente", "Urgente"], ["importante", "Importante"], ["normale", "Normale"]];
export const rangoPriorita = k => ({ urgente: 0, importante: 1 }[k.priorita] ?? 2);
/** Colonna del compito nella vista a colonne: assegnato → preso in carico → in attesa. */
export const colonnaCompito = k => k.stato === "Preso in carico" ? "carico" : (k.stato === "In attesa" || k.stato === "In attesa riscontro") ? "attesa" : "assegnato";
export const aperto = (k) => k.stato !== "Fatto" && !k.completatoIl;

/** Giorni da un istante ISO (data e ora) a oggi. */
export function giorniDa(istante, oggi = new Date()) {
  if (!istante) return null;
  return giorniA(String(istante).slice(0, 10), oggi) * -1;
}

/** Urgenza di un compito aperto: scaduto | urgente (<= 5 giorni) | fermo (nessun aggiornamento da 5 giorni) | null */
export function urgenzaCompito(k, oggi = new Date()) {
  if (!aperto(k)) return null;
  const g = giorniA(k.scadenza, oggi);
  if (g != null && g < 0) return "scaduto";
  if (g != null && g <= 5) return "urgente";
  const f = giorniDa(k.aggiornato || k.creato, oggi);
  if (f != null && f >= GIORNI_FERMO && k.stato !== "In attesa riscontro") return "fermo";
  return null;
}

// ---------- Scadenziario ----------
// Le scadenze non si inseriscono a mano: si ricavano dai servizi del cliente con le regole qui sotto.
// Nel database si salva solo lo stato di ognuna (fatto, prorogato…), con id = cliente_servizio_periodo.
export const SERVIZI_SCADENZE = [
  ["contabilita", "Contabilità"], ["iva", "IVA"], ["ivaRiconciliazione", "Ric. IVA"], ["stipendi", "Stipendi"],
  ["ifTrimestrale", "IF trimestrale"], ["ifAnnuale", "IF anno"], ["avsLainfIpg", "AVS"], ["lpp", "LPP"],
  ["dichiarazione", "DF"], ["assemblea", "Verbale"], ["revisione", "Revisione"], ["kyc", "Revisione KYC"]
];
export const NOME_SCADENZA = Object.fromEntries(SERVIZI_SCADENZE);
export const STATI_SCADENZA = ["Da fare", "In corso", "In attesa cliente", "Da depositare", "Prorogato", "Fatto", "Non dovuto"];
export const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
/** Le scadenze precedenti a questa data non vengono mostrate come arretrate (avvio dello scadenziario). */
export const INIZIO_SCADENZIARIO = "2026-11-15";

const p2 = n => String(n).padStart(2, "0");
const giorniNelMese = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Data ISO; se il giorno non esiste nel mese (es. 31 in giugno) usa l'ultimo giorno. Il mese può superare 12. */
export function dataISO(y, m, d) {
  y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
  return `${y}-${p2(m)}-${p2(Math.min(d, giorniNelMese(y, m)))}`;
}
const fineMese = (y, m) => dataISO(y, m, 31);

/** "31.12" -> {g:31, m:12}; vuoto o non valido -> 31.12 */
export function chiusuraDi(c) {
  const r = /^(\d{1,2})[.\/](\d{1,2})/.exec(String(c.chiusuraEsercizio || ""));
  const g = r ? +r[1] : 31, m = r ? +r[2] : 12;
  return m >= 1 && m <= 12 && g >= 1 && g <= 31 ? { g, m } : { g: 31, m: 12 };
}
/** Chiusura dell'esercizio che termina nell'anno y, più n mesi (se la chiusura è a fine mese resta a fine mese). */
function dopoChiusura(ch, y, n) {
  return ch.g >= giorniNelMese(y, ch.m) ? fineMese(y, ch.m + n) : dataISO(y, ch.m + n, ch.g);
}

const ANNUALI = new Set(["ivaRiconciliazione", "ifAnnuale", "avsLainfIpg", "lpp", "dichiarazione", "assemblea", "revisione", "kyc"]);

/**
 * Scadenze di un cliente con data che cade nell'anno indicato.
 * kyc: dati KYC del cliente (solo amministratori), per la revisione KYC.
 */
export function scadenzeCliente(c, anno, kyc = null) {
  if (!c || clienteSpeciale(c) || (c.stato && c.stato !== "Attivo")) return [];
  const s = { ...(c.servizi || {}) }, out = [];
  if (c.revisione) s.revisione = true;
  const mm = mandatiDi(c), ch = chiusuraDi(c), pf = c.forma === "Persona fisica";
  const add = (servizio, periodo, etichetta, scadenza, extra = {}) =>
    out.push({ id: `${c.id}_${servizio}_${periodo}`, clienteId: c.id, servizio, periodo, etichetta, scadenza, annuale: ANNUALI.has(servizio), ...extra });

  for (let y = anno - 2; y <= anno + 1; y++) {
    if (s.contabilita) {
      if (c.contabilitaPeriodicita === "Trimestrale") for (let q = 1; q <= 4; q++) add("contabilita", `${y}-T${q}`, `Contabilità ${q}° trimestre ${y}`, dataISO(y, q * 3 + 1, 20));
      else for (let m = 1; m <= 12; m++) add("contabilita", `${y}-${p2(m)}`, `Contabilità ${MESI[m - 1]} ${y}`, dataISO(y, m + 1, 20));
    }
    if (s.iva && c.iva?.regime !== "Non assoggettato") {
      const per = c.iva?.periodicita || "Trimestrale";
      if (per === "Mensile") for (let m = 1; m <= 12; m++) add("iva", `${y}-${p2(m)}`, `IVA ${MESI[m - 1]} ${y}`, aggiungiGiorni(fineMese(y, m), 60));
      else if (per === "Semestrale") for (let h = 1; h <= 2; h++) add("iva", `${y}-S${h}`, `IVA ${h}° semestre ${y}`, aggiungiGiorni(fineMese(y, h * 6), 60));
      else if (per === "Annuale") add("iva", `${y}`, `IVA rendiconto annuale ${y}`, aggiungiGiorni(fineMese(y, 12), 60));
      else for (let q = 1; q <= 4; q++) add("iva", `${y}-T${q}`, `IVA ${q}° trimestre ${y}`, aggiungiGiorni(fineMese(y, q * 3), 60));
      add("ivaRiconciliazione", `${y}`, `Riconciliazione IVA esercizio ${y}`, aggiungiGiorni(dataISO(y, ch.m, ch.g), 240));
    }
    if (s.stipendi) {
      const g = Math.min(Math.max(+c.giornoPaga || 25, 1), 31);
      for (let m = 1; m <= 12; m++) add("stipendi", `${y}-${p2(m)}`, `Stipendi ${MESI[m - 1]} ${y}`, dataISO(y, m, g));
    }
    if (s.ifTrimestrale) for (let q = 1; q <= 3; q++) add("ifTrimestrale", `${y}-T${q}`, `IF ${q}° trimestre ${y}`, dataISO(y, q * 3 + 1, 10));
    if (s.ifAnnuale || s.ifTrimestrale) add("ifAnnuale", `${y}`, `IF conguaglio ${y}${s.ifTrimestrale ? " (con IV trimestre)" : ""}`, dataISO(y + 1, 1, 31));
    if (s.avsLainfIpg) add("avsLainfIpg", `${y}`, `AVS / LAINF / IPG salari ${y}`, dataISO(y + 1, 1, 30));
    if (s.lpp) add("lpp", `${y + 1}`, `LPP annuncio salari ${y + 1}`, dataISO(y, 12, 31));
    // Persone fisiche: 30.04, prorogabile al 30.09 o al 31.12; società: 30.06
    if (s.dichiarazione) add("dichiarazione", `${y}`, pf ? `Dichiarazione fiscale ${y} (persona fisica)` : `Dichiarazione fiscale ${y}`,
      dataISO(y + 1, pf ? 4 : 6, pf ? 30 : 30), pf ? { proroghe: [dataISO(y + 1, 9, 30), dataISO(y + 1, 12, 31)] } : {});
    if (mm.funzione.attivo && !pf) add("assemblea", `${y}`, `Assemblea ordinaria esercizio ${y}`, dopoChiusura(ch, y, 6));
    if (s.revisione && !pf) add("revisione", `${y}`, `Revisione esercizio ${y}`, dopoChiusura(ch, y, 6), { avvisoDal: dopoChiusura(ch, y, 3) });
  }
  if (kyc?.prossimaRevisione) add("kyc", kyc.prossimaRevisione, "Revisione KYC", kyc.prossimaRevisione);
  return out.filter(o => o.scadenza.slice(0, 4) === String(anno));
}

/** Unisce la scadenza calcolata con lo stato salvato. */
export function conStato(o, salvato) {
  const s = salvato || {};
  return { ...o, stato: s.stato || "Da fare", nuovaData: s.nuovaData || null, responsabileUid: s.responsabileUid || null, responsabileNome: s.responsabileNome || "",
    note: s.note || "", cronologia: s.cronologia || [], fattoIl: s.fattoIl || null, fattoDa: s.fattoDa || "", salvato: !!salvato,
    documenti: s.documenti || {}, data: (s.stato === "Prorogato" && s.nuovaData) ? s.nuovaData : o.scadenza };
}
export const chiusa = o => o.stato === "Fatto" || o.stato === "Non dovuto";

/**
 * Urgenza di una scadenza aperta: scaduto | urgente (-5/-2 giorni) | preavviso (-30 giorni per le annuali, o dal 31.03 per la revisione) | null
 */
export function urgenzaScadenza(o, oggi = new Date()) {
  if (chiusa(o)) return null;
  const g = giorniA(o.data, oggi);
  if (g < 0) return "scaduto";
  if (g <= 5) return "urgente";
  if (o.annuale && g <= 30) return "preavviso";
  if (o.avvisoDal && giorniA(o.avvisoDal, oggi) <= 0) return "preavviso";
  return null;
}

// ---------- Presenze (registrazione semplificata, art. 73b OLL 1) ----------
// Si registra solo la durata giornaliera del lavoro. Il motivo delle assenze non si registra.
export const TIPI_ASSENZA = ["Vacanza", "Vacanza mezza giornata", "Assenza", "Assenza mezza giornata", "Recupero ore"];

/** Domenica di Pasqua (calendario gregoriano). */
export function pasqua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31), giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return dataISO(y, mese, giorno);
}
/** I 15 giorni festivi ufficiali del Cantone Ticino (Legge concernente i giorni festivi ufficiali, 843.200). Venerdì Santo escluso. */
export function festiviTicino(y) {
  const p = pasqua(y);
  return {
    [dataISO(y, 1, 1)]: "Capodanno", [dataISO(y, 1, 6)]: "Epifania", [dataISO(y, 3, 19)]: "San Giuseppe",
    [aggiungiGiorni(p, 1)]: "Lunedì di Pasqua", [dataISO(y, 5, 1)]: "Primo maggio", [aggiungiGiorni(p, 39)]: "Ascensione",
    [aggiungiGiorni(p, 50)]: "Lunedì di Pentecoste", [aggiungiGiorni(p, 60)]: "Corpus Domini", [dataISO(y, 6, 29)]: "SS. Pietro e Paolo",
    [dataISO(y, 8, 1)]: "Festa nazionale", [dataISO(y, 8, 15)]: "Assunzione", [dataISO(y, 11, 1)]: "Ognissanti",
    [dataISO(y, 12, 8)]: "Immacolata", [dataISO(y, 12, 25)]: "Natale", [dataISO(y, 12, 26)]: "Santo Stefano"
  };
}
/** 0 = lunedì … 6 = domenica */
export function giornoSettimana(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
/** Minuti dovuti in un giorno secondo il profilo orario (ore settimanali su 5 giorni × percentuale). */
/** Giorni della settimana in cui la persona lavora (0 = lunedì … 4 = venerdì). Di base tutti e cinque. */
export function giorniLavoroDi(profilo) {
  const g = Array.isArray(profilo?.giorniLavoro) ? profilo.giorniLavoro.map(Number).filter(n => n >= 0 && n <= 6) : [];
  return g.length ? [...new Set(g)].sort() : [0, 1, 2, 3, 4];
}
/** La persona lavora in questo giorno? (giorno della settimana previsto e non festivo) */
export function lavoraIl(profilo, iso) {
  return !festiviTicino(+iso.slice(0, 4))[iso] && giorniLavoroDi(profilo).includes(giornoSettimana(iso));
}
/** Minuti dovuti: ore settimanali × grado, divise sui giorni di lavoro della persona (es. 80% su 4 giorni = 8h24 al giorno). */
export function minutiDovuti(profilo, iso) {
  if (!lavoraIl(profilo, iso)) return 0;
  const ore = Number(profilo?.oreSettimanali) || 42, perc = profilo?.percentuale == null || profilo.percentuale === "" ? 100 : Number(profilo.percentuale);
  return Math.round(ore * 60 * perc / 100 / giorniLavoroDi(profilo).length);
}
/** Diritto di vacanza nei giorni della persona: il diritto a tempo pieno (giorni su 5) riportato ai suoi giorni di lavoro. 25 su 4 giorni = 20. */
export function dirittoVacanze(profilo) {
  const g = Number(profilo?.giorniVacanza) || 0;
  return Math.round(g * giorniLavoroDi(profilo).length / 5 * 2) / 2;
}
/** "lu–gi" / "lu, me, ve" */
export function fmtGiorniLavoro(profilo) {
  const g = giorniLavoroDi(profilo), N = ["lu", "ma", "me", "gi", "ve", "sa", "do"];
  if (g.join() === "0,1,2,3,4") return "lu–ve";
  const cont = g.every((x, i) => i === 0 || x === g[i - 1] + 1);
  return cont && g.length > 2 ? `${N[g[0]]}–${N[g[g.length - 1]]}` : g.map(x => N[x]).join(", ");
}
/** "8:30", "8.5", "8,5", "8h30", "8 h", "510m" -> minuti; vuoto -> null; non valido -> NaN */
export function parseOre(v) {
  const s = String(v ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  let m = /^(\d{1,2})[:h](\d{1,2})?$/.exec(s);
  if (m) return +m[1] * 60 + (+m[2] || 0) <= 24 * 60 && (+m[2] || 0) < 60 ? +m[1] * 60 + (+m[2] || 0) : NaN;
  m = /^(\d{1,3})m(in)?$/.exec(s);
  if (m) return +m[1] <= 1440 ? +m[1] : NaN;
  m = /^(\d{1,2})([.,]\d+)?$/.exec(s);
  if (m) { const n = Math.round(parseFloat(s.replace(",", ".")) * 60); return n <= 1440 ? n : NaN; }
  return NaN;
}
/** Credito di un'assenza: giornata intera = dovuto, mezza = metà, recupero ore = 0 (usa il saldo). */
export function minutiCredito(tipo, dovuti) {
  if (tipo === "Vacanza" || tipo === "Assenza") return dovuti;
  if (tipo === "Vacanza mezza giornata" || tipo === "Assenza mezza giornata") return Math.round(dovuti / 2);
  return 0;
}
/**
 * Riepilogo di un periodo [da, a] (ISO incluse).
 * presenze: oggetto data -> {minuti, assenza}. Da "dal" in poi si contano le ore dovute (inizio registrazione).
 */
export function riepilogoPresenze(presenze, profilo, da, a, dal = da, oggi = oggiISO()) {
  const r = { dovute: 0, lavorate: 0, credito: 0, saldo: 0, vacanze: 0, assenze: 0, daCompilare: 0 };
  for (let d = da; d <= a; d = aggiungiGiorni(d, 1)) {
    const p = presenze[d] || {}, dov = d >= dal ? minutiDovuti(profilo, d) : 0;
    r.lavorate += p.minuti || 0;
    const cr = minutiCredito(p.assenza, dov);
    r.credito += cr; r.dovute += dov;
    if (p.assenza === "Vacanza") r.vacanze += 1; else if (p.assenza === "Vacanza mezza giornata") r.vacanze += 0.5;
    if (p.assenza === "Assenza") r.assenze += 1; else if (p.assenza === "Assenza mezza giornata") r.assenze += 0.5;
    if (dov && d < oggi && p.minuti == null && !p.assenza) r.daCompilare += 1;
  }
  r.saldo = r.lavorate + r.credito - r.dovute;
  return r;
}
/** Minuti con segno in ore: -90 -> "-1h 30" */
export const fmtSaldo = (min) => (min < 0 ? "−" : min > 0 ? "+" : "") + fmtDurata(Math.abs(min));

/** Orario del giorno: "8", "8:00", "08.15", "815", "0815" -> minuti dalla mezzanotte; vuoto -> null; non valido -> NaN */
export function parseOrario(v) {
  const s = String(v ?? "").trim().replace(/\s+/g, "");
  if (!s) return null;
  let m = /^(\d{1,2})(?:[:.h](\d{2}))?$/.exec(s) || /^(\d{1,2})(\d{2})$/.exec(s);
  if (!m) return NaN;
  const h = +m[1], mi = +(m[2] || 0);
  return h <= 23 && mi <= 59 ? h * 60 + mi : (h === 24 && mi === 0 ? 1440 : NaN);
}
/** 510 -> "08:30" */
export const fmtOrario = (min) => min == null || Number.isNaN(min) ? "" : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
/** Minuti lavorati da entrata, uscita e pausa (minuti). null se manca un orario; NaN se l'uscita non è dopo l'entrata più la pausa. */
export function minutiDaOrari(entrata, uscita, pausa = 0) {
  if (entrata == null || uscita == null) return null;
  const n = uscita - entrata - (pausa || 0);
  return uscita > entrata && n > 0 ? n : NaN;
}
/** Pausa minima secondo l'art. 15 LL: oltre 5½ ore 15 min, oltre 7 ore 30 min, oltre 9 ore 1 ora. */
export function pausaMinima(minutiLavoro) {
  return minutiLavoro > 540 ? 60 : minutiLavoro > 420 ? 30 : minutiLavoro > 330 ? 15 : 0;
}

// ---------- Vacanze ----------
export const TIPI_VACANZA = ["Vacanza", "Recupero ore", "Assenza"];
export const STATI_VACANZA = ["Richiesta", "Approvata", "Rifiutata"];
/** Giorni lavorativi (lunedì–venerdì, esclusi i festivi ticinesi) tra due date incluse. */
export function giorniLavorativi(da, a, profilo = null) {
  let n = 0;
  for (let d = da; d && a && d <= a; d = aggiungiGiorni(d, 1)) if (lavoraIl(profilo, d)) n++;
  return n;
}
/** Giorni che una richiesta consuma (solo i giorni in cui la persona lavora): mezza giornata = 0.5 */
export const giorniRichiesta = (v, profilo = null) => v.mezza ? (giorniLavorativi(v.dal, v.dal, profilo) ? 0.5 : 0) : giorniLavorativi(v.dal, v.al, profilo);
/** Giorni di vacanza approvati di un utente in un anno (le richieste a cavallo d'anno contano per la parte nell'anno). */
export function vacanzeUsate(vacanze, uid, anno, profilo = null) {
  return vacanze.filter(v => v.uid === uid && v.stato === "Approvata" && v.tipo === "Vacanza").reduce((s, v) => {
    if (v.mezza) return s + (v.dal.startsWith(String(anno)) ? giorniRichiesta(v, profilo) : 0);
    const da = v.dal > `${anno}-01-01` ? v.dal : `${anno}-01-01`, a = v.al < `${anno}-12-31` ? v.al : `${anno}-12-31`;
    return s + (da <= a ? giorniLavorativi(da, a, profilo) : 0);
  }, 0);
}
/** Aggiunge alle presenze i giorni di vacanza/assenza approvati che non hanno già una registrazione. */
export function conVacanze(pres, vacanze, uid, profilo = null) {
  const out = { ...pres };
  for (const v of vacanze) {
    if (v.uid !== uid || v.stato !== "Approvata") continue;
    const tipo = v.tipo === "Vacanza" ? (v.mezza ? "Vacanza mezza giornata" : "Vacanza") : v.tipo === "Assenza" ? (v.mezza ? "Assenza mezza giornata" : "Assenza") : "Recupero ore";
    for (let d = v.dal; d <= (v.mezza ? v.dal : v.al); d = aggiungiGiorni(d, 1)) {
      if (!lavoraIl(profilo, d) || out[d]) continue;
      out[d] = { data: d, assenza: tipo, minuti: null, daPiano: true };
    }
  }
  return out;
}

// ---------- Periodi per la Dashboard ----------
export const PERIODI = [["settimana", "Settimana"], ["mese", "Mese"], ["trimestre", "Trimestre"], ["anno", "Anno"]];
/** Inizio, fine ed etichetta del periodo che contiene la data rif. */
export function periodoDi(tipo, rif) {
  const y = +rif.slice(0, 4), m = +rif.slice(5, 7);
  if (tipo === "settimana") { const da = lunedi(rif), a = aggiungiGiorni(da, 6); return { da, a, etichetta: `${fmtData(da).slice(0, 5)} – ${fmtData(a)}` }; }
  if (tipo === "mese") return { da: dataISO(y, m, 1), a: fineMese(y, m), etichetta: `${MESI[m - 1]} ${y}` };
  if (tipo === "trimestre") { const q = Math.ceil(m / 3); return { da: dataISO(y, q * 3 - 2, 1), a: fineMese(y, q * 3), etichetta: `${q}° trimestre ${y}` }; }
  return { da: `${y}-01-01`, a: `${y}-12-31`, etichetta: String(y) };
}
/** Data di riferimento spostata di n periodi. */
export function spostaPeriodo(tipo, rif, n) {
  const y = +rif.slice(0, 4), m = +rif.slice(5, 7);
  if (tipo === "settimana") return aggiungiGiorni(rif, 7 * n);
  if (tipo === "mese") return dataISO(y, m + n, 1);
  if (tipo === "trimestre") return dataISO(y, m + 3 * n, 1);
  return dataISO(y + n, 1, 1);
}
/** Colonne dell'andamento: giorni (settimana, mese), settimane (trimestre), mesi (anno). */
export function colonnePeriodo(tipo, da, a) {
  const out = [];
  if (tipo === "settimana" || tipo === "mese") for (let d = da; d <= a; d = aggiungiGiorni(d, 1)) out.push({ da: d, a: d, etichetta: tipo === "settimana" ? GIORNI[giornoSettimana(d)] + " " + +d.slice(8) : String(+d.slice(8)), libero: giornoSettimana(d) >= 5 || !!festiviTicino(+d.slice(0, 4))[d] });
  else if (tipo === "trimestre") for (let d = lunedi(da); d <= a; d = aggiungiGiorni(d, 7)) out.push({ da: d < da ? da : d, a: aggiungiGiorni(d, 6) > a ? a : aggiungiGiorni(d, 6), etichetta: fmtData(d < da ? da : d).slice(0, 5) });
  else for (let m = 1; m <= 12; m++) out.push({ da: dataISO(+da.slice(0, 4), m, 1), a: fineMese(+da.slice(0, 4), m), etichetta: MESI[m - 1].slice(0, 3) });
  return out;
}
/** Copertura: ore registrate sui mandati rispetto alle ore di presenza. ok >= 95%, quasi >= 80%, poi mancano. */
export function statoCopertura(reg, pres) {
  if (!pres) return null;
  const p = reg / pres;
  return p >= 0.95 ? "ok" : p >= 0.8 ? "urgente" : "scaduto";
}

// ---------- Colori dei collaboratori ----------
// Otto colori in ordine fisso (verificati per il daltonismo); il colore segue la persona, non la posizione in elenco.
export const COLORI_PERSONA = ["#3F78B5", "#C4683A", "#36A07A", "#B88A20", "#C26F8E", "#5E8A3A", "#6F62B8", "#C25550"];
/** id utente -> colore. Usa il colore scelto (utente.colore = 1..8) o l'ordine di creazione. */
export function coloriUtenti(utenti) {
  const out = {}, usati = new Set();
  for (const u of utenti) if (u.colore >= 1 && u.colore <= 8) { out[u.id] = COLORI_PERSONA[u.colore - 1]; usati.add(u.colore - 1); }
  const liberi = COLORI_PERSONA.map((_, i) => i).filter(i => !usati.has(i));
  [...utenti].filter(u => !out[u.id]).sort((a, b) => String(a.creato || "").localeCompare(String(b.creato || "")) || String(a.id).localeCompare(String(b.id)))
    .forEach((u, i) => { out[u.id] = COLORI_PERSONA[liberi.length ? liberi[i % liberi.length] : i % 8]; });
  return out;
}

// ---------- Pratiche amministrative (fuori mandato) ----------
// Ogni tipo ha un ente abituale e un'attesa standard in giorni prima di controllare/sollecitare (modificabile per pratica).
export const TIPI_PRATICA = [
  ["Assegni familiari", "Cassa assegni familiari", 30], ["Estratto conto individuale AVS", "Cassa AVS", 30],
  ["Affiliazione AVS", "Cassa AVS", 30], ["Rateizzazione imposte", "Ufficio esazione e condoni", 20],
  ["Richiesta di proroga", "Ufficio di tassazione", 20], ["Reclamo / ricorso", "Ufficio di tassazione", 60],
  ["Permesso di lavoro / dimora", "Ufficio della migrazione", 45], ["Iscrizione / modifica a Registro di commercio", "Registro di commercio", 15],
  ["Rimborso imposta preventiva", "AFC", 45], ["Certificato / estratto", "", 15], ["Altro", "", 21]
];
export const ATTESA_TIPO = Object.fromEntries(TIPI_PRATICA.map(([t, , g]) => [t, g]));
export const ENTE_TIPO = Object.fromEntries(TIPI_PRATICA.map(([t, en]) => [t, en]));
export const FASI_PRATICA = ["In preparazione", "In attesa dell'ente", "Documenti richiesti", "Conclusa", "Annullata"];
export const GIORNI_SOLLECITO = 10;     // dopo un sollecito si ricontrolla dopo 10 giorni
export const GIORNI_DOCUMENTI = 5;      // documenti richiesti: da inviare entro 5 giorni
export const praticaAperta = (p) => p.fase !== "Conclusa" && p.fase !== "Annullata";

/** Urgenza: sollecitare (controllo scaduto) | oggi (controllo entro 2 giorni) | ritardo (oltre la data di conclusione prevista) | null */
export function urgenzaPratica(p, oggi = new Date()) {
  if (!praticaAperta(p)) return null;
  const c = giorniA(p.prossimoControllo, oggi);
  if (c != null && c < 0) return "sollecitare";
  if (c != null && c <= 2) return "oggi";
  const f = giorniA(p.concludereEntro, oggi);
  if (f != null && f < 0) return "ritardo";
  return null;
}
/** Importo da fatturare: forfait, oppure ore registrate sulla pratica × tariffa. */
export function importoPratica(p, minutiRegistrati = 0, tariffaDefault = 150) {
  const f = p.fatturazione || {};
  if (f.modo === "Non fatturare") return 0;
  if (f.modo === "Forfait") return Number(f.importo) || 0;
  return Math.round(minutiRegistrati / 60 * (Number(f.tariffa) || tariffaDefault) * 100) / 100;
}


// ---------- Persone fisiche: dati per la dichiarazione fiscale ----------
export const STATI_CIVILI = ["Celibe / nubile", "Coniugato/a", "Unione domestica registrata", "Separato/a", "Divorziato/a", "Vedovo/a"];
export const TASSAZIONE_PF = ["Ordinaria", "Alla fonte con tassazione ordinaria ulteriore", "Alla fonte – richiesta di rettifica", "Frontaliere / quasi residente"];
export const ATTIVITA_PF = ["Dipendente", "Indipendente", "Pensionato/a", "Senza attività lucrativa", "In formazione"];
/** Documenti che il cliente deve consegnare ogni anno: si scelgono una volta nell'anagrafica e si spuntano per ogni dichiarazione. */
export const DOCUMENTI_DF = [
  ["salario", "Certificati di salario"], ["rendite", "Attestati rendite AVS / AI / LPP"], ["indennita", "Indennità (disoccupazione, IPG, assicurazioni)"],
  ["indipendente", "Conti dell'attività indipendente"], ["conti", "Estratti conti e titoli al 31.12, con interessi"], ["immobili", "Immobili: valore di stima, affitti, spese"],
  ["ipoteche", "Debiti e ipoteche: saldo e interessi"], ["pilastro3a", "Attestato 3° pilastro A"], ["riscattiLpp", "Riscatti LPP"],
  ["cassaMalati", "Premi cassa malati e spese mediche non rimborsate"], ["figli", "Spese di custodia e formazione dei figli"], ["alimenti", "Alimenti versati o ricevuti"],
  ["donazioni", "Donazioni"], ["veicoli", "Veicoli (anno e valore)"], ["estero", "Redditi e sostanza all'estero"]
];
/** Chiavi dei documenti scelti nell'anagrafica del cliente. */
export const documentiDF = (c) => DOCUMENTI_DF.map(([k]) => k).filter(k => c.df?.documenti?.[k]);

// ---------- Fatturazione e redditività dei mandati ----------
export const FREQ_FATTURAZIONE = ["Mensile", "Bimestrale", "Trimestrale", "Semestrale", "Annuale"];
const N_FREQ = { Mensile: 12, Bimestrale: 6, Trimestrale: 4, Semestrale: 2, Annuale: 1 };
/** Frequenza di fatturazione di un mandato (contabilità: trimestrale se non indicata; gli altri: annuale). */
export const freqMandato = (k, m) => k === "dichiarazione" ? "Annuale" : m.fatturazione || (k === "contabilita" || k === "stipendi" ? "Trimestrale" : "Annuale");
/** Periodi di fatturazione di un anno: [{periodo, da, a, etichetta, quota}] */
export function periodiFatturazione(freq, anno) {
  const n = N_FREQ[freq] || 1, mesi = 12 / n, out = [];
  for (let i = 1; i <= n; i++) {
    const da = dataISO(anno, (i - 1) * mesi + 1, 1), a = fineMese(anno, i * mesi);
    const etichetta = n === 12 ? `${MESI[i - 1]} ${anno}` : n === 6 ? `${MESI[(i - 1) * 2][0].toUpperCase()}${MESI[(i - 1) * 2].slice(1)}–${MESI[i * 2 - 1]} ${anno}` : n === 4 ? `${i}° trimestre ${anno}` : n === 2 ? `${i}° semestre ${anno}` : String(anno);
    out.push({ periodo: n === 1 ? String(anno) : `${anno}-${n === 12 ? String(i).padStart(2, "0") : ({ 6: "B", 4: "T", 2: "S" })[n] + i}`, da, a, etichetta, quota: 1 / n });
  }
  return out;
}
/** Il mandato è a forfait se ha un budget annuo; altrimenti si fattura a ore. */
export const aForfait = (m) => Number(m?.budget) > 0;
/**
 * Redditività di un forfait: minuti impiegati valutati alla tariffa.
 * esito: ok (valore ore entro il forfait) | urgente (fino al 15% oltre) | scaduto (in perdita oltre il 15%)
 */
export function redditivita(forfait, minuti, tariffa, minutiPreventivati = null) {
  const valore = Math.round(minuti / 60 * tariffa * 100) / 100;
  const margine = Math.round((forfait - valore) * 100) / 100;
  const prev = minutiPreventivati ?? (tariffa ? forfait / tariffa * 60 : 0);
  return { valore, margine, tariffaEffettiva: minuti ? Math.round(forfait / (minuti / 60) * 100) / 100 : null,
    minutiPreventivati: Math.round(prev), percOre: prev ? Math.round(minuti / prev * 100) : null,
    esito: !forfait ? null : valore <= forfait ? "ok" : valore <= forfait * 1.15 ? "urgente" : "scaduto" };
}
// ---------- Tariffe e ore previste ----------
// Onorario annuo = prezzo totale del mandato (es. CHF 2'200 per una piccola contabilità).
// Le ore previste si ricavano dall'onorario: onorario ÷ tariffa (concordata col cliente, altrimenti CHF 150).
// Il valore delle ore lavorate usa la tariffa concordata col cliente, altrimenti quella di chi ha lavorato (es. 190 per il titolare).
export const TARIFFA_BASE = 150;
export const minutiPrevisti = (onorario, tariffaCliente) => Number(onorario) > 0 ? Math.round(Number(onorario) / (Number(tariffaCliente) || TARIFFA_BASE) * 60) : 0;
/** Tariffa oraria di una registrazione: concordata col cliente, poi del collaboratore, poi base. */
export function tariffaOra(r, mm, tariffeUtenti = {}) {
  return Number(mm?.contabilita?.tariffa) || Number(tariffeUtenti[r.autoreUid]) || TARIFFA_BASE;
}
/** Minuti da fatturare: quelli inseriti, salvo rettifica di chi fattura (il resto è tempo non fatturato). */
export const minutiFatturabili = r => r.rett?.tipo === "non" ? 0 : r.rett?.minuti != null ? Math.min(Number(r.rett.minuti), r.minuti || 0) : (r.minuti || 0);
/** Tempo non fatturato per decisione di chi fattura (stralcio): conta nelle ore lavorate e nel costo del mandato, non in fattura. */
export const minutiStralciati = r => !r.rett ? 0 : (r.minuti || 0) - minutiFatturabili(r);
/** Valore in CHF dei soli minuti da fatturare. */
export const valoreFatturabile = (r, mm, tariffeUtenti) => Math.round(minutiFatturabili(r) / 60 * tariffaOra(r, mm, tariffeUtenti) * 100) / 100;
/** Aliquota IVA della fattura del cliente (8.1% salvo clienti all'estero). */
export const IVA_NORMALE = 8.1;
export const ivaCliente = c => /esente|estero/i.test(c?.ivaFattura || "") ? 0 : IVA_NORMALE;
export const OPZIONI_IVA = ["8.1%", "Esente (cliente all'estero)"];

/** Valore in CHF di una registrazione alla sua tariffa. */
export const valoreOra = (r, mm, tariffeUtenti) => Math.round((r.minuti || 0) / 60 * tariffaOra(r, mm, tariffeUtenti) * 100) / 100;
/** Esito di un mandato a onorario: valore ore (già calcolato con le tariffe di ognuno) rispetto all'onorario. */
export function esitoMandato(onorario, minuti, valore, minutiPrev) {
  const margine = Math.round((onorario - valore) * 100) / 100;
  return { valore: Math.round(valore * 100) / 100, margine, tariffaEffettiva: minuti ? Math.round(onorario / (minuti / 60) * 100) / 100 : null,
    minutiPreventivati: Math.round(minutiPrev || 0), percOre: minutiPrev ? Math.round(minuti / minutiPrev * 100) : null,
    esito: !onorario ? null : valore <= onorario ? "ok" : valore <= onorario * 1.15 ? "urgente" : "scaduto" };
}

/** Funzione societaria, domiciliazione e intestazione fiduciaria: compenso fisso senza ore previste; le ore lavorate si fatturano come extra. */
export const senzaOre = k => k === "funzione" || k === "domiciliazione" || k === "intestazione";
export const tfDiMandato = (tf, mand) => tf === "mandato" && senzaOre(mand) ? "extra" : tf;

/** Come è fatturata una registrazione: pratica | extra | mandato | non */
export function tipoFatturazione(r) {
  // rettifica di chi fattura: può spostare una riga in "non fatturabile", "nel mandato" o "extra" (il tempo inserito non cambia)
  if (r.rett?.tipo === "non") return "non";
  if (r.praticaId) return "pratica";
  if (r.rett?.tipo) return r.rett.tipo;
  if (r.fatturabile === false) return "non";
  return r.extra ? "extra" : "mandato";
}

// ---------- spese ----------
/** Tariffa per i km in auto (CHF/km). */
export const TARIFFA_KM = 0.75;
/** [chiave, nome, fuori IVA]. Le tasse e gli emolumenti anticipati a nome e per conto del cliente non entrano nella base IVA (art. 24 cpv. 6 lett. b LIVA). */
export const CATEGORIE_SPESA = [
  ["pasto", "Pasto / rappresentanza", false],
  ["posta", "Posta / raccomandata", false],
  ["trasferta", "Trasferta in auto (km)", false],
  ["viaggio", "Viaggio / parcheggio", false],
  ["emolumenti", "Tasse ed emolumenti anticipati", true],
  ["altro", "Altro", false]
];
export const NOME_CATEGORIA = Object.fromEntries(CATEGORIE_SPESA.map(([k, n]) => [k, n]));
export const fuoriIva = x => !!CATEGORIE_SPESA.find(([k]) => k === x.categoria)?.[2];
/** Importo di una trasferta: km × tariffa, arrotondato ai 5 centesimi. */
export const importoKm = km => Math.round((Number(km) || 0) * TARIFFA_KM * 20) / 20;
/** Totali delle spese: { tot, iva, fuoriIva } */
export function totaliSpese(l) {
  const t = { tot: 0, iva: 0, fuoriIva: 0 };
  l.forEach(x => { const v = Number(x.importo) || 0; t.tot += v; t[fuoriIva(x) ? "fuoriIva" : "iva"] += v; });
  for (const k in t) t[k] = Math.round(t[k] * 100) / 100;
  return t;
}

// ---------- richieste in sospeso di un compito (documenti o informazioni chiesti a terzi) ----------
export const GIORNI_RICHIESTA = 7;
export const CONTROPARTI = ["Cliente", "Banca", "Ufficio di tassazione", "Cassa AVS", "Assicurazione", "Altro"];
/** { tot, aperte, ricevute, daSollecitare } — da sollecitare = aperta con data di sollecito oggi o passata. */
export function statoRichieste(k, oggi = oggiISO()) {
  const l = k.richieste || [], aperte = l.filter(r => !r.ricevutaIl);
  return { tot: l.length, aperte: aperte.length, ricevute: l.length - aperte.length, daSollecitare: aperte.filter(r => r.sollecitareIl && r.sollecitareIl <= oggi).length };
}
/** Tipo di pratica suggerito dal testo del compito. */
export function tipoPraticaDa(testo) {
  const t = normNome(testo || "");
  const regole = [["reclam", "Reclamo / ricorso"], ["ricors", "Reclamo / ricorso"], ["assegn", "Assegni familiari"], ["rateizz", "Rateizzazione imposte"],
    ["proroga", "Richiesta di proroga"], ["permess", "Permesso di lavoro / dimora"], ["registro di commercio", "Iscrizione / modifica a Registro di commercio"],
    ["imposta preventiva", "Rimborso imposta preventiva"], ["estratto", "Estratto conto individuale AVS"], ["affiliaz", "Affiliazione AVS"]];
  return regole.find(([k]) => t.includes(k))?.[1] || "Altro";
}

// ---------- Pronto da fatturare: i lavori del mandato chiusi nello Scadenziario ----------
/** Ultimo giorno del periodo di una scadenza ("2026-T4", "2026-11", "2026-S2", "2026"). */
export function fineDelPeriodo(per) {
  if (!/^\d{4}(-(T[1-4]|S[12]|B[1-6]|\d{1,2}))?$/.test(String(per))) return null;   // formato sconosciuto (es. KYC): nessuna fine di periodo
  const y = +String(per).slice(0, 4), r = String(per).slice(5), ultimo = (yy, m) => new Date(Date.UTC(yy, m, 0)).toISOString().slice(0, 10);
  if (!r) return `${y}-12-31`;
  if (r[0] === "T") return ultimo(y, +r.slice(1) * 3);
  if (r[0] === "S") return ultimo(y, +r.slice(1) * 6);
  if (r[0] === "B") return ultimo(y, +r.slice(1) * 2);
  return ultimo(y, +r);
}
/** Scadenze che devono essere chiuse per fatturare un periodo di un mandato: contabilità e IVA per la contabilità, stipendi mensili per gli stipendi. */
const LAVORI_MANDATO = { contabilita: ["contabilita", "iva"], stipendi: ["stipendi"], dichiarazione: ["dichiarazione"] };
export function lavoriDelPeriodo(k, p, scadenzeCli) {
  const tipi = LAVORI_MANDATO[k]; if (!tipi) return [];
  return scadenzeCli.filter(o => tipi.includes(o.servizio)).filter(o => { const f = fineDelPeriodo(o.periodo); return f >= p.da && f <= p.a; })
    .sort((a, b) => fineDelPeriodo(a.periodo).localeCompare(fineDelPeriodo(b.periodo)) || a.servizio.localeCompare(b.servizio));
}
/** Stato di un periodo da fatturare: pronto quando tutti i lavori collegati sono Fatto / Non dovuto (senza lavori collegati: quando il periodo è finito). */
export function prontoDaFatturare(k, p, scadenzeCli, oggi) {
  // le scadenze di prima dell'avvio dello scadenziario (non salvate) contano come chiuse
  const lavori = lavoriDelPeriodo(k, p, scadenzeCli).map(o => !chiusa(o) && o.data && o.data < INIZIO_SCADENZIARIO && !o.salvato ? { ...o, stato: "Fatto", prima: true } : o);
  const mancano = lavori.filter(o => !chiusa(o));
  return { lavori, mancano, pronto: lavori.length ? !mancano.length : p.a < oggi };
}

// ---------- Nazione e indirizzo ----------
export const NAZIONI = ["Svizzera", "Italia", "Germania", "Francia", "Austria", "Liechtenstein", "San Marino", "Principato di Monaco", "Spagna", "Portogallo",
  "Paesi Bassi", "Belgio", "Lussemburgo", "Regno Unito", "Irlanda", "Stati Uniti", "Altra nazione"];
/** Sigla ISO a 2 lettere della nazione (CH se non indicata; vuota per "Altra nazione"). */
const SIGLE = { Svizzera: "CH", Italia: "IT", Germania: "DE", Francia: "FR", Austria: "AT", Liechtenstein: "LI", "San Marino": "SM", "Principato di Monaco": "MC",
  Spagna: "ES", Portogallo: "PT", "Paesi Bassi": "NL", Belgio: "BE", Lussemburgo: "LU", "Regno Unito": "GB", Irlanda: "IE", "Stati Uniti": "US" };
export const siglaNazione = naz => SIGLE[naz || "Svizzera"] ?? "";
/** Nomi dei campi e formato del codice postale secondo la nazione (Svizzera se non indicata). */
export function formatoIndirizzo(naz) {
  const n = naz || "Svizzera";
  if (n === "Svizzera") return { npa: "NPA", regione: "Cantone", cifre: 4 };
  if (n === "Liechtenstein") return { npa: "NPA", regione: "Comune", cifre: 4 };
  if (n === "Italia" || n === "San Marino") return { npa: "CAP", regione: "Provincia (sigla)", cifre: 5 };
  if (["Germania", "Francia", "Spagna", "Principato di Monaco"].includes(n)) return { npa: "Codice postale", regione: "Regione", cifre: 5 };
  if (["Austria", "Belgio", "Lussemburgo"].includes(n)) return { npa: "Codice postale", regione: "Regione", cifre: 4 };
  return { npa: "Codice postale", regione: "Regione / Stato", cifre: null };
}
/** Errore del codice postale (null se va bene o se vuoto). Le nazioni senza formato fisso non si controllano. */
export function erroreCodicePostale(naz, npa) {
  const v = String(npa || "").trim(), f = formatoIndirizzo(naz);
  if (!v || !f.cifre) return null;
  const solo = v.replace(/^(CH|IT|I|D|DE|F|FR|A|AT|FL|LI)-/i, "");
  return new RegExp(`^\\d{${f.cifre}}$`).test(solo) ? null : `${f.npa} per ${naz || "Svizzera"}: ${f.cifre} cifre (es. ${f.cifre === 4 ? "6900" : "22100"})`;
}
