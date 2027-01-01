"use client";

import { useEffect, useMemo, useState } from "react";
import { lireTout } from "@/lib/lecture-complete";
import { creerClientNavigateur } from "@/lib/supabase/client";
import { CoupureReseau, creerRessourceSession, estCoupure, lireSession } from "@/lib/ressource-session";
import { secoursLocal } from "@/lib/salle-attente/hors-ligne/stockage";
import {
  HEURES_JOURNEE,
  statutCreneau,
  type EtatCreneau,
  lieuTarif,
  type MedecinAvecPlages,
  type PeriodeAbsence,
} from "@/lib/donnees";
import { creneauPasse, versISO } from "@/lib/dates";
import { colonnesPermissions } from "@/lib/permissions-assistant";
import type { Paiement } from "@/lib/paiements";
import { JOURS_NOMS, horairesParJour, resumeHeures, resumeJours } from "@/lib/horaires";
import { estCreneauPris, type StatutRdv } from "@/lib/statuts-rdv";

/*
 * Couche de données de l'espace professionnel (médecin ET assistant) :
 * agenda réel, gestion des créneaux (exceptions en base), patients du
 * cabinet, équipe/permissions, abonnement, réservation déléguée.
 * Toutes les écritures passent par Supabase ; la RLS garantit le
 * cloisonnement (un assistant n'agit que selon ses permissions).
 */

export interface PermissionsAssistante {
  voirAgenda: boolean;
  confirmerAnnuler: boolean;
  reprogrammer: boolean;
  creerRdv: boolean;
  messagerie: boolean;
  gererCreneaux: boolean;
  /** Afficher les appels de la salle d'attente sur la TV. */
  gererTv: boolean;
  /** Salle d'attente : confier un patient à un confrère, déclarer le médecin absent. */
  transferer: boolean;
}

export interface ContextePro {
  chargement: boolean;
  /** Rôle réel du compte connecté */
  role: "medecin" | "assistant" | null;
  /**
   * Identifiant du médecin concerné, publié DÈS QU'IL EST CONNU — c'est-à-dire
   * avant `medecin`, qui demande une requête à six jointures.
   *
   * La distinction n'est pas cosmétique : un écran qui n'a besoin que de
   * l'identifiant (la fiche d'un patient, par exemple, pour filtrer ses
   * rendez-vous) attendait la fiche complète du praticien — ses tarifs, ses
   * horaires, ses assurances — avant de lancer sa première requête. Une
   * seconde de cascade pour un uuid.
   */
  medecinId: string | null;
  /** Médecin concerné (lui-même, ou celui auquel l'assistant est rattaché) */
  medecin: MedecinAvecPlages | null;
  /** Permissions (toutes vraies pour un médecin) */
  permissions: PermissionsAssistante;
  /** Nom/prénom du compte connecté (pour l'en-tête) */
  utilisateur: { nom: string; prenom: string } | null;
}

const TOUTES_PERMISSIONS: PermissionsAssistante = {
  voirAgenda: true,
  confirmerAnnuler: true,
  reprogrammer: true,
  creerRdv: true,
  messagerie: true,
  gererCreneaux: true,
  gererTv: true,
  transferer: true,
};

const AUCUNE_PERMISSION: PermissionsAssistante = {
  voirAgenda: false,
  confirmerAnnuler: false,
  reprogrammer: false,
  creerRdv: false,
  messagerie: false,
  gererCreneaux: false,
  gererTv: false,
  transferer: false,
};

const CONTEXTE_VIDE: ContextePro = {
  chargement: false,
  role: null,
  medecinId: null,
  medecin: null,
  permissions: AUCUNE_PERMISSION,
  utilisateur: null,
};

/*
 * Le contexte professionnel, chargé une seule fois pour toute la page.
 *
 * Vingt-cinq composants appellent `useContextePro` ; chacun refaisait la
 * cascade complète (session → utilisateurs → medecins) à son montage. Sur
 * l'agenda du praticien, cela faisait seize fois la même requête `medecins`,
 * de loin la plus lourde de l'écran. Voir `lib/ressource-session.ts`.
 */
const ressourceContextePro = creerRessourceSession<ContextePro>(async (publier) => {
  {
    {
      const supabase = creerClientNavigateur();
      /* `getSession` et non `getUser` : le premier lit le jeton déjà en
         mémoire (et le renouvelle au besoin), le second interroge le serveur
         d'authentification — deux cents millisecondes en tête de cascade pour
         un identifiant qu'on a déjà. Ce n'est pas une barrière de sécurité :
         la RLS revérifie le jeton à chaque requête, et une valeur forgée ici
         ne donnerait accès à rien. */
      const utilisateurConnecte = (await lireSession())?.user;
      if (!utilisateurConnecte) return null;
      const { data: u, status: statutU } = await supabase
        .from("utilisateurs")
        .select("role, nom, prenom")
        .eq("id", utilisateurConnecte.id)
        .single();
      // Une coupure n'est pas un refus : elle ne doit pas renvoyer à la connexion.
      if (!u && estCoupure(statutU)) throw new CoupureReseau();
      if (!u || (u.role !== "medecin" && u.role !== "assistant")) return null;
      let medecinId = utilisateurConnecte.id;
      let permissions = TOUTES_PERMISSIONS;
      if (u.role === "assistant") {
        const { data: a, status: statutA } = await supabase
          .from("assistants")
          .select("medecin_id, peut_voir_agenda, peut_confirmer_annuler, peut_reprogrammer, peut_creer_rdv, peut_messagerie, peut_gerer_creneaux, peut_gerer_tv, peut_transferer")
          .eq("id", utilisateurConnecte.id)
          .single();
        if (!a && estCoupure(statutA)) throw new CoupureReseau();
        if (!a) return null;
        medecinId = a.medecin_id;
        permissions = {
          voirAgenda: a.peut_voir_agenda,
          confirmerAnnuler: a.peut_confirmer_annuler,
          reprogrammer: a.peut_reprogrammer,
          creerRdv: a.peut_creer_rdv,
          messagerie: a.peut_messagerie,
          gererCreneaux: a.peut_gerer_creneaux,
          gererTv: a.peut_gerer_tv,
          transferer: a.peut_transferer,
        };
      }

      /* On publie ici ce qui est déjà su — rôle, identifiant du médecin,
         permissions — sans attendre la requête ci-dessous. Les écrans qui
         n'ont besoin que de l'identifiant peuvent lancer leurs propres
         requêtes maintenant, en parallèle de celle-là, au lieu de faire la
         queue derrière elle. `chargement` reste vrai : le contexte n'est pas
         complet, et un écran qui attend `medecin` doit continuer d'attendre. */
      publier({
        chargement: true,
        medecin: null,
        role: u.role as "medecin" | "assistant",
        medecinId,
        permissions,
        utilisateur: { nom: u.nom ?? "", prenom: u.prenom ?? "" },
      });

      const { data: ligneMedecin, error: errMedecin } = await supabase
        .from("medecins")
        .select(`
          id, statut, civilite, genre, tarif_consultation, presentation, soins_et_actes, diplomes,
          parcours, langues, annees_experience, telephone_secretariat, numero_ordre,
          rccm, visite_domicile, zone_domicile,
          note_moyenne, nb_avis, etablissement_id, commune, quartier, photo_url, localisation,
          horizon_reservation_mois,
          utilisateurs ( nom, prenom ),
          specialites ( nom ),
          villes ( nom ),
          medecin_assurances ( assurances ( libelle ) ),
          horaires_types ( jour_semaine, heure_debut, heure_fin ),
          tarifs_medecin ( libelle, montant, position, lieu )
        `)
        .eq("id", medecinId)
        .maybeSingle();

      let medecin: MedecinAvecPlages | null = null;
      if (!errMedecin && ligneMedecin) {
        const ligne = ligneMedecin as unknown as {
          id: string;
          statut: string;
          civilite: string;
          genre: string | null;
          tarif_consultation: number | null;
          presentation: string | null;
          soins_et_actes: string[];
          diplomes: { titre: string; lieu: string }[];
          parcours: { lieu: string; duree: string }[];
          langues: string[];
          annees_experience: number | null;
          telephone_secretariat: string | null;
          numero_ordre: string | null;
          rccm: string | null;
          visite_domicile: boolean | null;
          zone_domicile: string | null;
          note_moyenne: number;
          nb_avis: number;
          etablissement_id: string | null;
          commune: string | null;
          quartier: string | null;
          photo_url: string | null;
          localisation: string | null;
          horizon_reservation_mois: number | null;
          utilisateurs: { nom: string | null; prenom: string | null } | null;
          specialites: { nom: string } | null;
          villes: { nom: string } | null;
          medecin_assurances: { assurances: { libelle: string } | null }[];
          horaires_types: { jour_semaine: number; heure_debut: string; heure_fin: string }[];
          tarifs_medecin: { libelle: string; montant: number; position: number; lieu: string }[];
        };

        const prenom = ligne.utilisateurs?.prenom ?? "";
        const nom = ligne.utilisateurs?.nom ?? "";
        const joursOuverts = new Set(ligne.horaires_types?.map((h) => h.jour_semaine) ?? []);
        const joursFermes = [0, 1, 2, 3, 4, 5, 6].filter((j) => !joursOuverts.has(j));

        const jours = resumeJours(ligne.horaires_types ?? []);
        const detail = resumeHeures(ligne.horaires_types ?? []);

        const GRADIENTS = [
          "linear-gradient(135deg,#E08E45,#C0392B)",
          "linear-gradient(135deg,#2E9CCA,#15506B)",
          "linear-gradient(135deg,#16A085,#0E6655)",
          "linear-gradient(135deg,#6C5CE7,#341F97)",
          "linear-gradient(135deg,#1E7B45,#15506B)",
          "linear-gradient(135deg,#7A5BB5,#15506B)",
        ];

        function empreinte(texte: string): number {
          let h = 0;
          for (let i = 0; i < texte.length; i++) h = (Math.imul(h, 31) + texte.charCodeAt(i)) | 0;
          return Math.abs(h);
        }

        const gradient = GRADIENTS[empreinte(medecinId) % GRADIENTS.length];

        const aujourdHui = new Date().getDay();
        const ouvertAujourdHui = joursOuverts.has(aujourdHui);
        let prochainJour = aujourdHui;
        for (let i = 1; i <= 7 && !joursOuverts.has(prochainJour); i++) prochainJour = (aujourdHui + i) % 7;

        medecin = {
          id: medecinId,
          estVerifie: ligne.statut === "valide",
          civilite: (ligne.civilite === "Pr" ? "Pr" : "Dr") as "Dr" | "Pr",
          genre:
            ligne.genre === "femme" || ligne.genre === "homme"
              ? (ligne.genre as "femme" | "homme")
              : null,
          prenom,
          nom,
          initiales: `${prenom.charAt(0)}${nom.charAt(0)}`.toUpperCase() || "DR",
          gradient,
          photoUrl: ligne.photo_url ?? null,
          specialite: ligne.specialites?.nom ?? "Médecine générale",
          etablissementId: ligne.etablissement_id ?? "",
          /* L'espace professionnel ne se sert pas du nom de l'établissement
             — il ne fait jamais de recherche publique. Le champ existe pour
             le modèle commun ; /espace-medecin/profil lit le sien
             directement via `chargerEtablissementParId`. */
          etablissementNom: "",
          ville: ligne.villes?.nom ?? "",
          commune: ligne.commune ?? "",
          quartier: ligne.quartier ?? "",
          numeroOrdre: ligne.numero_ordre ?? "",
          rccm: ligne.rccm ?? "",
          visiteDomicile: ligne.visite_domicile ?? false,
          zoneDomicile: ligne.zone_domicile ?? "",
          anneesExperience: ligne.annees_experience ?? 0,
          tarifConsultation: ligne.tarif_consultation ?? 0,
          tarifs: [...(ligne.tarifs_medecin ?? [])]
            .sort((a, b) => a.position - b.position)
            .map((t) => ({ libelle: t.libelle, montant: t.montant, lieu: lieuTarif(t.lieu) })),
          note: Number(ligne.note_moyenne) || 0,
          nbAvis: ligne.nb_avis,
          disponibilite: ouvertAujourdHui
            ? { type: "aujourdhui", label: "Dispo aujourd'hui" }
            : { type: "bientot", label: joursOuverts.size ? JOURS_NOMS[prochainJour] : "Sur demande" },
          telephoneSecretariat: ligne.telephone_secretariat ?? "",
          aPropos: ligne.presentation ?? "",
          soinsEtActes: ligne.soins_et_actes ?? [],
          diplomes: ligne.diplomes ?? [],
          parcours: ligne.parcours ?? [],
          langues: ligne.langues ?? [],
          assurances: ligne.medecin_assurances?.map((a) => a.assurances?.libelle ?? "").filter(Boolean) ?? [],
          horaires: { jours, detail },
          horairesSemaine: horairesParJour(ligne.horaires_types ?? []),
          joursFermes,
          horizonReservationMois: ligne.horizon_reservation_mois ?? 2,
          plages: ligne.horaires_types ?? [],
          localisation: ligne.localisation ?? "",
        };
      }

      return {
        chargement: false,
        role: u.role,
        medecinId,
        medecin,
        permissions,
        utilisateur: { nom: u.nom ?? "", prenom: u.prenom ?? "" },
      };
    }
  }
}, (contexte) => contexte.medecin !== null, secoursLocal<ContextePro>("contexte"));

