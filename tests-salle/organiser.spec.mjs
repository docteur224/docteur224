/* Organiser la journée : ordre, transfert, absence, décalage, messages. Personnes inventées, base jetable. */
import { expect, test } from "@playwright/test";
import { arreter, reconstruire } from "../scripts/base-locale/base.mjs";
import { cookieSession, ouvrirFauxSupabase } from "../scripts/base-locale/faux-supabase.mjs";
import { poserHorloge, regler } from "../scripts/base-locale/horloge.mjs";
import { a, droits, id, JOUR, lire, peupler, poserRdv, rpc } from "../scripts/base-locale/jeu-essai.mjs";

const PAGE = "/espace-assistant/salle-attente";
let c, g, faux;
test.use({ actionTimeout: 10_000 });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  c = await reconstruire();
  g = await peupler(c);
  await poserHorloge(c, a("10:00"));
  await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
  const { rows: [{ email }] } = await c.query("select email from utilisateurs where id = $1", [g.assistante]);
  await rpc(c, g.diallo, "inviter_assistante", { p_email: email, p_permissions: droits() });
  await rpc(c, g.assistante, "repondre_invitation_medecin", { p_medecin: g.diallo, p_accepter: true });
  faux = await ouvrirFauxSupabase();
});
test.afterEach(async ({ browser }) => { for (const x of browser.contexts()) await x.close(); });
test.afterAll(async () => { await faux?.fermer(); await c?.end(); arreter(); });
test.beforeEach(async () => {
  await c.query("delete from rendez_vous; delete from salle_journal; delete from salle_envois; delete from absences; delete from messages_envoyes");
  await regler(c, a("08:00"));
});

const horloge = (heure) => regler(c, a(heure).replace(":00Z", ":10Z"));
async function ouvrir(browser, { compte = g.assistante, chemin = PAGE, heure = "10:30", ...options } = {}) {
  await horloge(heure);
  const contexte = await browser.newContext(options);
  await contexte.addCookies([cookieSession(compte)]);
  const page = await contexte.newPage();
  page.erreurs = [];
  page.on("pageerror", (e) => page.erreurs.push(e.message));
  await page.clock.install({ time: new Date(a(heure)) });
  await page.goto(chemin);
  await expect(page.locator(".vt-salle-medecin").first()).toBeVisible({ timeout: 20_000 });
  return page;
}
const carte = (page, nom) => page.getByRole("region", { name: nom });
const noms = (page, medecin = /Barry/) => carte(page, medecin).locator(".vt-salle-patient .vt-salle-qui > p:first-child")
  .evaluateAll((l) => l.map((x) => x.lastChild.textContent.split(" ")[0]));
const ordre = (page, attendu, medecin) => expect.poll(() => noms(page, medecin)).toEqual(attendu);
const jour = (page, nom) => page.locator(".vt-rdv", { hasText: nom });
const avis = (page, texte) => page.locator(".vt-notification", { hasText: texte });
const poignee = (page, nom) => page.getByRole("button", { name: new RegExp(`Déplacer ${nom}`) });
const dansLaBase = async (r) => { const x = await lire(c, r); return { medecin: x.medecin_id, heure: x.heure.slice(0, 5), statut: x.statut, place: x.position_manuelle, creneau: x.occupe_creneau }; };
/** Trois patients présents chez Barry : Mamadou 09:00, Fatou 09:30, Ibrahima 10:00. */
async function troisPresents() {
  const r = [];
  for (const [i, h] of ["09:00", "09:30", "10:00"].entries()) {
    const x = await poserRdv(c, g.barry, h, g.patients[i]);
    await rpc(c, g.assistante, "salle_arriver", { p_action: id(), p_rdv: x, p_clic: a("08:00") });
    r.push(x);
  }
  return r;
}
async function glisserSouris(page, de, vers, dy = 0) {
  const p = await poignee(page, de).boundingBox();
  const cible = await vers.boundingBox();
  await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
  await page.mouse.down();
  await page.mouse.move(cible.x + 20, cible.y + cible.height / 2 + dy, { steps: 12 });
}

