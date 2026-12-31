/* Une journée d'accueil sans réseau, puis le retour. Personnes inventées, base jetable. */
import { expect, test } from "@playwright/test";
import { arreter, reconstruire } from "../scripts/base-locale/base.mjs";
import { cookieSession, ouvrirFauxSupabase } from "../scripts/base-locale/faux-supabase.mjs";
import { poserHorloge, regler } from "../scripts/base-locale/horloge.mjs";
import { a, lire, peupler, poserRdv, rpc } from "../scripts/base-locale/jeu-essai.mjs";

const PAGE = "/espace-assistant/salle-attente";
const DEMAIN = "2027-03-11";
let c, g, faux;
test.use({ actionTimeout: 10_000 });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  c = await reconstruire();
  g = await peupler(c);
  await poserHorloge(c, a("10:00"));
  await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
  faux = await ouvrirFauxSupabase();
});
// Une page laissée ouverte garde sa mémoire et continue d'interroger la base suivante.
test.afterEach(async ({ browser }) => { for (const x of browser.contexts()) await x.close(); });
test.afterAll(async () => {
  await faux?.fermer();
  await c?.end();
  arreter();
});
test.beforeEach(() => c.query("delete from rendez_vous; delete from salle_journal; delete from salle_envois; delete from salle_appareils"));

const horloge = (heure, jour) => regler(c, a(heure, jour).replace(":00Z", ":10Z"));
async function ouvrir(browser, { compte = g.assistante, chemin = PAGE, heure = "10:00", expire, ...options } = {}) {
  await horloge(heure);
  const contexte = await browser.newContext({ serviceWorkers: "allow", ...options });
  await contexte.addCookies([cookieSession(compte, expire && Date.parse(expire) / 1000)]);
  const page = await contexte.newPage();
  page.erreurs = [];
  page.on("pageerror", (e) => page.erreurs.push(e.message));
  await page.clock.install({ time: new Date(a(heure)) });
  await page.goto(chemin);
  await expect(page.locator(".vt-salle-medecin").first()).toBeVisible({ timeout: 20_000 });
  return page;
}
/** L'heure avance dans la page, et dans la base. */
async function avancer(page, heure, jour) {
  await horloge(heure, jour);
  await page.clock.setSystemTime(new Date(a(heure, jour)));
  await page.clock.runFor(11_000);
}
/** La page et la liste sont gardées sur l'appareil. */
async function prete(page, chemin = PAGE) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(async () => {
    await page.clock.runFor(11_000);
    expect(await page.evaluate(async (u) => !!(await (await caches.open("d224-salle")).match(new URL(u, location.origin).href)), chemin)).toBe(true);
  }).toPass({ timeout: 40_000 });
  await page.waitForLoadState("networkidle");
}
const gardees = (page) => page.evaluate(() => new Promise((ok) => {
  const d = indexedDB.open("d224-salle");
  d.onsuccess = () => {
    if (!d.result.objectStoreNames.contains("infos")) return ok({ cles: [], actions: [] });
    const t = d.result.transaction(["infos", "actions"]);
    const [i, x] = [t.objectStore("infos").getAllKeys(), t.objectStore("actions").getAll()];
    t.oncomplete = () => { d.result.close(); ok({ cles: i.result, actions: x.result }); };
  };
}));
const carte = (page, nom = /Barry/) => page.getByRole("region", { name: nom });
const ligne = (page, nom) => page.locator(".vt-rdv", { hasText: nom });
const present = (page, nom) => ligne(page, nom).getByRole("button", { name: "Présent" }).click();
const statut = async (r) => (await lire(c, r)).statut;
const hhmm = (d) => d?.toISOString().slice(11, 16);

