import Link from "next/link";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import TabBarMobile from "@/components/mobile/TabBarMobile";
import TopNav from "@/components/site/TopNav";
import { CentreAideFooter } from "@/components/site/CentreAideChrome";
import FaqInteractive from "@/components/site/FaqInteractive";
import type { GroupeFaq } from "@/lib/faq-data";

/**
 * Gabarit d'une page de catégorie du centre d'aide
 * (« Je suis patient » / « Je suis professionnel de santé »).
 *
 * Même habillage que l'accueil du centre d'aide, un lien « Retour », un titre,
 * puis les questions de la catégorie — avec recherche et filtres, repris du
 * composant éprouvé de la page /faq. On ne liste que de vraies questions, dont
 * la réponse décrit une fonctionnalité réelle.
 */
export default function CentreAideCategorie({
  titre,
  description,
  groupes,
}: {
  titre: string;
  description: string;
  groupes: GroupeFaq[];
}) {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <TopNav />
      <EnTeteMobile retour="/centre-aide" titre={titre} />

      <main className="with-tabbar mx-auto w-full max-w-[900px] flex-1 px-4 py-8 md:px-8 md:py-10">
        <Link
          href="/centre-aide"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-muted transition-colors hover:text-blue"
        >
          <span aria-hidden>←</span> Retour au centre d’aide
        </Link>

        <h1 className="mt-4 text-[26px] font-extrabold leading-tight tracking-[-0.5px] text-ink md:text-[32px]">
          {titre}
        </h1>
        <p className="mt-2 max-w-[640px] text-[14px] leading-relaxed text-muted md:text-[15px]">
          {description}
        </p>

        <div className="mt-7">
          <FaqInteractive groupes={groupes} />
        </div>
      </main>

      <CentreAideFooter />
      <TabBarMobile role="public" />
    </div>
  );
}
