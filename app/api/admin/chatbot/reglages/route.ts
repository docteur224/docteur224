import { NextResponse } from "next/server";
import { validerReglages } from "@/lib/chatbot/validation";
import { tracerAuditServeur, verifierAdmin } from "@/lib/gardes-serveur";

/*
 * Réglages de l'assistant. L'écran envoie seulement les champs de l'onglet
 * ouvert : deux administrateurs sur deux onglets ne s'écrasent pas.
 *
 * `cleIa` dit SI la clé Anthropic est posée sur le serveur, jamais laquelle.
 */
const cleIa = () => Boolean(process.env.ANTHROPIC_API_KEY);

const CHAMPS =
  "actif, modele, effort, consignes, langues, message_accueil, temps_attente, message_hors_ligne, message_urgence, " +
  "message_escalade, horaires, email_escalade, apparence, max_messages_visiteur_heure, max_messages_ip_heure, max_messages_jour";

export async function GET() {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin } = garde.acces;
  const [{ data, error }, { data: conseiller }] = await Promise.all([
    admin.from("chatbot_reglages").select(CHAMPS).eq("id", 1).maybeSingle(),
    admin.from("config_conseiller").select("email_notification").eq("id", 1).maybeSingle(),
  ]);
  if (error || !data) return NextResponse.json({ erreur: "Réglages illisibles. Réessayez." }, { status: 500 });
  return NextResponse.json(
    { reglages: data, cleIa: cleIa(), emailParDefaut: conseiller?.email_notification ?? "" },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;

  const v = validerReglages(await requete.json().catch(() => null));
  if (v.erreur !== undefined) return NextResponse.json({ erreur: v.erreur }, { status: 400 });
  if (v.valeur.actif === true && !cleIa()) {
    return NextResponse.json(
      { erreur: "La clé ANTHROPIC_API_KEY n’est pas configurée sur le serveur : l’assistant ne pourrait pas répondre." },
      { status: 409 }
    );
  }
  const { error } = await admin
    .from("chatbot_reglages")
    .update({ ...v.valeur, maj_le: new Date().toISOString(), maj_par: appelantId })
    .eq("id", 1);
  if (error) return NextResponse.json({ erreur: "L’enregistrement a échoué. Réessayez." }, { status: 500 });
  const action =
    "actif" in v.valeur
      ? v.valeur.actif ? "A activé le chatbot" : "A désactivé le chatbot"
      : "A modifié les réglages du chatbot";
  await tracerAuditServeur(admin, appelantId, action, Object.keys(v.valeur).join(", "));
  return NextResponse.json({ ok: true });
}
