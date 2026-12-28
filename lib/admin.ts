"use client";

import { useEffect, useState } from "react";
import type { Segment } from "@/lib/annonces";
import { creerClientNavigateur } from "@/lib/supabase/client";
import { deposerCompteur } from "@/lib/compteurs-admin";
import { MOIS_LONGS, versISO } from "@/lib/dates";
import { pousserEmails } from "@/lib/pousser-emails";
import {
  devinerEmojiSpecialite,
  emojiDeSecours,
  emojiSpecialite,
} from "@/lib/icones-specialites";

/*
 * Couche de données de l'espace administrateur : validations, modération,
 * journal d'audit (alimenté par la fonction serveur ecrire_audit), réglages,
 * référentiels, vedettes, annonces, configuration des abonnements.
 * Remplace lib/mock-admin.ts. Chaque décision sensible est tracée en base.
 */

/*
 * Petit crochet de lecture, commun à tous les écrans de la console.
 *
 * Le préfixe `use` n'est pas décoratif : c'est à lui que React et son
 * linter reconnaissent un crochet. Sous son ancien nom (`utiliserRequete`),
 * la règle des crochets ne s'appliquait pas à ce fichier — alors que tous
 * les autres crochets du projet (`useProfilConnecte`, `useDroitsAdmin`…)
 * portaient déjà ce préfixe.
 */
function useRequete<T>(defaut: T, requete: () => Promise<T>, deps: unknown[] = []) {
  const [donnees, setDonnees] = useState<T>(defaut);
  const [version, setVersion] = useState(0);
  /* `chargement` est vrai jusqu'au PREMIER résultat, puis définitivement faux :
     un rechargement manuel (`recharger`) rafraîchit les données en place sans
     refaire clignoter un squelette par-dessus un contenu déjà affiché. Les
     écrans s'en servent pour montrer un squelette plutôt que les valeurs par
     défaut (des « 0 ») tant que rien n'est revenu de la base. */
  const [chargement, setChargement] = useState(true);
  /* Dernière lecture en échec : l'écran doit le dire au lieu de montrer les
     valeurs par défaut, qu'on prendrait pour de vrais zéros. Les données déjà
     affichées restent en place si c'est un rechargement qui échoue. */
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    let actif = true;
    requete()
      .then((d) => {
        if (!actif) return;
        setDonnees(d);
        setErreur(false);
      })
      .catch(() => {
        if (actif) setErreur(true);
      })
      .finally(() => {
        if (actif) setChargement(false);
      });
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);
  return { donnees, chargement, erreur, recharger: () => setVersion((v) => v + 1) };
}

/**
 * Transforme l'échec d'une lecture en exception, pour que `useRequete` le
 * signale. Supabase rend l'erreur à côté de données vides : ignorée, une
 * coupure réseau ressemblait à une liste sans résultat.
 */
function exiger<R extends { error: unknown }>(reponse: R): R {
  if (reponse.error) throw reponse.error;
  return reponse;
}

/** Plafond d'une lecture (celui de l'API). Au-delà, l'écran le dit. */
const PLAFOND_LECTURE = 1000;

/** Ce que rend tout hook de lecture, en plus de ses données. */
export interface EtatLecture {
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
}

/** Appelle une route de la console. Rend sa réponse, ou un message d'échec à afficher. */
async function posterAdmin<R extends object = object>(url: string, corps: object): Promise<Partial<R> & { erreur?: string }> {
  const echec = "L’opération n’a pas abouti. Vérifiez votre connexion, puis réessayez.";
  try {
    const reponse = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
    });
    const recu = await reponse.json().catch(() => null);
    if (!reponse.ok || !recu) return { erreur: recu?.erreur ?? echec } as Partial<R> & { erreur: string };
    return recu;
  } catch {
    return { erreur: echec } as Partial<R> & { erreur: string };
  }
}

/** Trace une action sensible dans journal_audit (fonction SECURITY DEFINER). */
export async function tracerAudit(action: string, cible: string): Promise<void> {
  await creerClientNavigateur().rpc("ecrire_audit", {
    p_action: action,
    p_cible_type: null,
    p_cible_id: null,
    p_details: { cible },
  });
}

/* ===== Journal d'audit ===== */

export interface EntreeAudit {
  id: string;
  date: string;
  acteur: string;
  action: string;
  cible: string;
}

export function useJournalAudit(): EtatLecture & { journal: EntreeAudit[]; total: number } {
  const { donnees, ...etat } = useRequete<{ journal: EntreeAudit[]; total: number }>({ journal: [], total: 0 }, async () => {
    const { data, count } = exiger(await creerClientNavigateur()
      .from("journal_audit")
      .select("id, action, details, cree_le, utilisateurs ( prenom, nom )", { count: "exact" })
      .order("cree_le", { ascending: false })
      .limit(PLAFOND_LECTURE));
    type L = {
      id: string;
      action: string;
      details: { cible?: string } | null;
      cree_le: string;
      utilisateurs: { prenom: string | null; nom: string | null } | null;
    };
    const journal = ((data ?? []) as unknown as L[]).map((l) => ({
      id: l.id,
      date: new Date(l.cree_le).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      acteur: l.utilisateurs ? `Admin · ${l.utilisateurs.prenom ?? l.utilisateurs.nom ?? ""}` : "Système",
      action: l.action,
      cible: l.details?.cible ?? "",
    }));
    return { journal, total: count ?? journal.length };
  });
  return { ...donnees, ...etat };
}

/* ===== Validations ===== */

export interface PieceDossier {
  id: string;
  type: string;
  statut: string;
  fichierPath: string;
}

export interface DossierValidation {
  id: string;
  nom: string;
  detail: string;
  etablissement: boolean;
  /** Dépôt du dossier — pour afficher l'ancienneté réelle, pas une date écrite en dur. */
  depotLe: string | null;
  /** Documents réellement fournis (médecins) */
  documents: PieceDossier[];
}

/** Libellés des `type_document` de la base. */
export const LIBELLE_PIECE: Record<string, string> = {
  diplome: "Diplôme",
  carte_ordre: "Carte de l’ordre",
  autorisation_exercice: "Autorisation",
  identite: "Identité",
};

/** « il y a 3 jours » à partir d'une date de dépôt. */
export function ancienneteDossier(depotLe: string | null): string {
  if (!depotLe) return "date de dépôt inconnue";
  const jours = Math.floor((Date.now() - new Date(depotLe).getTime()) / 86_400_000);
  if (jours <= 0) return "déposé aujourd’hui";
  if (jours === 1) return "en attente depuis 1 jour";
  return `en attente depuis ${jours} jours`;
}