export function useContextePro(): ContextePro {
  const { valeur, chargement } = ressourceContextePro.useValeur();
  // `chargement` fait foi : une valeur partielle est une avance, pas une réponse.
  return valeur ? { ...valeur, chargement } : { ...CONTEXTE_VIDE, chargement };
}

/** À appeler après une écriture qui change le profil du praticien. */
export function oublierContextePro() {
  ressourceContextePro.invalider();
}

/** Relit le profil du praticien sans vider les écrans ouverts. */
export function relireContextePro() {
  ressourceContextePro.rafraichir();
}

/* ===== Agenda du médecin (créneaux + rendez-vous réels) ===== */

export interface CreneauAgenda {
  heure: string;
  statut: EtatCreneau;
  rdvId?: string;
  patient?: string;
  motif?: string;
  statutRdv?: StatutRdv;
  /** « domicile » quand le patient a demandé une visite chez lui. */
  lieu?: "cabinet" | "domicile";
  adresseDomicile?: string;
  /** Le rendez-vous au complet, pour l'écran de détail de l'agenda. */
  rdv?: RdvAgenda;
}

/**
 * Un rendez-vous tel que l'agenda du praticien a besoin de le montrer :
 * bénéficiaire nommé, contact déjà résolu (pour un proche, c'est le titulaire
 * du compte qu'on joint) et clé de dossier prête à ouvrir.
 */
export interface RdvAgenda {
  id: string;
  date: string;
  heure: string;
  motif: string;
  statut: StatutRdv;
  lieu: "cabinet" | "domicile";
  adresseDomicile: string;
  beneficiaire: string;
  /** Clé du dossier patient : « c-… » compte, « p-… » proche, « s-… » sans compte. */
  cle: string;
  typeFiche: PatientCabinet["type"];
  telephone: string;
  email: string;
  dateNaissance: string | null;
  /** Titulaire du compte quand le rendez-vous est pris pour un proche. */
  titulaire: string;
  lien: string;
  source: string;
  creeLe: string;
  motifAnnulation: string;
}

interface LigneRdvPro {
  id: string;
  date: string;
  heure: string;
  motif: string | null;
  statut: StatutRdv;
  patient_id: string | null;
  proche_id: string | null;
  patient_sans_compte_id: string | null;
  lieu: string | null;
  adresse_domicile: string | null;
  source: string | null;
  cree_le: string;
  motif_annulation: string | null;
  patients: {
    date_naissance: string | null;
    utilisateurs: ContactUtilisateur | null;
  } | null;
  proches: {
    nom: string;
    prenom: string;
    lien: string;
    date_naissance: string | null;
    patients: { utilisateurs: ContactUtilisateur | null } | null;
  } | null;
  patients_sans_compte: { nom: string; prenom: string; telephone: string | null } | null;
}

interface ContactUtilisateur {
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
}

const SELECTION_RDV_PRO = `
  id, date, heure, motif, statut, patient_id, proche_id, patient_sans_compte_id, lieu, adresse_domicile,
  source, cree_le, motif_annulation,
  patients ( date_naissance, utilisateurs ( nom, prenom, telephone, email ) ),
  proches ( nom, prenom, lien, date_naissance, patients ( utilisateurs ( nom, prenom, telephone, email ) ) ),
  patients_sans_compte ( nom, prenom, telephone )
`;

function nomBeneficiaire(l: LigneRdvPro): string {
  if (l.proches) return `${l.proches.prenom} ${l.proches.nom}`;
  if (l.patients_sans_compte) return `${l.patients_sans_compte.prenom} ${l.patients_sans_compte.nom}`;
  const u = l.patients?.utilisateurs;
  if (u) return `${u.prenom ?? ""} ${u.nom ?? ""}`.trim();
  return "Patient";
}

/** Ligne Supabase → rendez-vous d'agenda, contacts et clé de dossier résolus. */
function versRdvAgenda(l: LigneRdvPro): RdvAgenda {
  const typeFiche: PatientCabinet["type"] = l.proche_id
    ? "proche"
    : l.patient_sans_compte_id
      ? "sans_compte"
      : "compte";
  // Un proche n'a ni téléphone ni e-mail à lui : c'est le titulaire du compte
  // qu'on appelle, jamais l'enfant.
  const contact =
    typeFiche === "proche"
      ? (l.proches?.patients?.utilisateurs ?? null)
      : (l.patients?.utilisateurs ?? null);
  const titulaire =
    typeFiche === "proche"
      ? `${l.proches?.patients?.utilisateurs?.prenom ?? ""} ${l.proches?.patients?.utilisateurs?.nom ?? ""}`.trim()
      : "";

  return {
    id: l.id,
    date: l.date,
    heure: l.heure,
    motif: l.motif ?? "",
    statut: l.statut,
    lieu: l.lieu === "domicile" ? "domicile" : "cabinet",
    adresseDomicile: l.adresse_domicile ?? "",
    beneficiaire: nomBeneficiaire(l),
    cle:
      typeFiche === "proche"
        ? `p-${l.proche_id}`
        : typeFiche === "sans_compte"
          ? `s-${l.patient_sans_compte_id}`
          : `c-${l.patient_id}`,
    typeFiche,
    telephone: contact?.telephone ?? l.patients_sans_compte?.telephone ?? "",
    email: contact?.email ?? "",
    dateNaissance: l.proches?.date_naissance ?? l.patients?.date_naissance ?? null,
    titulaire,
    lien: l.proches?.lien ?? "",
    source: l.source ?? "en_ligne",
    creeLe: l.cree_le,
    motifAnnulation: l.motif_annulation ?? "",
  };
}

/** La grille d'un jour : créneaux ouverts, fermés, ou pris par l'un de ces rendez-vous. */
export function creneauxDuJour(
  dateISO: string,
  rdvs: Pick<RdvAgenda, "id" | "date" | "heure" | "motif" | "statut" | "lieu" | "beneficiaire">[],
  plages: { jour_semaine: number; heure_debut: string; heure_fin: string }[],
  exceptions: Map<string, EtatCreneau>,
  absences: PeriodeAbsence[]
): CreneauAgenda[] {
  return HEURES_JOURNEE.map((heure) => {
    const rdv = rdvs.find((r) => r.date === dateISO && r.heure === heure && r.statut !== "annule");
    if (!rdv) return { heure, statut: statutCreneau(plages, exceptions, dateISO, heure, absences) };
    return {
      heure, statut: "reserve", rdvId: rdv.id, patient: rdv.beneficiaire, motif: rdv.motif || "Consultation",
      statutRdv: rdv.statut, lieu: rdv.lieu,
    };
  });
}

/**
 * Créneaux et rendez-vous du praticien sur une fenêtre glissante.
 *
 * `joursAvance` et `joursRecul` bornent la lecture : un agenda tenu depuis
 * deux ans ne se charge pas d'un bloc. L'écran qui laisse naviguer loin (Mon
 * agenda) élargit sa fenêtre à mesure — sans quoi une journée hors fenêtre
 * s'afficherait entièrement libre, ce qui est faux et non « vide ».
 */
/* Références stables, rendues tant que l'agenda demandé n'est pas arrivé. */
const AUCUNE_PLAGE_PRO: { jour_semaine: number; heure_debut: string; heure_fin: string }[] = [];
const AUCUNE_EXCEPTION_PRO = new Map<string, EtatCreneau>();
const AUCUN_RDV: RdvAgenda[] = [];
const AUCUNE_ABSENCE: PeriodeAbsence[] = [];

