"use client";

import Link from "next/link";
import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
  type KeyboardEvent as ToucheReact, type ReactNode, type RefObject,
} from "react";
import type { Icone } from "@/components/vitalis/icones";

/*
 * Menus, panneaux et infobulles.
 *
 * Les panneaux sont en position fixe, calée sur leur bouton à l'ouverture :
 * ils ne sont ainsi rognés ni par un tableau qui défile, ni par la barre
 * latérale. Ils se ferment à l'extérieur, à Échap et au défilement.
 */

const MARGE = 8;

function useFlottant() {
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  const panneau = useRef<HTMLDivElement>(null);

  const fermer = useCallback((rendreFocus = false) => {
    setOuvert(false);
    if (rendreFocus) bouton.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!ouvert || !bouton.current || !panneau.current) return;
    placer(bouton.current, panneau.current, "droite");
  }, [ouvert]);

  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: Event) => {
      const cible = e.target as Node;
      if (!panneau.current?.contains(cible) && !bouton.current?.contains(cible)) setOuvert(false);
    };
    const auClavier = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Dans une fenêtre, Échap ne doit fermer que le menu.
      e.preventDefault();
      e.stopPropagation();
      fermer(true);
    };
    const redimension = () => setOuvert(false);
    document.addEventListener("pointerdown", dehors);
    document.addEventListener("focusin", dehors);
    document.addEventListener("scroll", dehors, true);
    document.addEventListener("keydown", auClavier, true);
    window.addEventListener("resize", redimension);
    return () => {
      document.removeEventListener("pointerdown", dehors);
      document.removeEventListener("focusin", dehors);
      document.removeEventListener("scroll", dehors, true);
      document.removeEventListener("keydown", auClavier, true);
      window.removeEventListener("resize", redimension);
    };
  }, [ouvert, fermer]);

  return { ouvert, setOuvert, bouton, panneau, fermer };
}

/** Pose le panneau sous le bouton, ou au-dessus si la place manque. */
function placer(ancre: HTMLElement, flottant: HTMLElement, alignement: "droite" | "centre") {
  const a = ancre.getBoundingClientRect();
  const { offsetWidth: l, offsetHeight: h } = flottant;
  const largeur = document.documentElement.clientWidth;
  // La barre d'onglets du téléphone occupe le bas de l'écran.
  const bas = window.innerHeight - (window.innerWidth < 768 ? 88 : MARGE);
  const souhaitee = alignement === "droite" ? a.right - l : a.left + a.width / 2 - l / 2;
  const haut = a.bottom + 4 + h > bas && a.top - 4 - h > MARGE ? a.top - 4 - h : a.bottom + 4;
  flottant.style.left = `${Math.max(MARGE, Math.min(souhaitee, largeur - l - MARGE))}px`;
  flottant.style.top = `${haut}px`;
}

type Declencheur = (props: {
  ref: RefObject<HTMLButtonElement | null>;
  "aria-haspopup": "menu" | "dialog";
  "aria-expanded": boolean;
  onClick: () => void;
}) => ReactNode;

/* ---- Menu ------------------------------------------------------------------ */

export interface EntreeFlottante {
  libelle: string;
  icone?: Icone;
  danger?: boolean;
  desactive?: boolean;
  /** Sous le libellé, par exemple pourquoi l'entrée est désactivée. */
  detail?: string;
  href?: string;
  action?: () => void;
}

