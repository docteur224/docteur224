/*
 * Compile ou lance le site contre le faux Supabase local (faux-supabase.mjs).
 *
 *   node scripts/base-locale/site.mjs compiler
 *   node scripts/base-locale/site.mjs lancer        sur http://localhost:3225
 *
 * Chaque variable de `.env.local` est remplacée par une valeur factice : seul
 * son NOM est lu. Ni la vraie base, ni le courrier, ni aucun service n'est
 * joignable. Recompiler ensuite normalement (`npm run build`).
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { arreter, reconstruire } from "./base.mjs";
import { CLE_SERVICE, ouvrirFauxSupabase, PORT_API } from "./faux-supabase.mjs";

const noms = existsSync(".env.local") ? [...readFileSync(".env.local", "utf8").matchAll(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]) : [];
const env = {
  ...process.env, ...Object.fromEntries(noms.map((n) => [n, ""])),
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${PORT_API}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "factice",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "factice", SUPABASE_SERVICE_ROLE_KEY: CLE_SERVICE, NEXT_PUBLIC_SITE_URL: "http://localhost:3225",
  // Un faux ElevenLabs, ouvert par les essais qui en ont besoin (tests-salle/voix.spec.mjs).
  ELEVENLABS_API_KEY: "factice", ELEVENLABS_URL: "http://127.0.0.1:54331",
  TZ: process.env.TZ ?? "UTC",
};
const compiler = process.argv[2] === "compiler";
let faux;
if (compiler) {
  // Les pages publiques sont préparées à la compilation : elles lisent la base.
  await (await reconstruire()).end();
  faux = await ouvrirFauxSupabase();
}
const args = compiler ? ["build", "--webpack"] : ["start", "-p", "3225"];
spawn(process.execPath, ["node_modules/next/dist/bin/next", ...args], { env, stdio: "inherit" }).on("exit", async (c) => {
  if (faux) {
    console.log(faux.erreurs.length ? `Requêtes refusées :\n${[...new Set(faux.erreurs)].join("\n")}` : "Aucune requête refusée.");
    await faux.fermer();
    arreter();
  }
  process.exit(c ?? 1);
});
