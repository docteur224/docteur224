/* Clôturer la journée, puis le lendemain. Personnes inventées, base jetable. */
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { arreter, reconstruire } from "../scripts/base-locale/base.mjs";
import { cookieSession, ouvrirFauxSupabase } from "../scripts/base-locale/faux-supabase.mjs";
import { poserHorloge, regler } from "../scripts/base-locale/horloge.mjs";
import { a, droits, id, lire, peupler, poserRdv, rpc } from "../scripts/base-locale/jeu-essai.mjs";

const PAGE = "/espace-assistant/salle-attente";
const LENDEMAIN = "2027-03-11";
let c, g, faux, salle;
test.use({ actionTimeout: 10_000 });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  mkdirSync("test-results/salle", { recursive: true });
  c = await reconstruire();
  g = await peupler(c);
  await poserHorloge(c, a("07:00"));
  salle = await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
  const { rows: [{ email }] } = await c.query("select email from utilisateurs where id = $1", [g.assistante]);
  await rpc(c, g.diallo, "inviter_assistante", { p_email: email, p_permissions: droits() });
  await rpc(c, g.assistante, "repondre_invitation_medecin", { p_medecin: g.diallo, p_accepter: true });
  faux = await ouvrirFauxSupabase();
});
test.afterEach(async ({ browser }) => { for (const x of browser.contexts()) await x.close(); });
test.afterAll(async () => { await faux?.fermer(); await c?.end(); arreter(); });
test.beforeEach(async () => {
  await c.query(`delete from rendez_vous; delete from salle_journal; delete from salle_envois; delete from absences;
    delete from salle_presences; delete from salle_coupures; delete from salle_nuits`);
  await regler(c, a("08:00"));
});

const horloge = (heure, jour) => regler(c, a(heure, jour).replace(":00Z", ":10Z"));
async function ouvrir(browser, { compte = g.assistante, chemin = PAGE, heure = "18:05", jour, ...options } = {}) {
  await horloge(heure, jour);
  const contexte = await browser.newContext(options);
  await contexte.addCookies([cookieSession(compte)]);
  const page = await contexte.newPage();
  page.erreurs = [];
  page.on("pageerror", (e) => page.erreurs.push(e.message));
  await page.clock.install({ time: new Date(a(heure, jour)) });
  await page.goto(chemin);
  await expect(page.locator(".vt-salle-medecin").first()).toBeVisible({ timeout: 20_000 });
  return page;
}
/** L'accueil est resté connecté toute la journée. */
const connecte = () => c.query("insert into salle_presences values ($1, $3, $4), ($2, $3, $4)", [g.barry, g.diallo, a("07:55"), a("18:04")]);
/** Mamadou jamais arrivé, Fatou en consultation, Ibrahima présent, Mariama jamais arrivée chez Diallo. */
async function journee() {
  const agir = (nom, r, heure) => rpc(c, g.assistante, nom, { p_action: id(), p_rdv: r, p_clic: a(heure), p_hors_ligne: true });
  const r = [];
  for (const [i, [m, h]] of [[g.barry, "09:00"], [g.barry, "10:00"], [g.barry, "11:00"], [g.diallo, "09:00"]].entries()) r.push(await poserRdv(c, m, h, g.patients[i]));
  await regler(c, a("17:30"));
  await agir("salle_arriver", r[1], "09:55"); await agir("salle_appeler", r[1], "10:05"); await agir("salle_faire_entrer", r[1], "10:06");
  await agir("salle_arriver", r[2], "10:50");
  return r;
}
const statuts = async (r) => { const l = []; for (const x of r) l.push((await lire(c, x)).statut); return l; };
const fenetre = (page) => page.getByRole("dialog");
const choix = (page, nom) => fenetre(page).getByLabel(`Statut final de ${nom}`);
const cloturer = (page) => page.getByRole("button", { name: "Clôturer la journée" }).first().click();

