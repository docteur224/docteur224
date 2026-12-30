"use client";

import {
  useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode,
} from "react";
import { BoutonIcone } from "@/components/vitalis/base";
import { Eye, EyeOff, ChevronDown, CircleX, Search, X, type Icone } from "@/components/vitalis/icones";

/*
 * Saisie, filtres et onglets.
 *
 * Un champ montre toujours son étiquette. `valider` est appelé à la sortie du
 * champ et rend le message à afficher : ce qui manque, avec un exemple. Rien
 * n'est jamais effacé, et les règles de validation restent celles de la page.
 */

interface Commun {
  /** Seulement pour y amener le focus depuis la page. */
  id?: string;
  libelle: string;
  aide?: ReactNode;
  /** Erreur connue de la page, par exemple au retour du serveur. */
  erreur?: string | null;
  valider?: (valeur: string) => string | null;
}

function Cadre({ id: impose, libelle, aide, erreur, valider, requis, compact, children }: Commun & {
  requis?: boolean;
  compact?: boolean;
  children: (props: {
    id: string;
    "aria-invalid": boolean | undefined;
    "aria-describedby": string | undefined;
    controler: (valeur: string) => void;
  }) => ReactNode;
}) {
  const automatique = useId();
  const id = impose ?? automatique;
  const [constat, setConstat] = useState<string | null>(null);
  const message = erreur ?? constat;
  return (
    <div className="vt-champ">
      <label htmlFor={id} className={compact ? "vt-cache" : undefined}>{libelle}{!requis || <span aria-hidden="true"> *</span>}</label>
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

export function Champ({
  id, libelle, aide, erreur, valider, onBlur, icone: Pictogramme, prefixe, suffixe, ...reste
}: Commun & ComponentProps<"input"> & {
  icone?: Icone;
  /** Partie fixe de la valeur : indicatif, unité. */
  prefixe?: string;
  suffixe?: string;
}) {
  return (
    <Cadre {...{ id, libelle, aide, erreur, valider }} requis={reste.required}>
      {({ controler, ...props }) => (
        <span className="vt-champ-ligne">
          {Pictogramme && <Pictogramme taille={16} />}
          {prefixe && <span className="vt-champ-fixe">{prefixe}</span>}
          <input className="vt-saisie" {...reste} {...props} onBlur={(e) => { controler(e.target.value); onBlur?.(e); }} />
          {suffixe && <span className="vt-champ-fixe">{suffixe}</span>}
        </span>
      )}
    </Cadre>
  );
}

/** Mot de passe : l'œil permet de relire la saisie avant de valider. */
export function MotDePasse({ id, libelle, aide, erreur, valider, onBlur, ...reste }: Commun & Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <Cadre {...{ id, libelle, aide, erreur, valider }} requis={reste.required}>
      {({ controler, ...props }) => (
        <span className="vt-champ-ligne vt-mdp">
          <input
            className="vt-saisie" autoComplete="new-password" {...reste} {...props} type={visible ? "text" : "password"}
            onBlur={(e) => { controler(e.target.value); onBlur?.(e); }}
          />
          <BoutonIcone
            petit libelle={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"} icone={visible ? EyeOff : Eye}
            aria-pressed={visible} onClick={() => setVisible((v) => !v)}
          />
        </span>
      )}
    </Cadre>
  );
}

export function ZoneTexte({ id, libelle, aide, erreur, valider, onBlur, onFocus, ...reste }: Commun & ComponentProps<"textarea">) {
  return (
    <Cadre {...{ id, libelle, aide, erreur, valider }} requis={reste.required}>
      {({ controler, ...props }) => (
        <textarea
          className="vt-saisie" {...reste} {...props}
          // Au clavier, le navigateur ignore la marge de défilement d’un textarea : il resterait sous la barre du bas.
          onFocus={(e) => { e.currentTarget.scrollIntoView({ block: "nearest" }); onFocus?.(e); }}
          onBlur={(e) => { controler(e.target.value); onBlur?.(e); }}
        />
      )}
    </Cadre>
  );
}

export function Liste({ id, libelle, aide, erreur, valider, onBlur, compacte, children, ...reste }: Commun & ComponentProps<"select"> & {
  /** Dans une barre de filtres : la valeur parle d'elle-même, l'étiquette est seulement lue. */
  compacte?: boolean;
}) {
  return (
    <Cadre {...{ id, libelle, aide, erreur, valider }} requis={reste.required} compact={compacte}>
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

/** Valeur à choisir parmi quelques-unes affichées : jour, créneau, lieu, soin. */
export function Valeur({ actif, className, children, ...reste }: ComponentProps<"button"> & { actif: boolean }) {
  return (
    <button type="button" aria-pressed={actif} className={`vt-valeur${className ? ` ${className}` : ""}`} {...reste}>
      {children}
    </button>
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
  /** Une fonction quand chaque onglet a son propre panneau. */
  idPanneau: string | ((cle: C) => string);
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

  // Sur téléphone la rangée défile : l'onglet ouvert doit y être visible, y
  // compris quand un compteur arrive après coup et élargit les onglets.
  const nombres = onglets.map((o) => o.nombre ?? "").join();
  useLayoutEffect(() => {
    const actif = barre.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (actif && barre.current) barre.current.scrollLeft = actif.offsetLeft - (barre.current.clientWidth - actif.offsetWidth) / 2;
  }, [valeur, nombres]);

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
          aria-controls={typeof idPanneau === "string" ? idPanneau : idPanneau(o.cle)} tabIndex={o.cle === valeur ? 0 : -1} onClick={() => onChange(o.cle)}
        >
          {o.libelle}
          {o.nombre !== undefined && <span className="vt-compteur">{o.nombre > 99 ? "99+" : o.nombre}</span>}
        </button>
      ))}
      <span ref={trait} className="vt-onglets-trait" aria-hidden="true" />
    </div>
  );
}