export function useAgenda(
  medecinId: string | undefined,
  joursAvance = 30,
  joursRecul = 90
): {
  chargement: boolean;
  /** Une des lectures a échoué : une liste vide ne veut alors rien dire. */
  erreur: boolean;
  creneauxJour: (dateISO: string) => CreneauAgenda[];
  rdvs: RdvAgenda[];
  recharger: () => void;
} {
  const [version, setVersion] = useState(0);
  const [charge, setCharge] = useState<{
    cle: string;
    plages: { jour_semaine: number; heure_debut: string; heure_fin: string }[];
    exceptions: Map<string, EtatCreneau>;
    rdvs: RdvAgenda[];
    absences: PeriodeAbsence[];
    erreur: boolean;
  } | null>(null);

  // Ce que l'écran demande en ce moment : praticien et amplitude affichée.
  const cle = `${medecinId ?? ""}|${joursRecul}|${joursAvance}|${version}`;

  useEffect(() => {
    if (!medecinId) return;
    let actif = true;
    const supabase = creerClientNavigateur();
    const debut = versISO(new Date(Date.now() - joursRecul * 86400000));
    const fin = versISO(new Date(Date.now() + joursAvance * 86400000));
    Promise.all([
      supabase.from("horaires_types").select("jour_semaine, heure_debut, heure_fin").eq("medecin_id", medecinId),
      supabase.from("creneaux_exceptions").select("date, heure, etat").eq("medecin_id", medecinId).gte("date", debut).lte("date", fin),
      // Un an de rendez-vous peut dépasser le plafond d'une réponse : les plus
      // lointains, demandes à confirmer comprises, manqueraient sans un mot.
      lireTout<LigneRdvPro>((de, a) =>
        supabase.from("rendez_vous").select(SELECTION_RDV_PRO).eq("medecin_id", medecinId).gte("date", debut).lte("date", fin)
          .order("date").order("heure").order("id").range(de, a)
      ).then((data) => ({ data, error: null }), (error: unknown) => ({ data: [] as LigneRdvPro[], error })),
      // Les congés ferment des journées entières : sans eux, la grille du
      // praticien montrerait ouvert ce que la fiche publique annonce fermé
      // (elle, passe par `heures_indisponibles`, qui les applique en base).
      supabase
        .from("absences")
        .select("date_debut, date_fin, jour_semaine, heure_debut, heure_fin")
        .eq("medecin_id", medecinId),
    ]).then(([p, e, r, a]) => {
      if (!actif) return;
      const map = new Map<string, EtatCreneau>();
      for (const x of e.data ?? []) map.set(`${x.date}|${x.heure.slice(0, 5)}`, x.etat as EtatCreneau);
      setCharge({
        cle,
        plages: p.data ?? [],
        exceptions: map,
        rdvs: r.data.map((l) => versRdvAgenda({ ...l, heure: l.heure.slice(0, 5) })),
        absences: (a.data ?? []) as PeriodeAbsence[],
        erreur: !!(p.error || e.error || r.error || a.error),
      });
    });
    return () => {
      actif = false;
    };
  }, [cle, medecinId, joursAvance, joursRecul]);

  /*
   * « En cours de chargement » est DÉDUIT, non tenu à jour : ce qu'on a en
   * mémoire ne répond pas encore à ce qui est demandé. Le poser en tête
   * d'effet faisait rendre deux fois à chaque changement d'amplitude.
   */
  const aJour = charge?.cle === cle;
  const chargement = !aJour;
  const plages = aJour ? charge.plages : AUCUNE_PLAGE_PRO;
  const exceptions = aJour ? charge.exceptions : AUCUNE_EXCEPTION_PRO;
  const rdvs = aJour ? charge.rdvs : AUCUN_RDV;
  const absences = aJour ? charge.absences : AUCUNE_ABSENCE;

  const creneauxJour = (dateISO: string): CreneauAgenda[] => {
    const parId = new Map(rdvs.map((r) => [r.id, r]));
    return creneauxDuJour(dateISO, rdvs, plages, exceptions, absences).map((c) => {
      const rdv = c.rdvId ? parId.get(c.rdvId) : undefined;
      return rdv ? { ...c, adresseDomicile: rdv.adresseDomicile, rdv } : c;
    });
  };

  return {
    chargement, erreur: aJour && charge.erreur, creneauxJour, rdvs, recharger: () => setVersion((v) => v + 1),
  };
}

/* ===== Patients du jour (panneau latéral de la fiche patient) ===== */

/** Un patient attendu aujourd'hui, tel que le panneau de la fiche le montre. */
export interface PatientDuJour {
  /** Clé du dossier : « c-… », « p-… » ou « s-… ». */
  cle: string;
  rdvId: string;
  heure: string;
  nom: string;
  prenom: string;
  dateNaissance: string | null;
  statut: RdvAgenda["statut"];
  gradient: string;
  /** Nombre de rendez-vous du patient aujourd'hui (≥ 1). */
  nbRdv: number;
}

/** Une ligne brute de la journée, avant dédoublonnage par patient. */
interface LignePatientJour {
  cle: string;
  rdvId: string;
  heure: string;
  nom: string;
  prenom: string;
  dateNaissance: string | null;
  statut: RdvAgenda["statut"];
}

/**
 * Patients ayant rendez-vous aujourd'hui avec le praticien, dans l'ordre de
 * la journée. Lecture seule, sur la même sélection que l'agenda — mêmes
 * règles d'accès, rien de nouveau côté base. Les rendez-vous annulés sont
 * écartés ; un patient vu plusieurs fois dans la journée n'apparaît qu'une
 * fois. La ligne porte alors `nbRdv` (combien de RDV ce jour) et, par défaut,
 * son PREMIER horaire — sauf si `rdvActif` désigne l'un de ses rendez-vous :
 * la ligne montre alors CE rendez-vous (l'heure réellement ouverte depuis une
 * carte de tableau de bord), au lieu d'écraser le choix sur le plus matinal.
 * La liste se relit quand l'onglet redevient visible : la journée bouge.
 */
export function usePatientsDuJour(
  medecinId: string | undefined,
  rdvActif?: string
): {
  patients: PatientDuJour[];
  chargement: boolean;
  /** Dernière lecture échouée : la liste est vide faute de réponse, ou périmée. */
  erreur: boolean;
  recharger: () => void;
} {
  const [charge, setCharge] = useState<{ cle: string; lignes: LignePatientJour[] } | null>(null);
  const [echec, setEchec] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const cle = `${medecinId ?? ""}|${version}`;

  useEffect(() => {
    const relire = () => {
      if (document.visibilityState === "visible") setVersion((v) => v + 1);
    };
    document.addEventListener("visibilitychange", relire);
    return () => document.removeEventListener("visibilitychange", relire);
  }, []);

  useEffect(() => {
    if (!medecinId) return;
    let actif = true;
    creerClientNavigateur()
      .from("rendez_vous")
      .select(SELECTION_RDV_PRO)
      .eq("medecin_id", medecinId)
      .eq("date", versISO(new Date()))
      .neq("statut", "annule")
      .order("heure")
      .then(({ data, error }) => {
        if (!actif) return;
        if (error) return setEchec(cle);
        const lignes: LignePatientJour[] = [];
        for (const l of (data ?? []) as unknown as LigneRdvPro[]) {
          const r = versRdvAgenda({ ...l, heure: l.heure.slice(0, 5) });
          const u = l.patients?.utilisateurs;
          const [prenom, nom] = l.proches
            ? [l.proches.prenom, l.proches.nom]
            : l.patients_sans_compte
              ? [l.patients_sans_compte.prenom, l.patients_sans_compte.nom]
              : [u?.prenom ?? "", u?.nom ?? ""];
          lignes.push({
            cle: r.cle,
            rdvId: r.id,
            heure: r.heure,
            nom: nom ?? "",
            prenom: prenom ?? "",
            dateNaissance: r.dateNaissance,
            statut: r.statut,
          });
        }
        setCharge({ cle, lignes });
      });
    return () => {
      actif = false;
    };
  }, [cle, medecinId]);

  /*
   * Dédoublonnage DÉRIVÉ (pas refait à chaque fetch) : changer `rdvActif`
   * recalcule l'affichage sans relire la base. Les lignes sont déjà triées
   * par heure, donc la première vue d'un dossier est son horaire le plus tôt ;
   * on la remplace par le rendez-vous actif quand il concerne ce dossier.
   */
  const patients = useMemo<PatientDuJour[]>(() => {
    const lignes = charge?.lignes ?? [];
    const compte = new Map<string, number>();
    for (const l of lignes) compte.set(l.cle, (compte.get(l.cle) ?? 0) + 1);
    const vus = new Set<string>();
    const liste: PatientDuJour[] = [];
    for (const premier of lignes) {
      if (vus.has(premier.cle)) continue;
      vus.add(premier.cle);
      const actif = rdvActif
        ? lignes.find((x) => x.cle === premier.cle && x.rdvId === rdvActif)
        : undefined;
      const repr = actif ?? premier;
      liste.push({ ...repr, nbRdv: compte.get(premier.cle) ?? 1, gradient: gradientPour(premier.cle) });
    }
    return liste;
  }, [charge, rdvActif]);

  /* Pendant une relecture, la liste déjà affichée reste : pas de clignotement. */
  const erreur = echec === cle;
  return { patients, chargement: charge === null && !erreur, erreur, recharger: () => setVersion((v) => v + 1) };
}

/**
 * Bascule ouvert ↔ fermé d'un créneau (règle C.4.3 : un réservé est verrouillé).
 *
 * Un créneau passé l'est aussi : ouvrir ou fermer une case d'hier ne change
 * rien pour personne — plus aucun patient ne peut y réserver — mais réécrit
 * l'agenda tel qu'il a été tenu. La grille les grise déjà ; ce garde-fou
 * couvre les autres appels (clic sur une page qui a vieilli, appel direct).
 */
