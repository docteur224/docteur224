import { Bouton, Statut, type Ton } from "@/components/vitalis/base";
import { Champ, Valeur } from "@/components/vitalis/champs";
import { CircleX, TriangleAlert } from "@/components/vitalis/icones";
import { normaliserHex } from "@/lib/charte-couleurs";
import type { Verdict } from "@/lib/lisibilite";

/* Ce que partagent les couleurs de la console et celles du site public. */

const LISIBILITE: Record<Verdict, { ton: Ton; mot: string }> = {
  lisible: { ton: "succes", mot: "Lisible" },
  moyen: { ton: "attente", mot: "Contraste moyen" },
  illisible: { ton: "danger", mot: "Illisible" },
};

export const Lisibilite = ({ verdict }: { verdict: Verdict }) =>
  <Statut ton={LISIBILITE[verdict].ton}>{LISIBILITE[verdict].mot}</Statut>;

/** Verdict d'ensemble, puis ce qui cloche. */
export function Constat({ verdict, tousLisibles, problemes }: {
  verdict: Verdict;
  tousLisibles: string;
  problemes: { libelle: string; verdict: Verdict; detail?: string }[];
}) {
  return (
    <div className="vt-pile vt-pile-serree" aria-live="polite">
      <p className="vt-rangee">
        <Lisibilite verdict={verdict} />
        <span className="vt-meta">
          {verdict === "lisible" ? tousLisibles : `${problemes.length} point${problemes.length > 1 ? "s" : ""} à regarder.`}
        </span>
      </p>
      {problemes.length > 0 && (
        <ul className="vt-constat" data-emoji-libre>
          {problemes.map((p) => (
            <li key={p.libelle} className={p.verdict === "illisible" ? "vt-texte-danger" : "vt-texte-attente"}>
              {p.verdict === "illisible" ? <CircleX taille={16} /> : <TriangleAlert taille={16} />}
              <span>{p.libelle}{p.detail && <span className="vt-attenue"> ({p.detail})</span>}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Un thème prêt à l'emploi, avec ses couleurs. */
export function Theme({ nom, couleurs, actif, onChoisir }: {
  nom: string;
  couleurs: string[];
  actif: boolean;
  onChoisir: () => void;
}) {
  return (
    <Valeur actif={actif} className="vt-theme" onClick={onChoisir}>
      <span aria-hidden="true">{couleurs.map((c) => <i key={c} style={{ background: c }} />)}</span>
      {nom}
    </Valeur>
  );
}

export function ChoixCouleur({ libelle, aide, valeur, onChange, facultative }: {
  libelle: string;
  aide: string;
  valeur: string;
  onChange: (valeur: string) => void;
  /** Le vide est accepté : c'est « pas de couleur ». */
  facultative?: boolean;
}) {
  const normalisee = normaliserHex(valeur);
  const vide = valeur.trim() === "";
  const enFaute = normalisee === null && !(facultative && vide);
  return (
    <div className="vt-choix-couleur">
      <input
        // Le nuancier natif n'accepte que « #rrggbb » : on ne lui passe jamais
        // une saisie en cours de frappe.
        type="color" className="vt-couleur" value={normalisee ?? "#000000"} aria-label={`${libelle}, nuancier`}
        onChange={(e) => onChange(e.target.value)}
      />
      <Champ
        libelle={libelle} aide={aide} value={valeur} spellCheck={false} placeholder={facultative ? "aucune" : undefined}
        erreur={enFaute ? "Couleur attendue au format #RRGGBB." : undefined} onChange={(e) => onChange(e.target.value)}
      />
      {/* Un champ vidé à la main reste vite à moitié effacé, et ce demi-état
          serait lu comme une faute : retirer la couleur est un geste à part. */}
      {facultative && !vide && <Bouton niveau="tertiaire" aria-label={`Retirer : ${libelle}`} onClick={() => onChange("")}>Retirer</Bouton>}
    </div>
  );
}
