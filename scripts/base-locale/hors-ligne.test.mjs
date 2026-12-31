/*
 * Hors connexion, l'écran applique lui-même les gestes (hors-ligne/simuler.ts).
 * Ces journées tirées au hasard sont envoyées ensuite à la base jetable : elle
 * doit arriver exactement au même état.
 */
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { arreter, reconstruire } from "./base.mjs";
import { poserHorloge, regler } from "./horloge.mjs";
import { a, droits, id, peupler, poserRdv, rpc } from "./jeu-essai.mjs";
import { LETTRES, simuler, ticketLocal } from "../../lib/salle-attente/hors-ligne/simuler.ts";

let c, g, S;
before(async () => {
  c = await reconstruire();
  await poserHorloge(c, a("08:00"));
  g = await peupler(c);
  S = g.assistante;
  await rpc(c, g.gestionnaire, "enregistrer_salle", { p_reglages: { active: true }, p_etablissement: g.etab });
  const { rows: [{ email }] } = await c.query("select email from utilisateurs where id = $1", [S]);
  await rpc(c, g.diallo, "inviter_assistante", { p_email: email, p_permissions: droits() });
  await rpc(c, S, "repondre_invitation_medecin", { p_medecin: g.diallo, p_accepter: true });
});
after(async () => { await c?.end(); arreter(); });
beforeEach(async () => {
  await c.query("delete from rendez_vous; delete from salle_journal; delete from patients_sans_compte; delete from salle_appareils");
  await regler(c, a("08:00"));
});

