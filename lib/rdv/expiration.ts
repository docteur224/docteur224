import { createClient } from "@supabase/supabase-js";

/*
 * Clôture des demandes de rendez-vous non traitées (migration 0101).
 *
 * SERVEUR UNIQUEMENT — `expirer_demandes_rdv` n'est accordée qu'à la
 * service_role : c'est un geste de la plateforme, jamais d'un utilisateur.
 *
 * Portée par la vidange par-minute déjà en service (/api/emails/drainer),
 * au même titre que les rappels SMS et la synchro Google Agenda : inutile
 * d'ajouter un planificateur pour une requête aussi légère. L'opération est
 * idempotente (un UPDATE borné par un WHERE sur le statut et l'ancienneté) —
 * la rejouer à chaque minute ne coûte rien et n'expire rien deux fois.
 *
 * Ne lève jamais : appelée depuis une route que le cron rappellera de toute
 * façon. Un échec est une information à lire, pas une panne de la route.
 */
export interface ResultatExpiration {
  /** Nombre de demandes passées en `expiree` à ce passage. */
  expirees: number;
  /** Renseigné si l'appel a échoué (la route continue malgré tout). */
  erreur?: string;
}

export async function expirerDemandesRdv(): Promise<ResultatExpiration> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) return { expirees: 0, erreur: "Service non configuré." };

  const admin = createClient(url, cle, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await admin.rpc("expirer_demandes_rdv");
  if (error) return { expirees: 0, erreur: error.message };
  return { expirees: Number(data) || 0 };
}
