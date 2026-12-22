/*
 * Vérification du widget de l'assistant dans Chrome (CDP), ordinateur et
 * téléphone : affichage, streaming, relais humain, articles, clavier, pages
 * exclues. Trois appels réels à Claude. Captures dans le dossier affiché.
 *
 * Même serveur que verif-chatbot.mjs (alertes neutralisées) :
 *   APP_URL=http://localhost:3107 node scripts/verif-chatbot-widget.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
// L'interrupteur basculé ici reste local : la production ne s'allume pas.
import "./chatbot-sans-alerte.mjs";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const APP = process.env.APP_URL ?? "http://localhost:3107";
if (!/^http:\/\/localhost:/.test(APP)) throw new Error("Serveur local uniquement.");
const PORT = 9371;
const ICI = path.join(os.tmpdir(), "docteur224-verif-chatbot");
const OUT = process.env.CAPTURES ?? path.join(ICI, "captures");
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const lire = (c) => env.match(new RegExp(`^${c}=(.*)$`, "m"))?.[1].trim();
const sb = createClient(lire("NEXT_PUBLIC_SUPABASE_URL"), lire("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

let echecs = 0;
const verifier = (nom, ok, detail = "") => {
  if (!ok) echecs++;
  console.log(`${ok ? "✅" : "❌"} ${nom}${ok || detail === "" ? "" : ` — ${JSON.stringify(detail)}`}`);
};

class CDP {
  constructor(ws) {
    this.id = 0; this.attente = new Map(); this.ws = ws; this.erreurs = [];
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) {
        const a = this.attente.get(m.id); this.attente.delete(m.id);
        if (m.error) a.rej(new Error(m.error.message)); else a.res(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        this.erreurs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      }
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((res, rej) => this.attente.set(id, { res, rej }));
  }
}
class Page {
  constructor(cdp, s) { this.cdp = cdp; this.s = s; }
  send(m, p) { return this.cdp.send(m, p, this.s); }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  }
  async attendre(expression, ms = 15000) {
    for (const fin = Date.now() + ms; Date.now() < fin; await sleep(100)) {
      if (await this.eval(`!!(${expression})`).catch(() => false)) return true;
    }
    return false;
  }
  async aller(chemin) {
    await this.send("Page.navigate", { url: APP + chemin });
    await sleep(500);
    await this.attendre("document.readyState === 'complete'");
  }
  /** Vrai clic, au centre : échoue si autre chose recouvre l'élément. */
  async clic(expression) {
    const p = await this.eval(`(() => { const e = ${expression}; if (!e) return null; const b = e.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2, d = document.elementFromPoint(x, y);
      return { x, y, libre: e.contains(d) || !!d?.contains(e) }; })()`);
    if (!p) throw new Error(`introuvable : ${expression}`);
    if (!p.libre) throw new Error(`recouvert : ${expression}`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await this.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", clickCount: 1 });
    }
    await sleep(350);
  }
  async touche(key, code) {
    for (const type of ["keyDown", "keyUp"]) {
      await this.send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code, ...(key === "Enter" && type === "keyDown" ? { text: "\r" } : {}) });
    }
    await sleep(250);
  }
  async photo(nom) {
    await sleep(300);
    const r = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(path.join(OUT, `${nom}.png`), Buffer.from(r.data, "base64"));
  }
}
async function onglet(cdp, mobile, contexte) {
  contexte ??= (await cdp.send("Target.createBrowserContext")).browserContextId;
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank", browserContextId: contexte });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const p = new Page(cdp, sessionId);
  p.contexte = contexte;
  await p.send("Page.enable");
  await p.send("Runtime.enable");
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Emulation.setDeviceMetricsOverride", mobile
    ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }
    : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  if (mobile) await p.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  return p;
}