test("à la fermeture : rappel, choix proposés, « Valider » enregistre, le reste attend", async ({ browser }) => {
  const r = await journee();
  await connecte();
  const page = await ouvrir(browser);
  await expect(page.getByText("C’est l’heure de clôturer : 4 rendez-vous sans statut final")).toBeVisible();
  await cloturer(page);
  await expect(fenetre(page)).toContainText("4 rendez-vous sans statut final.");
  await expect(choix(page, "Mamadou Bah")).toHaveValue("absent");
  await expect(choix(page, "Fatou Sow")).toHaveValue("honore");
  await expect(choix(page, "Ibrahima Keita")).toHaveValue("");
  await expect(fenetre(page)).toContainText("À minuit, les patients jamais arrivés passeront en « Non honoré »");
  await page.screenshot({ path: "test-results/salle/cloturer.png" });
  await choix(page, "Mariama Balde").selectOption("Honoré");
  await fenetre(page).getByRole("button", { name: "Valider 3 statuts" }).click();
  await expect(fenetre(page)).toHaveCount(0);
  await expect(page.locator(".vt-notification", { hasText: "3 statuts enregistrés." })).toBeVisible();
  expect(await statuts(r)).toEqual(["absent", "honore", "present", "honore"]);
  await expect(page.getByText("C’est l’heure de clôturer : 1 rendez-vous sans statut final")).toBeVisible();
  expect(page.erreurs).toEqual([]);
});

test("coupure signalée : plus aucun « Non honoré » d'office, et le lendemain un rappel permet de finir", async ({ browser }) => {
  const r = await journee();
  await connecte();
  const page = await ouvrir(browser);
  await cloturer(page);
  await fenetre(page).getByLabel("Il y a eu une coupure aujourd’hui").check();
  await expect(fenetre(page)).toContainText("Rien ne passera en « Non honoré » à minuit");
  await expect(choix(page, "Mamadou Bah")).toHaveValue("");
  await fenetre(page).getByRole("button", { name: "Valider 1 statut" }).click();
  await expect(fenetre(page)).toHaveCount(0);
  await page.context().close();

  await regler(c, a("00:00", LENDEMAIN));
  await c.query("select salle_passer_minuit()");
  expect(await statuts(r)).toEqual(["confirme", "honore", "present", "confirme"]);

  const matin = await ouvrir(browser, { heure: "08:00", jour: LENDEMAIN });
  await expect(matin.getByText("3 rendez-vous des jours passés sans statut final")).toBeVisible();
  await expect(matin.getByText(/À cause d’une coupure/)).toBeVisible();
  await matin.screenshot({ path: "test-results/salle/lendemain.png" });
  await matin.getByRole("button", { name: "Terminer", exact: true }).click();
  await expect(fenetre(matin)).toContainText("Jours passés à terminer");
  await expect(fenetre(matin).getByRole("button", { name: "Valider", exact: true })).toBeDisabled();
  await choix(matin, "Mamadou Bah").selectOption("Honoré");
  await choix(matin, "Ibrahima Keita").selectOption("Parti");
  await choix(matin, "Mariama Balde").selectOption("Non honoré");
  await fenetre(matin).getByRole("button", { name: "Valider 3 statuts" }).click();
  await expect(fenetre(matin)).toHaveCount(0);
  await expect(matin.getByText(/passés? sans statut/)).toHaveCount(0);
  expect(await statuts(r)).toEqual(["honore", "honore", "parti", "absent"]);
  expect(matin.erreurs).toEqual([]);
});

test("coupure constatée par le système : annoncée, et rien n'est proposé d'office", async ({ browser }) => {
  await journee();
  await c.query("insert into salle_presences values ($1, $3, $4), ($2, $3, $5), ($2, $6, $4)",
    [g.diallo, g.barry, a("07:55"), a("18:04"), a("13:00"), a("14:10")]);
  const page = await ouvrir(browser);
  await cloturer(page);
  await expect(fenetre(page)).toContainText(/Barry : accueil déconnecté pendant 1 h 10/);
  await expect(choix(page, "Mamadou Bah")).toHaveValue("");
  await expect(choix(page, "Mariama Balde")).toHaveValue("absent");
});

test("la page ouverte signale sa présence, même derrière une autre fenêtre, et se tait sans réseau", async ({ browser }) => {
  const page = await ouvrir(browser, { heure: "09:00" });
  const fin = async () => (await c.query("select max(fin) f from salle_presences where medecin_id = $1", [g.barry])).rows[0].f?.toISOString().slice(11, 16);
  await expect.poll(fin).toBe("09:00");
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true }));
  await horloge("09:06");
  await page.clock.setSystemTime(new Date(a("09:06")));
  await page.clock.runFor(11_000);
  await expect.poll(fin).toBe("09:06");
  await page.context().setOffline(true);
  await horloge("09:12");
  await page.clock.setSystemTime(new Date(a("09:12")));
  await page.clock.runFor(11_000);
  await page.waitForTimeout(500);
  expect(await fin()).toBe("09:06");
});

