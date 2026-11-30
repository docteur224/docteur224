import type { SupabaseClient } from "@supabase/supabase-js";
import { configComplete, configDuCanal, lireConfigMessagerie } from "@/lib/messagerie";
import { fournisseur } from "@/lib/messagerie/fournisseurs";
import { construireHtml, construireTexte } from "./gabarit";

/*
 * E-mail « nouvelle demande conseiller » (/info-docteur224), envoyé à
 * l'adresse réglée dans /espace-admin/conseiller (table `config_conseiller`,
 * migration 0098).
 *
 * Diffère de la file habituelle (`emails_en_attente`, migration 0057) sur un
 * point : cette adresse n'est pas un compte Docteur 224 — `programmer_email`
 * exige un `destinataire_id` qui référence `utilisateurs`, ce qu'une boîte
 * d'équipe n'est pas. L'envoi se fait donc en DIRECT, par le même fournisseur
 * que le reste de la messagerie, sans passer par la file ni par
 * `enregistrer_message` (pas de quota à décompter : rien ici n'est facturé à
 * un professionnel).
 *
 * Best-effort assumé : un échec ne doit jamais faire échouer le dépôt de la
 * demande elle-même — la ligne est de toute façon dans `demandes_conseiller`,
 * visible depuis l'espace admin. On journalise et on continue.
 */

export interface DemandeConseillerEmail {
  objet: string;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  specialite: string;
}

function site(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "https://docteur224.com").replace(/\/$/, "");
}

/**
 * Envoie la notification. Ne lève jamais — un canal non configuré ou une
 * erreur SMTP est journalisée et avalée, comme `drainerEmails`.
 */
export async function notifierNouvelleDemandeConseiller(
  admin: SupabaseClient,
  demande: DemandeConseillerEmail
): Promise<void> {
  try {
    const { data: reglage } = await admin
      .from("config_conseiller")
      .select("email_notification")
      .eq("id", 1)
      .maybeSingle();
    const destinataire = reglage?.email_notification?.trim();
    if (!destinataire) return;

    const config = await lireConfigMessagerie(admin);
    if (config.mode !== "reel" || !configComplete("email", config)) {
      // Canal e-mail non branché ou mode simulé : rien à envoyer, ce n'est
      // pas une erreur — voir la même garde dans lib/emails/drain.ts.
      return;
    }
    const canalConfig = configDuCanal("email", config);

    const nomComplet = `${demande.prenom} ${demande.nom}`.trim();
    const message = {
      titre: "Nouvelle demande conseiller",
      apercu: `${nomComplet} · ${demande.objet}`,
      paragraphes: [
        `${nomComplet} vient de déposer une demande depuis la page « Docteur224 pour les soignants ».`,
      ],
      faits: [
        { intitule: "Objet", valeur: demande.objet },
        { intitule: "Nom", valeur: nomComplet },
        { intitule: "E-mail", valeur: demande.email },
        { intitule: "Téléphone", valeur: demande.telephone },
        { intitule: "Spécialité", valeur: demande.specialite },
      ],
      bouton: { libelle: "Voir la demande", url: `${site()}/espace-admin/conseiller` },
      note: "Vous recevez ce message à l’adresse réglée dans l’espace admin (Pilotage & croissance → Demandes conseiller).",
    };

    const resultat = await fournisseur(canalConfig.fournisseur).envoyer(
      destinataire,
      construireTexte(message),
      canalConfig,
      `Nouvelle demande conseiller — ${nomComplet}`,
      { html: construireHtml(message) }
    );
    if (resultat.erreur) {
      console.error("[conseiller] notification admin non envoyée :", resultat.erreur);
    }
  } catch (e) {
    console.error("[conseiller] notification admin : erreur inattendue —", e);
  }
}
