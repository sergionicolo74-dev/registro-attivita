// Test delle regole: node gestionale/test/regole.test.mjs
import assert from "node:assert/strict";
import { fmtData, parseData, fmtNum, fmtOre, normNome, giorniA, statoScadenza } from "../js/regole.js";
import { clientiDaExcel, personeDaExcel, abbinaNome, documentiDaBackup } from "../js/mappa-import.js";

assert.equal(fmtData("2026-11-15"), "15.11.2026");
assert.equal(parseData("15.11.2026"), "2026-11-15");
assert.equal(parseData("1.2.26"), "2026-02-01");
assert.equal(parseData("31.02.2026"), null);
assert.equal(parseData(new Date(2026, 11, 31)), "2026-12-31");
assert.equal(fmtNum(100000), "100'000.00");
assert.equal(fmtNum(2280), "2'280.00");
assert.equal(fmtNum(-1234.5), "-1'234.50");
assert.equal(fmtOre(4255), "70.92");
assert.equal(normNome("  T&MC  Industri SA "), "t&mc industri sa");
const oggi = new Date(2026, 10, 15);
assert.equal(giorniA("2026-11-20", oggi), 5);
assert.equal(statoScadenza("2026-11-10", 30, oggi), "scaduto");
assert.equal(statoScadenza("2026-12-01", 30, oggi), "urgente");
assert.equal(statoScadenza("2027-03-01", 30, oggi), "ok");

const { clienti, errori } = clientiDaExcel([
  { "Codice cliente": "ESEMPIO", "Ragione sociale": "Alfa" },
  { "Codice cliente": "C001", "Ragione sociale": "Beta SA", "IVA": "x", "LPP": "", "Revisione": "X", "Aggiornare entro": new Date(2026, 11, 31), "Forfait annuo CHF": "2'200" },
  { "Codice cliente": "C002", "Ragione sociale": "" }
]);
assert.equal(clienti.length, 1);
assert.equal(clienti[0].servizi.iva, true);
assert.equal(clienti[0].servizi.lpp, false);
assert.equal(clienti[0].revisione, true);
assert.equal(clienti[0].mandato.aggiornareEntro, "2026-12-31");
assert.equal(clienti[0].onorario.forfait, 2200);
assert.equal(errori.length, 1);
const { persone, errori: eP } = personeDaExcel([{ "Codice cliente": "C001", "Cognome": "Rossi", "Contatto principale": "x" }, { "Codice cliente": "C999", "Cognome": "X" }], new Set(["C001"]));
assert.equal(persone.length, 1); assert.equal(persone[0].dati.principale, true); assert.equal(eP.length, 1);
const cl = [{ id: "a", ragioneSociale: "T&MC Industry SA", aliasNomi: ["T&MC Industri SA"] }];
assert.equal(abbinaNome("t&mc industri sa", cl).id, "a");
const docs = documentiDaBackup({ attivita: [{ id: "1", cliente: "X", minuti: 30, data: "2026-11-01" }, { id: "2", cliente: "Y", minuti: 10 }], promemoria: [], deleghe: [] }, { X: "a" }, { uid: "u", nome: "Seo" });
assert.equal(docs.length, 1); assert.equal(docs[0].id, "reg-1"); assert.equal(docs[0].autoreUid, "u");
console.log("Tutti i test superati");
const r2 = await import("../js/regole.js");
assert.equal(r2.lunedi("2026-11-15"), "2026-11-09");
assert.equal(r2.lunedi("2026-11-09"), "2026-11-09");
assert.equal(r2.aggiungiGiorni("2026-12-31", 1), "2027-01-01");
assert.equal(r2.fmtDurata(90), "1h 30");
assert.deepEqual(r2.campiMancanti({ codice: "C001", forma: "SA", servizi: {}, mandato: {} }, 0, null).slice(0, 2), ["IDI", "Responsabile"]);
assert.equal(r2.campiMancanti({ codice: "C000" }, 0, {}).length, 0);
console.log("Test date e completezza superati");
const r3 = await import("../js/regole.js");
const vecchio = { codice: "C001", servizi: { contabilita: true, domiciliazione: true }, mandato: { tipo: "Completo", stato: "Da aggiornare", aggiornareEntro: "2026-12-31" },
  funzione: { tipo: "Amministratore", persona: "Seo" }, onorario: { forfait: 2200, budgetOre: 15 } };
