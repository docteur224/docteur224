/*
 * Clôture, règle de minuit, rappel du lendemain et conservation (migration 0119),
 * sur la base PostgreSQL jetable.
 */
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { arreter, reconstruire } from "./base.mjs";
import { poserHorloge, regler } from "./horloge.mjs";
import { a, droits, en, id, JOUR, lire, peupler, poserRdv, rpc } from "./jeu-essai.mjs";

let c, g, S, salle;
const LENDEMAIN = "2027-03-11";
const refus = (p, motif) => assert.rejects(p, (e) => {
  if (motif instanceof RegExp) assert.match(e.message, motif); else assert.equal(e.code, motif, e.message);
  return true;
});
const finir = (r, statut, plus = {}, qui = S) => rpc(c, qui, "salle_finir", { p_action: id(), p_rdv: r, p_statut: statut, ...plus });
const geste = (nom, r, plus = {}, qui = S) => rpc(c, qui, nom, { p_action: id(), p_rdv: r, ...plus });
const signaler = (coupure, plus = {}, qui = S) => rpc(c, qui, "salle_signaler_coupure", { p_action: id(), p_salle: salle, p_coupure: coupure, ...plus });
const statut = async (r) => (await lire(c, r)).statut;
const minuit = async (heure = "00:00", jour = LENDEMAIN) => {
  await regler(c, a(heure, jour));
  return (await c.query("select salle_passer_minuit() n")).rows[0].n;
};
const nuits = async () => Object.fromEntries((await c.query("select medecin_id, issue from salle_nuits where date = $1", [JOUR])).rows.map((x) => [x.medecin_id, x.issue]));
/** L'accueil connecté de `de` à `a`, un signal toutes les 5 minutes, sauf pendant `[debut, fin[`. */
async function accueil(qui = S, de = "08:00", jusque = "18:00", coupure) {
  for (let t = Date.parse(a(de)); t <= Date.parse(a(jusque)); t += 5 * 60_000) {
    const h = new Date(t).toISOString().slice(11, 16);
    if (coupure && h >= coupure[0] && h < coupure[1]) continue;
    await regler(c, a(h));
    await rpc(c, qui, "salle_presence");
  }
}

before(async () => {
  c = await reconstruire();
  await poserHorloge(c, a("07:00"));
  g = await peupler(c);
  S = g.assistante;
  salle = await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
  const { rows: [{ email }] } = await c.query("select email from utilisateurs where id = $1", [S]);
  await rpc(c, g.diallo, "inviter_assistante", { p_email: email, p_permissions: droits() });
  await rpc(c, S, "repondre_invitation_medecin", { p_medecin: g.diallo, p_accepter: true });
});
after(async () => { await c?.end(); arreter(); });
beforeEach(async () => {
  await c.query(`delete from rendez_vous; delete from salle_journal; delete from salle_envois; delete from absences; delete from notifications;
    delete from emails_en_attente; delete from salle_presences; delete from salle_coupures; delete from salle_nuits`);
  await regler(c, a("07:00"));
});

