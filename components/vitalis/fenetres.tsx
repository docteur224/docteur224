"use client";

import {
  createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState,
  type ComponentProps, type FormEvent, type ReactNode,
} from "react";
import { Bouton, BoutonIcone, Message } from "@/components/vitalis/base";
import { Info, TriangleAlert, X, type Icone } from "@/components/vitalis/icones";

/*
 * Modale, tiroir, plein écran et confirmation.
 *
 * Bâtis sur l'élément <dialog> : le navigateur retient le focus, bloque
 * l'arrière-plan et rend le focus au déclencheur. Une fenêtre se monte pour
 * s'ouvrir et se démonte pour se fermer :
 *
 *   {ouverte && <Fenetre titre="…" onFermer={() => setOuverte(false)}>…</Fenetre>}
 */

const FERMETURE_MS = 150;
const FORMATS = {
  modale: "vt-modale",
  large: "vt-modale vt-modale-large",
  tiroir: "vt-tiroir",
  menu: "vt-tiroir-menu",
  plein: "vt-plein",
};

const Fermer = createContext<() => void>(() => {});

/** Dans une fenêtre : referme comme la croix, avec les mêmes précautions. */
export function BoutonFermer({ children = "Annuler", ...reste }: ComponentProps<typeof Bouton>) {
  return <Bouton {...reste} onClick={useContext(Fermer)}>{children}</Bouton>;
}

export function CroixFermer({ libelle = "Fermer", ...reste }: { libelle?: string; petit?: boolean; disabled?: boolean }) {
  return <BoutonIcone libelle={libelle} icone={X} {...reste} onClick={useContext(Fermer)} />;
}

export function Fenetre({
  format = "modale", titre, sousTitre, pied, onFermer, bloquee, modifiee, onEnvoyer, className, enTete, children,
}: {
  format?: keyof typeof FORMATS;
  titre: string;
  sousTitre?: ReactNode;
  /** Actions, toujours visibles sous le contenu qui défile. */
  pied?: ReactNode;
  onFermer: () => void;
  /** Opération en cours : la fenêtre ne peut pas se fermer. */
  bloquee?: boolean;
  /** Saisie non enregistrée : la fermeture demande confirmation. */
  modifiee?: boolean;
  /** Fait du contenu un formulaire, envoyé aussi par la touche Entrée. */
  onEnvoyer?: () => void;
  className?: string;
  /** Remplace l'en-tête standard ; le titre reste lu. */
  enTete?: ReactNode;
  children: ReactNode;
}) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const identifiant = useId();
  const [abandon, setAbandon] = useState(false);
  const enFermeture = useRef(false);

  // Effet de mise en page, et non simple effet : au démontage, `close()` doit
  // précéder le retrait de l'élément, sans quoi le navigateur ne rend pas le
  // focus au bouton qui a ouvert la fenêtre.
  useLayoutEffect(() => {
    const d = dialogue.current;
    if (!d) return;
    if (!d.open) d.showModal();
    // Le premier champ plutôt que la croix de fermeture, focalisée d'office.
    d.querySelector<HTMLElement>(".vt-fenetre-corps :is(input, select, textarea):not(:disabled)")?.focus();
    const racine = document.documentElement;
    const avant = racine.style.overflow;
    racine.style.overflow = "hidden";
    return () => {
      racine.style.overflow = avant;
      d.close();
    };
  }, []);

  const fermer = useCallback(() => {
    if (enFermeture.current) return;
    enFermeture.current = true;
    dialogue.current?.classList.add("vt-ferme");
    const immediat = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(onFermer, immediat ? 0 : FERMETURE_MS);
  }, [onFermer]);

  const demander = useCallback(() => {
    if (bloquee) return;
    if (modifiee) setAbandon(true);
    else fermer();
  }, [bloquee, modifiee, fermer]);

  const contenu = (
    <>
      {enTete ? (
        <>
          <h2 id={identifiant} className="vt-cache">{titre}</h2>
          {enTete}
        </>
      ) : (
        <header className="vt-fenetre-tete">
          <div>
            <h2 id={identifiant}>{titre}</h2>
            {sousTitre && <p className="vt-meta">{sousTitre}</p>}
          </div>
          <CroixFermer petit disabled={bloquee} />
        </header>
      )}
      <div className="vt-fenetre-corps">{children}</div>
      {pied && <footer className="vt-fenetre-pied">{pied}</footer>}
    </>
  );

  return (
    <dialog
      ref={dialogue}
      aria-labelledby={identifiant}
      className={`vt-fenetre ${FORMATS[format]}${className ? ` ${className}` : ""}`}
      onCancel={(e) => {
        // `cancel` remonte aussi des champs de fichier : seul le nôtre compte.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        demander();
      }}
      // Certains navigateurs ferment d'office au second Échap.
      onClose={(e) => {
        if (e.target === e.currentTarget && !dialogue.current?.open && !enFermeture.current) onFermer();
      }}
      onPointerDown={(e) => {
        // Voile : un appui en dehors ferme un tiroir ou un menu, jamais une
        // modale, où une saisie serait perdue d'un geste.
        if (e.target === dialogue.current && (format === "tiroir" || format === "menu") && dehors(e, dialogue.current)) demander();
      }}
    >
      <Fermer value={demander}>
      {onEnvoyer ? (
        <form
          className="vt-formulaire"
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (bloquee) return;
            onEnvoyer();
            // Envoi refusé par la saisie : le curseur va au premier champ à corriger.
            requestAnimationFrame(() => dialogue.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
          }}
        >
          {contenu}
        </form>
      ) : (
        contenu
      )}
      </Fermer>
      {abandon && (
        <Confirmation
          titre="Abandonner la saisie ?"
          action="Abandonner la saisie"
          annuler="Continuer la saisie"
          onConfirmer={fermer}
          onFermer={() => setAbandon(false)}
        >
          Les modifications non enregistrées seront perdues.
        </Confirmation>
      )}
    </dialog>
  );
}

