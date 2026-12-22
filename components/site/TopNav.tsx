import Link from "next/link";
import BasculeMode from "@/components/site/BasculeMode";
import BoutonsCompteWeb from "@/components/site/BoutonsCompteWeb";
import ClocheNotifications from "@/components/site/ClocheNotifications";
import Logo from "@/components/site/Logo";

/**
 * Barre de navigation du site public — reproduit la .topnav de la maquette web
 * (hauteur 66px, fond blanc, liens gris, boutons à droite).
 * - `minimale` : logo + langue uniquement (écrans réservation / confirmation)
 * - `connecte` : bandeau posé au-dessus d'un espace connecté (patient, médecin,
 *   assistant, admin, établissement). Il ne paraît qu'à partir de `lg` — en
 *   tablette la barre latérale est déjà un bandeau haut, deux se superposeraient
 *   — et le bouton « Mon espace » est retiré (on y est déjà ; le logo ramène à
 *   l'accueil public).
 *
 * Le côté droit suit la session (voir BoutonsCompteWeb) : « Mon espace » pour
 * un compte connecté, « Se connecter / S'inscrire » sinon.
 */
export default function TopNav({
  minimale = false,
  connecte = false,
}: {
  /** Conservé pour compatibilité des pages publiques ; plus de lien à surligner
   *  depuis le retrait de « Trouver un médecin » du menu. */
  lienActif?: "trouver";
  minimale?: boolean;
  connecte?: boolean;
}) {
  return (
    <nav
      className={`sticky top-0 z-20 hidden h-[66px] items-center gap-[26px] border-b border-line bg-white px-4 md:px-[30px] ${
        connecte ? "lg:flex" : "md:flex"
      }`}
    >
      <Logo hauteur={46} priority className="flex min-h-11 items-center" />
      {!minimale && (
        // Six entrées : les trois éditoriales n'apparaissent qu'à partir de
        // lg, sinon la barre déborderait sur une tablette.
        <div className="mx-auto hidden items-center gap-[22px] md:flex">
          <Link
            href="/"
            className="ui-link py-3 text-[16px] font-semibold text-muted hover:text-blue"
          >
            Accueil
          </Link>
          <Link
            href="/a-propos"
            className="ui-link hidden py-3 text-[16px] font-semibold text-muted hover:text-blue lg:inline"
          >
            À propos
          </Link>
          <Link
            href="/conseils-sante"
            className="ui-link hidden py-3 text-[16px] font-semibold text-muted hover:text-blue lg:inline"
          >
            Conseils santé
          </Link>
          <Link
            href="/blog"
            className="ui-link hidden py-3 text-[16px] font-semibold text-muted hover:text-blue lg:inline"
          >
            Blog
          </Link>
          <Link
            href="/faq"
            className="ui-link hidden py-3 text-[16px] font-semibold text-muted hover:text-blue lg:inline"
          >
            FAQ
          </Link>
          <Link href="/#comment-ca-marche" className="ui-link py-3 text-[16px] font-semibold text-muted hover:text-blue">
            Comment ça marche
          </Link>
          <Link
            href="/urgences"
            className="ui-link rounded-full bg-pink-soft px-[14px] py-[7px] text-[14px] font-bold text-pink hover:opacity-80"
          >
            Urgences
          </Link>
          {/* Destination : l'inscription professionnelle. L'espace médecin
              n'a de sens que pour un compte déjà créé et validé. */}
          <Link
            href="/inscription/professionnel"
            className="ui-link rounded-full border border-line bg-white px-[14px] py-[7px] text-[14px] font-bold text-ink hover:bg-bg"
          >
            Vous êtes médecin ?
          </Link>
          <Link
            href="/centre-aide"
            className="ui-link hidden rounded-xl border border-line bg-white px-[14px] py-[7px] text-[14px] font-bold text-blue hover:bg-bg lg:inline-block"
          >
            Centre d’aide
          </Link>
        </div>
      )}
      <div className={`flex items-center gap-[14px] ${minimale ? "ml-auto" : ""}`}>
        {/* Ne s'affiche que pour un compte connecté (voir le composant). */}
        <ClocheNotifications />
        {/* Bascule clair/sombre — globale au site, discrète, à droite. */}
        <BasculeMode />
        <span className="hidden rounded-lg border border-line px-[10px] py-[6px] text-[12.5px] font-bold text-muted sm:inline">
          FR ⌄
        </span>
        {!minimale && !connecte && <BoutonsCompteWeb />}
      </div>
    </nav>
  );
}