const mm = r3.mandatiDi(vecchio);
assert.equal(mm.contabilita.attivo, true); assert.equal(mm.contabilita.budget, 2200);
assert.equal(mm.funzione.funzioni[0].ruolo, "Amministratore unico");
assert.equal(mm.domiciliazione.attivo, true); assert.equal(mm.domiciliazione.stato, "Da aggiornare");
assert.equal(r3.budgetTotale(mm), 2200);
const nuovo = r3.mandatiDi({ mandati: { funzione: { attivo: true, budget: 3000, stato: "Firmato aggiornato", funzioni: [{ ruolo: "Presidente CdA" }] } } });
assert.equal(nuovo.contabilita.attivo, false); assert.equal(r3.statoMandato(nuovo.funzione), "ok"); assert.equal(r3.budgetTotale(nuovo), 3000);
assert.ok(r3.campiMancanti({ codice: "C002", forma: "SA", servizi: {} }, 1, null).includes("Mandati"));
console.log("Test mandati superati");
const mi = await import("../js/mappa-import.js");
const ex = { id: "a", codice: "C001", idi: "CHE-1", servizi: { iva: true }, mandati: { funzione: { attivo: true } }, iva: { regime: "Effettivo" } };
const u = mi.unisciCliente(ex, { codice: "C001", idi: "", localita: "Lugano", servizi: { iva: false, lpp: true }, mandati: { contabilita: { attivo: true } }, iva: { regime: "", periodicita: "Trimestrale" } });
assert.equal(u.idi, "CHE-1"); assert.equal(u.localita, "Lugano"); assert.equal(u.servizi.iva, true); assert.equal(u.servizi.lpp, true);
assert.equal(u.mandati.funzione.attivo, true); assert.equal(u.iva.regime, "Effettivo"); assert.equal(u.iva.periodicita, "Trimestrale"); assert.equal(u.id, "a");
console.log("Test unione import superati");
const r4 = await import("../js/regole.js");
const o4 = new Date(2026, 10, 15);
assert.equal(r4.urgenzaCompito({ stato: "Da fare", scadenza: "2026-11-14" }, o4), "scaduto");
assert.equal(r4.urgenzaCompito({ stato: "Da fare", scadenza: "2026-11-20" }, o4), "urgente");
assert.equal(r4.urgenzaCompito({ stato: "Preso in carico", scadenza: "2026-12-20", aggiornato: "2026-11-09T10:00:00Z" }, o4), "fermo");
assert.equal(r4.urgenzaCompito({ stato: "In attesa riscontro", scadenza: "2026-12-20", aggiornato: "2026-11-01T10:00:00Z" }, o4), null);
assert.equal(r4.urgenzaCompito({ stato: "Fatto", scadenza: "2026-11-01" }, o4), null);
console.log("Test compiti superati");

