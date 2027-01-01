"use client";

import { useEffect, useState } from "react";
import { creerClientNavigateur } from "@/lib/supabase/client";
import { creneauReservable, versISO } from "@/lib/dates";
import { estCreneauPris, type StatutRdv } from "@/lib/statuts-rdv";
import { pousserEmails } from "@/lib/pousser-emails";
import { creerRessourceSession, identifiantConnecte } from "@/lib/ressource-session";

/*
 * Couche de données du parcours patient (client) : session, proches,
 * rendez-vous — lectures et écritures réelles dans Supabase, protégées
 * par RLS (un patient ne voit que ses données et celles de ses proches).
 * Remplace lib/mock-patient.ts, lib/mock-proches.ts et lib/mock-rdv.ts.
 */

export interface ProfilConnecte {
  id: string;
  role: string;
  nom: string;
  prenom: string;
  email: string;
  telephone: string;
  /** actif | suspendu — un compte suspendu garde sa session mais n'agit plus. */
  statut: string;
  /**
   * Vrai quand la suspension est une SANCTION, et non la pause volontaire de
   * « Mon compte » : le titulaire ne peut alors pas se réactiver lui-même
   * (migration 0051), et l'écran ne doit pas lui tendre un bouton que la
   * base refusera.
   */
  suspenduParAdmin: boolean;
  /** Ancienneté du compte, affichée dans « Mon compte ». */
  creeLe: string;
  dateNaissance?: string;
  genre?: string;
  villeId?: string | null;
  /** Quartier du patient — sert à pré-remplir l'adresse d'une visite à domicile. */
  quartier?: string;
  /** Photo du médecin ou de l'établissement ; null pour les autres rôles. */
  photoUrl?: string | null;
}

/*
 * Le profil du compte connecté, chargé une seule fois pour toute la page.
 *
 * Avant : chaque composant appelant `useProfilConnecte` relançait la cascade
 * à son montage et posait son propre `onAuthStateChange`, dont le premier
 * événement vidait le cache des autres — vingt et un appelants, autant de
 * cascades qui se réveillaient mutuellement. Voir `lib/ressource-session.ts`.
 */
const ressourceProfil = creerRessourceSession<ProfilConnecte>(() => chargerProfil());

async function chargerProfil(): Promise<ProfilConnecte | null> {
  const supabase = creerClientNavigateur();
  const uid = await identifiantConnecte();
  if (!uid) return null;
  const { data: u } = await supabase
    .from("utilisateurs")
    .select("id, role, nom, prenom, email, telephone, statut, suspendu_par_admin, cree_le")
    .eq("id", uid)
    .single();
  if (!u) return null;
  let dateNaissance: string | undefined;
  let genre: string | undefined;
  let villeId: string | null = null;
  let quartier: string | undefined;
  if (u.role === "patient") {
    const { data: p } = await supabase
      .from("patients")
      .select("date_naissance, genre, ville_id, quartier")
      .eq("id", u.id)
      .single();
    dateNaissance = p?.date_naissance ?? undefined;
    genre = p?.genre ?? undefined;
    villeId = p?.ville_id ?? null;
    quartier = p?.quartier ?? undefined;
  }
  // Photo de profil des professionnels : l'avatar de la barre haute et du
  // tiroir mobile la montre à la place des initiales. Le médecin la lit sur sa
  // fiche, le gestionnaire sur celle de son établissement.
  let photoUrl: string | null = null;
  if (u.role === "medecin") {
    const { data: m } = await supabase.from("medecins").select("photo_url").eq("id", u.id).maybeSingle();
    photoUrl = m?.photo_url ?? null;
  } else if (u.role === "etablissement") {
    const { data: e } = await supabase
      .from("etablissements")
      .select("photo_url")
      .eq("gestionnaire_id", u.id)
      .limit(1)
      .maybeSingle();
    photoUrl = e?.photo_url ?? null;
  }
  return {
    id: u.id,
    role: u.role,
    nom: u.nom ?? "",
    prenom: u.prenom ?? "",
    // Facultatif depuis la connexion par téléphone (migration 0077).
    email: u.email ?? "",
    telephone: u.telephone ?? "",
    statut: u.statut ?? "actif",
    suspenduParAdmin: Boolean(u.suspendu_par_admin),
    creeLe: u.cree_le,
    dateNaissance,
    genre,
    villeId,
    quartier,
    photoUrl,
  };
}