export async function basculerCreneau(
  medecinId: string,
  dateISO: string,
  heure: string,
  statutActuel: EtatCreneau
): Promise<{ erreur?: string }> {
  if (statutActuel === "reserve") return { erreur: "Créneau réservé — annulez d'abord le rendez-vous." };
  if (creneauPasse(dateISO, heure)) return { erreur: "Créneau passé — il n'est plus modifiable." };
  const nouveau = statutActuel === "ouvert" ? "ferme" : "ouvert";
  const { error } = await creerClientNavigateur()
    .from("creneaux_exceptions")
    .upsert(
      { medecin_id: medecinId, date: dateISO, heure, etat: nouveau },
      { onConflict: "medecin_id,date,heure" }
    );
  return error ? { erreur: error.message } : {};
}

/*
 * `majStatutRdv` vivait ici : un passe-partout qui écrivait n'importe lequel
 * des six statuts depuis le navigateur. Elle est supprimée, et pas seulement
 * parce qu'elle n'avait plus d'appelant — c'est par elle qu'un rendez-vous
 * s'annulait sans motif, et que « confirmer » se faisait sans prévenir le
 * patient. Chaque geste a maintenant son chemin, qui porte ses garanties :
 *
 *   confirmer → confirmerRdvMedecin()  (route serveur : statut + SMS/courriel)
 *   annuler   → annulerRdvMedecin()    (motif obligatoire)
 *   présence  → qualifierRdv() / marquerAbsentRdv()  (transitions + journal)
 */

/**
 * Annulation par le praticien (ou son assistant), avec le motif.
 *
 * Le motif n'est pas décoratif : c'est la première chose que demandera celui
 * qui reprendra le dossier — patient décommandé, praticien absent ou erreur de
 * saisie ne se traitent pas pareil. Le trigger `rdv_notifie` (migration 0013)
 * prévient le patient ; rien n'est effacé, la ligne reste au dossier.
 */
export async function annulerRdvMedecin(rdvId: string, motif: string): Promise<{ erreur?: string }> {
  const propre = motif.trim();
  if (!propre) return { erreur: "Indiquez le motif de l’annulation." };
  const { error } = await creerClientNavigateur()
    .from("rendez_vous")
    .update({ statut: "annule", motif_annulation: propre })
    .eq("id", rdvId);
  return error ? { erreur: error.message } : {};
}

export async function reprogrammerRdv(rdvId: string, date: string, heure: string): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur().from("rendez_vous").update({ date, heure }).eq("id", rdvId);
  if (estCreneauPris(error)) return { erreur: "Ce créneau vient d'être réservé. Choisissez-en un autre." };
  return error ? { erreur: error.message } : {};
}

/* ===== Patients du cabinet ===== */

export interface PatientCabinet {
  id: string;
  type: "compte" | "proche" | "sans_compte";
  prenom: string;
  nom: string;
  telephone: string;
  derniereVisite: string;
  gradient: string;
}

const GRADIENTS = [
  "linear-gradient(135deg,#2E9CCA,#15506B)",
  "linear-gradient(135deg,#E08E45,#C0392B)",
  "linear-gradient(135deg,#1E7B45,#15506B)",
  "linear-gradient(135deg,#7A5BB5,#15506B)",
  "linear-gradient(135deg,#16A085,#0E6655)",
];

const gradientPour = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return GRADIENTS[Math.abs(h) % GRADIENTS.length];
};

/* Référence stable, tant que la liste n'est pas arrivée. */
const AUCUN_PATIENT: PatientCabinet[] = [];

export function usePatientsCabinet(medecinId: string | undefined): {
  patients: PatientCabinet[];
  chargement: boolean;
  /** Une des lectures a échoué : une liste vide ne veut alors rien dire. */
  erreur: boolean;
  recharger: () => void;
} {
  const [charge, setCharge] = useState<{ patients: PatientCabinet[]; erreur: boolean } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!medecinId) return;
    let actif = true;
    (async () => {
      const supabase = creerClientNavigateur();
      const [{ data: rdvs, error: erreurRdvs }, { data: sansCompte, error: erreurFiches }] = await Promise.all([
        supabase
          .from("rendez_vous")
          .select(`date, patient_id, proche_id, patient_sans_compte_id,
                   patients ( id, utilisateurs ( nom, prenom, telephone ) ),
                   proches ( id, nom, prenom )`)
          .eq("medecin_id", medecinId)
          .order("date", { ascending: false }),
        supabase.from("patients_sans_compte").select("id, nom, prenom, telephone, cree_le").eq("medecin_id", medecinId),
      ]);
      if (!actif) return;
      const vus = new Map<string, PatientCabinet>();
      type U = { nom: string | null; prenom: string | null; telephone: string | null };
      type Pa = { id: string; utilisateurs: U | null };
      type P = { id: string; nom: string; prenom: string };
      for (const r of (rdvs ?? []) as unknown as { date: string; patients: Pa | null; proches: P | null }[]) {
        const pa = r.patients;
        const p = r.proches;
        const cle = pa ? `c-${pa.id}` : p ? `p-${p.id}` : null;
        if (!cle || vus.has(cle)) continue;
        vus.set(cle, {
          id: cle,
          type: pa ? "compte" : "proche",
          prenom: (pa ? pa.utilisateurs?.prenom : p?.prenom) ?? "",
          nom: (pa ? pa.utilisateurs?.nom : p?.nom) ?? "",
          telephone: pa?.utilisateurs?.telephone ?? "",
          derniereVisite: r.date,
          gradient: gradientPour(cle),
        });
      }
      for (const s of sansCompte ?? []) {
        vus.set(`s-${s.id}`, {
          id: `s-${s.id}`,
          type: "sans_compte",
          prenom: s.prenom,
          nom: s.nom,
          telephone: s.telephone ?? "",
          derniereVisite: "Fiche cabinet",
          gradient: gradientPour(s.id),
        });
      }
      setCharge({ patients: [...vus.values()], erreur: !!(erreurRdvs || erreurFiches) });
    })();
    return () => {
      actif = false;
    };
  }, [medecinId, version]);

  return {
    patients: charge?.patients ?? AUCUN_PATIENT, chargement: charge === null, erreur: !!charge?.erreur,
    recharger: () => setVersion((v) => v + 1),
  };
}

/* ===== Recherche paginée des patients (RPC patients_du_medecin) ===== */

export interface PatientListe {
  /** Clé préfixée : « c-… » compte, « p-… » proche, « s-… » sans compte. */
  cle: string;
  type: PatientCabinet["type"];
  nom: string;
  prenom: string;
  telephone: string;
  dateNaissance: string | null;
  derniereVisite: string | null;
  prochaineVisite: string | null;
  nbRdv: number;
  gradient: string;
}

interface LignePatientRpc {
  cle: string;
  type_fiche: PatientCabinet["type"];
  nom: string;
  prenom: string;
  telephone: string;
  date_naissance: string | null;
  derniere_visite: string | null;
  prochaine_visite: string | null;
  nb_rdv: number;
  total: number;
}

export const PAR_PAGE = 20;

/**
 * Patients du médecin connecté : filtre, tri et pagination côté SQL.
 *
 * `usePatientsCabinet` ramenait TOUS les rendez-vous pour reconstruire la
 * liste dans le navigateur ; au-delà de quelques dizaines de patients, la
 * requête devient lourde et la recherche impossible à faire porter sur la
 * date de naissance. La RPC répond avec le total sur chaque ligne, une seule
 * requête suffit donc pour la page et le compteur.
 */
export function useRecherchePatients(
  recherche: string,
  page: number
): { patients: PatientListe[]; total: number; chargement: boolean; erreur: boolean; recharger: () => void } {
  // La clé de requête vit dans l'état : `chargement` s'en déduit, sans
  // setState en tête d'effet (interdit par le linter React).
  const [resultat, setResultat] = useState<{
    cle: string;
    patients: PatientListe[];
    total: number;
    erreur: boolean;
  } | null>(null);
  const [version, setVersion] = useState(0);
  const cle = `${recherche}#${page}#${version}`;

  useEffect(() => {
    let actif = true;
    creerClientNavigateur()
      .rpc("patients_du_medecin", {
        p_recherche: recherche,
        p_limite: PAR_PAGE,
        p_decalage: page * PAR_PAGE,
      })
      .then(({ data, error }) => {
        if (!actif) return;
        const lignes = (data ?? []) as LignePatientRpc[];
        setResultat({
          cle,
          erreur: !!error,
          total: lignes[0]?.total ?? 0,
          patients: lignes.map((l) => ({
            cle: l.cle,
            type: l.type_fiche,
            nom: l.nom,
            prenom: l.prenom,
            telephone: l.telephone,
            dateNaissance: l.date_naissance,
            derniereVisite: l.derniere_visite,
            prochaineVisite: l.prochaine_visite,
            nbRdv: Number(l.nb_rdv),
            gradient: gradientPour(l.cle),
          })),
        });
      });
    return () => {
      actif = false;
    };
  }, [cle, recherche, page]);

  const aJour = resultat?.cle === cle;
  return {
    patients: aJour ? resultat.patients : [],
    total: aJour ? resultat.total : 0,
    chargement: !aJour,
    erreur: aJour && resultat.erreur,
    recharger: () => setVersion((v) => v + 1),
  };
}

/* ===== Dossier d'un patient ===== */

export interface RdvDossier {
  id: string;
  date: string;
  heure: string;
  motif: string;
  statut: string;
}

/**
 * Les quelques éléments qu'on relit AVANT de prescrire (migration 0063).
 * Ce ne sont pas des notes de consultation : les allergies ont leur propre
 * champ, en liste, parce que noyées dans un paragraphe elles se ratent.
 */
export interface InfosMedicales {
  groupeSanguin: string | null;
  allergies: string[];
  antecedents: string;
  traitements: string;
  majLe: string | null;
}

export const INFOS_MEDICALES_VIDES: InfosMedicales = {
  groupeSanguin: null,
  allergies: [],
  antecedents: "",
  traitements: "",
  majLe: null,
};

export const GROUPES_SANGUINS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

export interface DossierPatient {
  cle: string;
  type: PatientCabinet["type"];
  nom: string;
  prenom: string;
  telephone: string;
  email: string;
  dateNaissance: string | null;
  genre: string | null;
  ville: string;
  /** Titulaire du compte, quand la fiche est celle d'un proche. */
  titulaire: string;
  lien: string;
  gradient: string;
  rdvs: RdvDossier[];
  /**
   * `null` = la lecture a ÉCHOUÉ, on ne sait rien du patient. À ne jamais
   * confondre avec INFOS_MEDICALES_VIDES, qui veut dire « rien de renseigné ».
   */
  infos: InfosMedicales | null;
}

