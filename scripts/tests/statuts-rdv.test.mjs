/*
 * Tests unitaires de la logique de présence (lib/statuts-rdv.ts) : l'état
 * affiché, et les aides qui décident quelles actions l'interface propose.
 * node:test, sans dépendance ni base.
 *
 * Usage : node --test "scripts/tests/*.test.mjs"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  statutAffiche,
  estConfirmable,
  estAQualifier,
  estMarquablePresent,
  estHonorableDepuisPresent,
  estCorrigeable,
  libelleStatut,
  APPARENCE_STATUT,
  estCreneauPris,
  estRdvAVenir,
  libelleStatutPatient,
} from "../../lib/statuts-rdv.ts";

// Un « maintenant » fixe : le 15 juin 2026 à 10 h 00, heure de Guinée (UTC+0).
const MAINTENANT = new Date("2026-06-15T10:00:00");
const futur = { date: "2026-06-20", heure: "09:00" };
const passe = { date: "2026-06-10", heure: "09:00" };

test("présent est un fait : la date ne le transforme pas en « à qualifier »", () => {
  assert.equal(statutAffiche({ ...passe, statut: "present" }, MAINTENANT), "present");
  assert.equal(statutAffiche({ ...futur, statut: "present" }, MAINTENANT), "present");
});

test("un rendez-vous passé resté en attente ou confirmé attend d'être qualifié", () => {
  assert.equal(statutAffiche({ ...passe, statut: "en_attente" }, MAINTENANT), "a_qualifier");
  assert.equal(statutAffiche({ ...passe, statut: "confirme" }, MAINTENANT), "a_qualifier");
});

test("honoré, absent, annulé, expiré restent eux-mêmes, passés ou non", () => {
  // `expiree` est un fait acquis (clôture 0101) : la déduction « à qualifier »
  // ne s'applique qu'à une demande ENCORE en attente, jamais à une demande
  // déjà clôturée.
  for (const s of ["honore", "absent", "annule", "expiree"]) {
    assert.equal(statutAffiche({ ...passe, statut: s }, MAINTENANT), s);
    assert.equal(statutAffiche({ ...futur, statut: s }, MAINTENANT), s);
  }
});

test("un rendez-vous à venir encore en attente est confirmable, pas à qualifier", () => {
  assert.equal(estConfirmable({ ...futur, statut: "en_attente" }, MAINTENANT), true);
  assert.equal(estAQualifier({ ...futur, statut: "en_attente" }, MAINTENANT), false);
});

test("« présent » se propose tant que rien n'est tranché — jamais après, ni avant le jour", () => {
  // « Présent » constate une ARRIVÉE à l'accueil : il ne se propose pas pour
  // un rendez-vous encore à venir, quel que soit son statut (le bouton ne doit
  // pas apparaître sur un rendez-vous de la semaine suivante). Ces deux
  // assertions étaient restées à `true`, d'avant ce resserrement de la règle.
  assert.equal(estMarquablePresent({ ...futur, statut: "en_attente" }, MAINTENANT), false);
  assert.equal(estMarquablePresent({ ...futur, statut: "confirme" }, MAINTENANT), false);
  assert.equal(estMarquablePresent({ ...passe, statut: "en_attente" }, MAINTENANT), true); // à qualifier
  assert.equal(estMarquablePresent({ ...passe, statut: "present" }, MAINTENANT), false);
  assert.equal(estMarquablePresent({ ...passe, statut: "honore" }, MAINTENANT), false);
  assert.equal(estMarquablePresent({ ...passe, statut: "absent" }, MAINTENANT), false);
  assert.equal(estMarquablePresent({ ...futur, statut: "annule" }, MAINTENANT), false);
});

test("depuis « présent », le pas normal qui reste est « honoré »", () => {
  assert.equal(estHonorableDepuisPresent({ statut: "present" }), true);
  assert.equal(estHonorableDepuisPresent({ statut: "confirme" }), false);
});

test("un statut de présence déjà posé est corrigeable ; pas en attente / confirmé / annulé", () => {
  for (const s of ["present", "honore", "absent"]) {
    assert.equal(estCorrigeable({ statut: s }), true);
  }
  for (const s of ["en_attente", "confirme", "annule"]) {
    assert.equal(estCorrigeable({ statut: s }), false);
  }
});

test("chaque état a un libellé, « non honoré » pour absent", () => {
  assert.equal(libelleStatut("present"), "Présent");
  assert.equal(libelleStatut("absent"), "Non honoré");
  // Aucun libellé vide : la couleur n'est qu'un renfort, le mot porte le sens.
  for (const [cle, app] of Object.entries(APPARENCE_STATUT)) {
    assert.ok(app.libelle && app.classe, `apparence incomplète pour ${cle}`);
  }
});

test("salle d'attente : appelé, en consultation et parti sont des faits, même passés", () => {
  for (const s of ["appele", "en_consultation", "parti"]) {
    assert.equal(statutAffiche({ ...passe, statut: s }, MAINTENANT), s);
    assert.equal(estCorrigeable({ statut: s }), true);
    assert.equal(estMarquablePresent({ ...passe, statut: s }, MAINTENANT), false);
    assert.equal(estRdvAVenir({ ...futur, statut: s }, MAINTENANT), false);
    assert.ok(APPARENCE_STATUT[s].libelle);
  }
});

test("le patient reparti ne lit pas de reproche", () => {
  assert.equal(libelleStatutPatient({ ...passe, statut: "parti" }, MAINTENANT), "Passé");
});

test("créneau pris : même heure ou heure qui chevauche", () => {
  assert.equal(estCreneauPris({ code: "23505" }), true);
  assert.equal(estCreneauPris({ code: "23P01" }), true);
  assert.equal(estCreneauPris({ code: "42501" }), false);
  assert.equal(estCreneauPris(null), false);
});