/**
 * Message unique du refus « vous n'êtes pas un patient ». Il sert au
 * formulaire de réservation comme aux écritures ci-dessous : la règle est la
 * même, elle doit s'énoncer d'une seule façon.
 */
export const RESERVATION_PATIENTS_UNIQUEMENT =
  "La réservation en ligne est réservée aux comptes patients.";

/**
 * Compte connecté et son rôle réel.
 *
 * Les écritures du parcours patient s'y adossent plutôt qu'à la seule
 * session : `patients`, `proches` et `favoris` n'ont de ligne que pour les comptes de
 * rôle `patient`, alors qu'un médecin ou un assistant connecté a bien une
 * session. Sans ce contrôle, l'insertion partait et c'est la contrainte de
 * clé étrangère qui répondait — en anglais, et en nommant la table.
 */
export async function compteConnecte(): Promise<{ id: string; role: string } | null> {
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data } = await supabase
    .from("utilisateurs")
    .select("role")
    .eq("id", auth.user.id)
    .single();
  return data ? { id: auth.user.id, role: data.role as string } : null;
}

/** Profil de l'utilisateur connecté (null si déconnecté). */
export function useProfilConnecte(): { profil: ProfilConnecte | null; chargement: boolean } {
  const { valeur, chargement } = ressourceProfil.useValeur();
  return { profil: valeur, chargement };
}

/** Villes du référentiel (pour le sélecteur de profil). */
export function useVilles(): { id: string; nom: string }[] {
  const [villes, setVilles] = useState<{ id: string; nom: string }[]>([]);
  useEffect(() => {
    let actif = true;
    creerClientNavigateur()
      .from("villes")
      .select("id, nom")
      .order("nom")
      .then(({ data }) => {
        if (actif) setVilles(data ?? []);
      });
    return () => {
      actif = false;
    };
  }, []);
  return villes;
}

/** Enregistre le profil du patient connecté (utilisateurs + patients). */
export async function enregistrerProfilPatient(d: {
  nom: string;
  prenom: string;
  telephone: string;
  dateNaissance: string;
  genre: string; // "Féminin" | "Masculin", ou vide si non précisé
  villeId: string | null;
}): Promise<{ erreur?: string }> {
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { erreur: "Session expirée — reconnectez-vous." };
  const { error: e1 } = await supabase
    .from("utilisateurs")
    .update({ nom: d.nom, prenom: d.prenom, telephone: d.telephone })
    .eq("id", auth.user.id);
  if (e1) return { erreur: e1.message };
  const { data: lignes, error: e2 } = await supabase
    .from("patients")
    .update({
      date_naissance: d.dateNaissance || null,
      genre: d.genre === "Masculin" ? "M" : d.genre ? "F" : null,
      ville_id: d.villeId,
    })
    .eq("id", auth.user.id)
    .select("id");
  if (e2) return { erreur: e2.message };
  // Un update qui ne touche aucune ligne ne remonte pas d'erreur : sans ce
  // contrôle, un compte sans fiche patient croyait avoir tout enregistré.
  if (!lignes?.length) {
    return { erreur: "Aucune fiche patient n'est rattachée à ce compte." };
  }
  ressourceProfil.invalider(); // le prochain useProfilConnecte relira la base
  return {};
}

/* ===== Sécurité du compte ===== */

/**
 * Change le mot de passe du compte connecté.
 * Supabase n'exige pas l'ancien mot de passe : on le vérifie nous-mêmes en
 * rejouant une connexion (même utilisateur, la session reste donc valide).
 */
export async function changerMotDePasse(
  actuel: string,
  nouveau: string
): Promise<{ erreur?: string }> {
  if (nouveau.length < 8) {
    return { erreur: "Le nouveau mot de passe doit contenir au moins 8 caractères." };
  }
  if (nouveau === actuel) {
    return { erreur: "Le nouveau mot de passe doit être différent de l'actuel." };
  }
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email) return { erreur: "Session expirée — reconnectez-vous." };
  const { error: eVerification } = await supabase.auth.signInWithPassword({
    email: auth.user.email,
    password: actuel,
  });
  if (eVerification) return { erreur: "Mot de passe actuel incorrect." };
  const { error } = await supabase.auth.updateUser({ password: nouveau });
  return error ? { erreur: error.message } : {};
}