describe("clôturer", () => {
  test("consultation : honorée, avec l'heure de fin ; présent : honoré ou parti ; jamais arrivé : non honoré", async () => {
    const poses = [];
    for (const i of [0, 1, 2, 3]) poses.push(await poserRdv(c, g.barry, `1${i}:00`, g.patients[i]));
    const [r1, r2, r3, r4] = poses;
    await regler(c, a("17:00"));
    for (const r of [r1, r2, r3]) await geste("salle_arriver", r);
    await geste("salle_appeler", r1); await geste("salle_faire_entrer", r1);
    await regler(c, a("18:00"));
    await finir(r1, "honore"); await finir(r2, "honore"); await finir(r3, "parti"); await finir(r4, "absent");
    const l = [];
    for (const r of poses) l.push(await lire(c, r));
    assert.deepEqual(l.map((x) => x.statut), ["honore", "honore", "parti", "absent"]);
    // Pour qui n'est pas passé par l'écran, l'heure de fin n'est pas inventée.
    assert.deepEqual(l.map((x) => x.termine_a?.toISOString().slice(11, 16) ?? null), ["18:00", null, null, null]);
    const { rows } = await c.query("select rendez_vous_id r, type from salle_envois where etat = 'programme'");
    assert.deepEqual(rows, [{ r: r4, type: "absent" }]);
  });

  test("les refus : trop tôt, déjà arrivé, déjà clos, écran en retard, jour à venir, statut inventé", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "11:00", g.patients[1])];
    await regler(c, a("10:10"));
    await refus(finir(r1, "absent"), /Attendez 15 minutes/);
    await refus(finir(r2, "honore"), /Attendez 15 minutes/);
    await refus(finir(r1, "annule"), /inconnu/);
    await geste("salle_arriver", r1);
    await refus(finir(r1, "absent"), /est arrivé/);
    await refus(finir(r1, "honore", { p_version: 1 }), "PT409");
    await finir(r1, "honore");
    assert.equal((await finir(r1, "honore")).issue, "deja");
    await refus(finir(r1, "parti"), /Corriger/);
    await regler(c, a("12:00"));
    await refus(finir(r2, "parti"), /présent/);
    const demain = await poserRdv(c, g.barry, "10:00", g.patients[2], { date: LENDEMAIN });
    await refus(finir(demain, "honore"), /clôturé ce jour/);
  });

  test("« Annuler » dans les 15 secondes, et le double envoi, comme pour les autres gestes", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await regler(c, a("18:00"));
    const action = id();
    const args = { p_action: action, p_rdv: r, p_statut: "absent" };
    await rpc(c, S, "salle_finir", args);
    assert.equal((await rpc(c, S, "salle_finir", args)).deja_recu, true);
    await rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action });
    assert.equal(await statut(r), "confirme");
  });

  test("droits : ni une autre assistante, ni un patient, ni un visiteur ; les outils internes sont fermés", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await regler(c, a("18:00"));
    for (const qui of [g.autreAssistante, g.patients[0], g.gestionnaire, g.diallo, null]) {
      await refus(finir(r, "honore", {}, qui), "42501");
      if (qui !== g.diallo) await refus(signaler(true, {}, qui), "42501");
    }
    for (const f of ["salle_passer_minuit()", "salle_anonymiser()", `salle_coupure_min('${g.barry}', current_date)`, `salle_fin_de_journee(array['${g.barry}']::uuid[])`]) {
      for (const qui of [S, g.barry, null]) await refus(en(c, qui, `select ${f}`), "42501");
    }
    for (const t of ["salle_presences", "salle_coupures", "salle_nuits", "salle_conservation"]) {
      for (const qui of [S, null]) await refus(en(c, qui, `select * from ${t}`), "42501");
    }
    await rpc(c, g.diallo, "regler_permissions_assistante", { p_assistante: S, p_permissions: droits("peut_voir_agenda") });
    try {
      const d = await poserRdv(c, g.diallo, "10:00", g.patients[1]);
      await refus(finir(d, "honore"), "42501");
    } finally { await rpc(c, g.diallo, "regler_permissions_assistante", { p_assistante: S, p_permissions: droits() }); }
  });
});

