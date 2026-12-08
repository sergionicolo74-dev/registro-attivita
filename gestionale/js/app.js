import { AMBIENTI, ambienteCorrente } from "./config.js";
import * as D from "./data.js";
import { e, avviso } from "./ui.js";
import { vistaClienti, vistaScheda } from "./clienti.js";
import { vistaImporta } from "./importa.js";
import { vistaPartenza } from "./partenza.js";
import { vistaFatturazione } from "./fatturazione.js";
import { controllaAttenzione, numeroAttenzione } from "./attenzione.js";
import { vistaRegistro } from "./registro.js";
import { vistaMandati } from "./mandati.js";
import { vistaCompiti } from "./compiti.js";
import { vistaScadenziario } from "./scadenziario.js";
import { vistaPresenze } from "./presenze.js";
import { vistaUtenti } from "./utenti.js";
import { vistaVacanze } from "./vacanze.js";
import { vistaDashboard } from "./home.js";
import { vistaDirezione } from "./dashboard.js";
import { vistaPratiche } from "./pratiche.js";
import { vistaReport } from "./report.js";

const env = ambienteCorrente();

// Moduli del menu. pronto=false: compare con "in arrivo" (fasi successive del piano).
const MODULI = [
  { id: "dashboard", nome: "Dashboard", pronto: true, gruppo: "Il mio lavoro" },
  { id: "registro", nome: "Registro ore", pronto: true },
  { id: "presenze", nome: "Presenze", pronto: true },
  { id: "compiti", nome: "Compiti", pronto: true },
  { id: "pratiche", nome: "Pratiche", pronto: true },
  { id: "scadenziario", nome: "Scadenziario", pronto: true, gruppo: "", forte: true },
  { id: "clienti", nome: "Clienti", pronto: true, gruppo: "Clienti" },
  { id: "mandati", nome: "Mandati", pronto: true },
  { id: "importa", nome: "Importa dati", pronto: true, admin: true },
  { id: "partenza", nome: "Situazione di partenza", pronto: true, admin: true },
  { id: "fatturazione", nome: "Fatturazione", pronto: true, fatt: true, gruppo: "Amministrazione" },
  { id: "report", nome: "Report", pronto: true, fatt: true },
  { id: "direzione", nome: "Direzione", pronto: true, admin: true },
  { id: "vacanze", nome: "Vacanze", pronto: true, gruppo: "Studio" },
  { id: "utenti", nome: "Utenti", pronto: true, admin: true }
];