test("glisser à la souris change la place, jamais l'heure ; « Rétablir » et « Annuler » reviennent", async ({ browser }) => {
  const r = await troisPresents();
  const page = await ouvrir(browser);
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"]);
  const lignes = carte(page, /Barry/).locator(".vt-salle-patient");

  // En l'air : la position est annoncée, rien n'est encore enregistré. Échap repose.
  await glisserSouris(page, "Ibrahima", lignes.first(), -20);
  await expect(lignes.last()).toContainText("Position 1");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"]);

  await glisserSouris(page, "Ibrahima", lignes.first(), -20);
  await page.screenshot({ path: "test-results/salle/glisser.png" });
  await page.mouse.up();
  await ordre(page, ["Ibrahima", "Mamadou", "Fatou"]);
  await expect(avis(page, "Ibrahima Keita passe en position 1.")).toBeVisible();
  await expect(lignes.first()).toContainText("Déplacé à la main");
  await expect(lignes.first()).toContainText("10:00");
  expect((await dansLaBase(r[2])).heure).toBe("10:00");

  await avis(page, "passe en position 1").getByRole("button", { name: "Annuler" }).click();
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"]);
  expect((await dansLaBase(r[2])).place).toBeNull();

  await glisserSouris(page, "Mamadou", lignes.nth(1), 20);
  await page.mouse.up();
  await ordre(page, ["Fatou", "Mamadou", "Ibrahima"]);
  await page.getByRole("button", { name: "Rétablir" }).click();
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"]);
  await expect(page.getByText("Ordre modifié à la main")).toHaveCount(0);
  expect(page.erreurs).toEqual([]);
});

