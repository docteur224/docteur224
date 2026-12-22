import type { SupabaseClient } from "@supabase/supabase-js";
import { configComplete, configDuCanal, lireConfigMessagerie } from "@/lib/messagerie";
import { fournisseur } from "@/lib/messagerie/fournisseurs";
import { construireHtml, construireTexte } from "@/lib/emails/gabarit";

/*
 * Alerte l'équipe qu'une conversation attend un humain : cloche + e-mail.
 * Mêmes canaux et mêmes raisons que lib/emails/notifier-conseiller.ts (envoi
 * direct, hors file, faute de destinataire unique).
 *
 * AUCUN extrait de la conversation dans l'alerte : elle peut parler de santé,
 * et un e-mail traîne. Le motif et un lien suffisent.
 */

const LIBELLES: Record<string, string> = {
  urgence: "Urgence médicale signalée",
  humain: "Le visiteur demande une personne",
  demande_humain: "Le visiteur demande une personne",
  sans_reponse: "L’assistant n’a pas su répondre",
  piece_jointe: "Le visiteur a envoyé un fichier",
  message_vocal: "Le visiteur a envoyé un message vocal",
  facturation: "Facturation ou remboursement",
  reclamation: "Réclamation",
  donnees_personnelles: "Données personnelles",
};
export const libelleMotif = (motif: string | null): string =>
  (motif && LIBELLES[motif]) || "Demande à traiter";

async function poserCloches(admin: SupabaseClient, conversationId: string, motif: string) {
  const { data: admins } = await admin
    .from("utilisateurs")
    .select("id")
    .eq("role", "admin")
    .eq("statut", "actif")
    .or("admin_principal.is.true,sous_roles_admin.cs.{chatbot}");
  if (!admins?.length) return;
  const { error } = await admin.from("notifications").insert(
    admins.map((a) => ({
      destinataire_id: a.id,
      type: "chatbot_escalade",
      titre: motif === "urgence" ? "🚨 Chatbot : urgence signalée" : "Chatbot : un visiteur attend",
      corps: libelleMotif(motif),
      lien: `/espace-admin/chatbot?conversation=${conversationId}`,
      source_type: "chatbot_conversation",
      source_id: conversationId,
      canaux: ["in_app"],
    }))
  );
  if (error) throw new Error(error.message);
}

async function envoyerEmail(
  admin: SupabaseClient,
  conversationId: string,
  motif: string,
  adresseReglee: string | null
) {
  let destinataire = adresseReglee?.trim();
  if (!destinataire) {
    const { data } = await admin
      .from("config_conseiller")
      .select("email_notification")
      .eq("id", 1)
      .maybeSingle();
    destinataire = data?.email_notification?.trim();
  }
  if (!destinataire) return;

  const config = await lireConfigMessagerie(admin);
  if (config.mode !== "reel" || !configComplete("email", config)) return;
  const canal = configDuCanal("email", config);
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://docteur224.com").replace(/\/$/, "");
  const message = {
    titre: "Une conversation attend une réponse",
    apercu: libelleMotif(motif),
    paragraphes: ["Un visiteur du site attend une réponse de l’équipe dans le chatbot."],
    faits: [{ intitule: "Motif", valeur: libelleMotif(motif) }],
    bouton: {
      libelle: "Ouvrir la conversation",
      url: `${site}/espace-admin/chatbot?conversation=${conversationId}`,
    },
  };
  const resultat = await fournisseur(canal.fournisseur).envoyer(
    destinataire,
    construireTexte(message),
    canal,
    `Chatbot — ${libelleMotif(motif)}`,
    { html: construireHtml(message) }
  );
  if (resultat.erreur) throw new Error(resultat.erreur);
}

/** Ne lève jamais : la conversation est de toute façon visible dans la file. */
export async function notifierEscalade(
  admin: SupabaseClient,
  conversationId: string,
  motif: string,
  adresseReglee: string | null
): Promise<void> {
  const issues = await Promise.allSettled([
    poserCloches(admin, conversationId, motif),
    envoyerEmail(admin, conversationId, motif, adresseReglee),
  ]);
  for (const i of issues) {
    if (i.status === "rejected") {
      console.error("[chatbot] alerte non envoyée :", i.reason instanceof Error ? i.reason.message : "");
    }
  }
}
