import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LONGUEUR_AVERTISSEMENT } from "@/lib/annonces";
import { tracerAuditServeur, verifierAdmin } from "@/lib/gardes-serveur";

/*
 * Avertit la personne visée par un signalement, puis classe ce signalement.
 *
 * Le motif saisi par la personne qui signale n'est jamais transmis : il
 * pourrait la désigner. Seul le message relu par l'administrateur part.
 */

/** Le compte à prévenir : l'auteur d'un avis, un médecin, le gestionnaire d'un établissement. */
async function personneVisee(admin: SupabaseClient, type: string, id: string): Promise<string | null> {
  if (type === "avis") {
    const { data, error } = await admin.from("avis").select("patient_id").eq("id", id).maybeSingle();
    if (error) throw error;
    return data?.patient_id ?? null;
  }
  if (type === "etablissement") {
    const { data, error } = await admin.from("etablissements").select("gestionnaire_id").eq("id", id).maybeSingle();
    if (error) throw error;
    return data?.gestionnaire_id ?? null;
  }
  return id;
}

export async function POST(requete: Request) {
  const garde = await verifierAdmin("moderation");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;

  const corps = await requete.json().catch(() => null);
  const id = typeof corps?.id === "string" ? corps.id : "";
  const message = typeof corps?.message === "string" ? corps.message.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ erreur: "Signalement invalide." }, { status: 400 });
  if (!message || message.length > LONGUEUR_AVERTISSEMENT) {
    return NextResponse.json({ erreur: `Le message doit faire entre 1 et ${LONGUEUR_AVERTISSEMENT} caractères.` }, { status: 400 });
  }

  const illisible = () =>
    NextResponse.json({ erreur: "Le signalement n’a pas pu être lu. Réessayez." }, { status: 500 });
  const { data: signalement, error } = await admin
    .from("signalements").select("motif, cible_type, cible_id, statut").eq("id", id).maybeSingle();
  if (error) return illisible();
  if (!signalement) return NextResponse.json({ erreur: "Ce signalement n’existe plus." }, { status: 404 });

  let compte: { id: string } | null = null;
  try {
    const visee = await personneVisee(admin, signalement.cible_type, signalement.cible_id);
    if (visee) {
      const { data, error: e } = await admin
        .from("utilisateurs").select("id").eq("id", visee).neq("statut", "supprime").maybeSingle();
      if (e) throw e;
      compte = data;
    }
  } catch {
    return illisible();
  }
  if (!compte) {
    return NextResponse.json(
      { erreur: "Aucun compte à prévenir pour ce signalement. Classez-le sans avertissement." }, { status: 409 }
    );
  }

  // Le signalement est pris avant l'envoi : deux administrateurs ne préviennent pas deux fois.
  const { data: pris, error: ePrise } = await admin
    .from("signalements").update({ statut: "traite", decision: "averti" })
    .eq("id", id).in("statut", ["nouveau", "en_cours"]).select("id");
  if (ePrise) return NextResponse.json({ erreur: "La décision n’a pas pu être enregistrée. Réessayez." }, { status: 500 });
  if (!pris?.length) return NextResponse.json({ erreur: "Ce signalement est déjà traité." }, { status: 409 });

  const { error: eEnvoi } = await admin.rpc("creer_notification", {
    p_destinataire: compte.id, p_type: "avertissement", p_titre: "Avertissement de l’équipe Docteur 224",
    p_corps: message, p_source_type: "signalement", p_source_id: id,
  });
  if (eEnvoi) {
    await admin.from("signalements").update({ statut: signalement.statut, decision: null }).eq("id", id);
    return NextResponse.json({ erreur: "L’avertissement n’a pas pu partir. Le signalement reste dans la file." }, { status: 502 });
  }

  await tracerAuditServeur(admin, appelantId, "A averti un utilisateur", signalement.motif, compte.id);
  return NextResponse.json({ ok: true });
}