describe("minuit", () => {
  test("journée normale : « À qualifier » devient « Non honoré », et rien d'autre ne bouge", async () => {
    const poses = [];
    for (const [i, h] of ["10:00", "11:00", "12:00", "13:00", "14:00"].entries()) {
      poses.push(await poserRdv(c, g.barry, h, g.patients[i], i === 3 ? { statut: "en_attente" } : {}));
    }
    const [r1, r2, r3, demande, visite] = poses;
    await c.query("set session_replication_role = replica");
    await c.query("update rendez_vous set lieu = 'domicile' where id = $1", [visite]);
    await c.query("set session_replication_role = origin");
    await accueil();
    await geste("salle_arriver", r2); await geste("salle_arriver", r3); await geste("salle_appeler", r3);
    assert.equal(await minuit("23:59", JOUR), 0);
    assert.equal(await statut(r1), "confirme");
    assert.equal(await minuit(), 1);
    assert.deepEqual([await statut(r1), await statut(r2), await statut(r3), await statut(demande), await statut(visite)],
      ["absent", "present", "appele", "en_attente", "confirme"]);
    // Rejouée chaque minute : une seule fois.
    assert.equal(await minuit("00:01"), 0);
    const { rows } = await c.query("select auteur_id, type from salle_journal where type = 'non_honore_minuit'");
    assert.deepEqual(rows, [{ auteur_id: null, type: "non_honore_minuit" }]);
  });

  test("le patient est prévenu à 8 h, pas la nuit ; corrigé avant, il ne reçoit rien", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "11:00", g.patients[1])];
    await accueil();
    assert.equal(await minuit(), 2);
    const recus = async () => (await c.query("select destinataire_id d from notifications where type = 'rdv_absent'")).rows.map((x) => x.d);
    await regler(c, a("07:59", LENDEMAIN)); await c.query("select vider_envois_salle()");
    assert.deepEqual(await recus(), []);
    await geste("salle_corriger", r2);
    await regler(c, a("08:00", LENDEMAIN)); await c.query("select vider_envois_salle()");
    assert.deepEqual(await recus(), [g.patients[0]]);
    assert.deepEqual([await statut(r1), await statut(r2)], ["absent", "confirme"]);
  });

  test("coupure signalée : rien ne change, rappel le lendemain", async () => {
    const [r, d] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.diallo, "10:00", g.patients[1])];
    await accueil();
    await signaler(true);
    assert.deepEqual((await rpc(c, S, "salle_journee")).fin.signalees, [salle]);
    assert.equal(await minuit(), 0);
    assert.deepEqual([await statut(r), await statut(d)], ["confirme", "confirme"]);
    const { veille } = (await rpc(c, S, "salle_journee")).fin;
    assert.deepEqual(veille.map((p) => [p.id, p.statut, p.coupure]).sort(), [[r, "confirme", true], [d, "confirme", true]].sort());
    // Ni motif, ni téléphone, ni dossier.
    assert.ok(!JSON.stringify(veille).includes("confidentiel"));
    // L'assistante tranche le lendemain : il était venu.
    await finir(r, "honore");
    assert.deepEqual((await rpc(c, S, "salle_journee")).fin.veille.map((p) => p.id), [d]);
  });

  test("signalée puis retirée : la règle s'applique", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await accueil();
    await signaler(true); await signaler(false);
    await minuit();
    assert.equal(await statut(r), "absent");
  });

  test("coupure constatée : 30 minutes sans accueil connecté, pas 20", async () => {
    const essai = async (coupure) => {
      await c.query("delete from rendez_vous; delete from salle_journal; delete from salle_presences; delete from salle_nuits");
      const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
      await accueil(S, "08:00", "18:00", coupure);
      const vu = (await rpc(c, S, "salle_journee")).fin.medecins[g.barry];
      await minuit();
      return [await statut(r), vu.coupure !== null];
    };
    assert.deepEqual(await essai(["14:00", "14:15"]), ["absent", false]); // 20 minutes entre deux signaux
    assert.deepEqual(await essai(["14:00", "14:30"]), ["confirme", true]);
    assert.equal((await nuits())[g.barry], "constatee");
  });

  test("hors des horaires, personne n'est attendu à l'accueil", async () => {
    await c.query("update horaires_types set heure_debut = '08:00', heure_fin = '12:00' where medecin_id = $1", [g.barry]);
    await c.query("insert into horaires_types (medecin_id, jour_semaine, heure_debut, heure_fin) select $1, j, '14:00', '18:00' from generate_series(0, 6) j", [g.barry]);
    try {
      const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
      await accueil(S, "08:00", "18:00", ["12:05", "14:00"]);
      // Diallo, lui, n'a pas de pause : la salle entière est donc suspendue.
      assert.equal(await minuit(), 0);
      await c.query("delete from salle_nuits");
      await c.query("delete from salle_presences where medecin_id = $1", [g.diallo]);
      assert.equal(await minuit(), 1);
      assert.equal(await statut(r), "absent");
    } finally {
      await c.query("delete from horaires_types where medecin_id = $1 and heure_debut = '14:00'", [g.barry]);
      await c.query("update horaires_types set heure_fin = '18:00' where medecin_id = $1", [g.barry]);
    }
  });

  test("la coupure d'un accueil suspend toute la salle ; un médecin jamais connecté ne suspend que lui", async () => {
    const [b, s] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.sylla, "10:00", g.patients[1])];
    await accueil();
    await minuit();
    assert.deepEqual([await statut(b), await statut(s)], ["absent", "confirme"]);
    await c.query("delete from salle_nuits; update rendez_vous set statut = 'confirme'");
    await accueil(g.sylla, "08:00", "12:00");
    await minuit();
    assert.equal(await statut(b), "confirme");
  });

  test("deux appareils au même instant : un signal en retard ne casse pas la lecture de la journée", async () => {
    await regler(c, a("10:00")); await rpc(c, S, "salle_presence");
    await regler(c, a("09:59")); await rpc(c, S, "salle_presence");
    await regler(c, a("10:01"));
    assert.ok((await rpc(c, S, "salle_journee")).fin);
    assert.equal((await c.query("select count(*)::int n from salle_presences where fin < debut")).rows[0].n, 0);
  });

  test("le téléphone du médecin ne remplace pas son accueil", async () => {
    await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await accueil(g.barry);
    assert.equal((await c.query("select count(*)::int n from salle_presences")).rows[0].n, 0);
    await accueil(g.sylla, "08:00", "09:00"); // sans assistante : il est son propre accueil
    assert.deepEqual((await c.query("select medecin_id m from salle_presences")).rows, [{ m: g.sylla }]);
    await refus(rpc(c, null, "salle_presence"), "42501");
  });

  // Déclaré absent sans heure de retour : absent toute la journée.
  test("médecin absent ce jour-là : ses patients n'ont pas manqué leur rendez-vous", async () => {
    const [matin, soir] = [await poserRdv(c, g.barry, "09:00", g.patients[0]), await poserRdv(c, g.barry, "15:00", g.patients[1])];
    await accueil(S, "08:00", "14:00");
    await rpc(c, S, "salle_declarer_absent", { p_action: id(), p_medecin: g.barry });
    await accueil(S, "14:05", "18:00");
    await minuit();
    assert.deepEqual([await statut(matin), await statut(soir)], ["confirme", "confirme"]);
    assert.equal((await rpc(c, S, "salle_journee")).fin.veille.length, 2);
  });

  test("salle fermée, ou ouverte depuis : les anciens rendez-vous ne bougent pas et ne sont pas rappelés", async () => {
    const [r, vieux] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "10:00", g.patients[1], { date: "2027-03-08" })];
    await accueil();
    await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: false }, p_etablissement: g.etab });
    assert.equal(await minuit(), 0);
    await regler(c, a("07:00", LENDEMAIN));
    await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
    assert.equal(await minuit("07:01"), 0);
    assert.deepEqual([await statut(r), await statut(vieux)], ["confirme", "confirme"]);
    assert.deepEqual((await rpc(c, S, "salle_journee")).fin.veille, []);
    await c.query("update salles_attente set ouverte_le = $1", [a("07:00")]);
  });

  test("tâche en panne deux nuits : tout est rattrapé, une journée à la fois", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await accueil();
    assert.equal(await minuit("09:00", "2027-03-12"), 1);
    assert.equal(await statut(r), "absent");
    // Déjà 9 h : le message part tout de suite.
    await c.query("select vider_envois_salle()");
    assert.equal((await c.query("select count(*)::int n from notifications where type = 'rdv_absent'")).rows[0].n, 1);
  });
});

