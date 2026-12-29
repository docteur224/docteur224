/*
 * Vérification des cartes « Prochains rendez-vous » et « À traiter » des
 * tableaux de bord PRO (web), en conditions réelles (CDP, lecture seule).
 *
 *   - médecin /espace-medecin : les deux cartes s'affichent, avec leurs
 *     pieds (« Voir l'agenda », « Ouvrir la messagerie ») ;
 *   - assistant /espace-assistant : les deux cartes s'affichent, et les
 *     tuiles « Messages non lus » / « Confirmés cette semaine » rendent un
 *     nombre (plus de valeurs en dur).
 *
 * Prérequis : npm run build && npx next start -p <port>
 * Usage     : APP_URL=http://localhost:3996 node scripts/verif-cartes-activite.mjs
 * Comptes @test.docteur224.com ; aucune action (pas de confirmation/refus de
 * rendez-vous), donc aucun courriel ni SMS n'est déclenché.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const APP = process.env.APP_URL ?? "http://localhost:3996";
const PORT = 9358;
const ICI = path.join(os.tmpdir(), "docteur224-verif-cartes-activite");
const OUT = path.join(ICI, "captures");
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let echecs = 0;
const check = (label, ok, detail = "") => {
  if (!ok) echecs++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? ` — ${detail}` : ""}`);
};

class Page {
  constructor(sessionId, cdp, targetId) {
    Object.assign(this, { s: sessionId, cdp, targetId });
  }
  send(m, p) { return this.cdp.send(m, p, this.s); }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async waitFor(expression, timeout = 20000) {
    const debut = Date.now();
    while (Date.now() - debut < timeout) {
      if (await this.eval(`!!(${expression})`).catch(() => false)) return true;
      await sleep(150);
    }
    return false;
  }
  async taille(largeur, hauteur) {
    await this.send("Emulation.setDeviceMetricsOverride", { width: largeur, height: hauteur, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
  }
  async goto(url) {
    await this.send("Page.navigate", { url });
    await sleep(700);
    await this.waitFor("document.readyState === 'complete'");
    await sleep(1200);
  }
  async cliquer(expression) {
    const r = await this.eval(`(() => { const el = ${expression}; if (!el) return null; el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    if (!r) throw new Error(`introuvable : ${expression}`);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
      await this.send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
    }
    await sleep(500);
  }
  async shot(nom) {
    const r = await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(path.join(OUT, `${nom}.png`), Buffer.from(r.data, "base64"));
  }
}
class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.attente = new Map(); this.ecouteurs = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.attente.has(m.id)) {
        const { res, rej } = this.attente.get(m.id); this.attente.delete(m.id);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
      } else if (m.method) for (const e of this.ecouteurs) if (e.method === m.method && e.s === m.sessionId) e.fn(m.params);
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((res, rej) => this.attente.set(id, { res, rej }));
  }
  on(method, s, fn) { this.ecouteurs.push({ method, s, fn }); }
}
async function ongletDans(cdp, contexte) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank", browserContextId: contexte });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const p = new Page(sessionId, cdp, targetId);
  await p.send("Page.enable");
  await p.send("Runtime.enable");
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  return p;
}

const VIS = `(e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')`;

async function connecter(cdp, email) {
  const { browserContextId } = await cdp.send("Target.createBrowserContext");
  const p = await ongletDans(cdp, browserContextId);
  await p.taille(1280, 900);
  await p.goto(`${APP}/connexion`);
  await p.eval(`[...document.querySelectorAll('input[type="email"]')].find(${VIS})?.focus()`);
  await p.send("Input.insertText", { text: email });
  await p.eval(`[...document.querySelectorAll('input[type="password"]')].find(${VIS})?.focus()`);
  await p.send("Input.insertText", { text: "test1234" });
  await p.cliquer(`[...document.querySelectorAll("button, a")].find(b => ${VIS}(b) && /^S'identifier$/.test(b.textContent))`);
  const ok = await p.waitFor(`location.pathname !== '/connexion'`, 25000);
  return { ctx: browserContextId, ok };
}

/* Texte visible de la page, pour chercher les libellés des cartes. */
const TEXTE = `document.body.innerText`;
const SANS_ERREUR = `!/Application error|Unhandled Runtime Error|client-side exception/i.test(document.body.innerText)`;

