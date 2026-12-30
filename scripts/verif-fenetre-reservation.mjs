/*
 * Vérification de la FENÊTRE DE RÉSERVATION glissante, dans Chrome par CDP,
 * sans dépendance — même harnais que scripts/verif-suivi-absence.mjs.
 *
 * Ce qui est contrôlé, et qui ne se voit qu'au navigateur :
 *
 *   A. [médecin] /espace-medecin/disponibilites affiche le sélecteur
 *      « Réservable jusqu'à … », avec les 12 mois, valeur = celle de la base ;
 *      le changer écrit medecins.horizon_reservation_mois.
 *   B. [patient] la fiche publique borne la navigation à l'horizon : avec
 *      6 mois le sélecteur de mois va plus loin qu'avec 1 mois.
 *   C. [patient, Règle 1] une OUVERTURE MANUELLE au-delà de la fenêtre étend
 *      le sélecteur de mois jusqu'à elle, bien que l'horizon soit à 1 mois.
 *
 * Tout est posé puis RETIRÉ : l'horizon d'origine est restauré, l'exception
 * manuelle supprimée. Aucun rendez-vous n'est créé, aucun e-mail n'part.
 *
 * La partie A visait l'ancien sélecteur (#horizon-reservation), disparu avec la
 * refonte VITALIS : elle échoue désormais, B et C restent valables.
 *
 * Prérequis : npx next build && npx next start -p 3993
 * Usage     : node scripts/verif-fenetre-reservation.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createClient } from "@supabase/supabase-js";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const APP = process.env.APP_URL ?? "http://localhost:3993";
const PORT = 9341;
const ICI = path.join(os.tmpdir(), "docteur224-verif-fenetre");
const OUT = path.join(ICI, "captures");
mkdirSync(OUT, { recursive: true });
const PROFIL = path.join(ICI, "chrome-profil");
const MEDECIN = { email: "medecin1@test.docteur224.com", mdp: "test1234" };

const MOIS_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const lire = (c) => env.match(new RegExp(`^${c}=(.*)$`, "m"))?.[1].trim();
const service = createClient(lire("NEXT_PUBLIC_SUPABASE_URL"), lire("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false },
});

let echecs = 0;
const check = (label, ok, detail = "") => {
  if (!ok) echecs++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? ` — ${detail}` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jour = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
/* Index « année*12 + mois » d'un libellé « octobre 2026 » → pour comparer les
   étendues sans dépendre du nombre exact de mois. -1 si illisible. */
const indexMoisLabel = (label) => {
  if (!label) return -1;
  const m = label.toLowerCase().match(/([a-zûé]+)\s+(\d{4})/);
  if (!m) return -1;
  const mois = MOIS_FR.indexOf(m[1]);
  return mois < 0 ? -1 : Number(m[2]) * 12 + mois;
};
const indexMoisDate = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return d.getFullYear() * 12 + d.getMonth();
};

/* ---------- Client CDP minimal (identique aux autres verif-*) ---------- */
class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.attente = new Map();
    this.ecouteurs = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.attente.has(m.id)) {
        const { res, rej } = this.attente.get(m.id);
        this.attente.delete(m.id);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
      } else if (m.method) {
        for (const e of this.ecouteurs) {
          if (e.method === m.method && (!e.sessionId || e.sessionId === m.sessionId)) e.fn(m.params);
        }
      }
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((res, rej) => this.attente.set(id, { res, rej }));
  }
  on(method, fn, sessionId) {
    this.ecouteurs.push({ method, fn, sessionId });
  }
}

