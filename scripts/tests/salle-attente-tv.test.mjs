/*
 * Tests unitaires de la TV de la salle d'attente : ce qu'elle reçoit, et l'ordre
 * des annonces. Sans navigateur. Personnes inventées.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { creerAnnonceur, sonsDe } from "../../lib/salle-attente/tv/annonces.ts";
import { etatTv, nomPourLaTv } from "../../lib/salle-attente/tv/etat.ts";
import { libelleProfil, permissionsDuProfil } from "../../lib/permissions-assistant.ts";

const J = "2027-03-10";
const a = (h) => `${J}T${h}:00Z`;
let n = 0;
const p = (medecin_id, ticket, prenom, nom, plus = {}) => ({
  id: `id-${++n}`, medecin_id, date: J, heure: "09:35", statut: "present", ticket, arrive_a: a("09:40"), appele_a: null, entre_a: null,
  termine_a: null, nb_appels: 0, renvoye_fin_a: null, position_manuelle: null, heure_initiale: null, occupe_creneau: true,
  sans_rendez_vous: false, version: 1, prenom, nom, motif: "Motif secret", ...plus,
});
const medecin = (id, cabinet, plus = {}) => ({
  id, nom: `Dr ${id}`, salle_id: "s1", cabinet, ordre: "rdv", absent: false, retour: null, utilise_tv: true,
  droits: { statuts: true, deplacer: true, ajouter: true, transferer: false, tv: true }, ...plus,
});
const journee = (medecins, rdvs, salle = {}) => ({
  maintenant: a("10:00"), date: J, medecins, rdvs,
  salles: [{ id: "s1", nom: "Clinique", retard_min: 15, attente_surveiller_min: 20, attente_longue_min: 40, tv_numero_seul: false, langues: ["fr"], ...salle }],
});
const appele = (h, nb = 1) => ({ statut: "appele", appele_a: a(h), nb_appels: nb });
const ecran = (...x) => etatTv(journee(...x), "s1", Date.parse(a("10:00")));

test("la TV ne reçoit ni nom complet, ni motif, ni heure de rendez-vous, ni identifiant", () => {
  const e = ecran([medecin("A", 1)], [p("A", "05", "Mariama", "Camara", appele("09:59")), p("A", "06", "Fanta", "Keïta")]);
  assert.equal(e.appels[0].nom, "Mariama C.");
  assert.equal(e.suite[0].nom, "Fanta K.");
  assert.doesNotMatch(JSON.stringify(e), /Camara|Keïta|secret|09:35|id-\d/);
  assert.deepEqual(Object.keys(e.appels[0]).sort(), ["age", "cabinet", "cle", "heure", "medecin", "nom", "rang", "ticket"]);
  assert.deepEqual(Object.keys(e.suite[0]).sort(), ["cabinet", "medecin", "nom", "ticket"]);
});
test("un nom complet saisi dans une seule case n'arrive pas sur la TV", () => {
  assert.equal(nomPourLaTv({ prenom: "Mariama Camara", nom: "Camara" }), "Mariama C.");
  assert.equal(nomPourLaTv({ prenom: "Mariama Camara", nom: "" }), "Mariama");
  assert.equal(nomPourLaTv({ prenom: "", nom: "Mariama Camara" }), null);
  assert.equal(nomPourLaTv({ prenom: "Mamadou Saliou", nom: "bah" }), "Mamadou Saliou B.");
});
test("numéro seul : aucun prénom ne part", () => {
  const e = ecran([medecin("A", 1)], [p("A", "05", "Mariama", "Camara", appele("09:59")), p("A", "06", "Fanta", "Keïta")], { tv_numero_seul: true });
  assert.doesNotMatch(JSON.stringify(e), /Mariama|Fanta/);
  assert.equal(e.appels[0].ticket, "05");
});
test("seuls les médecins qui utilisent la TV, dans cette salle, et avec le droit", () => {
  const sans = medecin("B", 2, { utilise_tv: false }), interdit = medecin("C", 3, { droits: { tv: false } }), ailleurs = medecin("D", 4, { salle_id: "s2" });
  const e = ecran([medecin("A", 1), sans, interdit, ailleurs], ["A", "B", "C", "D"].map((m, i) => p(m, `0${i + 1}`, "Awa", "Bah", appele("09:59"))));
  assert.deepEqual(e.appels.map((x) => x.ticket), ["01"]);
  assert.equal(ecran([sans], []), null);
});
test("le plus récent d'abord ; « Ensuite » prend le premier de chaque file, quatre au plus", () => {
  const e = ecran([medecin("A", 1), medecin("B", 2), medecin("C", 3, { absent: true })], [
    p("A", "01", "Un", "X", appele("09:50")), p("B", "02", "Deux", "X", appele("09:55", 2)),
    p("A", "03", "Trois", "X"), p("A", "04", "Quatre", "X", { heure: "09:45" }), p("A", "05", "Cinq", "X", { heure: "09:50" }),
    p("B", "06", "Six", "X", { arrive_a: a("09:30") }), p("B", "07", "Sept", "X", { heure: "09:55" }), p("C", "08", "Huit", "X"),
  ]);
  assert.deepEqual(e.appels.map((x) => [x.ticket, x.rang]), [["02", 2], ["01", 1]]);
  assert.deepEqual(e.suite.map((x) => x.ticket), ["06", "03", "04", "07"]);
  assert.deepEqual(e.absents, ["Dr C"]);
});
test("deux arrivées dans la même seconde gardent leur ordre", () => {
  const e = ecran([medecin("A", 1), medecin("B", 2)], [
    p("B", "03", "Trois", "X", { arrive_a: `${J}T09:40:10.213+00:00` }), p("A", "01", "Un", "X", { arrive_a: `${J}T09:40:10+00:00` }),
  ]);
  assert.deepEqual(e.suite.map((x) => x.ticket), ["01", "03"]);
});
test("les langues gardent leur ordre ; à défaut, le français", () => {
  assert.deepEqual(ecran([medecin("A", 1)], [], { langues: ["man", "fr"] }).langues, ["fr", "man"]);
  assert.deepEqual(ecran([medecin("A", 1)], [], { langues: [] }).langues, ["fr"]);
});

/* ---- Annonces ---- */