/**
 * Demande le changement de l'adresse de connexion.
 *
 * Supabase envoie un lien de confirmation ; l'adresse ne bouge qu'une fois
 * celui-ci ouvert (et, si « Secure email change » est actif, après
 * confirmation des DEUX adresses). Rien n'est donc à jour immédiatement :
 * l'écran doit annoncer une demande, pas un changement. La table
 * `utilisateurs` est réalignée par le trigger `trg_synchroniser_email`
 * (migration 0014), sans quoi le profil afficherait l'ancienne adresse.
 */
export async function changerEmail(nouveau: string): Promise<{ erreur?: string; ancien?: string }> {
  const adresse = nouveau.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(adresse)) {
    return { erreur: "Cette adresse e-mail n'est pas valide." };
  }
  const supabase = creerClientNavigateur();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { erreur: "Session expirée — reconnectez-vous." };
  if (auth.user.email?.toLowerCase() === adresse) {
    return { erreur: "C'est déjà votre adresse actuelle." };
  }
  const { error } = await supabase.auth.updateUser(
    { email: adresse },
    { emailRedirectTo: `${window.location.origin}/patient/profil` }
  );
  if (error) {
    return {
      erreur: error.message.includes("already registered")
        ? "Un compte utilise déjà cette adresse."
        : error.message,
    };
  }
  return { ancien: auth.user.email ?? "" };
}

/*
 * La fermeture de compte vit désormais dans lib/compte.ts (`fermerMonCompte`),
 * commune aux cinq rôles : elle n'était ici que parce que seul le patient
 * pouvait partir.
 */

/* ===== Paramètres (préférences de notification, en base) ===== */

export interface ParametresPatient {
  rappelsSms: boolean;
  rappelsEmail: boolean;
  offres: boolean;
}

const PARAMETRES_DEFAUT: ParametresPatient = {
  rappelsSms: true,
  rappelsEmail: true,
  offres: false,
};

export function useParametresPatient(): {
  /** Nul tant que la lecture n'a pas abouti : un réglage deviné n'a pas à s'afficher. */
  parametres: ParametresPatient | null;
  erreur: boolean;
  recharger: () => void;
  /** Rend un message si le réglage n'a pas été enregistré ; il est alors rétabli. */
  basculer: (cle: keyof ParametresPatient, valeur: boolean) => Promise<{ erreur?: string }>;
} {
  const [parametres, setParametres] = useState<ParametresPatient | null>(null);
  const [erreur, setErreur] = useState(false);
  const [version, setVersion] = useState(0);

  /*
   * Le rappel par e-mail ne vit plus dans `patients` mais dans
   * `preferences_email` (migration 0059), commune à tous les rôles : un
   * assistant ou un administrateur doit pouvoir se désabonner comme un
   * patient. Deux tables à lire, donc, et une seule question par réglage.
   */
  useEffect(() => {
    let actif = true;
    (async () => {
      const supabase = creerClientNavigateur();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        if (actif) setErreur(true);
        return;
      }
      const [{ data: p, error: e1 }, { data: e, error: e2 }] = await Promise.all([
        supabase.from("patients").select("pref_rappels_sms, pref_offres").eq("id", auth.user.id).single(),
        supabase.from("preferences_email").select("rappels").eq("utilisateur_id", auth.user.id).maybeSingle(),
      ]);
      if (!actif) return;
      setErreur(!!(e1 || e2));
      if (e1 || e2) return;
      setParametres({
        rappelsSms: p?.pref_rappels_sms ?? PARAMETRES_DEFAUT.rappelsSms,
        rappelsEmail: e?.rappels ?? PARAMETRES_DEFAUT.rappelsEmail,
        offres: p?.pref_offres ?? PARAMETRES_DEFAUT.offres,
      });
    })();
    return () => {
      actif = false;
    };
  }, [version]);

  async function ecrire(cle: keyof ParametresPatient, valeur: boolean): Promise<{ erreur?: string }> {
    const supabase = creerClientNavigateur();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { erreur: "Session expirée — reconnectez-vous." };
    // `upsert` et non `update` : la ligne de préférences naît au premier
    // courriel envoyé, or un patient peut régler ceci avant d'en recevoir un.
    const { error } = cle === "rappelsEmail"
      ? await supabase
          .from("preferences_email")
          .upsert({ utilisateur_id: auth.user.id, rappels: valeur }, { onConflict: "utilisateur_id" })
      : await supabase
          .from("patients")
          .update({ [cle === "rappelsSms" ? "pref_rappels_sms" : "pref_offres"]: valeur })
          .eq("id", auth.user.id);
    return error ? { erreur: error.message } : {};
  }

  async function basculer(cle: keyof ParametresPatient, valeur: boolean) {
    const poser = (v: boolean) => setParametres((p) => p && { ...p, [cle]: v });
    poser(valeur);
    const res = await ecrire(cle, valeur).catch((e: Error) => ({ erreur: e.message }));
    if (res.erreur) poser(!valeur);
    return res;
  }

  return { parametres, erreur, recharger: () => setVersion((v) => v + 1), basculer };
}

