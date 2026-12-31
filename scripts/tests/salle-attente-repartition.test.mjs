/*
 * Ordre choisi à la main, répartition des patients d'un médecin absent, texte
 * des SMS. Sans base ni navigateur.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fusionner, ordonnerFile, positionPour } from "../../lib/salle-attente/regles.ts";
import { aVenir, effetTransfert, pourLaBase, repartir } from "../../lib/salle-attente/repartition.ts";
import { texteSms } from "../../lib/salle-attente/sms.ts";
import { mesurerSms, versGsm7 } from "../../lib/messagerie/cout.ts";

const J = "2027-03-10";
const a = (h) => `${J}T${h}:00Z`;
const p = (id, heure, arrivee, plus = {}) => ({
  id, medecin_id: "m1", date: J, heure, statut: arrivee ? "present" : "confirme", ticket: "01", arrive_a: arrivee && a(arrivee), appele_a: null,
  entre_a: null, termine_a: null, nb_appels: 0, renvoye_fin_a: null, position_manuelle: null, heure_initiale: null, occupe_creneau: true,
  sans_rendez_vous: false, version: 1, prenom: "Awa", nom: "Essai", motif: "Suivi", ...plus,
});
const ids = (l) => l.map((x) => x.id).join(" ");
const file = (l, ordre = "rdv") => ordonnerFile(l, ordre, 15);
/** Glisse un patient, comme l'écran le fait. */
const glisser = (l, id, vers, ordre = "rdv") => {
  const position_manuelle = positionPour(file(l, ordre), id, vers, ordre, 15);
  return l.map((x) => (x.id === id ? { ...x, position_manuelle } : x));
};

const quatre = () => [p("a", "10:00", "09:50"), p("b", "10:30", "09:55"), p("c", "11:00", "10:00"), p("s", "10:05", "10:05", { sans_rendez_vous: true, occupe_creneau: false })];

test("à la main : chaque place possible est obtenue, dans les deux ordres, et l'heure ne change pas", () => {
  for (const ordre of ["rdv", "arrivee"]) for (const id of ["a", "b", "c", "s"]) for (const vers of [0, 1, 2, 3]) {
    const apres = glisser(quatre(), id, vers, ordre);
    const f = file(apres, ordre);
    assert.equal(f.findIndex((x) => x.id === id), vers, `${id} en ${vers}, ordre ${ordre}`);
    assert.equal(ids(f.filter((x) => x.id !== id)), ids(file(quatre().filter((x) => x.id !== id), ordre)));
    assert.equal(f[vers].heure, quatre().find((x) => x.id === id).heure);
  }
});
test("à la main : des dizaines de déplacements de suite restent exacts", () => {
  let l = quatre();
  let attendu = ids(file(l)).split(" ");
  let graine = 7;
  for (let n = 0; n < 60; n++) {
    graine = (graine * 1103515245 + 12345) % 2 ** 31;
    const id = attendu[graine % 4], vers = Math.floor(graine / 7) % 4;
    l = glisser(l, id, vers);
    attendu = attendu.filter((x) => x !== id);
    attendu.splice(vers, 0, id);
    assert.equal(ids(file(l)), attendu.join(" "), `déplacement ${n}`);
  }
});
test("à la main : un patient arrivé ensuite ne passe pas devant", () => {
  const enTete = glisser(quatre(), "c", 0);
  assert.equal(ids(file([...enTete, p("z", "09:30", "09:40")])), "c z a b s");
  const second = glisser(quatre(), "c", 1);
  assert.equal(ids(file([...second, p("z", "10:15", "10:10")])), "a c z b s");
});
test("à la main : entre deux patients à la même heure, et « Rétablir »", () => {
  const l = [p("a", "10:00", "09:50"), p("x", "10:00", "09:52", { occupe_creneau: false }), p("y", "10:00", "09:53", { occupe_creneau: false }), p("b", "10:30", "09:00")];
  assert.equal(ids(file(l)), "a x y b");
  const m = glisser(l, "b", 2);
  assert.equal(ids(file(m)), "a x b y");
  assert.equal(ids(file(m.map((x) => ({ ...x, position_manuelle: null })))), "a x y b");
});
test("un patient reporté à un autre jour quitte la liste", () => {
  const j = { date: J, rdvs: [p("a", "10:00"), p("b", "11:00")], medecins: [], salles: [] };
  assert.equal(ids(fusionner(j, [{ id: "a", date: "2027-03-11", heure: "09:00" }]).rdvs), "b");
});

