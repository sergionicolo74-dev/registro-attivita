# Gestionale studio – riferimento

Aggiornato al 08.12.2026. Tutto quello che serve sapere per usare, gestire e collegare il gestionale dello studio (ContaPlus). Per le idee e i lavori futuri vedi "Gestionale studio – sviluppi futuri".

## 1. Accesso e indirizzi

| Cosa | Indirizzo / dato |
| --- | --- |
| Gestionale (uso quotidiano) | https://sergionicolo74-dev.github.io/registro-attivita/gestionale/ |
| Versione di prova con dati finti | stesso indirizzo + `?env=demo` (qualsiasi password; email che inizia con "anna" = utente che fattura, "marco" = utente normale, altre = amministratore) |
| Database e utenti | console.firebase.google.com, progetto **gestionale-studio** (non toccare il progetto di prova "attivita-88590") |
| Codice | GitHub, repository sergionicolo74-dev/registro-attivita, rami main e gestionale-v2 |
| Aggiornamenti | dopo ogni modifica: ricaricare la pagina con Ctrl+F5 |

Ogni persona entra con la propria email e password. Gli utenti li crea solo l'amministratore (pagina Utenti + Firebase Authentication).

## 2. Ruoli e permessi

| Ruolo | Cosa vede e fa |
| --- | --- |
| Amministratore (Seo) | Tutto: anagrafica completa, mandati e onorari, KYC, Utenti, Importa dati, Situazione di partenza, annullare fatture |
| Utente con fatturazione | In più: pagine Fatturazione e Report, tutte le ore e le spese, rettifiche dei minuti da fatturare, bozze ed emissione delle fatture |
| Utente | Le proprie ore, presenze, spese e vacanze; tutti i compiti dello studio; scadenze e pratiche; può compilare "Servizi e scadenze" dei clienti. Non vede onorari, importi, ore degli altri |
| Back-office | Utente che non registra le ore di routine, solo i lavori speciali |

Regole fisse: dati KYC e fiduciante solo amministratori; numero dei documenti d'identità e numero AVS non si registrano mai; il motivo delle assenze non si registra; le pratiche private restano private.

## 3. Le pagine

| Pagina | A cosa serve |
| --- | --- |
| Dashboard | Ore, presenze, compiti; per chi fattura ricavi e budget annuo (fatturato, mancante, extra oltre budget) |
| Clienti | Anagrafica: dati, persone collegate, mandati, servizi e scadenze, compiti, cartella documenti. Esporta elenco (Excel/CSV) |
| Mandati | Mandati firmati da aggiornare, onorari per tipo |
| Registro ore | Inserimento rapido: cliente + "Che lavoro è?" (Consulenza · Contabilità nel mandato · Stipendi nel forfait · Non fatturabile · pratiche aperte). Cliente S000 = lavori interni. Scheda Spese con ricevute |
| Scadenziario | Scadenze calcolate dai servizi: P = prorogata, … = in attesa / da depositare, ▶ = in corso |
| Compiti | Colonne Assegnati / Presi in carico / In attesa; viste Assegnati a me, Delegati da me, Tutto lo studio; filtri cliccabili (nuovi, urgenti, scaduti, entro 5 giorni) |
| Pratiche | Lavori fuori mandato (reclami, permessi, rateizzazioni) con fasi e controlli |
| Fatturazione | Unico posto dove si fattura: tempo non fatturato per cliente in minuti, rettifiche, onorari dei periodi chiusi e in anticipo, acconti e loro deduzione, bozza per categoria con periodo, rapporto delle prestazioni, emissione e annullamento |
| Report | Controllo: redditività di ogni mandato sul suo periodo di fatturazione (ultimo chiuso), dettaglio ore, rimborsi spese ai collaboratori, export "Onorari mandati (Excel)" |
| Presenze | Settimana (predefinita), mese, anno; entrata, uscita, pausa con orario; grafico presenza / ore registrate |
| Vacanze | Richieste e piano delle vacanze |
| Utenti | Profili, ruolo, fatturazione, grado %, giorni di lavoro, giorni di vacanza |
| Importa dati / Situazione di partenza | Solo amministratore: importazione anagrafica da Excel; riporto di scadenze, pratiche, compiti e onorari già fatturati prima dell'avvio (15.11.2026) |

## 4. Regole di calcolo

