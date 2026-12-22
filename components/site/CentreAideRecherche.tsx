"use client";

import { useMemo, useState } from "react";
import type { GroupeFaq } from "@/lib/faq-data";

/**
 * Cœur interactif de la page d'accueil du centre d'aide.
 *
 * Il rend le héros bleu (titre + grand champ de recherche, comme la maquette)
 * ET le bloc clair « Questions fréquentes » juste en dessous. Les deux vivent
 * dans le même composant pour que l'UNIQUE champ de recherche du héros pilote
 * directement la liste : pas de doublon de recherche. Les filtres par rubrique
 * complètent la recherche, exactement comme sur la page /faq.
 *
 * Tout le contenu vient de lib/faq-data : on n'affiche rien que le produit ne
 * sache faire.
 */

/** Replie les accents, passe en minuscules — base de comparaison. */
function aplatir(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function motsCles(requete: string): string[] {
  return aplatir(requete.trim()).split(/\s+/).filter(Boolean);
}

const VARIANTES: Record<string, string> = {
  a: "aàâä",
  c: "cç",
  e: "eéèêë",
  i: "iîï",
  o: "oôö",
  u: "uùûü",
  y: "yÿ",
};

function echapper(c: string): string {
  return c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function motifSurlignage(mots: string[]): RegExp | null {
  if (mots.length === 0) return null;
  const alternatives = mots
    .map((mot) =>
      [...mot].map((c) => (VARIANTES[c] ? `[${VARIANTES[c]}]` : echapper(c))).join(""),
    )
    .sort((a, b) => b.length - a.length);
  return new RegExp(`(${alternatives.join("|")})`, "gi");
}

function surligner(texte: string, motif: RegExp | null) {
  if (!motif) return texte;
  return texte.split(motif).map((morceau, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-[3px] bg-amber-200 px-0.5 text-ink">
        {morceau}
      </mark>
    ) : (
      morceau
    ),
  );
}

export default function CentreAideRecherche({ groupes }: { groupes: GroupeFaq[] }) {
  const [requete, setRequete] = useState("");
  const [rubriqueActive, setRubriqueActive] = useState<string | null>(null);
  const [ouverts, setOuverts] = useState<Set<string>>(() => new Set());

  const mots = useMemo(() => motsCles(requete), [requete]);
  const motif = useMemo(() => motifSurlignage(mots), [mots]);
  const enRecherche = mots.length > 0;

  const groupesFiltres = useMemo(() => {
    return groupes
      .filter((g) => !rubriqueActive || g.rubrique === rubriqueActive)
      .map((g) => ({
        rubrique: g.rubrique,
        questions: g.questions.filter((item) => {
          if (!enRecherche) return true;
          const index = aplatir(`${item.q} ${item.r}`);
          return mots.every((mot) => index.includes(mot));
        }),
      }))
      .filter((g) => g.questions.length > 0);
  }, [groupes, rubriqueActive, mots, enRecherche]);

  const total = useMemo(
    () => groupesFiltres.reduce((n, g) => n + g.questions.length, 0),
    [groupesFiltres],
  );

  const basculer = (cle: string, open: boolean) => {
    setOuverts((prec) => {
      const suivant = new Set(prec);
      if (open) suivant.add(cle);
      else suivant.delete(cle);
      return suivant;
    });
  };

  return (
    <>
      {/* ---------------- Héros bleu : titre + recherche ---------------- */}
      <section className="bg-[linear-gradient(160deg,var(--blue)_0%,var(--blue-deep)_100%)] px-4 pb-14 pt-6 text-white md:px-8 md:pb-20 md:pt-8">
        <div className="mx-auto max-w-[760px] text-center">
          <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.5px] md:text-[34px]">
            Comment pouvons-nous vous aider&nbsp;?
          </h1>
          <div className="relative mt-6">
            <span
              aria-hidden
              className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-[18px] text-muted"
            >
              🔎
            </span>
            <input
              type="search"
              inputMode="search"
              autoComplete="off"
              value={requete}
              onChange={(e) => setRequete(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setRequete("");
              }}
              placeholder="Rechercher sur le centre d’aide…"
              aria-label="Rechercher dans le centre d’aide"
              className="w-full rounded-2xl bg-white py-4 pl-14 pr-12 text-[15px] font-semibold text-ink shadow-[0_12px_30px_rgba(0,0,0,.18)] outline-none ring-2 ring-transparent transition-shadow focus:ring-white/60"
            />
            {requete && (
              <button
                type="button"
                onClick={() => setRequete("")}
                aria-label="Effacer la recherche"
                className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-[18px] font-bold text-muted transition-colors hover:bg-bg hover:text-ink"
              >
                ×
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ---------------- Bloc clair : Questions fréquentes ---------------- */}
      <section className="mx-auto -mt-6 max-w-[1180px] px-4 md:px-8">
        <div className="rounded-2xl border border-line bg-bg p-4 md:p-6">
          <h2 className="flex items-center gap-2.5 text-[20px] font-extrabold text-ink md:text-[24px]">
            <span aria-hidden className="text-[20px]">
              ⭐
            </span>
            Questions fréquentes
          </h2>

          {/* Filtres par rubrique */}
          <div
            className="mt-4 flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filtrer par thème"
          >
            <PuceFiltre actif={rubriqueActive === null} onClick={() => setRubriqueActive(null)}>
              Tout
            </PuceFiltre>
            {groupes.map((g) => (
              <PuceFiltre
                key={g.rubrique}
                actif={rubriqueActive === g.rubrique}
                onClick={() =>
                  setRubriqueActive((prec) => (prec === g.rubrique ? null : g.rubrique))
                }
              >
                {g.rubrique}
              </PuceFiltre>
            ))}
          </div>

          {/* Compteur */}
          {(enRecherche || rubriqueActive) && (
            <p className="mt-4 text-[12.5px] font-semibold text-muted" aria-live="polite">
              {total === 0 ? "Aucune réponse ne correspond" : `${total} réponse${total > 1 ? "s" : ""}`}
              {enRecherche && (
                <>
                  {" "}pour «&nbsp;<span className="text-ink">{requete.trim()}</span>&nbsp;»
                </>
              )}
            </p>
          )}

          {/* Résultats — grille de cartes dépliables, 2 colonnes sur grand écran */}
          {total === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-line bg-white p-8 text-center">
              <div className="text-[30px]" aria-hidden>
                🧐
              </div>
              <p className="mt-2 text-[14px] font-extrabold text-ink">
                Rien trouvé pour cette recherche
              </p>
              <p className="mx-auto mt-1 max-w-[380px] text-[13px] leading-relaxed text-muted">
                Essayez un autre mot-clé, ou écrivez-nous sur WhatsApp — le lien est en bas de
                page.
              </p>
              <button
                type="button"
                onClick={() => {
                  setRequete("");
                  setRubriqueActive(null);
                }}
                className="mt-4 rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[9px] text-[13px] font-bold text-blue transition-colors hover:bg-bg"
              >
                Réinitialiser la recherche
              </button>
            </div>
          ) : (
            <div className="mt-5">
              {groupesFiltres.map((groupe) => (
                <section key={groupe.rubrique}>
                  <h3 className="mb-2.5 mt-7 text-[12px] font-extrabold uppercase tracking-[0.1em] text-muted first:mt-0 md:text-[13px]">
                    {groupe.rubrique}
                  </h3>
                  {groupe.questions.map((item) => {
                    const cle = `${groupe.rubrique}::${item.q}`;
                    const estOuvert = enRecherche || ouverts.has(cle);
                    return (
                      <details
                        key={cle}
                        open={estOuvert}
                        onToggle={(e) => basculer(cle, (e.target as HTMLDetailsElement).open)}
                        className="group mb-2.5 overflow-hidden rounded-2xl border border-line bg-white transition-colors hover:border-teal-line"
                      >
                        <summary className="flex cursor-pointer list-none items-center gap-3 p-4 text-[14px] font-extrabold text-ink md:p-5 md:text-[15px]">
                          <span className="flex-1">{surligner(item.q, motif)}</span>
                          <span
                            aria-hidden
                            className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-teal-soft text-[15px] font-extrabold text-blue transition-transform group-open:rotate-45"
                          >
                            +
                          </span>
                        </summary>
                        <p className="border-t border-line px-4 py-3.5 text-[13px] leading-relaxed text-muted md:px-5 md:py-4 md:text-[14px]">
                          {surligner(item.r, motif)}
                        </p>
                      </details>
                    );
                  })}
                </section>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/** Puce de filtre — même grammaire visuelle que le reste du site. */
function PuceFiltre({
  actif,
  onClick,
  children,
}: {
  actif: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={
        "rounded-full px-3 py-1.5 text-[12.5px] font-bold transition-colors " +
        (actif
          ? "bg-teal text-white"
          : "border border-line bg-white text-muted hover:border-teal-line hover:text-blue")
      }
    >
      {children}
    </button>
  );
}
