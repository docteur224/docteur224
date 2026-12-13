"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import Icone from "@/components/site/Icone";
import { calculerAge, capitaliser, formatDateCourte } from "@/lib/dates";
import { usePatientsDuJour, type PatientDuJour } from "@/lib/pro";

/*
 * Panneau « Patients du jour » de la fiche patient (ordinateur, ≥ lg).
 *
 * Il se glisse entre le menu principal et la fiche : la file de la journée
 * reste sous la main, et passer d'un patient au suivant ne quitte pas la
 * page. Deux états :
 *  - rétracté (défaut) : un rail de 72 px, avatars seuls ;
 *  - déployé : 288 px, initiales, NOM Prénom, naissance et heure du RDV.
 *
 * L'état est une préférence de l'appareil (localStorage) et non de la page :
 * il survit au passage d'un patient à l'autre comme au rechargement.
 *
 * Mise en page stable pendant l'animation : l'avatar garde la même marge à
 * gauche dans les deux états (centré dans le rail de 72 px), seul le texte
 * apparaît à sa droite. Rien ne « saute » quand la largeur transite.
 */

const CLE_STOCKAGE = "docteur224.panneau-jour";
const EVENEMENT = "docteur224:panneau-jour";
type Etat = "deploye" | "retracte";

function lireEtat(): Etat {
  try {
    return localStorage.getItem(CLE_STOCKAGE) === "deploye" ? "deploye" : "retracte";
  } catch {
    return "retracte";
  }
}

function sAbonner(rappel: () => void): () => void {
  window.addEventListener("storage", rappel);
  window.addEventListener(EVENEMENT, rappel);
  return () => {
    window.removeEventListener("storage", rappel);
    window.removeEventListener(EVENEMENT, rappel);
  };
}

function basculer(): void {
  try {
    localStorage.setItem(CLE_STOCKAGE, lireEtat() === "deploye" ? "retracte" : "deploye");
  } catch {
    /* stockage indisponible : rien à retenir */
  }
  window.dispatchEvent(new Event(EVENEMENT));
}

const initiales = (p: PatientDuJour) =>
  `${p.prenom.trim().charAt(0)}${p.nom.trim().charAt(0)}`.toUpperCase() || "?";

const naissance = (iso: string | null) =>
  iso ? `${formatDateCourte(iso)} · ${calculerAge(iso)} ans` : "Naissance non renseignée";

const DATE_DU_JOUR = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

