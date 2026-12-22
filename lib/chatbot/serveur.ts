import { createHash, createHmac, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { creerClientServeur } from "@/lib/supabase/server";
import type { HorairesEquipe } from "./escalade";

/*
 * Accès aux données de l'assistant. SERVEUR UNIQUEMENT (service_role) : les
 * tables `chatbot_*` n'ont aucune policy, ces fonctions sont donc le seul
 * contrôle d'accès du côté visiteur.
 */

export interface ReglagesChatbot {
  actif: boolean;
  modele: string;
  effort: "low" | "medium" | "high";
  consignes: string;
  langues: string[];
  message_accueil: string;
  temps_attente: string;
  message_hors_ligne: string;
  message_urgence: string;
  message_escalade: string;
  horaires: HorairesEquipe;
  email_escalade: string | null;
  apparence: Record<string, unknown>;
}

/** null si la table est illisible : l'appelant traite cela comme « éteint ». */
export async function lireReglages(admin: SupabaseClient): Promise<ReglagesChatbot | null> {
  const { data } = await admin.from("chatbot_reglages").select("*").eq("id", 1).maybeSingle();
  return (data as ReglagesChatbot | null) ?? null;
}

const COOKIE = "d224_chat";
/** Un mois : la durée de conservation des conversations. */
const DUREE_COOKIE = 30 * 24 * 3600;

export interface Visiteur {
  hash: string;
  utilisateurId: string | null;
}

/**
 * Qui parle ? Un jeton aléatoire en cookie `httpOnly`, dont la base ne garde
 * que l'empreinte, et le compte s'il y a une session.
 *
 * `creer` : seul l'envoi d'un message pose le cookie. Lire la page n'en
 * dépose pas.
 */
export async function identifierVisiteur(creer: boolean): Promise<Visiteur> {
  const magasin = await cookies();
  let jeton = magasin.get(COOKIE)?.value ?? "";
  if (!/^[\w-]{43}$/.test(jeton)) jeton = "";
  if (creer) {
    jeton ||= randomBytes(32).toString("base64url");
    // Reposé à chaque message : l'échéance glisse avec la conversation.
    magasin.set(COOKIE, jeton, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/chat",
      maxAge: DUREE_COOKIE,
    });
  }
  const session = await creerClientServeur();
  const { data } = await session.auth.getUser();
  return {
    hash: jeton ? createHash("sha256").update(jeton).digest("hex") : "",
    utilisateurId: data.user?.id ?? null,
  };
}

/** Empreinte à clé : une IPv4 simplement hachée se retrouverait par essais. */
export function empreinteIp(ip: string | null): string | null {
  if (!ip) return null;
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!).update(`chatbot:${ip}`).digest("hex");
}

export interface Conversation {
  id: string;
  visiteur_hash: string;
  utilisateur_id: string | null;
  statut: "ia" | "attente_humain" | "humain" | "resolue";
  motif_escalade: string | null;
}

/**
 * Un fil rattaché à un compte ne s'ouvre QUE par ce compte, même depuis le
 * même navigateur : sur un téléphone partagé, se déconnecter doit suffire à
 * masquer ses échanges. Un fil anonyme s'ouvre par son cookie.
 */
export function peutOuvrir(c: Conversation, v: Visiteur): boolean {
  if (c.utilisateur_id) return c.utilisateur_id === v.utilisateurId;
  return v.hash !== "" && c.visiteur_hash === v.hash;
}

const CHAMPS = "id, visiteur_hash, utilisateur_id, statut, motif_escalade";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Le fil demandé, s'il existe ET s'il est au visiteur ; sinon null, sans distinguer. */
export async function lireConversation(
  admin: SupabaseClient,
  id: string,
  visiteur: Visiteur
): Promise<Conversation | null> {
  if (!UUID.test(id)) return null;
  const { data } = await admin.from("chatbot_conversations").select(CHAMPS).eq("id", id).maybeSingle();
  const c = data as Conversation | null;
  return c && peutOuvrir(c, visiteur) ? c : null;
}

/** Dernier fil encore ouvert du visiteur, pour reprendre où il en était. */
export async function derniereConversation(
  admin: SupabaseClient,
  visiteur: Visiteur
): Promise<Conversation | null> {
  let requete = admin.from("chatbot_conversations").select(CHAMPS);
  if (visiteur.utilisateurId) requete = requete.eq("utilisateur_id", visiteur.utilisateurId);
  else if (visiteur.hash) requete = requete.eq("visiteur_hash", visiteur.hash).is("utilisateur_id", null);
  else return null;
  const { data } = await requete
    .order("dernier_message_le", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as Conversation | null) ?? null;
}

/** Compteurs anonymes. Un échec ici ne doit jamais gêner la réponse. */
export async function compter(
  admin: SupabaseClient,
  evenements: { type: string; detail?: string; jetons_entree?: number; jetons_sortie?: number }[]
): Promise<void> {
  if (!evenements.length) return;
  // Lignes homogènes : un insert groupé exige les mêmes colonnes partout.
  const { error } = await admin.from("chatbot_evenements").insert(
    evenements.map((e) => ({
      type: e.type,
      detail: e.detail ?? null,
      jetons_entree: e.jetons_entree ?? null,
      jetons_sortie: e.jetons_sortie ?? null,
    }))
  );
  if (error) console.error("[chatbot] compteur non enregistré :", error.message);
}
