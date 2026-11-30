import Link from "next/link";

/*
 * Carte d'appel « Vous êtes un professionnel de santé ? » de l'accueil.
 *
 * Reprise de la bannière Doctolib pour les soignants, adaptée à la charte
 * Docteur224 : fond bleu profond repris du héros (famille visuelle), accents
 * teal, bouton d'action teal. Le fond reste sombre dans les deux thèmes — c'est
 * une carte de marque, pas une surface pilotée par data-theme — donc le texte
 * blanc et les accents restent lisibles en clair comme en sombre.
 *
 * L'image reprend la FORME de la maquette de référence : panneau à coins
 * arrondis sur un dégradé teal, traversé en bas par un trait incurvé (le
 * « swoosh »). Voir <CadreImage>.
 *
 * Deux mises en page selon `variante`, calées sur le reste de l'accueil :
 *   - mobile : carte verticale centrée (image, titre, accroche, bouton) ;
 *   - web    : carte horizontale (image à gauche, arguments à droite).
 *
 * « En savoir plus » mène à /info-docteur224, la page dédiée aux soignants.
 */

/** Arguments affichés en liste sur la version web. */
const ARGUMENTS = [
  "Gérez votre agenda en ligne et réduisez les rendez-vous manqués",
  "Offrez la réservation 24h/24 et les rappels par SMS à vos patients",
  "Déléguez à vos assistant(e)s avec des permissions précises",
  "Rejoignez les professionnels de santé déjà présents en Guinée",
];

/* Flèche teal des puces — SVG en ligne (et non emoji) : rendu identique partout
   et couleur pilotée par la charte, comme sur la page « À propos ». */
function Fleche() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 h-[18px] w-[18px] flex-none text-teal"
      aria-hidden
    >
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

/*
 * Cadre de l'image, à la forme de la maquette : la photo occupe un panneau à
 * coins arrondis posé sur un dégradé teal, et un trait incurvé lumineux balaie
 * le bas du cadre. Le trait garde la même épaisseur à toutes les tailles
 * (vectorEffect="non-scaling-stroke"), malgré l'étirement du viewBox.
 */
function CadreImage({ className = "" }: { className?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded-[26px] bg-[linear-gradient(135deg,#2e9cca_0%,#15506b_100%)] p-[6px] shadow-[0_22px_50px_-24px_rgba(0,0,0,0.7)] ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/apropos/soignants-duo.png"
        alt="Un médecin et une infirmière consultent un ordinateur portable ensemble"
        className="aspect-[4/3] w-full rounded-[20px] object-cover object-[center_22%]"
        width={1535}
        height={1024}
        loading="lazy"
      />
      {/* Trait incurvé (swoosh) par-dessus le bas de l'image. */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 300 200"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden
      >
        <path
          d="M -6 156 C 74 192 168 120 306 70"
          stroke="#cfe06a"
          strokeWidth={3.5}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          opacity={0.9}
        />
      </svg>
    </div>
  );
}

export default function CarteSoignant({
  variante,
}: {
  variante: "web" | "mobile";
}) {
  const bouton = (
    <Link
      href="/info-docteur224"
      className="inline-flex items-center justify-center gap-2 rounded-[13px] bg-teal px-6 py-3 text-[14.5px] font-bold text-white transition-colors hover:bg-[var(--teal-hover)]"
    >
      En savoir plus <span aria-hidden>→</span>
    </Link>
  );

  if (variante === "mobile") {
    return (
      <section className="relative my-5 overflow-hidden rounded-[22px] bg-[linear-gradient(155deg,var(--blue)_0%,var(--blue-deep)_100%)] px-6 py-8 text-center text-white">
        {/* Cercle décoratif teal, derrière l'image. */}
        <span
          aria-hidden
          className="pointer-events-none absolute -left-10 -top-10 block h-44 w-44 rounded-full bg-[rgba(46,156,202,.28)] blur-[2px]"
        />
        <CadreImage className="relative mx-auto mb-6 w-full max-w-[280px]" />
        <h2 className="relative text-[22px] font-extrabold leading-tight tracking-[-0.4px]">
          Vous êtes un professionnel de santé ?
        </h2>
        <p className="relative mx-auto mt-3 max-w-[280px] text-[14px] leading-relaxed opacity-90">
          Simplifiez votre quotidien avec Docteur224 pour les soignants.
        </p>
        <div className="relative mt-6">{bouton}</div>
      </section>
    );
  }

  return (
    <section className="relative overflow-hidden rounded-[24px] bg-[linear-gradient(150deg,var(--blue)_0%,var(--blue-deep)_100%)] px-10 py-9 text-white">
      {/* Cercle décoratif teal, côté image. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -left-16 -top-16 block h-60 w-60 rounded-full bg-[rgba(46,156,202,.22)]"
      />
      <div className="relative grid items-center gap-9 md:grid-cols-[minmax(0,340px)_1fr]">
        <CadreImage />
        <div>
          <h2 className="text-[26px] font-extrabold leading-tight tracking-[-0.5px]">
            Vous êtes un professionnel de santé ?
          </h2>
          <p className="mt-2.5 text-[15px] font-semibold opacity-90">
            Découvrez Docteur224 pour les soignants et simplifiez votre quotidien
          </p>
          <ul className="mt-5 space-y-2.5">
            {ARGUMENTS.map((arg) => (
              <li key={arg} className="flex items-start gap-3 text-[14.5px] leading-snug">
                <Fleche />
                <span>{arg}</span>
              </li>
            ))}
          </ul>
          <div className="mt-7">{bouton}</div>
        </div>
      </div>
    </section>
  );
}
