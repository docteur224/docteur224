/*
 * Vérification du CHOIX D'HORAIRE QUAND AUJOURD'HUI EST VIDE, côté patient,
 * dans Chrome par CDP — même harnais que scripts/verif-creneaux-weekend.mjs.
 *
 * Le bug corrigé : aujourd'hui n'a plus de créneau (journée écoulée) mais le
 * médecin y est ouvert, donc `jourISO` partait sur aujourd'hui tandis que la
 * grille affichait, elle, le premier jour garni (demain). En choisissant une
 * heure, le garde `heure` faisait retomber `jourAffiche` sur aujourd'hui :
 * la grille se vidait et le lien « Continuer » partait sur la mauvaise date.
 * On devait alors re-sélectionner demain à la main.
 *
 *   A. [web]    aujourd'hui est grisé, la grille affiche DEMAIN d'office.
 *   B. [web]    choisir un créneau sans retoucher la date : la grille reste
 *               pleine ET le lien « Continuer » porte la date de DEMAIN.
 *   C. [mobile] même parcours, même garantie.
 *
 * On pose un horaire-type passé pour aujourd'hui (00:00–00:30) et un horaire
 * plein pour demain, puis on REMET les horaires à l'identique. Aucun
 * rendez-vous n'est créé, aucun e-mail ne part.
 *
 * Prérequis : npx next build --webpack && npx next start -p 3994
 * Usage     : node scripts/verif-creneau-jour-vide.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createClient } from "@supabase/supabase-js";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const APP = process.env.APP_URL ?? "http://localhost:3994";
const PORT = 9343;
const ICI = path.join(os.tmpdir(), "docteur224-verif-jourvide");
const OUT = path.join(ICI, "captures");
mkdirSync(OUT, { recursive: true });
const PROFIL = path.join(ICI, "chrome-profil");
const MEDECIN_EMAIL = "medecin1@test.docteur224.com";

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
const versISO = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const jour = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return versISO(d);
};
const jourSemaine = (iso) => new Date(`${iso}T00:00:00`).getDay();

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
    cdp.on(
      "Runtime.exceptionThrown",
      (p) =>
        this.console.push(
          `exception: ${p.exceptionDetails.exception?.description ?? p.exceptionDetails.text}`
        ),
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
    await this.send("Emulation.setDeviceMetricsOverride", {
      width: largeur,
      height: hauteur,
      deviceScaleFactor: 1,
      mobile,
    });
    await sleep(300);
  }
  async goto(url) {
    await this.send("Page.navigate", { url });
    await sleep(1600);
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(`eval: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    }
    return r.result.value;
  }
  async waitFor(expression, timeout = 20000, pas = 150) {
    const debut = Date.now();
    while (Date.now() - debut < timeout) {
      if (await this.eval(`!!(${expression})`)) return true;
      await sleep(pas);
    }
    throw new Error(`waitFor timeout: ${expression}`);
  }
  async clickIndex(selector, index) {
    const r = await this.eval(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.offsetParent !== null);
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
    await sleep(600);
  }
  async shot(nom) {
    const r = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(path.join(OUT, `${nom}.png`), Buffer.from(r.data, "base64"));
  }
}

async function nouvelOnglet(cdp, ancienne) {
  try {
    if (ancienne) await cdp.send("Target.closeTarget", { targetId: ancienne.targetId });
  } catch {
    /* déjà fermé */
  }
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const p = new Page(cdp, sessionId);
  p.targetId = targetId;
  await p.init();
  return p;
}

