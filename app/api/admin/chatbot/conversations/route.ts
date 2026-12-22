import { NextResponse } from "next/server";
import { libelleMotif } from "@/lib/chatbot/notifier";
import { decrirePiece } from "@/lib/chatbot/pieces";
import { CHAMPS_PIECE, versPiece, type ColonnesPiece } from "@/lib/chatbot/pieces-serveur";
import { compter } from "@/lib/chatbot/serveur";
import { tracerAuditServeur, verifierAdmin } from "@/lib/gardes-serveur";

/*
 * File des conversations de l'assistant. La permission est exigée MÊME POUR
 * LIRE, contrairement au reste de la console : un visiteur peut y avoir parlé
 * de sa santé.
 *
 *   GET ?filtre=&page=      la file
 *   GET ?id=&apres=<rang>   un fil, ou seulement ses messages suivants
 *   POST {id, action, message?}
 */

const PAR_PAGE = 30;
const PAR_FIL = 300;
const MAX_REPONSE = 2000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const FILTRES: Record<string, string[]> = {
  attente: ["attente_humain", "humain"],
  ia: ["ia"],
  resolues: ["resolue"],
};
const CHAMPS =
  "id, statut, motif_escalade, page_origine, non_lus_admin, cree_le, dernier_message_le, pris_par, " +
  "visiteur:utilisateurs!chatbot_conversations_utilisateur_id_fkey ( prenom, nom, role ), " +
  "agent:utilisateurs!chatbot_conversations_pris_par_fkey ( prenom, nom )";

interface Personne {
  prenom: string | null;
  nom: string | null;
  role?: string;
}
interface Ligne {
  id: string;
  statut: string;
  motif_escalade: string | null;
  page_origine: string | null;
  non_lus_admin: number;
  cree_le: string;
  dernier_message_le: string;
  pris_par: string | null;
  visiteur: Personne | null;
  agent: Personne | null;
  chatbot_messages?: ({ role: string; contenu: string } & ColonnesPiece)[];
}

const nomDe = (p: Personne | null) => (p ? `${p.prenom ?? ""} ${p.nom ?? ""}`.trim() || "Compte connecté" : null);
/** Le texte s'il y en a, sinon ce qui a été envoyé (« Message vocal (0:12) »). */
const resumer = (m: NonNullable<Ligne["chatbot_messages"]>[number] | undefined): string => {
  const piece = m && versPiece(m);
  return m?.contenu.slice(0, 140) || (piece ? decrirePiece(piece) : "");
};
const presenter = (c: Ligne, moi: string, libelles: Map<string, string>) => ({
  id: c.id,
  statut: c.statut,
  motif: c.motif_escalade ? (libelles.get(c.motif_escalade) ?? libelleMotif(c.motif_escalade)) : null,
  urgence: c.motif_escalade === "urgence",
  visiteur: nomDe(c.visiteur) ?? "Visiteur anonyme",
  role: c.visiteur?.role ?? null,
  agent: c.pris_par ? (c.pris_par === moi ? "vous" : nomDe(c.agent)) : null,
  page: c.page_origine,
  nonLus: c.non_lus_admin,
  creeLe: c.cree_le,
  dernierLe: c.dernier_message_le,
  apercu: resumer(c.chatbot_messages?.[0]),
  apercuDe: c.chatbot_messages?.[0]?.role ?? null,
});

const PRIVE = { "Cache-Control": "no-store" };
const echec = (erreur: string, status = 400) => NextResponse.json({ erreur }, { status });