export function useMedecinsEnAttente(): { dossiers: DossierValidation[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<DossierValidation[]>([], async () => {
    const supabase = creerClientNavigateur();
    const { data } = exiger(await supabase
      .from("medecins")
      .select(
        "id, civilite, etape_inscription, utilisateurs ( nom, prenom, cree_le ), specialites ( nom ), villes ( nom )"
      )
      .eq("statut", "en_attente")
      // Un parcours d'inscription inachevé n'est pas un dossier à examiner :
      // le professionnel n'a pas fini de le déposer (ni profil ni pièces).
      .is("etape_inscription", null));
    type L = {
      id: string;
      civilite: string;
      utilisateurs: { nom: string | null; prenom: string | null; cree_le: string } | null;
      specialites: { nom: string } | null;
      villes: { nom: string } | null;
    };
    const medecins = (data ?? []) as unknown as L[];
    deposerCompteur("medecins", medecins.length);
    if (medecins.length === 0) return [];
    // Exigée elle aussi : une lecture en échec ferait croire à un dossier sans pièce.
    const { data: docs } = exiger(await supabase
      .from("documents_validation")
      .select("id, professionnel_id, type, statut, fichier_path")
      .in("professionnel_id", medecins.map((m) => m.id)));
    return medecins.map((m) => {
      const prenom = m.utilisateurs?.prenom ?? "";
      const nom = m.utilisateurs?.nom ?? "";
      return {
        id: m.id,
        nom: `${m.civilite === "Pr" ? "Pr" : "Dr"} ${prenom} ${nom}`.trim(),
        detail: [m.specialites?.nom, m.villes?.nom].filter(Boolean).join(", "),
        etablissement: false,
        depotLe: m.utilisateurs?.cree_le ?? null,
        documents: (docs ?? [])
          .filter((d) => d.professionnel_id === m.id)
          .map((d) => ({ id: d.id, type: d.type, statut: d.statut, fichierPath: d.fichier_path })),
      };
    });
  });
  return { dossiers: donnees, ...etat };
}

export interface EtablissementInscrit {
  id: string;
  nom: string;
  type: string;
  ville: string | null;
  statut: string;
  /** Médecins réellement rattachés à la structure. */
  medecins: number;
  /** Palier facturé aujourd'hui, `null` si aucun abonnement ouvert. */
  formule: string | null;
  /**
   * Palier suggéré, renseigné UNIQUEMENT quand l'effectif sort des bornes du
   * palier courant. Nul veut dire « rien à requalifier », pas « inconnu ».
   */
  requalifierVers: string | null;
}

/**
 * Toutes les structures inscrites, avec de quoi repérer celles à requalifier.
 *
 * Le palier est fixé au type déclaré à l'inscription, quand la structure n'a
 * encore aucun médecin — il ne bouge jamais ensuite. On confronte donc
 * l'effectif réel aux bornes saisies dans /espace-admin/abonnements : une
 * clinique passée à 18 médecins doit relever du palier hôpital, et c'est à
 * l'admin de la basculer.
 */
export function useEtablissementsInscrits(): { etablissements: EtablissementInscrit[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<EtablissementInscrit[]>([], async () => {
    const supabase = creerClientNavigateur();
    const [{ data: etabs }, { data: tarifs }] = (await Promise.all([
      supabase
        .from("etablissements")
        .select("id, nom, type, statut, gestionnaire_id, villes ( nom ), medecins ( id )")
        .is("etape_inscription", null)
        .order("nom"),
      supabase
        .from("tarifs_plateforme")
        .select("formule, medecins_min, medecins_max")
        .not("medecins_min", "is", null)
        .order("medecins_min"),
    ])).map(exiger);
    type L = {
      id: string;
      nom: string;
      type: string;
      statut: string;
      gestionnaire_id: string | null;
      villes: { nom: string } | null;
      medecins: { id: string }[] | null;
    };
    const liste = (etabs ?? []) as unknown as L[];
    if (liste.length === 0) return [];

    // L'abonnement est porté par le gestionnaire, pas par la structure.
    const gestionnaires = liste.map((e) => e.gestionnaire_id).filter((g): g is string => !!g);
    const { data: abos } = gestionnaires.length
      ? exiger(await supabase.from("abonnements").select("titulaire_id, formule").in("titulaire_id", gestionnaires))
      : { data: [] };

    const bornes = (tarifs ?? []) as { formule: string; medecins_min: number; medecins_max: number | null }[];

    /*
     * Le signal ne se déclenche QUE vers le haut : une structure qui a dépassé
     * le plafond de son palier est sous-facturée, c'est ce qu'il faut voir.
     *
     * Deux cas volontairement muets.
     *
     * En dessous du minimum, il n'y a rien à signaler : une structure fraîchement
     * inscrite a zéro médecin rattaché — c'est l'état NORMAL au départ, et
     * proposer de la déclasser pour ça reviendrait à lui réclamer un palier
     * moins cher le jour de son arrivée.
     *
     * Et on compare aux bornes du palier COURANT plutôt que de chercher un
     * palier « attendu » à comparer par son nom : plusieurs paliers visent la
     * même taille (structure 0–3 et cabinet 1–3 se recouvrent), et le premier
     * trouvé classerait tous les cabinets de deux médecins comme mal placés.
     */
    function requalifierVers(formule: string | null, n: number): string | null {
      if (!formule) return null;
      const actuel = bornes.find((b) => b.formule === formule);
      if (!actuel || actuel.medecins_max === null || n <= actuel.medecins_max) return null;
      return (
        bornes.find((b) => n >= b.medecins_min && (b.medecins_max === null || n <= b.medecins_max))
          ?.formule ?? null
      );
    }

    return liste.map((e) => {
      const medecins = e.medecins?.length ?? 0;
      const formule = (abos ?? []).find((a) => a.titulaire_id === e.gestionnaire_id)?.formule ?? null;
      return {
        id: e.id,
        nom: e.nom,
        type: e.type,
        ville: e.villes?.nom ?? null,
        statut: e.statut,
        medecins,
        formule,
        // Un dossier encore en validation n'a pas à être requalifié : son palier
        // n'est pas acquis, et l'admin le traite dans Validations.
        requalifierVers: e.statut === "valide" ? requalifierVers(formule, medecins) : null,
      };
    });
  });
  return { etablissements: donnees, ...etat };
}

export function useEtablissementsEnAttente(): { dossiers: DossierValidation[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<DossierValidation[]>([], async () => {
    const supabase = creerClientNavigateur();
    const { data } = exiger(await supabase
      .from("etablissements")
      .select("id, nom, type, cree_le, gestionnaire_id, villes ( nom )")
      .eq("statut", "en_attente")
      .is("etape_inscription", null));
    type L = {
      id: string;
      nom: string;
      type: string;
      cree_le: string;
      gestionnaire_id: string | null;
      villes: { nom: string } | null;
    };
    const etabs = (data ?? []) as unknown as L[];
    deposerCompteur("etablissements", etabs.length);
    if (etabs.length === 0) return [];
    // Les pièces d'un établissement sont déposées par son gestionnaire.
    const gestionnaires = etabs.map((e) => e.gestionnaire_id).filter((g): g is string => !!g);
    const { data: docs } = gestionnaires.length
      ? exiger(await supabase
          .from("documents_validation")
          .select("id, professionnel_id, type, statut, fichier_path")
          .in("professionnel_id", gestionnaires))
      : { data: [] };
    return etabs.map((e) => ({
      id: e.id,
      nom: e.nom,
      detail: [e.type, e.villes?.nom].filter(Boolean).join(", "),
      etablissement: true,
      depotLe: e.cree_le,
      documents: (docs ?? [])
        .filter((d) => d.professionnel_id === e.gestionnaire_id)
        .map((d) => ({ id: d.id, type: d.type, statut: d.statut, fichierPath: d.fichier_path })),
    }));
  });
  return { dossiers: donnees, ...etat };
}

/* ----- Détail d'un dossier soumis à validation ----- */

export interface DetailDossier {
  /** Identité du professionnel ou du gestionnaire de la structure. */
  contact: { nom: string; prenom: string; email: string; telephone: string };
  /** Couples libellé/valeur du profil, prêts à afficher. */
  champs: { label: string; valeur: string }[];
  /** Blocs de texte long (présentation, description). */
  textes: { label: string; valeur: string }[];
  /** Listes (langues, soins, services). */
  listes: { label: string; valeurs: string[] }[];
  horaires: { jour: number; debut: string; fin: string }[];
}

const JOURS_SEMAINE = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
export const nomJour = (jour: number) => JOURS_SEMAINE[jour] ?? "";

const gnfOuVide = (n: number | null) =>
  n ? `${n.toLocaleString("fr-FR").replace(/ | /g, " ")} GNF` : "";

/**
 * Profil complet du dossier examiné. L'écran ne montrait que les pièces :
 * on ne peut pas valider un professionnel sans voir qui il est, ce qu'il
 * déclare exercer et où.
 */
export function useDetailDossier(dossier: DossierValidation | null): {
  detail: DetailDossier | null;
} & EtatLecture {
  const { donnees, erreur, recharger } = useRequete<{ cle: string; detail: DetailDossier | null }>(
    { cle: "", detail: null },
    async () => {
      const cle = dossier ? `${dossier.etablissement ? "e" : "m"}:${dossier.id}` : "";
      if (!dossier) return { cle, detail: null };
      const supabase = creerClientNavigateur();

      if (!dossier.etablissement) {
        const { data } = exiger(await supabase
          .from("medecins")
          .select(
            "civilite, quartier, tarif_consultation, presentation, soins_et_actes, diplomes, parcours, langues, annees_experience, telephone_secretariat, localisation, utilisateurs ( nom, prenom, email, telephone ), specialites ( nom ), villes ( nom ), horaires_types ( jour_semaine, heure_debut, heure_fin )"
          )
          .eq("id", dossier.id)
          .maybeSingle());
        if (!data) return { cle, detail: null };
        type M = {
          civilite: string;
          quartier: string | null;
          tarif_consultation: number | null;
          presentation: string | null;
          soins_et_actes: string[] | null;
          diplomes: { titre?: string; lieu?: string }[] | null;
          parcours: { lieu?: string; duree?: string }[] | null;
          langues: string[] | null;
          annees_experience: number | null;
          telephone_secretariat: string | null;
          localisation: string | null;
          utilisateurs: { nom: string | null; prenom: string | null; email: string; telephone: string | null } | null;
          specialites: { nom: string } | null;
          villes: { nom: string } | null;
          horaires_types: { jour_semaine: number; heure_debut: string; heure_fin: string }[] | null;
        };
        const m = data as unknown as M;
        return {
          cle,
          detail: {
            contact: {
              nom: m.utilisateurs?.nom ?? "",
              prenom: m.utilisateurs?.prenom ?? "",
              email: m.utilisateurs?.email ?? "",
              telephone: m.utilisateurs?.telephone ?? "",
            },
            champs: [
              { label: "Civilité", valeur: m.civilite ?? "" },
              { label: "Spécialité", valeur: m.specialites?.nom ?? "" },
              { label: "Ville", valeur: m.villes?.nom ?? "" },
              { label: "Quartier", valeur: m.quartier ?? "" },
              { label: "Tarif consultation", valeur: gnfOuVide(m.tarif_consultation) },
              {
                label: "Expérience",
                valeur: m.annees_experience ? `${m.annees_experience} ans` : "",
              },
              { label: "Tél. secrétariat", valeur: m.telephone_secretariat ?? "" },
              { label: "Localisation", valeur: m.localisation ?? "" },
              {
                label: "Diplômes",
                valeur: (m.diplomes ?? [])
                  .map((d) => [d.titre, d.lieu].filter(Boolean).join(", "))
                  .filter(Boolean)
                  .join(" ; "),
              },
              {
                label: "Parcours",
                valeur: (m.parcours ?? [])
                  .map((p) => [p.lieu, p.duree].filter(Boolean).join(", "))
                  .filter(Boolean)
                  .join(" ; "),
              },
            ],
            textes: [{ label: "Présentation", valeur: m.presentation ?? "" }],
            listes: [
              { label: "Langues", valeurs: m.langues ?? [] },
              { label: "Soins et actes", valeurs: m.soins_et_actes ?? [] },
            ],
            horaires: (m.horaires_types ?? [])
              .map((h) => ({
                jour: h.jour_semaine,
                debut: h.heure_debut.slice(0, 5),
                fin: h.heure_fin.slice(0, 5),
              }))
              .sort((a, b) => (a.jour || 7) - (b.jour || 7)),
          },
        };
      }

      const { data } = exiger(await supabase
        .from("etablissements")
        .select(
          "nom, type, description, adresse, quartier, telephone, email, services, horaires, villes ( nom ), utilisateurs!etablissements_gestionnaire_id_fkey ( nom, prenom, email, telephone )"
        )
        .eq("id", dossier.id)
        .maybeSingle());
      if (!data) return { cle, detail: null };
      type E = {
        nom: string;
        type: string;
        description: string | null;
        adresse: string | null;
        quartier: string | null;
        telephone: string | null;
        email: string | null;
        services: string[] | null;
        horaires: Record<string, { debut?: string; fin?: string }> | null;
        villes: { nom: string } | null;
        utilisateurs: { nom: string | null; prenom: string | null; email: string; telephone: string | null } | null;
      };
      const e = data as unknown as E;
      return {
        cle,
        detail: {
          contact: {
            nom: e.utilisateurs?.nom ?? "",
            prenom: e.utilisateurs?.prenom ?? "",
            email: e.utilisateurs?.email ?? "",
            telephone: e.utilisateurs?.telephone ?? "",
          },
          champs: [
            { label: "Type", valeur: e.type ?? "" },
            { label: "Ville", valeur: e.villes?.nom ?? "" },
            { label: "Quartier", valeur: e.quartier ?? "" },
            { label: "Adresse", valeur: e.adresse ?? "" },
            { label: "Téléphone", valeur: e.telephone ?? "" },
            { label: "E-mail", valeur: e.email ?? "" },
          ],
          textes: [{ label: "Description", valeur: e.description ?? "" }],
          listes: [{ label: "Services", valeurs: e.services ?? [] }],
          horaires: [],
        },
      };
    },
    [dossier?.id, dossier?.etablissement]
  );

  const cleAttendue = dossier ? `${dossier.etablissement ? "e" : "m"}:${dossier.id}` : "";
  // Clé portée dans l'état plutôt qu'un setChargement en tête d'effet, que le
  // linter interdit (react-hooks/set-state-in-effect).
  const recu = donnees.cle === cleAttendue;
  return { detail: recu ? donnees.detail : null, chargement: !recu && !erreur, erreur: !recu && erreur, recharger };
}

/** URL signée (5 min) vers une pièce du bucket privé `validation`. */
export async function urlPieceValidation(fichierPath: string): Promise<string | null> {
  const { data } = await creerClientNavigateur()
    .storage.from("validation")
    .createSignedUrl(fichierPath, 300);
  return data?.signedUrl ?? null;
}

export async function deciderDossier(
  dossier: DossierValidation,
  decision: "valide" | "refuse",
  motif?: string
): Promise<{ erreur?: string }> {
  const supabase = creerClientNavigateur();
  const table = dossier.etablissement ? "etablissements" : "medecins";
  const { data: lignes, error } = await supabase
    .from(table)
    .update({ statut: decision })
    .eq("id", dossier.id)
    .select(dossier.etablissement ? "id, gestionnaire_id" : "id");
  if (error) return { erreur: error.message };
  // Un update refusé par la RLS ne lève pas d'erreur : il ne touche aucune
  // ligne. Sans ce contrôle, la file se rechargeait à l'identique et l'écran
  // laissait croire que la décision était prise.
  if (!lignes?.length) {
    return { erreur: "Décision non enregistrée : droits insuffisants sur ce dossier." };
  }
  // La décision couvre aussi les pièces fournies. Celles d'un établissement
  // sont déposées par son gestionnaire.
  const deposant = dossier.etablissement
    ? (lignes[0] as unknown as { gestionnaire_id: string | null }).gestionnaire_id
    : dossier.id;
  const { error: erreurPieces } = deposant
    ? await supabase
        .from("documents_validation")
        .update({ statut: decision, decide_le: new Date().toISOString() })
        .eq("professionnel_id", deposant)
        .eq("statut", "en_attente")
    : { error: null };
  await tracerAudit(
    decision === "valide"
      ? dossier.etablissement ? "A approuvé un établissement" : "A approuvé un médecin"
      : dossier.etablissement ? "A rejeté un établissement" : "A rejeté un médecin",
    motif ? `${dossier.nom} · ${motif}` : dossier.nom
  );
  return erreurPieces ? { erreur: "La décision est prise, mais ses pièces sont restées « en attente »." } : {};
}

/**
 * Prévient le professionnel qu'il manque une pièce. Le dossier reste en
 * attente : c'est une relance, pas une décision. Avant, cette fonction
 * n'écrivait qu'une ligne d'audit — l'intéressé n'était prévenu de rien.
 */
export async function demanderComplement(
  dossier: DossierValidation,
  motif?: string
): Promise<{ erreur?: string }> {
  const supabase = creerClientNavigateur();
  // Pour un établissement, le destinataire est son gestionnaire.
  let destinataire = dossier.id;
  if (dossier.etablissement) {
    const { data } = await supabase
      .from("etablissements")
      .select("gestionnaire_id")
      .eq("id", dossier.id)
      .single();
    if (!data?.gestionnaire_id) {
      return { erreur: "Cet établissement n’a pas de gestionnaire à prévenir." };
    }
    destinataire = data.gestionnaire_id;
  }
  const { error } = await supabase.rpc("demander_complement_dossier", {
    p_professionnel_id: destinataire,
    p_motif: motif ?? null,
  });
  if (error) return { erreur: error.message };
  await tracerAudit(
    "A demandé un complément de dossier",
    motif ? `${dossier.nom} · ${motif}` : dossier.nom
  );
  return {};
}

/* ===== Modération ===== */

/*
 * Une écriture écartée par les droits ne remonte aucune erreur : elle touche
 * zéro ligne. Sans ce compte, l'écran annonçait une décision jamais prise.
 */
const nonEcrit = ({ error, count }: { error: unknown; count: number | null }) => Boolean(error) || count === 0;
const ERREUR_DECISION =
  "La décision n’a pas pu être enregistrée. Vérifiez votre connexion et vos droits, puis réessayez.";

export interface Signalement {
  id: string;
  /** Motif choisi par la personne qui signale. Repris au journal d'audit. */
  titre: string;
  /** Ce qui est signalé : « avis », « medecin »… */
  cible: string;
  creeLe: string;
}

export function useSignalements(): { signalements: Signalement[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<Signalement[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur()
      .from("signalements")
      .select("id, motif, cible_type, cree_le, statut")
      .in("statut", ["nouveau", "en_cours"])
      .order("cree_le", { ascending: false }));
    deposerCompteur("signalements", data?.length ?? 0);
    return (data ?? []).map((s) => ({
      id: s.id,
      titre: s.motif,
      cible: s.cible_type,
      creeLe: s.cree_le,
    }));
  });
  return { signalements: donnees, ...etat };
}

/** Classe après examen, sans prévenir personne. */
export async function classerSignalement(signalement: Signalement): Promise<{ erreur?: string }> {
  const reponse = await creerClientNavigateur()
    .from("signalements")
    .update({ statut: "traite", decision: "examiné" }, { count: "exact" })
    .eq("id", signalement.id);
  if (nonEcrit(reponse)) return { erreur: ERREUR_DECISION };
  await tracerAudit("A classé un signalement après examen", signalement.titre);
  return {};
}

/** Prévient la personne visée (notification et e-mail), puis classe le signalement. */
export async function avertirSignalement(signalement: Signalement, message: string): Promise<{ erreur?: string }> {
  const { erreur } = await posterAdmin("/api/admin/moderation/avertir", { id: signalement.id, message });
  if (erreur) return { erreur };
  pousserEmails();
  return {};
}

export interface AvisAModerer {
  id: string;
  /** Forme inscrite au journal d'audit. */
  titre: string;
  note: number;
  medecin: string;
  etiquette: "Signalé" | "Suspect";
  extrait: string;
}

/**
 * File de modération des avis.
 *
 * Les avis sont publiés dès leur dépôt (modération a posteriori) : la file
 * n'est donc pas alimentée par le statut `en_attente` seul, mais surtout par
 * les avis **signalés**. On remonte les deux, avec une étiquette distincte
 * pour que l'admin sache pourquoi la ligne est là.
 */
export function useAvisAModerer(): { avis: AvisAModerer[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<AvisAModerer[]>([], async () => {
    const supabase = creerClientNavigateur();

    // Avis visés par un signalement encore ouvert.
    const { data: signales } = exiger(await supabase
      .from("signalements")
      .select("cible_id")
      .eq("cible_type", "avis")
      .in("statut", ["nouveau", "en_cours"]));
    const idsSignales = new Set(((signales ?? []) as { cible_id: string }[]).map((s) => s.cible_id));

    const { data } = exiger(await supabase
      .from("avis")
      .select("id, note, commentaire, statut, medecins ( civilite, utilisateurs ( nom, prenom ) )")
      .or(
        idsSignales.size
          ? `statut.eq.en_attente,id.in.(${[...idsSignales].join(",")})`
          : "statut.eq.en_attente"
      ));
    type L = {
      id: string;
      note: number;
      commentaire: string | null;
      statut: string;
      medecins: { civilite: string; utilisateurs: { nom: string | null; prenom: string | null } | null } | null;
    };
    deposerCompteur("avis", data?.length ?? 0);
    return ((data ?? []) as unknown as L[]).map((a) => {
      const m = a.medecins;
      const nomMedecin = m
        ? `${m.civilite === "Pr" ? "Pr" : "Dr"} ${(m.utilisateurs?.prenom ?? "").charAt(0)}. ${m.utilisateurs?.nom ?? ""}`
        : "";
      return {
        id: a.id,
        titre: `${"★".repeat(a.note)}${"☆".repeat(5 - a.note)} — sur ${nomMedecin}`,
        note: a.note,
        medecin: nomMedecin,
        etiquette: idsSignales.has(a.id) ? ("Signalé" as const) : ("Suspect" as const),
        extrait: a.commentaire ? `« ${a.commentaire} »` : "(sans commentaire)",
      };
    });
  });
  return { avis: donnees, ...etat };
}

export async function modererAvis(
  avis: AvisAModerer,
  decision: "conservé" | "masqué" | "supprimé"
): Promise<{ erreur?: string }> {
  const supabase = creerClientNavigateur();
  const table = supabase.from("avis");
  const reponse = await (decision === "supprimé"
    ? table.delete({ count: "exact" }).eq("id", avis.id)
    : table.update({ statut: decision === "conservé" ? "publie" : "rejete" }, { count: "exact" }).eq("id", avis.id));
  if (nonEcrit(reponse)) return { erreur: ERREUR_DECISION };
  // La décision clôt aussi le signalement qui avait fait remonter l'avis :
  // sinon la ligne resterait indéfiniment dans la file.
  const { error } = await supabase
    .from("signalements")
    .update({ statut: "traite", decision })
    .eq("cible_type", "avis")
    .eq("cible_id", avis.id)
    .in("statut", ["nouveau", "en_cours"]);
  const actions = {
    conservé: "A conservé un avis",
    masqué: "A masqué un avis",
    supprimé: "A supprimé un avis",
  } as const;
  await tracerAudit(actions[decision], avis.titre);
  return error ? { erreur: "La décision est prise, mais le signalement est resté ouvert dans la file." } : {};
}

/* ===== Indicateurs d'avis (migration 0012) ===== */

/**
 * Baromètre des avis. Tout est agrégé par la fonction SQL
 * `avis_stats_globales` : rapatrier les avis pour en faire la moyenne côté
 * navigateur ne tiendrait pas la charge et donnerait des chiffres faux dès
 * qu'un avis est masqué.
 */
export interface StatsAvis {
  avisPublies: number;
  avisMasques: number;
  avisCeMois: number;
  avisMoisPrecedent: number;
  noteMoyenne: number;
  nbPositifs: number;
  nbNeutres: number;
  nbNegatifs: number;
  nbAvecReponse: number;
  nbSansReponse7j: number;
  medecinsValides: number;
  medecinsNotes: number;
  signalementsOuverts: number;
}

const STATS_VIDES: StatsAvis = {
  avisPublies: 0,
  avisMasques: 0,
  avisCeMois: 0,
  avisMoisPrecedent: 0,
  noteMoyenne: 0,
  nbPositifs: 0,
  nbNeutres: 0,
  nbNegatifs: 0,
  nbAvecReponse: 0,
  nbSansReponse7j: 0,
  medecinsValides: 0,
  medecinsNotes: 0,
  signalementsOuverts: 0,
};

export function useStatsAvis(): { stats: StatsAvis } & EtatLecture {
  const { donnees, ...etat } = useRequete<StatsAvis>(STATS_VIDES, async () => {
    const { data } = exiger(await creerClientNavigateur().rpc("avis_stats_globales"));
    const l = (data ?? [])[0];
    if (!l) return STATS_VIDES;
    return {
      avisPublies: Number(l.avis_publies) || 0,
      avisMasques: Number(l.avis_masques) || 0,
      avisCeMois: Number(l.avis_ce_mois) || 0,
      avisMoisPrecedent: Number(l.avis_mois_precedent) || 0,
      noteMoyenne: Number(l.note_moyenne) || 0,
      nbPositifs: Number(l.nb_positifs) || 0,
      nbNeutres: Number(l.nb_neutres) || 0,
      nbNegatifs: Number(l.nb_negatifs) || 0,
      nbAvecReponse: Number(l.nb_avec_reponse) || 0,
      nbSansReponse7j: Number(l.nb_sans_reponse_7j) || 0,
      medecinsValides: Number(l.medecins_valides) || 0,
      medecinsNotes: Number(l.medecins_notes) || 0,
      signalementsOuverts: Number(l.signalements_ouverts) || 0,
    };
  });
  return { stats: donnees, ...etat };
}

/** Répartition 5★ → 1★ des avis publiés. */
export function useRepartitionAvis(): { repartition: { etoiles: number; nb: number }[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<{ etoiles: number; nb: number }[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur().rpc("avis_repartition"));
    return ((data ?? []) as { etoiles: number; nb: number }[]).map((l) => ({
      etoiles: Number(l.etoiles),
      nb: Number(l.nb),
    }));
  });
  return { repartition: donnees, ...etat };
}

export type OrdreClassement = "meilleurs" | "moins_bons" | "plus_avis" | "sans_avis";

export interface LigneClassement {
  medecinId: string;
  nomComplet: string;
  specialite: string;
  ville: string;
  noteMoyenne: number;
  nbAvis: number;
  /** Moyenne bayésienne : c'est elle qui ordonne, pas la moyenne brute. */
  scorePondere: number;
  /** Assez d'avis pour que le classement soit défendable (seuil en base). */
  eligibleRecompense: boolean;
  nbSansReponse: number;
}

/**
 * Classement des médecins. Le tri « meilleurs »/« moins_bons » s'appuie sur
 * une moyenne bayésienne calculée en base : sans elle, un médecin noté 5,0
 * par un seul patient devancerait un médecin noté 4,8 par quarante — et on
 * récompenserait du bruit statistique.
 */
export function useClassementMedecins(
  ordre: OrdreClassement,
  limite: number
): { lignes: LigneClassement[] } & EtatLecture {
  // La clé de la requête vit dans l'état : tant que le résultat stocké ne
  // correspond pas à la demande courante, on est en chargement. Changer
  // d'onglet repasse donc bien en chargement, sans setState en tête d'effet
  // (que le linter React interdit).
  const [resultat, setResultat] = useState<{ cle: string; lignes: LigneClassement[]; erreur: boolean } | null>(null);
  const [version, setVersion] = useState(0);
  const cle = `${ordre}#${limite}#${version}`;

  useEffect(() => {
    let actif = true;
    creerClientNavigateur()
      .rpc("avis_classement_medecins", { p_ordre: ordre, p_limite: limite })
      .then(({ data, error }) => {
        if (!actif) return;
        setResultat({
          cle,
          erreur: Boolean(error),
          lignes: ((data ?? []) as Record<string, unknown>[]).map((l) => ({
            medecinId: String(l.medecin_id),
            nomComplet: String(l.nom_complet ?? ""),
            specialite: String(l.specialite ?? ""),
            ville: String(l.ville ?? ""),
            noteMoyenne: Number(l.note_moyenne) || 0,
            nbAvis: Number(l.nb_avis) || 0,
            scorePondere: Number(l.score_pondere) || 0,
            eligibleRecompense: Boolean(l.eligible_recompense),
            nbSansReponse: Number(l.nb_sans_reponse) || 0,
          })),
        });
      });
    return () => {
      actif = false;
    };
  }, [ordre, limite, cle]);

  const aJour = resultat?.cle === cle;
  return {
    lignes: aJour ? resultat.lignes : [],
    chargement: !aJour,
    erreur: aJour && resultat.erreur,
    recharger: () => setVersion((v) => v + 1),
  };
}

/** Seuil d'avis à partir duquel une moyenne est jugée représentative. */
export function useSeuilFiabilite(): number {
  const { donnees } = useRequete<number>(3, async () => {
    const { data } = await creerClientNavigateur().rpc("avis_seuil_fiabilite");
    return Number(data) || 3;
  });
  return donnees;
}

/* ===== Réglages de la plateforme ===== */

export interface ReglagesPlateforme {
  inscriptionsOuvertes: boolean;
  paiementEnLigne: boolean;
  modeMaintenance: boolean;
  mfaAdminObligatoire: boolean;
  /** Message affiché aux patients sur la page de maintenance, vide = texte par défaut. */
  maintenanceMessage: string;
  /** Échéance ISO du compte à rebours, vide = pas de compte à rebours. */
  maintenanceJusqua: string;
}

type CleBool = "inscriptionsOuvertes" | "paiementEnLigne" | "modeMaintenance" | "mfaAdminObligatoire";

const CLES_REGLAGES: Record<CleBool, string> = {
  inscriptionsOuvertes: "inscriptions_ouvertes",
  paiementEnLigne: "paiement_en_ligne",
  modeMaintenance: "mode_maintenance",
  mfaAdminObligatoire: "mfa_admin_obligatoire",
};

const LIBELLES_REGLAGES: Record<CleBool, string> = {
  inscriptionsOuvertes: "Inscriptions médecins ouvertes",
  paiementEnLigne: "Paiement en ligne",
  modeMaintenance: "Mode maintenance",
  mfaAdminObligatoire: "2FA administrateurs obligatoire",
};

const ERREUR_REGLAGE = "Le réglage n’a pas pu être enregistré. Vérifiez votre connexion et vos droits, puis réessayez.";

export function useReglagesPlateforme(): {
  reglages: ReglagesPlateforme;
  /** Rend un message d'erreur, ou `null` si le réglage a changé. */
  basculer: (cle: CleBool, valeur: boolean) => Promise<string | null>;
  /** Rend un message d'erreur, ou `null` si l'enregistrement a réussi. */
  enregistrerMaintenance: (message: string, jusqua: string) => Promise<string | null>;
} & EtatLecture {
  const { donnees, recharger, ...etat } = useRequete<ReglagesPlateforme>(
    {
      inscriptionsOuvertes: true,
      paiementEnLigne: true,
      modeMaintenance: false,
      mfaAdminObligatoire: false,
      maintenanceMessage: "",
      maintenanceJusqua: "",
    },
    async () => {
      // `select("*")` plutôt que la liste des colonnes : si le déploiement
      // Vercel précède l'application de la migration 0062, les colonnes
      // message/jusqua peuvent manquer un court instant — on lit alors ce
      // qui existe sans faire échouer tout l'écran de réglages.
      const { data } = exiger(await creerClientNavigateur().from("parametres_plateforme").select("*"));
      const lignes = (data ?? []) as { cle: string; valeur: boolean; message?: string | null; jusqua?: string | null }[];
      const map = new Map(lignes.map((r) => [r.cle, r]));
      const maintenance = map.get("mode_maintenance");
      return {
        inscriptionsOuvertes: map.get("inscriptions_ouvertes")?.valeur ?? true,
        paiementEnLigne: map.get("paiement_en_ligne")?.valeur ?? true,
        modeMaintenance: maintenance?.valeur ?? false,
        mfaAdminObligatoire: map.get("mfa_admin_obligatoire")?.valeur ?? false,
        maintenanceMessage: maintenance?.message ?? "",
        maintenanceJusqua: maintenance?.jusqua ?? "",
      };
    }
  );

  async function basculer(cle: CleBool, valeur: boolean): Promise<string | null> {
    const reponse = await creerClientNavigateur()
      .from("parametres_plateforme")
      .update({ valeur }, { count: "exact" })
      .eq("cle", CLES_REGLAGES[cle]);
    if (nonEcrit(reponse)) return ERREUR_REGLAGE;
    await tracerAudit("A modifié un réglage", `${LIBELLES_REGLAGES[cle]} · ${valeur ? "ON" : "OFF"}`);
    recharger();
    return null;
  }

  /** Persiste le message et l'échéance du compte à rebours de la maintenance. */
  async function enregistrerMaintenance(message: string, jusqua: string): Promise<string | null> {
    const reponse = await creerClientNavigateur()
      .from("parametres_plateforme")
      .update({ message: message.trim() || null, jusqua: jusqua || null }, { count: "exact" })
      .eq("cle", "mode_maintenance");
    // Sans ce contrôle, un échec (colonne absente, droit refusé) passait pour
    // un succès : l'écran affichait « Enregistré » mais rien n'était écrit.
    if (nonEcrit(reponse)) return ERREUR_REGLAGE;
    await tracerAudit("A modifié un réglage", "Message de maintenance");
    recharger();
    return null;
  }

  return { reglages: donnees, basculer, enregistrerMaintenance, recharger, ...etat };
}

/* ===== Référentiels (spécialités, villes, assurances) ===== */

export type CleListeContenu = "specialites" | "villes" | "assurances";

const COLONNE_LIBELLE: Record<CleListeContenu, string> = {
  specialites: "nom",
  villes: "nom",
  assurances: "libelle",
};

export function useListeContenu(cle: CleListeContenu): { liste: string[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<string[]>([], async () => {
    const colonne = COLONNE_LIBELLE[cle];
    const { data } = exiger(await creerClientNavigateur().from(cle).select(colonne).order(colonne));
    return ((data ?? []) as unknown as Record<string, string>[]).map((r) => r[colonne]);
  }, [cle]);
  return { liste: donnees, ...etat };
}

/**
 * Ajoute une entrée à un référentiel.
 *
 * `emoji` ne concerne que les spécialités : la colonne existe sur cette seule
 * table, et la laisser vide revenait à afficher le même stéthoscope pour
 * toutes les spécialités ajoutées après le seed.
 */
export async function ajouterAListeContenu(
  cle: CleListeContenu,
  valeur: string,
  emoji?: string
): Promise<{ erreur?: string }> {
  // Un insert par branche plutôt qu'une ligne construite à l'avance : les
  // colonnes diffèrent d'une table à l'autre, et le client Supabase type
  // chaque appel à partir de la table visée.
  const client = creerClientNavigateur();
  const { error } =
    cle === "assurances"
      ? await client.from(cle).insert({ libelle: valeur })
      : cle === "specialites"
        ? await client.from(cle).insert({ nom: valeur, emoji: emoji ?? emojiSpecialite(valeur) })
        : await client.from(cle).insert({ nom: valeur });
  if (error) {
    return {
      erreur:
        error.code === "23505"
          ? "Cette entrée existe déjà."
          : "Ajout refusé : le référentiel est réservé aux administrateurs.",
    };
  }
  await tracerAudit("A ajouté une entrée de référentiel", `${cle} · ${valeur}`);
  return {};
}

/**
 * Icône suggérée pour une spécialité en cours de saisie.
 *
 * Le dictionnaire répond seul dans la quasi-totalité des cas, sans réseau ni
 * latence. La route serveur — donc l'IA, donc un appel facturé — n'est
 * sollicitée que pour un nom qu'il ne reconnaît pas.
 */
export async function suggererEmojiSpecialite(nom: string): Promise<string> {
  const connu = devinerEmojiSpecialite(nom);
  if (connu) return connu;
  try {
    const reponse = await fetch("/api/admin/emoji-specialite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom }),
    });
    const { emoji } = (await reponse.json()) as { emoji?: string };
    if (reponse.ok && emoji) return emoji;
  } catch {
    // Hors ligne ou route indisponible : la pastille de secours suffit,
    // l'admin peut de toute façon corriger l'icône à la main.
  }
  return emojiDeSecours(nom);
}

/* ===== Spécialités (liste plate, mais porteuse d'une icône) ===== */

export interface SpecialiteAdmin {
  id: string;
  nom: string;
  emoji: string;
}

/**
 * Comme `useListeContenu("specialites")`, mais en conservant l'icône : l'écran
 * d'administration affiche la vignette telle que les patients la verront sur
 * l'accueil, ce qu'une simple liste de noms ne permettait pas.
 */
export function useSpecialitesAdmin(): { specialites: SpecialiteAdmin[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<SpecialiteAdmin[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur()
      .from("specialites")
      .select("id, nom, emoji")
      .order("nom"));
    return ((data ?? []) as { id: string; nom: string; emoji: string | null }[]).map((s) => ({
      ...s,
      emoji: s.emoji ?? emojiSpecialite(s.nom),
    }));
  });
  return { specialites: donnees, ...etat };
}

/**
 * Retire une spécialité du référentiel.
 *
 * `medecins.specialite_id` la référence sans `on delete` : Postgres refuse
 * donc la suppression tant qu'un praticien y est rattaché. C'est le bon
 * comportement — effacer la spécialité viderait sa fiche — mais le code
 * d'erreur brut n'apprendrait rien à l'admin, d'où le message explicite.
 */
export async function retirerSpecialite(id: string, nom: string): Promise<{ erreur?: string }> {
  const { data, error } = await creerClientNavigateur()
    .from("specialites")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) {
    return {
      erreur:
        error.code === "23503"
          ? `« ${nom} » ne peut pas être retirée : des professionnels y sont rattachés.`
          : "Suppression refusée : le référentiel est réservé aux administrateurs.",
    };
  }
  // Un DELETE bloqué par la RLS ne lève rien : il touche zéro ligne.
  if (!data || data.length === 0) return { erreur: "Suppression refusée." };
  await tracerAudit("A retiré une spécialité du référentiel", nom);
  return {};
}