export function Menu({ libelle, entrees, entete, declencheur }: {
  libelle: string;
  entrees: EntreeFlottante[];
  entete?: ReactNode;
  declencheur: Declencheur;
}) {
  const { ouvert, setOuvert, bouton, panneau, fermer } = useFlottant();

  const elements = () => [...(panneau.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])];
  useEffect(() => {
    if (ouvert) panneau.current?.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)")?.focus();
  }, [ouvert, panneau]);

  const auClavier = (e: ToucheReact) => {
    const liste = elements();
    const i = liste.indexOf(document.activeElement as HTMLElement);
    const cible = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: liste.length - 1 }[e.key];
    if (e.key === "Tab") fermer(true);
    if (cible === undefined) return;
    e.preventDefault();
    liste.at(cible % liste.length)?.focus();
  };

  return (
    <span className="vt-ancre">
      {declencheur({ ref: bouton, "aria-haspopup": "menu", "aria-expanded": ouvert, onClick: () => setOuvert((o) => !o) })}
      {ouvert && (
        <div ref={panneau} className="vt-menu">
          {entete}
          <div role="menu" aria-label={libelle} onKeyDown={auClavier}>
            {entrees.map(({ libelle: nom, icone: Pictogramme, danger, desactive, detail, href, action }) => {
              const commun = { role: "menuitem", tabIndex: -1, className: `vt-menu-entree${danger ? " vt-danger" : ""}` };
              const contenu = (
                <>
                  {Pictogramme && <Pictogramme taille={16} trait={2} />}
                  {detail ? <span>{nom}<span className="vt-meta vt-bloc">{detail}</span></span> : nom}
                </>
              );
              return href ? (
                <Link key={nom} href={href} {...commun} onClick={() => fermer()}>{contenu}</Link>
              ) : (
                <button
                  key={nom} type="button" {...commun} disabled={desactive}
                  // Le focus revient d'abord au bouton : une fenêtre ouverte par
                  // l'action le lui rendra à sa fermeture.
                  onClick={() => { fermer(true); action?.(); }}
                >
                  {contenu}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </span>
  );
}

/* ---- Panneau ----------------------------------------------------------------- */

export function Popover({ libelle, declencheur, children }: {
  libelle: string;
  declencheur: Declencheur;
  children: (fermer: () => void) => ReactNode;
}) {
  const { ouvert, setOuvert, bouton, panneau, fermer } = useFlottant();
  useEffect(() => {
    if (ouvert) panneau.current?.focus();
  }, [ouvert, panneau]);
  return (
    <span className="vt-ancre">
      {declencheur({ ref: bouton, "aria-haspopup": "dialog", "aria-expanded": ouvert, onClick: () => setOuvert((o) => !o) })}
      {ouvert && (
        <div ref={panneau} role="dialog" aria-label={libelle} tabIndex={-1} className="vt-menu vt-popover">
          {children(() => fermer(true))}
        </div>
      )}
    </span>
  );
}

/* ---- Infobulles ---------------------------------------------------------------- */

/**
 * Une seule infobulle pour toute la console, montée par la coquille : tout
 * élément portant `data-infobulle` en bénéficie, au survol et au clavier.
 *
 * Un élément qui montre déjà son texte (`data-libelle` visible) n'en a pas
 * besoin : le menu n'a d'infobulles qu'une fois réduit.
 */
export function Infobulles() {
  const [cible, setCible] = useState<HTMLElement | null>(null);
  const bulle = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let minuteur: ReturnType<typeof setTimeout>;
    const montrer = (e: Event, delai: number) => {
      clearTimeout(minuteur);
      const el = (e.target as Element).closest?.<HTMLElement>("[data-infobulle]") ?? null;
      const texte = el?.querySelector("[data-libelle]");
      const visible = texte && getComputedStyle(texte).display !== "none" && getComputedStyle(texte).opacity !== "0";
      if (!el || visible || el.getAttribute("aria-expanded") === "true") return setCible(null);
      minuteur = setTimeout(() => setCible(el), delai);
    };
    const survol = (e: PointerEvent) => { if (e.pointerType === "mouse") montrer(e, 300); };
    const focus = (e: FocusEvent) => { if ((e.target as Element).matches(":focus-visible")) montrer(e, 0); };
    const cacher = () => { clearTimeout(minuteur); setCible(null); };
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") cacher(); };
    document.addEventListener("pointerover", survol);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", cacher);
    document.addEventListener("pointerdown", cacher);
    document.addEventListener("scroll", cacher, true);
    document.addEventListener("keydown", touche);
    return () => {
      clearTimeout(minuteur);
      document.removeEventListener("pointerover", survol);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", cacher);
      document.removeEventListener("pointerdown", cacher);
      document.removeEventListener("scroll", cacher, true);
      document.removeEventListener("keydown", touche);
    };
  }, []);

  useLayoutEffect(() => {
    if (!cible || !bulle.current) return;
    // Couche supérieure : visible aussi au-dessus d'une fenêtre ouverte.
    bulle.current.showPopover?.();
    if (cible.closest(".vt-barre")) {
      const a = cible.getBoundingClientRect();
      bulle.current.style.left = `${a.right + MARGE}px`;
      bulle.current.style.top = `${a.top + a.height / 2 - bulle.current.offsetHeight / 2}px`;
    } else placer(cible, bulle.current, "centre");
  }, [cible]);

  if (!cible) return null;
  return (
    <div key={cible.dataset.infobulle} ref={bulle} popover="manual" className="vt-infobulle" aria-hidden="true">
      {cible.dataset.infobulle}
    </div>
  );
}
