import { Cellule, Ligne, Tableau } from "@/components/vitalis/base";
import { graduations } from "@/components/vitalis/graduations";

/*
 * Graphiques de la console.
 *
 * Construits en HTML plutôt qu'en SVG : les textes gardent leur taille du
 * téléphone au grand écran, sans mesurer la page.
 */

export interface PointGraphe {
  /** Sous la barre. */
  court: string;
  /** Dans l'infobulle et le tableau. */
  libelle: string;
  valeur: number;
  /** Répartition, dite au survol et en colonnes du tableau. Mêmes titres pour chaque point. */
  detail?: { titre: string; valeur: number }[];
}

/** Barres verticales d'une seule série, avec son équivalent en tableau. */
export function GrapheBarres({ titre, points, unite, pluriel = `${unite}s`, colonne }: {
  titre: string;
  points: PointGraphe[];
  /** Nom de ce qui est compté, au singulier : « inscription ». */
  unite: string;
  /** Quand il ne suffit pas d'ajouter un « s » : « rendez-vous ». */
  pluriel?: string;
  /** Titre de la première colonne du tableau : « Mois ». */
  colonne: string;
}) {
  const echelle = graduations(Math.max(...points.map((p) => p.valeur)));
  const haut = echelle[echelle.length - 1];
  const texte = (p: PointGraphe) =>
    `${p.libelle} : ${p.valeur.toLocaleString("fr-FR")} ${p.valeur > 1 ? pluriel : unite}${
      p.detail ? ` (${p.detail.map((d) => `${d.titre.toLowerCase()} ${d.valeur}`).join(", ")})` : ""}`;
  const details = points[0]?.detail ?? [];
  return (
    <>
      <div className="vt-graphe" role="img" aria-label={`${titre}. ${points.map(texte).join(", ")}.`}>
        <div className="vt-graphe-axe">
          {echelle.map((g) => (
            <span key={g} style={{ bottom: `${(g / haut) * 100}%` }}>{g.toLocaleString("fr-FR")}</span>
          ))}
        </div>
        <div className="vt-graphe-trace">
          {echelle.map((g) => <i key={g} style={{ bottom: `${(g / haut) * 100}%` }} />)}
          {points.map((p) => (
            <div key={p.libelle} className="vt-graphe-colonne" data-infobulle={texte(p)}>
              <b style={{ bottom: `${(p.valeur / haut) * 100}%` }}>{p.valeur.toLocaleString("fr-FR")}</b>
              <span className="vt-graphe-barre" style={{ height: `${(p.valeur / haut) * 100}%` }} />
              <small>{p.court}</small>
            </div>
          ))}
        </div>
      </div>
      <details className="vt-details">
        <summary>Voir les valeurs en tableau</summary>
        <Tableau
          legende={titre}
          colonnes={[
            { titre: colonne }, { titre: pluriel.charAt(0).toUpperCase() + pluriel.slice(1), droite: true },
            ...details.map((d) => ({ titre: d.titre, droite: true })),
          ]}
        >
          {points.map((p) => (
            <Ligne key={p.libelle}>
              <Cellule genre="principale">{p.libelle}</Cellule>
              <Cellule genre="coin">{p.valeur.toLocaleString("fr-FR")}</Cellule>
              {p.detail?.map((d) => <Cellule key={d.titre} genre="droite" titre={d.titre}>{d.valeur.toLocaleString("fr-FR")}</Cellule>)}
            </Ligne>
          ))}
        </Tableau>
      </details>
    </>
  );
}

/**
 * Courbe d'une seule série, pour une évolution. Seuls la dernière valeur et le
 * maximum sont écrits sur le tracé ; les autres se lisent au survol, au clavier
 * dans le tableau.
 */