// ---------- Scadenziario ----------
{
  const R = await import("../js/regole.js");
  const cli = { id: "x", codice: "C001", forma: "SA", stato: "Attivo", chiusuraEsercizio: "31.12",
    servizi: { contabilita: true, iva: true, stipendi: true, ifTrimestrale: true, avsLainfIpg: true, lpp: true, dichiarazione: true, revisione: true },
    iva: { regime: "Effettivo", periodicita: "Trimestrale" }, giornoPaga: 31,
    mandati: { funzione: { attivo: true, funzioni: [{ ruolo: "Amministratore unico" }] } } };
  const l = R.scadenzeCliente(cli, 2026);
  const per = (s, p) => l.find(o => o.servizio === s && o.periodo === p)?.scadenza;
  const ok = (a, b, n) => { if (a !== b) { console.error("FALLITO", n, a, "≠", b); process.exitCode = 1; } else console.log("ok", n); };
  ok(per("iva", "2026-T1"), "2026-05-30", "IVA T1 = 30.05");
  ok(per("iva", "2026-T2"), "2026-08-29", "IVA T2 = 29.08");
  ok(per("iva", "2026-T3"), "2026-11-29", "IVA T3 = 29.11");
  ok(per("iva", "2025-T4"), "2026-03-01", "IVA T4 2025 = 01.03.2026");
  ok(per("ivaRiconciliazione", "2025"), "2026-08-28", "Riconciliazione IVA 2025 = 28.08.2026");
  ok(per("contabilita", "2026-10"), "2026-11-20", "Contabilità ottobre = 20.11");
  ok(per("contabilita", "2025-12"), "2026-01-20", "Contabilità dicembre 2025 = 20.01.2026");
  ok(per("stipendi", "2026-02"), "2026-02-28", "Stipendi febbraio con paga il 31 = 28.02");
  ok(per("ifTrimestrale", "2026-T1"), "2026-04-10", "IF T1 = 10.04");
  ok(per("ifTrimestrale", "2026-T3"), "2026-10-10", "IF T3 = 10.10");
  ok(l.some(o => o.servizio === "ifTrimestrale" && o.periodo.endsWith("T4")), false, "IF T4 non separato");
  ok(per("ifAnnuale", "2025"), "2026-01-31", "IF conguaglio 2025 = 31.01.2026");
  ok(per("avsLainfIpg", "2025"), "2026-01-30", "AVS 2025 = 30.01.2026");
  ok(per("lpp", "2027"), "2026-12-31", "LPP salari 2027 = 31.12.2026");
  ok(per("dichiarazione", "2025"), "2026-06-30", "Dichiarazione 2025 = 30.06.2026");
  ok(per("assemblea", "2025"), "2026-06-30", "Assemblea 2025 = 30.06.2026");
  const rev = l.find(o => o.servizio === "revisione" && o.periodo === "2025");
  ok(rev?.scadenza + "/" + rev?.avvisoDal, "2026-06-30/2026-03-31", "Revisione: allerta 31.03, entro 30.06");
  // anno bisestile: T4 2027 + 60 giorni = 29.02.2028
  ok(R.scadenzeCliente(cli, 2028).find(o => o.servizio === "iva" && o.periodo === "2027-T4")?.scadenza, "2028-02-29", "IVA T4 2027 = 29.02.2028");
  // chiusura al 30.06
  const c2 = { ...cli, chiusuraEsercizio: "30.06" };
  ok(R.scadenzeCliente(c2, 2026).find(o => o.servizio === "assemblea" && o.periodo === "2026")?.scadenza, "2026-12-31", "Assemblea con chiusura 30.06 = 31.12");
  // persona fisica: niente assemblea né revisione; cliente cessato: nulla
  ok(R.scadenzeCliente({ ...cli, forma: "Persona fisica" }, 2026).some(o => o.servizio === "assemblea" || o.servizio === "revisione"), false, "Persona fisica senza assemblea");
  ok(R.scadenzeCliente({ ...cli, stato: "Cessato" }, 2026).length, 0, "Cliente cessato senza scadenze");
  // urgenza
  const oggi = new Date(2026, 10, 15);
  const u = (data, annuale, stato = "Da fare", avvisoDal) => R.urgenzaScadenza({ data, annuale, stato, avvisoDal }, oggi);
  ok(u("2026-11-14", false), "scaduto", "scaduta ieri");
  ok(u("2026-11-20", false), "urgente", "entro 5 giorni");
  ok(u("2026-11-21", false), null, "6 giorni: nessun avviso");
  ok(u("2026-12-10", true), "preavviso", "annuale entro 30 giorni");
  ok(u("2026-11-01", false, "Fatto"), null, "fatta");
  ok(u("2027-06-30", true, "Da fare", "2026-11-01"), "preavviso", "revisione dopo data di allerta");
  const pr = R.conStato({ scadenza: "2026-06-30" }, { stato: "Prorogato", nuovaData: "2026-12-31" });
  ok(pr.data, "2026-12-31", "proroga sposta la data");
}

// ---------- Presenze ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  ok(R.pasqua(2026), "2026-04-05", "Pasqua 2026 = 05.04");
  ok(R.pasqua(2027), "2027-03-28", "Pasqua 2027 = 28.03");
  ok(R.pasqua(2025), "2025-04-20", "Pasqua 2025 = 20.04");
  const f = R.festiviTicino(2026);
  ok(Object.keys(f).length, 15, "15 festivi in Ticino");
  ok([f["2026-04-06"], f["2026-05-14"], f["2026-05-25"], f["2026-06-04"]], ["Lunedì di Pasqua", "Ascensione", "Lunedì di Pentecoste", "Corpus Domini"], "festivi mobili 2026");
  ok(f["2026-04-03"], undefined, "Venerdì Santo non festivo");
  ok(R.minutiDovuti({ oreSettimanali: 42 }, "2026-11-16"), 504, "42 h settimanali = 8h24 al giorno");
  ok(R.minutiDovuti({ oreSettimanali: 42, percentuale: 50 }, "2026-11-16"), 252, "50%");
  ok(R.minutiDovuti({}, "2026-11-15"), 0, "domenica");
  ok(R.minutiDovuti({}, "2026-12-08"), 0, "Immacolata");
  ok([R.parseOre("8:30"), R.parseOre("8.5"), R.parseOre("8,25"), R.parseOre("8h"), R.parseOre("7h45"), R.parseOre("90m"), R.parseOre("")], [510, 510, 495, 480, 465, 90, null], "lettura ore");
  ok([isNaN(R.parseOre("25:00")), isNaN(R.parseOre("8:75")), isNaN(R.parseOre("abc"))], [true, true, true], "ore non valide");
  // settimana 16–20.11.2026, 42h: lun 9h, mar 8h, mer vacanza, gio mezza vacanza + 4h, ven vuoto (passato)
  const pres = { "2026-11-16": { minuti: 540 }, "2026-11-17": { minuti: 480 }, "2026-11-18": { assenza: "Vacanza" }, "2026-11-19": { minuti: 240, assenza: "Vacanza mezza giornata" } };
  const r = R.riepilogoPresenze(pres, { oreSettimanali: 42 }, "2026-11-16", "2026-11-22", "2026-11-16", "2026-11-23");
  ok([r.dovute, r.lavorate, r.credito, r.saldo, r.vacanze, r.daCompilare], [2520, 1260, 756, -504, 1.5, 1], "riepilogo settimana");
  ok(R.fmtSaldo(-504), "−8h 24", "saldo negativo");
}

