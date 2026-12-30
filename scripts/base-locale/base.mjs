/*
 * Base PostgreSQL jetable, sur ce poste, pour éprouver les migrations et les
 * droits sans jamais toucher à la base Supabase du site.
 *
 *   node scripts/base-locale/base.mjs            reconstruit la base (toutes les migrations)
 *   node scripts/base-locale/base.mjs 109        s'arrête à la migration 0109
 *   node scripts/base-locale/base.mjs arreter    arrête le serveur
 *
 * Les binaires sont attendus dans `.base-locale/pg` (ou POSTGRES_LOCAL). Pour
 * les obtenir : paquet npm `@embedded-postgres/windows-x64`, dossier `native`.
 * Ce fichier ne lit pas `.env.local` : il ne connaît que 127.0.0.1.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import pg from "pg";

const RACINE = fileURLToPath(new URL("../../", import.meta.url));
const PG = process.env.POSTGRES_LOCAL ?? path.join(RACINE, ".base-locale", "pg");
const DONNEES = path.join(RACINE, ".base-locale", "donnees");
export const PORT = 54329;
const bin = (nom) => path.join(PG, "bin", process.platform === "win32" ? `${nom}.exe` : nom);

export async function connecter() {
  const client = new pg.Client({ host: "127.0.0.1", port: PORT, user: "postgres", database: "postgres" });
  await client.connect();
  return client;
}

export function arreter() {
  if (!existsSync(DONNEES)) return;
  try {
    execFileSync(bin("pg_ctl"), ["-D", DONNEES, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
  } catch {
    // Déjà arrêté.
  }
}

async function demarrer() {
  if (!existsSync(bin("postgres"))) {
    throw new Error(`PostgreSQL introuvable dans ${PG} : voir l'en-tête de scripts/base-locale/base.mjs.`);
  }
  arreter();
  rmSync(DONNEES, { recursive: true, force: true });
  execFileSync(bin("initdb"), ["-D", DONNEES, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
  spawn(bin("postgres"), ["-D", DONNEES, "-p", String(PORT), "-h", "127.0.0.1", "-c", "timezone=UTC", "-c", "fsync=off"], {
    detached: true, stdio: "ignore", windowsHide: true,
  }).unref();
  for (let essai = 0; essai < 60; essai++) {
    try { return await connecter(); } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  throw new Error("PostgreSQL ne répond pas.");
}

/** Reconstruit la base et y applique les migrations, jusqu'au numéro donné. */
export async function reconstruire(jusqua = 9999) {
  const client = await demarrer();
  await client.query(readFileSync(new URL("./supabase-minimal.sql", import.meta.url), "utf8"));
  await client.query("set search_path = public, extensions");
  const dossier = path.join(RACINE, "supabase", "migrations");
  const fichiers = readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort();
  for (const fichier of fichiers) {
    if (Number(fichier.slice(0, 4)) > jusqua) break;
    try {
      await client.query(readFileSync(path.join(dossier, fichier), "utf8"));
    } catch (e) {
      e.message = `${fichier} : ${e.message}`;
      await client.end();
      throw e;
    }
  }
  return client;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "arreter") arreter();
  else {
    const client = await reconstruire(process.argv[2] ? Number(process.argv[2]) : undefined);
    const { rows } = await client.query("select count(*) n from pg_tables where schemaname = 'public'");
    console.log(`Base locale prête sur 127.0.0.1:${PORT}, ${rows[0].n} tables.`);
    await client.end();
  }
}
