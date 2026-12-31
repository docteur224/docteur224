/* La TV par câble : deux fenêtres, avec et sans internet. Personnes inventées, base jetable. */
import { expect, test } from "@playwright/test";
import { arreter, reconstruire } from "../scripts/base-locale/base.mjs";
import { cookieSession, ouvrirFauxSupabase } from "../scripts/base-locale/faux-supabase.mjs";
import { poserHorloge, regler } from "../scripts/base-locale/horloge.mjs";
import { a, peupler, poserRdv, rpc } from "../scripts/base-locale/jeu-essai.mjs";

const PAGE = "/espace-assistant/salle-attente";
let c, g, faux;
// La règle d'un vrai Chrome : aucun son avant un clic. Playwright la lève d'habitude.
test.use({ actionTimeout: 10_000, launchOptions: { args: ["--autoplay-policy=document-user-activation-required"] } });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  c = await reconstruire();
  g = await peupler(c);
  await poserHorloge(c, a("10:00"));
  await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
  await rpc(c, g.gestionnaire, "regler_medecin_salle", { p_medecin: g.barry, p_cabinet: 1 });
  await rpc(c, g.gestionnaire, "regler_medecin_salle", { p_medecin: g.diallo, p_cabinet: 2 });
  // Une seconde médecin confie son agenda, et la TV, à la même assistante.
  await c.query(`insert into assistant_medecins (assistant_id, medecin_id, statut, accepte_le, peut_voir_agenda, peut_confirmer_annuler, peut_creer_rdv, peut_gerer_tv)
    values ($1, $2, 'accepte', now(), true, true, true, true)`, [g.assistante, g.diallo]);
  faux = await ouvrirFauxSupabase();
});
// Une page laissée ouverte garde sa mémoire et continue d'interroger la base suivante.
test.afterEach(async ({ browser }) => { for (const x of browser.contexts()) await x.close(); });
test.afterAll(async () => {
  await faux?.fermer();
  await c?.end();
  arreter();
});
test.beforeEach(async () => {
  await c.query("delete from rendez_vous; delete from salle_journal; delete from salle_envois; delete from salle_appareils");
  await c.query("update salle_medecins set utilise_tv = true; update salles_attente set langues = '{fr}', tv_numero_seul = false");
  await c.query("update assistants set peut_gerer_tv = true where id = $1", [g.assistante]);
});

/** Deux écrans : l'ordinateur, et une TV à sa droite. `api` : le navigateur sait placer une fenêtre. */
function ecrans({ etendu, api }) {
  window.__etendu = etendu;
  Object.defineProperty(Screen.prototype, "isExtended", { configurable: true, get: () => {
    try { return (window.opener ?? window).__etendu; } catch { return true; } // l'accueil est parti ailleurs
  } });
  const poste = { isInternal: true }, tv = { isInternal: false, availLeft: 1366, availTop: 0, availWidth: 1280, availHeight: 720 };
  if (api) window.getScreenDetails = async () => ({ currentScreen: poste, screens: [poste, tv] });
  else delete window.getScreenDetails;
  // Tout ce que la fenêtre de la TV reçoit, et ce que l'accueil demande au navigateur.
  window.__recus = [];
  const ouvrir = window.open;
  window.open = (...x) => { window.__ouvertures = [...(window.__ouvertures ?? []), x]; return ouvrir.apply(window, x); };
  new BroadcastChannel("d224-tv").addEventListener("message", (e) => window.__recus.push(e.data));
}