export async function GET(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;
  const params = new URL(requete.url).searchParams;

  const { data: regles } = await admin.from("chatbot_regles_escalade").select("cle, libelle");
  const libelles = new Map((regles ?? []).map((r) => [r.cle as string, r.libelle as string]));

  const id = params.get("id");
  if (id) {
    if (!UUID.test(id)) return echec("Conversation introuvable.", 404);
    const apres = Number(params.get("apres"));
    let lecture = admin
      .from("chatbot_messages")
      .select(`rang, role, type, contenu, outils, cree_le, ${CHAMPS_PIECE}`)
      .eq("conversation_id", id);
    if (Number.isSafeInteger(apres) && apres > 0) lecture = lecture.gt("rang", apres);
    const [{ data: c }, { data: messages, error }] = await Promise.all([
      admin.from("chatbot_conversations").select(CHAMPS).eq("id", id).maybeSingle(),
      lecture.order("rang", { ascending: false }).limit(PAR_FIL),
    ]);
    if (error) return echec("Lecture impossible. Réessayez.", 500);
    if (!c) return echec("Cette conversation n’existe plus.", 404);
    return NextResponse.json(
      {
        conversation: presenter(c as unknown as Ligne, appelantId, libelles),
        messages: (messages ?? []).reverse().map(({ outils, piece_genre, piece_nom, piece_duree, ...m }) => ({
          ...m,
          piece: versPiece({ piece_genre, piece_nom, piece_duree }),
          outils: ((outils ?? []) as { nom: string }[]).map((o) => o.nom),
        })),
      },
      { headers: PRIVE }
    );
  }

  const page = Math.min(Math.max(Number(params.get("page")) || 0, 0), 1000);
  const statuts = FILTRES[params.get("filtre") ?? ""];
  let file = admin
    .from("chatbot_conversations")
    .select(`${CHAMPS}, chatbot_messages ( role, contenu, ${CHAMPS_PIECE} )`, { count: "exact" });
  if (statuts) file = file.in("statut", statuts);
  const [{ data, count, error }, { count: attente }] = await Promise.all([
    file
      .order("dernier_message_le", { ascending: false })
      .order("rang", { referencedTable: "chatbot_messages", ascending: false })
      .limit(1, { referencedTable: "chatbot_messages" })
      .range(page * PAR_PAGE, (page + 1) * PAR_PAGE - 1),
    // Ce qui réclame quelqu'un : la pastille de l'onglet.
    admin
      .from("chatbot_conversations")
      .select("id", { count: "exact", head: true })
      .in("statut", FILTRES.attente)
      .gt("non_lus_admin", 0),
  ]);
  if (error) return echec("Lecture impossible. Réessayez.", 500);
  return NextResponse.json(
    {
      conversations: (data as unknown as Ligne[]).map((c) => presenter(c, appelantId, libelles)),
      total: count ?? 0,
      parPage: PAR_PAGE,
      attente: attente ?? 0,
    },
    { headers: PRIVE }
  );
}

export async function POST(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const { admin, appelantId } = garde.acces;

  const corps = (await requete.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof corps?.id === "string" && UUID.test(corps.id) ? corps.id : "";
  if (!id) return echec("Conversation non précisée.");
  const { data: fil } = await admin
    .from("chatbot_conversations")
    .select("statut, pris_par, escaladee_le")
    .eq("id", id)
    .maybeSingle();
  if (!fil) return echec("Cette conversation n’existe plus.", 404);

  const maintenant = new Date().toISOString();
  const changer = async (valeurs: Record<string, unknown>) => {
    const { error } = await admin.from("chatbot_conversations").update(valeurs).eq("id", id);
    return !error;
  };
  // `escaladee_le` compte aussi les prises de main spontanées : l'IA n'a pas
  // traité ce fil seule.
  const prendre = () =>
    changer({
      statut: "humain",
      pris_par: appelantId,
      resolue_le: null,
      escaladee_le: fil.escaladee_le ?? maintenant,
    });

  let ok = true;
  switch (corps?.action) {
    case "lire":
      ok = await changer({ non_lus_admin: 0 });
      break;
    case "prendre":
      ok = await prendre();
      if (ok) await tracerAuditServeur(admin, appelantId, "A pris la main sur une conversation du chatbot", id);
      break;
    case "repondre": {
      const message = typeof corps.message === "string" ? corps.message.trim() : "";
      if (!message) return echec("Écrivez une réponse.");
      if (message.length > MAX_REPONSE) return echec(`Réponse trop longue (${MAX_REPONSE} caractères au plus).`);
      // Répondre, c'est prendre la main : sinon l'IA parlerait en même temps.
      if (fil.statut !== "humain" || fil.pris_par !== appelantId) ok = await prendre();
      if (ok) {
        const { error } = await admin
          .from("chatbot_messages")
          .insert({ conversation_id: id, role: "humain", contenu: message, auteur_id: appelantId });
        ok = !error;
      }
      break;
    }
    case "rendre_ia":
      ok = await changer({ statut: "ia", pris_par: null, motif_escalade: null, resolue_le: null, non_lus_admin: 0 });
      break;
    case "resoudre":
      if (fil.statut === "resolue") break;
      ok = await changer({ statut: "resolue", resolue_le: maintenant, non_lus_admin: 0 });
      if (ok) await compter(admin, [{ type: "resolution" }]);
      break;
    default:
      return echec("Action inconnue.");
  }
  return ok ? NextResponse.json({ ok: true }) : echec("L’opération a échoué. Réessayez.", 500);
}