test("au clavier : flèches haut et bas, et le clavier suit le patient", async ({ browser }) => {
  await troisPresents();
  const page = await ouvrir(browser);
  await poignee(page, "Mamadou").focus();
  await page.keyboard.press("ArrowDown");
  await ordre(page, ["Fatou", "Mamadou", "Ibrahima"]);
  await expect(poignee(page, "Mamadou")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await ordre(page, ["Fatou", "Ibrahima", "Mamadou"]);
  await expect(poignee(page, "Mamadou")).toBeFocused();
  // Trois appuis rapides : un seul déplacement enregistré.
  await expect(avis(page, "Mamadou Bah passe en position 3.")).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"]);
  await expect(avis(page, "Mamadou Bah passe en position 1.")).toBeVisible();
  await expect.poll(async () => (await c.query("select count(*)::int n from salle_journal where type = 'placer'")).rows[0].n).toBeLessThanOrEqual(3);
  // Par le menu aussi.
  const menu = page.getByRole("button", { name: "Autres actions pour Ibrahima Keita" });
  await menu.scrollIntoViewIfNeeded(); // un menu se ferme quand la page défile
  await page.waitForTimeout(200);
  await menu.click();
  await page.getByRole("menuitem", { name: /Passer en premier/ }).click();
  await ordre(page, ["Ibrahima", "Mamadou", "Fatou"]);
  expect(page.erreurs).toEqual([]);
});

test("au doigt, sur un téléphone de 390 px", async ({ browser }) => {
  await troisPresents();
  const page = await ouvrir(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const lignes = carte(page, /Barry/).locator(".vt-salle-patient");
  await lignes.last().scrollIntoViewIfNeeded();
  const p = await poignee(page, "Ibrahima").boundingBox();
  const cible = await lignes.nth(1).boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const x = p.x + p.width / 2, y0 = p.y + p.height / 2, y1 = cible.y + 10;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 10 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await ordre(page, ["Mamadou", "Ibrahima", "Fatou"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/salle/ordre-390.png", fullPage: true });
  expect(page.erreurs).toEqual([]);
});

test("glisser chez un autre médecin est refusé, avec un renvoi vers « Transférer »", async ({ browser }) => {
  const [r] = await troisPresents();
  const page = await ouvrir(browser);
  await glisserSouris(page, "Mamadou", carte(page, /Diallo/));
  await page.mouse.up();
  await expect(avis(page, /utilisez « Transférer »/)).toBeVisible();
  expect((await dansLaBase(r)).medecin).toBe(g.barry);
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"]);
});

test("transférer un patient présent : confirmé, sans doublon, annulable", async ({ browser }) => {
  const [r] = await troisPresents();
  await poserRdv(c, g.diallo, "09:00", g.patients[3]);
  const page = await ouvrir(browser);
  await page.getByRole("button", { name: "Autres actions pour Mamadou Bah" }).click();
  await page.getByRole("menuitem", { name: /Transférer/ }).click();
  const f = page.getByRole("dialog");
  await expect(f).toContainText("a déjà un rendez-vous à 09:00");
  await expect(f).toContainText("Le médecin actuel garde le dossier et ses notes.");
  expect((await dansLaBase(r)).medecin).toBe(g.barry);
  await page.screenshot({ path: "test-results/salle/transferer.png" });
  await f.getByRole("button", { name: /Transférer à .*Diallo/ }).click();
  await ordre(page, ["Mamadou"], /Diallo/);
  await expect(carte(page, /Diallo/)).toContainText(/Transféré \(.*Barry\)/);
  expect(await dansLaBase(r)).toMatchObject({ medecin: g.diallo, creneau: false, statut: "present" });
  await avis(page, "est confié(e)").getByRole("button", { name: "Annuler" }).click();
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"]);
  expect(await dansLaBase(r)).toMatchObject({ medecin: g.barry, creneau: true });
  expect(page.erreurs).toEqual([]);
});

test("patient pas encore arrivé, heure prise : créneau obligatoire, accord SMS, message après 15 secondes", async ({ browser }) => {
  const f = id();
  await c.query("update abonnements set quota_sms = 50"); // sans quota, l'envoi est refusé, comme pour les rappels
  await c.query("insert into patients_sans_compte (id, medecin_id, nom, prenom, telephone) values ($1, $2, 'Diaby', 'Alpha', '+224620000001')", [f, g.barry]);
  const r = await poserRdv(c, g.barry, "11:00", f, { colonne: "patient_sans_compte_id" });
  await poserRdv(c, g.diallo, "11:00", g.patients[3]);
  const page = await ouvrir(browser);
  await jour(page, "Alpha").getByRole("button", { name: "Transférer" }).click();
  const fen = page.getByRole("dialog");
  await expect(fen).toContainText("choisissez un créneau libre");
  const valider = fen.getByRole("button", { name: /Transférer à/ });
  await expect(valider).toBeDisabled();
  await expect(fen.getByRole("button", { name: "11:00", exact: true })).toHaveCount(0);
  await expect(fen.getByRole("button", { name: "10:30", exact: true })).toHaveCount(0); // déjà l'heure
  await expect(fen.getByRole("checkbox")).not.toBeChecked();
  await fen.getByRole("checkbox").check();
  await fen.getByRole("button", { name: "11:30", exact: true }).click();
  await valider.click();
  await expect(jour(page, "Alpha")).toContainText("Décalé, prévu à 11:00");
  await expect(jour(page, "Alpha")).toContainText("Message dans quelques secondes");
  expect(await dansLaBase(r)).toMatchObject({ medecin: g.diallo, heure: "11:30" });
  expect((await c.query("select count(*)::int n from messages_envoyes")).rows[0].n).toBe(0);

  await horloge("10:31");
  await page.clock.runFor(17_000);
  await expect.poll(async () => (await c.query("select motif, canal, statut::text from messages_envoyes")).rows, { timeout: 20_000 })
    .toEqual([{ motif: "salle_attente", canal: "sms", statut: "simule" }]);
  await page.clock.runFor(11_000);
  await expect(jour(page, "Alpha")).toContainText("SMS simulé");
  expect(page.erreurs).toEqual([]);
});

test("sans accord coché : aucun SMS, et l'accueil sait qu'il doit prévenir", async ({ browser }) => {
  const f = id();
  await c.query("insert into patients_sans_compte (id, medecin_id, nom, prenom, telephone) values ($1, $2, 'Diaby', 'Binta', '+224620000003')", [f, g.barry]);
  const r = await poserRdv(c, g.barry, "11:00", f, { colonne: "patient_sans_compte_id" });
  const page = await ouvrir(browser);
  await jour(page, "Binta").getByRole("button", { name: "Décaler" }).click();
  const fen = page.getByRole("dialog");
  await fen.getByRole("button", { name: "14:00", exact: true }).click();
  await page.screenshot({ path: "test-results/salle/decaler.png" });
  await fen.getByRole("button", { name: "Décaler à 14:00" }).click();
  await expect(jour(page, "Binta")).toContainText("À prévenir vous-même");
  await expect(jour(page, "Binta")).toContainText("Décalé, prévu à 11:00");
  expect(await dansLaBase(r)).toMatchObject({ heure: "14:00", statut: "confirme" });
  await horloge("10:31");
  await page.clock.runFor(17_000);
  await expect.poll(async () => (await c.query("select sms_etat from salle_envois where rendez_vous_id = $1", [r])).rows[0].sms_etat, { timeout: 20_000 }).toBe("ignore");
  expect((await c.query("select count(*)::int n from messages_envoyes")).rows[0].n).toBe(0);
});

test("reporter à demain : quitte la journée, visible dans « Terminés », annulable", async ({ browser }) => {
  const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
  const page = await ouvrir(browser);
  await jour(page, "Mamadou").getByRole("button", { name: "Décaler" }).click();
  const fen = page.getByRole("dialog");
  await fen.getByRole("button", { name: "Demain" }).click();
  await fen.getByRole("button", { name: "09:30", exact: true }).click();
  await fen.getByRole("button", { name: /Reporter au jeudi 11 mars/ }).click();
  await expect(avis(page, /reporté au jeudi 11 mars.* à 09:30/)).toBeVisible();
  await expect(jour(page, "Mamadou")).toHaveCount(0);
  await page.getByRole("button", { name: /Terminés/ }).click();
  await expect(jour(page, "Mamadou")).toContainText(/Reporté au jeudi 11 mars.* à 09:30/);
  await avis(page, "reporté au").getByRole("button", { name: "Annuler" }).click();
  await expect(jour(page, "Mamadou")).toHaveCount(0);
  await page.getByRole("button", { name: /Attendus/ }).click();
  await expect(jour(page, "Mamadou")).toBeVisible();
  expect((await dansLaBase(r)).heure).toBe("11:00");
  expect(page.erreurs).toEqual([]);
});

test("médecin absent : répartition proposée, modifiable, créneaux fermés, puis tout s'annule", async ({ browser }) => {
  const [r1, r2, r3] = await troisPresents();
  const r4 = await poserRdv(c, g.barry, "11:00", g.patients[3]);
  const r5 = await poserRdv(c, g.barry, "11:30", g.patients[4]);
  await poserRdv(c, g.diallo, "11:30", g.patients[0]);
  const page = await ouvrir(browser);
  await page.getByRole("button", { name: /Absent, .*Barry/ }).click();
  const fen = page.getByRole("dialog");
  const ligne = (nom) => fen.getByRole("listitem").filter({ hasText: nom });
  await expect(fen).toHaveAccessibleName(/^Absence de .*Barry$/);
  await expect(ligne("Mamadou")).toContainText("Garde son heure, 09:00");
  await expect(ligne("Mariama")).toContainText("Garde son heure, 11:00");
  await expect(ligne("Oumar")).toContainText("Nouvelle heure : 12:00");
  await page.screenshot({ path: "test-results/salle/absent.png" });
  await ligne("Fatou").getByRole("combobox").selectOption({ label: "Ne pas transférer" });
  await fen.getByRole("button", { name: "Confirmer et transférer 4 patients" }).click();
  await expect(avis(page, /absence enregistrée. 4 patients transférés. 1 à traiter/)).toBeVisible();
  await expect(carte(page, /Barry/).getByText("Absent", { exact: true })).toBeVisible();
  await ordre(page, ["Fatou"]);
  expect([(await dansLaBase(r1)).medecin, (await dansLaBase(r2)).medecin, (await dansLaBase(r3)).medecin]).toEqual([g.diallo, g.barry, g.diallo]);
  expect(await dansLaBase(r5)).toMatchObject({ medecin: g.diallo, heure: "12:00" });
  const ouvert = async () => (await c.query("select creneau_ouvert_medecin($1, $2, '15:00') o", [g.barry, JOUR])).rows[0].o;
  expect(await ouvert()).toBe(false);
  // Appeler chez un absent : l'écran dit quoi faire.
  await page.getByRole("button", { name: "Appeler Fatou Sow" }).click();
  await expect(avis(page, /est absent : transférez d’abord Fatou Sow/)).toBeVisible();
  expect((await dansLaBase(r2)).statut).toBe("present");

  await avis(page, "absence enregistrée").getByRole("button", { name: "Annuler" }).click();
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"]);
  for (const r of [r1, r2, r3, r4, r5]) expect((await dansLaBase(r)).medecin).toBe(g.barry);
  expect(await ouvert()).toBe(true);
  await expect(carte(page, /Barry/).getByText("Absent", { exact: true })).toHaveCount(1); // le bouton seul
  expect(page.erreurs).toEqual([]);
});

test("créneau pris entre-temps : rien n'est réparti, et la proposition est refaite ; puis « De retour »", async ({ browser }) => {
  await troisPresents();
  const r = await poserRdv(c, g.barry, "11:00", g.patients[3]);
  const page = await ouvrir(browser);
  await page.getByRole("button", { name: /Absent, .*Barry/ }).click();
  const fen = page.getByRole("dialog");
  const mariama = fen.getByRole("listitem").filter({ hasText: "Mariama" });
  await expect(mariama).toContainText("Garde son heure, 11:00");
  await poserRdv(c, g.diallo, "11:00", g.patients[4]); // réservé en ligne, à l'instant
  await fen.getByRole("button", { name: /Confirmer et transférer/ }).click();
  await expect(fen.getByRole("alert")).toContainText(/prise|réservé/);
  await expect(mariama).toContainText("Nouvelle heure : 11:30");
  expect((await dansLaBase(r)).medecin).toBe(g.barry);
  expect((await c.query("select count(*)::int n from absences")).rows[0].n).toBe(0);
  await fen.getByRole("button", { name: "Confirmer et transférer 4 patients" }).click();
  await expect(carte(page, /Barry/).getByRole("button", { name: "De retour" })).toBeVisible();
  await carte(page, /Barry/).getByRole("button", { name: "De retour" }).click();
  await expect(avis(page, "est de retour. Les transferts sont conservés.")).toBeVisible();
  expect((await dansLaBase(r)).medecin).toBe(g.diallo);
  await expect(page.getByRole("button", { name: /Absent, .*Barry/ })).toBeVisible();
});

test("hors connexion : transférer un présent et déclarer absent, le reste est expliqué, tout part au retour", async ({ browser }) => {
  const [r1, r2] = await troisPresents();
  const r4 = await poserRdv(c, g.barry, "11:00", g.patients[3]);
  const page = await ouvrir(browser);
  await page.waitForLoadState("networkidle");
  await page.context().setOffline(true);
  await expect(page.getByText(/Hors connexion depuis/)).toBeVisible();
  await jour(page, "Mariama").getByRole("button", { name: "Décaler" }).click();
  await expect(avis(page, /Décaler demande la connexion/)).toBeVisible();
  await jour(page, "Mariama").getByRole("button", { name: "Transférer" }).click();
  await expect(avis(page, /pas encore arrivé/)).toBeVisible();

  await page.getByRole("button", { name: "Autres actions pour Mamadou Bah" }).click();
  await page.getByRole("menuitem", { name: /Transférer/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Hors connexion : ce patient rejoint l’autre file");
  await page.getByRole("dialog").getByRole("button", { name: /Transférer à/ }).click();
  await ordre(page, ["Mamadou"], /Diallo/);

  await page.getByRole("button", { name: /Absent, .*Barry/ }).click();
  await expect(page.getByRole("dialog").getByRole("listitem").filter({ hasText: "Mariama" })).toContainText("Au retour de la connexion");
  await page.getByRole("dialog").getByRole("button", { name: "Confirmer et transférer 2 patients" }).click();
  await ordre(page, ["Mamadou", "Fatou", "Ibrahima"], /Diallo/);
  expect((await dansLaBase(r2)).medecin).toBe(g.barry);

  await page.context().setOffline(false);
  await expect(page.getByText(/2 actions envoyées/)).toBeVisible({ timeout: 15_000 });
  expect(await dansLaBase(r1)).toMatchObject({ medecin: g.diallo, creneau: false });
  expect((await dansLaBase(r2)).medecin).toBe(g.diallo);
  expect((await dansLaBase(r4)).medecin).toBe(g.barry);
  // Le patient restant se traite maintenant que les créneaux sont à jour.
  await carte(page, /Barry/).getByRole("button", { name: "Répartir ses patients" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmer et transférer 1 patient" }).click();
  await expect.poll(async () => (await dansLaBase(r4)).medecin).toBe(g.diallo);
  expect(page.erreurs).toEqual([]);
});

test("sans la permission, ni transfert ni absence ; le médecin l'accorde depuis « Équipe »", async ({ browser }) => {
  await troisPresents();
  await c.query("update assistants set peut_transferer = false where id = $1", [g.assistante]);
  await c.query("update assistant_medecins set peut_transferer = false where assistant_id = $1", [g.assistante]);
  const page = await ouvrir(browser);
  await expect(page.getByRole("button", { name: /^Absent, / })).toHaveCount(0);
  await page.getByRole("button", { name: "Autres actions pour Mamadou Bah" }).click();
  await expect(page.getByRole("menuitem", { name: /Modifier l’heure/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Transférer/ })).toHaveCount(0);
  await page.close();

  const medecin = await browser.newContext();
  await medecin.addCookies([cookieSession(g.barry)]);
  const equipe = await medecin.newPage();
  await equipe.goto("/espace-medecin/equipe");
  await equipe.getByRole("button", { name: /Permissions|Modifier/ }).first().click();
  const interrupteur = equipe.getByRole("switch", { name: "Transférer et déclarer absent" });
  await expect(interrupteur).toHaveAttribute("aria-checked", "false");
  await interrupteur.click();
  await equipe.getByRole("dialog").getByRole("button", { name: /Enregistrer/ }).click();
  await expect.poll(async () => (await c.query("select peut_transferer p from assistants where id = $1", [g.assistante])).rows[0].p).toBe(true);
  await c.query("update assistant_medecins set peut_transferer = true where assistant_id = $1", [g.assistante]);
});

test("le médecin confie lui-même un patient à un confrère de la salle", async ({ browser }) => {
  const [r] = await troisPresents();
  const page = await ouvrir(browser, { compte: g.barry, chemin: "/espace-medecin/salle-attente" });
  await page.getByRole("button", { name: "Autres actions pour Mamadou Bah" }).click();
  await page.getByRole("menuitem", { name: /Transférer/ }).click();
  const fen = page.getByRole("dialog");
  await expect(fen.getByRole("radio")).toHaveCount(2); // Diallo et Sylla
  await fen.getByRole("radio", { name: /Sylla/ }).check();
  await fen.getByRole("button", { name: /Transférer à .*Sylla/ }).click();
  await ordre(page, ["Fatou", "Ibrahima"]);
  expect((await dansLaBase(r)).medecin).toBe(g.sylla);
  expect(page.erreurs).toEqual([]);
});

test("fenêtres sur un téléphone de 390 px : rien ne déborde", async ({ browser }) => {
  await troisPresents();
  await poserRdv(c, g.barry, "11:00", g.patients[3]);
  const page = await ouvrir(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.getByRole("button", { name: /Absent, .*Barry/ }).click();
  await expect(page.getByRole("dialog").getByRole("listitem").first()).toBeVisible();
  const deborde = () => page.locator("dialog[open]").evaluate((d) => [...d.querySelectorAll("*")].some((x) => x.getBoundingClientRect().right > innerWidth + 1));
  expect(await deborde()).toBe(false);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/salle/absent-390.png" });
  await page.getByRole("dialog").getByRole("button", { name: "Annuler" }).click();
  await jour(page, "Mariama").getByRole("button", { name: "Décaler" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "11:30", exact: true })).toBeVisible();
  expect(await deborde()).toBe(false);
  await page.screenshot({ path: "test-results/salle/decaler-390.png" });
});