async function avvio() {
  if (env !== "produzione") {
    const b = document.getElementById("banner-env");
    b.textContent = "Ambiente: " + AMBIENTI[env].nome; b.hidden = false;
  }
  document.getElementById("login-env").textContent = env === "produzione" ? "Accedi con il tuo account dello studio" : AMBIENTI[env].nome;
  await D.init(env);
  D.onAuth(mostra);
  if (env === "demo") mostra(null);

  document.getElementById("login-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const err = document.getElementById("login-errore"); err.textContent = "";
    try { await D.login(document.getElementById("email").value.trim(), document.getElementById("password").value); }
    catch (x) { err.textContent = "Accesso non riuscito: controlla email e password."; }
  });
  document.getElementById("pw-dimenticata").addEventListener("click", async () => {
    const em = document.getElementById("email").value.trim();
    if (!em) { document.getElementById("login-errore").textContent = "Scrivi prima la tua email."; return; }
    try { await D.recuperaPassword(em); avviso("Ti abbiamo inviato un'email per reimpostare la password."); }
    catch { document.getElementById("login-errore").textContent = "Invio non riuscito."; }
  });
  document.getElementById("esci").addEventListener("click", () => D.logout());
  document.getElementById("nav").addEventListener("click", ev => { if (ev.target.closest("#campanella")) controllaAttenzione(true); });
  document.addEventListener("attenzione-aggiornata", () => disegnaMenu(location.hash.replace(/^#\/?/, "").split("/")[0] || "dashboard"));
  window.addEventListener("hashchange", instrada);
}

function mostra(u) {
  const login = document.getElementById("login"), app = document.getElementById("app");
  if (!u) { app.hidden = true; login.hidden = false; return; }
  login.hidden = true; app.hidden = false;
  document.getElementById("utente-nome").textContent = u.nome;
  document.getElementById("utente-ruolo").textContent = u.ruolo === "admin" ? "Amministratore" : u.ruolo === "utente" ? "Utente" : "Account non abilitato";
  if (!u.ruolo || !u.attivo) {
    document.getElementById("nav").innerHTML = "";
    document.getElementById("vista").innerHTML = `<div class="pannello"><h2>Account non ancora abilitato</h2><p class="tenue">L'accesso è riuscito, ma un amministratore deve ancora assegnarti un ruolo. Il tuo codice utente è <code>${e(u.uid)}</code>.</p></div>`;
    return;
  }
  instrada();
  setTimeout(() => controllaAttenzione(), 600); // riepilogo "Attenzione" all'accesso
}

function disegnaMenu(attivo) {
  const admin = D.isAdmin(), n = numeroAttenzione();
  document.getElementById("nav").innerHTML = `<button type="button" class="campanella${n ? " accesa" : ""}" id="campanella" title="Riepilogo: termini scaduti e in scadenza">🔔 Attenzione${n ? ` <span>${n}</span>` : ""}</button>` + MODULI.filter(m => (!m.admin || admin) && (!m.fatt || D.puoFatturare())).map(m =>
    `${m.gruppo != null ? `<div class="gruppo-menu">${e(m.gruppo)}</div>` : ""}<a href="#/${m.id}" class="${m.id === attivo ? "attivo" : ""}${m.forte ? " forte" : ""}"${m.id === attivo ? ' aria-current="page"' : ""}>${e(m.nome)}${m.pronto ? "" : '<span class="presto">in arrivo</span>'}</a>`).join("");
}

async function instrada() {
  if (!D.utenteCorrente()?.ruolo) return;
  const [, mod = "dashboard", id] = location.hash.replace(/^#/, "").split("/");
  disegnaMenu(mod);
  const vista = document.getElementById("vista");
  const m = MODULI.find(x => x.id === mod);
  try {
    if (mod === "dashboard") await vistaDashboard(vista);
    else if (mod === "clienti" && id) await vistaScheda(vista, decodeURIComponent(id));
    else if (mod === "clienti") await vistaClienti(vista);
    else if (mod === "registro") await vistaRegistro(vista);
    else if (mod === "mandati") await vistaMandati(vista);
    else if (mod === "scadenziario") await vistaScadenziario(vista, id ? decodeURIComponent(id) : null);
    else if (mod === "presenze") await vistaPresenze(vista);
    else if (mod === "fatturazione" && D.puoFatturare()) await vistaFatturazione(vista);
    else if (mod === "report" && D.puoFatturare()) await vistaReport(vista);
    else if (mod === "direzione" && D.isAdmin()) await vistaDirezione(vista);
    else if (mod === "pratiche") await vistaPratiche(vista, id ? decodeURIComponent(id) : null);
    else if (mod === "compiti") await vistaCompiti(vista, id ? decodeURIComponent(id) : null);
    else if (mod === "vacanze") await vistaVacanze(vista);
    else if (mod === "utenti" && D.isAdmin()) await vistaUtenti(vista);
    else if (mod === "importa" && D.isAdmin()) await vistaImporta(vista);
    else if (mod === "partenza" && D.isAdmin()) await vistaPartenza(vista);
    else vista.innerHTML = `<div class="testata"><h1>${e(m?.nome || "Pagina")}</h1></div><div class="pannello vuoto">Questo modulo arriva nelle prossime fasi del piano.</div>`;
  } catch (x) {
    console.error(x);
    vista.innerHTML = `<div class="pannello"><h2>Errore</h2><p class="tenue">${e(x.message || x)}</p></div>`;
  }
  vista.focus();
}

avvio();
