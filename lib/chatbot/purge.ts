import { clientServiceRole } from "@/lib/gardes-serveur";

/**
 * Supprime les conversations d'un mois et plus (migration 0102). Portée par la
 * vidange par-minute, comme `expirerDemandesRdv`. Ne lève jamais.
 */
export async function purgerChatbot(): Promise<{ supprimees: number; erreur?: string }> {
  try {
    const { data, error } = await clientServiceRole().rpc("chatbot_purger");
    return error ? { supprimees: 0, erreur: error.message } : { supprimees: Number(data) || 0 };
  } catch {
    return { supprimees: 0, erreur: "Service non configuré." };
  }
}
