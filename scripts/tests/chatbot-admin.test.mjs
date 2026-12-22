/*
 * Tests de la console du chatbot : validation des réglages, articles, règles,
 * import de fichiers, et accord entre le catalogue des permissions et le SQL.
 *
 * Usage : node --test "scripts/tests/*.test.mjs"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validerApparence, validerArticle, validerHoraires, validerRegle, validerReglages, versSlug,
} from "../../lib/chatbot/validation.ts";
import { lireArticles } from "../../lib/chatbot/import-articles.ts";
import { PERMISSIONS } from "../../lib/permissions-admin.ts";

test("réglages : seuls les champs connus passent, et rien n'est inventé", () => {
  assert.deepEqual(validerReglages({ actif: true, id: 2, maj_par: "x" }).valeur, { actif: true });
  assert.ok(validerReglages({ id: 2 }).erreur);
  for (const faux of [null, [], "x", { actif: "oui" }, { modele: "gpt" }, { effort: "max" }, { langues: [] },
    { langues: ["xx"] }, { message_accueil: "  " }, { message_urgence: "non" }, { consignes: "a".repeat(4001) },
    { max_messages_jour: 0 }, { max_messages_jour: 1.5 }, { max_messages_jour: "5" }, { email_escalade: "a@b" }]) {
    assert.ok(validerReglages(faux).erreur, JSON.stringify(faux)?.slice(0, 60));
  }
  assert.equal(validerReglages({ email_escalade: " " }).valeur.email_escalade, null);
  assert.equal(validerReglages({ consignes: "" }).valeur.consignes, "");
});

test("horaires", () => {
  assert.deepEqual(validerHoraires({ 1: { debut: "08:00", fin: "18:00", x: 1 } }).valeur, { 1: { debut: "08:00", fin: "18:00" } });
  assert.deepEqual(validerHoraires({}).valeur, {});
  for (const h of [{ 7: { debut: "08:00", fin: "18:00" } }, { 1: { debut: "18:00", fin: "08:00" } }, { 1: { debut: "", fin: "08:00" } }, { 1: null }]) {
    assert.ok(validerHoraires(h).erreur);
  }
});

test("apparence : couleur lisible, logo de notre hébergeur seulement", () => {
  assert.deepEqual(validerApparence({ titre: " A ", couleur: "#15506B", position: "droite", x: 1 }).valeur, { titre: "A", couleur: "#15506b" });
  for (const a of [{ couleur: "#ffff00" }, { couleur: "red" }, { logo: "https://x.io/a.png" }, { logo: "javascript:1" }, { titre: "a".repeat(41) }]) {
    assert.ok(validerApparence(a).erreur, JSON.stringify(a));
  }
  assert.ok(validerApparence({ logo: "https://res.cloudinary.com/d/image/upload/v1/a.png" }).valeur.logo);
});

test("articles et règles", () => {
  assert.deepEqual(validerArticle({ titre: "T", contenu: "C", audience: "x" }).valeur,
    { titre: "T", contenu: "C", categorie: "Général", audience: "tous", publie: false });
  assert.ok(validerArticle({ titre: "T" }).erreur);
  assert.equal(versSlug("Puis-je déplacer un rendez-vous ?"), "puis-je-deplacer-un-rendez-vous");
  assert.deepEqual(validerRegle({ libelle: "R", mots_cles: ["Avis", "avis", " ", "décès"] }).valeur,
    { libelle: "R", mots_cles: ["Avis", "décès"], actif: true });
  assert.ok(validerRegle({ libelle: "R", mots_cles: ["de"] }).erreur);
  assert.ok(validerRegle({ libelle: "R", mots_cles: [] }).erreur);
});

test("import CSV : guillemets, séparateurs, retours à la ligne, BOM", () => {
  const { articles } = lireArticles("a.csv", '\uFEFFTitre;Contenu;Audience\r\n"Un ; deux";"Il a dit ""oui"".\r\nPuis non.";Médecin\r\nB;C;\r\n\r\n');
  assert.deepEqual(articles, [
    { titre: "Un ; deux", contenu: 'Il a dit "oui".\nPuis non.', audience: "pro", categorie: "Général" },
    { titre: "B", contenu: "C", audience: "tous", categorie: "Général" },
  ]);
  assert.equal(lireArticles("a.csv", "titre,contenu\nA,B").articles.length, 1);
  assert.ok(lireArticles("a.csv", "nom;texte\nA;B").erreur);
});

test("import Markdown et texte", () => {
  assert.deepEqual(lireArticles("a.md", "# Un\n\nA\n## sous\nB\n# Deux\nC").articles.map((a) => [a.titre, a.contenu]),
    [["Un", "A\n## sous\nB"], ["Deux", "C"]]);
  assert.equal(lireArticles("Mon guide.txt", "Bonjour").articles[0].titre, "Mon guide");
  assert.ok(lireArticles("a.pdf", "x").erreur);
  assert.ok(lireArticles("a.md", " ").erreur);
});

test("le catalogue des permissions est identique en SQL", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/0103_chatbot_admin.sql", import.meta.url), "utf8");
  const corps = sql.match(/select array\[([\s\S]*?)\]::text\[\];/)[1];
  assert.deepEqual([...corps.matchAll(/'(\w+)'/g)].map((m) => m[1]), [...PERMISSIONS]);
});
