/*
 * Les règles et les droits de la salle d'attente, sur la base PostgreSQL
 * jetable (jamais celle du site).
 *
 *   node --test scripts/base-locale/salle-attente.test.mjs
 */
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { arreter, connecter, reconstruire } from "./base.mjs";
import { poserHorloge, regler } from "./horloge.mjs";
import { a, droits, en, id, JOUR, lire, peupler, poserRdv, rpc } from "./jeu-essai.mjs";

let c, g, S; // connexion, personnes, assistante
const geste = (nom, rdv, plus = {}, qui = S) => rpc(c, qui, nom, { p_action: id(), p_rdv: rdv, ...plus });
const refus = (promesse, motif) => assert.rejects(promesse, (e) => {
  if (motif instanceof RegExp) assert.match(e.message, motif);
  else assert.equal(e.code, motif, e.message);
  return true;
});
const heure = (d) => d?.toISOString().slice(11, 16) ?? null;
const present = async (rdv, clic) => (await geste("salle_arriver", rdv, clic ? { p_clic: a(clic), p_hors_ligne: true } : {})).rdvs[0];

before(async () => {
  c = await reconstruire();
  await poserHorloge(c, a("10:00"));
  g = await peupler(c);
  S = g.assistante;
  await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
  const { rows: [{ email }] } = await c.query("select email from utilisateurs where id = $1", [S]);
  await rpc(c, g.diallo, "inviter_assistante", { p_email: email, p_permissions: droits() });
  await rpc(c, S, "repondre_invitation_medecin", { p_medecin: g.diallo, p_accepter: true });
});
after(async () => { await c?.end(); arreter(); });
beforeEach(async () => {
  await c.query("delete from rendez_vous; delete from salle_journal; delete from absences; delete from notifications; delete from emails_en_attente");
  await regler(c, a("10:00"));
});

describe("arrivée et tickets", () => {
  test("« Présent » note l'heure et donne un ticket, unique pour toute la salle", async () => {
    const r1 = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const r2 = await poserRdv(c, g.diallo, "10:00", g.patients[1]);
    assert.equal((await present(r1)).ticket, "01");
    assert.equal((await present(r2)).ticket, "02");
    const l = await lire(c, r1);
    assert.equal(l.statut, "present");
    assert.equal(heure(l.arrive_a), "10:00");
  });

  test("une demande pas encore confirmée est acceptée à l'arrivée", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0], { statut: "en_attente" });
    assert.equal((await present(r)).statut, "present");
    assert.equal((await geste("salle_annuler_arrivee", r)).rdvs[0].statut, "en_attente");
  });

  test("ni pour demain, ni avec une heure future", async () => {
    await refus(geste("salle_arriver", await poserRdv(c, g.barry, "10:00", g.patients[0], { date: "2027-03-11" })), /pas pour ce jour/);
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await present(r);
    await refus(geste("salle_modifier_arrivee", r, { p_arrivee: a("10:20") }), /futur/);
    await regler(c, a("10:30"));
    assert.equal(heure(new Date((await geste("salle_modifier_arrivee", r, { p_arrivee: a("10:20") })).rdvs[0].arrive_a)), "10:20");
  });

  test("sans rendez-vous : ticket, pas de créneau pris, arrivée annulée = rendez-vous annulé", async () => {
    await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const x = await rpc(c, S, "salle_sans_rendez_vous", { p_action: id(), p_rdv: id(), p_medecin: g.barry, p_prenom: "Alpha", p_nom: "Diaby" });
    assert.equal(x.rdvs[0].statut, "present");
    assert.equal(x.rdvs[0].occupe_creneau, false);
    assert.equal((await geste("salle_annuler_arrivee", x.rdvs[0].id)).rdvs[0].statut, "annule");
  });
});

describe("appel et consultation", () => {
  test("présent, appelé, en consultation, honoré, avec les heures", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await refus(geste("salle_appeler", r), /présent peut être appelé/);
    await present(r);
    await refus(geste("salle_faire_entrer", r), /Appelez le patient/);
    await regler(c, a("10:05")); await geste("salle_appeler", r);
    await regler(c, a("10:07")); await geste("salle_faire_entrer", r);
    await regler(c, a("10:30")); await geste("salle_terminer", r);
    const l = await lire(c, r);
    assert.deepEqual([l.statut, heure(l.arrive_a), heure(l.appele_a), heure(l.entre_a), heure(l.termine_a)],
      ["honore", "10:00", "10:05", "10:07", "10:30"]);
  });

  test("un médecin n'a qu'un appel : le nouveau remplace l'ancien, qui reprend sa place", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "10:30", g.patients[1])];
    await present(r1); await present(r2);
    await geste("salle_appeler", r1);
    const x = await geste("salle_appeler", r2);
    assert.equal(x.remplace, r1);
    assert.deepEqual([(await lire(c, r1)).statut, (await lire(c, r2)).statut], ["present", "appele"]);
  });

  test("deux médecins appellent en même temps", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.diallo, "10:00", g.patients[1])];
    for (const r of [r1, r2]) { await present(r); await geste("salle_appeler", r); }
    assert.deepEqual([(await lire(c, r1)).statut, (await lire(c, r2)).statut], ["appele", "appele"]);
  });

  test("faire entrer le suivant termine la consultation en cours", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "10:30", g.patients[1])];
    for (const r of [r1, r2]) { await present(r); await geste("salle_appeler", r); await geste("salle_faire_entrer", r); }
    assert.deepEqual([(await lire(c, r1)).statut, (await lire(c, r2)).statut], ["honore", "en_consultation"]);
  });

  test("la base elle-même refuse deux appels et deux consultations", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "10:30", g.patients[1])];
    for (const s of ["appele", "en_consultation"]) {
      await c.query("update rendez_vous set statut = $2 where id = $1", [r1, s]);
      await refus(c.query("update rendez_vous set statut = $2 where id = $1", [r2, s]), "23505");
    }
  });

  test("« Ne répond pas » : fin de file ; après 3 appels, choix proposé, rien d'automatique", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await present(r);
    for (const attendu of [false, false, true]) {
      await geste("salle_appeler", r);
      if (!attendu) await refus(geste("salle_marquer_parti", r), /trois fois/);
      assert.equal((await geste("salle_ne_repond_pas", r)).proposer_parti, attendu);
      const l = await lire(c, r);
      assert.equal(l.statut, "present");
      assert.ok(l.renvoye_fin_a);
    }
    assert.equal((await geste("salle_marquer_parti", r)).rdvs[0].statut, "parti");
  });

  test("assistante et médecin cliquent « Terminée » : une seule fin", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await present(r); await geste("salle_appeler", r);
    const v = (await geste("salle_faire_entrer", r)).rdvs[0].version;
    const c2 = await connecter();
    const [x, y] = await Promise.all([
      geste("salle_terminer", r, { p_version: v }),
      rpc(c2, g.barry, "salle_terminer", { p_action: id(), p_rdv: r, p_version: v }),
    ]);
    await c2.end();
    assert.deepEqual([x.issue, y.issue].sort(), ["applique", "deja"]);
  });

  test("un écran en retard est refusé, avec le code de conflit", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const v = (await present(r)).version;
    await geste("salle_appeler", r);
    await refus(geste("salle_ne_repond_pas", r, { p_version: v }), "PT409");
  });
});