async function ouvrir(browser, { compte = g.assistante, chemin = PAGE, heure = "10:00", etendu = true, api = true, ...options } = {}) {
  await regler(c, a(heure).replace(":00Z", ":10Z"));
  const contexte = await browser.newContext({ serviceWorkers: "allow", viewport: { width: 1366, height: 900 }, ...options });
  await contexte.addCookies([cookieSession(compte)]);
  await contexte.addInitScript(ecrans, { etendu, api });
  await contexte.clock.install({ time: new Date(a(heure)) });
  const page = await contexte.newPage();
  page.erreurs = [];
  contexte.on("weberror", (e) => page.erreurs.push(e.error().message));
  await page.goto(chemin);
  if (chemin === PAGE) await expect(page.locator(".vt-salle-medecin").first()).toBeVisible({ timeout: 20_000 });
  return page;
}
/** Ouvre la TV depuis la page de l'accueil, et rend sa fenêtre. */
async function brancher(page) {
  await page.getByRole("button", { name: /Afficher sur la TV|Rouvrir sur la TV/ }).first().click();
  const [tv] = await Promise.all([
    page.context().waitForEvent("page"),
    page.getByRole("dialog").getByRole("button", { name: "Afficher sur la TV" }).click(),
  ]);
  await expect(tv.getByRole("heading", { name: "Ensuite" })).toBeVisible();
  return tv;
}
const carte = (page, nom) => page.getByRole("region", { name: nom });
const present = (page, nom) => page.locator(".vt-rdv", { hasText: nom }).getByRole("button", { name: "Présent" }).click();
const appeler = (page, nom) => page.getByRole("button", { name: `Appeler ${nom}` }).click();
const grand = (tv) => tv.locator("h1");

test("la permission « Gérer la TV » s'accorde, et ouvre le bouton ; sans elle, pas un mot sur la TV", async ({ browser }) => {
  await c.query("update assistants set peut_gerer_tv = false where id = $1", [g.assistante]);
  await c.query("update assistant_medecins set peut_gerer_tv = false where assistant_id = $1", [g.assistante]);
  const page = await ouvrir(browser);
  await expect(page.locator("body")).not.toContainText(/\bTV\b/);

  const medecin = await ouvrir(browser, { compte: g.barry, chemin: "/espace-medecin/equipe" });
  await medecin.getByRole("button", { name: /^Permissions de/ }).click();
  await medecin.getByRole("switch", { name: "Gérer la TV de la salle d’attente" }).click();
  await medecin.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(medecin.getByText(/Permissions de .* enregistrées/)).toBeVisible();
  const { rows: [lu] } = await c.query("select * from assistants where id = $1", [g.assistante]);
  expect([lu.peut_gerer_tv, lu.peut_voir_agenda, lu.peut_transferer]).toEqual([true, true, true]);

  await page.reload();
  await page.getByRole("button", { name: "Afficher sur la TV" }).click();
  await expect(page.getByRole("dialog")).toContainText(/Patients montrés : .*Barry/);
  await expect(page.getByRole("dialog")).toContainText(/à appeler à voix haute : .*Diallo/);
  await c.query("update assistant_medecins set peut_gerer_tv = true where assistant_id = $1", [g.assistante]);
  expect(page.erreurs).toEqual([]);
});