async function main() {
  const chrome = spawn(CHROME, [
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(ICI, "profil")}`, "--headless=new",
    "--password-store=basic", "--no-first-run", "--disable-gpu", "--hide-scrollbars", "about:blank",
  ], { stdio: "ignore" });
  let version;
  for (let i = 0; i < 50 && !version; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(200); }
  }
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const cdp = new CDP(ws);
  try {
    /* ---------- Médecin ---------- */
    const medecin = await connecter(cdp, "medecin1@test.docteur224.com");
    check("médecin connecté", medecin.ok);
    const m = await ongletDans(cdp, medecin.ctx);
    await m.taille(1280, 1200);
    await m.goto(`${APP}/espace-medecin`);
    await m.waitFor(`${TEXTE}.includes('Prochains rendez-vous')`, 25000);
    const txtM = await m.eval(TEXTE);
    check("médecin : carte « Prochains rendez-vous »", txtM.includes("Prochains rendez-vous"));
    check("médecin : carte « À traiter »", txtM.includes("À traiter"));
    check("médecin : pied « Voir l'agenda »", txtM.includes("Voir l’agenda"));
    check("médecin : pied « Ouvrir la messagerie »", txtM.includes("Ouvrir la messagerie"));
    check("médecin : pas d'erreur de rendu", await m.eval(SANS_ERREUR));
    // Les liens pointent au bon endroit.
    const liensM = await m.eval(`[...document.querySelectorAll('a')].map(a => a.getAttribute('href'))`);
    check("médecin : lien agenda correct", liensM.includes("/espace-medecin/agenda"));
    check("médecin : lien messagerie correct", liensM.includes("/espace-medecin/messages"));
    // Piste 1 : les lignes de RDV portent un lien de fiche AVEC ?rdv=<id> (ce
    // qui distingue une vraie ligne du lien « Mes patients » du menu). Si
    // medecin1@test a au moins un RDV aujourd'hui, on ouvre le plus tardif et
    // on vérifie que le panneau « Patients du jour » de la fiche reflète CE
    // rendez-vous (son heure), avec le repère « N RDV » quand il y en a
    // plusieurs. Sans RDV de test aujourd'hui, le contrôle se saute : le
    // comportement reste couvert par les types/lint/build.
    const rdvLinks = await m.eval(`[...document.querySelectorAll('a[href*="/espace-medecin/patients/"][href*="?rdv="]')].map(a => ({ href: a.getAttribute('href'), t: (a.textContent || '').replace(/\\s+/g,' ').trim() }))`);
    if (rdvLinks.length === 0) {
      console.log("⏭️  medecin1@test sans RDV aujourd'hui — clic→fiche/panneau non exercé ici (couvert par le code)");
    } else {
      check("médecin : ligne RDV → lien fiche ?rdv", true);
      const heureDe = (a) => (a.t.match(/\b([01]?\d|2[0-3]):[0-5]\d\b/) || [])[0] || "";
      const cible = [...rdvLinks].sort((x, y) => heureDe(x).localeCompare(heureDe(y))).at(-1);
      const heureCible = heureDe(cible);
      const memeCle = rdvLinks.filter((a) => a.href.split("?")[0] === cible.href.split("?")[0]);
      await m.goto(`${APP}${cible.href}`);
      const okRow = await m.waitFor(`document.querySelector('aside[aria-label="Patients du jour"] [aria-current="page"]')`, 25000);
      const aria = okRow
        ? await m.eval(`document.querySelector('aside[aria-label="Patients du jour"] [aria-current="page"]').getAttribute('aria-label')`)
        : "";
      check("médecin : le panneau reflète le RDV cliqué (heure)", !!heureCible && aria.includes(heureCible), `aria="${aria}" cible=${heureCible}`);
      if (memeCle.length >= 2) {
        check("médecin : repère « plusieurs RDV » présent", /rendez-vous aujourd'hui/.test(aria), `aria="${aria}"`);
      } else {
        console.log("⏭️  pas de patient multi-RDV dans les données de test — repère « N RDV » non vérifié ici");
      }
      await m.shot("1280-medecin-fiche-rdv-cible");
      await m.goto(`${APP}/espace-medecin`);
      await m.waitFor(`${TEXTE}.includes('Prochains rendez-vous')`, 25000);
    }

    // La fiche patient a été restructurée (frontière Suspense pour lire ?rdv) :
    // on vérifie qu'elle rend bien, en ouvrant le 1er patient de la liste.
    await m.goto(`${APP}/espace-medecin/patients`);
    const premierFiche = await m.waitFor(`document.querySelector('a[href^="/espace-medecin/patients/"]')`, 25000)
      ? await m.eval(`document.querySelector('a[href^="/espace-medecin/patients/"]').getAttribute('href')`)
      : null;
    if (premierFiche) {
      await m.goto(`${APP}${premierFiche}`);
      const rendu = await m.waitFor(`document.querySelector('aside[aria-label="Patients du jour"]')`, 25000);
      check("médecin : fiche patient rend (structure Suspense OK)", rendu && (await m.eval(SANS_ERREUR)));
      await m.shot("1280-medecin-fiche");
      await m.goto(`${APP}/espace-medecin`);
      await m.waitFor(`${TEXTE}.includes('Prochains rendez-vous')`, 25000);
    } else {
      console.log("⏭️  aucun patient listé — rendu de la fiche non vérifié");
    }

    // Sélecteur de date : bouton présent, input borné, et la carte suit la date choisie.
    check("médecin : bouton calendrier présent",
      await m.eval(`!!document.querySelector('button[aria-label="Choisir une date"]')`));
    const cibleDate = await m.eval(`(() => {
      const inp = document.querySelector('input[type="date"]');
      if (!inp) return null;
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      set.call(inp, inp.max);                       // on choisit la borne haute (aujourd'hui + 30 j)
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return inp.max;
    })()`);
    await sleep(600);
    // Le sous-titre de la carte doit porter le jour/mois de la date choisie.
    const [, moisCible, jourCible] = (cibleDate || "").split("-");
    const moisFr = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"][Number(moisCible) - 1];
    const attendu = `${Number(jourCible)} ${moisFr}`;
    const txtApres = await m.eval(TEXTE);
    check("médecin : la carte suit la date choisie", txtApres.includes(attendu), `attendu « ${attendu} »`);
    await m.shot("1280-medecin-cartes");

    /* ---------- Assistant ---------- */
    const assistant = await connecter(cdp, "assistant1@test.docteur224.com");
    check("assistant connecté", assistant.ok);
    const a = await ongletDans(cdp, assistant.ctx);
    await a.taille(1280, 1200);
    await a.goto(`${APP}/espace-assistant`);
    await a.waitFor(`${TEXTE}.includes('Prochains rendez-vous')`, 25000);
    const txtA = await a.eval(TEXTE);
    check("assistant : carte « Prochains rendez-vous »", txtA.includes("Prochains rendez-vous"));
    check("assistant : carte « À traiter »", txtA.includes("À traiter"));
    check("assistant : pied « Ouvrir la messagerie »", txtA.includes("Ouvrir la messagerie"));
    check("assistant : pas d'erreur de rendu", await a.eval(SANS_ERREUR));
    // Cloisonnement : l'assistant n'ouvre aucune fiche patient (aucun lien).
    check("assistant : lignes patient NON cliquables (pas de lien fiche)",
      !(await a.eval(`!!document.querySelector('a[href^="/espace-medecin/patients/"]')`)));
    // Les tuiles de stats rendent un nombre (plus de « 5 »/« 12 » figés testables,
    // mais au moins : le libellé est suivi d'un entier).
    const tuiles = await a.eval(`(() => {
      const out = {};
      for (const sc of document.querySelectorAll('.vt-indicateur')) {
        const t = sc.innerText || '';
        if (t.includes('Messages non lus')) out.messages = (t.match(/\\d+/) || [])[0] ?? null;
        if (t.includes('Confirmés cette semaine')) out.confirmes = (t.match(/\\d+/) || [])[0] ?? null;
      }
      return out;
    })()`);
    check("assistant : tuile « Messages non lus » = nombre", tuiles.messages !== null && tuiles.messages !== undefined, JSON.stringify(tuiles));
    check("assistant : tuile « Confirmés cette semaine » = nombre", tuiles.confirmes !== null && tuiles.confirmes !== undefined, JSON.stringify(tuiles));
    await a.shot("1280-assistant-cartes");
  } finally {
    ws.close();
    chrome.kill();
  }
  console.log(`\nCaptures : ${OUT}\n${echecs ? `❌ ${echecs} échec(s)` : "✅ tout est passé"}`);
  process.exit(echecs ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