/** Découpe une clé « c-<uuid> » en son type et son identifiant. */
export function lirePatientCle(cle: string): {
  type: PatientCabinet["type"];
  id: string;
} {
  const prefixe = cle.slice(0, 1);
  return {
    type: prefixe === "c" ? "compte" : prefixe === "p" ? "proche" : "sans_compte",
    id: cle.slice(2),
  };
}

/** Le bloc médical d'un bénéficiaire ; `null` si la lecture a échoué. */
async function lireInfosMedicales(cle: string): Promise<InfosMedicales | null> {
  const { type, id } = lirePatientCle(cle);
  const { data, error } = await creerClientNavigateur()
    .from("infos_medicales")
    .select("groupe_sanguin, allergies, antecedents, traitements, maj_le")
    .eq(colonneBeneficiaire(type), id)
    .maybeSingle();
  if (error) return null;
  if (!data) return INFOS_MEDICALES_VIDES;
  return {
    groupeSanguin: data.groupe_sanguin,
    allergies: data.allergies ?? [],
    antecedents: data.antecedents ?? "",
    traitements: data.traitements ?? "",
    majLe: data.maj_le,
  };
}

export function useDossierPatient(
  cle: string,
  medecinId: string | undefined
): {
  dossier: DossierPatient | null;
  /** Identité et bloc médical : ce qui remplit la carte du patient. */
  chargement: boolean;
  /** Identité non lue : à ne pas confondre avec un patient introuvable. */
  erreur: boolean;
  /** Les rendez-vous arrivent après, sans retenir le reste de la fiche. */
  chargementRdvs: boolean;
  /** Rendez-vous non lus : `dossier.rdvs` est vide faute de réponse. */
  erreurRdvs: boolean;
  recharger: () => void;
  /** Relit les seuls rendez-vous : identité et saisies en cours restent en place. */
  rechargerRdvs: () => void;
  /** Relit le seul bloc médical : une ordonnance en cours de saisie reste ouverte. */
  relireInfos: () => Promise<void>;
} {
  const [resultat, setResultat] = useState<{ cle: string; dossier: DossierPatient | null; erreur: boolean } | null>(
    null
  );
  const [version, setVersion] = useState(0);
  const cleRequete = `${cle}#${version}`;

  /*
   * Deux effets, et c'est tout l'objet de la découpe : QUI est ce patient et
   * ce qu'il faut savoir avant de prescrire ne dépendent pas du praticien —
   * seuls ses rendez-vous en dépendent. Les demander ensemble faisait
   * attendre l'identité derrière l'identifiant du médecin, lui-même derrière
   * une requête à six jointures : la fiche restait sur « Chargement… »
   * plus de deux secondes, alors que les documents, eux, s'affichaient tout
   * de suite puisqu'ils ne dépendaient de rien.
   */
  useEffect(() => {
    let actif = true;
    (async () => {
      const supabase = creerClientNavigateur();
      const { type, id } = lirePatientCle(cle);

      let base: Omit<DossierPatient, "rdvs" | "infos"> | null = null;
      let erreur = false;
      if (type === "compte") {
        const { data, error } = await supabase
          .from("patients")
          .select("id, date_naissance, genre, quartier, utilisateurs ( nom, prenom, telephone, email ), villes ( nom )")
          .eq("id", id)
          .maybeSingle();
        erreur = !!error;
        const u = data?.utilisateurs as unknown as
          | { nom: string | null; prenom: string | null; telephone: string | null; email: string }
          | null;
        if (data) {
          base = {
            cle, type, nom: u?.nom ?? "", prenom: u?.prenom ?? "",
            telephone: u?.telephone ?? "", email: u?.email ?? "",
            dateNaissance: data.date_naissance, genre: data.genre,
            ville: (data.villes as unknown as { nom: string } | null)?.nom ?? "",
            titulaire: "", lien: "", gradient: gradientPour(cle),
          };
        }
      } else if (type === "proche") {
        const { data, error } = await supabase
          .from("proches")
          .select("id, nom, prenom, lien, date_naissance, genre, patients ( utilisateurs ( nom, prenom, telephone, email ) )")
          .eq("id", id)
          .maybeSingle();
        erreur = !!error;
        const t = (data?.patients as unknown as { utilisateurs: { nom: string | null; prenom: string | null; telephone: string | null; email: string } | null } | null)?.utilisateurs;
        if (data) {
          base = {
            cle, type, nom: data.nom, prenom: data.prenom,
            telephone: t?.telephone ?? "", email: t?.email ?? "",
            dateNaissance: data.date_naissance, genre: data.genre, ville: "",
            titulaire: `${t?.prenom ?? ""} ${t?.nom ?? ""}`.trim(),
            lien: data.lien, gradient: gradientPour(cle),
          };
        }
      } else {
        const { data, error } = await supabase
          .from("patients_sans_compte")
          .select("id, nom, prenom, telephone")
          .eq("id", id)
          .maybeSingle();
        erreur = !!error;
        if (data) {
          base = {
            cle, type, nom: data.nom, prenom: data.prenom,
            telephone: data.telephone ?? "", email: "", dateNaissance: null,
            genre: null, ville: "", titulaire: "", lien: "", gradient: gradientPour(cle),
          };
        }
      }

      const infos = await lireInfosMedicales(cle);

      if (!actif) return;
      setResultat({
        cle: cleRequete,
        erreur,
        dossier: base
          ? {
              ...base,
              rdvs: [],
              infos,
            }
          : null,
      });
    })();
    return () => {
      actif = false;
    };
  }, [cle, cleRequete]);

  /* Les rendez-vous, dès que l'identifiant du praticien est connu. Ils
     arrivent dans leur propre état : la carte d'identité n'a pas à les
     attendre, et la liste affiche ses propres squelettes. */
  const [rdvs, setRdvs] = useState<{ cle: string; liste: RdvDossier[]; erreur: boolean } | null>(null);
  const [versionRdvs, setVersionRdvs] = useState(0);
  const cleRdv = `${cle}#${medecinId}#${version}#${versionRdvs}`;

  useEffect(() => {
    if (!medecinId) return;
    let actif = true;
    (async () => {
      const { type, id } = lirePatientCle(cle);
      const { data, error } = await creerClientNavigateur()
        .from("rendez_vous")
        .select("id, date, heure, motif, statut")
        .eq("medecin_id", medecinId)
        .eq(colonneBeneficiaire(type), id)
        .order("date", { ascending: false })
        .order("heure", { ascending: false });
      if (!actif) return;
      setRdvs({
        cle: cleRdv,
        erreur: !!error,
        liste: (data ?? []).map((r) => ({
          id: r.id,
          date: r.date,
          heure: String(r.heure).slice(0, 5),
          motif: r.motif ?? "",
          statut: r.statut,
        })),
      });
    })();
    return () => {
      actif = false;
    };
  }, [cle, cleRdv, medecinId]);

  async function relireInfos() {
    const infos = await lireInfosMedicales(cle);
    setResultat((r) =>
      r?.cle === cleRequete && r.dossier ? { ...r, dossier: { ...r.dossier, infos } } : r
    );
  }

  const aJour = resultat?.cle === cleRequete;
  const rdvsAJour = rdvs?.cle === cleRdv;
  return {
    dossier: aJour
      ? resultat.dossier && { ...resultat.dossier, rdvs: rdvsAJour ? rdvs.liste : [] }
      : null,
    chargement: !aJour,
    erreur: aJour && resultat.erreur,
    chargementRdvs: !rdvsAJour,
    erreurRdvs: rdvsAJour && rdvs.erreur,
    rechargerRdvs: () => setVersionRdvs((v) => v + 1),
    recharger: () => setVersion((v) => v + 1),
    relireInfos,
  };
}

/** Colonne qui désigne le bénéficiaire, identique dans toutes les tables du dossier. */
const colonneBeneficiaire = (type: PatientCabinet["type"]) =>
  type === "compte" ? "patient_id" : type === "proche" ? "proche_id" : "patient_sans_compte_id";

/* ===== Qualification d'un rendez-vous passé ===== */

/**
 * « Présent » (à l'accueil) ou « honoré » (consultation faite) — les gestes
 * de présence qui n'ont pas à prévenir le patient.
 *
 * Passe par la fonction `qualifier_rdv` et non par un UPDATE direct : c'est
 * elle qui refuse un rendez-vous à venir pour « honoré » (on ne déclare pas
 * honoré ce qui n'a pas eu lieu) ou déjà annulé, qui contrôle les transitions
 * et qui journalise. `correction = true` lève la garde des transitions pour
 * revenir sur une erreur de saisie (voir migration 0075).
 *
 * « Absent » n'est PAS ici : il doit prévenir le patient, et l'envoi ne peut
 * pas partir du navigateur — il passe par `marquerAbsentRdv`.
 */
export async function qualifierRdv(
  rdvId: string,
  statut: "present" | "honore",
  correction = false
): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur().rpc("qualifier_rdv", {
    p_rdv_id: rdvId,
    p_statut: statut,
    p_correction: correction,
  });
  return error ? { erreur: error.message } : {};
}

/**
 * No-show : le patient avait rendez-vous et ne s'est pas présenté.
 *
 * Passe par la route serveur `/api/medecin/rdv/[id]/absent` — et non par la
 * RPC directe — parce qu'elle doit AUSSI prévenir le patient (SMS / e-mail),
 * ce que le navigateur ne peut pas faire. La route écrit le statut via
 * `qualifier_rdv`, puis tente l'envoi : son échec ne remet jamais en cause le
 * statut. `correction` sert à repasser en « absent » un rendez-vous déjà
 * tranché par erreur — c'est un nouveau constat, le patient est re-prévenu.
 */
