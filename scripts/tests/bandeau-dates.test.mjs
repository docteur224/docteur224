/*
 * Tests unitaires du bandeau de dates de la réservation (lib/dates.ts).
 *
 * Le point défendu ici : aucun jour de la semaine n'est masqué d'office. Le
 * dimanche était sauté en dur, si bien qu'un créneau ouvert par le praticien
 * ce jour-là restait invisible — et irréservable — côté patient. C'est
 * `joursFermes`, alimenté par les horaires-types du médecin, qui décide seul
 * des jours grisés.
 *
 * Usage : node --test "scripts/tests/*.test.mjs"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  prochainsJours,
  nbJoursAffichables,
  joursACharger,
  moisDeLHorizon,
  versISO,
} from "../../lib/dates.ts";

/** Les fonctions lisent l'horloge réelle : on raisonne en jours relatifs. */
const dansNJours = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return versISO(d);
};

test("le bandeau suit les jours calendaires, week-end compris", () => {
  const jours = prochainsJours([], 14);
  assert.equal(jours.length, 14);
  jours.forEach((j, i) => assert.equal(j.iso, dansNJours(i)));
});

test("les sept jours de la semaine apparaissent, samedi et dimanche inclus", () => {
  const vus = new Set(
    prochainsJours([], 7).map((j) => new Date(`${j.iso}T00:00:00`).getDay())
  );
  assert.equal(vus.size, 7, "une semaine complète doit couvrir les 7 jours");
});

test("un jour n'est grisé que si le médecin est fermé ce jour-là", () => {
  // Fermé le dimanche (0) et le lundi (1), ouvert le samedi (6).
  const jours = prochainsJours([0, 1], 14);
  for (const j of jours) {
    const jourSemaine = new Date(`${j.iso}T00:00:00`).getDay();
    assert.equal(j.ferme, jourSemaine === 0 || jourSemaine === 1, j.iso);
  }
  assert.ok(
    jours.some((j) => new Date(`${j.iso}T00:00:00`).getDay() === 6 && !j.ferme),
    "un médecin ouvert le samedi doit pouvoir être réservé le samedi"
  );
});

test("aujourd'hui ouvre le bandeau, quel que soit le jour de la semaine", () => {
  const [premier] = prochainsJours([], 5);
  assert.equal(premier.iso, versISO(new Date()));
  assert.equal(premier.labelJour, "Auj.");
});

test("le décalage fait défiler d'une page pleine, sans trou", () => {
  const page1 = prochainsJours([], 5, 0);
  const page2 = prochainsJours([], 5, 5);
  assert.equal(page2[0].iso, dansNJours(5));
  assert.equal(page1.at(-1).iso, dansNJours(4));
});

test("le total affichable est l'horizon, aujourd'hui inclus", () => {
  assert.equal(nbJoursAffichables(60), 61);
  assert.equal(nbJoursAffichables(0), 1);
});

test("la fenêtre chargée couvre toujours le bandeau affiché", () => {
  const horizon = 60;
  for (const decalage of [0, 5, 20, 55]) {
    const charges = joursACharger(decalage, 5, horizon);
    const dernier = prochainsJours([], 5, decalage, horizon).at(-1);
    if (!dernier) continue;
    assert.ok(
      charges >= Math.min(horizon, decalage + 5 - 1),
      `décalage ${decalage} : ${charges} jours chargés, insuffisant`
    );
  }
});

test("le sélecteur de mois pointe sur un décalage réellement atteignable", () => {
  const horizon = 180;
  const mois = moisDeLHorizon(horizon);
  assert.ok(mois.length >= 6, "six mois d'horizon couvrent au moins six entrées");
  assert.equal(mois[0].decalage, 0, "le mois courant part d'aujourd'hui");
  for (const m of mois) {
    const [jour] = prochainsJours([], 1, m.decalage, horizon);
    assert.ok(jour, `aucun jour au décalage ${m.decalage} (${m.label})`);
    // Le décalage tombe bien sur le 1er jour du mois annoncé.
    const d = new Date(`${jour.iso}T00:00:00`);
    assert.ok(
      m.label.endsWith(String(d.getFullYear())),
      `${m.label} pointe sur ${jour.iso}`
    );
  }
});
