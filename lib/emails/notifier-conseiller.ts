import type { SupabaseClient } from "@supabase/supabase-js";
import { configComplete, configDuCanal, lireConfigMessagerie } from "@/lib/messagerie";
import { fournisseur } from "@/lib/messagerie/fournisseurs";
import { construireHtml, construireTexte } from "./gabarit";

/*
 * Deux canaux pour prévenir l'équipe d'une nouvelle demande conseiller
 * (/info-docteur224) : la cloche des administrateurs ET l'e-mail réglé dans
 * /espace-admin/conseiller (table `config_conseiller`, migration 0098).
 *
 * NI L'UN NI L'AUTRE ne passe par la file habituelle (`emails_en_attente` /
 * `creer_notification`, migrations 0013 et 0057) : ces deux mécanismes
 * exigent un `destinataire_id` qui référence un compte `utilisateurs` précis
 * et pré-existant, pensé pour « CE patient » ou « CE médecin ». Une demande
 * conseiller vise l'ÉQUIPE au sens large (l'adresse réglée n'est pas un
 * compte, et plusieurs administrateurs doivent voir la cloche) :
 *   - l'e-mail part en DIRECT, par le même fournisseur que le reste de la
 *     messagerie (pas de quota à décompter : rien ici n'est facturé à un
 *     professionnel, donc pas d'appel à `enregistrer_message` non plus) ;
 *   - la notification in-app est insérée directement dans `notifications`,
 *     pour chaque administrateur qui a accès à cet écran (compte principal,
 *     ou permission `pilotage`) — en service_role, donc sans policy à
 *     satisfaire, comme chaque écriture de cette fonctionnalité.
 *
 * Best-effort assumé : un échec sur l'un ou l'autre canal ne doit jamais faire
 * échouer le dépôt de la demande elle-même — la ligne est de toute façon dans
 * `demandes_conseiller`, visible depuis l'espace admin. On journalise et on
 * continue.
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
 * Pose la cloche chez chaque administrateur qui ouvre /espace-admin/conseiller
 * (section « Croissance », permission `pilotage` — voir aPermission dans
 * lib/permissions-admin.ts, dont la règle « le compte principal a tout » est
 * reprise ici à l'identique).
 */
async function notifierAdminsEnApp(
  admin: SupabaseClient,
  demandeId: string,
  demande: DemandeConseillerEmail
): Promise<void> {
  const { data: admins, error } = await admin
    .from("utilisateurs")
    .select("id")
    .eq("role", "admin")
    .eq("statut", "actif")
    .or("admin_principal.is.true,sous_roles_admin.cs.{pilotage}");
  if (error || !admins?.length) return;

  const nomComplet = `${demande.prenom} ${demande.nom}`.trim();
  const lignes = admins.map((a) => ({
    destinataire_id: a.id,
    type: "demande_conseiller",
    titre: "Nouvelle demande conseiller",
    corps: `${nomComplet} · ${demande.objet}`,
    lien: "/espace-admin/conseiller",
    source_type: "demande_conseiller",
    source_id: demandeId,
    // Informatif seulement (voir migration 0013) : l'e-mail de ce même
    // événement part séparément, plus bas, pas par cette ligne.
    canaux: ["in_app"],
  }));

  const { error: eInsert } = await admin.from("notifications").insert(lignes);
  if (eInsert) console.error("[conseiller] notification in-app non posée :", eInsert.message);
}

/**
 * Envoie l'e-mail. Ne lève jamais — un canal non configuré ou une erreur SMTP
 * est journalisée et avalée, comme `drainerEmails`.
 */
async function notifierParEmail(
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

/**
 * Point d'entrée appelé par /api/conseiller juste après le dépôt de la
 * demande. Les deux canaux sont indépendants : la cloche in-app ne doit pas
 * rester muette parce que le SMTP est en panne, ni l'inverse.
 */
export async function notifierNouvelleDemandeConseiller(
  admin: SupabaseClient,
  demandeId: string,
  demande: DemandeConseillerEmail
): Promise<void> {
  await Promise.all([
    notifierAdminsEnApp(admin, demandeId, demande).catch((e) =>
      console.error("[conseiller] notification in-app : erreur inattendue —", e)
    ),
    notifierParEmail(admin, demande),
  ]);
}
