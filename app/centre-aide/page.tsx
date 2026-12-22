import type { Metadata } from "next";
import Link from "next/link";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import TabBarMobile from "@/components/mobile/TabBarMobile";
import TopNav from "@/components/site/TopNav";
import { CentreAideFooter } from "@/components/site/CentreAideChrome";
import CentreAideRecherche from "@/components/site/CentreAideRecherche";
import { GROUPES_FAQ } from "@/lib/faq-data";

export const metadata: Metadata = {
  title: "Centre d’aide | Docteur 224",
  description:
    "Trouvez une réponse : prendre, modifier ou annuler un rendez-vous, gérer votre compte, inscrire votre cabinet. Recherche, questions fréquentes et contact.",
};

/** Balisage FAQPage — les réponses peuvent s'afficher dans les moteurs. */
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: GROUPES_FAQ.flatMap((groupe) =>
    groupe.questions.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.r },
    })),
  ),
};

export default function CentreAide() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Navigation principale du site : TopNav en web, en-tête + tabbar en mobile */}
      <TopNav />
      <EnTeteMobile retour="/" titre="Centre d’aide" />

      <div className="with-tabbar flex-1">
        {/* Héros bleu (titre + recherche) + bloc « Questions fréquentes » */}
        <CentreAideRecherche groupes={GROUPES_FAQ} />

        {/* ---------------- Toutes les catégories ---------------- */}
        <section className="mx-auto mt-10 max-w-[1180px] px-4 md:px-8">
        <h2 className="text-[20px] font-extrabold text-ink md:text-[24px]">
          Toutes les catégories
        </h2>
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <CarteCategorie
            href="/centre-aide/patient"
            emoji="🧑‍⚕️"
            etiquette="Je suis patient"
            couleur="bg-teal"
            texte="Compte patient, prise de rendez-vous, modification et annulation, proches, avis et messages."
          />
          <CarteCategorie
            href="/centre-aide/professionnel"
            emoji="👨‍⚕️"
            etiquette="Je suis professionnel de santé"
            couleur="bg-blue-deep"
            texte="Compte professionnel, inscription, agenda et assistant(e)s, établissement, avis et messages."
          />
        </div>
        </section>

        <CentreAideFooter />
      </div>

      <TabBarMobile role="public" />
    </div>
  );
}

/** Carte d'une catégorie — reprend la mise en page de la maquette. */
function CarteCategorie({
  href,
  emoji,
  etiquette,
  couleur,
  texte,
}: {
  href: string;
  emoji: string;
  etiquette: string;
  couleur: string;
  texte: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-start gap-4 rounded-2xl border border-line bg-white p-5 transition-colors hover:border-teal-line hover:bg-bg md:p-6"
    >
      <span
        aria-hidden
        className="grid h-14 w-14 flex-none place-items-center rounded-2xl bg-teal-soft text-[26px]"
      >
        {emoji}
      </span>
      <div className="min-w-0">
        <span
          className={`inline-block rounded-lg px-3 py-1.5 text-[14px] font-bold text-white ${couleur}`}
        >
          {etiquette}
        </span>
        <p className="mt-2.5 text-[13.5px] leading-relaxed text-muted">{texte}</p>
      </div>
    </Link>
  );
}