/* ===== Proches ===== */

export const LIENS_PROCHE = [
  "Mon fils",
  "Ma fille",
  "Mon conjoint",
  "Ma conjointe",
  "Mon père",
  "Ma mère",
  "Autre",
];

export interface Proche {
  id: string;
  nom: string;
  prenom: string;
  lien: string;
  dateNaissance: string;
  genre: string;
  gradient: string;
}

const GRADIENTS_PROCHES = [
  "linear-gradient(135deg,#E08E45,#C0392B)",
  "linear-gradient(135deg,#16A085,#0E6655)",
  "linear-gradient(135deg,#6C5CE7,#341F97)",
  "linear-gradient(135deg,#1E7B45,#15506B)",
];

function gradientProche(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return GRADIENTS_PROCHES[Math.abs(h) % GRADIENTS_PROCHES.length];
}

interface LigneProche {
  id: string;
  nom: string;
  prenom: string;
  lien: string;
  date_naissance: string | null;
  genre: string | null;
}

const versProche = (l: LigneProche): Proche => ({
  id: l.id,
  nom: l.nom,
  prenom: l.prenom,
  lien: l.lien,
  dateNaissance: l.date_naissance ?? "",
  genre: l.genre === "M" ? "Homme" : "Femme",
  gradient: gradientProche(l.id),
});

export function useProches(): {
  proches: Proche[];
  chargement: boolean;
  /** La dernière lecture a échoué ; `proches` garde la précédente, s'il y en a une. */
  erreur: boolean;
  recharger: () => void;
} {
  const [erreur, setErreur] = useState(false);
  const [proches, setProches] = useState<Proche[]>([]);
  const [chargement, setChargement] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let actif = true;
    creerClientNavigateur()
      .from("proches")
      .select("id, nom, prenom, lien, date_naissance, genre")
      .order("cree_le")
      .then(({ data, error }) => {
        if (actif) {
          setErreur(!!error);
          if (!error) setProches(((data ?? []) as LigneProche[]).map(versProche));
          setChargement(false);
        }
      });
    return () => {
      actif = false;
    };
  }, [version]);
  return { proches, chargement, erreur, recharger: () => setVersion((v) => v + 1) };
}

/** Traduit les erreurs Postgres en message compréhensible par le patient. */
function messageErreurProche(message: string): string {
  if (message.includes("proches_patient_id_fkey")) {
    return "Ce compte n'est pas un compte patient : un proche ne peut être rattaché qu'à un compte patient.";
  }
  if (message.includes("rendez_vous_proche_id_fkey")) {
    return "Ce proche a déjà des rendez-vous : il ne peut plus être supprimé.";
  }
  return message;
}

export async function ajouterProche(d: {
  nom: string;
  prenom: string;
  lien: string;
  dateNaissance: string;
  genre: string;
}): Promise<{ proche?: Proche; erreur?: string }> {
  const supabase = creerClientNavigateur();
  const compte = await compteConnecte();
  if (!compte) return { erreur: "Connectez-vous pour ajouter un proche." };
  if (compte.role !== "patient") {
    return { erreur: "Seuls les comptes patients peuvent enregistrer des proches." };
  }
  const { data, error } = await supabase
    .from("proches")
    .insert({
      patient_id: compte.id,
      nom: d.nom,
      prenom: d.prenom,
      lien: d.lien,
      date_naissance: d.dateNaissance || null,
      genre: d.genre === "Homme" ? "M" : "F",
    })
    .select("id, nom, prenom, lien, date_naissance, genre")
    .single();
  if (error) return { erreur: messageErreurProche(error.message) };
  return { proche: versProche(data as LigneProche) };
}

