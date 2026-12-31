/* Voix des annonces (migration 0120), sur la base PostgreSQL jetable. */
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { arreter, reconstruire } from "./base.mjs";
import { en, peupler } from "./jeu-essai.mjs";

let c, g;
const E = (n) => `${n}`.repeat(40).slice(0, 40);
before(async () => { c = await reconstruire(); g = await peupler(c); });
after(async () => { await c?.end(); arreter(); });
beforeEach(() => c.query("delete from voix_annonces; update voix_langues set active = true"));

/** Sous le rôle des routes serveur : la base jetable vérifie aussi ses droits. */
async function service(sql, p = []) {
  await c.query("begin");
  try {
    await c.query("set local role service_role");
    const r = await c.query(sql, p);
    await c.query("commit");
    return r.rows;
  } catch (e) { await c.query("rollback"); throw e; }
}
const voix = async (langue = "fr", nom = "Voix") => (await service("insert into voix_annonces (langue, nom) values ($1, $2) returning id", [langue, nom]))[0].id;
const poser = async (v, son, e, essai = false) => (await service("select voix_poser_son($1, $2, $3, $4) r", [v, son, e, essai]))[0].r;
const retirer = async (v, son = null) => (await service("select voix_retirer($1, $2) r", [v, son]))[0].r;
const publier = (v, oui = true) => service("select voix_publier($1, $2)", [v, oui]);
const publiees = async () => (await c.query("select langue, nom from voix_annonces where publiee order by langue")).rows.map((x) => `${x.langue}:${x.nom}`);

test("une seule voix publiée par langue, et on revient à la précédente", async () => {
  const [a, b, s] = [await voix("fr", "A"), await voix("fr", "B"), await voix("sus", "S")];
  for (const v of [a, b, s]) await poser(v, "ticket-01", E(1));
  await publier(a); await publier(s); await publier(b);
  assert.deepEqual(await publiees(), ["fr:B", "sus:S"]);
  await publier(a);
  assert.deepEqual(await publiees(), ["fr:A", "sus:S"]);
  await publier(a, false);
  assert.deepEqual(await publiees(), ["sus:S"]);
});
test("ni voix vide, ni son d'essai sur les TV", async () => {
  const v = await voix();
  await assert.rejects(publier(v), /aucun son/);
  await poser(v, "ticket-01", E(1), true);
  await assert.rejects(publier(v), /essai/);
  await poser(v, "ticket-01", E(2));
  await publier(v);
  await assert.rejects(poser(v, "ticket-02", E(3), true), /essai/);
});
test("un fichier n'est rendu à effacer que si plus aucune voix ne s'en sert", async () => {
  const [a, b] = [await voix("fr", "A"), await voix("fr", "B")];
  assert.equal(await poser(a, "ticket-01", E(1)), null);
  await poser(b, "ticket-01", E(1));
  assert.equal(await poser(a, "ticket-01", E(2)), null); // B s'en sert encore
  assert.equal(await poser(a, "ticket-01", E(2)), null); // le même
  assert.equal(await poser(b, "ticket-01", E(3)), E(1));
  assert.deepEqual(await retirer(a, "ticket-01"), [E(2)]);
  assert.deepEqual(await retirer(a, "ticket-01"), []);
  assert.deepEqual(await retirer(b), [E(3)]);
  assert.equal((await c.query("select count(*)::int n from voix_annonces")).rows[0].n, 1);
});
test("une voix publiée ne se supprime pas ; un nom de son inventé est refusé", async () => {
  const v = await voix();
  await poser(v, "ticket-01", E(1));
  await poser(v, "ticket-100", E(1));
  await poser(v, "ticket-150", E(1));
  await publier(v);
  await assert.rejects(retirer(v), /Retirez d'abord/);
  for (const s of ["ticket-00", "ticket-151", "ticket-1", "ticket-099", "cabinet-21", "cabinet-100", "../x"]) await assert.rejects(poser(v, s, E(1)), { code: "23514" });
});
test("il reste toujours une langue, et une langue éteinte ne touche pas les salles", async () => {
  const regler = (l, a) => service("select voix_regler_langue($1, $2)", [l, a]);
  for (const l of ["sus", "ff", "man"]) await regler(l, false);
  await assert.rejects(regler("fr", false), /au moins une langue/);
  await assert.rejects(regler("en", true), /inconnue/);
  assert.deepEqual(await en(c, g.barry, "select langue from voix_langues where active"), [{ langue: "fr" }]);
});
test("aucun compte n'écrit ni ne lit les voix ; un visiteur ne lit pas les langues", async () => {
  const v = await voix();
  for (const qui of [g.gestionnaire, g.barry, g.assistante, null]) {
    await assert.rejects(en(c, qui, "select * from voix_annonces"), { code: "42501" });
    await assert.rejects(en(c, qui, "select * from voix_sons"), { code: "42501" });
    await assert.rejects(en(c, qui, "update voix_langues set active = false"), { code: "42501" });
    await assert.rejects(en(c, qui, "select voix_publier($1, true)", [v]), { code: "42501" });
    await assert.rejects(en(c, qui, "select voix_poser_son($1, 'ticket-01', $2, false)", [v, E(1)]), { code: "42501" });
    await assert.rejects(en(c, qui, "select voix_retirer($1)", [v]), { code: "42501" });
    await assert.rejects(en(c, qui, "select voix_regler_langue('fr', false)"), { code: "42501" });
  }
  await assert.rejects(en(c, null, "select * from voix_langues"), { code: "42501" });
});
test("la migration se rejoue, et son retour en arrière ne laisse rien", async () => {
  const sql = readFileSync("supabase/migrations/0120_voix_annonces.sql", "utf8");
  await service("select voix_regler_langue('sus', false)");
  await c.query(sql);
  assert.equal((await c.query("select active from voix_langues where langue = 'sus'")).rows[0].active, false);
  await c.query(readFileSync("supabase/retour-arriere/voix-annonces.sql", "utf8"));
  assert.equal((await c.query("select count(*)::int n from pg_class where relname like 'voix%' and relnamespace = 'public'::regnamespace")).rows[0].n, 0);
  await c.query(sql);
  await c.query(readFileSync("supabase/migrations/0121_voix_tickets_150.sql", "utf8"));
});