export default function PanneauPatientsDuJour({
  medecinId,
  cleActive,
  onChoisir,
  rdvActif,
}: {
  medecinId: string | undefined;
  /** Dossier affiché : sa ligne est mise en évidence. */
  cleActive: string;
  onChoisir: (cle: string) => void;
  /** Rendez-vous ouvert (depuis une carte) : pour un patient à plusieurs RDV,
   *  sa ligne montre CE rendez-vous plutôt que le premier de la journée. */
  rdvActif?: string;
}) {
  const { patients, chargement } = usePatientsDuJour(medecinId, rdvActif);
  const etat = useSyncExternalStore(sAbonner, lireEtat, () => "retracte" as Etat);
  const deploye = etat === "deploye";

  /* La transition de largeur n'est armée qu'après le premier affichage :
     un panneau mémorisé « déployé » ne doit pas s'ouvrir sous les yeux à
     chaque chargement de page. */
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => ref.current?.setAttribute("data-anime", ""));
    return () => cancelAnimationFrame(id);
  }, []);

  const dateJour = capitaliser(DATE_DU_JOUR.format(new Date()));
  const fondu = `transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
    deploye ? "translate-x-0 opacity-100 delay-75" : "pointer-events-none -translate-x-1 opacity-0"
  }`;

  return (
    <aside
      ref={ref}
      aria-label="Patients du jour"
      data-panneau-jour={etat}
      className={`sticky top-0 hidden shrink-0 flex-col overflow-hidden border-r border-line bg-white lg:flex data-[anime]:transition-[width] data-[anime]:duration-300 data-[anime]:ease-[cubic-bezier(.22,.8,.24,1)] motion-reduce:transition-none ${
        deploye ? "w-[288px]" : "w-[72px]"
      }`}
      style={{ height: "calc(100vh / var(--zoom-page, 1))" }}
    >
      {/* ---- En-tête : bascule + titre ---- */}
      <div className="flex h-[64px] shrink-0 items-center gap-2 border-b border-line px-[16px]">
        <button
          type="button"
          onClick={basculer}
          aria-expanded={deploye}
          aria-controls="liste-patients-jour"
          aria-label={deploye ? "Rétracter la liste des patients du jour" : "Déployer la liste des patients du jour"}
          title={deploye ? "Rétracter" : "Patients du jour"}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] text-teal transition-colors hover:bg-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
        >
          <span
            aria-hidden
            className={`flex transition-transform duration-300 motion-reduce:transition-none ${deploye ? "rotate-180" : ""}`}
          >
            <Icone nom="chevron-droite" taille={14} epaisseur={2.4} />
            <span className="-ml-[7px] flex">
              <Icone nom="chevron-droite" taille={14} epaisseur={2.4} />
            </span>
          </span>
        </button>
        <div className={`min-w-0 flex-1 whitespace-nowrap ${fondu}`} aria-hidden={!deploye}>
          <p className="text-[13.5px] font-extrabold leading-tight text-ink">Patients du jour</p>
          <p className="truncate text-[11.5px] font-semibold text-muted">{dateJour}</p>
        </div>
        {!chargement && patients.length > 0 && (
          <span
            className={`shrink-0 rounded-full bg-teal-soft px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-teal ${fondu}`}
            aria-hidden={!deploye}
          >
            {patients.length}
          </span>
        )}
      </div>

      {/* ---- Liste ---- */}
      <ol
        id="liste-patients-jour"
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-2 [scrollbar-width:thin]"
      >
        {chargement ? (
          Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="flex h-[60px] items-center gap-3 px-[16px]" aria-hidden>
              <span className="ui-skeleton h-10 w-10 shrink-0 animate-pulse rounded-full bg-bg" />
              <span className={`grid flex-1 gap-1.5 ${fondu}`}>
                <span className="ui-skeleton h-3 w-32 animate-pulse rounded bg-bg" />
                <span className="ui-skeleton h-2.5 w-20 animate-pulse rounded bg-bg" />
              </span>
            </li>
          ))
        ) : patients.length === 0 ? (
          <li className="flex items-start gap-3 px-[16px] py-3">
            <span
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-bg text-muted"
              title={deploye ? undefined : "Aucun rendez-vous aujourd’hui"}
            >
              <Icone nom="calendrier" taille={16} />
            </span>
            <span className={`min-w-0 pt-0.5 text-[12px] leading-snug text-muted ${fondu}`}>
              <span className="block font-bold text-ink">Journée libre</span>
              Aucun rendez-vous aujourd’hui.
            </span>
          </li>
        ) : (
          patients.map((p) => {
            const actif = p.cle === cleActive;
            const nomComplet = `${p.prenom} ${p.nom}`.trim();
            return (
              <li key={p.cle} className="relative px-2">
                <button
                  type="button"
                  onClick={() => onChoisir(p.cle)}
                  aria-current={actif ? "page" : undefined}
                  aria-label={
                    p.nbRdv > 1
                      ? `${nomComplet}, ${p.nbRdv} rendez-vous aujourd'hui, affiché à ${p.heure}`
                      : `${nomComplet}, rendez-vous à ${p.heure}`
                  }
                  title={deploye ? undefined : `${nomComplet} · ${p.heure}${p.nbRdv > 1 ? ` · ${p.nbRdv} RDV` : ""}`}
                  className={`group relative flex h-[60px] w-full items-center gap-3 rounded-[12px] px-2 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 ${
                    actif ? "bg-teal-soft" : "hover:bg-bg"
                  }`}
                >
                  {/* Filet d'accent du patient affiché. */}
                  <span
                    aria-hidden
                    className={`absolute left-[-8px] top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-r-full bg-teal transition-opacity duration-200 ${
                      actif ? "opacity-100" : "opacity-0"
                    }`}
                  />
                  <span
                    aria-hidden
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[13px] font-extrabold tracking-[0.3px] text-white transition-shadow duration-200"
                    style={{
                      background: p.gradient,
                      boxShadow: actif
                        ? "0 0 0 2px var(--card), 0 0 0 4px var(--teal)"
                        : "0 1px 2px rgb(0 0 0 / 0.08)",
                    }}
                  >
                    {initiales(p)}
                  </span>
                  <span className={`min-w-0 flex-1 whitespace-nowrap ${fondu}`} aria-hidden>
                    <span className="block truncate text-[13px] leading-tight text-ink">
                      <span className="font-extrabold uppercase">{p.nom}</span>{" "}
                      <span className="font-semibold">{p.prenom}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11.5px] tabular-nums text-muted">
                      {naissance(p.dateNaissance)}
                    </span>
                  </span>
                  {p.nbRdv > 1 && (
                    <span
                      aria-hidden
                      className={`shrink-0 rounded-[7px] bg-amber-soft px-1.5 py-0.5 text-[10.5px] font-extrabold tabular-nums text-amber ${fondu}`}
                    >
                      {p.nbRdv} RDV
                    </span>
                  )}
                  <span
                    aria-hidden
                    className={`shrink-0 rounded-[7px] px-1.5 py-0.5 text-[11.5px] font-extrabold tabular-nums ${
                      actif ? "bg-teal text-white" : "bg-bg text-ink-soft"
                    } ${fondu}`}
                  >
                    {p.heure}
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ol>
    </aside>
  );
}