describe("statuts finaux", () => {
  test("« Parti » exige une arrivée", async () => {
    const r = await poserRdv(c, g.barry, "09:00", g.patients[0]);
    await refus(geste("salle_marquer_parti", r), /patient présent/);
  });

  test("« Non honoré » attend 15 min, et jamais pour un patient arrivé", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await regler(c, a("10:14"));
    await refus(geste("salle_marquer_non_honore", r), /15 minutes/);
    await regler(c, a("10:15"));
    assert.equal((await geste("salle_marquer_non_honore", r)).rdvs[0].statut, "absent");
    const r2 = await poserRdv(c, g.barry, "09:00", g.patients[1]);
    await present(r2);
    await refus(geste("salle_marquer_non_honore", r2), /Parti/);
  });

  test("« Corriger » : présent s'il était arrivé, sinon attendu ; un annulé ne se reprend pas", async () => {
    const r1 = await poserRdv(c, g.barry, "09:00", g.patients[0]);
    await geste("salle_marquer_non_honore", r1);
    assert.equal((await geste("salle_corriger", r1)).rdvs[0].statut, "confirme");
    const r2 = await poserRdv(c, g.barry, "09:30", g.patients[1]);
    await present(r2); await geste("salle_marquer_parti", r2);
    assert.equal((await geste("salle_corriger", r2)).rdvs[0].statut, "present");
    await refus(geste("salle_annuler", r1, { p_motif: "  " }), /motif/);
    await geste("salle_annuler", r1, { p_motif: "Patient décommandé" });
    await refus(geste("salle_corriger", r1), /ne se reprend pas/);
  });

  test("placer à la main ne change pas l'heure ; « Rétablir » remet l'ordre", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await present(r);
    const x = (await geste("salle_placer", r, { p_position: 2.5 })).rdvs[0];
    assert.deepEqual([x.position_manuelle, x.heure], [2.5, "10:00"]);
    await rpc(c, S, "salle_retablir_ordre", { p_action: id(), p_medecin: g.barry });
    assert.equal((await lire(c, r)).position_manuelle, null);
  });
});

describe("créneaux", () => {
  const reserver = (cx, qui, h, med = g.barry) => en(cx, qui,
    `insert into rendez_vous (medecin_id, date, heure, reserve_par, reserve_par_role, patient_id, statut, source)
     values ($1, $2, $3, $4, 'patient', $4, 'en_attente', 'en_ligne') returning id`, [med, JOUR, h, qui]);

  test("deux patients réservent le même créneau à la même seconde : un seul l'obtient", async () => {
    const autres = await Promise.all([1, 2, 3, 4].map(connecter));
    for (let tour = 0; tour < 10; tour++) {
      const h = `${11 + Math.floor(tour / 2)}:${tour % 2 ? "30" : "00"}`;
      const r = await Promise.allSettled(autres.map((cx, i) => reserver(cx, g.patients[i], h)));
      const refuses = r.filter((x) => x.status === "rejected");
      assert.equal(refuses.length, 3);
      for (const x of refuses) assert.ok(["23505", "23514"].includes(x.reason.code), x.reason.message);
    }
    await Promise.all(autres.map((cx) => cx.end()));
  });

  test("aucun chevauchement, même hors de la grille", async () => {
    await poserRdv(c, g.barry, "11:00", g.patients[0]);
    await c.query("alter table rendez_vous disable trigger rdv_creneau_ouvert");
    try {
      await refus(poserRdv(c, g.barry, "11:15", g.patients[1]), "23P01");
      await refus(poserRdv(c, g.barry, "11:00", g.patients[1]), "23505");
      await poserRdv(c, g.diallo, "11:00", g.patients[1]);
      await poserRdv(c, g.barry, "11:30", g.patients[2]);
    } finally { await c.query("alter table rendez_vous enable trigger rdv_creneau_ouvert"); }
  });

  test("un patient ne peut ni libérer son créneau, ni se donner un ticket, ni s'appeler lui-même", async () => {
    const [{ id: r }] = await reserver(c, g.patients[0], "15:00");
    await en(c, g.patients[0], "update rendez_vous set occupe_creneau = false, ticket = '01', sans_rendez_vous = true where id = $1", [r]);
    const l = await lire(c, r);
    assert.deepEqual([l.occupe_creneau, l.ticket, l.sans_rendez_vous], [true, null, false]);
    for (const s of ["present", "appele", "en_consultation", "parti", "honore"]) {
      await refus(en(c, g.patients[0], "update rendez_vous set statut = $2 where id = $1", [r, s]), "42501");
    }
    const [{ occupe_creneau }] = await en(c, g.patients[1],
      `insert into rendez_vous (medecin_id, date, heure, reserve_par, reserve_par_role, patient_id, statut, source, occupe_creneau)
       values ($1, $2, '15:30', $3, 'patient', $3, 'en_attente', 'en_ligne', false) returning occupe_creneau`, [g.barry, JOUR, g.patients[1]]);
    assert.equal(occupe_creneau, true);
  });

  test("un patient sans créneau ne ferme pas l'heure en ligne", async () => {
    await regler(c, a("11:00"));
    await rpc(c, S, "salle_sans_rendez_vous", { p_action: id(), p_rdv: id(), p_medecin: g.barry, p_prenom: "Alpha", p_nom: "Diaby" });
    const rows = await en(c, null, "select heure from heures_indisponibles($1, $2, $2)", [g.barry, JOUR]);
    assert.equal(rows.length, 0);
  });

  test("décaler garde « Attendu » et l'heure d'origine ; reporter change de jour ; heure prise refusée", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    await poserRdv(c, g.barry, "12:00", g.patients[1]);
    await refus(geste("salle_deplacer", r, { p_date: JOUR, p_heure: "12:00" }), "PT409");
    const x = (await geste("salle_deplacer", r, { p_date: JOUR, p_heure: "14:00" })).rdvs[0];
    assert.deepEqual([x.statut, x.heure, x.heure_initiale], ["confirme", "14:00", "11:00"]);
    const y = (await geste("salle_deplacer", r, { p_date: "2027-03-11", p_heure: "09:00" })).rdvs[0];
    assert.deepEqual([y.date, y.heure_initiale], ["2027-03-11", null]);
    const { rows } = await c.query("select type from salle_journal where $1 = any (rdv_ids) order by recu_a", [r]);
    assert.deepEqual(rows.map((l) => l.type).sort(), ["decaler", "reporter"]);
  });
});

