/*
 * Tests des outils métier de l'assistant (lib/chatbot/outils.ts) et des règles
 * d'escalade (lib/chatbot/escalade.ts). Sans base, sans réseau, sans IA.
 *
 * Ce qui est défendu : l'assistant ne rend que ce que la source contient, une
 * entrée fantaisiste du modèle ne passe pas, et une urgence prime toujours.
 *
 * Usage : node --test "scripts/tests/*.test.mjs"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { OUTILS, executerOutil, specialiteCorrespond } from "../../lib/chatbot/outils.ts";
import { detecterEscalade, equipeOuverte } from "../../lib/chatbot/escalade.ts";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const medecin = (n, p) => ({
  id: id(n), civilite: "Dr", prenom: "Awa", nom: "Test", specialite: "Cardiologie",
  ville: "Conakry", commune: "Ratoma", quartier: "Kipé", etablissementId: "", etablissementNom: "",
  langues: ["Français"], note: 0, nbAvis: 0, telephoneSecretariat: "", ...p,
});
const MEDECINS = [
  medecin(1, { nom: "Diallo", note: 5, nbAvis: 3 }),
  medecin(2, { nom: "Bah", langues: ["Peul"] }),
  medecin(3, { nom: "Camara", specialite: "Pédiatrie", ville: "Labé", commune: "", quartier: "" }),
];
const appels = [];
const source = (p = {}) => ({
  medecins: async () => MEDECINS,
  medecin: async (i) => MEDECINS.find((m) => m.id === i),
  prochainesDispos: async () => new Map([[id(2), { jour: "2026-12-23", heure: "09:00" }]]),
  creneauxLibres: async (m, debut, nb) => {
    appels.push([debut, nb]);
    return Array.from({ length: 20 }, () => ({ date: "2026-12-23", heure: "09:00" }));
  },
  etablissements: async () => [
    { id: id(9), nom: "Clinique Pasteur", ville: "Conakry" },
    { id: id(8), nom: "Clinique Ambroise Paré", ville: "Conakry" },
  ],
  etablissement: async (i) =>
    i === id(9) ? { nom: "Clinique Pasteur", type: "Clinique", adresse: "", quartier: "", ville: "Conakry", telephone: "" } : undefined,
  medecinsDeEtablissement: async () => [MEDECINS[0]],
  specialites: async () => ["Cardiologie", "Pédiatrie"],
  villes: async () => ["Conakry", "Labé"],
  aujourdhui: () => "2026-12-22",
  ...p,
});

test("chaque outil déclaré est exécutable", async () => {
  for (const o of OUTILS) {
    const r = await executerOutil(o.name, {}, source());
    assert.notEqual(r.donnees.erreur, "Outil inconnu.", o.name);
  }
});

test("« cardiologue » trouve la cardiologie, le plus tôt disponible d'abord", async () => {
  const r = await executerOutil("rechercher_professionnel", { specialite: "cardiologue", ville: "conakry" }, source({
    // La RPC de tri annonce 09:00 pour Bah, mais seul 11:00 est réservable :
    // c'est 11:00 que le visiteur doit lire.
    creneauxLibres: async (m) => (m.nom === "Bah" ? [{ date: "2026-12-23", heure: "11:00" }] : []),
  }));
  assert.equal(r.donnees.praticiens[0].prochaine_disponibilite.heure, "11:00");
  assert.deepEqual(r.donnees.praticiens.map((p) => p.nom), ["Dr Awa Bah", "Dr Awa Diallo"]);
  assert.equal(r.donnees.praticiens[1].prochaine_disponibilite, "aucun créneau dans les 14 prochains jours");
});

test("la recherche ignore les accents et combine les critères", async () => {
  const labe = await executerOutil("rechercher_professionnel", { ville: "Labe" }, source());
  assert.equal(labe.nbResultats, 1);
  const peul = await executerOutil("rechercher_professionnel", { specialite: "cardio", langue: "peul" }, source());
  assert.equal(peul.nbResultats, 1);
});

test("sans résultat : aucun praticien inventé, le référentiel est proposé", async () => {
  const r = await executerOutil("rechercher_professionnel", { specialite: "neurologue" }, source());
  assert.deepEqual(r.donnees.praticiens, []);
  assert.deepEqual(r.donnees.specialites_connues, ["Cardiologie", "Pédiatrie"]);
});

test("rapprochement des spécialités", () => {
  assert.ok(specialiteCorrespond("dentiste", "Dentaire"));
  assert.ok(specialiteCorrespond("un médecin généraliste", "Médecine générale"));
  assert.ok(specialiteCorrespond("médecin", "Médecine générale"));
  assert.ok(!specialiteCorrespond("médecin", "Médecine interne"));
  assert.ok(!specialiteCorrespond("neurologue", "Neurochirurgie"));
  assert.ok(!specialiteCorrespond("psychiatre", "Psychologie"));
});

test("les entrées fantaisistes du modèle sont refusées", async () => {
  for (const [nom, entree] of [
    ["rechercher_professionnel", {}],
    ["rechercher_professionnel", null],
    ["voir_disponibilites", { praticien_id: "1; drop table medecins" }],
    ["voir_disponibilites", { praticien_id: id(1), date_debut: "2026-02-31" }],
    ["voir_disponibilites", { praticien_id: id(1), nb_jours: "beaucoup" }],
    ["lien_prise_rdv", { praticien_id: id(99) }],
    ["infos_cabinet", { nom: "Clinique Imaginaire" }],
    ["supprimer_tout", {}],
  ]) {
    assert.equal((await executerOutil(nom, entree, source())).erreur, true, `${nom} ${JSON.stringify(entree)}`);
  }
});

test("disponibilités : jamais dans le passé, période et liste bornées", async () => {
  appels.length = 0;
  const r = await executerOutil(
    "voir_disponibilites", { praticien_id: id(1), date_debut: "2020-01-01", nb_jours: 5000 }, source()
  );
  assert.deepEqual(appels, [["2026-12-22", 30]]);
  assert.equal(r.donnees.creneaux.length, 12);
  assert.equal(r.donnees.creneaux[0].lien_reservation, `/reservation?medecin=${id(1)}&date=2026-12-23&heure=09%3A00`);
});

test("cabinet : ambiguïté signalée, données absentes annoncées", async () => {
  const flou = await executerOutil("infos_cabinet", { nom: "clinique" }, source());
  assert.equal(flou.donnees.etablissements.length, 2);
  const net = await executerOutil("infos_cabinet", { nom: "pasteur" }, source());
  assert.match(net.donnees.moyens_paiement, /non renseigné/);
});

test("une panne de la source devient une erreur, pas une exception", async () => {
  const muet = console.error;
  console.error = () => {};
  const r = await executerOutil("rechercher_professionnel", { ville: "x" }, source({
    medecins: async () => { throw new Error("base coupée"); },
  }));
  console.error = muet;
  assert.equal(r.erreur, true);
  assert.doesNotMatch(JSON.stringify(r), /base coupée/);
});

test("demander_un_humain escalade, avec un motif connu", async () => {
  assert.equal((await executerOutil("demander_un_humain", { motif: "facturation" }, source())).escalade, "facturation");
  assert.equal((await executerOutil("demander_un_humain", { motif: "???" }, source())).escalade, "autre");
});

const REGLES = [
  { cle: "facturation", type: "escalade", actif: true, position: 0, mots_cles: ["facture"] },
  { cle: "urgence", type: "urgence", actif: true, position: 5, mots_cles: ["avc", "n'arrive plus à respirer"] },
  { cle: "eteinte", type: "escalade", actif: false, mots_cles: ["bonjour"] },
];

test("escalade : l'urgence prime, accents et apostrophes sont ignorés", () => {
  assert.equal(detecterEscalade("Ma facture ! il n’arrive plus a respirer", REGLES).cle, "urgence");
  assert.equal(detecterEscalade("Une FACTURE svp", REGLES).cle, "facturation");
});

test("escalade : mots entiers seulement, règles éteintes ignorées", () => {
  assert.equal(detecterEscalade("bonjour, je cherche un avcat", REGLES), null);
});

test("horaires de l'équipe, en heure de Conakry (UTC)", () => {
  const h = { 2: { debut: "08:00", fin: "18:00" } };
  assert.equal(equipeOuverte(h, new Date("2026-12-22T08:00:00Z")), true);
  assert.equal(equipeOuverte(h, new Date("2026-12-22T18:00:00Z")), false);
  assert.equal(equipeOuverte(h, new Date("2026-12-23T10:00:00Z")), false);
});
