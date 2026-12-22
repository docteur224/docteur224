import { NextResponse } from "next/server";
import { libelleMotif } from "@/lib/chatbot/notifier";
import { verifierAdmin } from "@/lib/gardes-serveur";

/** Chiffres de l'assistant sur 7 ou 30 jours, et questions restées sans réponse. */
export async function GET(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin } = garde.acces;
  const jours = new URL(requete.url).searchParams.get("jours") === "7" ? 7 : 30;
  const depuis = new Date(Date.now() - (jours - 1) * 86_400_000).toISOString().slice(0, 10);

  const [{ data, error }, { data: questions }, { data: regles }] = await Promise.all([
    admin.rpc("chatbot_statistiques", { p_jours: jours }),
    admin
      .from("chatbot_messages")
      .select("rang, contenu, cree_le, conversation_id")
      .eq("sans_reponse", true)
      .gte("cree_le", depuis)
      .order("rang", { ascending: false })
      .limit(50),
    admin.from("chatbot_regles_escalade").select("cle, libelle"),
  ]);
  if (error) return NextResponse.json({ erreur: "Statistiques indisponibles. Réessayez." }, { status: 500 });
  const libelles = new Map((regles ?? []).map((r) => [r.cle, r.libelle]));
  const s = data as { motifs: { cle: string; nb: number }[] };
  return NextResponse.json(
    {
      ...s,
      motifs: s.motifs.map((m) => ({ nb: m.nb, libelle: libelles.get(m.cle) ?? libelleMotif(m.cle) })),
      questions: questions ?? [],
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