describe("au retour du réseau, après minuit", () => {
  test("coupure signalée hors connexion : les « Non honoré » de la nuit sont repris", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "11:00", g.patients[1])];
    await accueil();
    await minuit();
    await regler(c, a("07:00", LENDEMAIN));
    // Le second a été revu à la main depuis : on n'y touche pas.
    await geste("salle_corriger", r2); await finir(r2, "honore");
    await signaler(true, { p_clic: a("17:50"), p_hors_ligne: true });
    assert.deepEqual([await statut(r1), await statut(r2)], ["confirme", "honore"]);
    await regler(c, a("08:00", LENDEMAIN)); await c.query("select vider_envois_salle()");
    assert.equal((await c.query("select count(*)::int n from notifications where type = 'rdv_absent'")).rows[0].n, 0);
    assert.equal((await rpc(c, S, "salle_journee")).fin.veille[0].coupure, true);
    assert.equal(await minuit("08:01"), 0);
  });

  test("arrivée retrouvée : conflit montré le lendemain, patient pas prévenu avant la décision", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await accueil();
    await minuit();
    await regler(c, a("07:30", LENDEMAIN));
    assert.equal((await geste("salle_arriver", r, { p_clic: a("17:50"), p_hors_ligne: true })).issue, "conflit");
    const [p] = (await rpc(c, S, "salle_journee")).fin.veille;
    assert.deepEqual(p.conflit, { actuel: "absent", propose: "present" });
    await regler(c, a("08:05", LENDEMAIN)); await c.query("select vider_envois_salle()");
    assert.equal((await c.query("select count(*)::int n from notifications where type = 'rdv_absent'")).rows[0].n, 0);
    await rpc(c, S, "salle_trancher", { p_action: id(), p_rdv: r, p_statut: "present" });
    assert.deepEqual((await rpc(c, S, "salle_journee")).fin.veille.map((x) => [x.statut, x.conflit]), [["present", null]]);
    await finir(r, "honore");
    assert.deepEqual((await rpc(c, S, "salle_journee")).fin.veille, []);
  });

  test("clôture faite hors connexion : l'état le plus avancé gagne, deux fins se départagent", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "11:00", g.patients[1])];
    await regler(c, a("17:00"));
    await geste("salle_arriver", r1); await geste("salle_arriver", r2); await geste("salle_marquer_parti", r2);
    assert.equal((await finir(r1, "absent", { p_clic: a("16:00"), p_hors_ligne: true })).issue, "ignore");
    assert.equal((await finir(r2, "honore", { p_clic: a("16:00"), p_hors_ligne: true })).issue, "conflit");
    assert.deepEqual([await statut(r1), await statut(r2)], ["present", "parti"]);
  });
});