// ---------- Orari di entrata e uscita ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  ok(["8", "8:00", "08.15", "815", "0815", "17:30", ""].map(R.parseOrario), [480, 480, 495, 495, 495, 1050, null], "lettura orari");
  ok(["25:00", "8:60", "abc", "8:5"].map(v => Number.isNaN(R.parseOrario(v))), [true, true, true, true], "orari non validi");
  ok(R.minutiDaOrari(480, 1050, 60), 510, "08:00–17:30 con 1 h di pausa = 8h30");
  ok(R.minutiDaOrari(480, null, 60), null, "manca l'uscita");
  ok(Number.isNaN(R.minutiDaOrari(1050, 480, 0)), true, "uscita prima dell'entrata");
  ok([R.pausaMinima(330), R.pausaMinima(331), R.pausaMinima(420), R.pausaMinima(421), R.pausaMinima(541)], [0, 15, 15, 30, 60], "pause minime art. 15 LL");
  ok(R.fmtOrario(495), "08:15", "formato orario");
}

// ---------- Vacanze ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  ok(R.giorniLavorativi("2026-12-21", "2027-01-08"), 12, "Natale-Epifania: 12 giorni lavorativi");
  ok(R.giorniLavorativi("2026-11-16", "2026-11-22"), 5, "una settimana = 5 giorni");
  ok(R.giorniRichiesta({ dal: "2026-11-16", al: "2026-11-16", mezza: true }), 0.5, "mezza giornata");
  const v = [{ uid: "a", stato: "Approvata", tipo: "Vacanza", dal: "2026-12-28", al: "2027-01-08" }, { uid: "a", stato: "Richiesta", tipo: "Vacanza", dal: "2026-07-01", al: "2026-07-10" }];
  ok([R.vacanzeUsate(v, "a", 2026), R.vacanzeUsate(v, "a", 2027)], [4, 4], "vacanza a cavallo d'anno");
  const p = R.conVacanze({ "2026-12-29": { minuti: 120 } }, v, "a");
  ok([p["2026-12-28"]?.assenza, p["2026-12-29"]?.minuti, p["2027-01-01"], p["2027-01-06"]], ["Vacanza", 120, undefined, undefined], "vacanze nelle presenze, festivi esclusi, registrazioni rispettate");
}

// ---------- Periodi ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  ok(R.periodoDi("settimana", "2026-11-15"), { da: "2026-11-09", a: "2026-11-15", etichetta: "09.11 – 15.11.2026" }, "settimana");
  ok([R.periodoDi("trimestre", "2026-11-15").da, R.periodoDi("trimestre", "2026-11-15").a], ["2026-10-01", "2026-12-31"], "trimestre");
  ok(R.periodoDi("mese", "2026-02-10").a, "2026-02-28", "fine febbraio");
  ok(R.spostaPeriodo("trimestre", "2026-11-01", 1), "2027-02-01", "trimestre successivo");
  ok(R.colonnePeriodo("anno", "2026-01-01", "2026-12-31").length, 12, "12 mesi");
  ok(R.colonnePeriodo("trimestre", "2026-10-01", "2026-12-31")[0], { da: "2026-10-01", a: "2026-10-04", etichetta: "01.10" }, "prima settimana del trimestre");
  ok([R.statoCopertura(38, 40), R.statoCopertura(33, 40), R.statoCopertura(20, 40), R.statoCopertura(5, 0)], ["ok", "urgente", "scaduto", null], "copertura");
}
{
  const R = await import("../js/regole.js");
  const c = R.coloriUtenti([{ id: "b", creato: "2026-02" }, { id: "a", creato: "2026-01" }, { id: "c", colore: 1 }]);
  const ok = (a, b, n) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error("FALLITO", n, a, b); process.exitCode = 1; } else console.log("ok", n); };
  ok([c.c, c.a, c.b], ["#3F78B5", "#C4683A", "#36A07A"], "colori: scelto e poi ordine di creazione");
}