describe("transfert et absence", () => {
  test("heure libre : le patient garde son heure, son ticket et son arrivée", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const avant = await present(r);
    const x = (await geste("salle_transferer", r, { p_vers: g.diallo })).rdvs[0];
    assert.deepEqual([x.medecin_id, x.heure, x.occupe_creneau, x.ticket, x.arrive_a, x.medecin_origine_id],
      [g.diallo, "10:00", true, avant.ticket, avant.arrive_a, g.barry]);
  });

  test("heure prise, patient présent : il passe après, sans créneau ni doublon", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await poserRdv(c, g.diallo, "10:00", g.patients[1]);
    await present(r);
    assert.equal((await geste("salle_transferer", r, { p_vers: g.diallo })).rdvs[0].occupe_creneau, false);
  });

  test("heure prise, patient pas encore arrivé : créneau libre obligatoire", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    await poserRdv(c, g.diallo, "11:00", g.patients[1]);
    await refus(geste("salle_transferer", r, { p_vers: g.diallo }), /créneau libre/);
    const x = (await geste("salle_transferer", r, { p_vers: g.diallo, p_heure: "11:30" })).rdvs[0];
    assert.deepEqual([x.heure, x.heure_initiale, x.occupe_creneau], ["11:30", "11:00", true]);
  });

  test("pas vers un médecin non confié, ni absent, ni pour un patient déjà appelé", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    await refus(geste("salle_transferer", r, { p_vers: g.sylla }), "42501");
    await rpc(c, S, "salle_declarer_absent", { p_action: id(), p_medecin: g.diallo });
    await refus(geste("salle_transferer", r, { p_vers: g.diallo }), /absent/);
    await rpc(c, S, "salle_declarer_retour", { p_action: id(), p_medecin: g.diallo });
    const r2 = await poserRdv(c, g.barry, "10:00", g.patients[1]);
    await present(r2); await geste("salle_appeler", r2);
    await refus(geste("salle_transferer", r2, { p_vers: g.diallo }), /ne peut plus être transféré/);
  });

  test("l'ancien médecin garde le dossier et ses notes ; le nouveau y accède sans ces notes", async () => {
    const [p] = g.patients;
    const r = await poserRdv(c, g.barry, "10:00", p);
    await c.query("insert into infos_medicales (patient_id, allergies) values ($1, '{Pénicilline}') on conflict do nothing", [p]);
    const dossier = (qui) => en(c, qui, "select 1 from infos_medicales where patient_id = $1", [p]);
    const nom = (qui) => en(c, qui, "select 1 from utilisateurs where id = $1", [p]);
    const notes = (qui) => en(c, qui, "select id from notes_consultation where patient_id = $1", [p]);
    const liste = (qui) => en(c, qui, "select cle from patients_du_medecin() where cle = $1", [`c-${p}`]);
    assert.equal((await dossier(g.diallo)).length, 0);
    const note = await rpc(c, g.barry, "enregistrer_note", { p_patient_id: p, p_rendez_vous_id: r, p_motif: "Suivi", p_examen: "x" });

    await present(r);
    await geste("salle_transferer", r, { p_vers: g.diallo });
    for (const q of [dossier, nom, liste]) {
      assert.equal((await q(g.barry)).length, 1, `${q} ancien`);
      assert.equal((await q(g.diallo)).length, 1, `${q} nouveau`);
      assert.equal((await q(g.sylla)).length, 0, `${q} tiers`);
    }
    assert.equal((await notes(g.barry)).length, 1);
    assert.equal((await notes(g.diallo)).length, 0);
    // Il peut encore compléter sa note, et en écrire une autre plus tard.
    await rpc(c, g.barry, "enregistrer_note", { p_note_id: note, p_patient_id: p, p_rendez_vous_id: r, p_motif: "Suivi complété" });
    await rpc(c, g.barry, "enregistrer_note", { p_patient_id: p, p_motif: "Retour" });
    // L'assistante, jamais.
    assert.equal((await dossier(S)).length, 0);
    assert.equal((await notes(S)).length, 0);
  });

  test("fiche sans compte : reste à l'ancien médecin et s'ouvre au nouveau, jusqu'à l'annulation", async () => {
    const f = id();
    await c.query("insert into patients_sans_compte (id, medecin_id, nom, prenom) values ($1, $2, 'Diaby', 'Alpha')", [f, g.barry]);
    const r = await poserRdv(c, g.barry, "10:00", f, { colonne: "patient_sans_compte_id" });
    const voit = async (qui) => (await en(c, qui, "select 1 from patients_sans_compte where id = $1", [f])).length;
    const action = id();
    await rpc(c, S, "salle_transferer", { p_action: action, p_rdv: r, p_vers: g.diallo });
    assert.deepEqual([await voit(g.barry), await voit(g.diallo), await voit(g.sylla)], [1, 1, 0]);
    await rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action });
    assert.deepEqual([await voit(g.barry), await voit(g.diallo)], [1, 0]);
    assert.equal((await lire(c, r)).medecin_id, g.barry);
  });

  test("médecin absent : tout est réparti en une fois, créneaux fermés, puis tout s'annule", async () => {
    const r1 = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const r2 = await poserRdv(c, g.barry, "11:00", g.patients[1]);
    const r3 = await poserRdv(c, g.barry, "11:30", g.patients[2]);
    await present(r1);
    const action = id();
    await rpc(c, S, "salle_declarer_absent", { p_action: action, p_medecin: g.barry, p_repartition: [
      { rdv: r1, vers: g.diallo }, { rdv: r2, vers: g.diallo }, { rdv: r3, date: "2027-03-11", heure: "09:00" }] });
    assert.deepEqual([(await lire(c, r1)).medecin_id, (await lire(c, r2)).medecin_id], [g.diallo, g.diallo]);
    const ouvert = async () => (await en(c, null, "select creneau_ouvert_medecin($1, $2, '15:00') o", [g.barry, JOUR]))[0].o;
    assert.equal(await ouvert(), false);
    await rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action });
    for (const r of [r1, r2, r3]) assert.equal((await lire(c, r)).medecin_id, g.barry);
    assert.equal((await c.query("select date::text d from rendez_vous where id = $1", [r3])).rows[0].d, JOUR);
    assert.equal(await ouvert(), true);
  });

  test("tout ou rien : un seul créneau pris annule toute la répartition", async () => {
    const r1 = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    const r2 = await poserRdv(c, g.barry, "12:00", g.patients[1]);
    await poserRdv(c, g.diallo, "12:00", g.patients[2]);
    await refus(rpc(c, S, "salle_declarer_absent", { p_action: id(), p_medecin: g.barry,
      p_repartition: [{ rdv: r1, vers: g.diallo }, { rdv: r2, vers: g.diallo }] }), "PT409");
    assert.equal((await lire(c, r1)).medecin_id, g.barry);
    assert.equal((await c.query("select count(*)::int n from absences")).rows[0].n, 0);
  });
});