export async function modifierProche(id: string, d: Partial<{ nom: string; prenom: string; lien: string; dateNaissance: string; genre: string }>): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur()
    .from("proches")
    .update({
      ...(d.nom !== undefined && { nom: d.nom }),
      ...(d.prenom !== undefined && { prenom: d.prenom }),
      ...(d.lien !== undefined && { lien: d.lien }),
      ...(d.dateNaissance !== undefined && { date_naissance: d.dateNaissance || null }),
      ...(d.genre !== undefined && { genre: d.genre === "Homme" ? "M" : "F" }),
    })
    .eq("id", id);
  return error ? { erreur: error.message } : {};
}

export async function supprimerProche(id: string): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur().from("proches").delete().eq("id", id);
  return error ? { erreur: messageErreurProche(error.message) } : {};
}

/* ===== Rendez-vous ===== */

export interface RendezVousPatient {
  id: string;
  medecinId: string;
  medecinNom: string;
  specialite: string;
  etablissementNom: string;
  ville: string;
  date: string;
  heure: string;
  tarif: number;
  motif: string;
  pourQui: string;
  procheId?: string;
  statut: StatutRdv;
  /** Où se tient la consultation (migration 0024). */
  lieu: "cabinet" | "domicile";
  /** Adresse de la visite quand  vaut « domicile ». */
  adresseDomicile: string;
  medecinPhoto: string | null;
}

interface LigneRdv {
  id: string;
  medecin_id: string;
  date: string;
  heure: string;
  motif: string | null;
  statut: RendezVousPatient["statut"];
  proche_id: string | null;
  patient_id: string | null;
  lieu: string | null;
  adresse_domicile: string | null;
  medecins: {
    civilite: string;
    tarif_consultation: number | null;
    photo_url: string | null;
    utilisateurs: { nom: string | null; prenom: string | null } | null;
    specialites: { nom: string } | null;
    villes: { nom: string } | null;
    etablissements: { nom: string } | null;
  } | null;
  proches: { nom: string; prenom: string; lien: string } | null;
}

const SELECTION_RDV = `
  id, medecin_id, date, heure, motif, statut, proche_id, patient_id, lieu, adresse_domicile,
  medecins!rendez_vous_medecin_id_fkey (
    civilite, tarif_consultation, photo_url,
    utilisateurs ( nom, prenom ),
    specialites ( nom ),
    villes ( nom ),
    etablissements ( nom )
  ),
  proches ( nom, prenom, lien )
`;

function versRdv(l: LigneRdv): RendezVousPatient {
  const m = l.medecins;
  return {
    id: l.id,
    medecinId: l.medecin_id,
    medecinNom: m
      ? `${m.civilite === "Pr" ? "Pr" : "Dr"} ${m.utilisateurs?.prenom ?? ""} ${m.utilisateurs?.nom ?? ""}`.trim()
      : "Médecin",
    lieu: l.lieu === "domicile" ? "domicile" : "cabinet",
    adresseDomicile: l.adresse_domicile ?? "",
    medecinPhoto: m?.photo_url ?? null,
    specialite: m?.specialites?.nom ?? "",
    etablissementNom: m?.etablissements?.nom ?? "Cabinet",
    ville: m?.villes?.nom ?? "",
    date: l.date,
    heure: l.heure.slice(0, 5),
    tarif: m?.tarif_consultation ?? 0,
    motif: l.motif ?? "",
    pourQui: l.proches
      ? `${l.proches.prenom} ${l.proches.nom} (${l.proches.lien.toLowerCase()})`
      : "Moi-même",
    procheId: l.proche_id ?? undefined,
    statut: l.statut,
  };
}