function dehors(e: { clientX: number; clientY: number }, d: HTMLElement) {
  const r = d.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

/**
 * Confirmation d'une action sensible.
 *
 * `onConfirmer` rend un message d'erreur si l'opération échoue : la fenêtre
 * reste alors ouverte et l'affiche. Un second clic pendant l'envoi est ignoré.
 */
export function Confirmation({
  titre, children, action, annuler = "Annuler", destructif, icone, onConfirmer, onFermer,
}: {
  /** Nomme l'élément : « Supprimer le compte de Mamadou C. ? » */
  titre: string;
  /** Ce qui va se passer. */
  children: ReactNode;
  /** Reprend l'action : « Supprimer le compte ». */
  action: string;
  annuler?: string;
  destructif?: boolean;
  icone?: Icone;
  onConfirmer: () => void | Promise<string | void>;
  onFermer: () => void;
}) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const envoi = useRef(false);
  const Pictogramme = icone ?? (destructif ? TriangleAlert : Info);

  async function confirmer() {
    if (envoi.current) return;
    envoi.current = true;
    setEnCours(true);
    setErreur(null);
    let echec: string | void;
    try {
      echec = await onConfirmer();
    } catch {
      echec = "L’opération n’a pas abouti. Vérifiez votre connexion, puis réessayez.";
    }
    envoi.current = false;
    setEnCours(false);
    if (echec) setErreur(echec);
    else onFermer();
  }

  return (
    <Fenetre
      titre={titre}
      className="vt-confirmation"
      bloquee={enCours}
      onFermer={onFermer}
      enTete={
        <div className="vt-fenetre-tete">
          <span className={`vt-confirmation-icone vt-ton-${destructif ? "danger" : "info"}`}><Pictogramme /></span>
          <div><p className="vt-fenetre-titre" aria-hidden="true">{titre}</p></div>
        </div>
      }
      pied={
        <>
          <BoutonFermer disabled={enCours}>{annuler}</BoutonFermer>
          <Bouton niveau={destructif ? "destructif" : "principal"} enCours={enCours} onClick={confirmer}>{action}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <div>{children}</div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