describe("organiser la journée", () => {
  const service = async (sql, params) => (await c.query(sql, params)).rows;
  const fiche = async (telephone) => {
    const f = id();
    await c.query("insert into patients_sans_compte (id, medecin_id, nom, prenom, telephone) values ($1, $2, 'Diaby', 'Alpha', $3)", [f, g.barry, telephone]);
    return { f, r: await poserRdv(c, g.barry, "11:00", f, { colonne: "patient_sans_compte_id" }) };
  };
  const dus = () => c.query("update salle_envois set programme_pour = programme_pour - interval '16 seconds'");
  const contact = async (r) => (await rpc(c, S, "salle_journee")).rdvs.find((x) => x.id === r)?.contact;

  test("les créneaux libres de chaque confrère confié, et rien pour une personne extérieure", async () => {
    await poserRdv(c, g.diallo, "11:00", g.patients[0]);
    await present(await poserRdv(c, g.diallo, "09:00", g.patients[1]));
    const l = await rpc(c, S, "salle_destinations", { p_medecin: g.barry });
    assert.deepEqual(l.map((x) => x.id), [g.barry, g.diallo]); // Sylla n'est pas confié à cette assistante
    const diallo = l[1];
    assert.deepEqual([diallo.libres.includes("11:00"), diallo.libres.includes("11:30"), diallo.en_attente, diallo.absent], [false, true, 1, false]);
    assert.ok(!JSON.stringify(l).includes("Mamadou"));
    // Le médecin lui-même voit tous ses confrères de la salle.
    assert.deepEqual((await rpc(c, g.barry, "salle_destinations", { p_medecin: g.barry })).map((x) => x.id).sort(), [g.barry, g.diallo, g.sylla].sort());
    for (const qui of [g.autreAssistante, g.diallo, g.gestionnaire, g.patients[0], null]) {
      await refus(rpc(c, qui, "salle_destinations", { p_medecin: g.barry }), "42501");
    }
    await rpc(c, S, "salle_declarer_absent", { p_action: id(), p_medecin: g.diallo });
    const apres = (await rpc(c, S, "salle_destinations", { p_medecin: g.barry }))[1];
    assert.deepEqual([apres.absent, apres.libres], [true, []]);
  });

  test("patient sans compte : pas de SMS sans accord noté, et l'accord se retire", async () => {
    const { f, r } = await fiche("+224620000001");
    assert.equal(await contact(r), "accord");
    for (const qui of [g.autreAssistante, g.patients[0], null]) await refus(rpc(c, qui, "salle_accord_sms", { p_rdv: r, p_accord: true }), "42501");
    await geste("salle_transferer", r, { p_vers: g.diallo });
    await dus();
    await service("select vider_envois_salle()");
    let [lot] = await service("select * from reserver_sms_salle()");
    assert.deepEqual([lot.canal, lot.motif], [null, "Accord du patient non noté"]);

    await rpc(c, S, "salle_accord_sms", { p_rdv: r, p_accord: true });
    assert.equal(await contact(r), "sms");
    const [trace] = await service("select accord_sms_par, accord_sms_le from patients_sans_compte where id = $1", [f]);
    assert.ok(trace.accord_sms_par === S && trace.accord_sms_le);
    await geste("salle_deplacer", r, { p_date: JOUR, p_heure: "12:00" });
    await dus();
    await service("select vider_envois_salle()");
    [lot] = await service("select *, heure_rdv::text h from reserver_sms_salle()");
    assert.deepEqual([lot.canal, lot.telephone, lot.type, lot.h, lot.medecin], ["sms", "+224620000001", "deplace", "12:00:00", "Dr Docteur Diallo"]);
    // Réservé : un second passage simultané ne l'envoie pas une seconde fois.
    assert.equal((await service("select * from reserver_sms_salle()")).length, 0);
    await service("select marquer_sms_salle($1, 'simule')", [lot.id]);
    const vu = (await rpc(c, S, "salle_journee")).rdvs[0];
    assert.deepEqual([vu.message.type, vu.message.etat, vu.message.sms], ["deplace", "envoye", "simule"]);
    assert.ok(!JSON.stringify(vu).includes("620000001"));
    await rpc(c, S, "salle_accord_sms", { p_rdv: r, p_accord: false });
    assert.equal(await contact(r), "accord");
    const { r: sans } = await fiche(null);
    assert.equal(await contact(sans), "aucun");
  });

  test("SMS : le choix du patient qui a un compte est suivi ; aucun pour qui est dans la salle", async () => {
    const [p] = g.patients;
    const r = await poserRdv(c, g.barry, "11:00", p);
    assert.equal(await contact(r), "compte");
    await refus(rpc(c, S, "salle_accord_sms", { p_rdv: r, p_accord: true }), /choisit lui-même/);
    await c.query("update utilisateurs set telephone = '+224620000002' where id = $1", [p]);
    await c.query("update patients set pref_rappels_whatsapp = false, pref_rappels_sms = false where id = $1", [p]);
    await geste("salle_transferer", r, { p_vers: g.diallo });
    await dus();
    await service("select vider_envois_salle()");
    const [lot] = await service("select * from reserver_sms_salle()");
    assert.deepEqual([lot.canal, /consenti/.test(lot.motif)], [null, true]);

    const r2 = await poserRdv(c, g.barry, "10:00", g.patients[1]);
    await present(r2);
    await geste("salle_transferer", r2, { p_vers: g.diallo });
    await dus();
    await service("select vider_envois_salle()");
    assert.equal((await service("select * from reserver_sms_salle()")).length, 0);
    assert.equal((await service("select sms_etat from salle_envois where rendez_vous_id = $1", [r2]))[0].sms_etat, null);
  });

  test("SMS : trois essais au plus, et rien si le geste est annulé à temps", async () => {
    const { r } = await fiche("+224620000001");
    await rpc(c, S, "salle_accord_sms", { p_rdv: r, p_accord: true });
    const action = id();
    await rpc(c, S, "salle_transferer", { p_action: action, p_rdv: r, p_vers: g.diallo });
    await rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action });
    await dus();
    await service("select vider_envois_salle()");
    assert.equal((await service("select * from reserver_sms_salle()")).length, 0);

    await geste("salle_transferer", r, { p_vers: g.diallo });
    await dus();
    await service("select vider_envois_salle()");
    for (const attendu of ["a_envoyer", "a_envoyer", "echec"]) {
      const [lot] = await service("select * from reserver_sms_salle()");
      await service("select marquer_sms_salle($1, 'reessayer', 'panne')", [lot.id]);
      assert.equal((await service("select sms_etat from salle_envois where id = $1", [lot.id]))[0].sms_etat, attendu);
    }
    assert.equal((await service("select * from reserver_sms_salle()")).length, 0);
  });

  test("reporté : quitte la liste du jour, et l'accueil sait encore où il est parti", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    const action = id();
    await rpc(c, S, "salle_deplacer", { p_action: action, p_rdv: r, p_date: "2027-03-11", p_heure: "09:30" });
    let j = await rpc(c, S, "salle_journee");
    assert.equal(j.rdvs.length, 0);
    assert.deepEqual(j.reportes.map((x) => [x.id, x.heure, x.vers_date, x.vers_heure, x.nom]), [[r, "11:00", "2027-03-11", "09:30", "Bah"]]);
    assert.equal((await rpc(c, g.autreAssistante, "salle_journee")).reportes.length, 0);
    await rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action });
    j = await rpc(c, S, "salle_journee");
    assert.deepEqual([j.rdvs.length, j.reportes.length], [1, 0]);
  });

  test("répartir une seconde fois, puis annuler : la première absence reste", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    await rpc(c, S, "salle_declarer_absent", { p_action: id(), p_medecin: g.barry, p_retour: "15:00" });
    const etat = async () => { const m = (await rpc(c, S, "salle_journee")).medecins.find((x) => x.id === g.barry); return [m.absent, m.absence_salle, m.retour]; };
    assert.deepEqual(await etat(), [true, true, "15:00"]);
    const action = id();
    await rpc(c, S, "salle_declarer_absent", { p_action: action, p_medecin: g.barry, p_repartition: [{ rdv: r, vers: g.diallo }] });
    assert.deepEqual(await etat(), [true, true, null]);
    await rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action });
    assert.deepEqual(await etat(), [true, true, "15:00"]);
    assert.equal((await lire(c, r)).medecin_id, g.barry);
    // Transféré seul, puis annulé : il revient chez son médecin, pourtant absent.
    const seul = id();
    await rpc(c, S, "salle_transferer", { p_action: seul, p_rdv: r, p_vers: g.diallo });
    await rpc(c, S, "salle_defaire", { p_action: id(), p_cible: seul });
    assert.deepEqual([(await lire(c, r)).medecin_id, (await lire(c, r)).occupe_creneau], [g.barry, true]);
    // Un congé posé par le médecin n'est pas une absence déclarée ici.
    await c.query("delete from absences");
    await c.query("insert into absences (medecin_id, motif, date_debut, date_fin) values ($1, 'Congé', $2, $2)", [g.barry, JOUR]);
    assert.deepEqual(await etat(), [true, false, null]);
  });

  test("rendez-vous d'un proche : le titulaire du compte est prévenu du transfert", async () => {
    const [p] = g.patients;
    const { rows: [{ id: enfant }] } = await c.query("insert into proches (patient_id, nom, prenom, lien) values ($1, 'Bah', 'Awa', 'enfant') returning id", [p]);
    const r = await poserRdv(c, g.barry, "11:00", enfant, { colonne: "proche_id" });
    await geste("salle_transferer", r, { p_vers: g.diallo });
    await dus();
    await service("select vider_envois_salle()");
    assert.equal((await service("select 1 from notifications where destinataire_id = $1 and titre = 'Votre rendez-vous change de médecin'", [p])).length, 1);
  });

  test("annuler ne reprend jamais un créneau réservé entre-temps", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    const action = id();
    await rpc(c, S, "salle_transferer", { p_action: action, p_rdv: r, p_vers: g.diallo });
    await poserRdv(c, g.barry, "11:00", g.patients[1]);
    await refus(rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action }), /vient d'être réservé/);
    assert.equal((await lire(c, r)).medecin_id, g.diallo);
  });

  test("ces fonctions sont fermées aux comptes et aux visiteurs", async () => {
    for (const qui of [S, g.barry, null]) {
      for (const sql of ["select * from reserver_sms_salle()", "select marquer_sms_salle(gen_random_uuid(), 'envoye')"]) await refus(en(c, qui, sql), "42501");
    }
  });
});

