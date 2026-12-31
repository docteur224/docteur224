/*
 * Tests unitaires de la salle d'attente (lib/salle-attente/regles.ts) : l'ordre
 * de la file, l'attente et le retard, sans base ni navigateur.
 *
 * Usage : node --test "scripts/tests/*.test.mjs"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aQualifier, duree, etatsMedecins, fusionner, heureDe, listesDuJour, niveauAttente, ordonnerFile, rangAppel, retardCabinet,
} from "../../lib/salle-attente/regles.ts";

const J = "2027-03-10";
const a = (h) => `${J}T${h}:00Z`;
const p = (id, heure, arrivee, plus = {}) => ({
  id, medecin_id: "m1", date: J, heure, statut: "present", ticket: "01", arrive_a: arrivee && a(arrivee), appele_a: null, entre_a: null,
  termine_a: null, nb_appels: 0, renvoye_fin_a: null, position_manuelle: null, heure_initiale: null, occupe_creneau: true,
  sans_rendez_vous: false, version: 1, prenom: "Awa", nom: "Essai", motif: "Suivi", ...plus,
});
const file = (liste, ordre = "rdv") => ordonnerFile(liste, ordre, 15).map((x) => x.id).join(" ");

test("par défaut, la file suit l'heure de rendez-vous", () => {
  assert.equal(file([p("b", "10:30", "10:00"), p("a", "10:00", "10:10")]), "a b");
});
test("l'assistante peut choisir l'heure d'arrivée", () => {
  assert.equal(file([p("a", "10:00", "10:10"), p("b", "10:30", "10:00")], "arrivee"), "b a");
});
test("à partir de 15 min de retard, l'heure d'arrivée compte", () => {
  assert.equal(file([p("a", "10:00", "10:14"), p("b", "10:10", "10:00")]), "a b");
  assert.equal(file([p("a", "10:00", "10:15"), p("b", "10:10", "10:00")]), "b a");
});
test("sans rendez-vous : après les autres, par heure d'arrivée", () => {
  const sans = { sans_rendez_vous: true, occupe_creneau: false };
  const liste = [p("s2", "09:20", "09:20", sans), p("s1", "09:00", "09:00", sans), p("a", "11:00", "10:50")];
  assert.equal(file(liste), "a s1 s2");
  assert.equal(file(liste, "arrivee"), "a s1 s2");
});
test("n'a pas répondu : en fin de file, même derrière les patients sans rendez-vous", () => {
  assert.equal(file([p("a", "10:00", "09:50", { renvoye_fin_a: a("10:20") }), p("s", "10:00", "10:00", { sans_rendez_vous: true })]), "s a");
});
test("ajouté sur une heure prise : juste après celui qui l'occupe", () => {
  assert.equal(file([p("ajout", "10:00", "09:00", { occupe_creneau: false }), p("a", "10:00", "09:55"), p("b", "10:30", "10:00")]), "a ajout b");
});
test("seuls les patients présents sont dans la file", () => {
  assert.equal(file(["confirme", "appele", "en_consultation", "honore", "parti"].map((s) => p(s, "10:00", "10:00", { statut: s }))), "");
});

const S = { retard_min: 15, attente_surveiller_min: 20, attente_longue_min: 40 };
test("attente : seuils de 20 et 40 min, réglables", () => {
  assert.deepEqual([19, 20, 39, 40].map((m) => niveauAttente(m, S)), ["normale", "surveiller", "surveiller", "longue"]);
  assert.equal(niveauAttente(19, { ...S, attente_surveiller_min: 10 }), "surveiller");
});
test("retard du cabinet : depuis l'heure prévue ou l'arrivée, la plus tardive", () => {
  const t = Date.parse(a("10:55"));
  assert.equal(retardCabinet(p("a", "10:15", "10:08"), t), 40);
  assert.equal(retardCabinet(p("a", "10:15", "10:45"), t), 10);
  assert.equal(retardCabinet(p("a", "11:15", "10:45"), t), 0);
  assert.equal(retardCabinet(p("a", "10:15", "10:15", { sans_rendez_vous: true }), t), 0);
  assert.equal(retardCabinet(undefined, t), 0);
});
test("« À qualifier » : 15 min après l'heure, seulement pour un patient jamais arrivé", () => {
  const r = p("a", "10:00", null, { statut: "confirme" });
  assert.deepEqual(["10:14", "10:15"].map((h) => aQualifier(r, Date.parse(a(h)), 15)), [false, true]);
  assert.equal(aQualifier(p("a", "10:00", "10:00"), Date.parse(a("12:00")), 15), false);
});
test("listes du jour : chaque patient dans une seule liste", () => {
  const l = listesDuJour([
    p("q", "09:00", null, { statut: "confirme" }), p("e", "11:00", null, { statut: "en_attente" }),
    ...["honore", "absent", "annule", "parti"].map((s, i) => p(s, `0${i + 1}:00`, null, { statut: s })), p("f", "10:00", "10:00"),
  ], Date.parse(a("10:00")), () => 15);
  assert.deepEqual([l.qualifier, l.attendus, l.termines].map((x) => x.map((y) => y.id).join(" ")), ["q", "e", "parti annule absent honore"]);
});
test("état d'un médecin : l'appelé compte parmi les patients en attente, pas dans la file", () => {
  const m = { id: "m1", nom: "Dr Essai", salle_id: "s", cabinet: 1, ordre: "rdv", absent: false, retour: null, droits: {} };
  const j = { maintenant: a("10:00"), date: J, salles: [{ id: "s", nom: "Salle", ...S }], medecins: [m, { ...m, id: "m2" }],
    rdvs: [p("a", "10:00", "10:00", { statut: "appele" }), p("b", "10:30", "10:00"), p("c", "09:00", "09:00", { statut: "en_consultation" })] };
  const [e, vide] = etatsMedecins(j);
  assert.deepEqual([e.appel.id, e.consultation.id, e.file.length, e.enAttente], ["a", "c", 1, 2]);
  assert.deepEqual([vide.appel, vide.enAttente], [undefined, 0]);
  const apres = fusionner(j, [{ id: "a", statut: "en_consultation", version: 2 }]).rdvs[0];
  assert.deepEqual([apres.statut, apres.version, apres.nom], ["en_consultation", 2, "Essai"]);
});
test("heures à l'heure de Conakry, durées et rang d'appel lisibles", () => {
  assert.equal(heureDe(a("10:55")), "10:55");
  assert.deepEqual([duree(47), duree(65)], ["47 min", "1 h 05"]);
  assert.deepEqual([rangAppel(1), rangAppel(2)], ["1er appel", "2e appel"]);
});

/* ---- Clôture ---- */
const { aCloturer, finProposee, finsPossibles, suspendu } = await import("../../lib/salle-attente/regles.ts");
const clo = (statut, plus = {}) => ({ id: statut, medecin_id: "m", date: "2027-03-10", heure: "10:00", statut, arrive_a: null, position_manuelle: null, renvoye_fin_a: null, ...plus });
const journeeClo = (rdvs, plus = {}, droits = { statuts: true }) => ({
  date: "2027-03-10", salles: [{ id: "s", retard_min: 15 }], medecins: [{ id: "m", nom: "Dr M", salle_id: "s", ordre: "rdv", absent: false, droits }], rdvs,
  fin: { signalees: [], medecins: { m: { fermeture: "18:00", coupure: null } }, veille: [], ...plus },
});