const BULLE = "document.querySelector('.chat-bulle')";
const PAN = "document.querySelector('.chat-panneau')";
const bouton = (texte) => `[...${PAN}.querySelectorAll('button')].find(b => b.offsetParent && b.textContent.includes(${JSON.stringify(texte)}))`;
const parLabel = (l) => `${PAN}.querySelector('[aria-label="${l}"]')`;
const crees = new Set();
const noterFil = async (p) => {
  const id = await p.eval("fetch('/api/chat/historique').then(r => r.json()).then(d => d.conversation?.id ?? null)");
  if (id) crees.add(id);
  return id;
};
const ecrire = async (p, texte) => {
  await p.eval(`${PAN}.querySelector('textarea').focus()`);
  await p.send("Input.insertText", { text: texte });
};
const DANS_ECRAN = `(() => { const b = ${PAN}.getBoundingClientRect(); return b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1; })()`;

const { data: avant } = await sb.from("chatbot_reglages").select("actif").eq("id", 1).single();
const chrome = spawn(CHROME, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(ICI, "profil")}`,
  "--headless=new", "--no-first-run", "--disable-gpu", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
try {
  let version;
  for (let i = 0; i < 50 && !version; i++) {
    version = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()).catch(() => null);
    if (!version) await sleep(200);
  }
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const cdp = new CDP(ws);

  if (!avant.actif) {
    const e = await onglet(cdp, false);
    await e.aller("/");
    await sleep(4500);
    verifier("éteint : aucune bulle", await e.eval(`!${BULLE}`));
    await sb.from("chatbot_reglages").update({ actif: true }).eq("id", 1);
  }

  const ordinateur = async () => {
    const p = await onglet(cdp, false);
    await p.aller("/centre-aide");
    verifier("ordinateur : bulle affichée", await p.attendre(BULLE));
    await p.photo("web-1-bulle");
    await p.clic(BULLE);
    verifier("panneau ouvert, entier à l'écran", (await p.attendre(PAN)) && (await p.eval(DANS_ECRAN)));
    verifier("trois articles proposés à l'accueil", await p.attendre(`${PAN}.querySelectorAll('.chat-raccourci').length === 3`));
    await p.photo("web-2-accueil");

    await p.clic(bouton("Envoyer un message"));
    await p.photo("web-3-messages");
    await ecrire(p, "Trouve-moi un cardiologue à Conakry");
    await p.touche("Enter", 13);
    verifier("la recherche est annoncée", await p.attendre(`${PAN}.textContent.includes('Recherche en cours')`));
    await p.photo("web-4-recherche");
    await noterFil(p);
    verifier("réponse avec liens vers des fiches", await p.attendre(`${PAN}.querySelector('.chat-msg.ia a[href^="/medecin/"]') && ${PAN}.querySelector('.chat-fil').getAttribute('aria-busy') === 'false'`, 40000));
    verifier("pas de message en double", await p.eval(`${PAN}.querySelectorAll('.chat-msg.visiteur').length === 1 && ${PAN}.querySelectorAll('.chat-msg.ia').length === 2`));
    await p.photo("web-5-reponse");
    await p.clic(`${PAN}.querySelector('.chat-msg.ia a[href^="/medecin/"]')`);
    verifier("le lien ouvre la fiche, le chat reste ouvert", (await p.attendre("location.pathname.startsWith('/medecin/')")) && (await p.eval(`!${PAN}.hidden`)));

    // Relais humain, puis réponse d'un conseiller.
    await ecrire(p, "Je veux un remboursement");
    await p.clic(parLabel("Envoyer"));
    verifier("relais annoncé", await p.attendre(`${PAN}.querySelector('.chat-msg.systeme') && ${PAN}.textContent.includes('En attente d’un conseiller')`));
    const id = await noterFil(p);
    await sb.from("chatbot_conversations").update({ statut: "humain" }).eq("id", id);
    await sb.from("chatbot_messages").insert({ conversation_id: id, role: "humain", contenu: "Bonjour, je regarde votre dossier." });
    verifier("la réponse du conseiller arrive seule", await p.attendre(`${PAN}.querySelector('.chat-msg.humain')`, 12000));
    await p.photo("web-6-conseiller");

    await p.touche("Escape", 27);
    verifier("Échap referme et rend le focus à la bulle", await p.eval(`${PAN}.hidden && document.activeElement === ${BULLE}`));
    await sb.from("chatbot_messages").insert({ conversation_id: id, role: "humain", contenu: "C’est réglé." });
    await p.aller("/resultats");
    verifier("au retour : pastille « 1 non lu »", await p.attendre(`${BULLE}?.querySelector('.chat-pastille')?.textContent === '1'`));
    await p.photo("web-7-pastille");
    await p.clic(BULLE);
    verifier("la conversation est reprise", await p.attendre(bouton("Reprendre la conversation")));
    await p.clic(bouton("Reprendre la conversation"));
    verifier("lue : la pastille disparaît", await p.attendre(`!${PAN}.querySelector('.chat-pastille')`));

    await p.clic(parLabel("Actions rapides"));
    await p.photo("web-8-menu");
    await p.clic(bouton("Agrandir la vue"));
    verifier("vue agrandie, toujours à l'écran", await p.eval(`${PAN}.classList.contains('grand') && ${DANS_ECRAN}`));
    await p.photo("web-9-grand");
    await p.clic(parLabel("Actions rapides"));
    await p.clic(bouton("Nouvelle conversation"));
    verifier("nouvelle conversation : fil vide", await p.eval(`!${PAN}.querySelector('.chat-msg.visiteur') && !!${PAN}.querySelector('.chat-amorces')`));

    await p.eval("document.documentElement.setAttribute('data-theme', 'dark')");
    await p.photo("web-10-sombre");
  };

  const articles = async () => {
    const p = await onglet(cdp, false);
    await p.aller("/faq");
    await p.attendre(BULLE);
    await p.clic(BULLE);
    await p.attendre(`${PAN}?.querySelector('.chat-raccourci')`);
    await p.clic(bouton("Articles"));
    verifier("articles : deux rubriques", await p.eval(`${PAN}.querySelectorAll('.chat-liste li').length === 2`));
    await p.photo("web-11-articles");
    await p.clic(bouton("Je suis patient"));
    await p.photo("web-12-rubrique");
    await p.eval(`${PAN}.querySelector('input[type=search]').focus()`);
    await p.send("Input.insertText", { text: "annuler" });
    verifier("articles : recherche", await p.attendre(bouton("Puis-je déplacer ou annuler")));
    await p.clic(bouton("Puis-je déplacer ou annuler"));
    verifier("articles : lecture", await p.attendre(`${PAN}.querySelector('.chat-article')?.textContent.includes('une heure')`));
    await p.photo("web-13-article");
  };

  const telephone = async () => {
    const p = await onglet(cdp, true);
    await p.aller("/");
    verifier("téléphone : bulle affichée", await p.attendre(BULLE));
    await p.photo("mob-1-accueil");
    await p.clic(BULLE);
    await p.attendre(PAN);
    await sleep(400);
    verifier("téléphone : plein écran", await p.eval(`(() => { const b = ${PAN}.getBoundingClientRect(); return b.left === 0 && b.top === 0 && b.width === innerWidth && Math.abs(b.height - innerHeight) < 2; })()`));
    await p.photo("mob-2-panneau");
    await p.clic(bouton("Envoyer un message"));
    await p.photo("mob-3-messages");
    await p.clic(bouton("Comment annuler mon rendez-vous"));
    verifier("téléphone : réponse affichée", await p.attendre(`${PAN}.querySelectorAll('.chat-msg.ia').length === 2 && ${PAN}.querySelector('.chat-fil').getAttribute('aria-busy') === 'false'`, 30000));
    await noterFil(p);
    await p.photo("mob-4-reponse");
    verifier("aucun débordement horizontal", await p.eval(`${PAN}.scrollWidth <= innerWidth && document.documentElement.scrollWidth <= innerWidth`));
    await p.clic(parLabel("Actions rapides"));
    verifier("téléphone : pas d'« Agrandir »", await p.eval(`!(${bouton("Agrandir la vue")})`));
    await p.clic(bouton("Minimiser le chat"));
    verifier("minimisé : la page défile à nouveau", await p.eval(`${PAN}.hidden && !document.documentElement.classList.contains('chat-plein-ecran')`));

    const { data: m } = await sb.from("medecins").select("id, etablissement_id").eq("statut", "valide").not("etablissement_id", "is", null).limit(1).single();
    for (const [nom, chemin] of [["medecin", `/medecin/${m.id}`], ["etablissement", `/etablissement/${m.etablissement_id}`]]) {
      await p.aller(chemin);
      await p.attendre(BULLE);
      await sleep(500); // fin de l'animation d'entrée
      const libre = await p.eval(`(() => { const a = ${BULLE}.getBoundingClientRect(); const barre = document.querySelector('.ctafoot :is(a, button), [data-barre-bas]'); if (!barre) return 'barre absente'; const b = barre.getBoundingClientRect(); return a.bottom <= b.top || a.top >= b.bottom; })()`);
      verifier(`téléphone : la bulle ne couvre pas la barre (${nom})`, libre === true, libre);
      await p.photo(`mob-5-${nom}`);
    }
    for (const chemin of [`/medecin/${m.id}/creneaux`, "/espace-admin/connexion", "/verifier"]) {
      await p.aller(chemin);
      await sleep(4500);
      verifier(`pas de bulle sur ${chemin.replace(m.id, "…")}`, await p.eval(`!${BULLE}`));
    }
  };

  const patient = async () => {
    const p = await onglet(cdp, true);
    await p.aller("/connexion");
    const VIS = "(e => e.getClientRects().length > 0)";
    await p.eval(`[...document.querySelectorAll('input[type="email"]')].find(${VIS})?.focus()`);
    await p.send("Input.insertText", { text: process.env.PATIENT ?? "patient1@test.docteur224.com" });
    await p.eval(`[...document.querySelectorAll('input[type="password"]')].find(${VIS})?.focus()`);
    await p.send("Input.insertText", { text: "test1234" });
    await p.eval(`[...document.querySelectorAll('button')].find(b => ${VIS}(b) && /^S'identifier$/.test(b.textContent.trim()))?.click()`);
    verifier("patient connecté", await p.attendre("location.pathname !== '/connexion'", 20000));
    await p.aller("/patient");
    await p.attendre("document.querySelector('.tabbar')");
    verifier("espace patient : bulle affichée", await p.attendre(BULLE));
    verifier("espace patient : bulle au-dessus de la barre", await p.eval(`${BULLE}.getBoundingClientRect().bottom <= document.querySelector('.tabbar').getBoundingClientRect().top`));
    await p.photo("mob-6-patient");
    await p.aller("/patient/messages");
    await sleep(4500);
    verifier("messagerie patient : pas de bulle", await p.eval(`!${BULLE}`));
  };

  const issues = await Promise.allSettled([ordinateur(), articles(), telephone(), patient()]);
  for (const i of issues) if (i.status === "rejected") verifier("parcours interrompu", false, i.reason.message);
  verifier("aucune erreur JavaScript", cdp.erreurs.length === 0, cdp.erreurs.slice(0, 3));
} finally {
  chrome.kill();
  await sb.from("chatbot_reglages").update({ actif: avant.actif }).eq("id", 1);
  if (crees.size) await sb.from("chatbot_conversations").delete().in("id", [...crees]);
}
console.log(`Captures : ${OUT}\n${echecs ? `${echecs} échec(s)` : "Tout est vert."}`);
process.exit(echecs ? 1 : 0);
