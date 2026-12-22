import { clientServiceRole } from "@/lib/gardes-serveur";
import { retirer } from "./pieces-serveur";

/**
 * Supprime les conversations d'un mois et plus (migration 0102), puis les
 * fichiers que plus aucun message ne cite (0104). Portée par la vidange
 * par-minute, comme `expirerDemandesRdv`. Ne lève jamais.
 */
export async function purgerChatbot(): Promise<{ supprimees: number; fichiers?: number; erreur?: string }> {
  try {
    const admin = clientServiceRole();
    const { data, error } = await admin.rpc("chatbot_purger");
    if (error) return { supprimees: 0, erreur: error.message };
    const supprimees = Number(data) || 0;

    const { data: orphelins } = await admin.from("chatbot_fichiers_a_effacer").select("chemin").limit(100);
    if (!orphelins?.length) return { supprimees };
    const chemins = orphelins.map((o) => o.chemin as string);
    // Échec du stockage : les lignes restent, on réessaie à la minute suivante.
    const { error: refus } = await retirer(admin, chemins);
    if (refus) return { supprimees, erreur: refus.message };
    await admin.from("chatbot_fichiers_a_effacer").delete().in("chemin", chemins);
    return { supprimees, fichiers: chemins.length };
  } catch {
    return { supprimees: 0, erreur: "Service non configuré." };
  }
}
