import { NextResponse } from "next/server";
import {
  derniereConversation,
  identifierVisiteur,
  lireConversation,
  lireReglages,
} from "@/lib/chatbot/serveur";
import { CHAMPS_PIECE, versPiece } from "@/lib/chatbot/pieces-serveur";
import { clientServiceRole } from "@/lib/gardes-serveur";

/*
 * Fil du visiteur : reprise à l'ouverture, puis relève des réponses humaines.
 *   ?conversation=<id>  ce fil (défaut : le dernier)
 *   ?apres=<rang>       seulement les messages suivants
 */
const PAGE = 100;

export async function GET(requete: Request) {
  const admin = clientServiceRole();
  const entetes = { "Cache-Control": "no-store" };
  const vide = () => NextResponse.json({ conversation: null, messages: [] }, { headers: entetes });
  if (!(await lireReglages(admin))?.actif) return vide();

  const params = new URL(requete.url).searchParams;
  const visiteur = await identifierVisiteur(false);
  const id = params.get("conversation");
  const fil = id
    ? await lireConversation(admin, id, visiteur)
    : await derniereConversation(admin, visiteur);
  if (!fil) return vide();

  const apres = Number(params.get("apres"));
  let lecture = admin
    .from("chatbot_messages")
    .select(`rang, role, type, contenu, cree_le, ${CHAMPS_PIECE}`)
    .eq("conversation_id", fil.id);
  if (Number.isSafeInteger(apres) && apres > 0) lecture = lecture.gt("rang", apres);
  const { data } = await lecture.order("rang", { ascending: false }).limit(PAGE);

  return NextResponse.json(
    {
      conversation: { id: fil.id, statut: fil.statut },
      messages: (data ?? []).reverse().map((m) => ({
        rang: m.rang,
        role: m.role,
        type: m.type,
        contenu: m.contenu,
        cree_le: m.cree_le,
        piece: versPiece(m),
      })),
    },
    { headers: entetes }
  );
}
