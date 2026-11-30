/*
 * Vérification du pliage / dépliage de la barre latérale (CDP), sur les cinq
 * espaces connectés : patient, médecin, assistant, établissement,
 * administrateur. On rejoue, pour chacun, à 1280 px (ordinateur) :
 *
 *   1. état par défaut = déplié : attribut html[data-sidebar]=deplie, barre
 *      large (~236 px), libellés affichés en ligne à droite des icônes ;
 *   2. clic sur le bouton « Plier » : attribut=plie, barre étroite (< 120 px),
 *      disposition en colonne (icône au-dessus du libellé), état actif
 *      conservé (fond teal-soft), tooltip (title) présent, choix mémorisé
 *      dans localStorage ;
 *   3. navigation en état plié : un lien mène bien à sa page et le pliage
 *      persiste d'une page à l'autre ;
 *   4. clic sur « Déplier » : retour à l'état large ;
 *   5. aucune erreur console sur le parcours.
 *
 * Prérequis : npx next build && npx next start -p <port>
 * Usage     : APP_URL=http://localhost:3996 node scripts/verif-pliage-menu.mjs
 * Comptes de démonstration (@test) ; rien n'est modifié en base.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { EMAIL_PRINCIPAL, exigerMotDePassePrincipal } from "./identifiants.mjs";

const MDP_PRINCIPAL = exigerMotDePassePrincipal();

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const APP = process.env.APP_URL ?? "http://localhost:3996";
const PORT = 9351;
const ICI = path.join(os.tmpdir(), "docteur224-verif-pliage");
const OUT = path.join(ICI, "captures");
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let echecs = 0;
const check = (label, ok, detail = "") => {
  if (!ok) echecs++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? ` — ${detail}` : ""}`);
};

const ASIDE = "document.querySelector('aside')";
const VIS = `(e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')`;
const btn = (re) => `[...${ASIDE}.querySelectorAll('button')].find(b => ${VIS}(b) && ${re}.test(b.getAttribute('aria-label') || ''))`;

class Page {
  constructor(sessionId, cdp, targetId) {
    Object.assign(this, { s: sessionId, cdp, targetId, console: [] });
    cdp.on("Runtime.exceptionThrown", sessionId, (p) =>
      this.console.push(p.exceptionDetails.exception?.description?.split("\n")[0] ?? p.exceptionDetails.text));
    cdp.on("Runtime.consoleAPICalled", sessionId, (p) => {
      if (p.type === "error") this.console.push(p.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 160));
    });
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
    await sleep(250);
  }
  async goto(url) {
    await this.send("Page.navigate", { url });
    await sleep(700);
    await this.waitFor("document.readyState === 'complete'");
    await sleep(800);
  }
  async cliquer(expression) {
    const r = await this.eval(`(() => { const el = ${expression}; if (!el) return null; el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    if (!r) throw new Error(`introuvable : ${expression}`);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
      await this.send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
    }
    await sleep(550);
  }
  async shot(nom) {
    const r = await this.send("Page.captureScreenshot", { format: "png" });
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
  return p;
}
async function remplirVisible(page, selecteur, texte) {
  await page.eval(`[...document.querySelectorAll(${JSON.stringify(selecteur)})].find(${VIS})?.focus()`);
  await page.eval(`(() => { const e = document.activeElement; const p = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    p.call(e, ''); e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await page.send("Input.insertText", { text: texte });
  await sleep(150);
}
async function connecter(cdp, esp) {
  const { email, mdp } = esp;
  // L'admin ne passe pas par le formulaire public (il y est refusé puis
  // renvoyé) : il a son propre écran /espace-admin/connexion.
  const loginUrl = esp.loginUrl ?? "/connexion";
  const boutonRe = esp.bouton ?? "/^S'identifier$/";
  const { browserContextId } = await cdp.send("Target.createBrowserContext");
  const p = await ongletDans(cdp, browserContextId);
  await p.taille(1280, 900);
  await p.goto(`${APP}${loginUrl}`);
  await remplirVisible(p, 'input[type="email"]', email);
  await remplirVisible(p, 'input[type="password"]', mdp);
  await p.cliquer(`[...document.querySelectorAll("button, a")].find(b => ${VIS}(b) && ${boutonRe}.test(b.textContent))`);
  const ok = await p.waitFor(`!/\\/connexion$/.test(location.pathname)`, 25000);
  if (!ok) {
    const diag = await p.eval(`({ url: location.pathname, texte: document.body.innerText.slice(0, 240) })`).catch(() => null);
    console.log(`   ↳ diag connexion ${email} : ${JSON.stringify(diag)}`);
    await p.shot(`echec-connexion-${email.split("@")[0]}`);
  }
  return { ctx: browserContextId, ok };
}

const ESPACES = [
  { nom: "patient", email: "patient1@test.docteur224.com", mdp: "test1234", accueil: "/patient" },
  { nom: "médecin", email: "medecin1@test.docteur224.com", mdp: "test1234", accueil: "/espace-medecin" },
  { nom: "assistant", email: "assistant1@test.docteur224.com", mdp: "test1234", accueil: "/espace-assistant" },
  { nom: "établissement", email: "etab.hopital-donka@test.docteur224.com", mdp: "test1234", accueil: "/espace-etablissement" },
  { nom: "admin", email: EMAIL_PRINCIPAL, mdp: MDP_PRINCIPAL, accueil: "/espace-admin",
    loginUrl: "/espace-admin/connexion", bouton: "/Accéder à la console/" },
];

/* Mesures de la barre et du premier lien de menu (disposition, état actif). */
const MESURES = `(() => {
  const a = ${ASIDE};
  const liens = [...a.querySelectorAll('nav a')];
  const actif = a.querySelector('nav a[aria-current="page"]') || liens[0];
  const i = actif.querySelector('span[aria-hidden]')?.getBoundingClientRect();
  const t = [...actif.querySelectorAll('span')].find(s => !s.hasAttribute('aria-hidden'))?.getBoundingClientRect();
  return {
    attr: document.documentElement.getAttribute('data-sidebar'),
    lmenu: getComputedStyle(document.documentElement).getPropertyValue('--l-menu').trim(),
    largeur: Math.round(a.getBoundingClientRect().width),
    colonne: !!(i && t && t.top >= i.bottom - 1),   // libellé SOUS l'icône
    ligne: !!(i && t && t.left >= i.right - 1),       // libellé À DROITE de l'icône
    actifFond: !!a.querySelector('nav a[aria-current="page"].bg-teal-soft'),
    tooltip: liens.every(l => l.hasAttribute('title')) ,
    tooltipVide: liens.some(l => (l.getAttribute('title') || '') === ''),
    nbLiens: liens.length,
  };
})()`;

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
    for (const esp of ESPACES) {
      const { ctx, ok } = await connecter(cdp, esp);
      check(`${esp.nom} : connecté`, ok);
      if (!ok) continue;
      const p = await ongletDans(cdp, ctx);
      await p.taille(1280, 900);
      await p.goto(`${APP}${esp.accueil}`);
      const prete = await p.waitFor(`${ASIDE} && ${ASIDE}.querySelectorAll('nav a').length > 0`, 25000);
      check(`${esp.nom} : barre latérale présente`, prete);
      if (!prete) continue;

      // 1. État déplié par défaut. (La largeur rapportée par CDP est à
      //    l'échelle du rendu headless ; on asserte la valeur LOGIQUE via
      //    --l-menu, indépendante de cette échelle.)
      const d = await p.eval(MESURES);
      check(`${esp.nom} : déplié par défaut (--l-menu=236px + libellé en ligne)`,
        d.attr === "deplie" && d.lmenu === "236px" && d.ligne && !d.colonne, JSON.stringify(d));
      await p.shot(`${esp.nom}-1-deplie`);
      const largeurDeplie = d.largeur;

      // 2. Plier.
      await p.cliquer(btn(/Plier le menu/));
      await p.waitFor(`document.documentElement.getAttribute('data-sidebar') === 'plie'`, 5000);
      await sleep(400); // fin de transition
      const pl = await p.eval(MESURES);
      check(`${esp.nom} : plié (--l-menu=84px, barre plus étroite, libellé sous l'icône)`,
        pl.attr === "plie" && pl.lmenu === "84px" && pl.largeur < largeurDeplie && pl.colonne && !pl.ligne, JSON.stringify(pl));
      check(`${esp.nom} : plié — état actif conservé (fond teal-soft)`, pl.actifFond);
      check(`${esp.nom} : plié — tooltip (title) sur chaque lien, non vide`, pl.tooltip && !pl.tooltipVide);
      const persiste = await p.eval(`localStorage.getItem('docteur224.menu')`);
      check(`${esp.nom} : choix mémorisé dans localStorage`, persiste === "plie", String(persiste));
      await p.shot(`${esp.nom}-2-plie`);

      // 3. Navigation en état plié vers un SOUS-lien interne à l'espace
      //    (href commençant par l'accueil + "/"), afin de rester dans la
      //    coquille où vit la barre. Le pliage doit persister.
      const cible = await p.eval(`(() => { const a = [...${ASIDE}.querySelectorAll('nav a')].find(a => a.getAttribute('href').startsWith(${JSON.stringify(esp.accueil + "/")})); return a && a.getAttribute('href'); })()`);
      check(`${esp.nom} : un sous-lien interne existe pour le test de navigation`, !!cible, String(cible));
      await p.cliquer(`[...${ASIDE}.querySelectorAll('nav a')].find(a => a.getAttribute('href') === ${JSON.stringify(cible)})`);
      const navOk = await p.waitFor(`location.pathname === ${JSON.stringify(cible)}`, 15000);
      await sleep(500);
      const apresNav = await p.eval(`document.documentElement.getAttribute('data-sidebar')`);
      check(`${esp.nom} : navigation en plié vers ${cible}, pliage conservé`, navOk && apresNav === "plie",
        `${navOk ? "nav ok" : "nav KO"} / ${apresNav}`);

      // 4. Déplier : retour à l'état large.
      await p.cliquer(btn(/Déplier le menu/));
      await p.waitFor(`document.documentElement.getAttribute('data-sidebar') === 'deplie'`, 5000);
      await sleep(400);
      const re = await p.eval(MESURES);
      check(`${esp.nom} : déplié de nouveau (--l-menu=236px + libellé en ligne)`,
        re.attr === "deplie" && re.lmenu === "236px" && re.ligne && !re.colonne, JSON.stringify(re));

      // 5. Console propre.
      check(`${esp.nom} : aucune erreur console`, p.console.length === 0, p.console.slice(0, 2).join(" | "));
    }
  } finally {
    ws.close();
    chrome.kill();
  }
  console.log(`\nCaptures : ${OUT}\n${echecs ? `❌ ${echecs} échec(s)` : "✅ tout est passé"}`);
  process.exit(echecs ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