export async function marquerAbsentRdv(
  rdvId: string,
  options: { correction?: boolean } = {}
): Promise<{ erreur?: string; previenu?: boolean }> {
  const reponse = await fetch(`/api/medecin/rdv/${rdvId}/absent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ correction: options.correction === true }),
  });
  const corps = await reponse.json().catch(() => null);
  if (!reponse.ok) {
    return { erreur: corps?.erreur ?? "Le marquage a échoué." };
  }
  return { previenu: !!corps?.previenu };
}

/**
 * Confirmation d'un rendez-vous par le praticien, SMS compris.
 *
 * `majStatutRdv` écrit bien le statut, et le trigger `rdv_notifie` pose la
 * notification dans l'application — mais le patient ne la verra que s'il
 * ouvre l'application. L'envoi SMS/e-mail, lui, ne peut pas partir du
 * navigateur : `lib/messagerie` lit des secrets et débite un quota. D'où la
 * route serveur, calquée sur celle du centre d'appel.
 */
export async function confirmerRdvMedecin(
  rdvId: string
): Promise<{ erreur?: string; previenu?: boolean }> {
  const reponse = await fetch(`/api/medecin/rdv/${rdvId}/confirmer`, { method: "POST" });
  const corps = await reponse.json().catch(() => null);
  if (!reponse.ok) {
    return { erreur: corps?.erreur ?? "La confirmation a échoué." };
  }
  return { previenu: !!corps?.previenu };
}

/* ===== Informations médicales ===== */

/**
 * Enregistre le bloc médical d'un bénéficiaire. La base vérifie le rôle, la
 * patientèle et le groupe sanguin, et journalise — on ne redouble rien ici.
 */
export async function enregistrerInfosMedicales(
  cle: string,
  infos: InfosMedicales
): Promise<{ erreur?: string }> {
  const { type, id } = lirePatientCle(cle);
  const { error } = await creerClientNavigateur().rpc("enregistrer_infos_medicales", {
    p_patient_id: type === "compte" ? id : null,
    p_proche_id: type === "proche" ? id : null,
    p_sans_compte_id: type === "sans_compte" ? id : null,
    p_groupe_sanguin: infos.groupeSanguin || null,
    p_allergies: infos.allergies,
    p_antecedents: infos.antecedents || null,
    p_traitements: infos.traitements || null,
  });
  return error ? { erreur: error.message } : {};
}

/* ===== Réservation déléguée (spec C.2.3) ===== */

export async function creerRdvDelegue(d: {
  medecinId: string;
  date: string;
  heure: string;
  motif: string;
  source: "cabinet" | "telephone";
  /** Patient existant : id préfixé (c-… compte, p-… proche, s-… sans compte) */
  patientCle?: string;
  /** Fiche minimale à créer (patient sans compte) */
  nouvelleFiche?: { nom: string; prenom: string; telephone: string };
}): Promise<{ erreur?: string }> {
  // Avant tout le reste : un créneau écoulé ne se réserve pas.
  // Même refus que `creer_rdv_centre_appel` (migration 0046) côté admin.
  if (creneauPasse(d.date, d.heure)) return { erreur: "Ce créneau est déjà passé." };
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { erreur: "Session expirée." };
  const { data: u } = await supabase.from("utilisateurs").select("role").eq("id", auth.user.id).single();
  const role = u?.role === "assistant" ? "assistant" : u?.role === "admin" ? "admin" : "medecin";
  const refus = (e: { code?: string; message: string }) => ({
    erreur: estCreneauPris(e) ? "Ce créneau vient d'être réservé." : e.message,
  });

  // Fiche et rendez-vous d'un seul bloc (migration 0107) : un créneau pris
  // entre-temps ne laisse plus derrière lui une fiche sans rendez-vous.
  if (d.nouvelleFiche) {
    const { error } = await supabase.rpc("creer_rdv_nouvelle_fiche", {
      p_medecin_id: d.medecinId,
      p_date: d.date,
      p_heure: d.heure,
      p_motif: d.motif,
      p_source: d.source,
      p_nom: d.nouvelleFiche.nom,
      p_prenom: d.nouvelleFiche.prenom,
      p_telephone: d.nouvelleFiche.telephone,
    });
    return error ? refus(error) : {};
  }

  let patient_id: string | null = null;
  let proche_id: string | null = null;
  let patient_sans_compte_id: string | null = null;

  if (d.patientCle) {
    const [type, ...reste] = d.patientCle.split("-");
    const id = reste.join("-");
    if (type === "c") patient_id = id;
    else if (type === "p") proche_id = id;
    else patient_sans_compte_id = id;
  } else {
    return { erreur: "Choisissez un patient ou créez une fiche." };
  }

  const { error } = await supabase.from("rendez_vous").insert({
    medecin_id: d.medecinId,
    date: d.date,
    heure: d.heure,
    reserve_par: auth.user.id,
    reserve_par_role: role,
    patient_id,
    proche_id,
    patient_sans_compte_id,
    motif: d.motif || null,
    statut: "confirme", // pris directement par le cabinet
    source: d.source,
  });
  return error ? refus(error) : {};
}

/* ===== Équipe (assistants) et permissions ===== */

export interface AssistantEquipe {
  id: string;
  nom: string;
  prenom: string;
  nomComplet: string;
  email: string;
  /** actif | suspendu */
  statut: string;
  actif: boolean;
  permissions: PermissionsAssistante;
  /** Les mêmes, sous forme de clés — c'est ce que le serveur attend. */
  cles: string[];
}

export function useEquipe(medecinId: string | undefined): {
  assistants: AssistantEquipe[];
  chargement: boolean;
  /** Lecture impossible : à ne pas confondre avec une équipe vide. */
  erreur: boolean;
  recharger: () => void;
} {
  const [assistants, setAssistants] = useState<AssistantEquipe[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!medecinId) return;
    let actif = true;
    creerClientNavigateur()
      .from("assistants")
      .select(`id, peut_voir_agenda, peut_confirmer_annuler, peut_reprogrammer, peut_creer_rdv,
               peut_messagerie, peut_gerer_creneaux, peut_gerer_tv, peut_transferer, utilisateurs ( nom, prenom, email, statut )`)
      .eq("medecin_id", medecinId)
      .then(({ data, error }) => {
        if (!actif) return;
        setErreur(!!error);
        if (error) return;
        type L = {
          id: string;
          peut_voir_agenda: boolean; peut_confirmer_annuler: boolean; peut_reprogrammer: boolean;
          peut_creer_rdv: boolean; peut_messagerie: boolean; peut_gerer_creneaux: boolean; peut_gerer_tv: boolean;
          peut_transferer: boolean;
          utilisateurs: { nom: string | null; prenom: string | null; email: string; statut: string } | null;
        };
        setAssistants(
          ((data ?? []) as unknown as L[])
            // Un compte fermé garde sa ligne `utilisateurs` (l'historique des
            // rendez-vous la référence) mais plus son rattachement : s'il
            // apparaît encore ici, c'est une anomalie à ne pas afficher.
            .filter((a) => a.utilisateurs && a.utilisateurs.statut !== "supprime")
            .map((a) => {
              const permissions: PermissionsAssistante = {
                voirAgenda: a.peut_voir_agenda,
                confirmerAnnuler: a.peut_confirmer_annuler,
                reprogrammer: a.peut_reprogrammer,
                creerRdv: a.peut_creer_rdv,
                messagerie: a.peut_messagerie,
                gererCreneaux: a.peut_gerer_creneaux,
                gererTv: a.peut_gerer_tv,
                transferer: a.peut_transferer,
              };
              const prenom = a.utilisateurs?.prenom ?? "";
              const nom = a.utilisateurs?.nom ?? "";
              return {
                id: a.id,
                nom,
                prenom,
                nomComplet: `${prenom} ${nom}`.trim() || (a.utilisateurs?.email ?? ""),
                email: a.utilisateurs?.email ?? "",
                statut: a.utilisateurs?.statut ?? "actif",
                actif: (a.utilisateurs?.statut ?? "actif") === "actif",
                permissions,
                cles: (Object.keys(permissions) as (keyof PermissionsAssistante)[]).filter(
                  (c) => permissions[c]
                ),
              };
            })
        );
      });
    return () => {
      actif = false;
    };
  }, [medecinId, version]);
  return {
    assistants: assistants ?? [],
    chargement: assistants === null && !erreur,
    erreur,
    recharger: () => setVersion((v) => v + 1),
  };
}

/**
 * Places d'assistant(e) ouvertes par la formule du médecin (migration 0044).
 *
 * Lu en base et non déduit ici : c'est la MÊME fonction que celle appliquée
 * par le trigger qui refuse un compte en trop. Un plafond affiché qui ne
 * serait pas celui appliqué serait pire que pas de plafond du tout.
 */
export interface QuotaAssistants {
  /** Formule en cours, `null` si aucun abonnement vivant. */
  formule: string | null;
  places: number;
  occupees: number;
  restantes: number;
  complet: boolean;
}

export function useQuotaAssistants(version: number): { quota: QuotaAssistants | null; erreur: boolean } {
  const [quota, setQuota] = useState<QuotaAssistants | null>(null);
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    let actif = true;
    creerClientNavigateur()
      .rpc("quota_assistants")
      .then(({ data, error }) => {
        if (!actif) return;
        setErreur(!!error);
        if (error) return;
        const l = (data ?? [])[0] as
          | { formule: string | null; places: number; occupees: number }
          | undefined;
        const places = Number(l?.places) || 0;
        const occupees = Number(l?.occupees) || 0;
        setQuota({
          formule: l?.formule ?? null,
          places,
          occupees,
          restantes: Math.max(0, places - occupees),
          complet: occupees >= places,
        });
      });
    return () => {
      actif = false;
    };
  }, [version]);
  return { quota, erreur };
}

/**
 * Donne ou retire des permissions. Écrit directement dans `assistants` : la
 * RLS (`mod_assistants_medecin`) porte la règle — seul le médecin titulaire
 * touche à son équipe, et un(e) assistant(e) ne s'accorde rien.
 */
export async function majPermissionsAssistant(
  assistantId: string,
  permissions: string[]
): Promise<{ erreur?: string }> {
  const { data, error } = await creerClientNavigateur()
    .from("assistants")
    .update(colonnesPermissions(permissions))
    .eq("id", assistantId)
    .select("id");
  if (error) return { erreur: error.message };
  // Un UPDATE bloqué par la RLS ne lève rien : il touche zéro ligne.
  if (!data?.length) {
    return { erreur: "Modification refusée : cet(te) assistant(e) n’est pas rattaché(e) à votre compte." };
  }
  return {};
}

async function appelEquipeMedecin(
  url: string,
  init: RequestInit,
  echec: string
): Promise<{ erreur?: string; retiree?: boolean }> {
  try {
    const reponse = await fetch(url, init);
    const corps = await reponse.json().catch(() => ({}));
    return reponse.ok ? { retiree: corps.retiree === true } : { erreur: corps.erreur ?? echec };
  } catch {
    return { erreur: "Connexion impossible. Vérifiez votre réseau, puis réessayez." };
  }
}

export interface NouvelAssistant {
  nomComplet: string;
  email: string;
  motDePasse: string;
  permissions: string[];
}

/**
 * Ouvre un compte assistant(e). Passe par le serveur : créer un compte
 * d'authentification exige la clé service_role, et le plafond de la formule
 * s'y vérifie avant que quoi que ce soit ne soit écrit.
 */
export async function creerAssistant(assistant: NouvelAssistant): Promise<{ erreur?: string }> {
  return appelEquipeMedecin(
    "/api/medecin/assistants",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(assistant),
    },
    "La création du compte a échoué."
  );
}

/** Désactive (ou réactive) un compte : le bannissement ferme sa session. */
export async function majStatutAssistant(id: string, actif: boolean): Promise<{ erreur?: string }> {
  return appelEquipeMedecin(
    `/api/medecin/assistants/${id}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actif }),
    },
    "Le changement d’état a échoué."
  );
}

