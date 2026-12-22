import { NextResponse } from "next/server";
import { validerRegle, versSlug } from "@/lib/chatbot/validation";
import { tracerAuditServeur, verifierAdmin } from "@/lib/gardes-serveur";

/*
 * Mots-clés qui passent une conversation à l'équipe sans interroger l'IA.
 *
 * La règle « urgence » se complète mais ne se supprime ni ne se désactive :
 * c'est elle qui affiche le message d'urgence, sans dépendre d'un modèle.
 */
const echec = (erreur: string, status = 400) => NextResponse.json({ erreur }, { status });

export async function GET() {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { data, error } = await garde.acces.admin
    .from("chatbot_regles_escalade")
    .select("id, libelle, type, mots_cles, actif")
    .order("position")
    .order("libelle");
  if (error) return echec("Lecture impossible. Réessayez.", 500);
  return NextResponse.json({ regles: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const v = validerRegle(await requete.json().catch(() => null));
  if (v.erreur !== undefined) return echec(v.erreur);
  const { error } = await admin
    .from("chatbot_regles_escalade")
    .insert({ ...v.valeur, cle: versSlug(v.valeur.libelle, 60), type: "escalade", position: 100 });
  if (error) {
    return error.code === "23505" ? echec("Une règle porte déjà ce nom.", 409) : echec("L’enregistrement a échoué. Réessayez.", 500);
  }
  await tracerAuditServeur(admin, appelantId, "A créé une règle d’escalade du chatbot", v.valeur.libelle);
  return NextResponse.json({ ok: true });
}

export async function PATCH(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const corps = await requete.json().catch(() => null);
  if (typeof corps?.id !== "string") return echec("Règle non précisée.");
  const v = validerRegle(corps);
  if (v.erreur !== undefined) return echec(v.erreur);
  const { data: regle } = await admin.from("chatbot_regles_escalade").select("type").eq("id", corps.id).maybeSingle();
  if (!regle) return echec("Règle introuvable.", 404);
  if (regle.type === "urgence" && !v.valeur.actif) return echec("La règle d’urgence reste toujours active.");
  const { error } = await admin
    .from("chatbot_regles_escalade")
    .update({ ...v.valeur, maj_le: new Date().toISOString() })
    .eq("id", corps.id);
  if (error) return echec("L’enregistrement a échoué. Réessayez.", 500);
  await tracerAuditServeur(admin, appelantId, "A modifié une règle d’escalade du chatbot", v.valeur.libelle);
  return NextResponse.json({ ok: true });
}

export async function DELETE(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const corps = await requete.json().catch(() => null);
  if (typeof corps?.id !== "string") return echec("Règle non précisée.");
  const { data, error } = await admin
    .from("chatbot_regles_escalade")
    .delete()
    .eq("id", corps.id)
    .neq("type", "urgence")
    .select("libelle")
    .maybeSingle();
  if (error) return echec("La suppression a échoué. Réessayez.", 500);
  if (!data) return echec("Cette règle ne peut pas être supprimée.", 409);
  await tracerAuditServeur(admin, appelantId, "A supprimé une règle d’escalade du chatbot", data.libelle);
  return NextResponse.json({ ok: true });
}
