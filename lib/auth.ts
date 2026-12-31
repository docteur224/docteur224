import { creerClientNavigateur } from "@/lib/supabase/client";
import { oublierCharte } from "@/lib/charte-compte";
import { oublierFavoris } from "@/lib/favoris";
import { oublierCompteConnecte } from "@/lib/patient";
import { oublierContextePro } from "@/lib/pro";
import { actionsRestantes, effacerListes } from "@/lib/salle-attente/hors-ligne/stockage";
import { T as SALLE } from "@/lib/salle-attente/textes";

/*
 * Authentification réelle (Supabase Auth + table `utilisateurs`).
 * Chaque rôle est redirigé vers son espace après connexion.
 */

export type Role = "patient" | "medecin" | "assistant" | "etablissement" | "admin";

export const ESPACE_PAR_ROLE: Record<Role, string> = {
  patient: "/patient",
  medecin: "/espace-medecin",
  assistant: "/espace-assistant",
  etablissement: "/espace-etablissement",
  admin: "/espace-admin",
};

/**
 * Le rôle n'est lisible qu'APRÈS authentification (il vit dans `utilisateurs`,
 * pas dans le jeton) : chaque porte d'entrée doit donc ouvrir la session, lire
 * le rôle, puis refermer si le rôle n'est pas le sien. D'où le `role` rendu
 * ici, et `refuserSession()` pour annuler proprement.
 */
export async function seConnecter(
  email: string,
  motDePasse: string
): Promise<{ role?: Role; cible?: string; erreur?: string }> {
  const supabase = creerClientNavigateur();
  const { data, error } = await supabase.auth.signInWithPassword({
    // Même normalisation qu'à l'inscription : une majuscule saisie au
    // clavier ne doit pas faire échouer une connexion valide.
    email: email.trim().toLowerCase(),
    password: motDePasse,
  });
  if (error) {
    /*
     * Un compte fermé ou suspendu par l'administration est BANNI côté
     * authentification : Supabase répond alors « User is banned », en
     * anglais et sans dire quoi faire. On traduit le refus, sans révéler
     * lequel des deux cas s'applique — ce serait dire à un inconnu qu'une
     * adresse est bien inscrite chez nous.
     */
    if (/banned/i.test(error.message)) {
      return {
        erreur:
          "Ce compte n’est plus accessible. Si vous pensez qu’il s’agit d’une erreur, écrivez à support@docteur224.com.",
      };
    }
    return {
      erreur: error.message.includes("Invalid login credentials")
        ? "E-mail ou mot de passe incorrect."
        : error.message,
    };
  }
  const { data: profil } = await supabase
    .from("utilisateurs")
    .select("role, statut")
    .eq("id", data.user.id)
    .single();
  if (!profil) {
    await supabase.auth.signOut();
    return { erreur: "Profil introuvable. Contactez le support." };
  }
  // Un compte fermé conserve sa ligne (l'historique des rendez-vous la
  // référence) : si le bannissement a sauté d'une façon ou d'une autre, la
  // session s'arrête ici plutôt que d'ouvrir un espace vidé de son contenu.
  if (profil.statut === "supprime") {
    await supabase.auth.signOut();
    return { erreur: "Ce compte a été fermé." };
  }
  const role = profil.role as Role;
  return { role, cible: ESPACE_PAR_ROLE[role] };
}

/**
 * Ce qu'une session laisse derrière elle dans la mémoire de l'onglet.
 *
 * Plusieurs modules gardent un cache au niveau du MODULE, pas du composant :
 * il survit à une navigation côté client, donc à une déconnexion suivie d'un
 * `router.push("/")`. Trois d'entre eux portaient des données nominatives —
 * la charte du titulaire, ses favoris, son prochain rendez-vous — et les
 * montraient encore à la personne suivante sur un poste partagé.
 *
 * Le cache des notifications, lui, se tient déjà par lui-même : il retient
 * le compte auquel il appartient et se vide dès que l'identité change.
 */