const SONS = Object.fromEntries(["fr/ticket-05", "fr/ticket-06", "fr/cabinet-01", "sus/ticket-05", "ff/ticket-05", "ff/cabinet-01"].map((s) => [s, "v"]));
const appel = (ticket, plus = {}) => ({ cle: `${ticket}|1`, ticket, nom: null, cabinet: 1, medecin: "Dr A", heure: "10:00", rang: 1, age: 0, ...plus });

test("au-delà de 99, la voix suit", () => {
  assert.deepEqual(sonsDe(appel("112", { cabinet: null }), ["fr"], { "fr/ticket-112": "v" }), [["fr/ticket-112"]]);
});
test("un son manquant fait sauter sa langue seulement ; « B03 » n'a pas de voix", () => {
  assert.deepEqual(sonsDe(appel("05"), ["fr", "sus", "ff", "man"], SONS), [["fr/ticket-05", "fr/cabinet-01"], ["ff/ticket-05", "ff/cabinet-01"]]);
  assert.deepEqual(sonsDe(appel("05", { cabinet: null }), ["sus"], SONS), [["sus/ticket-05"]]);
  for (const t of ["B03", "100", null, "00"]) assert.deepEqual(sonsDe(appel(t), ["fr"], SONS), []);
});

function essai() {
  const joues = [];
  let audible = true, pendant = () => {};
  const annonceur = creerAnnonceur({
    sons: SONS, audible: () => audible,
    carillon: async () => { joues.push("carillon"); await 0; },
    jouer: async (s) => { joues.push(s); pendant(s); await 0; },
  });
  return { joues, annonceur, couper: () => { audible = false; }, quand: (f) => { pendant = f; } };
}

test("au démarrage, les appels en cours ne sont pas rejoués", async () => {
  const { joues, annonceur } = essai();
  annonceur.recevoir([appel("05")], ["fr"]);
  annonceur.recevoir([appel("05", { age: 3 })], ["fr"]);
  await annonceur.fini();
  assert.deepEqual(joues, []);
});
test("deux appels proches se suivent sans se couvrir, dans toutes les langues", async () => {
  const { joues, annonceur } = essai();
  annonceur.recevoir([], ["fr", "ff"]);
  annonceur.recevoir([appel("05")], ["fr", "ff"]);
  annonceur.recevoir([appel("06"), appel("05", { age: 1 })], ["fr", "ff"]);
  await annonceur.fini();
  assert.deepEqual(joues, ["carillon", "fr/ticket-05", "fr/cabinet-01", "ff/ticket-05", "ff/cabinet-01", "carillon", "fr/ticket-06", "fr/cabinet-01"]);
});
test("un rappel répète l'annonce ; le même état reçu deux fois, non", async () => {
  const { joues, annonceur } = essai();
  annonceur.recevoir([], ["fr"]);
  annonceur.recevoir([appel("05")], ["fr"]);
  annonceur.recevoir([appel("05", { age: 5 })], ["fr"]);
  await annonceur.fini();
  annonceur.recevoir([appel("05", { cle: "05|2", rang: 2 })], ["fr"]);
  await annonceur.fini();
  assert.equal(joues.filter((x) => x === "carillon").length, 2);
});
test("un patient entré pendant l'annonce la fait taire, et retire celles qui attendaient", async () => {
  const { joues, annonceur, quand } = essai();
  annonceur.recevoir([], ["fr"]);
  quand(() => annonceur.recevoir([], ["fr"]));
  annonceur.recevoir([appel("06"), appel("05")], ["fr"]);
  await annonceur.fini();
  assert.deepEqual(joues, ["carillon", "fr/ticket-05"]);
});
test("un appel ancien, ou son coupé : rien n'est joué ; un ticket hors connexion a le carillon seul", async () => {
  const { joues, annonceur, couper } = essai();
  annonceur.recevoir([], ["fr"]);
  annonceur.recevoir([appel("05", { age: 90 })], ["fr"]);
  annonceur.recevoir([appel("B03")], ["fr"]);
  await annonceur.fini();
  assert.deepEqual(joues, ["carillon"]);
  couper();
  annonceur.recevoir([appel("06")], ["fr"]);
  await annonceur.fini();
  assert.deepEqual(joues, ["carillon"]);
});

test("« Gérer la TV » n'est jamais accordée d'office, et ne change pas le nom du profil", () => {
  const complet = permissionsDuProfil("secretariat");
  assert.ok(!complet.includes("gererTv"));
  assert.equal(libelleProfil([...complet, "gererTv"]), "secrétariat complet");
  assert.ok(permissionsDuProfil("lecture", ["gererTv", "messagerie"]).includes("gererTv"));
});