/** Tirage reproductible : le numéro de la journée suffit à la rejouer. */
const des = (graine) => () => ((graine = Math.imul(graine ^ (graine >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32;
const GESTES = [
  "salle_arriver", "salle_arriver", "salle_arriver", "salle_appeler", "salle_appeler", "salle_appeler", "salle_faire_entrer",
  "salle_faire_entrer", "salle_terminer", "salle_ne_repond_pas", "salle_annuler_arrivee", "salle_modifier_arrivee",
  "salle_marquer_parti", "salle_marquer_non_honore", "salle_annuler", "salle_corriger", "salle_sans_rendez_vous", "regler_medecin_salle",
  "salle_placer", "salle_placer", "salle_retablir_ordre", "salle_transferer", "salle_transferer", "salle_declarer_absent", "salle_declarer_retour",
  "salle_finir", "salle_finir", "salle_signaler_coupure",
];
const CHAMPS = ["medecin_id", "medecin_origine_id", "position_manuelle", "heure", "statut", "ticket", "nb_appels", "sans_rendez_vous", "occupe_creneau", "prenom", "nom", "motif"];
const HEURES = ["arrive_a", "appele_a", "entre_a", "termine_a", "renvoye_fin_a"];
const photo = (j) => ({
  signalees: j.fin.signalees,
  medecins: Object.fromEntries(j.medecins.map((m) => [m.id, [m.ordre, m.absent, m.absence_salle, m.retour]])),
  rdvs: Object.fromEntries(j.rdvs.map((p) => [p.id, Object.fromEntries([
    ...CHAMPS.map((k) => [k, p[k] ?? null]), ...HEURES.map((k) => [k, p[k] ? Date.parse(p[k]) : null])])])),
});

test("60 journées hors connexion tirées au hasard : la base arrive au même état que l'écran", async () => {
  let gestes = 0;
  const statuts = new Set();
  for (let jour = 1; jour <= 60; jour++) {
    await c.query("delete from rendez_vous; delete from salle_journal; delete from absences; delete from salle_coupures");
    await regler(c, a("08:00"));
    await c.query("update salle_medecins set ordre = 'rdv'");
    const de = des(jour * 7919);
    const choix = (l) => l[Math.floor(de() * l.length)];
    for (const [i, m] of [g.barry, g.barry, g.barry, g.diallo, g.diallo].entries()) await poserRdv(c, m, `0${8 + (i % 2)}:${i < 2 ? "00" : "30"}`, g.patients[i]);
    let ecran = await rpc(c, S, "salle_journee");
    const file = [];
    let t = Date.parse(a("08:00"));
    for (let n = 0; n < 45; n++) {
      t += Math.floor(de() * 9 * 60_000) + 1000;
      const clic = new Date(t).toISOString();
      const fonction = choix(GESTES);
      const p = choix(ecran.rdvs);
      if (fonction === "salle_marquer_non_honore" && t - Date.parse(a(p.heure)) < 15 * 60_000) continue;
      const autre = p.medecin_id === g.barry ? g.diallo : g.barry;
      const libre = !ecran.medecins.find((m) => m.id === autre).absent;
      if (fonction === "salle_transferer" && !libre) continue;
      // L'écran ne propose de modifier l'arrivée que d'un patient arrivé.
      if (fonction === "salle_modifier_arrivee" && !p.arrive_a) continue;
      const fin = choix(["honore", "absent", "parti"]);
      if (fonction === "salle_finir" && t - Date.parse(a(p.heure)) < 15 * 60_000) continue;
      const temps = { p_action: id(), p_clic: clic, p_hors_ligne: true };
      const args = fonction === "salle_retablir_ordre" ? { ...temps, p_medecin: p.medecin_id }
        : fonction === "salle_declarer_retour" ? { p_action: id(), p_medecin: p.medecin_id }
        : fonction === "salle_declarer_absent" ? { ...temps, p_medecin: p.medecin_id, p_retour: null,
          p_repartition: libre ? ecran.rdvs.filter((x) => x.medecin_id === p.medecin_id && ["present", "confirme"].includes(x.statut)).map((x) => ({ rdv: x.id, vers: autre })) : [] }
        : fonction === "salle_signaler_coupure" ? { ...temps, p_salle: ecran.salles[0].id, p_coupure: de() < 0.6 }
        : fonction === "regler_medecin_salle" ? { p_medecin: p.medecin_id, p_ordre: choix(["rdv", "arrivee"]) } : {
        p_action: id(), p_rdv: p.id, p_clic: clic, p_hors_ligne: true,
        ...(fonction === "salle_arriver" && { p_ticket: ticketLocal(ecran, "B") }),
        ...(fonction === "salle_placer" && { p_position: de() < 0.2 ? null : Math.floor(de() * 40_000) + 0.0005 }),
        ...(fonction === "salle_transferer" && { p_vers: autre }),
        ...(fonction === "salle_finir" && { p_statut: fin }),
        ...(fonction === "salle_annuler" && { p_motif: "Essai" }),
        ...(fonction === "salle_modifier_arrivee" && { p_arrivee: new Date(t - Math.floor(de() * 40) * 60_000).toISOString() }),
        ...(fonction === "salle_sans_rendez_vous" && {
          p_rdv: id(), p_medecin: p.medecin_id, p_prenom: `Essai${n}`, p_nom: "Passage", p_motif: "Fièvre", p_ticket: ticketLocal(ecran, "B"),
        }),
      };
      const s = simuler(ecran, { fonction, args, clic });
      if (s.refus) continue;
      ecran = s.journee;
      file.push([fonction, args]);
    }
    // Retour du réseau, le soir. Un envoi sur cinq part deux fois.
    await regler(c, a("23:00"));
    for (const [fonction, args] of file) {
      await rpc(c, S, fonction, args);
      if (args.p_action && de() < 0.2) await rpc(c, S, fonction, args);
    }
    gestes += file.length;
    const base = await rpc(c, S, "salle_journee");
    base.rdvs.forEach((p) => statuts.add(p.statut));
    assert.deepEqual(photo(base), photo(ecran), `journée ${jour}`);
  }
  assert.ok(gestes > 2000, `${gestes} gestes`);
  assert.equal(statuts.size, 8, [...statuts].join(", ")); // tous, sauf « en attente »
});

test("chaque appareil a sa lettre, toujours la même, et rien pour une personne extérieure", async () => {
  const { rows: [{ id: salle }] } = await c.query("select id from salles_attente where etablissement_id = $1", [g.etab]);
  const lettre = (appareil, qui = S) => rpc(c, qui, "salle_lettre_appareil", { p_salle: salle, p_appareil: appareil });
  const appareils = [...LETTRES].map(() => id());
  const recues = [];
  for (const [i, x] of appareils.entries()) {
    await regler(c, a(`08:${String(i).padStart(2, "0")}`));
    recues.push(await lettre(x));
  }
  assert.deepEqual(recues, [...LETTRES]);
  await regler(c, a("09:00"));
  assert.equal(await lettre(appareils[0]), "A");
  // Toutes prises : celle de l'appareil vu il y a le plus longtemps.
  assert.equal(await lettre(id()), "B");
  for (const qui of [g.autreAssistante, g.patients[0], null]) await assert.rejects(lettre(id(), qui), { code: "42501" });
  await assert.rejects(rpc(c, S, "salle_lettre_appareil", { p_salle: salle, p_appareil: null }), { code: "42501" });
});