// ---------- Pratiche ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  const oggi = new Date(2026, 10, 15);
  const u = (p) => R.urgenzaPratica({ fase: "In attesa dell'ente", ...p }, oggi);
  ok(u({ prossimoControllo: "2026-11-14" }), "sollecitare", "controllo passato: sollecitare");
  ok(u({ prossimoControllo: "2026-11-17" }), "oggi", "controllo entro 2 giorni");
  ok(u({ prossimoControllo: "2026-12-01", concludereEntro: "2026-11-10" }), "ritardo", "oltre la conclusione prevista");
  ok(u({ prossimoControllo: "2026-12-01" }), null, "nei tempi");
  ok(R.urgenzaPratica({ fase: "Conclusa", prossimoControllo: "2026-01-01" }, oggi), null, "conclusa");
  ok([R.importoPratica({ fatturazione: { modo: "Forfait", importo: 250 } }, 600), R.importoPratica({ fatturazione: { modo: "A ore" } }, 90), R.importoPratica({ fatturazione: { modo: "A ore", tariffa: 120 } }, 45), R.importoPratica({ fatturazione: { modo: "Non fatturare" } }, 60)],
    [250, 225, 90, 0], "importi: forfait, 1h30 a 150, 45 min a 120, non fatturare");
}

// ---------- Persone fisiche ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  const pf = { id: "p", codice: "C010", forma: "Persona fisica", stato: "Attivo", servizi: { dichiarazione: true }, df: { documenti: { salario: true, conti: true } } };
  const d = R.scadenzeCliente(pf, 2026).find(o => o.servizio === "dichiarazione" && o.periodo === "2025");
  ok([d.scadenza, d.proroghe, d.annuale], ["2026-04-30", ["2026-09-30", "2026-12-31"], true], "DF persona fisica 2025: 30.04.2026, proroghe 30.09 e 31.12");
  ok(R.scadenzeCliente({ ...pf, forma: "SA" }, 2026).find(o => o.servizio === "dichiarazione").scadenza, "2026-06-30", "DF società resta al 30.06");
  ok(R.campiMancanti(pf, 0, null), ["Responsabile", "Indirizzo", "Stato mandato Dichiarazione fiscale", "Data di nascita", "Stato civile", "Comune di domicilio fiscale"], "dati mancanti persona fisica");
  ok(R.campiMancanti({ ...pf, df: {} }, 0, null).includes("Documenti per la dichiarazione"), true, "documenti DF da scegliere");
  ok(R.urgenzaScadenza({ data: "2026-04-30", annuale: true, stato: "Da fare" }, new Date(2026, 3, 1)), "preavviso", "preavviso dal 31.03");
}

// ---------- Fatturazione e redditività ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  const t = R.periodiFatturazione("Trimestrale", 2026);
  ok([t.length, t[2].periodo, t[2].da, t[2].a, t[2].etichetta], [4, "2026-T3", "2026-07-01", "2026-09-30", "3° trimestre 2026"], "trimestri");
  ok(R.periodiFatturazione("Mensile", 2026)[1].a, "2026-02-28", "febbraio");
  ok(R.periodiFatturazione("Annuale", 2026)[0], { periodo: "2026", da: "2026-01-01", a: "2026-12-31", etichetta: "2026", quota: 1 }, "annuale");
  // forfait trimestrale 550 (2200/4), tariffa 150: 3h = 450 ok; 4h = 600 (+9%) al limite; 5h = 750 in perdita
  ok(R.redditivita(550, 180, 150).esito, "ok", "3 ore su 550: redditizio");
  ok([R.redditivita(550, 240, 150).esito, R.redditivita(550, 240, 150).margine], ["urgente", -50], "4 ore: al limite, -50");
  ok(R.redditivita(550, 300, 150).esito, "scaduto", "5 ore: in perdita");
  ok([R.redditivita(550, 300, 150).tariffaEffettiva, R.redditivita(550, 300, 150).minutiPreventivati], [110, 220], "tariffa effettiva 110 CHF/h, 3h40 preventivate");
  ok(R.redditivita(550, 300, 150, 240).percOre, 125, "ore preventivate indicate: 125%");
  ok([R.tipoFatturazione({ praticaId: "x" }), R.tipoFatturazione({ fatturabile: false }), R.tipoFatturazione({ fatturabile: true, extra: true }), R.tipoFatturazione({ fatturabile: true })], ["pratica", "non", "extra", "mandato"], "tipo di fatturazione");
}

// ---------- Intestazione fiduciaria ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  const c = { codice: "C009", forma: "SA", idi: "x", responsabile: "x", indirizzo: "x", npa: "x", localita: "x", chiusuraEsercizio: "31.12", servizi: { contabilita: true },
    mandati: { intestazione: { attivo: true, stato: "Firmato aggiornato", tipoTitoli: "Azioni", numero: 100 } } };
  ok(R.TIPI_MANDATO.map(([k]) => k), ["contabilita", "stipendi", "dichiarazione", "funzione", "domiciliazione", "intestazione"], "sei mandati (stipendi e dichiarazione fiscale separati)");
  ok(R.campiMancanti(c, 1, null), ["Contratto fiduciario"], "manca il contratto fiduciario firmato");
  ok(R.mandatiDi({ servizi: {} }).intestazione.attivo, false, "dati vecchi: intestazione non attiva");
  ok(R.budgetTotale(R.mandatiDi({ mandati: { intestazione: { attivo: true, budget: 1500 }, contabilita: { attivo: true, budget: 2200 } } })), 3700, "budget con intestazione");
}