/** Corrige l'icône d'une spécialité déjà référencée. */
export async function changerEmojiSpecialite(
  id: string,
  nom: string,
  emoji: string
): Promise<{ erreur?: string }> {
  const { data, error } = await creerClientNavigateur()
    .from("specialites")
    .update({ emoji })
    .eq("id", id)
    .select("id");
  if (error) return { erreur: "Modification refusée : le référentiel est réservé aux administrateurs." };
  // Un UPDATE bloqué par la RLS ne lève rien : il touche zéro ligne.
  if (!data || data.length === 0) return { erreur: "Modification refusée." };
  await tracerAudit("A modifié l'icône d'une spécialité", `${nom} · ${emoji}`);
  return {};
}

/* ===== Communes (référentiel rattaché à une ville, migration 0023) ===== */

export interface CommuneAdmin {
  id: string;
  nom: string;
}

/** Villes, avec l'identifiant auquel les communes se rattachent. */
export function useVillesAdmin(): { villes: CommuneAdmin[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<CommuneAdmin[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur().from("villes").select("id, nom").order("nom"));
    return data ?? [];
  });
  return { villes: donnees, ...etat };
}

export function useCommunesAdmin(villeId: string | undefined): { communes: CommuneAdmin[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<CommuneAdmin[]>(
    [],
    async () => {
      if (!villeId) return [];
      const { data } = exiger(await creerClientNavigateur()
        .from("communes")
        .select("id, nom")
        .eq("ville_id", villeId)
        .order("nom"));
      return data ?? [];
    },
    [villeId]
  );
  return { communes: donnees, ...etat };
}

export async function ajouterCommune(
  villeId: string,
  nom: string
): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur()
    .from("communes")
    .insert({ ville_id: villeId, nom });
  if (error) {
    // La contrainte unique (ville, nom) est le cas courant : l'admin
    // retape une commune déjà présente. Le message brut de Postgres ne lui
    // apprendrait rien.
    return {
      erreur:
        error.code === "23505"
          ? "Cette commune existe déjà."
          : "Ajout refusé : le référentiel est réservé aux administrateurs.",
    };
  }
  await tracerAudit("A ajouté une commune au référentiel", nom);
  return {};
}

