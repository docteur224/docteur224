import type { Metadata } from "next";
import Link from "next/link";
import PageContenu, { Section, AppelAction } from "@/components/site/PageContenu";
import FormulaireConseiller from "@/components/site/FormulaireConseiller";
import { chargerSpecialites } from "@/lib/donnees";

export const metadata: Metadata = {
  title: "Docteur224 pour les soignants | Docteur 224",
  description:
    "Médecins, cliniques, hôpitaux et cabinets : agenda en ligne, réservation 24h/24 pour vos patients, rappels par SMS, délégation à vos assistant(e)s et statistiques de fréquentation.",
};

/** Le référentiel des spécialités alimente la liste du formulaire conseiller. */
export const revalidate = 300;

/*
 * Page « Docteur224 pour les soignants » — destination du bouton « En savoir
 * plus » de la carte d'accueil (components/site/CarteSoignant).
 *
 * Première version volontairement sobre : elle présente l'intérêt pour un
 * professionnel de santé, renvoie à l'inscription, et propose d'échanger avec
 * un conseiller. Le contenu sera enrichi dans un second temps.
 *
 * Règle maison (cf. page « À propos ») : aucun chiffre inventé — chaque
 * argument correspond à une fonctionnalité réellement présente.
 */
export default async function InfoDocteur224() {
  const specialites = (await chargerSpecialites()).map((s) => s.nom);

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

      {/* ===================== ÉCHANGEZ AVEC UN CONSEILLER =====================
          Panneau foncé (argument) à gauche, carte de formulaire blanche qui
          « flotte » à droite — repris de la maquette. Sur mobile, l'argument
          passe au-dessus et le formulaire en dessous. */}
      <section
        id="conseiller"
        className="relative mt-8 scroll-mt-20 overflow-hidden rounded-[24px] bg-[linear-gradient(155deg,var(--blue)_0%,var(--blue-deep)_100%)] p-6 text-white md:mt-12 md:p-10"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute -right-20 -top-20 block h-60 w-60 rounded-full bg-[rgba(46,156,202,.18)]"
        />
        <div className="relative grid items-center gap-7 md:grid-cols-2 md:gap-10">
          <div>
            <h2 className="text-[24px] font-extrabold leading-tight tracking-[-0.6px] md:text-[30px]">
              La plateforme qui simplifie le quotidien des soignants en Guinée
            </h2>
            <p className="mt-4 max-w-[440px] text-[15px] font-semibold opacity-90">
              Bien plus qu’un agenda : une seule interface pour vos rendez-vous, vos patients et
              votre équipe.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                "Mise en ligne de votre fiche après vérification de votre dossier",
                "Accompagnement et support en français",
                "La réservation reste gratuite pour vos patients",
              ].map((point) => (
                <li key={point} className="flex items-start gap-3 text-[14px] leading-snug">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="mt-0.5 h-[18px] w-[18px] flex-none text-[var(--teal)]"
                    aria-hidden
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          <FormulaireConseiller specialites={specialites} />
        </div>
      </section>
    </PageContenu>
  );
}
