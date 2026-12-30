import Link from "next/link";
import { Fragment, type ComponentProps, type ReactNode } from "react";
import {
  Check, ChevronLeft, ChevronRight, CircleCheck, CircleX, Clock, Info, LoaderCircle,
  TriangleAlert, type Icone,
} from "@/components/vitalis/icones";

/*
 * Bibliothèque VITALIS : éléments sans état.
 * Un besoin, un composant. Emplois et exemples : components/vitalis/README.md
 */

/* ---- Boutons ------------------------------------------------------------ */

type Niveau = "principal" | "secondaire" | "tertiaire" | "destructif";

const classeBouton = (niveau: Niveau, petit?: boolean, className?: string) =>
  `vt-btn vt-btn-${niveau}${petit ? " vt-btn-petit" : ""}${className ? ` ${className}` : ""}`;

export function Bouton({
  niveau = "secondaire", petit, icone: Pictogramme, enCours, className, children, onClick, type = "button", ...reste
}: ComponentProps<"button"> & {
  niveau?: Niveau;
  petit?: boolean;
  icone?: Icone;
  /** Opération en cours : le bouton garde le focus mais ignore tout clic. */
  enCours?: boolean;
}) {
  const Dessin = enCours ? LoaderCircle : Pictogramme;
  return (
    <button
      type={type}
      className={classeBouton(niveau, petit, className)}
      aria-disabled={enCours || undefined}
      aria-busy={enCours || undefined}
      onClick={(e) => (enCours ? e.preventDefault() : onClick?.(e))}
      {...reste}
    >
      {Dessin && <Dessin taille={16} trait={2} className={enCours ? "vt-tourne" : undefined} />}
      {children}
    </button>
  );
}

export function BoutonLien({
  niveau = "secondaire", petit, icone: Pictogramme, className, children, ...reste
}: ComponentProps<typeof Link> & { niveau?: Niveau; petit?: boolean; icone?: Icone }) {
  return (
    <Link className={classeBouton(niveau, petit, className)} {...reste}>
      {Pictogramme && <Pictogramme taille={16} trait={2} />}
      {children}
    </Link>
  );
}

/** Bouton sans texte : `libelle` donne le nom accessible et l'infobulle. */
export function BoutonIcone({
  libelle, icone: Pictogramme, petit, className, children, type = "button", ...reste
}: ComponentProps<"button"> & { libelle: string; icone: Icone; petit?: boolean }) {
  return (
    <button
      type={type}
      aria-label={libelle}
      data-infobulle={libelle}
      className={`vt-btn vt-btn-icone${petit ? " vt-btn-petit" : ""}${className ? ` ${className}` : ""}`}
      {...reste}
    >
      <Pictogramme taille={petit ? 16 : 20} />
      {children}
    </button>
  );
}

/* ---- Statuts et messages ------------------------------------------------- */

export type Ton = "succes" | "attente" | "danger" | "info" | "neutre";

const ICONE_TON: Record<Ton, Icone> = {
  succes: Check, attente: Clock, danger: CircleX, info: Info, neutre: Info,
};

/** Toujours une icône, un mot et une couleur. */
export function Statut({ ton, icone, children }: { ton: Ton; icone?: Icone; children: ReactNode }) {
  const Pictogramme = icone ?? ICONE_TON[ton];
  return (
    <span className={`vt-statut vt-ton-${ton}`}>
      <Pictogramme taille={14} trait={2} />
      {children}
    </span>
  );
}

const ICONE_MESSAGE: Record<Ton, Icone> = {
  succes: CircleCheck, attente: TriangleAlert, danger: CircleX, info: Info, neutre: Info,
};

export function Message({
  ton = "info", titre, action, annonce, compact, children,
}: {
  ton?: Ton;
  /** Précision courte à l'intérieur d'une ligne ou d'un champ. */
  compact?: boolean;
  titre?: string;
  action?: ReactNode;
  /** À poser quand le message apparaît après une action : il est alors lu. */
  annonce?: boolean;
  children?: ReactNode;
}) {
  const Pictogramme = ICONE_MESSAGE[ton];
  return (
    <div className={`vt-message vt-ton-${ton}${compact ? " vt-message-compact" : ""}`} role={annonce ? (ton === "danger" ? "alert" : "status") : undefined}>
      <Pictogramme taille={compact ? 14 : 20} />
      <div>
        {titre && <p className="vt-fort">{titre}</p>}
        {children}
      </div>
      {action}
    </div>
  );
}

