/* Le code est publié AVANT la migration 0116 : les pages existantes doivent marcher sans elle. */
import { expect, test } from "@playwright/test";
import { arreter, reconstruire } from "../scripts/base-locale/base.mjs";
import { cookieSession, ouvrirFauxSupabase } from "../scripts/base-locale/faux-supabase.mjs";
import { lire, peupler, poserRdv } from "../scripts/base-locale/jeu-essai.mjs";

test("sans la migration 0116, les espaces fonctionnent comme avant", async ({ browser }) => {
  test.setTimeout(150_000);
  const c = await reconstruire(115);
  const g = await peupler(c);
  const faux = await ouvrirFauxSupabase();
  try {
    const demain = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0], { date: demain, statut: "en_attente" });
    const visiter = async (compte, chemin, titre) => {
      const contexte = await browser.newContext();
      await contexte.addCookies([cookieSession(compte)]);
      const page = await contexte.newPage();
      const erreurs = [];
      page.on("pageerror", (e) => erreurs.push(e.message));
      await page.goto(chemin);
      await expect(page.locator("main h1")).toHaveText(titre);
      await expect(page.locator("main .vt-squelette")).toHaveCount(0, { timeout: 15_000 });
      expect(erreurs, chemin).toEqual([]);
      return page;
    };
    const rdv = await visiter(g.assistante, "/espace-assistant/rendez-vous", "Rendez-vous");
    await expect(rdv.getByRole("link", { name: "Salle d’attente" })).toHaveCount(0);
    await rdv.getByRole("button", { name: "Jour suivant" }).click();
    await rdv.getByRole("button", { name: "Annuler" }).click();
    await rdv.getByText("Erreur de saisie").click();
    await rdv.getByRole("button", { name: /et prévenir le patient/ }).click();
    await expect(rdv.getByText("Rendez-vous annulé.")).toBeVisible();
    expect((await lire(c, r)).statut).toBe("annule");
    await visiter(g.assistante, "/espace-assistant/compte", "Mes permissions");
    await visiter(g.camara, "/espace-medecin/equipe", "Mes assistant(e)s");
    const agenda = await visiter(g.camara, "/espace-medecin/agenda", /agenda/i);
    await expect(agenda.getByRole("link", { name: "Salle d’attente" })).toHaveCount(0);
  } finally {
    await faux.fermer();
    await c.end();
    arreter();
  }
});
