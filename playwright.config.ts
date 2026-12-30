import { defineConfig } from "@playwright/test";

/*
 * Parcours dans un vrai navigateur, avec le Chrome déjà installé.
 *
 *   npm run build && npm run start -- -p 3224   (dans un autre terminal)
 *   npm run test:navigateur
 *
 * Le site compilé lit la vraie base : ces tests ne font que LIRE des pages
 * publiques. Aucun compte, aucune écriture.
 */
export default defineConfig({
  testDir: "tests-navigateur",
  use: {
    baseURL: process.env.ADRESSE_TEST ?? "http://localhost:3224",
    channel: "chrome",
    // Le service worker garderait l'ancienne version des pages entre deux essais.
    serviceWorkers: "block",
  },
});