/* ---- Contenus -------------------------------------------------------------- */

const initiales = (nom: string) =>
  nom.split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m.charAt(0)).join("").toUpperCase() || "?";

export function Avatar({ nom, photo }: { nom: string; photo?: string | null }) {
  return (
    <span className="vt-avatar" aria-hidden="true">
      {/* Image déjà réduite à l'envoi (400 × 400) : next/image n'apporterait rien. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo ? <img src={photo} alt="" loading="lazy" /> : initiales(nom)}
    </span>
  );
}

export function Carte({
  titre, description, action, corps = true, children,
}: {
  titre?: string;
  description?: ReactNode;
  action?: ReactNode;
  /** Faux quand le contenu touche les bords : lignes, tableau. */
  corps?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="vt-carte">
      {titre && (
        <div className="vt-carte-tete">
          <div>
            <h2>{titre}</h2>
            {description && <p>{description}</p>}
          </div>
          {action}
        </div>
      )}
      {corps ? <div className="vt-carte-corps">{children}</div> : children}
    </section>
  );
}

/** Chiffre clé, à placer dans <Indicateurs>. `valeur` nulle : donnée absente. */
export function Indicateur({
  libelle, valeur, unite, precision, icone: Pictogramme, chargement,
}: {
  libelle: string;
  valeur: number | string | null;
  unite?: string;
  /** Période, périmètre, raison de l'absence, ou lien vers le détail. */
  precision?: ReactNode;
  icone?: Icone;
  chargement?: boolean;
}) {
  return (
    <div className="vt-carte vt-indicateur">
      <dt>
        {libelle}
        {Pictogramme && <Pictogramme />}
      </dt>
      <dd>
        {chargement ? (
          <Attente largeur={72} hauteur={28} />
        ) : (
          <>
            {valeur === null ? "—" : typeof valeur === "number" ? valeur.toLocaleString("fr-FR") : valeur}
            {unite && valeur !== null && <small>{unite}</small>}
          </>
        )}
      </dd>
      {precision && <dd className="vt-indicateur-precision">{precision}</dd>}
    </div>
  );
}

export function Indicateurs({ serres, quatre, children }: {
  serres?: boolean;
  /** Rangées de quatre, de deux au téléphone : pour huit chiffres. */
  quatre?: boolean;
  children: ReactNode;
}) {
  return <dl className={`vt-indicateurs${serres ? " vt-indicateurs-serres" : ""}${quatre ? " vt-indicateurs-quatre" : ""}`}>{children}</dl>;
}

export function Progression({ libelle, valeur, max }: { libelle: string; valeur: number; max: number }) {
  const part = max > 0 ? Math.min(100, Math.round((valeur / max) * 100)) : 0;
  return (
    <div className="vt-progression" role="progressbar" aria-label={libelle} aria-valuemin={0} aria-valuemax={max} aria-valuenow={valeur}>
      <span style={{ width: `${part}%` }} />
    </div>
  );
}

/* ---- Chargement, vide, erreur ------------------------------------------------ */

/** Squelette : n'apparaît qu'au bout de 300 ms (voir la feuille de style). */
export function Attente({ largeur = "100%", hauteur = 16 }: { largeur?: number | string; hauteur?: number }) {
  return <span className="vt-squelette" style={{ width: largeur, maxWidth: "100%", height: hauteur }} aria-hidden="true" />;
}

export function EtatVide({ icone: Pictogramme = Info, titre, children, action }: {
  icone?: Icone;
  titre: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="vt-vide">
      <Pictogramme taille={28} />
      <p className="vt-fort" style={{ color: "var(--ink)" }}>{titre}</p>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** Échec de lecture : dit ce qui manque et propose de recommencer. */
export function EtatErreur({ titre, reessayer }: { titre: string; reessayer: () => void }) {
  return (
    <div role="alert">
      <EtatVide icone={TriangleAlert} titre={titre} action={<Bouton onClick={reessayer}>Réessayer</Bouton>}>
        Vérifiez votre connexion, puis réessayez. Aucune donnée n’a été modifiée.
      </EtatVide>
    </div>
  );
}

/* ---- Tableaux ------------------------------------------------------------------ */

/* Sous 768 px les lignes deviennent des fiches (display: grid), ce qui efface
   la structure de tableau pour un lecteur d'écran : les rôles la rétablissent. */
export function Tableau({ legende, colonnes, large, children }: {
  legende: string;
  /** Six colonnes et plus : les lignes deviennent des fiches dès 1023 px. */
  large?: boolean;
  colonnes: { titre: string; droite?: boolean }[];
  children: ReactNode;
}) {
  return (
    <div className={`vt-tableau${large ? " vt-tableau-large" : ""}`}>
      <table role="table">
        <caption className="vt-cache">{legende}</caption>
        <thead role="rowgroup">
          <tr role="row">
            {colonnes.map((c) => (
              <th key={c.titre} scope="col" role="columnheader" className={c.droite ? "vt-droite" : undefined}>{c.titre}</th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">{children}</tbody>
      </table>
    </div>
  );
}

export const Ligne = ({ children }: { children: ReactNode }) => <tr role="row">{children}</tr>;

/** `titre` : nom de la colonne, répété devant la valeur sur téléphone.
    `longue` : texte sans espace (adresse e-mail, référence) qui peut se couper. */
export function Cellule({ genre, titre, children }: {
  genre?: "principale" | "longue" | "droite" | "actions" | "coin";
  titre?: string;
  children?: ReactNode;
}) {
  return (
    <td role="cell" data-titre={titre} className={genre ? `vt-${genre}` : undefined}>
      {genre === "actions" ? <div>{children}</div> : children}
    </td>
  );
}

/** Adresse e-mail qui se coupe de préférence avant le « @ ». */
export const Adresse = ({ children }: { children: string }) =>
  children.split(/(?=@)/).map((partie, i) => <Fragment key={i}>{i > 0 && <wbr />}{partie}</Fragment>);

export function LignesAttente({ lignes = 6, colonnes }: { lignes?: number; colonnes: number }) {
  return Array.from({ length: lignes }, (_, i) => (
    <Ligne key={i}>
      {Array.from({ length: colonnes }, (_, j) => (
        <Cellule key={j}><Attente largeur={j === 0 ? "70%" : "50%"} /></Cellule>
      ))}
    </Ligne>
  ));
}

/** S'emploie avec `usePagination` (components/site/Pagination). */
export function PiedPagination({ page, pages, total, premier, dernier, onPage, libelle }: {
  page: number;
  pages: number;
  total: number;
  premier: number;
  dernier: number;
  onPage: (p: number) => void;
  /** Ce qui est compté, au pluriel : « comptes », « médicaments ». */
  libelle: string;
}) {
  // Une seule page tient à l'écran : le compteur n'apprendrait rien.
  if (total === 0 || pages <= 1) return null;
  return (
    <nav className="vt-pagination" aria-label={`Pages de la liste : ${libelle}`}>
      <span aria-live="polite">{premier} à {dernier} sur {total.toLocaleString("fr-FR")} {libelle}</span>
      <div className="vt-rangee">
        <Bouton icone={ChevronLeft} disabled={page === 0} onClick={() => onPage(page - 1)}>Précédent</Bouton>
        <span>{page + 1} sur {pages}</span>
        <Bouton icone={ChevronRight} className="vt-suivant" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Suivant</Bouton>
      </div>
    </nav>
  );
}

/* ---- En-tête de page -------------------------------------------------------------- */

export function EnTetePage({ titre, description, children }: {
  titre: string;
  description?: ReactNode;
  /** Action principale, à droite. */
  children?: ReactNode;
}) {
  return (
    <>
      <Illustration />
      <div className="vt-titre-page">
        <div>
          <h1>{titre}</h1>
          {description && <p>{description}</p>}
        </div>
        {children && <div className="vt-rangee">{children}</div>}
      </div>
    </>
  );
}

/** Stéthoscope d'arrière-plan : purement décoratif, à la couleur du thème. */
function Illustration() {
  return (
    <div className="vt-illustration" aria-hidden="true">
      <svg width="320" height="220" viewBox="0 0 320 220" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <g strokeWidth="15">
          <path d="M92 -12C84 46 104 88 158 112" />
          <path d="M226 -12C232 44 210 90 158 112" />
        </g>
        <path strokeWidth="21" d="M158 112C156 160 172 207 222 207C262 207 276 184 280 152" />
        <circle cx="282" cy="112" r="33" strokeWidth="15" />
        <circle cx="282" cy="112" r="11" fill="currentColor" stroke="none" />
      </svg>
    </div>
  );
}