export async function retirerCommune(id: string, nom: string): Promise<{ erreur?: string }> {
  const { data, error } = await creerClientNavigateur()
    .from("communes")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) return { erreur: "Suppression refusée : le référentiel est réservé aux administrateurs." };
  // Un DELETE bloqué par la RLS ne lève rien : il touche zéro ligne.
  if (!data || data.length === 0) return { erreur: "Suppression refusée." };
  await tracerAudit("A retiré une commune du référentiel", nom);
  return {};
}

/* ===== Vedettes ===== */

export interface Vedette {
  id: string;
  nom: string;
  detail: string;
  actif: boolean;
}

/** Nombre de médecins validés d'une ville ou d'une spécialité. */
export interface Couverture {
  id: string;
  nom: string;
  medecins: number;
}

export interface CouvertureVille extends Couverture {
  /** Rendez-vous pris sur 30 jours : la demande. */
  rdv: number;
}

const JOURS_DEMANDE = 30;

/**
 * Couverture du pays : médecins validés par ville et par spécialité, et
 * rendez-vous pris par ville. Les rendez-vous sont comptés par la base, aucun
 * n'est lu : la console n'a pas à voir qui consulte qui.
 */
export function useCouverture(): { villes: CouvertureVille[]; specialites: Couverture[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<{ villes: CouvertureVille[]; specialites: Couverture[] }>(
    { villes: [], specialites: [] },
    async () => {
      const supabase = creerClientNavigateur();
      type Referentiel = { id: string; nom: string };
      const [villes, specialites, medecins] = await Promise.all([
        supabase.from("villes").select("id, nom").order("nom"),
        supabase.from("specialites").select("id, nom").order("nom"),
        supabase.from("medecins").select("ville_id, specialite_id").eq("statut", "valide").limit(PLAFOND_LECTURE),
      ]);
      const lignes = (exiger(medecins).data ?? []) as { ville_id: string | null; specialite_id: string | null }[];
      const compter = (liste: Referentiel[], cle: "ville_id" | "specialite_id") =>
        liste
          .map((r) => ({ id: r.id, nom: r.nom, medecins: lignes.filter((m) => m[cle] === r.id).length }))
          .sort((a, b) => b.medecins - a.medecins);
      const depuis = new Date(Date.now() - JOURS_DEMANDE * 86_400_000).toISOString();
      const parVille = await Promise.all(
        compter((exiger(villes).data ?? []) as Referentiel[], "ville_id").map(async (v) => {
          // Sans médecin, une ville ne peut pas avoir de rendez-vous.
          if (v.medecins === 0) return { ...v, rdv: 0 };
          const { count } = exiger(await supabase
            .from("rendez_vous")
            .select("id, medecins!inner ( ville_id )", { count: "exact", head: true })
            .eq("medecins.ville_id", v.id)
            .gte("cree_le", depuis));
          return { ...v, rdv: count ?? 0 };
        })
      );
      return { villes: parVille, specialites: compter((exiger(specialites).data ?? []) as Referentiel[], "specialite_id") };
    }
  );
  return { ...donnees, ...etat };
}

export function useVedettes(): { vedettes: Vedette[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<Vedette[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur()
      .from("medecins")
      .select("id, civilite, en_vedette, utilisateurs ( nom, prenom ), specialites ( nom ), villes ( nom )")
      .eq("statut", "valide"));
    type L = {
      id: string;
      civilite: string;
      en_vedette: boolean;
      utilisateurs: { nom: string | null; prenom: string | null } | null;
      specialites: { nom: string } | null;
      villes: { nom: string } | null;
    };
    return ((data ?? []) as unknown as L[]).map((m) => ({
      id: m.id,
      nom: `${m.civilite === "Pr" ? "Pr" : "Dr"} ${m.utilisateurs?.prenom ?? ""} ${m.utilisateurs?.nom ?? ""}`.trim(),
      detail: [m.specialites?.nom, m.villes?.nom].filter(Boolean).join(", "),
      actif: m.en_vedette,
    }));
  });
  return { vedettes: donnees, ...etat };
}

