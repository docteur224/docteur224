"use client";

import {
  useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode,
} from "react";
import { BoutonIcone } from "@/components/vitalis/base";
import { ChevronDown, CircleX, Search, X } from "@/components/vitalis/icones";

/*
 * Saisie, filtres et onglets.
 *
 * Un champ montre toujours son étiquette. `valider` est appelé à la sortie du
 * champ et rend le message à afficher : ce qui manque, avec un exemple. Rien
 * n'est jamais effacé, et les règles de validation restent celles de la page.
 */

interface Commun {
  libelle: string;
  aide?: ReactNode;
  /** Erreur connue de la page, par exemple au retour du serveur. */
  erreur?: string | null;
  valider?: (valeur: string) => string | null;
}

function Cadre({ libelle, aide, erreur, valider, requis, children }: Commun & {
  requis?: boolean;
  children: (props: {
    id: string;
    "aria-invalid": boolean | undefined;
    "aria-describedby": string | undefined;
    controler: (valeur: string) => void;
  }) => ReactNode;
}) {
  const id = useId();
  const [constat, setConstat] = useState<string | null>(null);
  const message = erreur ?? constat;
  return (
    <div className="vt-champ">
      <label htmlFor={id}>{libelle}{!requis || <span aria-hidden="true"> *</span>}</label>
      {children({
        id,
        "aria-invalid": message ? true : undefined,
        "aria-describedby": [aide && `${id}-aide`, message && `${id}-erreur`].filter(Boolean).join(" ") || undefined,
        controler: (valeur) => setConstat(valider?.(valeur) ?? null),
      })}
      {aide && <p id={`${id}-aide`} className="vt-champ-aide">{aide}</p>}
      {message && <p id={`${id}-erreur`} className="vt-champ-erreur"><CircleX taille={16} />{message}</p>}
    </div>
  );
}

export function Champ({ libelle, aide, erreur, valider, onBlur, ...reste }: Commun & ComponentProps<"input">) {
  return (
    <Cadre {...{ libelle, aide, erreur, valider }} requis={reste.required}>
      {({ controler, ...props }) => (
        <input className="vt-saisie" {...reste} {...props} onBlur={(e) => { controler(e.target.value); onBlur?.(e); }} />
      )}
    </Cadre>
  );
}

export function ZoneTexte({ libelle, aide, erreur, valider, onBlur, ...reste }: Commun & ComponentProps<"textarea">) {
  return (
    <Cadre {...{ libelle, aide, erreur, valider }} requis={reste.required}>
      {({ controler, ...props }) => (
        <textarea className="vt-saisie" {...reste} {...props} onBlur={(e) => { controler(e.target.value); onBlur?.(e); }} />
      )}
    </Cadre>
  );
}

export function Liste({ libelle, aide, erreur, valider, onBlur, children, ...reste }: Commun & ComponentProps<"select">) {
  return (
    <Cadre {...{ libelle, aide, erreur, valider }} requis={reste.required}>
      {({ controler, ...props }) => (
        <span className="vt-liste">
          <select className="vt-saisie" {...reste} {...props} onBlur={(e) => { controler(e.target.value); onBlur?.(e); }}>
            {children}
          </select>
          <ChevronDown taille={16} />
        </span>
      )}
    </Cadre>
  );
}

/** Recherche : l'étiquette est lue, la loupe et l'invite suffisent à l'œil. */
export function Recherche({ libelle, valeur, onChange }: {
  libelle: string;
  valeur: string;
  onChange: (valeur: string) => void;
}) {
  const champ = useRef<HTMLInputElement>(null);
  return (
    <div className="vt-recherche" role="search">
      <Search taille={16} />
      <input
        ref={champ} type="search" className="vt-saisie" aria-label={libelle} placeholder={libelle}
        value={valeur} onChange={(e) => onChange(e.target.value)}
      />
      {valeur && (
        <BoutonIcone petit libelle="Effacer la recherche" icone={X} onClick={() => { onChange(""); champ.current?.focus(); }} />
      )}
    </div>
  );
}

/** Case à cocher ou bouton radio (`type="radio"`). */
export function Choix({ children, type = "checkbox", ...reste }: ComponentProps<"input"> & { type?: "checkbox" | "radio" }) {
  return (
    <label className="vt-choix">
      <input type={type} {...reste} />
      <span>{children}</span>
    </label>
  );
}

export function Interrupteur({ libelle, actif, onChange, disabled }: {
  /** Nom de la fonction, sans « activer » : l'état est déjà annoncé. */
  libelle: string;
  actif: boolean;
  onChange: (actif: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button" role="switch" aria-checked={actif} aria-label={libelle} disabled={disabled}
      className="vt-interrupteur" onClick={() => onChange(!actif)}
    />
  );
}

interface Option<C extends string> {
  cle: C;
  libelle: string;
  nombre?: number;
}

/** Filtre segmenté : restreint une liste. Pour changer de contenu : Onglets. */
export function Segments<C extends string>({ libelle, options, valeur, onChange }: {
  libelle: string;
  options: readonly Option<C>[];
  valeur: C;
  onChange: (cle: C) => void;
}) {
  return (
    <div className="vt-segments" role="group" aria-label={libelle}>
      {options.map((o) => (
        <button key={o.cle} type="button" aria-pressed={o.cle === valeur} onClick={() => onChange(o.cle)}>
          {o.libelle}
          {o.nombre !== undefined && <span className="vt-num">({o.nombre})</span>}
        </button>
      ))}
    </div>
  );
}

/** Onglets soulignés. Le panneau porte `id` = `idPanneau` et `role="tabpanel"`. */
export function Onglets<C extends string>({ libelle, onglets, valeur, onChange, idPanneau }: {
  libelle: string;
  onglets: readonly Option<C>[];
  valeur: C;
  onChange: (cle: C) => void;
  idPanneau: string;
}) {
  const barre = useRef<HTMLDivElement>(null);
  const trait = useRef<HTMLSpanElement>(null);

  // Le trait est posé hors de React : il glisse d'un onglet à l'autre, et suit
  // les changements de largeur (police chargée, fenêtre redimensionnée).
  useLayoutEffect(() => {
    const placer = () => {
      const actif = barre.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (actif && trait.current) trait.current.style.transform = `translateX(${actif.offsetLeft}px) scaleX(${actif.offsetWidth})`;
    };
    placer();
    const observateur = new ResizeObserver(placer);
    if (barre.current) observateur.observe(barre.current);
    return () => observateur.disconnect();
  }, [valeur, onglets]);

  const auClavier = (e: KeyboardEvent) => {
    const i = onglets.findIndex((o) => o.cle === valeur);
    const cible = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: onglets.length - 1 }[e.key];
    if (cible === undefined) return;
    e.preventDefault();
    const suivant = onglets.at(cible % onglets.length)!;
    onChange(suivant.cle);
    barre.current?.querySelector<HTMLElement>(`[data-cle="${suivant.cle}"]`)?.focus();
  };

  return (
    <div ref={barre} className="vt-onglets" role="tablist" aria-label={libelle} onKeyDown={auClavier}>
      {onglets.map((o) => (
        <button
          key={o.cle} type="button" role="tab" data-cle={o.cle} aria-selected={o.cle === valeur}
          aria-controls={idPanneau} tabIndex={o.cle === valeur ? 0 : -1} onClick={() => onChange(o.cle)}
        >
          {o.libelle}
          {o.nombre !== undefined && <span className="vt-compteur">{o.nombre > 99 ? "99+" : o.nombre}</span>}
        </button>
      ))}
      <span ref={trait} className="vt-onglets-trait" aria-hidden="true" />
    </div>
  );
}