/* Le bandeau de dates : un jour par pastille, dans l'ordre affiché. */
const bandeau = (selecteur) => `(() => {
  const els = [...document.querySelectorAll(${JSON.stringify(selecteur)})];
  return els.map(e => ({
    numero: Number((e.querySelector('b')?.textContent || '').trim()),
    ferme: e.disabled === true,
    choisi: e.className.includes('bg-blue') || e.className.split(' ').includes('on'),
  }));
})()`;
const BANDEAU_WEB = bandeau('button[class*="w-[58px]"]');
const BANDEAU_MOBILE = bandeau(".daysel .day");
const CRENEAUX_WEB = `[...document.querySelectorAll('div[class*="grid-cols-3"] > button')].map(e => e.textContent.trim())`;
const CRENEAUX_MOBILE = `[...document.querySelectorAll('.slots button.slot')].map(e => e.textContent.trim())`;
const LIEN_WEB = `document.querySelector('a[href*="/reservation?"]')?.getAttribute('href') || ''`;
const LIEN_MOBILE = `document.querySelector('.ctafoot a[href*="/reservation?"]')?.getAttribute('href') || ''`;

const etat = { medecinId: null, horairesOrigine: null };

async function restaurer() {
  if (etat.medecinId && etat.horairesOrigine) {
    await service.from("horaires_types").delete().eq("medecin_id", etat.medecinId);
    if (etat.horairesOrigine.length) {
      await service.from("horaires_types").insert(
        etat.horairesOrigine.map((h) => ({
          medecin_id: etat.medecinId,
          jour_semaine: h.jour_semaine,
          heure_debut: h.heure_debut,
          heure_fin: h.heure_fin,
        }))
      );
    }
    console.log(`ℹ️  horaires-types restaurés (${etat.horairesOrigine.length} plage(s))`);
  }
}

/*
 * Aujourd'hui OUVERT mais écoulé (00:00–00:30, entièrement dans le passé) et
 * demain plein : c'est précisément la situation où jourISO = aujourd'hui alors
 * que la grille doit montrer demain.
 */
async function poserHorairesJourVide() {
  const todayDow = jourSemaine(jour(0));
  const tomorrowDow = jourSemaine(jour(1));
  await service.from("horaires_types").delete().eq("medecin_id", etat.medecinId);
  await service.from("horaires_types").insert([
    { medecin_id: etat.medecinId, jour_semaine: todayDow, heure_debut: "00:00:00", heure_fin: "00:30:00" },
    { medecin_id: etat.medecinId, jour_semaine: tomorrowDow, heure_debut: "08:00:00", heure_fin: "17:00:00" },
  ]);
  return { todayDow, tomorrowDow };
}

async function parcours(page, { bande, creneaux, lien, dateDemain, label }) {
  // A · aujourd'hui grisé, grille affichée = demain
  const b0 = await page.eval(bande);
  const auj = b0[0];
  check(`[${label}] aujourd'hui est grisé (journée écoulée)`, auj?.ferme === true, `pastille 0 ferme=${auj?.ferme}`);
  const choisi0 = b0.find((p) => p.choisi);
  check(
    `[${label}] la grille s'ouvre d'office sur DEMAIN`,
    choisi0?.numero === Number(dateDemain.slice(8)),
    `pastille choisie = ${choisi0?.numero}, attendu ${Number(dateDemain.slice(8))}`
  );
  const grille0 = await page.eval(creneaux);
  check(`[${label}] la grille de demain est pleine à l'ouverture`, grille0.length > 0, `${grille0.length} créneaux`);
  await page.shot(`${label}-avant`);

  // B · choisir un créneau SANS retoucher la date
  check(`[${label}] au moins un créneau cliquable`, grille0.length > 0);
  await page.clickIndex(
    label === "web" ? 'div[class*="grid-cols-3"] > button' : ".slots button.slot",
    0
  );
  await sleep(500);

  const grille1 = await page.eval(creneaux);
  check(
    `[${label}] la grille reste pleine après le choix (pas de retour sur aujourd'hui)`,
    grille1.length > 0,
    `${grille1.length} créneaux après clic`
  );
  const b1 = await page.eval(bande);
  const choisi1 = b1.find((p) => p.choisi);
  check(
    `[${label}] la date surlignée reste DEMAIN après le choix`,
    choisi1?.numero === Number(dateDemain.slice(8)),
    `pastille choisie = ${choisi1?.numero}`
  );
  const href = await page.eval(lien);
  check(
    `[${label}] le lien « Continuer » porte la date de DEMAIN`,
    href.includes(`date=${dateDemain}`),
    href || "(aucun lien)"
  );
  check(
    `[${label}] le lien ne porte PAS la date d'aujourd'hui`,
    !href.includes(`date=${jour(0)}`),
    href
  );
  await page.shot(`${label}-apres`);
}

