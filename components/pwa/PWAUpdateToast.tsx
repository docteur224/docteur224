"use client";

/*
 * Bandeau « Nouvelle version ». Il monte au-dessus du menu sans bloquer la
 * page. Pendant la mise à jour, les flèches tournent et une barre passe
 * dessous ; après le rechargement il confirme en vert « L'application est à
 * jour ». Jamais de rechargement silencieux : l'utilisateur garde la main.
 *
 * Position fixe → aucun décalage de mise en page (CLS = 0). Textes par la
 * couche i18n PWA (fr/en/ar), écriture RTL respectée via `dir`.
 */
import { useEffect, useState } from "react";
import type { TextesPwa } from "@/lib/pwa/i18n";
import s from "./PWAUpdateToast.module.css";

const FLAG = "docteur224-updated";

export default function PWAUpdateToast({
  available,
  dir,
  t,
  onUpdate,
}: {
  /** true quand une nouvelle version attend. */
  available: boolean;
  dir: "ltr" | "rtl";
  t: TextesPwa;
  /** Active la nouvelle version ; son arrivée rechargera la page. */
  onUpdate: () => void | Promise<void>;
}) {
  const [etat, setEtat] = useState<"idle" | "busy" | "done" | "error">("idle");

  // Au retour, après le rechargement : on confirme que c'est fait.
  useEffect(() => {
    try {
      if (!sessionStorage.getItem(FLAG)) return;
      sessionStorage.removeItem(FLAG);
    } catch {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage n'existe qu'au navigateur : lecture unique après le montage
    setEtat("done");
  }, []);

  useEffect(() => {
    if (etat !== "done") return;
    const minuteur = setTimeout(() => setEtat("idle"), 2600);
    return () => clearTimeout(minuteur);
  }, [etat]);

  async function lancer() {
    if (etat === "busy") return;
    setEtat("busy");
    try {
      sessionStorage.setItem(FLAG, "1");
    } catch {
      /* navigation privée : on continue sans le témoin. */
    }
    try {
      await onUpdate();
    } catch {
      try {
        sessionStorage.removeItem(FLAG);
      } catch {
        /* idem */
      }
      setEtat("error");
    }
  }

  const visible = available || etat !== "idle";
  const libelle = {
    idle: t.update_available,
    busy: t.update_in_progress,
    done: t.update_done,
    error: t.update_failed,
  }[etat];

  return (
    <div
      dir={dir}
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
      inert={!visible}
      className={`${s.banner} ${visible ? s.shown : ""} ${etat !== "idle" ? s[etat] : ""}`}
    >
      <svg className={s.icon} viewBox="0 0 24 24" aria-hidden="true">
        <g className={s.arrows}>
          <path d="M20 11a8 8 0 0 0-14.500-3.500L3.500 10" />
          <path d="M3.500 5v5h5" />
          <path d="M4 13a8 8 0 0 0 14.500 3.500l2-2.500" />
          <path d="M20.500 19v-5h-5" />
        </g>
        <path className={s.check} pathLength={1} d="m5.500 12.500 4.500 4.500 9-10" />
      </svg>
      <span key={etat} className={s.text}>
        {visible ? libelle : ""}
      </span>
      {(etat === "idle" || etat === "error") && (
        <button type="button" onClick={lancer} tabIndex={visible ? 0 : -1}>
          {etat === "error" ? t.update_retry : t.refresh}
        </button>
      )}
      <i className={s.bar} aria-hidden="true" />
    </div>
  );
}
