import type { Metadata } from "next";
import Link from "next/link";
import PageContenu, { Section, AppelAction } from "@/components/site/PageContenu";

export const metadata: Metadata = {
  title: "Urgences | Docteur 224",
  description:
    "Docteur224 ne remplace pas les secours. En cas d'urgence vitale, rendez-vous immédiatement au service des urgences le plus proche.",
};

/*
 * Page « Urgences » — accessible depuis le menu public (web et mobile).
 *
 * Règle maison (cf. page « À propos ») : aucun chiffre inventé. La Guinée
 * n'a pas de numéro d'urgence national unique et vérifié à l'échelle du
 * pays : plutôt que d'en afficher un qui pourrait être faux ou hors
 * service, cette page oriente vers le service des urgences le plus proche,
 * comme le fait la plateforme de référence dont elle s'inspire.
 */
export default function Urgences() {
  return (
    <PageContenu
      titre="Urgences"
      emoji="🚑"
      large
      chapeau="Docteur224 est un service de prise de rendez-vous : il ne remplace ni un appel aux secours, ni un passage aux urgences."
    >
      <div className="mb-3 rounded-2xl border border-pink bg-pink-soft p-[18px] md:mb-4 md:p-6">
        <b className="block text-[15px] font-extrabold text-pink md:text-[17px]">
          Si la vie est en danger, n’attendez pas
        </b>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink md:text-[14px]">
          Rendez-vous sans délai au service des urgences de l’hôpital ou de la clinique le plus
          proche, ou faites-vous y conduire. En l’absence de numéro d’urgence national fiable en
          Guinée, le standard de votre centre de santé habituel ou l’accueil des urgences restent
          les recours les plus sûrs.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Section titre="Quand se rendre aux urgences sans attendre" icone="⚠️">
          <ul className="space-y-2">
            <li>
              <b className="text-ink">Douleur à la poitrine</b> — surtout si elle serre, irradie
              vers le bras ou la mâchoire, ou s’accompagne d’essoufflement.
            </li>
            <li>
              <b className="text-ink">Difficulté à respirer</b> — essoufflement marqué, au repos
              ou qui s’aggrave rapidement.
            </li>
            <li>
              <b className="text-ink">Perte de connaissance</b> — même brève, surtout si la
              personne ne reprend pas conscience normalement.
            </li>
            <li>
              <b className="text-ink">Signes d’AVC</b> — visage affaissé d’un côté, bras qui ne se
              lève plus, difficulté à parler ou à comprendre.
            </li>
            <li>
              <b className="text-ink">Saignement important</b> — qui ne s’arrête pas après
              quelques minutes de pression.
            </li>
            <li>
              <b className="text-ink">Traumatisme grave</b> — chute importante, accident de la
              route, brûlure étendue.
            </li>
          </ul>
        </Section>

        <Section titre="En attendant d’être pris en charge" icone="🩹">
          <ol className="list-decimal space-y-2 pl-4">
            <li>Restez auprès de la personne et gardez votre calme.</li>
            <li>
              Ne la déplacez pas si vous soupçonnez une fracture ou une blessure à la colonne.
            </li>
            <li>
              Si elle est inconsciente mais respire, placez-la en position latérale de sécurité.
            </li>
            <li>Ne lui donnez ni à boire, ni à manger, ni aucun médicament.</li>
            <li>
              Rassemblez ce qui pourra être utile sur place : âge, traitements en cours,
              allergies connues.
            </li>
          </ol>
          <p className="mt-3 text-[12.5px] italic text-muted">
            Ces repères sont des conseils généraux, pas un avis médical. Une fois sur place, suivez
            les instructions du personnel soignant.
          </p>
        </Section>
      </div>

      <AppelAction
        titre="Ce n’est pas une urgence vitale ?"
        texte="Pour un symptôme qui peut attendre un rendez-vous, retrouvez un médecin disponible rapidement plutôt que d’encombrer les urgences."
      >
        <Link
          href="/resultats"
          className="pointer-coarse:py-3 rounded-[11px] bg-teal px-[18px] py-[11px] text-[13.5px] font-bold text-white transition-colors hover:bg-[var(--teal-hover)]"
        >
          Voir les médecins disponibles
        </Link>
        <Link
          href="/faq"
          className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
        >
          Consulter la FAQ
        </Link>
      </AppelAction>
    </PageContenu>
  );
}
