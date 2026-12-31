/* Une journée à l'accueil, sans TV, dans un vrai navigateur. Personnes inventées. */
import { expect, test } from "@playwright/test";
import { arreter, reconstruire } from "../scripts/base-locale/base.mjs";
import { cookieSession, ouvrirFauxSupabase } from "../scripts/base-locale/faux-supabase.mjs";
import { poserHorloge, regler } from "../scripts/base-locale/horloge.mjs";
import { a, droits, lire, peupler, poserRdv, rpc } from "../scripts/base-locale/jeu-essai.mjs";

let c, g, faux;
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  c = await reconstruire();
  g = await peupler(c);
  await poserHorloge(c, a("10:00"));
  faux = await ouvrirFauxSupabase();
});
// Une page laissée ouverte garde sa mémoire et continue d'interroger la base suivante.
test.afterEach(async ({ browser }) => { for (const x of browser.contexts()) await x.close(); });
test.afterAll(async () => {
  await faux?.fermer();
  await c?.end();
  arreter();
});

/** Une page ouverte avec le compte donné, à l'heure donnée, et ses erreurs. */
async function ouvrir(browser, compte, chemin, { heure = "10:00", ...options } = {}) {
  await regler(c, a(heure).replace(":00Z", ":10Z")); // la base jetable ne fait pas avancer l’heure
  const contexte = await browser.newContext(options);
  await contexte.addCookies([cookieSession(compte)]);
  const page = await contexte.newPage();
  page.erreurs = [];
  page.on("pageerror", (e) => page.erreurs.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && page.erreurs.push(m.text()));
  await page.clock.install({ time: new Date(a(heure)) });
  await page.goto(chemin);
  return page;
}
const avancer = async (page, heure) => {
  // Un clic encore en route passerait pour une coupure : l'heure de la page saute de 11 secondes.
  await page.waitForLoadState("networkidle");
  await new Promise((r) => setTimeout(r, 400));
  await regler(c, a(heure).replace(":00Z", ":10Z")); // la base jetable ne fait pas avancer l’heure
  await page.clock.setSystemTime(new Date(a(heure)));
  await page.clock.runFor(11_000);
};
const carte = (page, nom) => page.getByRole("region", { name: nom });
const sansErreur = async (page, { tv = false } = {}) => {
  expect(page.erreurs).toEqual([]);
  // `tv` : qui règle la salle ou reçoit seul ses patients se voit proposer une TV, facultative.
  if (!tv) await expect(page.locator("body")).not.toContainText(/\bTV\b|télévision/i);
};

test("salle fermée : rien ne change pour l'assistante", async ({ browser }) => {
  const page = await ouvrir(browser, g.assistante, "/espace-assistant/rendez-vous");
  await expect(page.getByRole("heading", { name: "Rendez-vous", exact: true })).toBeVisible();
  await expect(page.getByText("Aucun rendez-vous aujourd’hui")).toBeVisible();
  await expect(page.getByRole("link", { name: "Salle d’attente" })).toHaveCount(0);
  await expect(page.getByLabel("Médecin", { exact: true })).toHaveCount(0);
  await sansErreur(page);
});

test("le gestionnaire ouvre la salle et numérote les cabinets", async ({ browser }) => {
  const page = await ouvrir(browser, g.gestionnaire, "/espace-etablissement/salle-attente");
  await page.getByRole("switch", { name: "Salle d’attente" }).click();
  await expect(page.getByText("Salle d’attente ouverte.")).toBeVisible();
  const barry = page.locator(".vt-ligne", { hasText: "Barry" });
  await barry.getByRole("spinbutton").fill("1");
  await barry.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText(/Barry : cabinet 1/)).toBeVisible();
  // Réglage incohérent refusé, puis accepté.
  await page.getByLabel(/Attente trop longue/).fill("10");
  await page.locator("form", { hasText: "Nom de la salle" }).getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "doit dépasser" })).toBeVisible();
  await page.getByLabel(/Attente trop longue/).fill("40");
  await page.locator("form", { hasText: "Nom de la salle" }).getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Réglages enregistrés.")).toBeVisible();
  await sansErreur(page, { tv: true });
});

