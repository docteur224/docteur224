"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ToucheReact } from "react";
import { Bouton } from "@/components/vitalis/base";
import { Fenetre } from "@/components/vitalis/fenetres";
import { Search, type Icone } from "@/components/vitalis/icones";

/*
 * Palette d'actions de la fiche patient : elle reçoit une liste d'actions
 * prêtes à l'emploi, les filtre et les exécute. Ouverte par Ctrl/Cmd + K ou
 * par le bouton (dès 768 px) ; flèches et Entrée pour choisir, Échap pour
 * fermer. Le raccourci ne fait rien pendant qu'une autre fenêtre est ouverte :
 * elle y passerait par-dessus une saisie.
 */

export type ActionPalette = {
  id: string;
  /** En-tête sous lequel l'action est rangée (ordre d'apparition conservé). */
  groupe: string;
  icone?: Icone;
  label: string;
  sous?: string;
  run: () => void;
};

export default function PaletteCommandes({ actions, libelle }: { actions: ActionPalette[]; libelle: string }) {
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (ouvert) setOuvert(false);
      else if (!document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) setOuvert(true);
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [ouvert]);

  return (
    <>
      <Bouton icone={Search} className="vt-md vt-palette-bouton" aria-haspopup="dialog" onClick={() => setOuvert(true)}>
        {libelle} <kbd className="vt-touche">Ctrl K</kbd>
      </Bouton>
      {ouvert && <Panneau actions={actions} libelle={libelle} onFermer={() => setOuvert(false)} />}
    </>
  );
}

function Panneau({ actions, libelle, onFermer }: { actions: ActionPalette[]; libelle: string; onFermer: () => void }) {
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const liste = useRef<HTMLDivElement>(null);

  const cherche = q.trim().toLowerCase();
  const filtrees = actions.filter(
    (a) => !cherche || a.label.toLowerCase().includes(cherche) || a.groupe.toLowerCase().includes(cherche)
  );
  const groupes = [...new Set(filtrees.map((a) => a.groupe))];
  const plats = groupes.flatMap((g) => filtrees.filter((a) => a.groupe === g));
  const actif = Math.min(index, Math.max(0, plats.length - 1));

  useEffect(() => {
    liste.current?.querySelector<HTMLElement>('[data-actif="true"]')?.scrollIntoView({ block: "nearest" });
  }, [actif]);

  const lancer = (a: ActionPalette) => {
    onFermer();
    a.run();
  };

  const surTouche = (e: ToucheReact) => {
    if (e.key === "ArrowDown") setIndex(Math.min(actif + 1, plats.length - 1));
    else if (e.key === "ArrowUp") setIndex(Math.max(actif - 1, 0));
    else if (e.key === "Enter" && plats[actif]) lancer(plats[actif]);
    else return;
    e.preventDefault();
  };

  return (
    <Fenetre titre="Actions de la fiche" format="large" onFermer={onFermer}>
      <div className="vt-pile">
        <div className="vt-recherche vt-toute-largeur" role="search">
          <Search taille={16} />
          <input
            type="search" className="vt-saisie" aria-label="Rechercher une action" placeholder={libelle} value={q}
            onChange={(e) => { setQ(e.target.value); setIndex(0); }} onKeyDown={surTouche}
          />
        </div>
        {plats.length === 0 ? (
          <p className="vt-meta" role="status">Aucune action pour « {q.trim()} ».</p>
        ) : (
          <div ref={liste} className="vt-pile vt-palette">
            {groupes.map((g) => (
              <div key={g} role="group" aria-label={g}>
                <p className="vt-meta vt-fort">{g}</p>
                {plats.map((a, i) => a.groupe === g && (
                  <button
                    key={a.id} type="button" className="vt-menu-entree" data-actif={i === actif}
                    onMouseMove={() => setIndex(i)} onClick={() => lancer(a)}
                  >
                    {a.icone && <a.icone taille={16} />}
                    <span className="vt-coupe">{a.label}{a.sous && <span className="vt-bloc vt-meta vt-num">{a.sous}</span>}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </Fenetre>
  );
}