describe("messages différés", () => {
  const recus = async () => (await c.query("select titre from notifications where destinataire_id = any ($1) and type <> 'rdv_reserve'", [g.patients])).rows.map((x) => x.titre);
  test("rien avant 15 secondes, un seul message ensuite, aucun si on annule", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    await geste("salle_transferer", r, { p_vers: g.diallo });
    await c.query("select vider_envois_salle()");
    assert.deepEqual(await recus(), []);
    await c.query("update salle_envois set programme_pour = programme_pour - interval '16 seconds'");
    await c.query("select vider_envois_salle(); select vider_envois_salle()");
    assert.deepEqual(await recus(), ["Votre rendez-vous change de médecin"]);

    const action = id();
    await rpc(c, S, "salle_annuler", { p_action: action, p_rdv: r, p_motif: "Erreur" });
    await rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action });
    assert.equal((await lire(c, r)).statut, "confirme");
    await c.query("update salle_envois set programme_pour = programme_pour - interval '16 seconds'");
    await c.query("select vider_envois_salle()");
    assert.equal((await recus()).length, 1);
  });
  test("une fois le message parti, on n'annule plus", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    const action = id();
    await rpc(c, S, "salle_transferer", { p_action: action, p_rdv: r, p_vers: g.diallo });
    await c.query("update salle_envois set programme_pour = programme_pour - interval '16 seconds'");
    await c.query("select vider_envois_salle()");
    await refus(rpc(c, S, "salle_defaire", { p_action: id(), p_cible: action }), /déjà prévenu/);
  });
});