test("une journée avec la TV : appels, rappel, entrée, et rien d'indiscret", async ({ browser }) => {
  const [mamadou, fatou, ibrahima] = g.patients;
  await poserRdv(c, g.barry, "10:30", mamadou);
  await poserRdv(c, g.barry, "11:30", fatou);
  await poserRdv(c, g.diallo, "12:30", ibrahima);
  const page = await ouvrir(browser);
  const tv = await brancher(page);
  // Placée sur la TV, et non sur l'ordinateur.
  expect((await page.evaluate(() => window.__ouvertures)).at(-1)[2]).toContain("left=1366,top=0,width=1280,height=720");
  await tv.setViewportSize({ width: 1280, height: 720 });
  await expect(grand(tv)).toHaveText("Bienvenue");
  // Ouverte par un clic, elle a le son d'emblée ; seul le plein écran en demande un.
  await expect(tv.getByRole("button", { name: "Démarrer" })).toHaveCount(0);
  await tv.getByRole("button", { name: "Plein écran" }).click();
  await expect(tv.getByRole("button", { name: "Plein écran" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "TV : appels affichés" })).toBeVisible();

  await page.getByRole("button", { name: /Attendus/ }).click();
  for (const [i, nom] of ["Mamadou", "Fatou", "Ibrahima"].entries()) {
    await regler(c, a(`10:00`).replace(":00Z", `:1${i}Z`)); // la base jetable ne fait pas avancer l'heure
    await present(page, nom);
    await expect(tv.locator("ol")).toContainText(nom);
  }
  await expect(tv.locator("ol li")).toHaveText([/01.*Mamadou B\..*Cabinet 1/, /03.*Ibrahima K\..*Cabinet 2/, /02.*Fatou S\..*Cabinet 1/]);

  // Moins de deux secondes entre le clic et la TV.
  const t0 = Date.now();
  await appeler(page, "Mamadou Bah");
  await expect(grand(tv)).toHaveText("Mamadou B.");
  expect(Date.now() - t0).toBeLessThan(2000);
  await expect(tv.locator("main")).toContainText("C’est à vous");
  await expect(page.getByText(/Mamadou Bah est appelé\(e\)\. Appel envoyé à la TV\./)).toBeVisible();
  // Aucun enregistrement livré : la phrase reste à dire.
  await expect(carte(page, /Barry/)).toContainText("Appel envoyé à la TV, sans annonce vocale.");
  await expect(carte(page, /Barry/)).toContainText("« Ticket 01, Mamadou, Cabinet 1 »");

  await page.clock.runFor(1500);
  await page.getByRole("button", { name: "Rappeler" }).click();
  await expect(tv.locator("main")).toContainText("C’est à vous, 2e appel");
  // Un autre médecin appelle : le plus récent en grand, l'autre dessous.
  await regler(c, a("10:02"));
  await page.clock.setSystemTime(new Date(a("10:02")));
  await appeler(page, "Ibrahima Keita");
  await expect(grand(tv)).toHaveText("Ibrahima K.");
  await expect(tv.locator("main")).toContainText(/Appelé à 10:0\dMamadou B\./);
  // À la taille prévue malgré la réduction du site, et rien ne sort de l'écran.
  await new Promise((r) => setTimeout(r, 600));
  const cercle = await tv.locator("p", { hasText: /^Ticket03$/ }).boundingBox();
  expect(cercle.width).toBeGreaterThan(200);
  expect(await tv.locator("main *").evaluateAll((l) => l.filter((e) => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || b.bottom > innerHeight + 1; }).length)).toBe(0);
  await tv.screenshot({ path: "test-results/tv-appels.png" });
  await page.screenshot({ path: "test-results/tv-accueil.png", fullPage: true });

  await carte(page, /Diallo/).getByRole("button", { name: "Faire entrer" }).click();
  await expect(grand(tv)).toHaveText("Mamadou B.");
  await carte(page, /Barry/).getByRole("button", { name: "Ne répond pas" }).click();
  await expect(grand(tv)).toHaveText("Bienvenue");

  // Tout ce que la fenêtre a reçu, mot pour mot.
  const recus = JSON.stringify(await tv.evaluate(() => window.__recus));
  expect(recus).toContain("Mamadou B.");
  expect(recus).not.toMatch(/Bah|Sow|Keita|confidentiel|10:30|11:30|12:30/);
  const { rows } = await c.query("select id from rendez_vous");
  for (const { id } of rows) expect(recus).not.toContain(id);
  expect(page.erreurs).toEqual([]);
});

test("la TV suit une autre page de l'espace, et un appel fait depuis un téléphone", async ({ browser }) => {
  const r = await poserRdv(c, g.barry, "10:30", g.patients[0]);
  await rpc(c, g.assistante, "salle_arriver", { p_action: crypto.randomUUID(), p_rdv: r });
  const page = await ouvrir(browser);
  const tv = await brancher(page);
  await page.goto("/espace-assistant/rendez-vous");
  await expect(page.getByRole("heading", { name: "Rendez-vous", exact: true })).toBeVisible();
  await rpc(c, g.assistante, "salle_appeler", { p_action: crypto.randomUUID(), p_rdv: r });
  await expect(grand(tv)).toHaveText("Mamadou B.", { timeout: 12_000 });
});