export function useMesRendezVous(): {
  rdvs: RendezVousPatient[];
  chargement: boolean;
  /** La dernière lecture a échoué ; `rdvs` garde la précédente, s'il y en a une. */
  erreur: boolean;
  recharger: () => void;
} {
  const [rdvs, setRdvs] = useState<RendezVousPatient[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState(false);
  const [version, setVersion] = useState(0);
  // La liste se relit quand l'onglet redevient visible : entre-temps, le
  // cabinet a pu confirmer, déplacer, annuler ou qualifier un rendez-vous.
  // Sans cela, un patient qui garde l'onglet ouvert voit un statut figé
  // jusqu'au rechargement manuel.
  useEffect(() => {
    const relire = () => {
      if (document.visibilityState === "visible") setVersion((v) => v + 1);
    };
    document.addEventListener("visibilitychange", relire);
    return () => document.removeEventListener("visibilitychange", relire);
  }, []);
  useEffect(() => {
    let actif = true;
    creerClientNavigateur()
      .from("rendez_vous")
      .select(SELECTION_RDV)
      .order("date", { ascending: false })
      .order("heure", { ascending: false })
      .then(({ data, error }) => {
        if (!actif) return;
        if (!error) setRdvs(((data ?? []) as unknown as LigneRdv[]).map(versRdv));
        setErreur(!!error);
        setChargement(false);
      });
    return () => {
      actif = false;
    };
  }, [version]);
  return { rdvs, chargement, erreur, recharger: () => setVersion((v) => v + 1) };
}

/* ----- Prochain rendez-vous (bandeau de la barre haute mobile) ----- */

let cacheProchain: RendezVousPatient | null | undefined;
const ecouteursProchain = new Set<(r: RendezVousPatient | null) => void>();

/**
 * Le seul rendez-vous à venir le plus proche, pour le bandeau de rappel.
 * Volontairement distinct de `useMesRendezVous`, qui rapatrie tout
 * l'historique : le bandeau est monté sur beaucoup d'écrans, il ne doit
 * coûter qu'une ligne, et le résultat est mis en cache pour le reste de la
 * session de navigation.
 */
export function useProchainRendezVous(): RendezVousPatient | null {
  const [prochain, setProchain] = useState<RendezVousPatient | null>(cacheProchain ?? null);

  useEffect(() => {
    ecouteursProchain.add(setProchain);
    if (cacheProchain === undefined) {
      cacheProchain = null; // évite deux requêtes si plusieurs bandeaux montent
      const maintenant = new Date();
      const aujourdhui = versISO(maintenant);
      const heure = `${String(maintenant.getHours()).padStart(2, "0")}:${String(
        maintenant.getMinutes()
      ).padStart(2, "0")}:00`;
      creerClientNavigateur()
        .from("rendez_vous")
        .select(SELECTION_RDV)
        .in("statut", ["confirme", "en_attente"])
        // « À venir » se juge à l'heure près, pas à la journée : les premiers
        // rendez-vous du jour sont souvent déjà passés quand on ouvre l'app.
        .or(`date.gt.${aujourdhui},and(date.eq.${aujourdhui},heure.gt.${heure})`)
        .order("date", { ascending: true })
        .order("heure", { ascending: true })
        .limit(1)
        .then(({ data }) => {
          const lignes = ((data ?? []) as unknown as LigneRdv[]).map(versRdv);
          cacheProchain = lignes[0] ?? null;
          ecouteursProchain.forEach((e) => e(cacheProchain ?? null));
        });
    }
    return () => {
      ecouteursProchain.delete(setProchain);
    };
  }, []);

  return prochain;
}

/** À appeler après une réservation, une annulation ou une reprogrammation. */
export function oublierProchainRendezVous() {
  cacheProchain = undefined;
}

/**
 * Tout ce que ce module garde en mémoire du compte connecté.
 *
 * Appelée à la déconnexion. `cacheProfil` se vidait déjà de lui-même
 * (`onAuthStateChange`), mais `cacheProchain` non : le bandeau « prochain
 * rendez-vous » de la barre haute mobile est monté sur presque tous les
 * écrans, y compris publics. Après une déconnexion sans rechargement, il
 * continuait d'afficher le rendez-vous du compte précédent — sur le poste
 * de l'accueil d'un cabinet, à la personne suivante.
 */
export function oublierCompteConnecte() {
  ressourceProfil.invalider();
  cacheProchain = undefined;
}

/* ----- Détail d'un rendez-vous (écran /mes-rendez-vous/[id]) ----- */

/**
 * Tout ce que la carte ne montre pas : coordonnées du lieu de consultation,
 * téléphone à appeler, motif. Sert uniquement à l'écran de détail.
 */
export interface DetailRendezVous extends RendezVousPatient {
  etablissementType: string;
  adresse: string;
  quartier: string;
  /** Téléphone à composer : secrétariat du médecin, sinon standard de l'établissement. */
  telephone: string;
  /** URL Google Maps du médecin, ou "lat,long" — vide si non renseigné. */
  localisation: string;
  civilite: string;
}

interface LigneRdvDetail extends LigneRdv {
  medecins:
    | (NonNullable<LigneRdv["medecins"]> & {
        telephone_secretariat: string | null;
        localisation: string | null;
        quartier: string | null;
        etablissements:
          | {
              nom: string;
              type: string | null;
              adresse: string | null;
              quartier: string | null;
              telephone: string | null;
            }
          | null;
      })
    | null;
}

const SELECTION_RDV_DETAIL = `
  id, medecin_id, date, heure, motif, statut, proche_id, patient_id, lieu, adresse_domicile,
  medecins!rendez_vous_medecin_id_fkey (
    civilite, tarif_consultation, photo_url, telephone_secretariat, localisation, quartier,
    utilisateurs ( nom, prenom ),
    specialites ( nom ),
    villes ( nom ),
    etablissements ( nom, type, adresse, quartier, telephone )
  ),
  proches ( nom, prenom, lien )
`;

/**
 * Un rendez-vous du patient connecté, avec les détails du lieu.
 * `null` sans `erreur` = introuvable ou hors périmètre RLS (rendez-vous d'un
 * autre patient). Une relecture garde à l'écran le rendez-vous déjà connu :
 * repasser en chargement démonterait la page, et un avis en cours d'écriture.
 */
export function useRendezVous(id: string): {
  rdv: DetailRendezVous | null;
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
} {
  // `resultat` porte le rendez-vous qui l'a produit : tant qu'il ne correspond
  // pas à celui demandé, on est en chargement — pas besoin d'un setState
  // synchrone dans l'effet (interdit par le linter React).
  const [resultat, setResultat] = useState<{ id: string; rdv: DetailRendezVous | null; erreur: boolean } | null>(
    null
  );
  const [version, setVersion] = useState(0);

  // Relecture au retour sur l'onglet : le cabinet a pu changer le statut
  // (confirmé, déplacé, annulé, honoré…) pendant que la page restait ouverte.
  useEffect(() => {
    const relire = () => {
      if (document.visibilityState === "visible") setVersion((v) => v + 1);
    };
    document.addEventListener("visibilitychange", relire);
    return () => document.removeEventListener("visibilitychange", relire);
  }, []);

  useEffect(() => {
    let actif = true;
    creerClientNavigateur()
      .from("rendez_vous")
      .select(SELECTION_RDV_DETAIL)
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!actif) return;
        // 22P02 : l'adresse ne porte pas un identifiant, il n'y a rien à relire.
        if (error && error.code !== "22P02") {
          setResultat((avant) => ({ id, rdv: avant?.id === id ? avant.rdv : null, erreur: true }));
          return;
        }
        const l = data as unknown as LigneRdvDetail | null;
        const m = l?.medecins;
        const etab = m?.etablissements ?? null;
        setResultat({
          id,
          erreur: false,
          rdv: l
            ? {
                ...versRdv(l),
                etablissementType: etab?.type ?? "",
                adresse: etab?.adresse ?? "",
                quartier: etab?.quartier ?? m?.quartier ?? "",
                telephone: m?.telephone_secretariat || etab?.telephone || "",
                localisation: m?.localisation ?? "",
                civilite: m?.civilite === "Pr" ? "Pr" : "Dr",
              }
            : null,
        });
      });
    return () => {
      actif = false;
    };
  }, [id, version]);

  const aJour = resultat?.id === id;
  return {
    rdv: aJour ? resultat.rdv : null,
    chargement: !aJour,
    erreur: aJour && resultat.erreur,
    recharger: () => setVersion((v) => v + 1),
  };
}

