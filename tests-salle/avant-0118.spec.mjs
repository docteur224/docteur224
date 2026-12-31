/* Le code est publié AVANT la migration 0118, et doit survivre à son retour en arrière. */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { arreter, reconstruire } from "../scripts/base-locale/base.mjs";
import { cookieSession, ouvrirFauxSupabase } from "../scripts/base-locale/faux-supabase.mjs";
import { poserHorloge, regler } from "../scripts/base-locale/horloge.mjs";
import { a, lire, peupler, poserRdv, rpc } from "../scripts/base-locale/jeu-essai.mjs";

for (const [cas, jusqua] of [["avant la migration 0118", 117], ["après son retour en arrière", 118]]) {
  test(`${cas}, la salle marche comme à l'étape 4`, async ({ browser }) => {
    test.setTimeout(120_000);
    const c = await reconstruire(jusqua);
    if (jusqua === 118) await c.query(readFileSync("supabase/retour-arriere/salle-attente-organisation.sql", "utf8"));
    const g = await peupler(c);
    await poserHorloge(c, a("10:00"));
    await regler(c, a("10:00").replace(":00Z", ":10Z"));
    await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "10:30", g.patients[1])];
    const faux = await ouvrirFauxSupabase();
    const contexte = await browser.newContext();
    try {
      await contexte.addCookies([cookieSession(g.assistante)]);
      const page = await contexte.newPage();
      const erreurs = [];
      page.on("pageerror", (e) => erreurs.push(e.message));
      await page.clock.install({ time: new Date(a("10:00")) });
      await page.goto("/espace-assistant/salle-attente");
      for (const [i, nom] of ["Mamadou", "Fatou"].entries()) {
        await page.locator(".vt-rdv", { hasText: nom }).getByRole("button", { name: "Présent" }).click();
        await expect(page.locator(".vt-salle-patient")).toHaveCount(i + 1);
      }
      // Rien que la base ne sache faire n'est proposé.
      await expect(page.getByRole("button", { name: /Transférer|Décaler|^Absent/ })).toHaveCount(0);
      await page.getByRole("button", { name: "Appeler Mamadou Bah" }).click();
      await expect.poll(async () => (await lire(c, r1)).statut).toBe("appele");
      // La file se réordonne déjà : la 0114 suffit.
      expect((await lire(c, r2)).statut).toBe("present");
      expect(erreurs).toEqual([]);
    } finally {
      await contexte.close();
      await faux.fermer();
      await c.end();
      arreter();
    }
  });
}
