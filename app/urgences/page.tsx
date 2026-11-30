import type { Metadata } from "next";
import Link from "next/link";
import PageContenu, { Section, AppelAction } from "@/components/site/PageContenu";

export const metadata: Metadata = {
  title: "Urgences | Docteur 224",
  description:
    "Docteur224 ne remplace pas les secours. En cas d'urgence vitale, rendez-vous immédiatement au service des urgences le plus proche.",
};

const SIGNES = [
  {
    titre: "Douleur à la poitrine",
    texte: "Surtout si elle serre, irradie vers le bras ou la mâchoire, ou s’accompagne d’essoufflement.",
  },
  {
    titre: "Difficulté à respirer",
    texte: "Essoufflement marqué, au repos ou qui s’aggrave rapidement.",
  },
  {
    titre: "Perte de connaissance",
    texte: "Même brève, surtout si la personne ne reprend pas conscience normalement.",
  },
  {
    titre: "Signes d’AVC",
    texte: "Visage affaissé d’un côté, bras qui ne se lève plus, difficulté à parler ou à comprendre.",
  },
  {
    titre: "Saignement important",
    texte: "Qui ne s’arrête pas après quelques minutes de pression.",
  },
  {
    titre: "Traumatisme grave",
    texte: "Chute importante, accident de la route, brûlure étendue.",
  },
];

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

      <Section titre="Quand se rendre aux urgences sans attendre" icone="⚠️">
        <p className="mb-3 text-[13px] text-muted md:text-[14px]">
          Ces signes imposent un passage immédiat aux urgences, pas une prise de rendez-vous :
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {SIGNES.map(({ titre, texte }) => (
            <div key={titre} className="rounded-xl border border-line bg-bg p-4">
              <b className="block text-[13.5px] text-ink md:text-[14.5px]">{titre}</b>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted md:text-[13.5px]">
                {texte}
              </p>
            </div>
          ))}
        </div>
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
        <div className="w-full rounded-xl border-l-4 border-green bg-green-soft p-4">
          <b className="block text-[13.5px] font-extrabold text-ink md:text-[14.5px]">
            Assistance Docteur224
          </b>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted md:text-[13.5px]">
            Pour un problème de réservation uniquement — ce n’est pas une ligne médicale :{" "}
            <a href="tel:+224620921706" className="font-bold text-blue underline">
              +224 620 92 17 06
            </a>
          </p>
        </div>
      </AppelAction>
    </PageContenu>
  );
}