// ---------- Onorario, ore previste e tariffe ----------
{
  const R = await import("../js/regole.js");
  const ok = (a, b, n) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { console.error("FALLITO", n, x, "≠", y); process.exitCode = 1; } else console.log("ok", n); };
  ok(R.minutiPrevisti(2200), 880, "onorario 2'200 a 150/h = 14h40 previste");
  ok(R.minutiPrevisti(2200, 200), 660, "con tariffa concordata 200/h = 11h00");
  const mm = { contabilita: { tariffa: null } }, tu = { seo: 190 };
  ok([R.tariffaOra({ autoreUid: "seo" }, mm, tu), R.tariffaOra({ autoreUid: "anna" }, mm, tu), R.tariffaOra({ autoreUid: "seo" }, { contabilita: { tariffa: 170 } }, tu)], [190, 150, 170], "tariffa: titolare 190, collaboratore 150, concordata 170");
  ok(R.valoreOra({ autoreUid: "seo", minuti: 90 }, mm, tu), 285, "1h30 del titolare = 285");
  const es = R.esitoMandato(550, 300, 150 * 3 + 190 * 2, R.minutiPrevisti(550));
  ok([es.valore, es.margine, es.minutiPreventivati, es.esito], [830, -280, 220, "scaduto"], "trimestre 550: 3h a 150 + 2h a 190 = 830, in perdita");
}

// spese
{
  const tst = (c, m) => { assert.ok(c, m); console.log("ok " + m); };
  const R = await import("../js/regole.js");
  tst(R.importoKm(56) === 42, "56 km × 0.75 = 42.00");
  tst(R.importoKm(13) === 9.75, "13 km × 0.75 = 9.75");
  tst(R.importoKm(7) === 5.25, "7 km × 0.75 = 5.25");
  const t = R.totaliSpese([{ categoria: "pasto", importo: 86.5 }, { categoria: "emolumenti", importo: 50 }, { categoria: "posta", importo: 6.5 }]);
  tst(t.tot === 143 && t.iva === 93 && t.fuoriIva === 50, "totali spese con e senza IVA");
}

// richieste in sospeso dei compiti
{
  const tst = (c, m) => { assert.ok(c, m); console.log("ok " + m); };
  const R = await import("../js/regole.js");
  const k = { richieste: [{ a: "Cliente", ricevutaIl: "2026-11-10" }, { a: "Banca", sollecitareIl: "2026-11-16" }, { a: "Ufficio", sollecitareIl: "2026-11-20" }] };
  const s = R.statoRichieste(k, "2026-11-16");
  tst(s.tot === 3 && s.aperte === 2 && s.ricevute === 1 && s.daSollecitare === 1, "stato richieste: 3 totali, 2 aperte, 1 da sollecitare");
  tst(R.tipoPraticaDa("Fare il reclamo delle tasse del cliente X") === "Reclamo / ricorso", "tipo pratica dal testo: reclamo");
  tst(R.tipoPraticaDa("Telefonare") === "Altro", "tipo pratica dal testo: altro");
}

// tempo parziale su meno giorni (es. 80% da lunedì a giovedì)
{
  const tst = (c, m) => { assert.ok(c, m); console.log("ok " + m); };
  const R = await import("../js/regole.js");
  const laura = { oreSettimanali: 42, percentuale: 80, giorniLavoro: [0, 1, 2, 3], giorniVacanza: 25 };
  tst(R.minutiDovuti(laura, "2026-11-16") === 504, "80% su 4 giorni: lunedì 8h24 (504 min)");
  tst(R.minutiDovuti(laura, "2026-11-20") === 0, "80% lu–gi: venerdì 0");
  tst(R.minutiDovuti({ oreSettimanali: 42, percentuale: 100 }, "2026-11-20") === 504, "tempo pieno: venerdì 8h24");
  tst(R.minutiDovuti({ oreSettimanali: 42, percentuale: 50 }, "2026-11-20") === 252, "50% su 5 giorni: 4h12");
  tst(R.dirittoVacanze(laura) === 20, "diritto vacanze 25 su 4 giorni = 20");
  tst(R.dirittoVacanze({ giorniVacanza: 25, percentuale: 50 }) === 25, "50% su 5 giorni: 25 giorni");
  tst(R.giorniLavorativi("2026-11-16", "2026-11-22", laura) === 4, "settimana di Laura: 4 giorni");
  tst(R.giorniRichiesta({ dal: "2026-11-16", al: "2026-11-22" }, laura) === 4, "una settimana di vacanza consuma 4 giorni a Laura");
  tst(R.fmtGiorniLavoro(laura) === "lu–gi" && R.fmtGiorniLavoro({}) === "lu–ve", "etichetta giorni di lavoro");
}