describe("après une coupure", () => {
  const hl = (clic, plus = {}) => ({ p_clic: a(clic), p_hors_ligne: true, ...plus });

  test("double envoi : une seule fois, même réponse ; l'heure du clic est gardée", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await regler(c, a("18:00"));
    const args = { p_action: id(), p_rdv: r, ...hl("10:04", { p_ticket: "B03" }) };
    const x = await rpc(c, S, "salle_arriver", args);
    const y = await rpc(c, S, "salle_arriver", args);
    assert.equal(y.deja_recu, true);
    assert.deepEqual(y.rdvs, x.rdvs);
    const l = await lire(c, r);
    assert.deepEqual([heure(l.arrive_a), l.ticket], ["10:04", "B03"]);
    assert.equal((await c.query("select count(*)::int n from salle_journal")).rows[0].n, 1);
    await refus(rpc(c, g.barry, "salle_arriver", args), "42501");
  });

  test("double envoi simultané", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const c2 = await connecter();
    const args = { p_action: id(), p_rdv: r, ...hl("10:00") };
    const x = await Promise.all([rpc(c, S, "salle_arriver", args), rpc(c2, S, "salle_arriver", args)]);
    await c2.end();
    assert.equal(x.filter((e) => e.deja_recu).length, 1);
  });

  test("l'état le plus avancé l'emporte", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await present(r); await geste("salle_appeler", r); await geste("salle_faire_entrer", r);
    await regler(c, a("11:00"));
    assert.equal((await geste("salle_appeler", r, hl("10:01"))).issue, "ignore");
    assert.equal((await lire(c, r)).statut, "en_consultation");
    assert.equal((await geste("salle_terminer", r, hl("10:30"))).issue, "applique");
    assert.equal(heure((await lire(c, r)).termine_a), "10:30");
  });

  test("un « Corriger » plus récent est respecté", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await present(r); await geste("salle_appeler", r); await geste("salle_faire_entrer", r); await geste("salle_terminer", r);
    await regler(c, a("11:00")); await geste("salle_corriger", r);
    await regler(c, a("12:00"));
    assert.equal((await geste("salle_terminer", r, hl("10:30"))).issue, "ignore");
    assert.equal((await lire(c, r)).statut, "present");
  });

  test("deux statuts finaux : conflit montré, l'assistante tranche", async () => {
    const r = await poserRdv(c, g.barry, "09:00", g.patients[0]);
    await geste("salle_marquer_non_honore", r);
    const x = await geste("salle_terminer", r, hl("09:40"));
    assert.deepEqual([x.issue, x.actuel, x.propose], ["conflit", "absent", "honore"]);
    assert.equal((await lire(c, r)).statut, "absent");
    const vu = (await rpc(c, S, "salle_journee")).rdvs.find((l) => l.id === r);
    assert.deepEqual(vu.conflit, { actuel: "absent", propose: "honore" });
    await refus(rpc(c, S, "salle_trancher", { p_action: id(), p_rdv: r, p_statut: "parti" }), /pas de conflit/);
    await rpc(c, S, "salle_trancher", { p_action: id(), p_rdv: r, p_statut: "honore" });
    assert.equal((await lire(c, r)).statut, "honore");
    assert.equal((await rpc(c, S, "salle_journee")).rdvs.find((l) => l.id === r).conflit, null);
  });

  test("un appel ancien ne vole pas la place d'un appel plus récent", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "10:30", g.patients[1])];
    await present(r1); await present(r2);
    await regler(c, a("11:00")); await geste("salle_appeler", r2);
    await geste("salle_appeler", r1, hl("10:30"));
    assert.deepEqual([(await lire(c, r1)).statut, (await lire(c, r2)).statut], ["present", "appele"]);
  });

  test("transfert : un présent oui, sans réserver ; un non-arrivé non", async () => {
    const [r1, r2] = [await poserRdv(c, g.barry, "10:00", g.patients[0]), await poserRdv(c, g.barry, "11:00", g.patients[1])];
    await present(r1);
    assert.equal((await geste("salle_transferer", r1, hl("10:00", { p_vers: g.diallo }))).rdvs[0].occupe_creneau, false);
    await refus(geste("salle_transferer", r2, hl("10:00", { p_vers: g.diallo })), /connexion/);
    const x = await rpc(c, S, "salle_declarer_absent", { p_action: id(), p_medecin: g.barry, p_repartition: [{ rdv: r2, vers: g.diallo }], ...hl("10:00") });
    assert.deepEqual(x.a_traiter, [r2]);
  });

  test("patient sans rendez-vous créé hors connexion, puis appelé avec le même identifiant", async () => {
    const r = id();
    await rpc(c, S, "salle_sans_rendez_vous", { p_action: id(), p_rdv: r, p_medecin: g.barry, p_prenom: "Alpha", p_nom: "Diaby", ...hl("09:10", { p_ticket: "A01" }) });
    assert.equal((await geste("salle_appeler", r, hl("09:20"))).rdvs[0].statut, "appele");
  });
});

describe("droits, rôle par rôle", () => {
  test("qui peut agir sur un patient de Barry", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    for (const [nom, qui] of Object.entries({ "assistante sans lien": g.autreAssistante, "autre médecin": g.diallo, patient: g.patients[0], gestionnaire: g.gestionnaire, anonyme: null })) {
      await assert.rejects(geste("salle_arriver", r, {}, qui), (e) => e.code === "42501", nom);
    }
    assert.equal((await geste("salle_arriver", r, {}, g.barry)).issue, "applique");
  });

  test("une assistante sans lien ne voit rien, même par une adresse directe", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await present(r);
    const B = g.autreAssistante;
    for (const t of ["rendez_vous", "salle_journal", "salles_attente", "salle_medecins", "rdv_transferts"]) {
      assert.equal((await en(c, B, `select 1 from ${t}`)).length, 0, t);
    }
    assert.deepEqual((await rpc(c, B, "salle_journee")).rdvs, []);
  });

  test("les fonctions internes et l'écriture directe sont fermées", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    for (const q of [`select salle_agir('${id()}', 'arriver', '${r}', now(), null, false)`, "select vider_envois_salle()",
      "select * from salle_envois", "insert into salle_journal (action_id) values (gen_random_uuid())", "update salles_attente set active = false",
      `insert into assistant_medecins (assistant_id, medecin_id, statut) values ('${S}', '${g.sylla}', 'accepte')`]) {
      await refus(en(c, S, q), "42501");
    }
    for (const f of ["salle_journee", "mes_medecins"]) await refus(rpc(c, null, f), "42501");
  });

  test("chaque médecin donne ses propres droits", async () => {
    await rpc(c, g.diallo, "regler_permissions_assistante", { p_assistante: S, p_permissions: droits("peut_voir_agenda") });
    const r1 = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const r2 = await poserRdv(c, g.diallo, "10:00", g.patients[1]);
    await present(r1);
    await refus(geste("salle_arriver", r2), "42501");
    assert.equal((await rpc(c, S, "salle_journee")).rdvs.length, 2);
    await rpc(c, g.diallo, "regler_permissions_assistante", { p_assistante: S, p_permissions: droits() });
    await refus(rpc(c, S, "regler_permissions_assistante", { p_assistante: S, p_permissions: droits() }), "42501");
  });

  test("la journée ne contient ni téléphone, ni dossier", async () => {
    await poserRdv(c, g.barry, "10:00", g.patients[0]);
    const j = await rpc(c, S, "salle_journee");
    assert.deepEqual(j.medecins.map((m) => m.id).sort(), [g.barry, g.diallo].sort());
    assert.equal(j.rdvs[0].prenom, "Mamadou");
    for (const cle of ["telephone", "allergies", "date_naissance", "email", "patient_id"]) assert.ok(!(cle in j.rdvs[0]), cle);
  });

  test("le journal ne contient ni nom ni motif", async () => {
    await present(await poserRdv(c, g.barry, "10:00", g.patients[0]));
    const { rows } = await c.query("select to_jsonb(j)::text t from salle_journal j");
    assert.doesNotMatch(rows[0].t, /Mamadou|Bah|confidentiel/);
  });
});