/** Ferme le compte et libère la place de la formule. */
/** `retiree` : la personne aide aussi un autre médecin, son compte reste ouvert. */
export async function supprimerAssistant(id: string): Promise<{ erreur?: string; retiree?: boolean }> {
  return appelEquipeMedecin(
    `/api/medecin/assistants/${id}`,
    { method: "DELETE" },
    "La fermeture du compte a échoué."
  );
}

/* ===== Abonnement ===== */

export interface AbonnementCourant {
  formule: string;
  periode: string;
  statut: string;
  dateFin: string | null;
  quotaSms: number;
}

export interface TarifFormule {
  formule: string;
  prixMensuel: number;
  prixAnnuel: number;
  quotaSms: number;
  essaiJours: number;
  /**
   * Taille couverte par le palier, en médecins rattachés — nulle pour les
   * formules individuelles (standard, premium). C'est la grille tarifaire
   * qui porte ces bornes : /espace-etablissement/abonnement en avait sa
   * propre copie, écrite en dur, qui ignorait le palier « structure » et
   * ne suivait pas les réglages de /espace-admin/abonnements.
   */
  medecinsMin: number | null;
  medecinsMax: number | null;
  assistantsInclus: number | null;
}

export function useAbonnement(): {
  abonnement: AbonnementCourant | null;
  tarifs: TarifFormule[];
  chargement: boolean;
  /** Lecture impossible : à ne pas confondre avec « aucun abonnement ». */
  erreur: boolean;
  changerFormule: (formule: string, periode: string) => Promise<{ erreur?: string }>;
  recharger: () => void;
} {
  const [abonnement, setAbonnement] = useState<AbonnementCourant | null>(null);
  const [tarifs, setTarifs] = useState<TarifFormule[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let actif = true;
    (async () => {
      const supabase = creerClientNavigateur();
      const [{ data: abos, error: echecAbo }, { data: t, error: echecTarifs }] = await Promise.all([
        supabase.from("abonnements").select("*").order("date_debut", { ascending: false }).limit(1),
        supabase.from("tarifs_plateforme").select("*"),
      ]);
      if (!actif) return;
      setChargement(false);
      setErreur(!!(echecAbo || echecTarifs));
      const a = abos?.[0];
      setAbonnement(
        a
          ? { formule: a.formule, periode: a.periode, statut: a.statut, dateFin: a.date_fin, quotaSms: a.quota_sms }
          : null
      );
      setTarifs((t ?? []).map((x) => ({
        formule: x.formule,
        prixMensuel: x.prix_mensuel,
        prixAnnuel: x.prix_annuel,
        quotaSms: x.quota_sms,
        essaiJours: x.essai_jours,
        medecinsMin: x.medecins_min ?? null,
        medecinsMax: x.medecins_max ?? null,
        assistantsInclus: x.assistants_inclus ?? null,
      })));
    })();
    return () => {
      actif = false;
    };
  }, [version]);

  /*
   * Le changement de formule passe par le serveur, et non plus par une
   * écriture directe.
   *
   * L'ancienne version faisait un UPDATE client sur `abonnements` en s'y
   * attribuant `statut: "actif"` et une `date_fin` calculée dans le
   * navigateur. La migration 0019 a retiré les policies d'écriture client
   * précisément pour ça — sinon n'importe qui s'offrait un abonnement actif
   * jusqu'en 2099 depuis sa console. Depuis, l'UPDATE ne touchait plus aucune
   * ligne : Postgres ne renvoie pas d'erreur quand la RLS filtre tout, donc
   * l'écran annonçait « ✓ Abonnement mis à jour » sans que rien ne change.
   *
   * On réutilise la route de l'étape « Abonnement » du parcours : elle fait
   * déjà exactement ce qu'il faut — liste blanche des formules, palier imposé
   * pour un établissement, et surtout `statut` et `date_fin` calculés côté
   * serveur d'après les réglages de gratuité. Ce qui s'achète ne se déclare
   * pas depuis le client.
   */
  async function changerFormule(formule: string, periode: string): Promise<{ erreur?: string }> {
    const reponse = await fetch("/api/inscription/abonnement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ formule, periode }),
    });
    const corps = await reponse.json().catch(() => ({ erreur: "Réponse illisible." }));
    if (!reponse.ok) return { erreur: corps.erreur ?? "Changement impossible." };
    setVersion((v) => v + 1);
    return {};
  }

  return { abonnement, tarifs, chargement, erreur, changerFormule, recharger: () => setVersion((v) => v + 1) };
}

/* ===== Profil enrichi du médecin ===== */

/**
 * Ni `tarif_consultation` (0023) ni `soins_et_actes` (0027) ne figurent
 * ici : ce sont des valeurs DÉRIVÉES de `tarifs_medecin`, maintenues par
 * trigger. Les écrire à la main ferait diverger la fiche publique de ce
 * que le patient peut réellement réserver — le bug que la 0027 corrige.
 */
export async function enregistrerProfilMedecin(d: {
  presentation?: string;
  langues?: string[];
  /** « femme » | « homme » | "" pour ne pas préciser. */
  genre?: string;
  lienMaps?: string;
  telephoneSecretariat?: string;
  diplomes?: { titre: string; lieu: string }[];
  parcours?: { lieu: string; duree: string }[];
  specialiteId?: string;
  villeId?: string;
  commune?: string;
  quartier?: string;
  numeroOrdre?: string;
  rccm?: string;
  visiteDomicile?: boolean;
  zoneDomicile?: string;
  anneesExperience?: number | null;
  /** Fenêtre de réservation glissante, en mois (1 à 12) — migration 0089. */
  horizonReservationMois?: number;
}): Promise<{ erreur?: string }> {
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { erreur: "Session expirée." };
  const maj: Record<string, unknown> = {};
  if (d.presentation !== undefined) maj.presentation = d.presentation;
  if (d.langues !== undefined) maj.langues = d.langues;
  // Chaîne vide = « non précisé » : la colonne accepte uniquement
  // 'femme'/'homme' ou NULL (contrainte check en base).
  if (d.genre !== undefined) maj.genre = d.genre === "" ? null : d.genre;
  if (d.lienMaps !== undefined) maj.localisation = d.lienMaps;
  if (d.telephoneSecretariat !== undefined) maj.telephone_secretariat = d.telephoneSecretariat;
  if (d.diplomes !== undefined) maj.diplomes = d.diplomes;
  if (d.parcours !== undefined) maj.parcours = d.parcours;
  if (d.specialiteId !== undefined) maj.specialite_id = d.specialiteId || null;
  if (d.villeId !== undefined) maj.ville_id = d.villeId || null;
  if (d.commune !== undefined) maj.commune = d.commune;
  if (d.quartier !== undefined) maj.quartier = d.quartier;
  if (d.numeroOrdre !== undefined) maj.numero_ordre = d.numeroOrdre || null;
  if (d.rccm !== undefined) maj.rccm = d.rccm || null;
  if (d.visiteDomicile !== undefined) maj.visite_domicile = d.visiteDomicile;
  if (d.zoneDomicile !== undefined) maj.zone_domicile = d.zoneDomicile || null;
  if (d.anneesExperience !== undefined) maj.annees_experience = d.anneesExperience;
  if (d.horizonReservationMois !== undefined) maj.horizon_reservation_mois = d.horizonReservationMois;
  // Un update refusé par la RLS ne lève pas d'erreur : il touche zéro
  // ligne. Sans ce `.select()` l'écran annoncerait « enregistré » sur une
  // modification jamais partie.
  const { data, error } = await supabase
    .from("medecins")
    .update(maj)
    .eq("id", auth.user.id)
    .select("id");
  if (error) return { erreur: error.message };
  if (!data || data.length === 0) return { erreur: "Enregistrement refusé." };
  return {};
}

/**
 * Identité du praticien : elle vit dans `utilisateurs`, pas dans
 * `medecins`. Sans cette fonction, le nom saisi à l'inscription n'était
 * modifiable nulle part.
 */
export async function enregistrerIdentiteMedecin(d: {
  nom?: string;
  prenom?: string;
  /** Numéro personnel, au format +224XXXXXXXXX. */
  telephone?: string;
  civilite?: string;
}): Promise<{ erreur?: string }> {
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { erreur: "Session expirée." };

  if (d.nom !== undefined || d.prenom !== undefined || d.telephone !== undefined) {
    const maj: Record<string, unknown> = {};
    if (d.nom !== undefined) maj.nom = d.nom;
    if (d.prenom !== undefined) maj.prenom = d.prenom;
    if (d.telephone !== undefined) maj.telephone = d.telephone || null;
    const { data, error } = await supabase
      .from("utilisateurs")
      .update(maj)
      .eq("id", auth.user.id)
      .select("id");
    if (error) return { erreur: error.message };
    if (!data || data.length === 0) return { erreur: "Enregistrement refusé." };
  }

  if (d.civilite !== undefined) {
    const { error } = await supabase
      .from("medecins")
      .update({ civilite: d.civilite })
      .eq("id", auth.user.id);
    if (error) return { erreur: error.message };
  }
  return {};
}

