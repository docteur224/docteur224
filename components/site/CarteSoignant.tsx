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
 * L'image reprend la FORME de la maquette de référence : la photo est
 * détourée en forme organique (blob), avec un blob bleu décoratif derrière,
 * en haut à gauche. Voir <CadreImage>.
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
 * Cadre de l'image, à la forme de la maquette : la photo est détourée en forme
 * organique (blob) par un border-radius à huit valeurs, et un blob bleu plus
 * petit la décore en haut à gauche. Les deux formes vivent dans un carré, donc
 * le cadre reste responsive et sûr dans les deux thèmes.
 */
const BLOB_PHOTO = "42% 58% 65% 35% / 50% 42% 58% 50%";
const BLOB_BLEU = "60% 40% 42% 58% / 56% 44% 56% 44%";

function CadreImage({ className = "" }: { className?: string }) {
  return (
    <div className={`relative mx-auto aspect-square w-full ${className}`}>
      {/* Blob bleu décoratif, derrière la photo, en haut à gauche. */}
      <span
        aria-hidden
        className="absolute left-0 top-0 block h-[58%] w-[58%] bg-[#2673c4]"
        style={{ borderRadius: BLOB_BLEU }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/apropos/soignants-duo.png"
        alt="Un médecin et une infirmière consultent un ordinateur portable ensemble"
        className="absolute bottom-0 right-0 h-[84%] w-[84%] object-cover shadow-[0_22px_50px_-24px_rgba(0,0,0,0.7)]"
        style={{ borderRadius: BLOB_PHOTO, objectPosition: "center 22%" }}
        width={1535}
        height={1024}
        loading="lazy"
      />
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
        <CadreImage className="mb-6 max-w-[260px]" />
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
      <div className="relative grid items-center gap-10 md:grid-cols-[minmax(0,360px)_1fr]">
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