test("clôture : seulement ce qui n'a pas de statut final ; les demandes et les attendus sont comptés à part", () => {
  const j = journeeClo([
    clo("confirme"), clo("en_attente"), clo("present", { arrive_a: "2027-03-10T09:50:00Z" }), clo("en_consultation"), clo("honore"), clo("annule"),
    clo("confirme", { id: "tard", heure: "17:00" }),
  ]);
  const x = aCloturer(j, Date.parse("2027-03-10T12:00:00Z"));
  assert.deepEqual([x.patients.map((p) => p.id).sort(), x.futurs, x.demandes, x.heure], [["confirme", "en_consultation", "present"], 1, 1, false]);
  assert.equal(aCloturer(j, Date.parse("2027-03-10T18:00:00Z")).heure, true);
  assert.equal(aCloturer(journeeClo([clo("confirme")], {}, { statuts: false }), Date.parse("2027-03-10T18:00:00Z")).patients.length, 0);
});

test("clôture : « Non honoré » n'est jamais proposé d'office après une coupure, ni si le médecin est absent", () => {
  assert.equal(finProposee(clo("confirme"), false), "absent");
  assert.equal(finProposee(clo("confirme"), true), null);
  assert.equal(finProposee(clo("present"), false), null);
  assert.equal(finProposee(clo("en_consultation"), true), "honore");
  assert.deepEqual(finsPossibles(clo("present", { arrive_a: "x" })), ["honore", "parti"]);
  assert.ok(!finsPossibles(clo("confirme")).includes("parti"));
  const m = journeeClo([]).medecins[0];
  assert.equal(suspendu(journeeClo([]), m, false), false);
  assert.equal(suspendu(journeeClo([]), m, true), true);
  assert.equal(suspendu(journeeClo([]), { ...m, absent: true }, false), true);
  assert.equal(suspendu(journeeClo([], { signalees: ["s"] }), m, false), true);
  assert.equal(suspendu(journeeClo([], { medecins: { m: { fermeture: null, coupure: 45 } } }), m, false), true);
});
