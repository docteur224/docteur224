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
}

/** Barres verticales d'une seule série, avec son équivalent en tableau. */
export function GrapheBarres({ titre, points, unite, colonne }: {
  titre: string;
  points: PointGraphe[];
  /** Nom de ce qui est compté, au singulier : « inscription ». */
  unite: string;
  /** Titre de la première colonne du tableau : « Mois ». */
  colonne: string;
}) {
  const echelle = graduations(Math.max(...points.map((p) => p.valeur)));
  const haut = echelle[echelle.length - 1];
  const texte = (p: PointGraphe) =>
    `${p.libelle} : ${p.valeur.toLocaleString("fr-FR")} ${unite}${p.valeur > 1 ? "s" : ""}`;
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
        <Tableau legende={titre} colonnes={[{ titre: colonne }, { titre: `${unite.charAt(0).toUpperCase()}${unite.slice(1)}s`, droite: true }]}>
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