/**
 * Le bénéficiaire a-t-il DÉJÀ un rendez-vous actif ce jour-là chez ce médecin ?
 *
 * Règle « un seul RDV par bénéficiaire, même médecin, même jour » : on ne
 * compte que les rendez-vous ENCORE attendus (en attente ou confirmé) ; un
 * rendez-vous annulé, honoré ou manqué ne bloque pas une nouvelle prise. Le
 * bénéficiaire est la personne du RDV — le titulaire du compte ou l'un de ses
 * proches —, pas le compte. Sert à ouvrir le choix « conserver / remplacer »
 * avant d'insérer ; le garde-fou définitif est en base (trigger).
 */
export async function rdvActifMemeJour(d: {
  medecinId: string;
  date: string;
  procheId?: string;
  /** Rendez-vous à ignorer : celui que l'on déplace. */
  sauf?: string;
}): Promise<{ id: string; heure: string } | null> {
  const supabase = creerClientNavigateur();
  const compte = await compteConnecte();
  if (!compte || compte.role !== "patient") return null;
  const colonne = d.procheId ? "proche_id" : "patient_id";
  const valeur = d.procheId ?? compte.id;
  let requete = supabase
    .from("rendez_vous")
    .select("id, heure")
    .eq("medecin_id", d.medecinId)
    .eq("date", d.date)
    .eq(colonne, valeur)
    .in("statut", ["en_attente", "confirme"]);
  if (d.sauf) requete = requete.neq("id", d.sauf);
  const { data } = await requete
    .order("heure")
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return { id: data.id as string, heure: (data.heure as string).slice(0, 5) };
}