describe("conservation", () => {
  test("éteinte au départ ; allumée, le journal perd patient et auteur, et garde heures et statuts", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await regler(c, a("10:00"));
    await geste("salle_arriver", r);
    const { rows: [avant] } = await c.query("select * from salle_journal");
    await c.query("insert into messages_envoyes (titulaire_id, destinataire, motif, envoye_le) values ($1, '+224600000001', 'salle_attente', $2), ($1, '+224600000002', 'rappel', $2)", [g.barry, a("10:00")]);
    const passer = async () => (await c.query("select salle_anonymiser() n")).rows[0].n;
    await regler(c, "2029-01-01T00:00:00Z");
    assert.equal(await passer(), 0);
    await c.query("update salle_conservation set journal_mois = 12, sms_mois = 3");
    try {
      await regler(c, "2027-04-01T00:00:00Z");
      assert.equal(await passer(), 0);
      await regler(c, "2028-03-11T00:00:00Z");
      assert.equal(await passer(), 2);
      assert.equal(await passer(), 0);
      const { rows: [j] } = await c.query("select * from salle_journal");
      assert.deepEqual([j.auteur_id, j.rdv_ids, j.resultat, j.type], [null, [], {}, "arriver"]);
      assert.notEqual(j.action_id, avant.action_id);
      assert.equal(j.nouveau[0].statut, "present");
      const texte = JSON.stringify(j);
      for (const secret of [r, g.patients[0], S, avant.action_id]) assert.ok(!texte.includes(secret));
      const { rows: sms } = await c.query("select destinataire d from messages_envoyes order by 1");
      assert.deepEqual(sms.map((x) => x.d), ["", "+224600000002"]); // seulement ceux de la salle
    } finally { await c.query("update salle_conservation set journal_mois = null, sms_mois = null; delete from messages_envoyes"); }
  });
});

test("retour en arrière : l'écran retrouve la journée de la 0118, et la nuit ne fait plus rien", async () => {
  await c.query(readFileSync("supabase/retour-arriere/salle-attente-fin-de-journee.sql", "utf8"));
  assert.equal((await c.query("select count(*)::int n from pg_proc where proname in ('salle_passer_minuit', 'salle_finir', 'salle_presence')")).rows[0].n, 0);
  const j = await c.query("select pg_get_functiondef('salle_journee(date)'::regprocedure) d");
  assert.ok(!j.rows[0].d.includes("salle_fin_de_journee"));
  // La migration se rejoue après un retour en arrière.
  await c.query(readFileSync("supabase/migrations/0119_salle_attente_fin_de_journee.sql", "utf8"));
});
