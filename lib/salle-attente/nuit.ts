import { createClient } from "@supabase/supabase-js";

/*
 * SERVEUR UNIQUEMENT. La règle de minuit et la conservation du journal
 * (migration 0119), portées par la vidange de chaque minute : si un passage
 * manque à minuit, le suivant s'en charge. Ne lève jamais.
 */
export async function passerMinuitSalle(): Promise<{ passes: number; anonymises?: number; erreur?: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) return { passes: 0, erreur: "Service non configuré." };
  const admin = createClient(url, cle, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const { data, error } = await admin.rpc("salle_passer_minuit");
    // Avant la migration 0119, la fonction manque : il n'y a rien à faire.
    if (error) return { passes: 0, ...(error.code !== "PGRST202" && { erreur: error.message }) };
    // Sans durée réglée, ne touche à rien.
    const { data: anonymises } = await admin.rpc("salle_anonymiser");
    return { passes: Number(data) || 0, anonymises: Number(anonymises) || 0 };
  } catch (e) {
    return { passes: 0, erreur: e instanceof Error ? e.message : String(e) };
  }
}