export function GrapheLigne({ titre, points, colonne, mesure, exact, abrege }: {
  titre: string;
  points: PointGraphe[];
  colonne: string;
  /** Titre de la colonne des valeurs, unité comprise. */
  mesure: string;
  exact: (valeur: number) => string;
  /** Forme courte, pour l'axe et les étiquettes. */
  abrege: (valeur: number) => string;
}) {
  const valeurs = points.map((p) => p.valeur);
  const max = Math.max(0, ...valeurs);
  const min = Math.min(0, ...valeurs);
  // Zéro reste sur l'axe, et un mois négatif (plus de remboursements que
  // d'encaissements) passe dessous au lieu d'être rogné.
  const echelle = [...(min < 0 ? graduations(-min).slice(1).reverse().map((g) => -g) : []), ...(max > 0 ? graduations(max) : [0])];
  const [bas, haut] = [echelle[0], echelle[echelle.length - 1]];
  const y = (v: number) => ((v - bas) / (haut - bas)) * 100;
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const sommet = valeurs.indexOf(max);
  const texte = (p: PointGraphe) => `${p.libelle} : ${exact(p.valeur)}`;
  return (
    <>
      <div className="vt-graphe vt-graphe-ligne" role="img" aria-label={`${titre}. ${points.map(texte).join(", ")}.`}>
        <div className="vt-graphe-axe">
          {echelle.map((g) => <span key={g} style={{ bottom: `${y(g)}%` }}>{abrege(g)}</span>)}
        </div>
        <div className="vt-graphe-trace">
          {echelle.map((g) => <i key={g} className={g === 0 ? "vt-graphe-zero" : undefined} style={{ bottom: `${y(g)}%` }} />)}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={points.map((p, i) => `${x(i)},${100 - y(p.valeur)}`).join(" ")} vectorEffect="non-scaling-stroke" />
          </svg>
          {points.map((p, i) => (
            <div key={p.libelle} className="vt-graphe-colonne" data-infobulle={texte(p)}>
              <span className="vt-graphe-point" style={{ bottom: `${y(p.valeur)}%` }} />
              {(i === points.length - 1 || i === sommet) && p.valeur !== 0 && (
                <b style={{ bottom: `${y(p.valeur)}%` }}>{abrege(p.valeur)}</b>
              )}
              <small>{p.court}</small>
            </div>
          ))}
        </div>
      </div>
      <details className="vt-details">
        <summary>Voir les valeurs en tableau</summary>
        <Tableau legende={titre} colonnes={[{ titre: colonne }, { titre: mesure, droite: true }]}>
          {points.map((p) => (
            <Ligne key={p.libelle}>
              <Cellule genre="principale">{p.libelle}</Cellule>
              <Cellule genre="coin">{p.valeur.toLocaleString("fr-FR")}</Cellule>
            </Ligne>
          ))}
        </Tableau>
      </details>
    </>
  );
}

/**
 * Deux séries empilées par jour. Au-delà de dix colonnes, une date sur sept est
 * écrite sous le tracé ; toutes se lisent au survol et dans le tableau.
 */
export function GrapheEmpile({ titre, points, series, colonne }: {
  titre: string;
  points: { libelle: string; valeurs: [number, number] }[];
  series: [string, string];
  colonne: string;
}) {
  const echelle = graduations(Math.max(...points.map((p) => p.valeurs[0] + p.valeurs[1])));
  const haut = echelle[echelle.length - 1];
  const texte = (p: (typeof points)[number]) => `${p.libelle} : ${series.map((s, i) => `${s} ${p.valeurs[i]}`).join(", ")}`;
  const pas = points.length > 10 ? 7 : 1;
  return (
    <>
      <ul className="vt-legendes" aria-hidden="true">
        {series.map((s, i) => <li key={s} data-serie={i + 1}>{s}</li>)}
      </ul>
      <div className={`vt-graphe vt-graphe-empile${pas === 1 ? " vt-graphe-alterne" : ""}`} role="img" aria-label={`${titre}. ${points.map(texte).join(". ")}.`}>
        <div className="vt-graphe-axe">
          {echelle.map((g) => <span key={g} style={{ bottom: `${(g / haut) * 100}%` }}>{g.toLocaleString("fr-FR")}</span>)}
        </div>
        <div className="vt-graphe-trace">
          {echelle.map((g) => <i key={g} style={{ bottom: `${(g / haut) * 100}%` }} />)}
          {points.map((p, i) => (
            <div key={p.libelle} className="vt-graphe-colonne" data-infobulle={texte(p)}>
              {p.valeurs[1] > 0 && <span className="vt-graphe-barre" data-serie={2} style={{ height: `${(p.valeurs[1] / haut) * 100}%` }} />}
              {p.valeurs[0] > 0 && <span className="vt-graphe-barre" data-serie={1} style={{ height: `${(p.valeurs[0] / haut) * 100}%` }} />}
              {(points.length - 1 - i) % pas === 0 && <small>{p.libelle}</small>}
            </div>
          ))}
        </div>
      </div>
      <details className="vt-details">
        <summary>Voir les valeurs en tableau</summary>
        <Tableau legende={titre} colonnes={[{ titre: colonne }, { titre: series[0], droite: true }, { titre: series[1], droite: true }]}>
          {points.map((p) => (
            <Ligne key={p.libelle}>
              <Cellule genre="principale">{p.libelle}</Cellule>
              <Cellule genre="droite" titre={series[0]}>{p.valeurs[0].toLocaleString("fr-FR")}</Cellule>
              <Cellule genre="droite" titre={series[1]}>{p.valeurs[1].toLocaleString("fr-FR")}</Cellule>
            </Ligne>
          ))}
        </Tableau>
      </details>
    </>
  );
}
