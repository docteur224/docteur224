"use client";

import { useRef, useState } from "react";
import { notifier } from "@/components/vitalis/notifications";
import { pousserEmails } from "@/lib/pousser-emails";
import { annulerGeste, choisirOrdre, envoyerGeste, geste, type ReponseGeste, type ResultatGeste } from "@/lib/salle-attente/donnees";
import { formatDateLongue } from "@/lib/dates";
import { heureDe, nomComplet, type Journee, type MedecinSalle, type OrdreFile, type PatientSalle, type StatutFinal } from "@/lib/salle-attente/regles";
import type { pourLaBase } from "@/lib/salle-attente/repartition";
import { T } from "@/lib/salle-attente/textes";

/*
 * Les gestes de la salle d'attente, et ce qu'ils annoncent.
 *
 * « Annuler » n'est proposé que lorsqu'il ramène exactement à l'état d'avant :
 * une arrivée, un premier appel, un départ, une place dans la file, et les
 * gestes qui préviennent le patient. Pour le reste, « Corriger » dit où il ramène.
 */

/** Le message au patient part 15 secondes après le geste (migration 0114). */
const DELAI_ENVOI = 16_000;

type Retour = "salle_annuler_arrivee" | "salle_corriger" | "envoi" | { p_position: number | null };
type Options = { plus?: Record<string, unknown>; retour?: Retour; muet?: boolean };
type Annulable = Pick<PatientSalle, "id" | "version" | "prenom" | "nom">;

