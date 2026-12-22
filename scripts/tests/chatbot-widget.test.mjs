/*
 * Tests des fonctions pures du widget : lecture du flux, rendu du texte,
 * pages où la bulle se montre.
 *
 * Usage : node --test "scripts/tests/*.test.mjs"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { creerLecteurSSE } from "../../lib/chatbot/sse.ts";
import { lienInterne, lireBlocs, lireFragments, sansFinIncomplete } from "../../lib/chatbot/markdown.ts";
import { chatbotVisible } from "../../lib/chatbot/visibilite.ts";

test("SSE : un flux découpé n'importe où rend les mêmes évènements", () => {
  const flux = 'event: texte\ndata: {"delta":"é\\n\\nà"}\n\nevent: fin\ndata: {}\n\n';
  for (let n = 1; n < flux.length; n++) {
    const lire = creerLecteurSSE();
    const evs = [...lire(flux.slice(0, n)), ...lire(flux.slice(n))];
    assert.deepEqual(evs, [{ nom: "texte", donnees: { delta: "é\n\nà" } }, { nom: "fin", donnees: {} }]);
  }
});

test("seuls les liens internes sont actifs", () => {
  for (const ok of ["/medecin/1", "/reservation?medecin=1&heure=08%3A00", "/"]) assert.ok(lienInterne(ok), ok);
  for (const non of ["https://x.io", "//x.io", "/\\x.io", "javascript:alert(1)", "/api/chat", "medecin/1", ""]) {
    assert.ok(!lienInterne(non), non);
  }
  assert.deepEqual(lireFragments("[Gagné](https://x.io)"), [{ type: "texte", texte: "Gagné (https://x.io)" }]);
});

test("gras, liens et lien en gras", () => {
  assert.deepEqual(lireFragments("Le **Dr X** : [fiche](/medecin/1)."), [
    { type: "texte", texte: "Le " }, { type: "gras", texte: "Dr X" }, { type: "texte", texte: " : " },
    { type: "lien", texte: "fiche", href: "/medecin/1" }, { type: "texte", texte: "." },
  ]);
  assert.deepEqual(lireFragments("**[Dr X](/medecin/1)**"), [{ type: "lien", texte: "Dr X", href: "/medecin/1" }]);
});

test("listes et paragraphes", () => {
  const b = lireBlocs("Voici :\n- un\n- deux\n\nFin\n1. a\n2. b");
  assert.deepEqual(b.map((x) => [x.type, (x.elements ?? x.lignes).length]), [
    ["paragraphe", 1], ["liste", 2], ["paragraphe", 1], ["liste", 2],
  ]);
});

test("le HTML reste du texte", () => {
  assert.deepEqual(lireFragments("<img src=x onerror=alert(1)>")[0].type, "texte");
});

test("pendant l'écriture, un lien ou un gras inachevé est masqué", () => {
  for (const t of ["Voir [la", "Voir [la fiche]", "Voir [la fiche](/med", "Voir **"]) {
    assert.equal(sansFinIncomplete(t), "Voir ", t);
  }
  assert.equal(sansFinIncomplete("Le **Dr X"), "Le Dr X");
  assert.equal(sansFinIncomplete("[a](/b) **c**"), "[a](/b) **c**");
});

test("la bulle : public et patient, jamais les espaces pro ni les écrans à action basse", () => {
  for (const c of ["/", "/resultats", "/medecin/1", "/patient", "/mes-rendez-vous", "/connexion", "/centre-aide"]) {
    assert.ok(chatbotVisible(c), c);
  }
  for (const c of ["/espace-admin", "/espace-medecin/agenda", "/espace-admin/connexion", "/patient/messages",
    "/medecin/1/creneaux", "/reservation", "/verifier/abc"]) assert.ok(!chatbotVisible(c), c);
});
