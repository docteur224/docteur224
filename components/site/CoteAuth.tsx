import Logo from "@/components/site/Logo";

/**
 * Panneau latéral bleu des écrans d'authentification (connexion + inscriptions).
 *
 * Fond bleu de la marque, enrichi d'une mise en scène « premium » : halos
 * colorés, trame de points discrète et orbe flou, sans jamais changer la
 * couleur de base. Logo, accroche, points forts en lignes séparées par des
 * filets, et statistiques dans un bandeau givré. Masqué sur mobile, où seul le
 * formulaire s'affiche.
 */
export default function CoteAuth({
  titre,
  texte,
  points,
  stats,
  kicker,
  hautAligne = false,
}: {
  titre: React.ReactNode;
  texte: string;
  points: { icone: string; texte: string }[];
  stats?: { valeur: string; label: string }[];
  /** Petite étiquette d'en-tête (ex. « Espace professionnel »). */
  kicker?: string;
  /** Aligne le contenu vers le haut (marge supérieure réduite) au lieu de le centrer. */
  hautAligne?: boolean;
}) {
  return (
    <div
      className={
        "relative hidden overflow-hidden bg-[linear-gradient(155deg,var(--blue),var(--blue-deep))] px-[52px] text-white lg:flex lg:flex-col lg:items-center " +
        (hautAligne ? "pb-[56px] pt-[140px] lg:justify-start" : "py-[60px] lg:justify-center")
      }
    >
      {/* ---- Mise en scène du fond (purement décorative) ---- */}
      {/* Halo turquoise en haut, halo ambré en bas : de la profondeur sans
          toucher à la couleur de base. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(560px circle at 12% 8%, rgba(46,156,202,0.30), transparent 58%)," +
            "radial-gradient(460px circle at 92% 94%, rgba(199,123,39,0.14), transparent 55%)",
        }}
      />
      {/* Trame de points très légère, estompée vers les bords. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
          WebkitMaskImage:
            "radial-gradient(130% 100% at 20% 0%, #000 35%, transparent 80%)",
          maskImage:
            "radial-gradient(130% 100% at 20% 0%, #000 35%, transparent 80%)",
        }}
      />
      {/* Cercle net en bas à droite (bord franc, comme la maquette). */}
      <span
        aria-hidden
        className="pointer-events-none absolute -bottom-[110px] -right-[100px] h-[300px] w-[300px] rounded-full bg-[rgba(46,156,202,0.2)]"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute -top-[140px] -left-[120px] h-[300px] w-[300px] rounded-full border border-white/[0.06]"
      />
      {/* Filet lumineux sur le bord supérieur. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.25),transparent)]"
      />

      {/* ---- Contenu ---- */}
      <div className="relative w-fit max-w-full text-center">
        {kicker && (
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/85 backdrop-blur-sm">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--teal)] shadow-[0_0_8px_2px_rgba(46,156,202,0.6)]" />
            {kicker}
          </span>
        )}

        {/* Logotype compact, inversé en blanc pour rester lisible sur le fond. */}
        <Logo variante="compact" hauteur={70} surFonce lien={null} className="mx-auto mb-7 block w-fit" />

        <h2 className="whitespace-nowrap text-[clamp(20px,2.4vw,31px)] font-extrabold leading-[1.12] tracking-[-0.8px] [text-shadow:0_1px_24px_rgba(0,0,0,0.18)]">
          {titre}
        </h2>
        <p className="mx-auto mt-[16px] max-w-[344px] text-[14.5px] leading-relaxed text-white/80">
          {texte}
        </p>

        {/* Points forts : lignes séparées par un filet, pastille givrée. */}
        <div className="mx-auto mt-[30px] w-fit divide-y divide-white/[0.08] border-y border-white/[0.08] text-left">
          {points.map((point) => (
            <div
              key={point.texte}
              className="group flex items-center gap-[14px] py-[13px]"
            >
              <span
                aria-hidden
                className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-white/[0.08] text-[16px] ring-1 ring-inset ring-white/15 transition-colors duration-200 group-hover:bg-white/[0.14] group-hover:ring-white/25"
              >
                {point.icone}
              </span>
              <span className="text-[13.5px] font-medium leading-snug text-white/90">
                {point.texte}
              </span>
            </div>
          ))}
        </div>

        {/* Statistiques : bandeau givré, cellules séparées par un filet. */}
        {stats && (
          <div
            className="mt-[28px] grid divide-x divide-white/[0.1] overflow-hidden rounded-2xl border border-white/[0.1] bg-white/[0.05] backdrop-blur-sm"
            style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}
          >
            {stats.map((stat) => (
              <div key={stat.label} className="px-4 py-[18px] first:pl-5 last:pr-5">
                <b className="block text-[20px] font-extrabold leading-none tracking-[-0.3px] tabular-nums">
                  {stat.valeur}
                </b>
                <small className="mt-1.5 block text-[10.5px] font-semibold uppercase tracking-[0.07em] text-white/60">
                  {stat.label}
                </small>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
