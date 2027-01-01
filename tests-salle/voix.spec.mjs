/* La console des voix, jusqu'à la TV et aux réglages des salles. Faux Supabase, faux ElevenLabs. */
import http from "node:http";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { arreter, reconstruire } from "../scripts/base-locale/base.mjs";
import { cookieSession, ouvrirFauxSupabase } from "../scripts/base-locale/faux-supabase.mjs";
import { peupler, rpc } from "../scripts/base-locale/jeu-essai.mjs";

const PAGE = "/espace-admin/voix";
const mp3 = (n) => Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.from(`son ${n}`)]);
const fichier = (name, n = name) => ({ name, mimeType: "audio/mpeg", buffer: mp3(n) });
let c, g, faux, eleven, admin;
const labo = { formule: "free", dits: [], panneApres: Infinity, freins: 0, comptes: 0 };

test.use({ actionTimeout: 10_000 });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  c = await reconstruire();
  g = await peupler(c);
  admin = (await c.query("insert into auth.users (id, email) values (gen_random_uuid(), 'admin@exemple.test') returning id")).rows[0].id;
  await c.query(`insert into utilisateurs (id, role, email, nom, prenom, statut, sous_roles_admin) values ($1, 'admin', 'admin@exemple.test', 'Console', 'Awa', 'actif', '{parametres}')
    on conflict (id) do update set role = 'admin', nom = 'Console', prenom = 'Awa', statut = 'actif', sous_roles_admin = '{parametres}'`, [admin]);
  await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true, langues: ["fr", "sus"] }, p_etablissement: g.etab });
  faux = await ouvrirFauxSupabase();
  eleven = http.createServer((req, res) => {
    let corps = "";
    req.on("data", (m) => { corps += m; }).on("end", () => {
      const json = (o, s = 200) => res.writeHead(s, { "content-type": "application/json" }).end(JSON.stringify(o));
      if (req.headers["xi-api-key"] !== "factice") return json({}, 401);
      if (req.url === "/v1/user/subscription") { labo.comptes++; return json({ tier: labo.formule }); }
      if (req.url.startsWith("/v2/voices")) return json({ voices: [{ voice_id: "VoixClaire01", name: "Claire", labels: { gender: "female", language: "fr" } }] });
      if (labo.dits.length >= labo.panneApres) return json({ detail: { status: "quota_exceeded" } }, 401);
      if (labo.freins > 0 && labo.dits.length >= 10) { labo.freins--; return json({ detail: { code: "rate_limit_exceeded" } }, 429); }
      const demande = JSON.parse(corps);
      labo.dits.push(demande);
      res.writeHead(200, { "content-type": "audio/mpeg" }).end(mp3(demande.text + labo.formule));
    });
  });
  await new Promise((r) => eleven.listen(54331, "127.0.0.1", r));
});
test.afterEach(async ({ browser }) => { for (const x of browser.contexts()) await x.close(); });
test.afterAll(async () => {
  eleven?.close(); eleven?.closeAllConnections();
  await faux?.fermer();
  await c?.end();
  arreter();
});
test.beforeEach(async () => {
  await c.query("delete from voix_annonces; update voix_langues set active = true");
  faux.fichiers.clear();
  Object.assign(labo, { formule: "free", dits: [], panneApres: Infinity, freins: 0, comptes: 0 });
});

async function ouvrir(browser, compte = admin, chemin = PAGE, options = {}) {
  const contexte = await browser.newContext({ viewport: { width: 1366, height: 900 }, ...options });
  await contexte.addCookies([cookieSession(compte)]);
  // Aucun son réel : on note seulement ce qui serait joué.
  await contexte.addInitScript(() => { window.__joues = []; HTMLMediaElement.prototype.play = function () { window.__joues.push(this.src); return Promise.resolve(); }; });
  const page = await contexte.newPage();
  page.erreurs = [];
  page.on("pageerror", (e) => page.erreurs.push(e.message));
  await page.goto(chemin);
  return page;
}
const onglet = (page, nom) => page.getByRole("tab", { name: nom });
async function creer(page, nom) {
  await page.getByRole("button", { name: "Nouvelle voix" }).first().click();
  await page.getByRole("dialog").getByLabel("Nom").fill(nom);
  await page.getByRole("dialog").getByRole("button", { name: "Créer" }).click();
  await expect(page.getByRole("heading", { name: nom, exact: true })).toBeVisible();
}
async function importer(page, fichiers) {
  const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Importer des MP3" }).click()]);
  await choix.setFiles(fichiers);
}
async function confirmer(page, bouton, action = bouton) {
  await page.getByRole("button", { name: bouton, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: action, exact: true }).click();
}
/** La liste des sons que la TV reçoit. */
const tv = async (page) => {
  const html = await (await page.request.get("/ecran-appel")).text();
  return JSON.parse(html.match(/\\"sons\\":(\{.*?\})/)[1].replaceAll('\\"', '"'));
};

