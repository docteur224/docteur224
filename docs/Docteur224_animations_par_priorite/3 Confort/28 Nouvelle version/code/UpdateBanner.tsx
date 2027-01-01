"use client";

import { useEffect, useState } from "react";
import s from "./UpdateBanner.module.css";

const FLAG = "docteur224-updated";

type Props = {
  /** true quand une nouvelle version attend */
  available: boolean;
  /** Active la nouvelle version, puis recharge la page */
  onUpdate: () => void | Promise<void>;
};

export default function UpdateBanner({ available, onUpdate }: Props) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  // Au retour, après le rechargement : on confirme que c'est fait
  useEffect(() => {
    try {
      if (!sessionStorage.getItem(FLAG)) return;
      sessionStorage.removeItem(FLAG);
    } catch { return; }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage n'existe que dans le navigateur : lecture unique après le montage
    setState("done");
  }, []);

  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => setState("idle"), 2600);
    return () => clearTimeout(t);
  }, [state]);

  async function update() {
    if (state === "busy") return;
    setState("busy");
    try { sessionStorage.setItem(FLAG, "1"); } catch { /* navigation privée */ }
    try {
      await onUpdate();
    } catch {
      try { sessionStorage.removeItem(FLAG); } catch { /* idem */ }
      setState("error");
    }
  }

  const shown = available || state !== "idle";
  const text = {
    idle: "Une nouvelle version est disponible.",
    busy: "Mise à jour en cours…",
    done: "L'application est à jour.",
    error: "La mise à jour n'a pas marché.",
  }[state];

  return (
    <div className={`${s.banner} ${shown ? s.shown : ""} ${s[state]}`} role="status">
      <svg className={s.icon} viewBox="0 0 24 24" aria-hidden="true">
        <g className={s.arrows}><path d="M20 11a8 8 0 0 0-14.500-3.500L3.500 10" /><path d="M3.500 5v5h5" /><path d="M4 13a8 8 0 0 0 14.500 3.500l2-2.500" /><path d="M20.500 19v-5h-5" /></g>
        <path className={s.check} pathLength={1} d="m5.500 12.500 4.500 4.500 9-10" />
      </svg>
      <span key={state} className={s.text}>{shown ? text : ""}</span>
      {(state === "idle" || state === "error") && (
        <button type="button" onClick={update} tabIndex={shown ? 0 : -1}>{state === "error" ? "Réessayer" : "Actualiser"}</button>
      )}
      <i className={s.bar} aria-hidden="true" />
    </div>
  );
}