class Page {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.s = sessionId;
    this.console = [];
    this.mobile = false;
    cdp.on(
      "Runtime.exceptionThrown",
      (p) => this.console.push(`exception: ${p.exceptionDetails.exception?.description ?? p.exceptionDetails.text}`),
      sessionId
    );
    cdp.on(
      "Runtime.consoleAPICalled",
      (p) => {
        if (p.type === "error")
          this.console.push(`error: ${p.args.map((a) => a.value ?? a.description ?? "").join(" ")}`);
      },
      sessionId
    );
  }
  send(m, p) {
    return this.cdp.send(m, p, this.s);
  }
  async init() {
    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("Log.enable");
  }
  async taille(largeur, hauteur, mobile) {
    this.mobile = mobile;
    await this.send("Emulation.setDeviceMetricsOverride", {
      width: largeur, height: hauteur, deviceScaleFactor: 1, mobile,
    });
    await sleep(300);
  }
  async goto(url) {
    await this.send("Page.navigate", { url });
    await sleep(1600);
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(`eval: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    }
    return r.result.value;
  }
  async waitFor(expression, timeout = 15000, pas = 150) {
    const debut = Date.now();
    while (Date.now() - debut < timeout) {
      if (await this.eval(`!!(${expression})`)) return true;
      await sleep(pas);
    }
    throw new Error(`waitFor timeout: ${expression}`);
  }
  async click(selector, index = 0, texte = null) {
    const r = await this.eval(`(() => {
      let els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.offsetParent !== null);
      ${texte ? `els = els.filter(e => /${texte}/i.test(e.textContent || ''));` : ""}
      const el = els[${index}]; if (!el) return null;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    })()`);
    if (!r) throw new Error(`introuvable: ${selector}[${index}]`);
    await sleep(80);
    await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
    await this.send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 });
    await sleep(400);
  }
  async remplir(selector, index, texte) {
    const ok = await this.eval(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.offsetParent !== null);
      const el = els[${index}]; if (!el) return false;
      const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
      set.call(el, ${JSON.stringify(texte)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`champ introuvable: ${selector}[${index}]`);
    await sleep(150);
  }
  async shot(nom) {
    const r = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(path.join(OUT, `${nom}.png`), Buffer.from(r.data, "base64"));
  }
}

async function nouvelOnglet(cdp, ancienne) {
  try {
    await cdp.send("Target.closeTarget", { targetId: ancienne.targetId });
  } catch { /* déjà fermé */ }
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const p = new Page(cdp, sessionId);
  p.targetId = targetId;
  await p.init();
  return p;
}

/* Étendue du sélecteur de mois du panneau de réservation patient. */
const INFO_MOIS = `(() => {
  const s = document.querySelector('select[aria-label="Aller à un mois"]');
  if (!s) return null;
  const opts = [...s.options].map(o => o.textContent.trim());
  return { n: opts.length, premier: opts[0], dernier: opts[opts.length - 1] };
})()`;

const etat = { medecinId: null, horizonOrigine: null, dateManuelle: jour(120), heureManuelle: "09:00" };

async function restaurer() {
  if (etat.medecinId) {
    if (etat.horizonOrigine != null) {
      await service.from("medecins").update({ horizon_reservation_mois: etat.horizonOrigine }).eq("id", etat.medecinId);
    }
    await service.from("creneaux_exceptions").delete()
      .eq("medecin_id", etat.medecinId).eq("date", etat.dateManuelle).eq("heure", etat.heureManuelle);
  }
  console.log("ℹ️  horizon restauré, exception manuelle retirée");
}

async function poserHorizon(mois) {
  await service.from("medecins").update({ horizon_reservation_mois: mois }).eq("id", etat.medecinId);
}

async function main() {
  const { data: compte } = await service.from("utilisateurs").select("id").eq("email", MEDECIN.email).single();
  etat.medecinId = compte.id;
  const { data: med } = await service.from("medecins").select("horizon_reservation_mois").eq("id", etat.medecinId).single();
  etat.horizonOrigine = med.horizon_reservation_mois;
  console.log(`ℹ️  médecin ${etat.medecinId} — horizon d'origine : ${etat.horizonOrigine} mois`);

  const chrome = spawn(CHROME, [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFIL}`,
    "--headless=new",
    "--disable-save-password-bubble",
    "--password-store=basic",
    "--disable-features=PasswordManagerOnboarding,PasswordLeakDetection,AutofillServerCommunication,OptimizationHints,Translate",
    "--no-first-run", "--no-default-browser-check", "--disable-gpu",
    "--window-size=1366,900", "--hide-scrollbars", "about:blank",
  ], { stdio: "ignore" });

  let version;
  for (let i = 0; i < 50 && !version; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); }
    catch { await sleep(200); }
  }
  if (!version) throw new Error("Chrome ne répond pas");

  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const cdp = new CDP(ws);
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  let page = new Page(cdp, sessionId);
  page.targetId = targetId;
  await page.init();

  try {
    /* ---------- Connexion médecin ---------- */
    await poserHorizon(2); // base connue pour le test A
    await page.taille(1366, 900, false);
    await page.goto(`${APP}/connexion`);
    await page.remplir('input[type="email"]', 0, MEDECIN.email);
    await page.remplir('input[type="password"]', 0, MEDECIN.mdp);
    await page.click("button.ui-btn", 0, "identifier");
    await page.waitFor("!location.pathname.startsWith('/connexion')", 30000);
    check("connexion médecin", true, await page.eval("location.pathname"));

    page = await nouvelOnglet(cdp, page);
    await page.taille(1280, 900, false);

    /* ========== A · Sélecteur côté médecin ========== */
    await page.goto(`${APP}/espace-medecin/disponibilites`);
    await page.waitFor(`document.querySelector('#horizon-reservation')`, 20000);
    const selA = await page.eval(`(() => {
      const s = document.querySelector('#horizon-reservation');
      return { valeur: s.value, n: s.options.length, premier: s.options[0].textContent.trim(), dernier: s.options[s.options.length-1].textContent.trim() };
    })()`);
    check("[A] sélecteur « Fenêtre de réservation » présent", !!selA);
    check("[A] propose les 12 mois (1 à 12)", selA.n === 12, `${selA.n} options : ${selA.premier} → ${selA.dernier}`);
    check("[A] valeur affichée = base (2 mois)", selA.valeur === "2", `valeur ${selA.valeur}`);
    await page.shot("A-selecteur-medecin");

    // Changer à 5 mois via l'UI → doit s'écrire en base
    await page.remplir("#horizon-reservation", 0, "5");
    await sleep(1200);
    const { data: apres } = await service.from("medecins").select("horizon_reservation_mois").eq("id", etat.medecinId).single();
    check("[A] changer le sélecteur écrit medecins.horizon_reservation_mois", apres.horizon_reservation_mois === 5, `base = ${apres.horizon_reservation_mois}`);

    /* ========== B · La fenêtre borne la navigation patient ========== */
    const ficheURL = `${APP}/medecin/${etat.medecinId}`;

    await poserHorizon(1);
    page = await nouvelOnglet(cdp, page);
    await page.taille(1280, 900, false);
    await page.goto(ficheURL);
    await page.waitFor(INFO_MOIS, 20000);
    await sleep(800);
    const mois1 = await page.eval(INFO_MOIS);
    check("[B] fiche patient : sélecteur de mois présent", !!mois1, mois1 ? `${mois1.premier} → ${mois1.dernier}` : "absent");
    await page.shot("B-horizon-1mois");

    await poserHorizon(6);
    await page.goto(ficheURL);
    await page.waitFor(INFO_MOIS, 20000);
    await sleep(800);
    const mois6 = await page.eval(INFO_MOIS);
    const idx1 = indexMoisLabel(mois1?.dernier);
    const idx6 = indexMoisLabel(mois6?.dernier);
    check("[B] horizon 6 mois va PLUS LOIN qu'horizon 1 mois", idx6 > idx1,
      `1 mois → …${mois1?.dernier} | 6 mois → …${mois6?.dernier}`);
    const cibleIdx6 = indexMoisDate(jour(180));
    check("[B] l'horizon 6 mois atteint bien ~6 mois", Math.abs(idx6 - cibleIdx6) <= 1,
      `dernier mois ${mois6?.dernier} (attendu ≈ ${MOIS_FR[cibleIdx6 % 12]} ${Math.floor(cibleIdx6 / 12)})`);
    await page.shot("B-horizon-6mois");

    /* ========== C · Règle 1 : l'ouverture manuelle étend la navigation ========== */
    await poserHorizon(1);
    await service.from("creneaux_exceptions").upsert(
      { medecin_id: etat.medecinId, date: etat.dateManuelle, heure: etat.heureManuelle, etat: "ouvert" },
      { onConflict: "medecin_id,date,heure" }
    );
    await page.goto(ficheURL);
    await page.waitFor(INFO_MOIS, 20000);
    await sleep(1200);
    const moisManuel = await page.eval(INFO_MOIS);
    const idxManuel = indexMoisLabel(moisManuel?.dernier);
    const idxOuverture = indexMoisDate(etat.dateManuelle);
    check("[C] l'ouverture manuelle à +4 mois étend la navigation au-delà de la fenêtre (1 mois)",
      idxManuel >= idxOuverture && idxManuel > idx1,
      `dernier mois ${moisManuel?.dernier} (ouverture ${etat.dateManuelle})`);
    await page.shot("C-ouverture-manuelle");

    /* ---------- Console ---------- */
    const bruit = page.console.filter((l) => !/favicon|ERR_BLOCKED_BY_CLIENT|Multiple GoTrueClient/i.test(l));
    check("aucune erreur console (fiche patient)", bruit.length === 0, bruit.slice(0, 3).join(" | "));
  } finally {
    try { chrome.kill(); } catch { /* déjà mort */ }
    await restaurer().catch(() => {});
  }

  console.log(`\nCaptures : ${OUT}`);
  console.log(echecs === 0 ? "\n✅ Tout est passé." : `\n❌ ${echecs} vérification(s) en échec.`);
  process.exit(echecs === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error("❌", e.message);
  await restaurer().catch(() => {});
  process.exit(1);
});