export async function basculerVedette(id: string, actif: boolean): Promise<{ erreur?: string }> {
  const reponse = await creerClientNavigateur()
    .from("medecins")
    .update({ en_vedette: actif }, { count: "exact" })
    .eq("id", id);
  if (nonEcrit(reponse)) return { erreur: ERREUR_DECISION };
  await tracerAudit(actif ? "A mis un médecin en vedette" : "A retiré un médecin des vedettes", id);
  return {};
}

/* ===== Annonces ===== */

export interface Annonce {
  id: string;
  message: string;
  /** Destinataires, ville comprise : « Tous les patients · Kindia ». */
  segment: string;
  canaux: string[];
  date: string | null;
  /** Voir STATUTS_DIFFUSION. Toute autre valeur : l'annonce n'est partie à personne. */
  statut: string;
}

export function useAnnonces(): { annonces: Annonce[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<Annonce[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur()
      .from("annonces")
      .select("id, message, segment, canaux, date_envoi, statut")
      .order("cree_le", { ascending: false }));
    return (data ?? []).map((a) => ({
      id: a.id,
      message: a.message,
      segment: a.segment,
      canaux: a.canaux ?? [],
      date: a.date_envoi,
      statut: a.statut,
    }));
  });
  return { annonces: donnees, ...etat };
}

export interface CiblageAnnonce {
  segment: Segment;
  /** Nulle : toutes les villes. */
  ville: string | null;
  email: boolean;
}

/** Combien de personnes recevraient cette annonce. N'envoie rien. */
export async function compterDestinataires(ciblage: CiblageAnnonce): Promise<{ erreur?: string; destinataires?: number }> {
  return posterAdmin("/api/admin/annonces", { ...ciblage, apercu: true });
}

/** Diffuse l'annonce : notification à chacun, et e-mail si demandé. */
export async function envoyerAnnonce(
  message: string,
  ciblage: CiblageAnnonce
): Promise<{ erreur?: string; destinataires?: number; notifies?: number }> {
  const reponse = await posterAdmin<{ destinataires: number; notifies: number }>("/api/admin/annonces", { ...ciblage, message });
  if (!reponse.erreur && ciblage.email) pousserEmails();
  return reponse;
}

/* ===== Équipe admin (permissions, spec C.7.10 — migration 0043) ===== */

export interface AdminEquipe {
  id: string;
  nom: string;
  email: string;
  permissions: string[];
  /** actif | suspendu */
  statut: string;
  actif: boolean;
  /** Compte indéboulonnable : toutes les permissions, jamais désactivable. */
  principal: boolean;
  creeLe: string;
  derniereConnexion: string | null;
  /**
   * « À l'instant », « il y a 2 h », « 3 juillet 2026 » ou « Jamais ».
   * Calculé ici et non à l'affichage : le linter React refuse `Date.now()`
   * pendant le rendu — une valeur qui change à chaque re-rendu n'a rien à
   * faire dans du JSX.
   */
  derniereConnexionLibelle: string;
}

function libelleConnexion(iso: string | null): string {
  if (!iso) return "Jamais";
  const ecart = Date.now() - new Date(iso).getTime();
  if (ecart < 60_000) return "À l’instant";
  if (ecart < 3_600_000) return `il y a ${Math.floor(ecart / 60_000)} min`;
  if (ecart < 86_400_000) return `il y a ${Math.floor(ecart / 3_600_000)} h`;
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * L'équipe d'administration, dernière connexion comprise.
 *
 * Passe par la fonction `admins_equipe()` : « dernière connexion » vit dans
 * `auth.users`, que la RLS n'expose à personne. Un SELECT sur `utilisateurs`
 * ne pourrait donc pas dire qui s'est connecté, ni quand.
 */
export function useEquipeAdmin(): EtatLecture & { admins: AdminEquipe[] } {
  const { donnees: admins, ...etat } = useRequete<AdminEquipe[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur().rpc("admins_equipe"));
    type L = {
      id: string;
      email: string;
      nom: string | null;
      prenom: string | null;
      permissions: string[] | null;
      statut: string;
      principal: boolean;
      cree_le: string;
      derniere_connexion: string | null;
    };
    return ((data ?? []) as L[]).map((u) => ({
      id: u.id,
      nom: `${u.prenom ?? ""} ${u.nom ?? ""}`.trim() || u.email,
      email: u.email,
      permissions: u.permissions ?? [],
      statut: u.statut,
      actif: u.statut === "actif",
      principal: u.principal,
      creeLe: u.cree_le,
      derniereConnexion: u.derniere_connexion,
      derniereConnexionLibelle: libelleConnexion(u.derniere_connexion),
    }));
  });
  return { admins, ...etat };
}

/** Droits de l'administrateur connecté — ce qui commande toute la console. */
export interface DroitsAdmin {
  id: string;
  permissions: string[];
  principal: boolean;
}

export function useDroitsAdmin(actif = true): { droits: DroitsAdmin | null; chargement: boolean } {
  const { donnees } = useRequete<{ pret: boolean; droits: DroitsAdmin | null }>(
    { pret: false, droits: null },
    async () => {
      // `actif` évite la requête là où la réponse est connue d'avance : le
      // tiroir mobile monte pour tous les rôles, et un patient n'a pas de
      // droits d'administration à aller chercher.
      if (!actif) return { pret: true, droits: null };
      const supabase = creerClientNavigateur();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return { pret: true, droits: null };
      const { data } = await supabase
        .from("utilisateurs")
        .select("id, role, statut, sous_roles_admin, admin_principal")
        .eq("id", auth.user.id)
        .maybeSingle();
      // Un administrateur suspendu n'est plus administrateur : même règle
      // qu'en base (`est_admin()`), sinon l'écran ouvrirait des sections que
      // la RLS refuserait ensuite ligne par ligne.
      if (!data || data.role !== "admin" || data.statut !== "actif") return { pret: true, droits: null };
      return {
        pret: true,
        droits: {
          id: data.id,
          permissions: data.sous_roles_admin ?? [],
          principal: Boolean(data.admin_principal),
        },
      };
    },
    [actif]
  );
  return { droits: donnees.droits, chargement: !donnees.pret };
}

/** Message rendu quand la RLS refuse une écriture sans lever d'erreur. */
const REFUS_EQUIPE =
  "Modification refusée : la gestion de l’équipe demande la permission « Équipe admin ».";

/**
 * Donne ou retire des permissions. Écrit directement dans `utilisateurs` :
 * la RLS (`upd_utilisateurs_admin`) et le trigger `bloquer_escalade_role`
 * portent toutes les règles — permission « Équipe admin » exigée, pas de
 * modification de ses propres droits, compte principal intouchable.
 */
export async function majPermissionsAdmin(
  admin: AdminEquipe,
  permissions: string[]
): Promise<{ erreur?: string }> {
  const { data, error } = await creerClientNavigateur()
    .from("utilisateurs")
    .update({ sous_roles_admin: permissions })
    .eq("id", admin.id)
    .select("id");
  // Les refus du trigger remontent en clair, et en français : les afficher
  // tels quels vaut mieux qu'un message générique qui masquerait la raison.
  if (error) return { erreur: error.message };
  // Un UPDATE bloqué par la RLS ne lève rien : il touche zéro ligne.
  if (!data?.length) return { erreur: REFUS_EQUIPE };
  await tracerAudit(
    "A modifié les permissions d'un administrateur",
    `${admin.nom} · ${permissions.join(", ") || "aucune permission"}`
  );
  return {};
}

/** Appel d'une route /api/admin : le refus rédigé par le serveur l'emporte. */
async function appelAdmin(
  url: string,
  init: RequestInit,
  echec: string
): Promise<{ erreur?: string }> {
  try {
    const reponse = await fetch(url, init);
    const corps = await reponse.json().catch(() => ({}));
    return reponse.ok ? {} : { erreur: corps.erreur ?? echec };
  } catch {
    return { erreur: "Connexion impossible. Vérifiez votre réseau, puis réessayez." };
  }
}

export interface NouveauCompteAdmin {
  nomComplet: string;
  email: string;
  motDePasse: string;
  permissions: string[];
}

/**
 * Ouvre un compte administrateur. Passe par le serveur : créer un compte
 * d'authentification exige la clé service_role, qu'aucune page ne détient.
 */
export async function creerCompteAdmin(compte: NouveauCompteAdmin): Promise<{ erreur?: string }> {
  return appelAdmin(
    "/api/admin/equipe",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(compte),
    },
    "La création du compte a échoué."
  );
}