// date scritte in modi diversi
{
  const tst = (c, m) => { assert.ok(c, m); console.log("ok " + m); };
  const R = await import("../js/regole.js");
  const y = new Date().getFullYear();
  for (const [s, atteso] of [["20.11.2026", "2026-11-20"], ["20/11/26", "2026-11-20"], ["20-11-2026", "2026-11-20"], ["20 11 2026", "2026-11-20"], ["20,11,2026", "2026-11-20"],
    ["20112026", "2026-11-20"], ["201126", "2026-11-20"], ["3.2.2027", "2027-02-03"], ["20.11.", `${y}-11-20`], ["20.11", `${y}-11-20`], ["2026-11-20", "2026-11-20"]])
    tst(R.parseData(s) === atteso, `data «${s}» → ${atteso}`);
  for (const s of ["31.02.2026", "abc", "2026", "20.13.2026", "1.2.3"]) tst(R.parseData(s) === null, `data non valida «${s}»`);
}

// fatturazione bimestrale
{
  const tst = (c, m) => { assert.ok(c, m); console.log("ok " + m); };
  const R = await import("../js/regole.js");
  const p = R.periodiFatturazione("Bimestrale", 2026);
  tst(p.length === 6 && p[0].da === "2026-01-01" && p[0].a === "2026-02-28" && p[5].da === "2026-11-01" && p[5].a === "2026-12-31", "bimestrale: 6 periodi da gen–feb a nov–dic");
  tst(p[2].periodo === "2026-B3" && p[2].etichetta.includes("2026"), "bimestrale: codice e nome del periodo");
  tst(R.FREQ_FATTURAZIONE.includes("Bimestrale"), "bimestrale tra le scelte");
}
{
  const R = await import("../js/regole.js"); const { mandatoDiRegistrazione } = await import("../js/mandati.js").catch(() => ({}));
  const tst = (c, m) => { assert.ok(c, m); console.log("ok " + m); };
  const c = { mandati: { contabilita: { attivo: true, stato: "Da aggiornare", dataFirma: "2020-01-01", budget: 2400 }, stipendi: { attivo: true, budget: 1200, stato: "Firmato aggiornato" } } };
  const mm = R.mandatiDi(c);
  tst(mm.stipendi.attivo && mm.stipendi.budget === 1200, "stipendi: mandato con onorario proprio");
  tst(mm.stipendi.stato === "Da aggiornare" && mm.stipendi.dataFirma === "2020-01-01", "stipendi: stato e firma presi dalla contabilità");
  tst(!R.daAggiornare(mm.stipendi) && R.daAggiornare(mm.contabilita), "stipendi: non conta due volte come mandato da aggiornare");
  tst(R.budgetTotale(mm) === 3600, "stipendi: nel totale onorari (2'400 + 1'200 = 3'600)");
  tst(!R.mandatiDi({ mandati: { contabilita: { attivo: true } } }).stipendi.attivo, "stipendi: spento se non attivato");
  tst(R.freqMandato("stipendi", {}) === "Trimestrale", "stipendi: fatturazione di base trimestrale");
  if (mandatoDiRegistrazione) {
    tst(mandatoDiRegistrazione({ attivita: "stipendi", mandato: "contabilita" }, mm) === "stipendi", "ore stipendi → mandato stipendi se attivo");
    tst(mandatoDiRegistrazione({ attivita: "stipendi", mandato: "contabilita" }, R.mandatiDi({ mandati: { contabilita: { attivo: true } } })) === "contabilita", "ore stipendi → contabilità se stipendi non attivo");
  }
}
{
  const R = await import("../js/regole.js");
  const tst = (c, m) => { assert.ok(c, m); console.log("ok " + m); };
  tst(R.senzaOre("funzione") && R.senzaOre("domiciliazione") && R.senzaOre("intestazione") && !R.senzaOre("contabilita") && !R.senzaOre("stipendi"), "senza ore previste: funzione, domiciliazione, intestazione");
  tst(R.tfDiMandato("mandato", "funzione") === "extra" && R.tfDiMandato("non", "domiciliazione") === "non" && R.tfDiMandato("mandato", "contabilita") === "mandato", "ore su funzione/domiciliazione fatturate come extra");
}