/** Assurances acceptées par le médecin connecté (liaison medecin_assurances). */
export function useAssurancesMedecin(medecinId: string | undefined): {
  referentiel: { id: string; libelle: string }[];
  actives: Set<string>;
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
  basculer: (assuranceId: string, active: boolean) => Promise<{ erreur?: string }>;
} {
  const [referentiel, setReferentiel] = useState<{ id: string; libelle: string }[]>([]);
  const [actives, setActives] = useState<Set<string>>(new Set());
  const [lecture, setLecture] = useState<"en cours" | "faite" | "échouée">("en cours");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!medecinId) return;
    let actif = true;
    const supabase = creerClientNavigateur();
    Promise.all([
      supabase.from("assurances").select("id, libelle").order("libelle"),
      supabase.from("medecin_assurances").select("assurance_id").eq("medecin_id", medecinId),
    ]).then(([r, a]) => {
      if (!actif) return;
      if (r.error || a.error) return setLecture("échouée");
      setLecture("faite");
      setReferentiel(r.data ?? []);
      setActives(new Set((a.data ?? []).map((x) => x.assurance_id)));
    });
    return () => {
      actif = false;
    };
  }, [medecinId, version]);

  /*
   * L'état local ne suit l'écriture que si elle a réussi : une case cochée
   * alors que l'insertion a échoué laisserait le médecin croire qu'il
   * accepte une assurance que sa fiche n'affichera jamais.
   */
  async function basculer(assuranceId: string, active: boolean): Promise<{ erreur?: string }> {
    if (!medecinId) return { erreur: "Session expirée." };
    const supabase = creerClientNavigateur();
    if (active) {
      const { error } = await supabase
        .from("medecin_assurances")
        .insert({ medecin_id: medecinId, assurance_id: assuranceId });
      if (error) return { erreur: error.message };
      setActives((s) => new Set([...s, assuranceId]));
    } else {
      const { error } = await supabase
        .from("medecin_assurances")
        .delete()
        .eq("medecin_id", medecinId)
        .eq("assurance_id", assuranceId);
      if (error) return { erreur: error.message };
      setActives((s) => {
        const n = new Set(s);
        n.delete(assuranceId);
        return n;
      });
    }
    return {};
  }

  return {
    referentiel, actives, basculer, chargement: lecture === "en cours", erreur: lecture === "échouée",
    recharger: () => setVersion((v) => v + 1),
  };
}

/** Téléverse un document de validation (Storage privé + ligne en base). */
export async function televerserDocumentValidation(
  fichier: File,
  type: "diplome" | "carte_ordre" | "autorisation_exercice" | "identite" = "diplome"
): Promise<{ erreur?: string }> {
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { erreur: "Session expirée." };
  const chemin = `${auth.user.id}/${Date.now()}-${fichier.name}`;
  const { error: eUpload } = await supabase.storage.from("validation").upload(chemin, fichier);
  if (eUpload) return { erreur: eUpload.message };
  const { error } = await supabase.from("documents_validation").insert({
    professionnel_id: auth.user.id,
    type,
    fichier_path: chemin,
  });
  return error ? { erreur: error.message } : {};
}

/** Documents de validation du professionnel connecté (lecture seule ici). */
export function useDocumentsValidation(): {
  documents: { id: string; type: string; statut: string; fichier: string }[];
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
} {
  const [documents, setDocuments] = useState<{ id: string; type: string; statut: string; fichier: string }[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let actif = true;
    creerClientNavigateur()
      .from("documents_validation")
      .select("id, type, statut, fichier_path")
      .then(({ data, error }) => {
        if (!actif) return;
        setErreur(!!error);
        if (!error) setDocuments((data ?? []).map((d) => ({ id: d.id, type: d.type, statut: d.statut, fichier: d.fichier_path })));
      });
    return () => {
      actif = false;
    };
  }, [version]);
  return {
    documents: documents ?? [], chargement: documents === null && !erreur, erreur,
    recharger: () => setVersion((v) => v + 1),
  };
}

/* ===== Rappels et crédits SMS ===== */

export interface PreferencesRappels {
  rappelsActifs: boolean;
  smsAutorise: boolean;
  whatsappAutorise: boolean;
  /** Délais avant le rendez-vous, en heures (migration 0066) : J-1 et H-2 par défaut. */
  delaisHeures: number[];
}

export interface PackSms {
  id: string;
  nom: string;
  segments: number;
  prixGnf: number;
}

export interface EtatSms {
  quota: number;
  consommes: number;
  restants: number;
  credits: number;
  coutGnf: number;
  whatsapp: number;
}

/**
 * Rappels et consommation du professionnel connecté.
 *
 * Le SMS est refusé par défaut (migration 0036) : c'est son quota qui est
 * débité, il doit l'avoir demandé. WhatsApp est autorisé d'emblée — il coûte
 * une fraction du prix et reste soumis au choix du patient.
 */
export function useRappelsEtSms(): {
  /** Nulles tant qu'elles ne sont pas lues : les enregistrer écraserait les vraies. */
  preferences: PreferencesRappels | null;
  /** Réglages, puis crédits et recharges : l'un peut se lire sans l'autre. */
  erreurs: { preferences: boolean; sms: boolean };
  chargement: boolean;
  etat: EtatSms | null;
  packs: PackSms[];
  /** Recharge dont le versement n'est pas encore rapproché. Il n'y en a jamais deux. */
  achatEnAttente: (Paiement & { segments: number }) | null;
  /** Demandes closes, pour que le professionnel retrouve ce qu'il a réglé. */
  historiqueAchats: (Paiement & { segments: number })[];
  enregistrerPreferences: (p: PreferencesRappels) => Promise<{ erreur?: string }>;
  recharger: () => void;
} {
  const DEFAUT: PreferencesRappels = {
    rappelsActifs: true,
    smsAutorise: false,
    whatsappAutorise: true,
    delaisHeures: [24, 2],
  };
  const [preferences, setPreferences] = useState<PreferencesRappels | null>(null);
  const [erreurs, setErreurs] = useState({ preferences: false, sms: false });
  const [chargement, setChargement] = useState(true);
  const [etat, setEtat] = useState<EtatSms | null>(null);
  const [packs, setPacks] = useState<PackSms[]>([]);
  const [achats, setAchats] = useState<(Paiement & { segments: number })[]>([]);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let actif = true;
    (async () => {
      const supabase = creerClientNavigateur();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || !actif) return;
      /*
       * `limit(1)` et non `maybeSingle()` : celui-ci lève dès qu'il trouve
       * plus d'une ligne, et un titulaire peut en avoir plusieurs — la base
       * porte des abonnements en double, hérités d'amorçages répétés. Une
       * anomalie de données ne doit pas éteindre l'écran du professionnel.
       */
      const [{ data: pref, error: e1 }, { data: consos, error: e2 }, { data: cat, error: e3 }, { data: lignesAchats, error: e4 }] =
        await Promise.all([
          supabase.from("preferences_rappels").select("*").eq("titulaire_id", auth.user.id).maybeSingle(),
          supabase.from("consommation_sms_mois").select("*").eq("titulaire_id", auth.user.id).limit(1),
          supabase.from("packs_sms").select("id, nom, segments, prix_gnf").eq("actif", true).order("ordre"),
          supabase
            .from("achats_sms")
            .select("*")
            .eq("titulaire_id", auth.user.id)
            .order("cree_le", { ascending: false })
            .limit(20),
        ]);
      if (!actif) return;
      setChargement(false);
      setErreurs({ preferences: !!e1, sms: !!(e2 || e3 || e4) });
      if (!e1) {
        setPreferences(pref ? {
          rappelsActifs: pref.rappels_actifs,
          smsAutorise: pref.sms_autorise,
          whatsappAutorise: pref.whatsapp_autorise,
          delaisHeures: pref.delais_heures ?? [pref.delai_heures],
        } : DEFAUT);
      }
      if (e2 || e3 || e4) return;
      const conso = consos?.[0];
      setEtat(
        conso
          ? {
              quota: conso.quota_sms,
              consommes: conso.consommes,
              restants: conso.restants,
              credits: conso.credits,
              coutGnf: conso.cout_gnf,
              whatsapp: conso.whatsapp,
            }
          : null
      );
      setPacks((cat ?? []).map((p) => ({ id: p.id, nom: p.nom, segments: p.segments, prixGnf: p.prix_gnf })));
      /*
       * Une recharge se règle exactement comme un abonnement : on la remonte
       * sous la même forme, pour que le dialogue de paiement puisse la
       * reprendre sans connaître la table dont elle vient.
       */
      setAchats(
        (lignesAchats ?? []).map((a) => ({
          id: a.id,
          formule: `${a.segments.toLocaleString("fr-FR")} SMS`,
          periode: "",
          montantGnf: a.prix_gnf,
          moyen: (a.moyen_paiement ?? "orange_money") as Paiement["moyen"],
          numeroPayeur: a.numero_payeur ?? "",
          reference: a.reference ?? "",
          referenceOperateur: a.reference_paiement ?? "",
          // `achats_sms` dit « payé » là où un abonnement dit « confirmé ».
          statut: (a.statut === "paye" ? "confirme" : a.statut) as Paiement["statut"],
          motifRefus: a.motif_refus ?? "",
          creeLe: a.cree_le,
          segments: a.segments,
        }))
      );
    })();
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- DEFAUT est constant
  }, [version]);

  async function enregistrerPreferences(p: PreferencesRappels): Promise<{ erreur?: string }> {
    const supabase = creerClientNavigateur();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { erreur: "Session expirée." };
    const { error } = await supabase.from("preferences_rappels").upsert({
      titulaire_id: auth.user.id,
      rappels_actifs: p.rappelsActifs,
      sms_autorise: p.smsAutorise,
      whatsapp_autorise: p.whatsappAutorise,
      delais_heures: p.delaisHeures,
      // Colonne d'avant 0066, gardée cohérente : le délai le plus long.
      delai_heures: Math.max(...p.delaisHeures),
      maj_le: new Date().toISOString(),
    });
    if (error) return { erreur: error.message };
    setPreferences(p);
    return {};
  }

  /*
   * La commande d'une recharge ne vit plus ici : elle passe par
   * `demanderRecharge()` (lib/paiements), qui relit segments et prix en base.
   * `achats_sms` n'a plus de policy INSERT — un client qui déclarait son
   * propre prix était la faille que la 0040 avait déjà fermée ailleurs.
   */
  return {
    preferences,
    erreurs,
    chargement,
    etat,
    packs,
    achatEnAttente: achats.find((a) => a.statut === "en_attente") ?? null,
    historiqueAchats: achats.filter((a) => a.statut !== "en_attente").slice(0, 5),
    enregistrerPreferences,
    recharger: () => setVersion((v) => v + 1),
  };
}
