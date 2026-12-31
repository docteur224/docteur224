"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as PointeurReact } from "react";
import type { PatientSalle } from "@/lib/salle-attente/regles";

/*
 * Changer l'ordre d'une file : à la souris, au doigt, ou aux flèches du clavier,
 * depuis la poignée de chaque patient. Pendant le geste, seule la ligne tenue
 * bouge ; les autres restent en place et un trait montre où elle ira.
 */

/** En dessous, c'est un clic sur la poignée, pas un déplacement. */
const SEUIL = 4;
/** Au clavier, plusieurs appuis de suite ne font qu'un déplacement. */
const PAUSE_CLAVIER = 350;
/** Près du bord de l'écran, la page défile. */
const BORD = 60;

export interface Glisse { id: string; vers: number }

export function useGlisser({ file, placer, ailleurs }: {
  file: PatientSalle[];
  /** Pose le patient à la position `vers` (0 : premier). */
  placer: (p: PatientSalle, vers: number) => Promise<unknown>;
  /** Lâché au-dessus d'un autre médecin. */
  ailleurs: (p: PatientSalle, section: string) => void;
}) {
  const [tenu, setTenu] = useState<Glisse | null>(null);
  /** Posé, en attendant la réponse : la ligne ne revient pas en arrière entre-temps. */
  const [pose, setPose] = useState<Glisse | null>(null);
  // La file se relit pendant le geste : on pose sur ce qui est affiché au lâcher.
  const courant = useRef({ file, placer, ailleurs });
  useEffect(() => { courant.current = { file, placer, ailleurs }; });
  const arreter = useRef<(() => void) | null>(null);
  useEffect(() => () => arreter.current?.(), []);

  async function poser(id: string, vers: number) {
    const { file: f, placer: faire } = courant.current;
    const p = f.find((x) => x.id === id);
    if (!p || vers < 0 || vers >= f.length || f.indexOf(p) === vers) return;
    setPose({ id, vers });
    await faire(p, vers);
    setPose(null);
  }

  /** La place visée aux flèches, pas encore envoyée. */
  const vise = useRef<Glisse | null>(null);
  const envoi = useRef(false);
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function envoyerClavier() {
    const but = vise.current;
    if (!but) return;
    if (envoi.current) {
      minuteur.current = setTimeout(envoyerClavier, PAUSE_CLAVIER);
      return;
    }
    const { file: f, placer: faire } = courant.current;
    const p = f.find((x) => x.id === but.id);
    envoi.current = true;
    if (p && f.indexOf(p) !== but.vers && but.vers < f.length) await faire(p, but.vers);
    envoi.current = false;
    // D'autres appuis sont venus entre-temps : leur minuteur enverra la suite.
    if (vise.current !== but) return;
    vise.current = null;
    setPose(null);
  }

  function prendre(e: PointeurReact<HTMLButtonElement>, p: PatientSalle) {
    const ligne = e.currentTarget.closest("li");
    if (e.button !== 0 || !ligne?.parentElement || pose) return;
    const liste = ligne.parentElement;
    const depart = e.clientY;
    const prise = e.clientY - ligne.getBoundingClientRect().top;
    const pointeur = e.pointerId;
    let vers: number | null = null;
    let decale = 0;

    const suivre = (m: PointerEvent) => {
      if (m.pointerId !== pointeur) return;
      if (vers === null && Math.abs(m.clientY - depart) < SEUIL) return;
      m.preventDefault();
      if (m.clientY < BORD) window.scrollBy(0, -12);
      else if (m.clientY > window.innerHeight - BORD) window.scrollBy(0, 12);
      const cadre = ligne.getBoundingClientRect();
      // Le site est réduit sous une souris : pixels de l'écran, puis pixels de la page.
      const echelle = cadre.height / ligne.offsetHeight || 1;
      decale = (m.clientY - prise - (cadre.top - decale * echelle)) / echelle;
      ligne.style.transform = `translateY(${decale}px)`;
      const nouveau = [...liste.children].filter((x) => x !== ligne).filter((x) => {
        const r = x.getBoundingClientRect();
        return r.top + r.height / 2 < m.clientY;
      }).length;
      if (nouveau !== vers) setTenu({ id: p.id, vers: nouveau });
      vers = nouveau;
    };
    const finir = () => {
      window.removeEventListener("pointermove", suivre);
      window.removeEventListener("pointerup", lacher);
      window.removeEventListener("pointercancel", finir);
      window.removeEventListener("keydown", abandonner, true);
      ligne.style.transform = "";
      arreter.current = null;
      setTenu(null);
    };
    const lacher = (m: PointerEvent) => {
      if (m.pointerId !== pointeur) return;
      const section = document.elementFromPoint(m.clientX, m.clientY)?.closest(".vt-salle-medecin");
      const arrivee = vers;
      finir();
      if (arrivee === null) return;
      if (section && !section.contains(ligne)) courant.current.ailleurs(p, section.id);
      else void poser(p.id, arrivee);
    };
    const abandonner = (k: globalThis.KeyboardEvent) => {
      if (k.key !== "Escape") return;
      k.preventDefault();
      finir();
    };
    window.addEventListener("pointermove", suivre, { passive: false });
    window.addEventListener("pointerup", lacher);
    window.addEventListener("pointercancel", finir);
    window.addEventListener("keydown", abandonner, true);
    arreter.current = finir;
  }

  function auClavier(e: KeyboardEvent<HTMLButtonElement>, p: PatientSalle) {
    const pas = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!pas) return;
    e.preventDefault();
    const but = vise.current;
    if (tenu || (but ? but.id !== p.id : pose)) return;
    const vers = (but?.vers ?? file.indexOf(p)) + pas;
    if (vers < 0 || vers >= file.length) return;
    const { id } = e.currentTarget;
    vise.current = { id: p.id, vers };
    setPose(vise.current);
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(envoyerClavier, PAUSE_CLAVIER);
    // La ligne a changé de place : le clavier la suit.
    setTimeout(() => document.getElementById(id)?.focus(), 0);
  }

  let affichee = file;
  const deplace = pose && file.find((p) => p.id === pose.id);
  if (deplace) {
    affichee = file.filter((p) => p !== deplace);
    affichee.splice(pose.vers, 0, deplace);
  }
  return {
    affichee, tenu, poser,
    poignee: (p: PatientSalle) => ({
      id: `poignee-${p.id}`,
      onPointerDown: (e: PointeurReact<HTMLButtonElement>) => prendre(e, p),
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => auClavier(e, p),
    }),
  };
}
