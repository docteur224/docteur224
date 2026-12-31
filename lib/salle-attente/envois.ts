import { createClient } from "@supabase/supabase-js";
import { envoyerMessage } from "../messagerie";
import { versGsm7 } from "../messagerie/cout";
import { texteSms, type MessageSalle } from "./sms";

/*
 * SERVEUR UNIQUEMENT : ces fonctions ne sont accordées qu'à la clé de service.
 * Portées par la vidange de chaque minute, comme lib/rdv/expiration. Ne lèvent
 * jamais : un message en retard partira au passage suivant.
 */

const LOT_SMS = 20;

interface SmsReserve extends MessageSalle {
  id: string;
  canal: "sms" | "whatsapp" | null;
  motif: string | null;
  telephone: string | null;
  titulaire: string | null;
}

export async function viderEnvoisSalle(): Promise<{ envoyes: number; sms?: number; erreur?: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) return { envoyes: 0, erreur: "Service non configuré." };
  const admin = createClient(url, cle, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const { data, error } = await admin.rpc("vider_envois_salle");
    if (error) return { envoyes: 0, erreur: error.message };
    const envoyes = Number(data) || 0;

    // Avant la migration 0118, la fonction manque : il n'y a simplement pas de SMS.
    const { data: lot } = await admin.rpc("reserver_sms_salle", { p_limite: LOT_SMS });
    let sms = 0;
    for (const m of (lot ?? []) as SmsReserve[]) {
      const marquer = (etat: string, motif?: string | null) => admin.rpc("marquer_sms_salle", { p_id: m.id, p_etat: etat, p_motif: motif ?? null });
      if (!m.canal || !m.telephone || !m.titulaire) {
        await marquer("ignore", m.motif ?? "Aucun canal disponible");
        continue;
      }
      const texte = texteSms(m);
      const envoi = await envoyerMessage({
        titulaireId: m.titulaire, destinataire: m.telephone, motif: "salle_attente", canal: m.canal,
        texte: m.canal === "sms" ? versGsm7(texte) : texte,
      });
      // Un quota épuisé ne se règle pas en réessayant dans une minute.
      if (envoi.erreur) await marquer(/quota/i.test(envoi.erreur) ? "echec" : "reessayer", envoi.erreur);
      else {
        await marquer(envoi.simule ? "simule" : "envoye", envoi.simule ? "Aucun fournisseur configuré pour ce canal" : null);
        sms++;
      }
    }
    return { envoyes, sms };
  } catch (e) {
    return { envoyes: 0, erreur: e instanceof Error ? e.message : String(e) };
  }
}