test("10 heures sans réseau, page rechargée, jeton expiré : tout part au retour, une seule fois", async ({ browser }) => {
  const [mamadou, fatou, ibrahima] = g.patients;
  const [r1, r2, r3] = [await poserRdv(c, g.barry, "10:00", mamadou), await poserRdv(c, g.barry, "10:30", fatou), await poserRdv(c, g.barry, "11:00", ibrahima)];
  const page = await ouvrir(browser, { expire: a("10:15") });
  await prete(page);
  await page.context().setOffline(true);
  await expect(page.getByText(/Hors connexion depuis 10:0\d/)).toBeVisible();
  await expect(page.getByText("Aucune action à envoyer.")).toBeVisible();

  await avancer(page, "10:20");
  await page.getByRole("button", { name: /À qualifier/ }).click();
  await present(page, "Mamadou");
  await page.getByRole("button", { name: /Attendus/ }).click();
  await present(page, "Fatou");
  await expect(carte(page).locator(".vt-salle-patient", { hasText: "Mamadou" })).toContainText("A01");
  await expect(page.getByText("2 actions à envoyer.")).toBeVisible();
  await avancer(page, "10:25");
  await page.getByRole("button", { name: "Appeler Mamadou Bah" }).click();
  await page.getByRole("button", { name: "Faire entrer" }).click();
  await expect(carte(page)).toContainText("En consultation");
  await page.screenshot({ path: "test-results/hors-connexion.png", fullPage: true });

  // Patient sans rendez-vous, puis appelé, sans que la base l'ait jamais vu.
  await page.getByRole("button", { name: "Patient sans rendez-vous" }).click();
  await expect(page.getByRole("dialog")).toContainText("une nouvelle fiche sera ouverte");
  await page.getByLabel(/Prénom/).fill("Kadiatou");
  await page.getByLabel(/^Nom/).fill("Essai");
  await page.getByRole("button", { name: "Ajouter à la file" }).click();
  await expect(carte(page).locator(".vt-salle-patient", { hasText: "Kadiatou" })).toContainText("A03");
  await expect(page.getByText("5 actions à envoyer.")).toBeVisible();

  // Rechargée, comme après une coupure de courant : même file, mêmes actions.
  await avancer(page, "12:00");
  await page.reload();
  await expect(carte(page)).toContainText("Kadiatou Essai");
  await expect(carte(page)).toContainText("En consultation");
  await expect(page.getByText("5 actions à envoyer.")).toBeVisible();
  await expect(page.getByText(/Hors connexion depuis 10:0\d/)).toBeVisible();
  // Une autre page de l'espace n'est pas gardée : on revient à la salle depuis la page de repli.
  await page.goto("/espace-assistant/rendez-vous");
  await page.getByRole("link", { name: "Ouvrir la salle d’attente" }).click();
  await expect(carte(page)).toContainText("Kadiatou Essai");

  await avancer(page, "20:00");
  await page.getByRole("button", { name: /Consultation terminée, Mamadou/ }).click();
  await page.getByRole("button", { name: "Appeler Kadiatou Essai" }).click();
  await expect(page.getByText("7 actions à envoyer.")).toBeVisible();
  expect([await statut(r1), await statut(r2)]).toEqual(["confirme", "confirme"]);

  await page.context().setOffline(false);
  await avancer(page, "20:01");
  // Le jeton se renouvelle d'abord : une ou deux relectures.
  await expect(page.getByText(/Connexion revenue : 7 actions envoyées/)).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/Hors connexion/)).toHaveCount(0);
  const l = await lire(c, r1);
  expect([l.statut, l.ticket, hhmm(l.arrive_a), hhmm(l.entre_a), hhmm(l.termine_a)]).toEqual(["honore", "A01", "10:20", "10:25", "20:00"]);
  const sans = (await c.query("select statut, ticket from rendez_vous where sans_rendez_vous")).rows;
  expect(sans).toEqual([{ statut: "appele", ticket: "A03" }]);
  // Règle : après une coupure, personne ne passe tout seul en « Non honoré ».
  expect(await statut(r3)).toBe("confirme");
  expect((await c.query("select count(*)::int n, bool_and(hors_ligne) h from salle_journal")).rows[0]).toEqual({ n: 7, h: true });
  expect((await gardees(page)).actions).toEqual([]);
  expect(page.erreurs).toEqual([]);
});