export async function reserverRendezVous(d: {
  medecinId: string;
  date: string;
  heure: string;
  motif: string;
  procheId?: string;
  /** « cabinet » (défaut) ou « domicile » — migration 0024. */
  lieu?: "cabinet" | "domicile";
  /** Obligatoire pour une visite à domicile ; le trigger le vérifie aussi. */
  adresseDomicile?: string;
}): Promise<{ erreur?: string; pris?: boolean }> {
  if (!creneauReservable(d.date, d.heure)) {
    return { erreur: "Ce créneau n'est plus disponible. Choisissez un autre horaire." };
  }
  const lieu = d.lieu === "domicile" ? "domicile" : "cabinet";
  if (lieu === "domicile" && !d.adresseDomicile?.trim()) {
    return { erreur: "Indiquez l'adresse de la visite à domicile." };
  }
  const supabase = creerClientNavigateur();
  const compte = await compteConnecte();
  if (!compte) return { erreur: "non_connecte" };
  /*
   * Un professionnel connecté ne réserve pas ici : il pose ses rendez-vous
   * depuis son propre écran « Nouveau rendez-vous », et se soigne avec un
   * compte patient distinct. Le formulaire l'écarte déjà, mais l'URL de
   * réservation se forge — d'où le même contrôle à l'écriture, doublé d'un
   * trigger côté base (migration 0049).
   */
  if (compte.role !== "patient") return { erreur: RESERVATION_PATIENTS_UNIQUEMENT };
  const { error } = await supabase.from("rendez_vous").insert({
    medecin_id: d.medecinId,
    date: d.date,
    heure: d.heure,
    reserve_par: compte.id,
    reserve_par_role: "patient",
    patient_id: d.procheId ? null : compte.id,
    proche_id: d.procheId ?? null,
    motif: d.motif || null,
    lieu,
    adresse_domicile: lieu === "domicile" ? d.adresseDomicile!.trim() : null,
    statut: "en_attente",
    source: "en_ligne",
  });
  if (error) {
    if (estCreneauPris(error)) return { erreur: "Ce créneau vient d'être réservé. Choisissez-en un autre.", pris: true };
    return { erreur: error.message };
  }
  oublierProchainRendezVous();
  /*
   * Le trigger vient de déposer la confirmation en file (migration 0057).
   * Sans ce coup de pouce, elle attendrait le prochain passage du
   * planificateur — jusqu'à une minute, pendant laquelle le patient se
   * demande si sa réservation est passée.
   */
  pousserEmails();
  return {};
}

export async function annulerRendezVous(id: string): Promise<{ erreur?: string }> {
  const { error } = await creerClientNavigateur()
    .from("rendez_vous")
    .update({ statut: "annule" })
    .eq("id", id);
  oublierProchainRendezVous();
  if (!error) pousserEmails();
  return error ? { erreur: error.message } : {};
}

/**
 * Déplace un rendez-vous chez le même praticien. Il repart « en attente » : le
 * cabinet n'a accordé que l'ancien horaire. La base vérifie le créneau, le
 * délai d'une heure, prévient le cabinet et recale les rappels.
 */
export async function reprogrammerRendezVous(
  id: string,
  date: string,
  heure: string
): Promise<{ erreur?: string; pris?: boolean }> {
  if (!creneauReservable(date, heure)) {
    return { erreur: "Ce créneau n'est plus disponible. Choisissez un autre horaire." };
  }
  const { data, error } = await creerClientNavigateur()
    .from("rendez_vous")
    .update({ date, heure, statut: "en_attente" })
    .eq("id", id)
    .select("id");
  oublierProchainRendezVous();
  if (estCreneauPris(error)) return { erreur: "Ce créneau vient d’être réservé. Choisissez-en un autre.", pris: true };
  if (error) return { erreur: error.message };
  if (!data.length) return { erreur: "Ce rendez-vous n’a pas pu être modifié. Rechargez la page, puis réessayez." };
  pousserEmails();
  return {};
}