const t = Date.parse(a("10:55"));
test("transfert : heure libre, prise ou plus de créneau", () => {
  const present = p("a", "10:30", "10:20"), attendu = p("b", "11:30");
  assert.deepEqual(effetTransfert(present, ["10:30"], t), { genre: "garde", heure: "10:30" });
  assert.deepEqual(effetTransfert(present, ["11:00"], t), { genre: "apres", heure: "10:30" });
  assert.deepEqual(effetTransfert(present, null, t), { genre: "apres", heure: "10:30" });
  assert.deepEqual(effetTransfert({ ...present, sans_rendez_vous: true }, ["10:30"], t), { genre: "file" });
  assert.deepEqual(effetTransfert(attendu, ["11:30"], t), { genre: "garde", heure: "11:30" });
  assert.deepEqual(effetTransfert(attendu, ["11:00", "12:00", "12:30"], t), { genre: "nouvelle", heure: "12:00" });
  assert.deepEqual(effetTransfert(attendu, ["09:00", "11:00"], t), { genre: "impossible" });
  // En retard et heure prise : jamais un créneau déjà passé.
  assert.deepEqual(effetTransfert(p("c", "10:00"), ["10:30", "11:00"], t), { genre: "nouvelle", heure: "11:00" });
  assert.deepEqual(aVenir(["10:30", "10:55", "11:00"], t), ["11:00"]);
});

const d = (id, libres, plus = {}) => ({ id, nom: id, cabinet: null, absent: false, en_attente: 0, libres, ...plus });
const resume = (l) => l.map((x) => `${x.patient.id}>${x.vers ?? "-"}:${x.effet?.genre ?? "-"}${x.effet?.heure && x.effet.genre === "nouvelle" ? x.effet.heure : ""}`).join(" ");
test("absence : chacun où son heure est libre, sans donner deux fois le même créneau", () => {
  const sept = [
    p("p1", "10:00", "09:58"), p("p2", "10:30", "10:30"), p("p3", "11:00"), p("p4", "11:30"), p("p5", "12:00"), p("p6", "12:30"), p("p7", "13:00"),
  ];
  const l = repartir(sept, [d("f", ["11:00", "12:00", "13:00", "13:30"], { en_attente: 3 }), d("k", ["10:00", "11:00", "12:00"], { en_attente: 2 })], t);
  assert.equal(resume(l), "p1>k:garde p2>k:apres p3>f:garde p4>f:nouvelle12:00 p5>k:garde p6>f:nouvelle13:30 p7>f:garde");
  const pris = l.filter((x) => x.effet.genre !== "apres").map((x) => `${x.vers}|${x.effet.heure}`);
  assert.equal(new Set(pris).size, pris.length);
  assert.deepEqual(pourLaBase(l)[0], { rdv: "p1", vers: "k" });
  assert.deepEqual(pourLaBase(l)[3], { rdv: "p4", vers: "f", heure: "12:00" });
  // Un seul créneau à 12:00 : il reste à celui dont c'est l'heure.
  assert.equal(resume(repartir([p("x", "11:30"), p("y", "12:00")], [d("f", ["12:00", "12:30"])], t)), "x>f:nouvelle12:30 y>f:garde");
});
test("absence : un choix à la main est respecté, « ne pas transférer » aussi", () => {
  const l = [p("a", "11:00"), p("b", "11:30"), p("c", "12:00")];
  const dest = [d("f", ["11:00"]), d("k", ["11:00", "11:30", "12:00"])];
  assert.equal(resume(repartir(l, dest, t, { a: null, b: "f" })), "a>-:- b>-:impossible c>k:garde");
  assert.deepEqual(pourLaBase(repartir(l, dest, t, { a: null, b: "f" })), [{ rdv: "c", vers: "k" }]);
});
test("absence : personne d'autre, médecin absent lui aussi, ou retour prévu", () => {
  const l = [p("a", "10:00", "10:00"), p("b", "15:00")];
  assert.equal(resume(repartir(l, [], t)), "a>-:- b>-:-");
  assert.equal(resume(repartir(l, [d("f", ["15:00"], { absent: true })], t)), "a>-:- b>-:-");
  // Revenu à 14:00 : le rendez-vous de 15:00 ne bouge pas, sauf choix contraire.
  assert.equal(resume(repartir(l, [d("f", ["15:00"])], t, {}, "14:00")), "a>f:apres b>-:-");
  assert.equal(resume(repartir(l, [d("f", ["15:00"])], t, { b: "f" }, "14:00")), "a>f:apres b>f:garde");
});

test("SMS : court, daté, sans motif ; le proche est nommé", () => {
  const m = { date_rdv: "2027-08-01", heure_rdv: "09:30:00", medecin: "Dr Diallo", pour_qui: null };
  assert.equal(texteSms({ ...m, type: "transfere" }), "Docteur 224 : votre RDV est confié à Dr Diallo, le 1er août à 09:30.");
  assert.equal(texteSms({ ...m, type: "deplace", pour_qui: "Awa" }), "Docteur 224 : votre RDV pour Awa avec Dr Diallo est déplacé : le 1er août à 09:30.");
  assert.equal(texteSms({ ...m, type: "annule" }), "Docteur 224 : votre RDV avec Dr Diallo, prévu le 1er août à 09:30, est annulé.");
  for (const type of ["transfere", "deplace", "annule"]) {
    assert.equal(mesurerSms(versGsm7(texteSms({ ...m, type, medecin: "Pr Mamadou Aliou Bangoura", pour_qui: "Fatoumata" }))).segments, 1);
  }
});