// pronto da fatturare
{
  const tst = (n, v) => { if (!v) { console.error("FALLITO", n); process.exitCode = 1; } else console.log("ok", n); };
  const { fineDelPeriodo, lavoriDelPeriodo, prontoDaFatturare } = await import("../js/regole.js");
  tst("fine periodo T4", fineDelPeriodo("2026-T4") === "2026-12-31");
  tst("fine periodo mese", fineDelPeriodo("2026-02") === "2026-02-28");
  tst("fine periodo S1", fineDelPeriodo("2026-S1") === "2026-06-30");
  tst("fine periodo anno", fineDelPeriodo("2025") === "2025-12-31");
  const p = { da: "2026-10-01", a: "2026-12-31" };
  const sc = [{ servizio: "contabilita", periodo: "2026-T4", stato: "Fatto" }, { servizio: "iva", periodo: "2026-T4", stato: "Da fare" },
    { servizio: "stipendi", periodo: "2026-10", stato: "Fatto" }, { servizio: "stipendi", periodo: "2026-11", stato: "Fatto" }, { servizio: "stipendi", periodo: "2026-12", stato: "Fatto" },
    { servizio: "stipendi", periodo: "2026-09", stato: "Da fare" }, { servizio: "ivaRiconciliazione", periodo: "2026", stato: "Da fare" }];
  tst("contabilità: contabilità + IVA del trimestre", lavoriDelPeriodo("contabilita", p, sc).length === 2);
  tst("contabilità non pronta se manca IVA", !prontoDaFatturare("contabilita", p, sc, "2027-01-10").pronto);
  tst("stipendi pronti con i 3 mesi chiusi", prontoDaFatturare("stipendi", p, sc, "2027-01-10").pronto && lavoriDelPeriodo("stipendi", p, sc).length === 3);
  tst("domiciliazione: pronta a periodo finito", prontoDaFatturare("domiciliazione", { da: "2026-01-01", a: "2026-12-31" }, sc, "2027-01-02").pronto && !prontoDaFatturare("domiciliazione", { da: "2026-01-01", a: "2026-12-31" }, sc, "2026-12-08").pronto);
}

// nazione e codice postale
{
  const tst = (n, v) => { if (!v) { console.error("FALLITO", n); process.exitCode = 1; } else console.log("ok", n); };
  const { formatoIndirizzo, erroreCodicePostale } = await import("../js/regole.js");
  tst("Svizzera predefinita: NPA", formatoIndirizzo().npa === "NPA" && formatoIndirizzo().regione === "Cantone");
  tst("Italia: CAP e provincia", formatoIndirizzo("Italia").npa === "CAP" && formatoIndirizzo("Italia").regione === "Provincia (sigla)");
  tst("NPA 6900 ok", erroreCodicePostale("Svizzera", "6900") === null);
  tst("CAP 22100 ok", erroreCodicePostale("Italia", "22100") === null && erroreCodicePostale("Italia", "I-22100") === null);
  tst("CAP a 4 cifre in Italia: errore", !!erroreCodicePostale("Italia", "6900"));
  tst("NPA a 5 cifre in Svizzera: errore", !!erroreCodicePostale("", "22100"));
  tst("Stati Uniti: non controllato", erroreCodicePostale("Stati Uniti", "NY 10001") === null);
}
{
  const tst = (n, v) => { if (!v) { console.error("FALLITO", n); process.exitCode = 1; } else console.log("ok", n); };
  const { siglaNazione, NAZIONI } = await import("../js/regole.js");
  tst("sigla CH predefinita", siglaNazione() === "CH" && siglaNazione("Italia") === "IT" && siglaNazione("Regno Unito") === "GB");
  tst("tutte le nazioni hanno la sigla", NAZIONI.filter(n => n !== "Altra nazione").every(n => siglaNazione(n).length === 2));
}
{
  const tst = (n, v) => { if (!v) { console.error("FALLITO", n); process.exitCode = 1; } else console.log("ok", n); };
  const { mandatiDi, prontoDaFatturare, freqMandato } = await import("../js/regole.js");
  const pf = { forma: "Persona fisica", servizi: { dichiarazione: true }, mandati: { contabilita: { attivo: true, budget: 450, stato: "Firmato aggiornato" } } };
  const m = mandatiDi(pf);
  tst("persona fisica: l'importo passa sulla DF", m.dichiarazione.attivo && m.dichiarazione.budget === 450 && !m.contabilita.attivo);
  const soc = { forma: "SA", servizi: { contabilita: true, dichiarazione: true }, mandati: { contabilita: { attivo: true, budget: 2600 } } };
  tst("società: la DF resta nella contabilità", mandatiDi(soc).contabilita.attivo && !mandatiDi(soc).dichiarazione.attivo);
  tst("DF annuale", freqMandato("dichiarazione", {}) === "Annuale");
  const p = { da: "2025-01-01", a: "2025-12-31" };
  tst("DF 2025 pronta quando depositata", prontoDaFatturare("dichiarazione", p, [{ servizio: "dichiarazione", periodo: "2025", stato: "Fatto", data: "2026-12-31", salvato: true }], "2026-12-08").pronto
    && !prontoDaFatturare("dichiarazione", p, [{ servizio: "dichiarazione", periodo: "2025", stato: "Da fare", data: "2026-12-31" }], "2026-12-08").pronto);
}