export function useGestesSalle(journee: Journee | null, surTv: (medecin: string) => boolean = () => false) {
  const [enCours, setEnCours] = useState<string | null>(null);
  const occupe = useRef(false);

  const nomDe = (id?: string) => {
    const p = id && journee?.rdvs.find((x) => x.id === id);
    return p ? nomComplet(p) : undefined;
  };

  const executer = (fonction: string, p: PatientSalle, succes: (r: ResultatGeste) => string, o: Options = {}) =>
    lancer(`${fonction}-${p.id}`, () => geste(fonction, p, o.plus), succes, { ...o, p, medecin: p.medecin_id });
  const surMedecin = (fonction: string, m: MedecinSalle, args: Record<string, unknown>, succes: string, o: Options = {}) =>
    lancer(`${fonction}-${m.id}`, () => envoyerGeste(fonction, { p_medecin: m.id, ...args }, m.nom), () => succes,
      { ...o, p: { id: m.id, version: 0, prenom: "", nom: m.nom }, medecin: m.id });

  /** Rend la réponse de la base, ou le message d'erreur déjà mis en forme. */
  async function lancer(
    cle: string, envoyer: () => Promise<ReponseGeste>, succes: (r: ResultatGeste) => string,
    { p, medecin, retour, muet }: Options & { p: Annulable; medecin: string },
  ): Promise<{ resultat?: ResultatGeste; erreur?: string; conflit?: boolean }> {
    if (occupe.current) return { erreur: "Un autre geste est en cours. Réessayez." };
    occupe.current = true;
    setEnCours(cle);
    const res = await envoyer();
    occupe.current = false;
    setEnCours(null);
    if (res.erreur !== undefined) {
      if (!muet) notifier(res.erreur, "erreur");
      return { erreur: res.erreur, conflit: res.conflit };
    }
    if (res.valeur.issue === "applique" && retour === "envoi" && !res.valeur.differe) setTimeout(pousserEmails, DELAI_ENVOI);
    const apres = { ...p, version: res.valeur.rdvs[0]?.version ?? p.version };
    notifier(succes(res.valeur), "succes", retour && res.valeur.issue === "applique" ? {
      libelle: T.annuler, duree: retour === "envoi" ? 14_000 : 10_000,
      faire: async () => {
        const r = typeof retour === "object" ? await annulerGeste(res.action, apres, "salle_placer", retour)
          : await annulerGeste(res.action, apres, retour === "envoi" ? undefined : retour);
        if (r.erreur !== undefined) notifier(r.erreur, "erreur");
        else notifier(T.fait.retabli);
      },
    } : undefined);
    // Le bouton cliqué a souvent disparu : au clavier, on reste chez ce médecin.
    setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) {
        document.getElementById(`salle-${medecin}`)?.focus({ preventScroll: true });
      }
    }, 60);
    return { resultat: res.valeur };
  }

  return {
    /** Le geste en cours sur ce patient ou ce médecin, pour montrer le bon bouton occupé. */
    estEnCours: (fonction: string, p: { id: string }) => enCours === `${fonction}-${p.id}`,
    arriver: (p: PatientSalle) => executer("salle_arriver", p,
      (r) => T.fait.arrive(nomComplet(p), heureDe(r.rdvs[0]?.arrive_a ?? Date.now())), { retour: "salle_annuler_arrivee" }),
    appeler: (p: PatientSalle) => executer("salle_appeler", p,
      (r) => [T.fait.appele(nomComplet(p), nomDe(r.remplace)), surTv(p.medecin_id) && T.tv.envoye].filter(Boolean).join(" "), { retour: p.statut === "present" ? "salle_corriger" : undefined }),
    entrer: (p: PatientSalle) => executer("salle_faire_entrer", p, (r) => T.fait.entre(nomComplet(p), nomDe(r.termine))),
    neRepondPas: (p: PatientSalle) => executer("salle_ne_repond_pas", p, () => T.fait.renvoye(nomComplet(p))),
    terminer: (p: PatientSalle) => executer("salle_terminer", p, () => T.fait.termine(nomComplet(p))),
    parti: (p: PatientSalle) => executer("salle_marquer_parti", p, () => T.fait.parti(nomComplet(p)), { retour: "salle_corriger" }),
    nonHonore: (p: PatientSalle) => executer("salle_marquer_non_honore", p, () => T.fait.nonHonore(nomComplet(p)), { retour: "envoi" }),
    corriger: (p: PatientSalle) => executer("salle_corriger", p, () => T.fait.corrige(nomComplet(p))),
    annulerArrivee: (p: PatientSalle) => executer("salle_annuler_arrivee", p, () => T.fait.arriveeAnnulee(nomComplet(p))),
    // Ces deux-là partent d'une fenêtre, qui montre elle-même l'erreur.
    annuler: (p: PatientSalle, motif: string) => executer("salle_annuler", p, () => T.fait.annule(nomComplet(p)),
      { retour: "envoi", plus: { p_motif: motif }, muet: true }),
    modifierArrivee: (p: PatientSalle, heure: string) => executer("salle_modifier_arrivee", p,
      () => T.fait.arriveeModifiee(nomComplet(p), heure), { plus: { p_arrivee: `${p.date}T${heure}:00Z` }, muet: true }),
    /** `position` : le rang calculé par `positionPour` ; `rang` : celui que l'on annonce. */
    placer: (p: PatientSalle, position: number, rang: number) => executer("salle_placer", p, () => T.fait.place(nomComplet(p), rang),
      { plus: { p_position: position }, retour: { p_position: p.position_manuelle } }),
    retablirOrdre: (m: MedecinSalle) => surMedecin("salle_retablir_ordre", m, {}, T.fait.ordreRetabli),
    // Les trois suivants partent d'une fenêtre. Le patient est prévenu 15 secondes après.
    transferer: (p: PatientSalle, vers: { id: string; nom: string }, heure: string | null) => executer("salle_transferer", p,
      () => T.fait.transfere(nomComplet(p), vers.nom, heure ?? undefined),
      { plus: { p_vers: vers.id, p_heure: heure }, retour: "envoi", muet: true }),
    deplacer: (p: PatientSalle, date: string, heure: string) => executer("salle_deplacer", p,
      () => (date === p.date ? T.fait.decale(nomComplet(p), heure) : T.fait.reporte(nomComplet(p), `${formatDateLongue(date)} à ${heure}`)),
      { plus: { p_date: date, p_heure: heure }, retour: "envoi", muet: true }),
    declarerAbsent: (m: MedecinSalle, repartition: ReturnType<typeof pourLaBase>, retour: string | null, reste: number) =>
      surMedecin("salle_declarer_absent", m, { p_repartition: repartition, p_retour: retour },
        T.fait.absent(m.nom, repartition.length, reste), { retour: "envoi", muet: true }),
    declarerRetour: (m: MedecinSalle) => surMedecin("salle_declarer_retour", m, {}, T.fait.deRetour(m.nom)),
    /** Un statut final par patient. Un refus n'arrête pas les suivants : il est rendu, avec le nom. */
    async cloturer(choix: { patient: PatientSalle; statut: StatutFinal }[]): Promise<string[]> {
      if (occupe.current) return ["Un autre geste est en cours. Réessayez."];
      occupe.current = true;
      const erreurs: string[] = [];
      let prevenir = false;
      for (const { patient, statut } of choix) {
        const r = await geste("salle_finir", patient, { p_statut: statut });
        if (r.erreur !== undefined) erreurs.push(`${nomComplet(patient)} : ${r.erreur}`);
        else prevenir ||= statut === "absent" && r.valeur.issue === "applique" && !r.valeur.differe;
      }
      occupe.current = false;
      if (prevenir) setTimeout(pousserEmails, DELAI_ENVOI);
      if (erreurs.length < choix.length) notifier(T.cloture.fait(choix.length - erreurs.length));
      return erreurs;
    },
    async signalerCoupure(salles: { id: string; nom: string }[], coupure: boolean): Promise<string | undefined> {
      for (const s of salles) {
        const r = await envoyerGeste("salle_signaler_coupure", { p_salle: s.id, p_coupure: coupure }, s.nom);
        if (r.erreur !== undefined) return r.erreur;
      }
    },
    async ordre(medecin: string, ordre: OrdreFile, nom: string) {
      const { erreur } = await choisirOrdre(medecin, ordre, nom);
      if (erreur !== undefined) notifier(erreur, "erreur");
    },
  };
}
export type Gestes = ReturnType<typeof useGestesSalle>;