/** Désactive (ou réactive) un compte : le bannissement ferme sa session. */
export async function majStatutAdmin(id: string, actif: boolean): Promise<{ erreur?: string }> {
  return appelAdmin(
    `/api/admin/equipe/${id}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actif }),
    },
    "Le changement d’état a échoué."
  );
}

/**
 * Change le mot de passe du compte administrateur principal — le sien, et
 * seulement le sien (la route refuse tout autre appelant). L'ancien mot de
 * passe est exigé et vérifié côté serveur ; aucun lien n'est envoyé par
 * courriel, mais un avis part après coup.
 */
export async function changerMotDePassePrincipal(
  actuel: string,
  nouveau: string
): Promise<{ erreur?: string }> {
  return appelAdmin(
    "/api/admin/equipe/mot-de-passe",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actuel, nouveau }),
    },
    "Le changement de mot de passe a échoué."
  );
}

export async function supprimerCompteAdmin(id: string): Promise<{ erreur?: string }> {
  return appelAdmin(`/api/admin/equipe/${id}`, { method: "DELETE" }, "La suppression a échoué.");
}

/**
 * Réinitialise la 2FA d'un administrateur (son téléphone est perdu). Réservé au
 * compte principal : la route refuse tout autre appelant.
 */
export async function reinitialiser2faAdmin(utilisateurId: string): Promise<{ erreur?: string }> {
  return appelAdmin(
    "/api/admin/2fa",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utilisateurId }),
    },
    "La réinitialisation de la 2FA a échoué."
  );
}

/* ===== Configuration des abonnements (tarifs_plateforme) ===== */

/** Message rendu à l'écran quand la RLS refuse l'écriture sans lever d'erreur. */
export const ERREUR_DROIT_FINANCE =
  "Tarifs non enregistrés : leur modification est réservée aux administrateurs disposant du sous-rôle « Finance ».";

/**
 * Explique un refus de la RLS en français. Sans ça, un visiteur qui n'est pas
 * administrateur lisait « réservé au sous-rôle Finance » (faux : il lui manque
 * le rôle admin tout court) suivi du message brut de PostgreSQL.
 * Appelée seulement sur le chemin d'erreur : deux allers-retours de plus, mais
 * uniquement quand l'enregistrement a déjà échoué.
 */
async function messageRefus(): Promise<string> {
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Session expirée — reconnectez-vous pour enregistrer.";
  const { data: admin } = await supabase.rpc("est_admin");
  if (!admin) {
    return "Enregistrement refusé : ce compte n'est pas un compte administrateur.";
  }
  return ERREUR_DROIT_FINANCE;
}

export interface ConsommationSmsFormule {
  formule: string;
  abonnes: number;
  quotaTotal: number;
  consommes: number;
  coutGnf: number;
}

/**
 * Consommation SMS du mois en cours, agrégée par formule.
 *
 * Ce que l'admin doit voir : ce qu'il devra à l'agrégateur ce mois-ci, et
 * quelles formules approchent de leur quota — c'est le signe d'un palier mal
 * calibré, à corriger avant qu'il ne coûte plus qu'il ne rapporte.
 *
 * La vue `consommation_sms_mois` applique la RLS de l'appelant : un admin sans
 * le sous-rôle Finance ne verra rien, ce qui est voulu (spec C.7.10).
 */
export function useConsommationSms(): {
  formules: ConsommationSmsFormule[];
  total: ConsommationSmsFormule;
} & EtatLecture {
  const { donnees, ...etat } = useRequete<ConsommationSmsFormule[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur()
      .from("consommation_sms_mois")
      .select("formule, quota_sms, consommes, cout_gnf"));
    const lignes = (data ?? []) as { formule: string; quota_sms: number; consommes: number; cout_gnf: number }[];
    const parFormule = new Map<string, ConsommationSmsFormule>();
    for (const l of lignes) {
      const acc = parFormule.get(l.formule) ?? { formule: l.formule, abonnes: 0, quotaTotal: 0, consommes: 0, coutGnf: 0 };
      acc.abonnes += 1;
      acc.quotaTotal += l.quota_sms;
      acc.consommes += l.consommes;
      acc.coutGnf += l.cout_gnf;
      parFormule.set(l.formule, acc);
    }
    return [...parFormule.values()].sort((a, b) => b.coutGnf - a.coutGnf);
  });

  const total = donnees.reduce(
    (t, f) => ({
      formule: "Total",
      abonnes: t.abonnes + f.abonnes,
      quotaTotal: t.quotaTotal + f.quotaTotal,
      consommes: t.consommes + f.consommes,
      coutGnf: t.coutGnf + f.coutGnf,
    }),
    { formule: "Total", abonnes: 0, quotaTotal: 0, consommes: 0, coutGnf: 0 }
  );
  return { formules: donnees, total, ...etat };
}

export interface LigneTarif {
  formule: string;
  prixMensuel: number;
  prixAnnuel: number;
  essaiJours: number;
  /** SMS inclus dans la formule, par période facturée. */
  quotaSms: number;
  /**
   * Assistant(e)s qu'un médecin de cette formule peut rattacher (0044).
   * Par médecin, y compris sur un palier établissement : un(e) assistant(e)
   * dépend d'un praticien, jamais d'une structure.
   */
  assistantsInclus: number;
  /** Taille visée par un palier établissement ; nul pour une formule médecin. */
  medecinsMin: number | null;
  /** Nul = pas de plafond (le « + » de « 16+ »). */
  medecinsMax: number | null;
}

export function useConfigAbonnements(): {
  tarifs: LigneTarif[];
  enregistrer: (formule: string, d: Partial<LigneTarif>) => Promise<{ erreur?: string }>;
} & EtatLecture {
  const { donnees, ...etat } = useRequete<LigneTarif[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur().from("tarifs_plateforme").select("*").order("prix_mensuel"));
    return (data ?? []).map((t) => ({
      formule: t.formule,
      prixMensuel: t.prix_mensuel,
      prixAnnuel: t.prix_annuel,
      essaiJours: t.essai_jours,
      quotaSms: t.quota_sms,
      assistantsInclus: t.assistants_inclus ?? 0,
      medecinsMin: t.medecins_min,
      medecinsMax: t.medecins_max,
    }));
  });

  async function enregistrer(formule: string, d: Partial<LigneTarif>): Promise<{ erreur?: string }> {
    const maj: Record<string, unknown> = {};
    if (d.prixMensuel !== undefined) maj.prix_mensuel = d.prixMensuel;
    if (d.prixAnnuel !== undefined) maj.prix_annuel = d.prixAnnuel;
    if (d.essaiJours !== undefined) maj.essai_jours = d.essaiJours;
    if (d.quotaSms !== undefined) maj.quota_sms = d.quotaSms;
    if (d.assistantsInclus !== undefined) maj.assistants_inclus = d.assistantsInclus;
    // `null` est une valeur voulue (pas de plafond) : tester `!== undefined`
    // et non la véracité, sinon vider le champ n'effacerait jamais la borne.
    if (d.medecinsMin !== undefined) maj.medecins_min = d.medecinsMin;
    if (d.medecinsMax !== undefined) maj.medecins_max = d.medecinsMax;
    const { data, error } = await creerClientNavigateur()
      .from("tarifs_plateforme")
      .update(maj)
      .eq("formule", formule)
      .select("formule");
    if (error) return { erreur: error.message };
    // La policy `mod_tarifs` exige le sous-rôle Finance : pour un admin qui ne
    // l'a pas, l'UPDATE touche 0 ligne SANS remonter d'erreur. Sans ce
    // contrôle l'écran annonçait « ✓ Enregistré » alors que rien n'était écrit.
    if (!data?.length) return { erreur: await messageRefus() };
    etat.recharger();
    return {};
  }

  return { tarifs: donnees, enregistrer, ...etat };
}

/*
 * Les compteurs financiers vivent désormais dans `useKpiFinances()`, qui les
 * calcule en SQL en un seul aller-retour (fonction `kpi_finances`, migration
 * 0042) au lieu de cinq requêtes additionnées dans le navigateur.
 */

/* ===== Paiements à rapprocher ===== */

export interface PaiementARapprocher {
  id: string;
  /** Ce qui est acheté décide de la fonction à appeler pour confirmer. */
  famille: "abonnement" | "recharge";
  nom: string;
  role: string;
  /** « Premium mensuel » ou « 500 SMS ». */
  objet: string;
  montantGnf: number;
  moyen: string;
  numeroPayeur: string;
  reference: string;
  referenceOperateur: string;
  creeLe: string;
}

/**
 * La file de l'admin Finance : tous les versements déclarés, abonnements ET
 * recharges SMS, les plus anciens d'abord — un professionnel qui a payé
 * attend son activation.
 *
 * Une seule file pour les deux familles : le geste de l'admin est le même
 * (retrouver le versement sur le compte marchand, puis trancher), et deux
 * cartes jumelles l'obligeraient à surveiller deux endroits.
 *
 * Les jointures sont NOMMÉES par prudence : chaque table porte une seconde FK
 * vers `utilisateurs` (`decide_par`, `valide_par`), et PostgREST renverrait
 * alors PGRST201 — l'écran afficherait une file vide sans la moindre erreur.
 */
export function usePaiementsARapprocher(): { paiements: PaiementARapprocher[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<PaiementARapprocher[]>([], async () => {
    const supabase = creerClientNavigateur();
    const nomDe = (u: { nom?: string; prenom?: string } | null) =>
      `${u?.prenom ?? ""} ${u?.nom ?? ""}`.trim() || "Compte supprimé";

    const reponses = await Promise.all([
      supabase
        .from("paiements_abonnement")
        .select(
          "id, formule, periode, montant_gnf, moyen, numero_payeur, reference, reference_operateur, cree_le, type_titulaire, utilisateurs!paiements_abonnement_titulaire_id_fkey ( nom, prenom )"
        )
        .eq("statut", "en_attente"),
      supabase
        .from("achats_sms")
        .select(
          "id, segments, prix_gnf, moyen_paiement, numero_payeur, reference, reference_paiement, cree_le, utilisateurs!achats_sms_titulaire_id_fkey ( nom, prenom, role )"
        )
        .eq("statut", "en_attente"),
    ]);
    reponses.forEach(exiger);
    const [{ data: abonnements }, { data: recharges }] = reponses;

    const lignes: PaiementARapprocher[] = [
      ...(abonnements ?? []).map((p) => ({
        id: p.id,
        famille: "abonnement" as const,
        nom: nomDe(p.utilisateurs as unknown as { nom?: string; prenom?: string } | null),
        role: p.type_titulaire,
        objet: `Abonnement ${p.formule} ${p.periode === "annuel" ? "annuel" : "mensuel"}`,
        montantGnf: p.montant_gnf,
        moyen: p.moyen,
        numeroPayeur: p.numero_payeur ?? "",
        reference: p.reference,
        referenceOperateur: p.reference_operateur ?? "",
        creeLe: p.cree_le,
      })),
      ...(recharges ?? []).map((a) => {
        const u = a.utilisateurs as unknown as { nom?: string; prenom?: string; role?: string } | null;
        return {
          id: a.id,
          famille: "recharge" as const,
          nom: nomDe(u),
          role: u?.role ?? "",
          objet: `Recharge ${a.segments.toLocaleString("fr-FR")} SMS`,
          montantGnf: a.prix_gnf,
          moyen: a.moyen_paiement ?? "",
          numeroPayeur: a.numero_payeur ?? "",
          reference: a.reference ?? "",
          referenceOperateur: a.reference_paiement ?? "",
          creeLe: a.cree_le,
        };
      }),
    ];
    deposerCompteur("versements", lignes.length);
    return lignes.sort((a, b) => a.creeLe.localeCompare(b.creeLe));
  });
  return { paiements: donnees, ...etat };
}

/**
 * Confirme la réception d'un versement : c'est CE geste qui active
 * l'abonnement ou crédite les SMS, côté serveur. L'écran n'écrit jamais
 * lui-même dans `abonnements` ni dans les compteurs.
 */
export async function confirmerPaiement(paiement: PaiementARapprocher): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur().rpc(
    paiement.famille === "abonnement" ? "confirmer_paiement_abonnement" : "confirmer_achat_sms",
    { p_id: paiement.id, p_reference_operateur: paiement.referenceOperateur || null }
  );
  if (error) {
    const refus = error.code === "42501" || /administration financière/i.test(error.message);
    return { erreur: refus ? await messageRefus() : error.message };
  }
  await tracerAudit("A confirmé un paiement", `${paiement.nom} · ${paiement.objet} · ${paiement.reference}`);
  return {};
}

/** Refus : le motif est obligatoire, la fonction serveur le vérifie aussi. */
export async function refuserPaiement(
  paiement: PaiementARapprocher,
  motif: string
): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur().rpc(
    paiement.famille === "abonnement" ? "refuser_paiement_abonnement" : "refuser_achat_sms",
    { p_id: paiement.id, p_motif: motif }
  );
  if (error) {
    const refus = error.code === "42501" || /administration financière/i.test(error.message);
    return { erreur: refus ? await messageRefus() : error.message };
  }
  await tracerAudit("A refusé un paiement", `${paiement.nom} · ${paiement.objet} · ${paiement.reference}`);
  return {};
}

/* ===== Coordonnées d'encaissement ===== */

export interface CompteEncaissement {
  code: string;
  libelle: string;
  numeroMarchand: string;
  codeUssd: string;
}

/**
 * Où les professionnels doivent verser. Tant que le numéro marchand est vide,
 * l'écran de paiement ne peut donner aucune consigne : c'est le premier
 * réglage à faire avant d'ouvrir le paiement.
 */
export function useComptesEncaissement(): {
  comptes: CompteEncaissement[];
  enregistrer: (compte: CompteEncaissement, numeroMarchand: string) => Promise<{ erreur?: string }>;
} & EtatLecture {
  const { donnees, ...etat } = useRequete<CompteEncaissement[]>([], async () => {
    const { data } = exiger(await creerClientNavigateur()
      .from("comptes_encaissement")
      .select("code, libelle, numero_marchand, code_ussd")
      .order("ordre"));
    return (data ?? []).map((c) => ({
      code: c.code,
      libelle: c.libelle,
      numeroMarchand: c.numero_marchand ?? "",
      codeUssd: c.code_ussd ?? "",
    }));
  });

  async function enregistrer({ code, libelle }: CompteEncaissement, numeroMarchand: string): Promise<{ erreur?: string }> {
    const { data, error } = await creerClientNavigateur()
      .from("comptes_encaissement")
      .update({ numero_marchand: numeroMarchand.trim() || null })
      .eq("code", code)
      .select("code");
    if (error) return { erreur: error.message };
    // Même piège que les tarifs : un UPDATE refusé par la RLS ne renvoie ni
    // erreur ni ligne, et l'écran annoncerait « enregistré » sans rien changer.
    if (!data?.length) return { erreur: await messageRefus() };
    // C'est là que les professionnels versent : tout changement laisse une trace.
    await tracerAudit("A modifié un numéro marchand", `${libelle} · ${numeroMarchand.trim() || "numéro retiré"}`);
    etat.recharger();
    return {};
  }

  return { comptes: donnees, enregistrer, ...etat };
}

/* ===== Historique financier ===== */

export type FamilleFinance = "abonnement" | "recharge" | "remboursement";

/**
 * Une ligne de l'historique, quelle que soit sa provenance. Les trois tables
 * répondent à la même question — « qui a payé quoi, quand, et où en est-on » —
 * et les mêler dans une seule liste évite à l'admin de recouper trois écrans.
 */
export interface LigneFinance {
  id: string;
  famille: FamilleFinance;
  nom: string;
  objet: string;
  montantGnf: number;
  moyen: string;
  reference: string;
  /** en_attente | confirme | refuse | annule | rembourse */
  statut: string;
  /** Date qui fait foi pour cette ligne : décision si elle a eu lieu, sinon demande. */
  date: string;
  motif: string;
  /** Remboursements seulement : le versement sur lequel ils portent. */
  sourceId?: string;
}

const nomUtilisateur = (u: { nom?: string; prenom?: string } | null) =>
  `${u?.prenom ?? ""} ${u?.nom ?? ""}`.trim() || "Compte supprimé";

/**
 * Tout l'historique des mouvements, du plus récent au plus ancien.
 *
 * Les trois requêtes sont bornées à 1 000 lignes chacune (le plafond de l'API)
 * et fusionnées ici ; `incomplet` dit si l'une d'elles en contient davantage. À
 * l'échelle où se trouve la plateforme, c'est un aller-retour contre trois
 * écrans à recouper. Le jour où le volume l'exigera, c'est cette fonction —
 * et elle seule — qui deviendra une vue paginée en SQL.
 */
export function useHistoriqueFinances(): {
  lignes: LigneFinance[];
  /** Il existe des mouvements plus anciens que ceux de la liste. */
  incomplet: boolean;
} & EtatLecture {
  const { donnees, ...etat } = useRequete({ lignes: [] as LigneFinance[], incomplet: false }, async () => {
    const supabase = creerClientNavigateur();
    const reponses = await Promise.all([
      supabase
        .from("paiements_abonnement")
        .select(
          "id, formule, periode, montant_gnf, moyen, reference, statut, motif_refus, cree_le, decide_le, utilisateurs!paiements_abonnement_titulaire_id_fkey ( nom, prenom )",
          { count: "exact" }
        )
        .order("cree_le", { ascending: false })
        .limit(PLAFOND_LECTURE),
      supabase
        .from("achats_sms")
        .select(
          "id, segments, prix_gnf, moyen_paiement, reference, statut, motif_refus, cree_le, valide_le, utilisateurs!achats_sms_titulaire_id_fkey ( nom, prenom )",
          { count: "exact" }
        )
        .order("cree_le", { ascending: false })
        .limit(PLAFOND_LECTURE),
      supabase
        .from("remboursements")
        .select(
          "id, montant_gnf, motif, cree_le, paiement_id, achat_sms_id, utilisateurs!remboursements_titulaire_id_fkey ( nom, prenom )",
          { count: "exact" }
        )
        .order("cree_le", { ascending: false })
        .limit(PLAFOND_LECTURE),
    ]);
    reponses.forEach(exiger);
    const [{ data: abos }, { data: sms }, { data: rembours }] = reponses;

    const lignes: LigneFinance[] = [
      ...(abos ?? []).map((p) => ({
        id: p.id,
        famille: "abonnement" as const,
        nom: nomUtilisateur(p.utilisateurs as unknown as { nom?: string; prenom?: string } | null),
        objet: `Abonnement ${p.formule} ${p.periode === "annuel" ? "annuel" : "mensuel"}`,
        montantGnf: p.montant_gnf,
        moyen: p.moyen ?? "",
        reference: p.reference ?? "",
        statut: p.statut,
        date: p.decide_le ?? p.cree_le,
        motif: p.motif_refus ?? "",
      })),
      ...(sms ?? []).map((a) => ({
        id: a.id,
        famille: "recharge" as const,
        nom: nomUtilisateur(a.utilisateurs as unknown as { nom?: string; prenom?: string } | null),
        objet: `Recharge ${a.segments.toLocaleString("fr-FR")} SMS`,
        montantGnf: a.prix_gnf,
        moyen: a.moyen_paiement ?? "",
        reference: a.reference ?? "",
        // `achats_sms` dit « payé » là où un abonnement dit « confirmé » :
        // sans cette traduction, le filtre « Confirmés » raterait les SMS.
        statut: a.statut === "paye" ? "confirme" : a.statut,
        date: a.valide_le ?? a.cree_le,
        motif: a.motif_refus ?? "",
      })),
      ...(rembours ?? []).map((r) => ({
        id: r.id,
        famille: "remboursement" as const,
        nom: nomUtilisateur(r.utilisateurs as unknown as { nom?: string; prenom?: string } | null),
        objet: r.paiement_id ? "Remboursement d’abonnement" : "Remboursement de recharge",
        montantGnf: r.montant_gnf,
        moyen: "",
        reference: "",
        statut: "rembourse",
        date: r.cree_le,
        motif: r.motif ?? "",
        // Rattacher le remboursement à SON versement, et non au titulaire :
        // c'est la seule façon de savoir ce qu'il reste à rendre sur celui-ci
        // quand un professionnel en a plusieurs.
        sourceId: (r.paiement_id ?? r.achat_sms_id) as string,
      })),
    ];
    return {
      lignes: lignes.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
      incomplet: reponses.some((r) => (r.count ?? 0) > (r.data?.length ?? 0)),
    };
  });
  return { ...donnees, ...etat };
}

/* ===== Abonnements en portefeuille ===== */

export interface AbonnementAdmin {
  id: string;
  titulaireId: string;
  nom: string;
  role: string;
  formule: string;
  periode: string;
  statut: string;
  dateDebut: string;
  dateFin: string | null;
  /**
   * Échéance dans moins de 30 jours. Calculé ICI et non à l'affichage : le
   * linter React refuse `Date.now()` pendant le rendu — une valeur qui change
   * à chaque re-rendu n'a rien à faire dans du JSX.
   */
  echeanceProche: boolean;
}

export function useAbonnementsAdmin(): {
  abonnements: AbonnementAdmin[];
  /** Nombre d'abonnements en base, y compris ceux que la liste ne montre pas. */
  total: number;
} & EtatLecture {
  const { donnees, ...etat } = useRequete({ liste: [] as AbonnementAdmin[], total: 0 }, async () => {
    const { data, count } = exiger(await creerClientNavigateur()
      .from("abonnements")
      .select(
        "id, titulaire_id, formule, periode, statut, date_debut, date_fin, type_titulaire, utilisateurs!abonnements_titulaire_id_fkey ( nom, prenom )",
        { count: "exact" }
      )
      .order("date_debut", { ascending: false })
      .limit(PLAFOND_LECTURE));
    const liste = (data ?? []).map((a) => ({
      id: a.id,
      titulaireId: a.titulaire_id,
      nom: nomUtilisateur(a.utilisateurs as unknown as { nom?: string; prenom?: string } | null),
      role: a.type_titulaire,
      formule: a.formule,
      periode: a.periode,
      statut: a.statut,
      dateDebut: a.date_debut,
      dateFin: a.date_fin,
      echeanceProche:
        a.statut === "actif" &&
        a.date_fin !== null &&
        new Date(a.date_fin).getTime() - Date.now() < 30 * 86400000,
    }));
    return { liste, total: count ?? liste.length };
  });
  return { abonnements: donnees.liste, total: donnees.total, ...etat };
}

/* ===== Indicateurs ===== */

export interface KpiFinances {
  revenuMois: number;
  revenuTotal: number;
  rembourseMois: number;
  rembourseTotal: number;
  attenteNb: number;
  attenteMontant: number;
  abonnements: Record<string, number>;
  /** Revenu récurrent mensuel : l'annuel ramené au douzième. */
  mrr: number;
  echeances30j: number;
  serie: { mois: string; revenu: number }[];
}

const KPI_VIDE: KpiFinances = {
  revenuMois: 0,
  revenuTotal: 0,
  rembourseMois: 0,
  rembourseTotal: 0,
  attenteNb: 0,
  attenteMontant: 0,
  abonnements: {},
  mrr: 0,
  echeances30j: 0,
  serie: [],
};

export function useKpiFinances(): { kpi: KpiFinances } & EtatLecture {
  const { donnees, ...etat } = useRequete<KpiFinances>(KPI_VIDE, async () => {
    const { data } = exiger(await creerClientNavigateur().rpc("kpi_finances"));
    if (!data) return KPI_VIDE;
    const k = data as Record<string, unknown>;
    return {
      revenuMois: (k.revenuMois as number) ?? 0,
      revenuTotal: (k.revenuTotal as number) ?? 0,
      rembourseMois: (k.rembourseMois as number) ?? 0,
      rembourseTotal: (k.rembourseTotal as number) ?? 0,
      attenteNb: (k.attenteNb as number) ?? 0,
      attenteMontant: (k.attenteMontant as number) ?? 0,
      abonnements: (k.abonnements as Record<string, number>) ?? {},
      mrr: (k.mrr as number) ?? 0,
      echeances30j: (k.echeances30j as number) ?? 0,
      serie: (k.serie as { mois: string; revenu: number }[]) ?? [],
    };
  });
  return { kpi: donnees, ...etat };
}

/* ===== Remboursement et résiliation ===== */

/**
 * Rembourse tout ou partie d'un versement encaissé. Le plafond est vérifié
 * côté serveur : l'écran propose le reste dû, il ne le décide pas.
 */
export async function rembourserPaiement(
  ligne: { id: string; famille: FamilleFinance; nom: string; reference: string },
  montantGnf: number,
  motif: string
): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur().rpc("rembourser_paiement", {
    p_famille: ligne.famille === "recharge" ? "recharge" : "abonnement",
    p_id: ligne.id,
    p_montant: montantGnf,
    p_motif: motif,
  });
  if (error) {
    const refus = error.code === "42501" || /administration financière/i.test(error.message);
    return { erreur: refus ? await messageRefus() : error.message };
  }
  await tracerAudit(
    "A remboursé un versement",
    `${ligne.nom} · ${ligne.reference || "sans référence"} · ${montantGnf} GNF`
  );
  return {};
}

export async function resilierAbonnement(
  abonnement: AbonnementAdmin,
  motif: string
): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur().rpc("resilier_abonnement", {
    p_titulaire: abonnement.titulaireId,
    p_motif: motif,
  });
  if (error) {
    const refus = error.code === "42501" || /administration financière/i.test(error.message);
    return { erreur: refus ? await messageRefus() : error.message };
  }
  await tracerAudit("A résilié un abonnement", `${abonnement.nom} · ${abonnement.formule}`);
  return {};
}

/**
 * Lecture de réglages booléens arbitraires (parametres_plateforme). Une clé
 * absente de la base manque au résultat : à l'écran d'appliquer sa valeur par
 * défaut. Un échec se signale, pour ne pas enregistrer ensuite ces défauts.
 */
export function useReglagesBool(cles: readonly string[]): { reglages: Record<string, boolean> } & EtatLecture {
  const { donnees, ...etat } = useRequete<Record<string, boolean>>({}, async () => {
    const { data } = exiger(await creerClientNavigateur()
      .from("parametres_plateforme")
      .select("cle, valeur")
      .in("cle", cles));
    return Object.fromEntries((data ?? []).map((r) => [r.cle, r.valeur]));
  });
  return { reglages: donnees, ...etat };
}

export async function ecrireReglageBool(cle: string, valeur: boolean): Promise<{ erreur?: string }> {
  const { data, error } = await creerClientNavigateur()
    .from("parametres_plateforme")
    .upsert({ cle, valeur })
    .select("cle");
  // Un refus de la RLS remonte ici en clair (code 42501, « new row violates
  // row-level security policy ») : on le traduit plutôt que de l'afficher brut.
  if (error) {
    const refus = error.code === "42501" || /row-level security/i.test(error.message);
    return { erreur: refus ? await messageRefus() : error.message };
  }
  // Même piège que les tarifs : un upsert qui retombe sur l'UPDATE et se fait
  // refuser par la RLS ne renvoie ni erreur ni ligne.
  if (!data?.length) return { erreur: await messageRefus() };
  return {};
}

/* ===== Compteurs du tableau de bord ===== */

export interface CompteursAdmin {
  medecinsEnAttente: number;
  etablissementsEnAttente: number;
  signalements: number;
  avisAModerer: number;
  utilisateurs: number;
  medecinsValides: number;
  rdvCeMois: number;
}

export function useCompteursAdmin(): CompteursAdmin & EtatLecture {
  const { donnees, ...etat } = useRequete<CompteursAdmin>(
    { medecinsEnAttente: 0, etablissementsEnAttente: 0, signalements: 0, avisAModerer: 0, utilisateurs: 0, medecinsValides: 0, rdvCeMois: 0 },
    async () => {
      const supabase = creerClientNavigateur();
      const jour = new Date();
      const debutMoisISO = versISO(new Date(jour.getFullYear(), jour.getMonth(), 1));
      const moisSuivantISO = versISO(new Date(jour.getFullYear(), jour.getMonth() + 1, 1));
      const [m, e, s, a, avisSignales, u, mv, rdv] = await Promise.all([
        supabase.from("medecins").select("id", { count: "exact", head: true }).eq("statut", "en_attente"),
        supabase.from("etablissements").select("id", { count: "exact", head: true }).eq("statut", "en_attente"),
        supabase.from("signalements").select("id", { count: "exact", head: true }).in("statut", ["nouveau", "en_cours"]),
        supabase.from("avis").select("id", { count: "exact", head: true }).eq("statut", "en_attente"),
        // Même règle que `useAvisAModerer` : les avis étant publiés d'emblée,
        // la file se compose surtout des avis signalés. `signalements` n'a pas
        // de FK vers `avis` (cible polymorphe) : pas de jointure possible, on
        // compte les signalements ouverts qui visent un avis.
        supabase
          .from("signalements")
          .select("id", { count: "exact", head: true })
          .eq("cible_type", "avis")
          .in("statut", ["nouveau", "en_cours"]),
        supabase.from("utilisateurs").select("id", { count: "exact", head: true }),
        supabase.from("medecins").select("id", { count: "exact", head: true }).eq("statut", "valide"),
        supabase.from("rendez_vous").select("id", { count: "exact", head: true })
          // Bornée des deux côtés : sans la seconde, « ce mois » comptait aussi
          // les rendez-vous déjà pris pour les mois suivants.
          .gte("date", debutMoisISO)
          .lt("date", moisSuivantISO),
      ]);
      [m, e, s, a, avisSignales, u, mv, rdv].forEach(exiger);
      return {
        medecinsEnAttente: m.count ?? 0,
        etablissementsEnAttente: e.count ?? 0,
        signalements: s.count ?? 0,
        avisAModerer: (a.count ?? 0) + (avisSignales.count ?? 0),
        utilisateurs: u.count ?? 0,
        medecinsValides: mv.count ?? 0,
        rdvCeMois: rdv.count ?? 0,
      };
    }
  );
  return { ...donnees, ...etat };
}

/** Nombre d'inscriptions par mois sur les 6 derniers mois (croissance). */
export interface MoisCroissance {
  /** Abrégé, pour l'axe : « Déc. » */
  mois: string;
  /** En toutes lettres : « décembre 2026 » */
  libelle: string;
  total: number;
}

export function useCroissanceInscriptions(): { mois: MoisCroissance[] } & EtatLecture {
  const { donnees, ...etat } = useRequete<MoisCroissance[]>([], async () => {
    const supabase = creerClientNavigateur();
    const jour = new Date();
    // Pas MOIS_COURTS : juin et juillet s'y abrègent pareil, et se suivent ici.
    const noms = ["Jan.", "Fév.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
    // La base compte, mois par mois : lire les lignes plafonnait à 1000
    // inscriptions pour les six mois réunis.
    return Promise.all([5, 4, 3, 2, 1, 0].map(async (i): Promise<MoisCroissance> => {
      const debut = new Date(jour.getFullYear(), jour.getMonth() - i, 1);
      const suivant = new Date(jour.getFullYear(), jour.getMonth() - i + 1, 1);
      const { count } = exiger(await supabase
        .from("utilisateurs")
        .select("id", { count: "exact", head: true })
        .gte("cree_le", debut.toISOString())
        .lt("cree_le", suivant.toISOString()));
      return {
        mois: noms[debut.getMonth()],
        libelle: `${MOIS_LONGS[debut.getMonth()]} ${debut.getFullYear()}`,
        total: count ?? 0,
      };
    }));
  });
  return { mois: donnees, ...etat };
}

/* ===== Utilisateurs (liste) ===== */

export interface UtilisateurAdmin {
  id: string;
  nom: string;
  email: string;
  role: string;
  statut: string;
  /** Date ISO : la mise en forme appartient à l'écran. */
  creeLe: string;
}

export function useUtilisateurs(): {
  utilisateurs: UtilisateurAdmin[];
  /** Nombre de comptes en base, y compris ceux que la liste ne montre pas. */
  total: number;
} & EtatLecture {
  const { donnees, ...etat } = useRequete({ liste: [] as UtilisateurAdmin[], total: 0 }, async () => {
    const { data, count } = exiger(await creerClientNavigateur()
      .from("utilisateurs")
      .select("id, nom, prenom, email, telephone, role, statut, cree_le", { count: "exact" })
      .order("cree_le", { ascending: false })
      .limit(PLAFOND_LECTURE));
    const liste = (data ?? []).map((u) => ({
      id: u.id,
      nom: `${u.prenom ?? ""} ${u.nom ?? ""}`.trim() || u.email || u.telephone || "",
      // Un patient inscrit par téléphone peut ne pas avoir d'e-mail
      // (migration 0077) : son numéro tient lieu d'identifiant affiché, et la
      // recherche de l'écran, qui porte sur ce champ, le trouve aussi.
      email: u.email || u.telephone || "",
      role: u.role,
      statut: u.statut,
      creeLe: u.cree_le,
    }));
    return { liste, total: count ?? liste.length };
  });
  return { utilisateurs: donnees.liste, total: donnees.total, ...etat };
}

/**
 * Suspend ou réactive un compte membre.
 *
 * Passe par le serveur, comme la fermeture : l'opération ferme la session en
 * cours (API auth admin, clé service_role) et inscrit la PROVENANCE de la
 * mesure. Écrite depuis le navigateur, elle ne valait rien — la personne
 * suspendue gardait son espace ouvert et se réactivait elle-même d'un clic,
 * la policy `upd_utilisateurs_soi` laissant tout compte réécrire sa ligne.
 */
export async function majStatutUtilisateur(
  id: string,
  statut: "actif" | "suspendu"
): Promise<{ erreur?: string }> {
  return appelAdmin(
    "/api/admin/utilisateurs/statut",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, actif: statut === "actif" }),
    },
    statut === "suspendu" ? "La suspension a échoué." : "La réactivation a échoué."
  );
}

/**
 * Ferme définitivement un compte. Passe par le serveur : l'opération
 * bannit le compte d'authentification, ce qu'aucune clé navigateur ne
 * permet. Les refus (son propre compte, un autre administrateur) sont
 * décidés là-bas, la vérification ne pouvant pas vivre dans le client.
 */
export async function supprimerCompteUtilisateur(id: string): Promise<{ erreur?: string }> {
  try {
    const reponse = await fetch("/api/admin/utilisateurs/supprimer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const corps = await reponse.json().catch(() => ({}));
    return reponse.ok ? {} : { erreur: corps.erreur ?? "La suppression a échoué." };
  } catch {
    return { erreur: "Connexion impossible. Vérifiez votre réseau, puis réessayez." };
  }
}

/* ===== Demandes « Échangez avec un conseiller » (/info-docteur224) ===== */

export type VueConseiller = "nouvelles" | "traitees" | "toutes";

export interface DemandeConseiller {
  id: string;
  objet: string;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  specialite: string | null;
  traite: boolean;
  cree_le: string;
}

/**
 * File des demandes de contact déposées par les prospects soignants. La table
 * n'ayant aucune policy (migration 0097), la lecture passe obligatoirement par
 * la route serveur en service_role — pas de requête Supabase directe ici.
 */
export function useDemandesConseiller(vue: VueConseiller): {
  demandes: DemandeConseiller[];
  nouvelles: number;
  emailNotification: string;
} & EtatLecture {
  const { donnees, ...etat } = useRequete<{
    demandes: DemandeConseiller[];
    nouvelles: number;
    emailNotification: string;
  }>(
    { demandes: [], nouvelles: 0, emailNotification: "" },
    async () => {
      const reponse = await fetch(`/api/admin/conseiller?vue=${vue}`);
      if (!reponse.ok) throw new Error(`Lecture refusée (${reponse.status})`);
      const file = await reponse.json();
      deposerCompteur("conseiller", file.nouvelles);
      return file;
    },
    [vue]
  );
  return { ...donnees, ...etat };
}

/** Change l'adresse qui reçoit l'e-mail « nouvelle demande conseiller ». */
export async function majEmailNotificationConseiller(
  email: string
): Promise<{ erreur?: string }> {
  return appelAdmin(
    "/api/admin/conseiller",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emailNotification: email }),
    },
    "La mise à jour a échoué."
  );
}

/** Marque une demande comme traitée (ou la rouvre). */
export async function marquerDemandeConseiller(
  id: string,
  traite: boolean
): Promise<{ erreur?: string }> {
  return appelAdmin(
    "/api/admin/conseiller",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, traite }),
    },
    "La mise à jour a échoué."
  );
}

/** Supprime définitivement une demande (spam ou doublon). */
export async function supprimerDemandeConseiller(id: string): Promise<{ erreur?: string }> {
  return appelAdmin(
    "/api/admin/conseiller",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    },
    "La suppression a échoué."
  );
}