test("réponse perdue en route : le geste ne compte qu'une fois ; Wi-Fi sans internet reconnu", async ({ browser }) => {
  const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
  const page = await ouvrir(browser);
  await prete(page);
  faux.panne.perdre.add("salle_arriver");
  await present(page, "Mamadou");
  await expect(page.getByText(/Mamadou Bah : arrivée enregistrée/)).toBeVisible();
  await avancer(page, "10:01");
  await expect(page.getByText(/actions? à envoyer/)).toHaveCount(0);
  expect((await c.query("select count(*)::int n from salle_journal")).rows[0].n).toBe(1);
  await expect(carte(page).locator(".vt-salle-patient")).toContainText("01");

  faux.panne.muet = true;
  await page.getByRole("button", { name: "Appeler Mamadou Bah" }).click();
  await expect(carte(page)).toContainText("Appel en cours");
  await expect(page.getByText("1 action à envoyer.")).toBeVisible();
  expect(await statut(r)).toBe("present");
  faux.panne.muet = false;
  await avancer(page, "10:02");
  await expect(page.getByText(/Hors connexion/)).toHaveCount(0);
  expect((await lire(c, r)).nb_appels).toBe(1);
});

test("« Annuler » et « Corriger » hors connexion", async ({ browser }) => {
  const [r1, r2] = [await poserRdv(c, g.barry, "09:00", g.patients[0]), await poserRdv(c, g.barry, "09:30", g.patients[1])];
  const page = await ouvrir(browser);
  await prete(page);
  await page.context().setOffline(true);
  await expect(page.getByText(/Hors connexion/)).toBeVisible();
  await page.getByRole("button", { name: /À qualifier/ }).click();
  await ligne(page, "Mamadou").getByRole("button", { name: "Non honoré" }).click();
  await page.locator(".vt-notification", { hasText: "non honoré" }).getByRole("button", { name: "Annuler" }).click();
  await expect(ligne(page, "Mamadou")).toBeVisible();
  await expect(page.getByText("Aucune action à envoyer.")).toBeVisible();
  // Heure d'arrivée réelle, saisie après coup.
  await present(page, "Fatou");
  await page.getByRole("button", { name: "Autres actions pour Fatou Sow" }).click();
  await page.getByRole("menuitem", { name: /Modifier l’heure d’arrivée/ }).click();
  await page.getByLabel(/Arrivé à/).fill("09:40");
  await page.getByRole("button", { name: "Enregistrer l’heure" }).click();
  await page.getByRole("button", { name: "Appeler Fatou Sow" }).click();
  await page.getByRole("button", { name: "Annuler l’appel" }).click();
  await expect(page.getByRole("button", { name: "Appeler Fatou Sow" })).toBeVisible();
  await page.context().setOffline(false);
  await avancer(page, "10:05");
  await expect(page.getByText(/Hors connexion/)).toHaveCount(0);
  const l = await lire(c, r2);
  expect([l.statut, hhmm(l.arrive_a), l.nb_appels]).toEqual(["present", "09:40", 0]);
  expect(await statut(r1)).toBe("confirme");
  expect((await c.query("select count(*)::int n from salle_envois")).rows[0].n).toBe(0);
});

test("deux appareils : l'état le plus avancé gagne, un conflit se tranche, un refus se voit", async ({ browser }) => {
  const [r1, r2, r3] = [await poserRdv(c, g.barry, "09:00", g.patients[0]), await poserRdv(c, g.barry, "09:30", g.patients[1]), await poserRdv(c, g.barry, "10:00", g.patients[2])];
  const page = await ouvrir(browser);
  await prete(page);
  await page.context().setOffline(true);
  await expect(page.getByText(/Hors connexion/)).toBeVisible();
  await page.getByRole("button", { name: /À qualifier/ }).click();
  await present(page, "Mamadou");
  await present(page, "Fatou");
  await page.getByRole("button", { name: /Attendus/ }).click();
  await present(page, "Ibrahima");
  // Pendant ce temps, sur un autre appareil : le premier est reçu, le deuxième noté absent, le troisième parti ailleurs.
  const ailleurs = (nom, r, plus) => rpc(c, g.barry, nom, { p_action: crypto.randomUUID(), p_rdv: r, ...plus });
  await regler(c, a("10:03"));
  for (const nom of ["salle_arriver", "salle_appeler", "salle_faire_entrer"]) await ailleurs(nom, r1);
  await ailleurs("salle_marquer_non_honore", r2);
  await c.query("update rendez_vous set medecin_id = $1 where id = $2", [g.sylla, r3]);

  await page.context().setOffline(false);
  await avancer(page, "10:05");
  await expect(page.getByText(/1 était déjà dépassée par un autre appareil/)).toBeVisible();
  expect([await statut(r1), await statut(r2)]).toEqual(["en_consultation", "absent"]);
  const refuse = page.getByRole("alert").filter({ hasText: "n’ont pas pu être enregistrées" });
  await expect(refuse).toContainText("Ibrahima Keita, « Présent » à 10:0");
  await expect(refuse).toContainText("Vous n'avez pas ce droit pour ce médecin.");
  await expect(page.getByText("Quel statut est le bon ?")).toBeVisible();
  await page.screenshot({ path: "test-results/retour-connexion.png", fullPage: true });
  await refuse.getByRole("button", { name: /C’est noté/ }).click();
  await expect(refuse).toHaveCount(0);
  await page.getByRole("button", { name: "Présent, Fatou Sow" }).click();
  await expect(page.getByText("Quel statut est le bon ?")).toHaveCount(0);
  expect(await statut(r2)).toBe("present");
  await expect(carte(page).locator(".vt-salle-patient")).toContainText("Fatou Sow");
});