describe("équipe et salles", () => {
  test("invitation : sans effet avant l'accord, refusable, et comptée dans la formule", async () => {
    const { rows: [{ email }] } = await c.query("select email from utilisateurs where id = $1", [g.autreAssistante]);
    await rpc(c, g.conde, "inviter_assistante", { p_email: email, p_permissions: droits() });
    assert.equal((await c.query("select assistants_utilises_du_medecin($1) n", [g.conde])).rows[0].n, 1);
    const droit = () => en(c, g.autreAssistante, "select droit_sur_medecin($1, 'peut_voir_agenda') d", [g.conde]);
    assert.equal((await droit())[0].d, false);
    await refus(rpc(c, g.conde, "inviter_assistante", { p_email: email, p_permissions: {} }), /déjà partie/);
    await rpc(c, g.autreAssistante, "repondre_invitation_medecin", { p_medecin: g.conde, p_accepter: true });
    assert.equal((await droit())[0].d, true);
    assert.equal((await rpc(c, g.autreAssistante, "mes_medecins")).length, 2);
  });

  test("le médecin principal se retire : l'autre prend la suite, le compte vit toujours", async () => {
    await refus(c.query("delete from assistants where id = $1", [g.autreAssistante]), /aussi un autre médecin/);
    assert.equal(await rpc(c, g.camara, "retirer_assistante", { p_assistante: g.autreAssistante }), true);
    const { rows } = await c.query("select medecin_id, peut_transferer from assistants where id = $1", [g.autreAssistante]);
    assert.deepEqual(rows[0], { medecin_id: g.conde, peut_transferer: true });
    assert.equal(await rpc(c, g.conde, "retirer_assistante", { p_assistante: g.autreAssistante }), false);
  });

  test("deux indépendants partagent une salle, sans voir les patients l'un de l'autre", async () => {
    const salle = await rpc(c, g.camara, "enregistrer_salle", { p_reglages: { active: true, langues: ["man", "fr"] } });
    assert.deepEqual((await c.query("select langues from salles_attente where id = $1", [salle])).rows[0].langues, ["fr", "man"]);
    const { rows: [{ email }] } = await c.query("select email from utilisateurs where id = $1", [g.conde]);
    await rpc(c, g.camara, "inviter_confrere_salle", { p_email: email });
    await rpc(c, g.conde, "repondre_invitation_salle", { p_salle: salle, p_accepter: true });
    const r1 = await poserRdv(c, g.camara, "10:00", g.patients[0]);
    const r2 = await poserRdv(c, g.conde, "10:00", g.patients[1]);
    assert.equal((await geste("salle_arriver", r1, {}, g.camara)).rdvs[0].ticket, "01");
    assert.equal((await geste("salle_arriver", r2, {}, g.conde)).rdvs[0].ticket, "02");
    await refus(geste("salle_appeler", r1, {}, g.conde), "42501");
    assert.equal((await rpc(c, g.conde, "salle_journee")).rdvs.length, 1);
  });

  test("réglages : réservés au gestionnaire, au moins une langue, seuils cohérents", async () => {
    const regle = (qui, r) => rpc(c, qui, "enregistrer_salle", { p_reglages: r, p_etablissement: g.etab });
    for (const qui of [S, g.barry, g.patients[0], null]) await refus(regle(qui, { active: false }), "42501");
    await refus(regle(g.gestionnaire, { langues: [] }), "23514");
    await refus(regle(g.gestionnaire, { attente_surveiller_min: 60 }), "23514");
  });
});

describe("le reste de l'application ne change pas", () => {
  test("page « Rendez-vous » : présent puis honoré remplissent les mêmes heures et le même ticket", async () => {
    const r = await poserRdv(c, g.barry, "10:00", g.patients[0]);
    await rpc(c, S, "qualifier_rdv", { p_rdv_id: r, p_statut: "present" });
    let l = await lire(c, r);
    assert.deepEqual([l.statut, l.ticket, heure(l.arrive_a)], ["present", "01", "10:00"]);
    await geste("salle_appeler", r); await geste("salle_faire_entrer", r);
    await rpc(c, S, "qualifier_rdv", { p_rdv_id: r, p_statut: "honore" });
    l = await lire(c, r);
    assert.equal(l.statut, "honore");
    assert.ok(l.termine_a);
  });

  test("reçu en avance : la consultation peut finir avant l'heure prévue", async () => {
    const r = await poserRdv(c, g.barry, "11:00", g.patients[0]);
    await present(r); await geste("salle_appeler", r); await geste("salle_faire_entrer", r);
    await rpc(c, g.barry, "qualifier_rdv", { p_rdv_id: r, p_statut: "honore" });
    assert.equal((await lire(c, r)).statut, "honore");
  });

  test("salle désactivée : tout marche comme avant, sans ticket, et la salle refuse", async () => {
    await c.query("update salles_attente set active = false");
    try {
      const r = await poserRdv(c, g.barry, "09:00", g.patients[0]);
      await refus(geste("salle_arriver", r), /pas active/);
      await rpc(c, S, "qualifier_rdv", { p_rdv_id: r, p_statut: "present" });
      assert.equal((await lire(c, r)).ticket, null);
      await rpc(c, S, "qualifier_rdv", { p_rdv_id: r, p_statut: "absent" });
      assert.equal((await lire(c, r)).statut, "absent");
      const { rows } = await c.query("select count(*)::int n from notifications where type = 'rdv_absent'");
      assert.equal(rows[0].n, 1); // prévenu tout de suite, comme aujourd'hui
      assert.equal((await c.query("select count(*)::int n from salle_journal")).rows[0].n, 0);
    } finally { await c.query("update salles_attente set active = true"); }
  });

  test("annuler et déplacer depuis les écrans actuels préviennent toujours tout de suite", async () => {
    const r = await poserRdv(c, g.barry, "14:00", g.patients[0]);
    await c.query("delete from notifications");
    await en(c, S, "update rendez_vous set heure = '15:00' where id = $1", [r]);
    await en(c, S, "update rendez_vous set statut = 'annule', motif_annulation = 'Test' where id = $1", [r]);
    const { rows } = await c.query("select type from notifications where destinataire_id = $1 order by type", [g.patients[0]]);
    assert.deepEqual(rows.map((x) => x.type), ["rdv_annule", "rdv_reprogramme"]);
  });
});