test("un second médecin invite l'assistante, qui accepte", async ({ browser }) => {
  const { email } = (await c.query("select email from utilisateurs where id = $1", [g.assistante])).rows[0];
  const medecin = await ouvrir(browser, g.diallo, "/espace-medecin/equipe");
  await medecin.getByRole("button", { name: "Inviter une personne déjà inscrite" }).click();
  await medecin.getByLabel(/Adresse e-mail de son compte/).fill(email);
  await medecin.getByRole("button", { name: "Envoyer l’invitation" }).click();
  await expect(medecin.getByText("Invitation envoyée", { exact: true })).toBeVisible();
  await sansErreur(medecin);

  const page = await ouvrir(browser, g.assistante, "/espace-assistant/compte");
  await page.getByRole("button", { name: "Accepter" }).click();
  await expect(page.getByText("Mes autres médecins")).toBeVisible();
  await expect(page.getByRole("link", { name: /Salle d’attente/ }).first()).toBeVisible();
  await sansErreur(page);
});

test("une journée sans TV, de l'arrivée à la fin", async ({ browser }) => {
  const [mamadou, fatou, ibrahima, mariama, oumar] = g.patients;
  const r = {
    mamadou: await poserRdv(c, g.barry, "10:00", mamadou), fatou: await poserRdv(c, g.barry, "10:30", fatou),
    ibrahima: await poserRdv(c, g.diallo, "10:00", ibrahima), mariama: await poserRdv(c, g.barry, "14:00", mariama, { statut: "en_attente" }),
    oumar: await poserRdv(c, g.diallo, "15:00", oumar),
  };
  const statut = async (x) => (await lire(c, r[x])).statut;
  const page = await ouvrir(browser, g.assistante, "/espace-assistant/salle-attente");
  const jour = page.locator(".vt-rdv");
  const ligne = (nom) => jour.filter({ hasText: nom });

  // Arrivées. Une demande pas encore confirmée se voit comme telle.
  await expect(ligne("Mariama")).toContainText("À confirmer");
  await ligne("Mamadou").getByRole("button", { name: "Présent" }).click();
  await expect(carte(page, /Barry/)).toContainText("Mamadou Bah");
  await ligne("Fatou").getByRole("button", { name: "Présent" }).click();
  await expect(carte(page, /Barry/).locator(".vt-salle-patient")).toHaveCount(2);

  // Arrivée annulée depuis le message, puis reprise.
  await page.locator(".vt-notification", { hasText: "Fatou" }).getByRole("button", { name: "Annuler" }).click();
  await expect(carte(page, /Barry/).locator(".vt-salle-patient")).toHaveCount(1);
  expect(await statut("fatou")).toBe("confirme");
  await ligne("Fatou").getByRole("button", { name: "Présent" }).click();

  // Appel : la phrase à dire, sans un mot sur la TV.
  await avancer(page, "10:05");
  await page.getByRole("button", { name: "Appeler Mamadou Bah" }).click();
  await expect(carte(page, /Barry/)).toContainText("« Ticket 01, Mamadou, Cabinet 1 »");
  await expect(carte(page, /Barry/)).toBeFocused();
  // Un second appel remplace le premier, et le dit.
  await page.getByRole("button", { name: "Appeler Fatou Sow" }).click();
  await expect(page.getByText(/Mamadou Bah reprend sa place/)).toBeVisible();
  expect([await statut("mamadou"), await statut("fatou")]).toEqual(["present", "appele"]);

  // Trois appels sans réponse : l'écran propose, rien n'est automatique.
  await page.getByRole("button", { name: "Rappeler" }).click();
  await expect(carte(page, /Barry/)).toContainText("2e appel");
  await page.getByRole("button", { name: "Rappeler" }).click();
  await expect(carte(page, /Barry/)).toContainText("3e appel");
  await page.getByRole("button", { name: "Ne répond pas" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Garder en fin de file" }).click();
  await expect(carte(page, /Barry/).locator(".vt-salle-patient").last()).toContainText("Fatou Sow");
  await expect(carte(page, /Barry/).locator(".vt-salle-patient").last()).toContainText("Déjà appelé 3 fois");

  // Consultation, et fin automatique quand le suivant entre.
  await page.getByRole("button", { name: "Appeler Mamadou Bah" }).click();
  await page.getByRole("button", { name: "Faire entrer" }).click();
  await expect(carte(page, /Barry/)).toContainText("En consultation");
  await page.getByRole("button", { name: "Appeler Fatou Sow" }).click();
  await page.getByRole("button", { name: "Faire entrer" }).click();
  await expect(page.getByText(/Mamadou Bah : honoré/)).toBeVisible();
  expect([await statut("mamadou"), await statut("fatou")]).toEqual(["honore", "en_consultation"]);
  await page.getByRole("button", { name: /Consultation terminée, Fatou/ }).click();
  await expect(carte(page, /Barry/)).toContainText("Cabinet libre");

  // Jamais arrivé : « À qualifier » à 15 min, puis non honoré, annulable.
  await avancer(page, "10:20");
  await page.getByRole("button", { name: /À qualifier/ }).click();
  await expect(ligne("Ibrahima")).toContainText("20 min de retard");
  await ligne("Ibrahima").getByRole("button", { name: "Non honoré" }).click();
  await expect(ligne("Ibrahima")).toHaveCount(0);
  expect(await statut("ibrahima")).toBe("absent");
  await page.locator(".vt-notification", { hasText: "non honoré" }).getByRole("button", { name: "Annuler" }).click();
  await expect(ligne("Ibrahima")).toBeVisible();
  expect((await c.query("select etat from salle_envois")).rows.map((x) => x.etat)).toEqual(["annule"]);

  // Arrive en retard, puis heure corrigée.
  await ligne("Ibrahima").getByRole("button", { name: "Présent" }).click();
  await page.getByRole("button", { name: "Autres actions pour Ibrahima Keita" }).click();
  await page.getByRole("menuitem", { name: /Modifier l’heure d’arrivée/ }).click();
  await page.getByLabel(/Arrivé à/).fill("10:50");
  await page.getByRole("button", { name: "Enregistrer l’heure" }).click();
  await expect(page.getByText("Cette heure n’est pas encore passée.")).toBeVisible();
  await page.getByLabel(/Arrivé à/).fill("10:10");
  await page.getByRole("button", { name: "Enregistrer l’heure" }).click();
  await expect(carte(page, /Diallo/)).toContainText("10 min");

  // Sans rendez-vous : le patient déjà connu est proposé, puis un nouveau.
  await page.getByRole("button", { name: "Patient sans rendez-vous" }).click();
  await page.getByRole("dialog").getByLabel("Médecin").selectOption({ label: await carte(page, /Barry/).getAttribute("aria-label") });
  await page.getByLabel(/Prénom/).fill("Mama");
  await expect(page.getByRole("button", { name: /Mamadou Bah/ })).toBeVisible();
  await page.getByLabel(/Prénom/).fill("Kadiatou");
  await page.getByLabel(/^Nom/).fill("Essai");
  await page.getByRole("button", { name: "Ajouter à la file" }).click();
  await expect(carte(page, /Barry/)).toContainText("Kadiatou Essai");
  await expect(carte(page, /Barry/).locator(".vt-salle-patient", { hasText: "Kadiatou" })).toContainText("Sans");

  // Annulation : motif obligatoire.
  await page.getByRole("button", { name: /Attendus/ }).click();
  await ligne("Oumar").getByRole("button", { name: "Annuler" }).click();
  await page.getByText("Le patient s’est décommandé").click();
  await page.getByRole("button", { name: "Annuler et prévenir le patient" }).click();
  await expect(ligne("Oumar")).toHaveCount(0);
  expect(await statut("oumar")).toBe("annule");

  // Corriger un statut final ramène dans la file.
  await page.getByRole("button", { name: /Terminés/ }).click();
  await ligne("Fatou").getByRole("button", { name: "Corriger" }).click();
  await expect(carte(page, /Barry/)).toContainText("Fatou Sow");

  // Un geste fait ailleurs apparaît à la relecture suivante.
  await rpc(c, g.assistante, "salle_arriver", { p_action: crypto.randomUUID(), p_rdv: r.mariama });
  await avancer(page, "10:21");
  await expect(carte(page, /Barry/)).toContainText("Mariama Balde");
  await page.screenshot({ path: "test-results/salle-colonnes.png", fullPage: true });
  await carte(page, /Barry/).getByRole("button", { name: /Détail/ }).click();
  await page.getByRole("button", { name: "Heure d’arrivée", exact: true }).click();
  await expect(page.getByRole("button", { name: "Heure d’arrivée", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Appeler Fatou/ }).click();
  await expect(carte(page, /Barry/)).toContainText("Appel en cours");
  await page.screenshot({ path: "test-results/salle-detail.png", fullPage: true });
  await sansErreur(page);
});

test("page « Rendez-vous » : même statut, et choix du médecin", async ({ browser }) => {
  const futur = await poserRdv(c, g.diallo, "16:00", g.patients[0]);
  const page = await ouvrir(browser, g.assistante, "/espace-assistant/rendez-vous", { heure: "10:22" });
  await expect(page.locator(".vt-rdv", { hasText: "Fatou" })).toContainText("Appelé");
  await page.getByLabel("Médecin", { exact: true }).selectOption({ index: 1 });
  await expect(page.locator(".vt-rdv", { hasText: "Ibrahima" })).toContainText("Présent");
  const l = page.locator(".vt-rdv", { hasText: "Mamadou" });
  await l.getByRole("button", { name: "Décaler" }).click();
  await l.getByRole("button", { name: "16:30" }).click();
  await expect(page.getByText("Rendez-vous décalé à 16:30.")).toBeVisible();
  expect((await lire(c, futur)).heure).toBe("16:30:00");
  await l.getByRole("button", { name: "Annuler" }).click();
  await page.getByText("Erreur de saisie").click();
  await page.getByRole("button", { name: "Annuler et prévenir le patient" }).click();
  await expect(l).toHaveCount(0);
  expect((await lire(c, futur)).statut).toBe("annule");
  await page.screenshot({ path: "test-results/rendez-vous.png", fullPage: true });
  await sansErreur(page);
});

test("le médecin voit sa seule file ; sans permission, l'assistante ne peut rien changer", async ({ browser }) => {
  const medecin = await ouvrir(browser, g.diallo, "/espace-medecin/salle-attente", { heure: "10:23" });
  await expect(carte(medecin, /Diallo/)).toContainText("Ibrahima Keita");
  await expect(medecin.locator("main")).not.toContainText("Fatou");
  await sansErreur(medecin);

  await rpc(c, g.diallo, "regler_permissions_assistante", { p_assistante: g.assistante, p_permissions: droits("peut_voir_agenda") });
  const page = await ouvrir(browser, g.assistante, "/espace-assistant/salle-attente", { heure: "10:23" });
  await page.getByRole("button", { name: "Appeler Ibrahima Keita" }).click({ force: true });
  await expect(page.getByText(/Action refusée/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Autres actions pour Ibrahima Keita" })).toHaveCount(0);
  await rpc(c, g.diallo, "regler_permissions_assistante", { p_assistante: g.assistante, p_permissions: droits() });
});

test("routes du serveur : rendez-vous confié, envoi différé, équipe partagée", async ({ browser }) => {
  const page = await ouvrir(browser, g.assistante, "/espace-assistant/rendez-vous", { heure: "10:23" });
  const appel = (p, chemin, method = "POST", data) => p.request.fetch(chemin, { method, data });
  // Second médecin : confirmer, puis constater une absence.
  const demande = await poserRdv(c, g.diallo, "17:00", g.patients[1], { statut: "en_attente" });
  expect((await appel(page, `/api/medecin/rdv/${demande}/confirmer`)).status()).toBe(200);
  expect((await lire(c, demande)).statut).toBe("confirme");
  const manque = await poserRdv(c, g.diallo, "09:00", g.patients[2]);
  expect((await appel(page, `/api/medecin/rdv/${manque}/absent`, "POST", {})).status()).toBe(200);
  expect((await lire(c, manque)).statut).toBe("absent");
  // Un médecin qui ne lui est pas confié : refusé, et rien ne bouge.
  const ailleurs = await poserRdv(c, g.camara, "17:00", g.patients[1], { statut: "en_attente" });
  expect((await appel(page, `/api/medecin/rdv/${ailleurs}/confirmer`)).status()).toBe(404);
  expect((await lire(c, ailleurs)).statut).toBe("en_attente");

  // Annulé dans la salle : le patient n'est prévenu qu'une fois les 15 secondes passées.
  await c.query("delete from notifications");
  await rpc(c, g.assistante, "salle_annuler", { p_action: crypto.randomUUID(), p_rdv: demande, p_motif: "Essai" });
  const recues = async () => (await c.query("select type from notifications where destinataire_id = $1", [g.patients[1]])).rows.map((x) => x.type);
  expect((await (await appel(page, "/api/emails/drainer")).json()).salle).toEqual({ envoyes: 0, sms: 0 });
  expect(await recues()).toEqual([]);
  await regler(c, a("10:24"));
  expect((await (await appel(page, "/api/emails/drainer")).json()).salle.envoyes).toBeGreaterThan(0);
  expect(await recues()).toEqual(["rdv_annule"]);

  // Le médecin principal s'en sépare : le compte reste ouvert, l'autre médecin prend le relais.
  const principal = await ouvrir(browser, g.barry, "/espace-medecin/equipe", { heure: "10:24" });
  const route = `/api/medecin/assistants/${g.assistante}`;
  expect((await appel(principal, route, "PATCH", { actif: false })).status()).toBe(409);
  const retrait = await appel(principal, route, "DELETE");
  expect([retrait.status(), await retrait.json()]).toEqual([200, { ok: true, retiree: true }]);
  const { rows } = await c.query("select a.medecin_id, u.statut from assistants a join utilisateurs u on u.id = a.id where a.id = $1", [g.assistante]);
  expect(rows).toEqual([{ medecin_id: g.diallo, statut: "actif" }]);
  // Remise en place pour la suite.
  await c.query("update assistants set medecin_id = $1 where id = $2", [g.barry, g.assistante]);
  await c.query(`insert into assistant_medecins (assistant_id, medecin_id, statut, peut_voir_agenda, peut_confirmer_annuler, peut_creer_rdv)
    values ($1, $2, 'accepte', true, true, true)`, [g.assistante, g.diallo]);
});

test("indépendant : il ouvre sa salle, sans assistante", async ({ browser }) => {
  const page = await ouvrir(browser, g.conde, "/espace-medecin/salle-attente", { heure: "10:24" });
  await page.getByRole("switch", { name: "Salle d’attente" }).click();
  await page.getByRole("button", { name: "Voir la file du jour" }).click();
  await expect(carte(page, /Conde/)).toContainText("Personne n’attend.");
  await sansErreur(page);
});

test("coupure : l'écran garde sa liste et dit depuis quand", async ({ browser }) => {
  const page = await ouvrir(browser, g.assistante, "/espace-assistant/salle-attente", { heure: "10:25" });
  await expect(carte(page, /Barry/)).toBeVisible();
  await page.context().setOffline(true);
  await page.clock.runFor(11_000);
  await expect(page.getByText(/Hors connexion depuis 10:25/)).toBeVisible();
  await expect(carte(page, /Barry/)).toContainText("Mariama");
  await page.context().setOffline(false);
  await page.clock.runFor(11_000);
  await expect(page.getByText(/Hors connexion depuis 10:25/)).toHaveCount(0);
});

test("téléphone de 390 px : aucun débordement, cibles de 44 px", async ({ browser }) => {
  const page = await ouvrir(browser, g.assistante, "/espace-assistant/salle-attente", {
    heure: "10:55", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  });
  await expect(carte(page, /Barry/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const petites = await page.locator("main button:visible").evaluateAll((l) =>
    l.map((b) => [b.getBoundingClientRect(), b.textContent]).filter(([r]) => r.height < 43.5 || r.right > 390.5).map(([, t]) => t));
  expect(petites).toEqual([]);
  await page.screenshot({ path: "test-results/salle-390.png", fullPage: true });
  await sansErreur(page);
});

test("au clavier seul, et en thème sombre avec un contraste suffisant", async ({ browser }) => {
  const page = await ouvrir(browser, g.assistante, "/espace-assistant/salle-attente", { heure: "10:55" });
  await expect(carte(page, /Barry/)).toBeVisible();
  const bouton = page.getByRole("button", { name: "Appeler Ibrahima Keita" });
  for (let i = 0; i < 90 && !(await bouton.evaluate((b) => b === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(bouton).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(carte(page, /Diallo/)).toContainText("Appel en cours");
  await expect(carte(page, /Diallo/)).toBeFocused();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await new Promise((r) => setTimeout(r, 600)); // fin des transitions de couleur
    const faibles = await page.evaluate(() => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const lire = (css) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
      const lum = ([r, v, b]) => [r, v, b].map((x) => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
      return [...document.querySelectorAll("main *")].filter((e) => e.offsetParent && !e.closest(".vt-cache, :disabled")
        && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).flatMap((e) => {
        let f = e; while (f && lire(getComputedStyle(f).backgroundColor)[3] < 255) f = f.parentElement;
        const [x, y] = [lum(lire(getComputedStyle(e).color)), lum(lire(f ? getComputedStyle(f).backgroundColor : "#fff"))].sort((p, q) => q - p);
        const ratio = (x + 0.05) / (y + 0.05);
        return ratio < 4.5 ? [`${e.textContent.trim().slice(0, 40)} ${ratio.toFixed(2)}`] : [];
      });
    });
    expect(faibles, theme).toEqual([]);
    await page.screenshot({ path: `test-results/salle-${theme}.png`, fullPage: true });
  }
  await sansErreur(page);
});

test("date et heure justes hors de Guinée, sans écart d'affichage", async ({ browser }) => {
  for (const [compte, chemin] of [[g.assistante, "/espace-assistant/rendez-vous"], [g.barry, "/espace-medecin"], [g.barry, "/espace-medecin/agenda"], [g.assistante, "/espace-assistant/salle-attente"]]) {
    const page = await ouvrir(browser, compte, chemin, { heure: "10:55", timezoneId: "Europe/Paris" });
    await expect(page.locator("main h1")).toBeVisible();
    await page.clock.runFor(2000);
    expect(page.erreurs, chemin).toEqual([]);
    if (chemin.endsWith("salle-attente")) await expect(page.locator("main")).toContainText("10:55");
    await page.context().close();
  }
});

test("le site n'a demandé à la base que des lectures permises", () => {
  expect([...new Set(faux.erreurs)].filter((e) => !/peut|droit|Réservé/.test(e))).toEqual([]);
});
