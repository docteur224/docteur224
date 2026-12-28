import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CANAL_EMAIL, CANAL_NOTIFICATION, DESTINATAIRES_EMAIL_MAX, LONGUEUR_ANNONCE, SEGMENTS, STATUTS_DIFFUSION, type Segment,
} from "@/lib/annonces";
import { tracerAuditServeur, verifierAdmin } from "@/lib/gardes-serveur";
import { lireTout } from "@/lib/lecture-complete";

/*
 * Diffusion d'une annonce.
 *
 * Côté serveur parce que personne ne peut écrire une notification à autrui
 * depuis le navigateur (migration 0013). `apercu: true` compte les
 * destinataires sans rien envoyer : l'écran l'affiche avant de confirmer.
 *
 * Avec e-mail, on passe par `creer_notification`, l'entonnoir de toutes les
 * notifications : c'est lui qui écarte les adresses à qui l'on n'écrit pas
 * (comptes de démonstration, supprimés). Les courriels rejoignent la file, que
 * le planificateur vide à son rythme.
 */

export const maxDuration = 60;

const TITRE = "Information de Docteur 224";
const ROLES: Record<Segment, string[]> = {
  "Tous les médecins": ["medecin"],
  "Tous les patients": ["patient"],
  "Médecins non vérifiés": ["medecin"],
  "Tous les établissements": ["etablissement"],
  "Tous les utilisateurs": ["patient", "medecin", "assistant", "etablissement", "admin"],
};

async function destinataires(admin: SupabaseClient, segment: Segment, ville: string | null): Promise<string[]> {
  const actifs = (await lireTout<{ id: string }>((de, a) => admin
    .from("utilisateurs").select("id")
    .eq("statut", "actif").eq("suspendu_par_admin", false).in("role", ROLES[segment])
    .order("id").range(de, a))).map((u) => u.id);

  const nonVerifies = segment === "Médecins non vérifiés";
  if (!ville && !nonVerifies) return actifs;

  let villeId: string | null = null;
  if (ville) {
    const { data, error } = await admin.from("villes").select("id").eq("nom", ville).limit(1);
    if (error) throw error;
    villeId = data?.[0]?.id ?? null;
    if (!villeId) return [];
  }

  // Un assistant et un administrateur n'ont pas de ville : un ciblage par ville les écarte.
  const retenus = new Set<string>();
  for (const [role, table, cle] of [
    ["medecin", "medecins", "id"], ["patient", "patients", "id"], ["etablissement", "etablissements", "gestionnaire_id"],
  ] as const) {
    if (!ROLES[segment].includes(role)) continue;
    const lignes = await lireTout<Record<string, string | null>>((de, a) => {
      let requete = admin.from(table).select(cle);
      if (villeId) requete = requete.eq("ville_id", villeId);
      if (nonVerifies) requete = requete.neq("statut", "valide");
      return requete.order("id").range(de, a);
    });
    for (const l of lignes) if (l[cle]) retenus.add(l[cle]);
  }
  return actifs.filter((id) => retenus.has(id));
}

/** Rend le nombre de personnes réellement notifiées. */
async function diffuser(admin: SupabaseClient, ids: string[], annonceId: string, message: string, email: boolean) {
  let notifies = 0;
  const taille = email ? 25 : 500;
  for (let i = 0; i < ids.length; i += taille) {
    const lot = ids.slice(i, i + taille);
    if (!email) {
      const { error } = await admin.from("notifications").insert(lot.map((id) => ({
        destinataire_id: id, type: "annonce", titre: TITRE, corps: message,
        source_type: "annonce", source_id: annonceId, canaux: ["in_app"],
      })));
      if (!error) notifies += lot.length;
      continue;
    }
    const issues = await Promise.all(lot.map((id) => admin.rpc("creer_notification", {
      p_destinataire: id, p_type: "annonce", p_titre: TITRE, p_corps: message,
      p_source_type: "annonce", p_source_id: annonceId,
    })));
    notifies += issues.filter((r) => !r.error).length;
  }
  return notifies;
}

export async function POST(requete: Request) {
  const garde = await verifierAdmin("pilotage");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;

  const corps = await requete.json().catch(() => null);
  const segment = SEGMENTS.find((s) => s === corps?.segment);
  const ville = typeof corps?.ville === "string" && corps.ville.trim() ? corps.ville.trim() : null;
  const email = corps?.email === true;
  const message = typeof corps?.message === "string" ? corps.message.trim() : "";
  if (!segment) return NextResponse.json({ erreur: "Choisissez les destinataires." }, { status: 400 });

  let ids: string[];
  try {
    ids = await destinataires(admin, segment, ville);
  } catch {
    return NextResponse.json({ erreur: "Les destinataires n’ont pas pu être lus. Réessayez." }, { status: 500 });
  }
  if (corps?.apercu === true) return NextResponse.json({ destinataires: ids.length });

  if (!message || message.length > LONGUEUR_ANNONCE) {
    return NextResponse.json({ erreur: `Le message doit faire entre 1 et ${LONGUEUR_ANNONCE} caractères.` }, { status: 400 });
  }
  if (ids.length === 0) return NextResponse.json({ erreur: "Personne ne correspond à ce ciblage." }, { status: 409 });
  if (email && ids.length > DESTINATAIRES_EMAIL_MAX) {
    return NextResponse.json(
      { erreur: `L’e-mail est limité à ${DESTINATAIRES_EMAIL_MAX} destinataires. Ciblez une ville ou retirez l’e-mail.` },
      { status: 409 }
    );
  }

  // L'annonce d'abord : interrompue, la diffusion laisse une trace qui dit « échec ».
  const cible = ville ? `${segment} · ${ville}` : segment;
  const canaux = email ? [CANAL_NOTIFICATION, CANAL_EMAIL] : [CANAL_NOTIFICATION];
  const { data: annonce, error } = await admin
    .from("annonces")
    .insert({ message, segment: cible, canaux, statut: STATUTS_DIFFUSION.echec, date_envoi: new Date().toISOString() })
    .select("id")
    .single();
  if (error || !annonce) {
    return NextResponse.json({ erreur: "L’annonce n’a pas pu être enregistrée. Rien n’est parti." }, { status: 500 });
  }

  const notifies = await diffuser(admin, ids, annonce.id, message, email);
  if (notifies > 0) {
    await admin
      .from("annonces")
      .update({ statut: notifies === ids.length ? STATUTS_DIFFUSION.diffusee : STATUTS_DIFFUSION.partielle })
      .eq("id", annonce.id);
  }
  await tracerAuditServeur(
    admin, appelantId,
    notifies > 0 ? "A envoyé une annonce" : "A tenté d’envoyer une annonce, sans succès",
    `${cible} · ${canaux.join(" + ")} · ${notifies} sur ${ids.length} destinataire${ids.length > 1 ? "s" : ""}`
  );
  if (notifies === 0) {
    return NextResponse.json({ erreur: "La diffusion a échoué : personne n’a reçu l’annonce." }, { status: 502 });
  }
  return NextResponse.json({ destinataires: ids.length, notifies });
}