async function main() {
  const { data: compte } = await service
    .from("utilisateurs")
    .select("id")
    .eq("email", MEDECIN_EMAIL)
    .single();
  if (!compte) throw new Error(`médecin de test introuvable : ${MEDECIN_EMAIL}`);
  etat.medecinId = compte.id;
  const { data: horaires } = await service
    .from("horaires_types")
    .select("jour_semaine, heure_debut, heure_fin")
    .eq("medecin_id", etat.medecinId);
  etat.horairesOrigine = horaires ?? [];

  const { todayDow, tomorrowDow } = await poserHorairesJourVide();
  const dateDemain = jour(1);
  console.log(`ℹ️  médecin ${etat.medecinId} — ${etat.horairesOrigine.length} plage(s) d'origine`);
  console.log(`ℹ️  aujourd'hui ${jour(0)} (jour ${todayDow}, 00:00–00:30 écoulé) · demain ${dateDemain} (jour ${tomorrowDow}, plein)`);

  const chrome = spawn(
    CHROME,
    [
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${PROFIL}`,
      "--headless=new",
      "--disable-save-password-bubble",
      "--password-store=basic",
      "--disable-features=PasswordManagerOnboarding,PasswordLeakDetection,AutofillServerCommunication,OptimizationHints,Translate",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--window-size=1366,900",
      "--hide-scrollbars",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let version;
  for (let i = 0; i < 50 && !version; i++) {
    try {
      version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
    } catch {
      await sleep(200);
    }
  }
  if (!version) throw new Error("Chrome ne répond pas");

  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const cdp = new CDP(ws);
  let page = await nouvelOnglet(cdp, null);
  const ficheURL = `${APP}/medecin/${etat.medecinId}`;
  const creneauxURL = `${APP}/medecin/${etat.medecinId}/creneaux`;

  try {
    /* ========== A + B · Web ========== */
    await page.taille(1366, 950, false);
    await page.goto(ficheURL);
    await page.waitFor(`document.querySelector('button[class*="w-[58px]"]')`);
    // Laisser lire les disponibilités (fin de chargement = grisage/déduction).
    await page.waitFor(`[...document.querySelectorAll('div[class*="grid-cols-3"] > button')].length > 0`, 20000);
    await sleep(600);
    await parcours(page, {
      bande: BANDEAU_WEB,
      creneaux: CRENEAUX_WEB,
      lien: LIEN_WEB,
      dateDemain,
      label: "web",
    });

    /* ========== C · Mobile ========== */
    page = await nouvelOnglet(cdp, page);
    await page.taille(390, 844, true);
    await page.goto(creneauxURL);
    await page.waitFor("document.querySelector('.daysel .day')");
    await page.waitFor(`[...document.querySelectorAll('.slots button.slot')].length > 0`, 20000);
    await sleep(600);
    await parcours(page, {
      bande: BANDEAU_MOBILE,
      creneaux: CRENEAUX_MOBILE,
      lien: LIEN_MOBILE,
      dateDemain,
      label: "mobile",
    });

    /* ---------- Console ---------- */
    const bruit = page.console.filter(
      (l) => !/favicon|ERR_BLOCKED_BY_CLIENT|Multiple GoTrueClient/i.test(l)
    );
    check("aucune erreur console", bruit.length === 0, bruit.slice(0, 3).join(" | "));
  } finally {
    try {
      chrome.kill();
    } catch {
      /* déjà mort */
    }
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
