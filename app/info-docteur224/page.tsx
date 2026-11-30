import type { Metadata } from "next";
import Link from "next/link";
import PageContenu, { Section, AppelAction } from "@/components/site/PageContenu";

export const metadata: Metadata = {
  title: "Docteur224 pour les soignants | Docteur 224",
  description:
    "Médecins, cliniques, hôpitaux et cabinets : agenda en ligne, réservation 24h/24 pour vos patients, rappels par SMS, délégation à vos assistant(e)s et statistiques de fréquentation.",
};

/*
 * Page « Docteur224 pour les soignants » — destination du bouton « En savoir
 * plus » de la carte d'accueil (components/site/CarteSoignant).
 *
 * Première version volontairement sobre : elle présente l'intérêt pour un
 * professionnel de santé et renvoie à l'inscription. Le contenu sera enrichi
 * dans un second temps (c'est la page qu'on retravaillera ensuite).
 *
 * Règle maison (cf. page « À propos ») : aucun chiffre inventé — chaque
 * argument correspond à une fonctionnalité réellement présente.
 */
export default function InfoDocteur224() {
  return (
    <PageContenu
      titre="Docteur224 pour les soignants"
      emoji="🩺"
      large
      chapeau="Médecins, cliniques, hôpitaux et cabinets : donnez à vos patients la réservation en ligne et reprenez la main sur votre agenda."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Section titre="Un agenda en ligne, tenu par vous" icone="🗓️">
          Horaires types, exceptions et absences : vos disponibilités réelles
          s’affichent aux patients, et un créneau réservé disparaît aussitôt.
        </Section>
        <Section titre="Moins de rendez-vous manqués" icone="🔔">
          Confirmations et rappels automatiques par SMS et par e-mail, suivi des
          présences et aide à la décision contre les absences répétées.
        </Section>
        <Section titre="Une équipe, des permissions précises" icone="👥">
          Déléguez à vos assistant(e)s ce que vous choisissez — voir l’agenda,
          confirmer, reprogrammer, créer un rendez-vous — sans accès aux finances.
        </Section>
        <Section titre="Une fiche publique et des statistiques" icone="📊">
          Votre profil est vérifié par notre équipe avant mise en ligne, et vous
          suivez votre fréquentation depuis votre espace.
        </Section>
      </div>

      <AppelAction
        titre="Prêt à rejoindre Docteur224 ?"
        texte="Créez votre compte professionnel : notre équipe vérifie votre dossier avant la mise en ligne de votre fiche."
      >
        <Link
          href="/inscription/professionnel"
          className="pointer-coarse:py-3 rounded-[11px] bg-teal px-[18px] py-[11px] text-[13.5px] font-bold text-white transition-colors hover:bg-[var(--teal-hover)]"
        >
          Inscrire mon cabinet
        </Link>
        <Link
          href="/a-propos"
          className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
        >
          En savoir plus sur Docteur224
        </Link>
      </AppelAction>
    </PageContenu>
  );
}