test("sans internet : la page rechargée appelle toujours, et la TV se rouvre", async ({ browser }) => {
  await poserRdv(c, g.barry, "10:30", g.patients[0]);
  await poserRdv(c, g.barry, "11:00", g.patients[1]);
  const page = await ouvrir(browser);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(async () => {
    await page.clock.runFor(11_000);
    expect(await page.evaluate(async () => (await (await caches.open("d224-salle")).keys()).map((k) => new URL(k.url).pathname).sort())).toEqual(["/ecran-appel", PAGE]);
  }).toPass({ timeout: 40_000 });
  let tv = await brancher(page);
  await page.context().setOffline(true);
  await expect(page.getByText(/Hors connexion depuis/)).toBeVisible();
  await page.getByRole("button", { name: /Attendus/ }).click();
  await present(page, "Mamadou");
  await appeler(page, "Mamadou Bah");
  await expect(grand(tv)).toHaveText("Mamadou B.");
  // Ticket donné par l'appareil (« A01 ») : pas de voix, donc la phrase.
  await expect(carte(page, /Barry/)).toContainText(/Ticket\s[A-Z]01, Mamadou, Cabinet 1/);

  await page.reload();
  await expect(carte(page, /Barry/)).toContainText("Appel en cours", { timeout: 20_000 });
  await carte(page, /Barry/).getByRole("button", { name: "Faire entrer" }).click();
  await expect(grand(tv)).toHaveText("Bienvenue");
  await expect(tv.locator("main")).not.toContainText("Connexion perdue");

  // Fenêtre disparue sans prévenir (câble, panne) : l'accueil est alerté, la phrase est là, et tout continue.
  await tv.close();
  await expect(page.getByText("La TV n’affiche plus les appels")).toBeVisible({ timeout: 16_000 });
  await present(page, "Fatou");
  await appeler(page, "Fatou Sow");
  await expect(carte(page, /Barry/)).not.toContainText("envoyé à la TV");
  await expect(carte(page, /Barry/)).toContainText(/Ticket\s[A-Z]02, Fatou, Cabinet 1/);

  // Rouverte sans réseau : l'état actuel, sans rejouer l'annonce.
  tv = await brancher(page);
  await expect(grand(tv)).toHaveText("Fatou S.");
  await expect(page.getByText("La TV n’affiche plus les appels")).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(page.getByText(/actions envoyées/)).toBeVisible({ timeout: 20_000 });
  await expect(grand(tv)).toHaveText("Fatou S.");
  expect(page.erreurs).toEqual([]);
});

test("mode « Dupliquer » ou un seul écran : averti, et rien ne s'ouvre ; câble débranché : alerte", async ({ browser }) => {
  const page = await ouvrir(browser, { etendu: false });
  await page.getByRole("button", { name: "Afficher sur la TV" }).click();
  await expect(page.getByRole("dialog")).toContainText("Ne choisissez jamais « Dupliquer »");
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: "test-results/tv-fenetre.png" });
  await page.getByRole("dialog").getByRole("button", { name: "Afficher sur la TV" }).click();
  await expect(page.getByRole("dialog")).toContainText("Aucun deuxième écran détecté");
  expect(page.context().pages()).toHaveLength(1);

  await page.evaluate(() => { window.__etendu = true; });
  const [tv] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("dialog").getByRole("button", { name: "Afficher sur la TV" }).click()]);
  await expect(page.getByRole("button", { name: "TV : appels affichés" })).toBeVisible();
  await page.evaluate(() => { window.__etendu = false; });
  await expect(page.getByText("La TV n’est plus un écran séparé")).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Continuer sans TV" }).click();
  await expect(page.getByText("La TV n’est plus un écran séparé")).toHaveCount(0);
  await expect.poll(() => tv.isClosed()).toBe(true);
});

test("navigateur sans gestion des écrans : une fenêtre à glisser", async ({ browser }) => {
  const page = await ouvrir(browser, { etendu: undefined, api: false });
  const tv = await brancher(page);
  await expect(page.getByText(/Glissez la fenêtre vers la TV/)).toBeVisible();
  await expect(grand(tv)).toHaveText("Bienvenue");
  await expect(page.getByRole("button", { name: "TV : appels affichés" })).toBeVisible();
});