test("importer, écouter, remplacer, retirer, publier : la TV suit", async ({ browser }) => {
  const page = await ouvrir(browser);
  await onglet(page, "Soussou").click();
  await creer(page, "Voix de Kadiatou");
  await importer(page, [fichier("ticket-01.mp3"), fichier("Ticket 2.mp3"), fichier("cabinet-01.mp3"), fichier("bonjour.mp3"), { name: "ticket-03.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("RIFF pas un mp3") }]);
  await expect(page.getByText("3 sons enregistrés.")).toBeVisible();
  await expect(page.getByText("2 fichiers refusés")).toBeVisible();
  await expect(page.getByText(/ticket-03\.mp3 : Ce fichier n’est pas un MP3/)).toBeVisible();
  await expect(page.getByText("3 sons sur 170")).toBeVisible();
  expect(await tv(page)).toEqual({}); // rien n'est publié

  await confirmer(page, "Publier");
  await expect(page.getByText("Publiée sur les TV")).toBeVisible();
  let sons = await tv(page);
  expect(Object.keys(sons).sort()).toEqual(["sus/cabinet-01", "sus/ticket-01", "sus/ticket-02"]);
  const premier = await page.request.get(sons["sus/ticket-01"]);
  expect(await premier.body()).toEqual(mp3("ticket-01.mp3"));
  expect(premier.headers()["cache-control"]).toContain("immutable");

  await page.getByRole("button", { name: "Ticket 1", exact: true }).click();
  expect((await page.evaluate(() => window.__joues))[0]).toContain(sons["sus/ticket-01"]);
  const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Remplacer" }).click()]);
  await choix.setFiles(fichier("peu importe.mp3", "refait"));
  await expect(page.getByText("Ticket 1 enregistré.")).toBeVisible();
  const ancien = sons["sus/ticket-01"];
  sons = await tv(page);
  expect(sons["sus/ticket-01"]).not.toBe(ancien);
  expect((await page.request.get(ancien)).status()).toBe(404); // l'ancien fichier est effacé
  await page.getByRole("button", { name: "Ticket 2", exact: true }).click();
  await page.getByRole("button", { name: "Retirer", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Retirer le son" }).click();
  await expect(page.getByText("2 sons sur 170")).toBeVisible();
  expect(Object.keys(await tv(page)).sort()).toEqual(["sus/cabinet-01", "sus/ticket-01"]);
  await page.screenshot({ path: "test-results/voix-import.png", fullPage: true });

  await confirmer(page, "Retirer des TV");
  await expect(page.getByText("Non publiée")).toBeVisible();
  expect(await tv(page)).toEqual({});
  await page.getByRole("button", { name: /Actions pour/ }).click();
  await page.getByRole("menuitem", { name: "Supprimer cette voix" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer la voix" }).click();
  await expect(page.getByText("Aucune voix pour cette langue")).toBeVisible();
  expect(faux.fichiers.size).toBe(0);
  const journal = (await c.query("select details ->> 'cible' cible from journal_audit where acteur_id = $1", [admin])).rows.map((x) => x.cible);
  expect(journal).toEqual(Array(4).fill("Voix de Kadiatou")); // créée, publiée, retirée, supprimée
  expect(page.erreurs).toEqual([]);
});

test("ElevenLabs : essais non publiables avec un compte gratuit, puis voix publiée avec un compte payant", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await ouvrir(browser);
  await creer(page, "Claire");
  const generer = () => page.getByRole("button", { name: "Générer avec ElevenLabs" }).click();
  await generer();
  const f = page.getByRole("dialog");
  await expect(f.getByText("essais seulement")).toBeVisible();
  await f.getByLabel("Voix").selectOption({ label: "Claire (femme, fr)" });
  await f.getByRole("button", { name: "Écouter un essai" }).click();
  await expect.poll(() => page.evaluate(() => window.__joues.length)).toBe(1);
  labo.panneApres = 4; // l'essai, puis trois sons
  await f.getByRole("button", { name: "Créer 170 sons" }).click();
  await expect(f.getByText(/crédit ElevenLabs est épuisé/)).toBeVisible();
  await page.screenshot({ path: "test-results/voix-generer.png" });
  await expect(f.getByRole("button", { name: "Créer 167 sons" })).toBeVisible(); // reprend où il s'est arrêté
  expect(labo.dits[1]).toMatchObject({ text: "Ticket un.", language_code: "fr" });
  await f.getByRole("button", { name: "Fermer" }).last().click();
  await expect(page.getByText("3 sons d’essai")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publier", exact: true })).toBeDisabled();

  Object.assign(labo, { formule: "starter", panneApres: Infinity, freins: 1, comptes: 0 });
  await generer();
  await expect(f.getByLabel("Voix")).toBeDisabled(); // un seul timbre par voix
  await f.getByRole("button", { name: "Créer 170 sons" }).click(); // les essais sont refaits
  await expect(f.getByText(/La création reprendra seule/)).toBeVisible();
  await expect(f.getByText("Les 170 sons sont créés")).toBeVisible({ timeout: 120_000 });
  await f.getByRole("button", { name: "Fermer" }).last().click();
  expect(labo.comptes).toBeLessThan(5); // le compte n'est pas relu à chaque son
  await confirmer(page, "Publier");
  await expect(page.getByText("Publiée sur les TV")).toBeVisible();
  expect(Object.keys(await tv(page))).toHaveLength(170);
  expect(faux.fichiers.size).toBe(170); // aucun son d'essai oublié
  await page.screenshot({ path: "test-results/voix-complete.png", fullPage: true });
  expect(page.erreurs).toEqual([]);
});

test("remplacer la voix publiée : les cartes ne changent pas de place, la voix active est nommée", async ({ browser }) => {
  for (const [nom, age] of [["Ancienne", 2], ["Nouvelle", 1]]) {
    const { rows: [v] } = await c.query("insert into voix_annonces (langue, nom, cree_le) values ('fr', $1, now() - make_interval(hours => $2)) returning id", [nom, age]);
    await c.query("insert into voix_sons (voix_id, son, empreinte) values ($1, 'ticket-01', $2)", [v.id, String(age).repeat(40)]);
  }
  await c.query("update voix_annonces set publiee = true where nom = 'Ancienne'");
  const page = await ouvrir(browser);
  const active = page.getByText(/^Voix entendue sur les TV/);
  const cartes = page.locator("#panneau-voix .vt-carte h2");
  await expect(active).toHaveText("Voix entendue sur les TV : Ancienne");
  await expect(cartes).toHaveText(["Nouvelle", "Ancienne"]);
  await page.screenshot({ path: "test-results/voix-deux.png", fullPage: true });
  await confirmer(page, "Publier à la place de « Ancienne »", "Publier");
  await expect(active).toHaveText("Voix entendue sur les TV : Nouvelle");
  await expect(page.getByText("« Nouvelle » remplace « Ancienne » sur les TV.")).toBeVisible();
  await expect(cartes).toHaveText(["Nouvelle", "Ancienne"]);
  expect((await tv(page))["fr/ticket-01"]).toContain("1".repeat(40));
  await expect(page.getByRole("button", { name: "Publier à la place de « Nouvelle »" })).toBeVisible();
  expect(page.erreurs).toEqual([]);
});

test("une langue désactivée disparaît des réglages et des TV ; le choix de la salle revient", async ({ browser }) => {
  const page = await ouvrir(browser);
  await onglet(page, "Soussou").click();
  await creer(page, "Voix");
  await importer(page, [fichier("ticket-01.mp3")]);
  await confirmer(page, "Publier");
  await expect(page.getByText("Publiée sur les TV")).toBeVisible();
  expect(Object.keys(await tv(page))).toEqual(["sus/ticket-01"]);

  const interrupteur = page.getByRole("switch", { name: "Proposer : Soussou" });
  await interrupteur.click();
  await expect(onglet(page, "Soussou (désactivé)")).toBeVisible();
  expect(await tv(page)).toEqual({});

  const salle = await ouvrir(browser, g.gestionnaire, "/espace-etablissement/salle-attente");
  await expect(salle.getByRole("checkbox", { name: "Français" })).toBeChecked();
  await expect(salle.getByRole("checkbox", { name: "Poular" })).toBeVisible();
  await expect(salle.getByText("Soussou")).toHaveCount(0);
  await salle.locator("form", { hasText: "Langues de l’annonce" }).getByRole("button", { name: "Enregistrer" }).click();
  await expect(salle.getByText("Réglages enregistrés.")).toBeVisible();
  expect((await c.query("select langues from salles_attente where etablissement_id = $1", [g.etab])).rows[0].langues).toEqual(["fr", "sus"]);

  await interrupteur.click();
  await expect(onglet(page, "Soussou (désactivé)")).toHaveCount(0);
  await salle.reload();
  await expect(salle.getByRole("checkbox", { name: "Soussou" })).toBeChecked();
  expect([...page.erreurs, ...salle.erreurs]).toEqual([]);
});

test("sans la permission, ni page ni route ; sur téléphone, rien ne dépasse", async ({ browser }) => {
  const mobile = await ouvrir(browser, admin, PAGE, { viewport: { width: 360, height: 740 } });
  await creer(mobile, "Voix");
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  // Les actions du son choisi s'ouvrent sous sa rangée.
  await mobile.getByRole("button", { name: "Ticket 7, manquant" }).click();
  const [bouton, actions, suivant] = await Promise.all([mobile.getByRole("button", { name: "Ticket 7, manquant" }), mobile.getByRole("group", { name: "Actions pour Ticket 7" }), mobile.getByRole("button", { name: "Ticket 8, manquant" })].map((l) => l.boundingBox()));
  expect(actions.y - bouton.y).toBeLessThan(70);
  expect(suivant.y).toBe(bouton.y);
  await mobile.screenshot({ path: "test-results/voix-telephone.png", fullPage: true });
  for (const qui of [g.gestionnaire, g.barry, g.assistante]) {
    const contexte = await browser.newContext();
    await contexte.addCookies([cookieSession(qui)]);
    expect((await contexte.request.get("/api/admin/voix")).status()).toBe(403);
    expect((await contexte.request.patch("/api/admin/voix", { data: { langue: "fr", active: false } })).status()).toBe(403);
    expect((await contexte.request.post("/api/admin/voix/elevenlabs", { data: { modele: "VoixClaire01" } })).status()).toBe(403);
  }
  await c.query("update utilisateurs set sous_roles_admin = '{finance}' where id = $1", [admin]);
  expect((await mobile.request.get("/api/admin/voix")).status()).toBe(403);
  await c.query("update utilisateurs set sous_roles_admin = '{parametres}' where id = $1", [admin]);
});

test("avant la migration 0120, la TV s'ouvre et les réglages montrent toutes les langues", async ({ browser }) => {
  await c.query(readFileSync("supabase/retour-arriere/voix-annonces.sql", "utf8"));
  try {
    const salle = await ouvrir(browser, g.gestionnaire, "/espace-etablissement/salle-attente");
    await expect(salle.getByRole("checkbox", { name: "Malinké" })).toBeVisible();
    expect((await salle.request.get("/ecran-appel")).status()).toBe(200);
    const page = await ouvrir(browser);
    await expect(page.getByText("Les voix n’ont pas pu être lues")).toBeVisible();
    expect(salle.erreurs).toEqual([]);
  } finally {
    await c.query(readFileSync("supabase/migrations/0120_voix_annonces.sql", "utf8"));
    await c.query(readFileSync("supabase/migrations/0121_voix_tickets_150.sql", "utf8"));
  }
});