test("coupure qui dure la nuit : liste du lendemain prête, actions de la veille gardées", async ({ browser }) => {
  const [r1, r2] = [await poserRdv(c, g.barry, "17:00", g.patients[0]), await poserRdv(c, g.barry, "08:30", g.patients[1], { date: DEMAIN })];
  const page = await ouvrir(browser, { heure: "16:50" });
  await prete(page);
  await page.context().setOffline(true);
  await present(page, "Mamadou");
  await avancer(page, "08:20", DEMAIN);
  await expect(page.locator("main")).toContainText(/jeudi 11 mars/i);
  await expect(ligne(page, "Fatou")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Mamadou");
  await expect(page.getByText("1 action à envoyer.")).toBeVisible();
  await present(page, "Fatou");
  await expect(page.getByText("2 actions à envoyer.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("2 actions à envoyer.")).toBeVisible();
  await page.context().setOffline(false);
  await avancer(page, "08:40", DEMAIN);
  await expect(page.getByText(/Hors connexion/)).toHaveCount(0);
  const [l1, l2] = [await lire(c, r1), await lire(c, r2)];
  expect([l1.statut, l1.arrive_a.toISOString().slice(0, 15), l2.statut, hhmm(l2.arrive_a)]).toEqual(["present", "2027-03-10T16:5", "present", "08:20"]);
  // Tout est parti : la liste de la veille s'efface de l'appareil.
  await expect.poll(async () => (await gardees(page)).cles.filter((k) => k.startsWith("journee:"))).toEqual([`journee:${DEMAIN}`, "journee:2027-03-12"]);
});

test("se déconnecter : refusé tant qu'il reste des actions, puis tout est effacé", async ({ browser }) => {
  await poserRdv(c, g.barry, "10:00", g.patients[0]);
  const page = await ouvrir(browser);
  await prete(page);
  await page.context().setOffline(true);
  await present(page, "Mamadou");
  await page.locator(".vt-barre").getByRole("button", { name: "Déconnexion" }).click();
  await expect(page.getByText(/1 action de la salle d’attente n’est pas encore enregistrée/)).toBeVisible();
  await expect(carte(page)).toContainText("Mamadou");
  await page.context().setOffline(false);
  await avancer(page, "10:02");
  await expect(page.getByText(/Hors connexion/)).toHaveCount(0);
  await page.locator(".vt-barre").getByRole("button", { name: "Déconnexion" }).click();
  await expect(page).toHaveURL("http://localhost:3225/");
  const reste = await gardees(page);
  expect([reste.cles, reste.actions]).toEqual([["appareil"], []]);
  expect(await page.evaluate(() => localStorage.getItem("d224-salle"))).toBeNull();
  expect((await page.context().cookies()).filter((x) => x.name.startsWith("sb-"))).toEqual([]);
});

test("déconnexion sans réseau : la session et les listes quittent l'appareil", async ({ browser }) => {
  await poserRdv(c, g.barry, "10:00", g.patients[0]);
  const page = await ouvrir(browser, { expire: a("10:15") });
  await prete(page);
  await page.context().setOffline(true);
  await avancer(page, "11:00");
  await page.locator(".vt-barre").getByRole("button", { name: "Déconnexion" }).click();
  await expect.poll(async () => (await page.context().cookies()).filter((x) => x.name.startsWith("sb-")).length).toBe(0);
  await expect.poll(async () => (await gardees(page)).cles).toEqual(["appareil"]);
  await page.goto(PAGE).catch(() => {}); // renvoyé vers la connexion
  await page.clock.runFor(11_000);
  await expect(page.locator("body")).not.toContainText("Mamadou");
});

test("médecin seul, sur téléphone : rouvre sa file sans réseau, rien ne déborde", async ({ browser }) => {
  const chemin = "/espace-medecin/salle-attente";
  await poserRdv(c, g.barry, "10:00", g.patients[0]);
  const page = await ouvrir(browser, { compte: g.barry, chemin, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await prete(page, chemin);
  await page.context().setOffline(true);
  await present(page, "Mamadou");
  await expect(page.getByText("1 action à envoyer.")).toBeVisible();
  await page.reload();
  await expect(carte(page).locator(".vt-salle-patient")).toContainText("Mamadou Bah");
  await expect(page.getByText("1 action à envoyer.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const petites = await page.locator("main button:visible").evaluateAll((l) => l.filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => b.textContent));
  expect(petites).toEqual([]);
  const logo = page.locator(".vt-entete-logo img:visible");
  await expect.poll(() => logo.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/hors-connexion-390.png", fullPage: true });
});

test("un autre compte sur le même appareil : ni la liste, ni les actions du premier", async ({ browser }) => {
  await poserRdv(c, g.barry, "10:00", g.patients[0]);
  const page = await ouvrir(browser);
  await prete(page);
  faux.panne.muet = true;
  await present(page, "Mamadou");
  await expect(page.getByText("1 action à envoyer.")).toBeVisible();
  faux.panne.muet = false;
  // La session change sans passer par « Déconnexion ».
  await page.goto("about:blank");
  await page.context().addCookies([cookieSession(g.sylla)]);
  await page.goto("/espace-medecin/salle-attente");
  await expect(page.getByText(/Une action d’un autre compte attend sur cet appareil/)).toBeVisible({ timeout: 20_000 });
  await page.clock.runFor(11_000);
  await expect(page.locator("main")).not.toContainText("Mamadou");
  expect((await c.query("select count(*)::int n from salle_journal")).rows[0].n).toBe(0);
  // La première personne revient : son action part.
  await page.goto("about:blank");
  await page.context().addCookies([cookieSession(g.assistante)]);
  await page.goto(PAGE);
  await expect.poll(async () => (await c.query("select count(*)::int n from salle_journal")).rows[0].n, { timeout: 25_000 }).toBe(1);
});

test("sans la migration 0117 : l'appareil choisit lui-même sa lettre", async ({ browser }) => {
  await c.query("alter function salle_lettre_appareil(uuid, uuid) rename to salle_lettre_absente");
  try {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const page = await ouvrir(browser);
    await prete(page);
    await page.context().setOffline(true);
    await present(page, "Mamadou");
    await expect(page.getByText("1 action à envoyer.")).toBeVisible();
    await page.context().setOffline(false);
    await avancer(page, "10:02");
    await expect.poll(async () => (await lire(c, r)).ticket).toMatch(/^[A-HJ-NP-Z]01$/);
  } finally {
    await c.query("alter function salle_lettre_absente(uuid, uuid) rename to salle_lettre_appareil");
  }
});

test("un patient ne garde rien sur son appareil", async ({ browser }) => {
  await horloge("10:00");
  const contexte = await browser.newContext({ serviceWorkers: "allow" });
  await contexte.addCookies([cookieSession(g.patients[0])]);
  const page = await contexte.newPage();
  await page.goto("/patient");
  await expect(page.locator("main")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(async () => [(await indexedDB.databases()).map((d) => d.name).filter((n) => n === "d224-salle"), localStorage.getItem("d224-salle")])).toEqual([[], null]);
});
