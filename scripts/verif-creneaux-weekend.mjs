/*
 * Vérification des CRÉNEAUX DE WEEK-END côté patient, dans Chrome par CDP,
 * sans dépendance — même harnais que scripts/verif-fenetre-reservation.mjs.
 *
 * Ce qui est contrôlé, et qui ne se voyait qu'au navigateur : le bandeau de
 * dates sautait le dimanche en dur. Un praticien ouvert le dimanche voyait
 * ses créneaux dans sa propre grille, mais aucun patient ne pouvait les
 * atteindre — le jour n'existait pas dans le parcours.
 *
 *   A. [patient, web] le bandeau part d'AUJOURD'HUI et enchaîne les jours
 *      calendaires sans en sauter un seul — les sept jours de la semaine
 *      apparaissent sur une page de 7.
 *   B. [patient, web] médecin ouvert 7j/7 : samedi ET dimanche sont
 *      cliquables et proposent de vrais créneaux.
 *   C. [patient, mobile] même bandeau, même week-end réservable.
 *   D. [patient, web] médecin fermé le week-end : les jours restent affichés
 *      mais GRISÉS — c'est `joursFermes` qui décide, pas un filtre en dur.
 *
 * Les horaires-types du médecin de test sont remplacés puis REMIS À
 * L'IDENTIQUE. Aucun rendez-vous n'est créé, aucun e-mail ne part.
 *
 * Prérequis : npx next build --webpack && npx next start -p 3994
 * Usage     : node scripts/verif-creneaux-weekend.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createClient } from "@supabase/supabase-js";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const APP = process.env.APP_URL ?? "http://localhost:3994";
const PORT = 9342;
const ICI = path.join(os.tmpdir(), "docteur224-verif-weekend");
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
/** Le prochain `cible` (0 = dimanche … 6 = samedi) strictement après aujourd'hui. */
const prochain = (cible) => {
  for (let n = 1; n <= 7; n++) if (jourSemaine(jour(n)) === cible) return jour(n);
  return jour(7);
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
          this.console.push(
            `error: ${p.args.map((a) => a.value ?? a.description ?? "").join(" ")}`
          );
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

/* Le bandeau de dates : un jour par pastille, dans l'ordre affiché.
   `jourSemaine` est recalculé depuis le libellé pour ne rien présumer. */
const bandeau = (selecteur) => `(() => {
  const els = [...document.querySelectorAll(${JSON.stringify(selecteur)})];
  return els.map(e => ({
    label: (e.querySelector('small')?.textContent || '').trim(),
    numero: Number((e.querySelector('b')?.textContent || '').trim()),
    mois: (e.querySelector('span,.mois')?.textContent || '').trim(),
    ferme: e.disabled === true,
    choisi: e.className.includes('bg-blue') || e.className.split(' ').includes('on'),
  }));
})()`;
const BANDEAU_WEB = bandeau('button[class*="w-[58px]"]');
const BANDEAU_MOBILE = bandeau(".daysel .day");
/* Créneaux proposés pour le jour affiché (web puis mobile). La grille des
   horaires, et elle seule : les pastilles de date portent aussi `ui-slot`. */
const CRENEAUX_WEB = `[...document.querySelectorAll('div[class*="grid-cols-3"] > button, div[class*="grid-cols-3"] > span')].map(e => e.textContent.trim())`;
const CRENEAUX_MOBILE = `[...document.querySelectorAll('.slots .slot')].map(e => e.textContent.trim())`;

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

async function poserHoraires(jours) {
  await service.from("horaires_types").delete().eq("medecin_id", etat.medecinId);
  await service.from("horaires_types").insert(
    jours.map((j) => ({
      medecin_id: etat.medecinId,
      jour_semaine: j,
      heure_debut: "08:00:00",
      heure_fin: "17:00:00",
    }))
  );
}

/**
 * Les deux premières pages du bandeau, mises bout à bout : une page de 5
 * jours ne contient pas forcément un samedi ET un dimanche, et l'on veut
 * éprouver les deux sans dépendre du jour où le script est lancé. La page
 * suivante s'atteint par la flèche « › », comme le ferait le patient.
 */
async function deuxPages(page, selecteur, expression, taillePage) {
  const p0 = await page.eval(expression);
  await page.clickIndex('button[aria-label="Jours suivants"]', 0);
  await sleep(900);
  const p1 = await page.eval(expression);
  await page.clickIndex('button[aria-label="Jours précédents"]', 0);
  await sleep(900);
  return {
    pastilles: [...p0, ...p1],
    taillePage: taillePage ?? p0.length,
    selecteur,
    expression,
  };
}

/**
 * Va jusqu'à la date voulue et clique sa pastille, en tournant les pages du
 * bandeau comme le ferait le patient. Repéré par le quantième affiché, pas
 * par un index : le découpage en pages n'a pas à être deviné.
 */
async function choisirJour(page, bande, iso, maxPages = 4) {
  const numero = Number(iso.slice(8));
  const vus = [];
  for (let p = 0; p < maxPages; p++) {
    const pastilles = await page.eval(bande.expression);
    vus.push(pastilles.map((x) => x.numero).join("/"));
    const i = pastilles.findIndex((x) => x.numero === numero);
    if (i >= 0) {
      await page.clickIndex(bande.selecteur, i);
      await sleep(900);
      return true;
    }
    await page.clickIndex('button[aria-label="Jours suivants"]', 0);
    await sleep(1000);
  }
  throw new Error(`date ${iso} introuvable dans le bandeau — pages vues : ${vus.join(" | ")}`);
}

/** Le bandeau enchaîne-t-il les jours calendaires sans en sauter un ? */
function suiteContinue(pastilles, depuis) {
  for (let i = 0; i < pastilles.length; i++) {
    if (pastilles[i].numero !== new Date(`${jour(depuis + i)}T00:00:00`).getDate()) {
      return { ok: false, i, attendu: jour(depuis + i) };
    }
  }
  return { ok: true };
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
  const samedi = prochain(6);
  const dimanche = prochain(0);
  console.log(
    `ℹ️  médecin ${etat.medecinId} — ${etat.horairesOrigine.length} plage(s) d'origine`
  );
  console.log(`ℹ️  aujourd'hui ${jour(0)} (jour ${jourSemaine(jour(0))}) · samedi ${samedi} · dimanche ${dimanche}`);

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
    /* ========== A + B · Médecin ouvert 7j/7, parcours web ========== */
    await poserHoraires([0, 1, 2, 3, 4, 5, 6]);
    await page.taille(1366, 950, false);
    await page.goto(ficheURL);
    await page.waitFor(`document.querySelector('button[class*="w-[58px]"]')`);
    await sleep(900);

    const web = await page.eval(BANDEAU_WEB);
    check("[A] bandeau de dates affiché", web.length > 0, `${web.length} pastille(s)`);
    check("[A] la première pastille est AUJOURD'HUI", web[0]?.label === "Auj.", `label « ${web[0]?.label} »`);
    const continu = suiteContinue(web, 0);
    check(
      "[A] jours calendaires consécutifs, aucun sauté",
      continu.ok,
      continu.ok ? web.map((p) => p.numero).join(" ") : `trou avant ${continu.attendu}`
    );
    // Les pastilles étant les jours calendaires à la suite, la page couvre
    // forcément du week-end dès qu'elle fait plusieurs jours : la preuve que
    // ni le samedi ni le dimanche ne sont filtrés.
    const semaine = [...new Set(web.map((_, i) => jourSemaine(jour(i))))];
    check(
      "[A] le week-end figure dans la page affichée",
      semaine.includes(6) || semaine.includes(0),
      `jours de semaine couverts : ${semaine.join(",")}`
    );
    await page.shot("A-bandeau-web");

    // Le week-end est-il cliquable et pourvu de créneaux ? On regarde sur
    // deux pages, pour tomber sur un samedi ET un dimanche quel que soit le
    // jour où le script tourne.
    const bande = await deuxPages(page, 'button[class*="w-[58px]"]', BANDEAU_WEB);
    const idxDim = bande.pastilles.findIndex((_, i) => jourSemaine(jour(i)) === 0);
    const idxSam = bande.pastilles.findIndex((_, i) => jourSemaine(jour(i)) === 6);
    check("[B] le dimanche est atteignable dans le bandeau", idxDim >= 0, `index ${idxDim}`);
    check("[B] le samedi est atteignable dans le bandeau", idxSam >= 0, `index ${idxSam}`);
    check("[B] le dimanche n'est PAS grisé (médecin ouvert 7j/7)", idxDim >= 0 && !bande.pastilles[idxDim].ferme);
    check("[B] le samedi n'est PAS grisé (médecin ouvert 7j/7)", idxSam >= 0 && !bande.pastilles[idxSam].ferme);

    for (const [nom, idx] of [["dimanche", idxDim], ["samedi", idxSam]]) {
      if (idx < 0) continue;
      await page.goto(ficheURL);
      await page.waitFor(`document.querySelector('button[class*="w-[58px]"]')`);
      await sleep(900);
      await choisirJour(page, bande, jour(idx));
      const heures = await page.eval(CRENEAUX_WEB);
      check(
        `[B] le ${nom} propose de vrais créneaux`,
        heures.length > 0,
        heures.length ? `${heures.length} créneaux (${heures[0]} → ${heures.at(-1)})` : "grille vide"
      );
      await page.shot(`B-${nom}-web`);
    }

    /* ========== C · Même parcours en mobile ========== */
    page = await nouvelOnglet(cdp, page);
    await page.taille(390, 844, true);
    await page.goto(creneauxURL);
    await page.waitFor("document.querySelector('.daysel .day')");
    await sleep(900);
    const mob = await page.eval(BANDEAU_MOBILE);
    check("[C] bandeau mobile affiché", mob.length > 0, `${mob.length} pastille(s)`);
    check("[C] la première pastille mobile est AUJOURD'HUI", mob[0]?.label === "Auj.", `label « ${mob[0]?.label} »`);
    const continuMob = suiteContinue(mob, 0);
    check(
      "[C] jours calendaires consécutifs en mobile",
      continuMob.ok,
      continuMob.ok ? mob.map((p) => p.numero).join(" ") : `trou avant ${continuMob.attendu}`
    );
    const bandeMob = await deuxPages(page, ".daysel .day", BANDEAU_MOBILE);
    const idxDimMob = bandeMob.pastilles.findIndex((_, i) => jourSemaine(jour(i)) === 0);
    check(
      "[C] le dimanche n'est pas grisé en mobile",
      idxDimMob >= 0 && !bandeMob.pastilles[idxDimMob].ferme,
      `index ${idxDimMob}`
    );
    if (idxDimMob >= 0) {
      await page.goto(creneauxURL);
      await page.waitFor("document.querySelector('.daysel .day')");
      await sleep(900);
      await choisirJour(page, bandeMob, jour(idxDimMob));
      const heuresMob = await page.eval(CRENEAUX_MOBILE);
      check(
        "[C] le dimanche propose de vrais créneaux en mobile",
        heuresMob.length > 0,
        heuresMob.length ? `${heuresMob.length} créneaux` : "grille vide"
      );
      await page.shot("C-dimanche-mobile");
    }

    /* ========== D · Médecin fermé le week-end : affiché mais grisé ========== */
    await poserHoraires([1, 2, 3, 4, 5]);
    page = await nouvelOnglet(cdp, page);
    await page.taille(1366, 950, false);
    await page.goto(ficheURL);
    await page.waitFor(`document.querySelector('button[class*="w-[58px]"]')`);
    await sleep(900);
    const bandeF = await deuxPages(page, 'button[class*="w-[58px]"]', BANDEAU_WEB);
    const ferme = bandeF.pastilles;
    const idxDimF = ferme.findIndex((_, i) => jourSemaine(jour(i)) === 0);
    const idxSamF = ferme.findIndex((_, i) => jourSemaine(jour(i)) === 6);
    check("[D] le week-end reste AFFICHÉ même fermé", idxDimF >= 0 && idxSamF >= 0, `dim ${idxDimF} · sam ${idxSamF}`);
    check("[D] le dimanche fermé est grisé", idxDimF >= 0 && ferme[idxDimF].ferme === true);
    check("[D] le samedi fermé est grisé", idxSamF >= 0 && ferme[idxSamF].ferme === true);
    check(
      "[D] les jours ouverts, eux, restent cliquables",
      ferme.some((p, i) => ![0, 6].includes(jourSemaine(jour(i))) && !p.ferme)
    );
    await page.shot("D-weekend-ferme");

    /* ---------- Console ---------- */
    const bruit = page.console.filter(
      (l) => !/favicon|ERR_BLOCKED_BY_CLIENT|Multiple GoTrueClient/i.test(l)
    );
    check("aucune erreur console (fiche patient)", bruit.length === 0, bruit.slice(0, 3).join(" | "));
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