describe("0116 : ce que les écrans lisent", () => {
  const agir = (qui, r, geste, plus = {}) => rpc(c, qui, "modifier_rdv_confie", { p_rdv: r, p_geste: geste, ...plus });

  test("« mes médecins » : le principal d'abord, et le seuil quand la salle est active", async () => {
    const m = await rpc(c, S, "mes_medecins");
    assert.deepEqual(m.map((x) => [x.id, x.principal, x.salle?.retard_min]), [[g.barry, true, 15], [g.diallo, false, 15]]);
    const seule = await rpc(c, g.camara, "mes_medecins");
    assert.deepEqual([seule.length, seule[0].id], [1, g.camara]);
    assert.deepEqual(await rpc(c, g.patients[0], "mes_medecins"), []);
    await refus(rpc(c, null, "mes_medecins"), "42501");
  });

  test("agenda d'un second médecin : nom, motif et statut, sans téléphone ni dossier", async () => {
    await poserRdv(c, g.diallo, "14:00", g.patients[0]);
    const lu = await rpc(c, S, "agenda_confie", { p_medecin: g.diallo, p_debut: JOUR, p_fin: JOUR });
    assert.deepEqual(Object.keys(lu.rdvs[0]).sort(), ["beneficiaire", "date", "heure", "id", "lieu", "motif", "statut"]);
    assert.deepEqual([lu.rdvs[0].heure, lu.rdvs[0].beneficiaire], ["14:00", "Mamadou Bah"]);
    assert.equal(lu.plages.length, 7);
  });

  test("agenda : refusé à une autre assistante, à un patient, à un anonyme, au gestionnaire", async () => {
    const r = await poserRdv(c, g.diallo, "14:00", g.patients[0]);
    for (const qui of [g.autreAssistante, g.patients[0], g.gestionnaire, g.barry, null]) {
      await refus(rpc(c, qui, "agenda_confie", { p_medecin: g.diallo, p_debut: JOUR, p_fin: JOUR }), "42501");
      await refus(agir(qui, r, "annuler", { p_motif: "Essai" }), "42501");
      if (qui) assert.equal(await rpc(c, qui, "rdv_confie", { p_rdv: r }), null);
    }
    assert.equal((await lire(c, r)).statut, "confirme");
  });

  test("confirmer, décaler, annuler : mêmes contrôles et mêmes notifications que chez le principal", async () => {
    const r = await poserRdv(c, g.diallo, "14:00", g.patients[0], { statut: "en_attente" });
    const autre = await poserRdv(c, g.diallo, "16:00", g.patients[1]);
    await c.query("delete from notifications");
    await agir(S, r, "confirmer");
    await refus(agir(S, r, "deplacer", { p_date: JOUR, p_heure: "16:00" }), /./);
    await agir(S, r, "deplacer", { p_date: JOUR, p_heure: "15:00" });
    await refus(agir(S, r, "annuler"), /motif/);
    await agir(S, r, "annuler", { p_motif: "Le patient s'est décommandé" });
    assert.deepEqual([(await lire(c, r)).statut, (await lire(c, autre)).statut], ["annule", "confirme"]);
    const { rows } = await c.query("select type from notifications where destinataire_id = $1 order by type", [g.patients[0]]);
    assert.deepEqual(rows.map((x) => x.type), ["rdv_annule", "rdv_confirme", "rdv_reprogramme"]);
    await refus(agir(S, r, "confirmer"), "PT409");
  });

  test("chaque permission compte, médecin par médecin", async () => {
    const r = await poserRdv(c, g.diallo, "14:00", g.patients[0]);
    await rpc(c, g.diallo, "regler_permissions_assistante", { p_assistante: S, p_permissions: droits("peut_voir_agenda") });
    try {
      await refus(agir(S, r, "annuler", { p_motif: "x" }), "42501");
      await refus(agir(S, r, "deplacer", { p_date: JOUR, p_heure: "15:00" }), "42501");
      await refus(rpc(c, S, "salle_chercher_patient", { p_medecin: g.diallo, p_recherche: "bah" }), "42501");
      assert.equal((await rpc(c, S, "rdv_confie", { p_rdv: r })).statut, "confirme");
    } finally { await rpc(c, g.diallo, "regler_permissions_assistante", { p_assistante: S, p_permissions: droits() }); }
  });

  test("l'assistante n'écrit toujours pas directement chez un second médecin", async () => {
    const r = await poserRdv(c, g.diallo, "14:00", g.patients[0]);
    assert.equal((await en(c, S, "update rendez_vous set statut = 'annule', motif_annulation = 'x' where id = $1 returning id", [r])).length, 0);
    assert.equal((await en(c, S, "select id from rendez_vous where id = $1", [r])).length, 0);
  });

  test("retrouver un patient : seulement ceux de ce médecin, sans numéro complet", async () => {
    await poserRdv(c, g.barry, "14:00", g.patients[0]);
    const cherche = (m, q) => rpc(c, S, "salle_chercher_patient", { p_medecin: m, p_recherche: q });
    const lu = await cherche(g.barry, "bah");
    assert.deepEqual(lu.map((x) => x.cle), [`c-${g.patients[0]}`]);
    assert.deepEqual(Object.keys(lu[0]).sort(), ["cle", "fin_telephone", "nom", "prenom"]);
    for (const q of ["b", "%%", "__"]) assert.deepEqual(await cherche(g.barry, q), []);
    assert.deepEqual(await cherche(g.diallo, "bah"), []);
    const x = await rpc(c, S, "salle_sans_rendez_vous", { p_action: id(), p_rdv: id(), p_medecin: g.barry, p_cle: lu[0].cle });
    assert.equal((await lire(c, x.rdvs[0].id)).patient_id, g.patients[0]);
  });

  test("réglages : le gestionnaire voit ses médecins, un médecin rattaché ne règle rien", async () => {
    const e = await rpc(c, g.gestionnaire, "salle_reglages", { p_etablissement: g.etab });
    assert.deepEqual([e.administrable, e.medecins.length, e.salle.active], [true, 3, true]);
    const b = await rpc(c, g.barry, "salle_reglages");
    assert.deepEqual([b.administrable, b.etablissement], [false, true]);
    for (const qui of [S, g.barry, g.patients[0]]) await refus(rpc(c, qui, "salle_reglages", { p_etablissement: g.etab }), "42501");
    await refus(rpc(c, S, "salle_reglages"), "42501");
  });

  test("équipe et invitations : visibles du seul médecin, annoncées, acceptées", async () => {
    assert.deepEqual((await rpc(c, g.diallo, "mon_equipe_en_plus")).map((x) => [x.id, x.statut]), [[S, "accepte"]]);
    assert.deepEqual(await rpc(c, g.sylla, "mon_equipe_en_plus"), []);
    await refus(rpc(c, S, "mon_equipe_en_plus"), "42501");
    const { rows: [{ email }] } = await c.query("select email from utilisateurs where id = $1", [S]);
    await rpc(c, g.sylla, "inviter_assistante", { p_email: email, p_permissions: droits() });
    await rpc(c, S, "repondre_invitation_medecin", { p_medecin: g.sylla, p_accepter: true });
    const { rows } = await c.query("select type, destinataire_id d from notifications order by type");
    assert.deepEqual(rows.map((x) => [x.type, x.d]), [["invitation_recue", S], ["invitation_reponse", g.sylla]]);
    // Une annulation s'annonce aussi à l'assistante d'un second médecin.
    const r = await poserRdv(c, g.sylla, "14:00", g.patients[0]);
    await c.query("delete from notifications");
    await en(c, g.sylla, "update rendez_vous set statut = 'annule', motif_annulation = 'Essai' where id = $1", [r]);
    assert.equal((await c.query("select count(*)::int n from notifications where destinataire_id = $1", [S])).rows[0].n, 1);
    await rpc(c, g.sylla, "retirer_assistante", { p_assistante: S });
    await refus(rpc(c, S, "agenda_confie", { p_medecin: g.sylla, p_debut: JOUR, p_fin: JOUR }), "42501");
  });
});