test("clôturer sans réseau : gardé sur l'appareil, « Non honoré » jamais proposé, tout part au retour", async ({ browser }) => {
  const r = await journee();
  await connecte();
  const page = await ouvrir(browser);
  await page.context().setOffline(true);
  await expect(page.getByText(/Hors connexion depuis/)).toBeVisible();
  await cloturer(page);
  await expect(choix(page, "Mamadou Bah")).toHaveValue("");
  await fenetre(page).getByLabel("Il y a eu une coupure aujourd’hui").check();
  await choix(page, "Ibrahima Keita").selectOption("Parti");
  await fenetre(page).getByRole("button", { name: "Valider 2 statuts" }).click();
  await expect(fenetre(page)).toHaveCount(0);
  await expect(page.getByText(/3 actions à envoyer/)).toBeVisible();
  expect(await statuts(r)).toEqual(["confirme", "en_consultation", "present", "confirme"]);
  await page.context().setOffline(false);
  await expect.poll(() => statuts(r)).toEqual(["confirme", "honore", "parti", "confirme"]);
  expect((await c.query("select count(*)::int n from salle_coupures where salle_id = $1", [salle])).rows[0].n).toBe(1);
  expect(page.erreurs).toEqual([]);
});

test("un patient change pendant la clôture : lui seul est refusé, et on le dit", async ({ browser }) => {
  const r = await journee();
  await connecte();
  const page = await ouvrir(browser);
  await cloturer(page);
  await expect(choix(page, "Mamadou Bah")).toHaveValue("absent");
  await page.route("**/rpc/salle_journee", (x) => x.abort("failed"));
  await rpc(c, g.assistante, "salle_arriver", { p_action: id(), p_rdv: r[0] });
  await page.unroute("**/rpc/salle_journee");
  await fenetre(page).getByRole("button", { name: /^Valider/ }).click();
  // Relu à temps, « Non honoré » n'est plus proposé ; sinon la base refuse. Jamais les deux perdus.
  await expect.poll(async () => (await statuts(r))[0]).toBe("present");
  await expect.poll(async () => (await statuts(r))[1]).toBe("honore");
});

test("au téléphone et au clavier ; sans la permission, pas de clôture", async ({ browser }) => {
  await journee();
  await connecte();
  const page = await ouvrir(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/salle/telephone-cloture-page.png" });
  await cloturer(page);
  await expect(choix(page, "Mamadou Bah")).toBeVisible();
  expect(await fenetre(page).evaluate((f) => f.scrollWidth <= f.clientWidth)).toBe(true);
  await page.screenshot({ path: "test-results/salle/telephone-cloture.png" });
  await page.keyboard.press("Escape");
  await expect(fenetre(page)).toHaveCount(0);
  await page.context().close();

  const droit = async (v) => {
    await c.query("update assistants set peut_confirmer_annuler = $2 where id = $1", [g.assistante, v]);
    await c.query("update assistant_medecins set peut_confirmer_annuler = $2 where assistant_id = $1", [g.assistante, v]);
  };
  await droit(false);
  try {
    const sans = await ouvrir(browser);
    await expect(sans.getByRole("button", { name: "Clôturer la journée" })).toHaveCount(0);
    await expect(sans.getByText(/heure de clôturer/)).toHaveCount(0);
  } finally { await droit(true); }
});

test("la vidange de chaque minute passe minuit, puis prévient à 8 h", async ({ browser }) => {
  const r = await journee();
  await connecte();
  const page = await ouvrir(browser, { heure: "00:01", jour: LENDEMAIN });
  const vider = async () => (await page.request.post("/api/emails/drainer")).json();
  const premier = await vider();
  expect([premier.nuit, premier.salle.envoyes]).toEqual([{ passes: 2, anonymises: 0 }, 0]);
  expect(await statuts(r)).toEqual(["absent", "en_consultation", "present", "absent"]);
  expect((await vider()).nuit.passes).toBe(0);
  await horloge("08:00", LENDEMAIN);
  expect((await vider()).salle.envoyes).toBe(2);
});
