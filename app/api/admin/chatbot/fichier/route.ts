import { servirPiece, trouverPiece } from "@/lib/chatbot/pieces-serveur";
import { verifierAdmin } from "@/lib/gardes-serveur";

/** GET ?rang= — le fichier d'un message, pour l'équipe du chatbot. */
export async function GET(requete: Request) {
  const garde = await verifierAdmin("chatbot");
  if ("refus" in garde) return garde.refus;
  const piece = await trouverPiece(garde.acces.admin, requete);
  return piece ? servirPiece(garde.acces.admin, piece, requete) : new Response(null, { status: 404 });
}
