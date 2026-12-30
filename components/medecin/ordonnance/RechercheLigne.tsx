"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bouton } from "@/components/vitalis/base";
import type { MedicamentRef } from "@/lib/prescription";

export interface Proposition<L> {
  ligne: L;
  /** Classe du médicament, catégorie de l'acte. */
  detail?: string | null;
}

/**
 * Recherche d'un médicament ou d'un acte, avec repli sur la saisie libre : ce
 * qui manque au référentiel reste prescriptible. Une panne de la recherche se
 * dit : elle ne signifie pas que le produit n'existe pas.
 *
 * Tant que la base n'a pas répondu, rien ne se choisit : Entrée tapée trop tôt
 * prendrait le nom tel quel, sans classe, donc SANS ALERTE ALLERGIE.
 *
 * Motif ARIA « combobox » : flèches pour parcourir, Entrée pour choisir, Échap
 * pour refermer.
 */
export default function RechercheLigne<L extends { libelle: string }>({
  libelle, invite, minimum, horsBase, panne, chercher, libre, reconnaitre, onChoisir, autoFocus,
}: {
  libelle: string;
  invite: string;
  /** Nombre de lettres avant d'interroger la base. */
  minimum: number;
  /** Ce que la saisie libre fait perdre. */
  horsBase: string;
  panne: string;
  /** Stable d'un rendu à l'autre : une nouvelle fonction relance la recherche. */
  chercher: (saisie: string) => Promise<{ propositions: Proposition<L>[]; erreur: boolean }>;
  /** La ligne telle que tapée. */
  libre: (saisie: string) => L;
  /** Médicaments désignés par un nom tapé à la main. */
  reconnaitre?: (saisie: string) => Promise<MedicamentRef[]>;
  onChoisir: (ligne: L, references: MedicamentRef[]) => void;
  autoFocus?: boolean;
}) {
  const liste = useId();
  const cadre = useRef<HTMLUListElement>(null);
  const [saisie, setSaisie] = useState("");
  const [resultat, setResultat] = useState<{ pour: string; propositions: Proposition<L>[]; erreur: boolean } | null>(null);
  const [essai, setEssai] = useState(0);
  const [actif, setActif] = useState(0);
  const [ouvert, setOuvert] = useState(false);
  const [verification, setVerification] = useState(false);

  // La vérification rend la main plus tard : au retour, c'est la dernière
  // version de l'ordonnance qu'il faut compléter.
  const rendre = useRef(onChoisir);
  const monte = useRef(true);
  useEffect(() => {
    rendre.current = onChoisir;
  });
  useEffect(() => {
    monte.current = true;
    return () => {
      monte.current = false;
    };
  }, []);

  const q = saisie.trim();

  // Recherche temporisée (300 ms) : pas une requête par frappe.
  useEffect(() => {
    if (q.length < minimum) return;
    let vivant = true;
    const minuteur = setTimeout(async () => {
      const res = await chercher(q);
      if (vivant) setResultat({ pour: q, ...res });
    }, 300);
    return () => {
      vivant = false;
      clearTimeout(minuteur);
    };
  }, [q, minimum, chercher, essai]);

  const aJour = q.length >= minimum && resultat?.pour === q ? resultat : null;
  const enAttente = q.length >= minimum && !aJour;
  const options: (Proposition<L> & { libre?: boolean })[] = [
    ...(aJour?.propositions ?? []),
    // En dernier : le produit tel que tapé, une fois la base consultée.
    ...(q.length >= 2 && !enAttente ? [{ ligne: libre(q), libre: true }] : []),
  ];
  const visible = ouvert && (options.length > 0 || enAttente);

  // La liste passerait sous les boutons de la fenêtre, surtout au téléphone.
  useEffect(() => {
    if (visible) cadre.current?.scrollIntoView({ block: "nearest" });
  }, [visible, options.length]);

  async function choisir(o: (typeof options)[number] | undefined) {
    if (!o || verification) return;
    setOuvert(false);
    let references: MedicamentRef[] = [];
    if (o.libre && reconnaitre) {
      setVerification(true);
      references = await reconnaitre(o.ligne.libelle).catch(() => []);
      if (!monte.current) return;
      setVerification(false);
    }
    rendre.current(o.ligne, references);
    setSaisie("");
  }

  return (
    <div className="vt-recherche-ligne">
      <input
        role="combobox" aria-label={libelle} aria-expanded={visible} aria-controls={liste} aria-autocomplete="list"
        aria-activedescendant={visible && options.length > 0 ? `${liste}-${actif}` : undefined}
        className="vt-saisie" autoComplete="off" autoFocus={autoFocus} placeholder={invite} value={saisie}
        readOnly={verification} aria-busy={verification || undefined}
        onChange={(e) => {
          setSaisie(e.target.value);
          setActif(0);
          setOuvert(true);
        }}
        onFocus={() => setOuvert(true)}
        onBlur={() => setTimeout(() => setOuvert(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            setOuvert(true);
            setActif((i) => Math.max(0, Math.min(options.length - 1, i + 1)));
          } else if (e.key === "ArrowUp") {
            setActif((i) => Math.max(0, i - 1));
          } else if (e.key === "Enter" && visible) {
            void choisir(options[Math.min(actif, options.length - 1)]);
          } else if (e.key === "Escape" && visible) {
            // Referme la liste, pas la fenêtre.
            setOuvert(false);
          } else return;
          e.preventDefault();
        }}
      />
      {visible && (
        <ul ref={cadre} id={liste} role="listbox" aria-label={libelle} className="vt-suggestions">
          {options.map((o, i) => (
            <li
              key={i} id={`${liste}-${i}`} role="option" aria-selected={i === actif}
              // mousedown et non click : le clic arrive après la sortie du champ, qui aurait refermé la liste.
              onMouseDown={(e) => {
                e.preventDefault();
                void choisir(o);
              }}
              onMouseEnter={() => setActif(i)}
            >
              {o.libre ? <span>Prescrire « <b className="vt-fort">{o.ligne.libelle}</b> »</span> : <b className="vt-fort">{o.ligne.libelle}</b>}
              {(o.libre || o.detail) && <small className="vt-meta">{o.libre ? horsBase : o.detail}</small>}
            </li>
          ))}
          {enAttente && <li className="vt-meta" role="presentation">Recherche…</li>}
        </ul>
      )}
      {verification && <p className="vt-meta" role="status">Comparaison avec les allergies du patient…</p>}
      {aJour?.erreur && (
        <div className="vt-rangee" role="alert">
          <p className="vt-texte-danger">{panne}</p>
          <Bouton
            petit
            onClick={() => {
              setResultat(null);
              setEssai((n) => n + 1);
            }}
          >
            Réessayer
          </Bouton>
        </div>
      )}
    </div>
  );
}
