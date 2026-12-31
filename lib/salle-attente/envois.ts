import { createClient } from "@supabase/supabase-js";

/*
 * SERVEUR UNIQUEMENT : `vider_envois_salle` n'est accordée qu'à la clé de
 * service. Portée par la vidange de chaque minute, comme lib/rdv/expiration.
 * Ne lève jamais : un message en retard partira au passage suivant.
 */
export async function viderEnvoisSalle(): Promise<{ envoyes: number; erreur?: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) return { envoyes: 0, erreur: "Service non configuré." };
  const admin = createClient(url, cle, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await admin.rpc("vider_envois_salle");
  return error ? { envoyes: 0, erreur: error.message } : { envoyes: Number(data) || 0 };
}
