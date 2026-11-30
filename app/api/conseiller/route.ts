import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  MESSAGE_TELEPHONE_GN,
  telephoneGuineenValide,
  versTelephoneInternational,
} from "@/lib/telephone";
import { adresseIp } from "@/lib/auth-telephone-serveur";
import { objetConseillerValide } from "@/lib/conseiller";
import { notifierNouvelleDemandeConseiller } from "@/lib/emails/notifier-conseiller";

/*
 * Formulaire « Échangez avec un conseiller » (/info-docteur224).
 *
 * Route publique, sans session : n'importe qui peut déposer une demande. Deux
 * décisions la cadrent, dans l'esprit des autres routes ouvertes du site.
 *
 * 1. ÉCRITURE EN SERVICE_ROLE, JAMAIS DEPUIS LE NAVIGATEUR.
 *    La table `demandes_conseiller` (migration 0097) n'a aucune policy : seule
 *    cette route, en service_role, l'écrit. Aucune surface anonyme n'est donc
 *    ouverte en base.
 *
 * 2. UN FREIN ANTI-SPAM AVANT D'ÉCRIRE.
 *    Sans frein, un formulaire public est une machine à inonder la table.
 *    Deux fenêtres, comptées sur la table elle-même : au plus 3 demandes par
 *    quart d'heure pour une même adresse, et 15 par heure pour une même IP.
 *    Au-delà, on répond comme d'habitude sans rien déposer de plus.
 */

// Le SMTP interne tolère jusqu'à 10 s par étape (connexion, bannière,
// dialogue) : un repli sur 20 s laisserait un envoi lent couper la route
// avant la réponse au visiteur, qui a pourtant déjà sa demande enregistrée.
export const maxDuration = 35;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Longueurs maximales : un champ de formulaire n'a pas à être un roman. */
const MAX = { nom: 80, prenom: 80, email: 160, specialite: 120 };

const FENETRE_EMAIL_MIN = 15;
const MAX_PAR_EMAIL = 3;
const FENETRE_IP_MIN = 60;
const MAX_PAR_IP = 15;

export async function POST(requete: Request) {
  const corps = await requete.json().catch(() => null);
  if (!corps) return NextResponse.json({ erreur: "Requête illisible." }, { status: 400 });

  const objet = String(corps.objet ?? "").trim();
  const prenom = String(corps.prenom ?? "").trim();
  const nom = String(corps.nom ?? "").trim();
  const email = String(corps.email ?? "").trim().toLowerCase();
  const telephone = String(corps.telephone ?? "").trim();
  const specialite = String(corps.specialite ?? "").trim();

  // --- Validation : les mêmes règles que le formulaire, mais ici elles tiennent
  //     face à un POST direct qui contournerait le navigateur. ---
  if (!objetConseillerValide(objet)) {
    return NextResponse.json({ erreur: "Objet de la demande invalide." }, { status: 400 });
  }
  if (!prenom || prenom.length > MAX.prenom) {
    return NextResponse.json({ erreur: "Prénom manquant ou trop long." }, { status: 400 });
  }
  if (!nom || nom.length > MAX.nom) {
    return NextResponse.json({ erreur: "Nom manquant ou trop long." }, { status: 400 });
  }
  if (!EMAIL.test(email) || email.length > MAX.email) {
    return NextResponse.json({ erreur: "Adresse e-mail invalide." }, { status: 400 });
  }
  if (!telephoneGuineenValide(telephone)) {
    return NextResponse.json({ erreur: MESSAGE_TELEPHONE_GN }, { status: 400 });
  }
  if (!specialite || specialite.length > MAX.specialite) {
    return NextResponse.json({ erreur: "Spécialité manquante." }, { status: 400 });
  }

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const ip = adresseIp(requete);

  // La réponse de succès est la même qu'un dépôt bloqué par le frein : on ne
  // dit jamais au client qu'il a été plafonné, sinon le message devient un
  // indice exploitable. Un hoquet du comptage ne doit pas fermer le formulaire.
  const ok = () => NextResponse.json({ ok: true });

  const depuisEmail = new Date(Date.now() - FENETRE_EMAIL_MIN * 60_000).toISOString();
  const { count: parEmail } = await admin
    .from("demandes_conseiller")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .gte("cree_le", depuisEmail);
  if ((parEmail ?? 0) >= MAX_PAR_EMAIL) return ok();

  if (ip) {
    const depuisIp = new Date(Date.now() - FENETRE_IP_MIN * 60_000).toISOString();
    const { count: parIp } = await admin
      .from("demandes_conseiller")
      .select("id", { count: "exact", head: true })
      .eq("ip", ip)
      .gte("cree_le", depuisIp);
    if ((parIp ?? 0) >= MAX_PAR_IP) return ok();
  }

  // Normalisé au format international, comme à l'inscription : l'équipe
  // rappelle un numéro propre, pas la saisie brute. Repris tel quel dans
  // l'e-mail de notification ci-dessous.
  const telephoneNormalise = versTelephoneInternational(telephone) || telephone;

  const { data: creee, error } = await admin
    .from("demandes_conseiller")
    .insert({
      objet,
      prenom,
      nom,
      email,
      telephone: telephoneNormalise,
      specialite,
      ip,
    })
    .select("id")
    .single();
  if (error || !creee) {
    console.error("[conseiller] dépôt impossible :", error?.message);
    return NextResponse.json(
      { erreur: "Envoi impossible pour le moment. Réessayez dans un instant." },
      { status: 500 }
    );
  }

  // Best-effort, ne doit jamais faire échouer la réponse au visiteur : voir
  // lib/emails/notifier-conseiller.ts.
  await notifierNouvelleDemandeConseiller(admin, creee.id, {
    objet,
    prenom,
    nom,
    email,
    telephone: telephoneNormalise,
    specialite,
  });

  return ok();
}
