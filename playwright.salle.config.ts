import { defineConfig } from "@playwright/test";

/*
 * La salle d'attente de bout en bout, sur la base jetable et avec des patients
 * inventés (voir scripts/base-locale/site.mjs) :
 *
 *   node scripts/base-locale/site.mjs compiler
 *   npm run test:salle
 *   npm run build      (remet la compilation normale)
 */
export default defineConfig({
  testDir: "tests-salle",
  workers: 1,
  timeout: 90_000,
  globalTimeout: 15 * 60_000,
  use: { baseURL: "http://localhost:3225", channel: "chrome", serviceWorkers: "block", locale: "fr-FR", timezoneId: "Africa/Conakry" },
  webServer: { command: "node scripts/base-locale/site.mjs lancer", port: 3225, reuseExistingServer: false },
});
