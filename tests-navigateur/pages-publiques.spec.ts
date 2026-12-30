import { expect, test } from "@playwright/test";

test("blog : le filtre de l'adresse s'applique, puis se retire", async ({ page }) => {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto("/blog");
  // La page porte une version téléphone et une version ordinateur : la visible.
  const categories = page.locator("button[aria-pressed]:visible");
  await expect(categories.first()).toHaveAttribute("aria-pressed", "true");

  await page.goto("/blog?categorie=categorie-inexistante");
  await expect(categories.first()).toHaveAttribute("aria-pressed", "false");
  await categories.first().click();
  await expect(categories.first()).toHaveAttribute("aria-pressed", "true");
  expect(erreurs).toEqual([]);
});

test("les pages publiques principales répondent", async ({ page }) => {
  for (const adresse of ["/", "/resultats", "/connexion", "/faq"]) {
    const reponse = await page.goto(adresse);
    expect(reponse?.status(), adresse).toBe(200);
  }
});