test("un médecin utilise la TV, l'autre non : il le règle lui-même", async ({ browser }) => {
  const [mamadou, , ibrahima] = g.patients;
  await poserRdv(c, g.barry, "10:30", mamadou);
  await poserRdv(c, g.diallo, "10:30", ibrahima);
  const medecin = await ouvrir(browser, { compte: g.diallo, chemin: "/espace-medecin/salle-attente" });
  await medecin.getByRole("button", { name: "Réglages" }).click();
  await medecin.getByRole("switch", { name: "Mes patients sur la TV" }).click();
  await expect(medecin.getByText("Réglage enregistré.")).toBeVisible();

  const page = await ouvrir(browser);
  const tv = await brancher(page);
  await page.getByRole("button", { name: /Attendus/ }).click();
  await present(page, "Ibrahima");
  await appeler(page, "Ibrahima Keita");
  await expect(carte(page, /Diallo/)).toContainText("« Ticket 01, Ibrahima, Cabinet 2 »");
  await expect(carte(page, /Diallo/)).not.toContainText("TV");
  await present(page, "Mamadou");
  await expect(tv.locator("ol")).toContainText("Mamadou B.");
  expect(JSON.stringify(await tv.evaluate(() => window.__recus))).not.toContain("Ibrahima");
});

test("le gestionnaire règle les langues et le numéro seul", async ({ browser }) => {
  const page = await ouvrir(browser, { compte: g.gestionnaire, chemin: "/espace-etablissement/salle-attente" });
  const reglages = page.locator("form", { hasText: "Langues de l’annonce" });
  await expect(reglages.getByLabel("Français")).toBeChecked();
  await reglages.getByLabel("Français").uncheck();
  await reglages.getByRole("button", { name: "Enregistrer" }).click();
  await expect(reglages.getByRole("alert")).toContainText("Gardez au moins une langue.");
  await reglages.getByLabel("Malinké").check();
  await reglages.getByLabel("Français").check();
  await reglages.getByRole("switch", { name: "Afficher le numéro seul" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/tv-reglages.png", fullPage: true });
  await reglages.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Réglages enregistrés.")).toBeVisible();
  const { rows: [s] } = await c.query("select langues, tv_numero_seul from salles_attente where etablissement_id = $1", [g.etab]);
  expect(s).toEqual({ langues: ["fr", "man"], tv_numero_seul: true });
  expect(page.erreurs).toEqual([]);
});

test("les enregistrements se jouent dans l'ordre, et ne sont pas rejoués au rechargement", async ({ browser }) => {
  await poserRdv(c, g.barry, "10:30", g.patients[0]);
  const page = await ouvrir(browser, { serviceWorkers: "block" });
  // Aucun son n'est livré : on en déclare deux, et on sert un bip d'un dixième de seconde.
  const demandes = [];
  const bip = Buffer.alloc(44 + 1600);
  bip.write("RIFF", 0); bip.writeUInt32LE(36 + 1600, 4); bip.write("WAVEfmt ", 8); bip.writeUInt32LE(16, 16); bip.writeUInt16LE(1, 20); bip.writeUInt16LE(1, 22);
  bip.writeUInt32LE(8000, 24); bip.writeUInt32LE(16000, 28); bip.writeUInt16LE(2, 32); bip.writeUInt16LE(16, 34); bip.write("data", 36); bip.writeUInt32LE(1600, 40);
  await page.context().route("**/ecran-appel", async (r) => {
    const lu = await r.fetch();
    const html = await lu.text();
    expect(html).toContain('\\"sons\\":{}');
    await r.fulfill({ response: lu, body: html.replaceAll('\\"sons\\":{}', '\\"sons\\":{\\"fr/ticket-01\\":\\"v\\",\\"fr/cabinet-01\\":\\"v\\"}') });
  });
  await page.context().route("**/sons/**", (r) => {
    demandes.push(new URL(r.request().url()).pathname);
    return r.fulfill({ body: bip, contentType: "audio/mpeg" });
  });
  const tv = await brancher(page);
  await expect.poll(() => demandes.length).toBe(2); // gardés d'avance
  demandes.length = 0;
  await page.getByRole("button", { name: /Attendus/ }).click();
  await present(page, "Mamadou");
  await appeler(page, "Mamadou Bah");
  await expect.poll(() => demandes, { timeout: 15_000 }).toEqual(["/sons/fr/ticket-01.mp3", "/sons/fr/cabinet-01.mp3"]);
  // Une voix l'annonce : l'accueil n'a plus rien à dire.
  await expect(carte(page, /Barry/)).toContainText("Appel envoyé à la TV.");
  await expect(carte(page, /Barry/)).not.toContainText("À annoncer");

  await tv.reload();
  await expect(grand(tv)).toHaveText("Mamadou B.");
  // Rechargée, elle attend un clic : l'accueil le sait, et doit dire la phrase.
  await expect(page.getByText(/Le son de la TV est bloqué/)).toBeVisible();
  await expect(carte(page, /Barry/)).toContainText("À annoncer");
  demandes.length = 0;
  await tv.getByRole("button", { name: "Démarrer" }).click();
  await new Promise((r) => setTimeout(r, 3000));
  expect(demandes.filter((d) => d.includes("ticket"))).toEqual([]);
});

test("se déconnecter vide la TV ; l'accueil fermé, elle le dit", async ({ browser }) => {
  await poserRdv(c, g.barry, "10:30", g.patients[0]);
  const page = await ouvrir(browser);
  const tv = await brancher(page);
  await page.getByRole("button", { name: /Attendus/ }).click();
  await present(page, "Mamadou");
  await appeler(page, "Mamadou Bah");
  await expect(grand(tv)).toHaveText("Mamadou B.");
  await page.goto("about:blank");
  await tv.clock.runFor(20_000);
  await expect(tv.locator("footer")).toContainText(/Connexion perdue\. Affichage de 10:0\d\. Écoutez les appels de l’accueil\./);
  await page.goto(PAGE);
  await expect(tv.locator("footer")).toContainText("Présentez-vous à l’accueil", { timeout: 15_000 });
  await page.getByRole("button", { name: "Déconnexion" }).first().click();
  await expect(grand(tv)).toHaveText("Bienvenue");
  await expect(tv.locator("body")).not.toContainText("Mamadou");
});

test("un appel lance les ondes, un rappel les relance ; animations refusées, seul un halo reste", async ({ browser }) => {
  await poserRdv(c, g.barry, "10:30", g.patients[0]);
  for (const reducedMotion of ["no-preference", "reduce"]) {
    await c.query("update rendez_vous set statut = 'confirme', ticket = null, arrive_a = null, appele_a = null, nb_appels = 0");
    const page = await ouvrir(browser, { reducedMotion });
    const tv = await brancher(page);
    await tv.emulateMedia({ reducedMotion });
    const noms = () => tv.evaluate(() => document.getAnimations().map((x) => x.animationName.replace(/^.*?_+(?=[a-z-]+(_|$))/, "").replace(/__.*$/, "")).sort());
    expect((await noms()).join(" ")).not.toMatch(/onde|battre|lueur/); // personne n'est appelé : rien ne bouge
    await page.getByRole("button", { name: /Attendus/ }).click();
    await present(page, "Mamadou");
    await appeler(page, "Mamadou Bah");
    await expect(grand(tv)).toHaveText("Mamadou B.");
    const vues = (await noms()).join(" ");
    if (reducedMotion === "reduce") {
      expect(vues).toContain("lueur");
      expect(await tv.evaluate(() => document.getAnimations().find((x) => x.animationName.includes("lueur")).effect.getTiming().duration)).toBe(3000);
      expect(vues).not.toMatch(/onde|battre|glisser/);
    } else {
      expect(vues).toContain("onde");
      expect(vues).toContain("battre");
      await tv.evaluate(() => { document.querySelector("h1").dataset.avant = "1"; });
      await page.getByRole("button", { name: "Rappeler" }).click();
      await expect(tv.getByText("C’est à vous, 2e appel")).toBeVisible();
      expect(await tv.locator("h1[data-avant]").count()).toBe(0); // carte neuve : les ondes repartent
    }
    await page.context().close();
  }
});