- **Mandati (5):** Contabilità e Tax, Stipendi, Funzione societaria, Domiciliazione, Intestazione fiduciaria. Stipendi ha onorario e budget propri ma lo stesso mandato firmato della contabilità.
- **Compenso fisso:** Funzione societaria, Domiciliazione e Intestazione fiduciaria non hanno ore previste; le ore lavorate su questi mandati si fatturano come extra.
- **Ore previste** (contabilità e stipendi) = onorario annuo ÷ tariffa; tariffa dello studio CHF 150/h, salvo tariffa concordata con il cliente.
- **Fatturazione dei mandati:** mensile, bimestrale, trimestrale (base), semestrale o annuale; importo del periodo = onorario annuo × quota del periodo.
- **Tempo non fatturato:** chi fattura può ridurre i minuti da fatturare o cambiare il tipo di una riga; il tempo inserito non cambia mai. Conta nelle presenze e come costo del mandato, non nei ricavi.
- **IVA in fattura:** 8.1%, arrotondata ai 5 centesimi; clienti all'estero esenti (campo "IVA in fattura" nella scheda). Tasse ed emolumenti anticipati fuori IVA.
- **Spese:** auto CHF 0.75/km; riaddebito al cliente o rimborso al collaboratore.
- **Presenze:** registrazione completa art. 73 OLL 1 (entrata, uscita, pausa con orario). Ore dovute al giorno = ore settimanali × grado ÷ giorni di lavoro. Vacanze = giorni annui × giorni di lavoro ÷ 5, arrotondati a ½.
- **Scadenze:** anno della scadenza ≠ periodo fiscale (la DF 2025 compare nello scadenziario 2026). Società: DF al 30.06 dell'anno dopo; IVA 60 giorni dopo la fine del periodo; riconciliazione IVA 240 giorni dopo la chiusura. Tutti i clienti chiudono al 31.12.
- **Codici:** C001, C002…; S000 = lavori interni. I collegamenti interni usano un identificativo fisso: cambiare codice o nome non rompe nulla.

## 5. Convenzioni dello studio

- Date gg.mm.aaaa; importi 100'000.00.
- **Cartelle dei documenti:** un solo livello. Struttura: `…\ContaPlus Documenti\<Codice> <Ragione sociale>`, es. `C005 Base Camp Europe Sagl`. Mai `ContaPlus Documenti\ContaPlus Documenti`. Il percorso si salva nella scheda cliente (Archivio e fatturazione) e si copia con "Copia percorso".
- Se compaiono cartelle doppie: spostare il contenuto della cartella interna in quella esterna (Ctrl+A, Ctrl+X, su di un livello, Ctrl+V), poi eliminare quella interna vuota. Estraendo uno .zip con "Estrai tutto", togliere dal percorso di destinazione l'ultima parte con lo stesso nome.

## 6. Scambio dati con altri programmi

**Elenco clienti (per cartelle e anagrafiche contabili):** Clienti → "⬇ Excel" o "⬇ CSV". Excel: clienti attivi e sospesi, senza cessati né S000. CSV: solo i clienti attivi, senza righe vuote o di totale in fondo.

Excel (`Clienti_gg.mm.aaaa.xlsx`): colonne Codice, Ragione sociale, IDI.

CSV (`clienti.csv`, per il programma che crea le cartelle; va sul server accanto al .env): separatore punto e virgola, UTF-8 senza BOM, una riga di intestazione:

| Colonna | Contenuto | Esempio |
| --- | --- | --- |
| codice | codice cliente | C001 |
| nome | ragione sociale, o cognome e nome | Esempio Uno SA |
| varianti | altri nomi con cui il cliente compare (nomi precedenti, varianti), separati da \| ; vuoto se nessuno | Esempio 1 SA\|Esempio Uno AG |
| npa | solo cifre: 4 per CH e LI, 5 per IT, DE e FR; vuoto se manca l'indirizzo | 6900 |
| paese | sigla di 2 lettere (CH, LI, IT, DE, FR…); CH se la nazione non è indicata; vuoto se l'NPA è vuoto | CH |

Nomi e varianti sono senza accenti né lettere speciali (Nicolò → Nicolo, Zürich → Zurich). Le varianti vengono dai nomi precedenti salvati nella scheda (importazione o cambio di ragione sociale). Il file modello è "Modello elenco clienti (CSV)" in questo progetto.

**Altri export:** Report → "Onorari mandati (Excel)"; Presenze → "Esporta anno (CSV)"; Fatturazione → "Vedi la fattura" e "Rapporto delle prestazioni" (stampabili in PDF con Ctrl+P).

**Importazione anagrafica:** Importa dati → file Excel con le colonne dell'anagrafica; l'importazione abbina per codice e nome (anche "Nome precedente") e non crea doppioni.

**Elenco completo dei campi della scheda cliente:** documento "Scheda cliente – elenco dei campi" (https://claude.ai/artifact/Kdpj4fDKquzQ3bd9EEFNbp).

## 7. Regole di sicurezza (Firebase → Firestore → Regole)

Le regole in vigore stanno nel file `gestionale/firestore.rules` del repository. Ultime aggiunte (da pubblicare se non ancora fatto):
- **clienti:** gli utenti possono modificare solo i campi di "Servizi e scadenze";
- **registrazioni:** chi ha registrato le ore non può cambiare la rettifica di chi fattura.

Dopo ogni modifica delle regole: premere **Pubblica** e verificare che compaia la nuova data nella colonna a sinistra.

## 8. In sospeso

- Riporto all'anno nuovo delle scadenze rimaste aperte (entro il 31.12.2026), del saldo ore e dei giorni di vacanza.
- Liquidità: import settimanale dell'export Quick Fin (fatture aperte e pagamenti), poi eventualmente file camt della banca. In attesa di un file di esempio.
- Acconti; confronto con l'anno precedente.
- Modelli di lettere, mandati e procure dall'anagrafica (intestazione ContaPlus o cliente; Unicorn in tedesco più avanti). In attesa dei modelli Word.
- Dati IVA da aggiungere alla scheda (numero IVA, metodo, aliquote saldo, conti) se servono al gestionale contabile.
- Numero fattura da Quick Fin; manuale d'uso online ("Guida" nel menu).
