import {
  chargerDerniereOuvertureManuelle,
  chargerEtablissementDetail,
  chargerEtablissements,
  chargerHorairesTypes,
  chargerIndisponibilites,
  chargerMedecinParId,
  chargerMedecins,
  chargerMedecinsDeEtablissement,
  chargerProchainesDispos,
  chargerSpecialites,
  chargerVilles,
  statutCreneau,
  HEURES_JOURNEE,
} from "@/lib/donnees";
import { creneauReservable, dateLimiteReservation, depuisISO, versISO } from "@/lib/dates";
import type { CreneauLibre, SourceDonnees } from "./outils";

/*
 * Branche les outils de l'assistant sur la couche publique du site.
 *
 * Tout passe par la clé anon : l'assistant ne voit que ce qu'un visiteur
 * anonyme voit déjà. Le calcul des créneaux suit la règle de
 * `useDisponibilites` (lib/disponibilites.ts) : créneau ouvert, délai de
 * prévenance, puis fenêtre de réservation du praticien, qu'une ouverture
 * manuelle peut dépasser.
 */

async function creneauxLibres(
  medecin: { id: string; horizonReservationMois?: number },
  debutISO: string,
  nbJours: number
): Promise<CreneauLibre[]> {
  const limite = dateLimiteReservation(medecin.horizonReservationMois ?? 2);
  const curseur = depuisISO(debutISO);
  const jours = Array.from({ length: nbJours }, () => {
    const iso = versISO(curseur);
    curseur.setDate(curseur.getDate() + 1);
    return iso;
  });
  const derniere = await chargerDerniereOuvertureManuelle(medecin.id);
  if (debutISO > limite && (!derniere || debutISO > derniere)) return [];

  const [plages, etats] = await Promise.all([
    chargerHorairesTypes(medecin.id),
    chargerIndisponibilites(medecin.id, jours[0], jours[jours.length - 1]),
  ]);
  return jours.flatMap((date) =>
    HEURES_JOURNEE.filter(
      (heure) =>
        statutCreneau(plages, etats, date, heure) === "ouvert" &&
        creneauReservable(date, heure) &&
        (date <= limite || etats.get(`${date}|${heure}`) === "ouvert")
    ).map((heure) => ({ date, heure }))
  );
}

export const sourceReelle: SourceDonnees = {
  medecins: () => chargerMedecins(),
  medecin: chargerMedecinParId,
  prochainesDispos: (ids) => chargerProchainesDispos(ids),
  creneauxLibres,
  etablissements: chargerEtablissements,
  etablissement: chargerEtablissementDetail,
  medecinsDeEtablissement: chargerMedecinsDeEtablissement,
  specialites: async () => (await chargerSpecialites()).map((s) => s.nom),
  villes: chargerVilles,
  aujourdhui: () => versISO(new Date()),
};