function oublierLaSession(): void {
  // Les couleurs partent avec leur titulaire : sans cela, la page de
  // connexion puis le compte suivant — un assistant après le praticien, sur
  // le poste de l'accueil — garderaient la charte du précédent. Le choix
  // reste au compte et revient à la prochaine connexion.
  oublierCharte();
  oublierFavoris();
  oublierCompteConnecte();
  oublierContextePro();
}

/** Referme une session ouverte par la mauvaise porte. */
export async function refuserSession(): Promise<void> {
  await creerClientNavigateur().auth.signOut();
  oublierLaSession();
}

/**
 * Ferme la session. Rend un message, sans rien fermer, si des gestes de la salle
 * d'attente ne sont pas encore enregistrés : ils ne partiraient plus.
 */
export async function seDeconnecter(): Promise<string | null> {
  const restantes = await actionsRestantes();
  if (restantes > 0) return SALLE.horsLigne.deconnexion(restantes);
  // Sans réseau et jeton expiré, Supabase insiste trente secondes puis garde la
  // session : on n'attend pas, et on l'ôte nous-mêmes de ce navigateur.
  await Promise.race([
    creerClientNavigateur().auth.signOut().catch(() => {}),
    new Promise((ok) => setTimeout(ok, navigator.onLine === false ? 0 : 8000)),
  ]);
  for (const nom of document.cookie.split("; ").map((c) => c.split("=")[0]).filter((n) => /^sb-.*-auth-token(?:\.\d+)?$/.test(n))) {
    document.cookie = `${nom}=; path=/; max-age=0`;
  }
  await effacerListes();
  oublierLaSession();
  return null;
}

export interface DonneesInscriptionPatient {
  nom: string;
  prenom: string;
  genre: string;
  telephone: string; // sans le préfixe +224
  email: string;
  motDePasse: string;
}

/** Appelle la route serveur d'inscription puis connecte l'utilisateur. */
async function inscrireEtConnecter(corps: Record<string, unknown>, email: string, motDePasse: string): Promise<{ erreur?: string }> {
  const reponse = await fetch("/api/inscription", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
  if (!reponse.ok) {
    const { erreur } = await reponse.json().catch(() => ({ erreur: "Création du compte impossible." }));
    return { erreur };
  }
  const { error } = await creerClientNavigateur().auth.signInWithPassword({ email, password: motDePasse });
  if (error) return { erreur: error.message };
  return {};
}

export async function inscrirePatient(d: DonneesInscriptionPatient): Promise<{ erreur?: string }> {
  return inscrireEtConnecter(
    { role: "patient", email: d.email, motDePasse: d.motDePasse, nom: d.nom, prenom: d.prenom, telephone: d.telephone, genre: d.genre },
    d.email,
    d.motDePasse
  );
}

export interface DonneesInscriptionPro {
  typeCompte: "medecin" | "etablissement";
  nom: string;
  prenom: string;
  telephone: string;
  email: string;
  motDePasse: string;
  /** Médecin : id de la spécialité ; Établissement : type (Clinique privée…) */
  specialiteId?: string;
  typeEtablissement?: string;
  nomEtablissement?: string;
  villeId?: string;
  commune?: string;
  /** « Dr » ou « Pr » (praticien uniquement). */
  civilite?: string;
}

export async function inscrireProfessionnel(d: DonneesInscriptionPro): Promise<{ erreur?: string }> {
  return inscrireEtConnecter(
    {
      role: d.typeCompte,
      email: d.email,
      motDePasse: d.motDePasse,
      nom: d.nom,
      prenom: d.prenom,
      telephone: d.telephone,
      specialiteId: d.specialiteId,
      typeEtablissement: d.typeEtablissement,
      nomEtablissement: d.nomEtablissement,
      villeId: d.villeId,
      commune: d.commune,
      civilite: d.civilite,
    },
    d.email,
    d.motDePasse
  );
}
