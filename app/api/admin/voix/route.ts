import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { tracerAuditServeur, verifierAdmin } from "@/lib/gardes-serveur";
import { cleElevenLabs } from "@/lib/salle-attente/tv/elevenlabs";
import { LANGUES } from "@/lib/salle-attente/tv/etat";
import { effacer, motif } from "@/lib/salle-attente/tv/voix-serveur";

/*
 * Voix des annonces, pour toute la plateforme.
 *   GET · POST {langue, nom} crée · DELETE {id}
 *   PATCH {id, publiee}, {id, nom}, ou {langue, active} pour proposer ou non une langue
 */
const echec = (erreur: string, status = 400) => NextResponse.json({ erreur }, { status });
/** Le journal d'audit nomme la voix : son identifiant ne dirait rien. */
const nomDe = async (admin: SupabaseClient, id: string) =>
  ((await admin.from("voix_annonces").select("nom").eq("id", id).maybeSingle()).data?.nom as string | undefined) ?? id;
const nomValide = (v: unknown) => (typeof v === "string" && v.trim() && v.trim().length <= 60 ? v.trim() : null);

export async function GET() {
  const garde = await verifierAdmin("parametres");
  if ("refus" in garde) return garde.refus;
  const { admin } = garde.acces;
  const langues = await admin.from("voix_langues").select("langue").eq("active", true);
  const { data, error } = await admin
    .from("voix_annonces")
    .select("id, langue, nom, publiee, modele_id, modele_nom, cree_le, sons:voix_sons(son, empreinte, essai)")
    .order("cree_le", { ascending: false });
  if (error || langues.error) return echec("Les voix n’ont pas pu être lues", 500);
  return NextResponse.json({ voix: data, actives: langues.data.map((l) => l.langue), elevenLabs: cleElevenLabs() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(requete: Request) {
  const garde = await verifierAdmin("parametres");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const corps = await requete.json().catch(() => null);
  const nom = nomValide(corps?.nom);
  if (!nom) return echec("Donnez un nom à cette voix (60 caractères au plus).");
  if (!LANGUES.includes(corps.langue)) return echec("Langue inconnue.");
  const { data, error } = await admin
    .from("voix_annonces").insert({ langue: corps.langue, nom, cree_par: appelantId }).select("id").single();
  if (error) return echec("L’enregistrement a échoué. Réessayez.", 500);
  await tracerAuditServeur(admin, appelantId, "A créé une voix d’annonce", nom);
  return NextResponse.json({ id: data.id });
}

export async function PATCH(requete: Request) {
  const garde = await verifierAdmin("parametres");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const corps = await requete.json().catch(() => null);
  if (LANGUES.includes(corps?.langue) && typeof corps.active === "boolean") {
    const { error } = await admin.rpc("voix_regler_langue", { p_langue: corps.langue, p_active: corps.active });
    if (error) return echec(motif(error));
    revalidatePath("/ecran-appel");
    await tracerAuditServeur(admin, appelantId, corps.active ? "A activé une langue d’annonce" : "A désactivé une langue d’annonce", corps.langue);
    return NextResponse.json({ ok: true });
  }
  if (typeof corps?.id !== "string") return echec("Voix non précisée.");
  if (typeof corps.publiee === "boolean") {
    const { error } = await admin.rpc("voix_publier", { p_voix: corps.id, p_publier: corps.publiee });
    if (error) return echec(motif(error));
    revalidatePath("/ecran-appel");
    await tracerAuditServeur(admin, appelantId, corps.publiee ? "A publié une voix d’annonce" : "A retiré une voix d’annonce des TV", await nomDe(admin, corps.id));
    return NextResponse.json({ ok: true });
  }
  const nom = nomValide(corps.nom);
  if (!nom) return echec("Donnez un nom à cette voix (60 caractères au plus).");
  const { error } = await admin.from("voix_annonces").update({ nom }).eq("id", corps.id);
  if (error) return echec("L’enregistrement a échoué. Réessayez.", 500);
  return NextResponse.json({ ok: true });
}

export async function DELETE(requete: Request) {
  const garde = await verifierAdmin("parametres");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const corps = await requete.json().catch(() => null);
  if (typeof corps?.id !== "string") return echec("Voix non précisée.");
  const nom = await nomDe(admin, corps.id);
  const { data, error } = await admin.rpc("voix_retirer", { p_voix: corps.id, p_son: null });
  if (error) return echec(motif(error));
  await effacer(admin, data as string[]);
  await tracerAuditServeur(admin, appelantId, "A supprimé une voix d’annonce", nom);
  return NextResponse.json({ ok: true });
}
