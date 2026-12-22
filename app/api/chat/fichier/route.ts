import { servirPiece, trouverPiece } from "@/lib/chatbot/pieces-serveur";
import { identifierVisiteur, lireConversation } from "@/lib/chatbot/serveur";
import { clientServiceRole } from "@/lib/gardes-serveur";

/** GET ?rang= — le fichier d'un message, à l'auteur du fil seulement. */
export async function GET(requete: Request) {
  const admin = clientServiceRole();
  const [piece, visiteur] = await Promise.all([trouverPiece(admin, requete), identifierVisiteur(false)]);
  if (!piece || !(await lireConversation(admin, piece.conversation_id, visiteur))) {
    return new Response(null, { status: 404 });
  }
  return servirPiece(admin, piece, requete);
}
