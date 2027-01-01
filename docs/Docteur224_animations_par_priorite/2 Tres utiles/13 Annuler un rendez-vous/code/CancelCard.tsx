"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import s from "./CancelCard.module.css";

type Props = {
  /** Envoie l'annulation au serveur. Doit échouer (throw) en cas d'erreur. */
  onCancel: () => Promise<void>;
  /** Temps pour changer d'avis, en ms */
  delay?: number;
  /** La carte : appelle ask() quand le patient confirme l'annulation */
  children: (ask: () => void) => ReactNode;
};

type State = "idle" | "waiting" | "sending" | "gone" | "error";

export default function CancelCard({ onCancel, delay = 6000, children }: Props) {
  const [state, setState] = useState<State>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const send = useRef(onCancel);
  useEffect(() => { send.current = onCancel; });

  const commit = useCallback(async () => {
    if (!timer.current) return; // déjà envoyé, ou le patient a changé d'avis
    clearTimeout(timer.current);
    timer.current = null;
    setState("sending");
    try {
      await send.current();
      setState("gone");
    } catch {
      setState("error"); // la carte revient : le rendez-vous existe toujours
    }
  }, []);

  // Si le patient quitte la page pendant le délai, l'annulation part quand même
  useEffect(() => {
    const leave = () => void commit();
    addEventListener("pagehide", leave);
    return () => { removeEventListener("pagehide", leave); leave(); };
  }, [commit]);

  function ask() {
    if (timer.current) return;
    setState("waiting");
    timer.current = setTimeout(() => void commit(), delay);
  }

  function keep() {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    setState("idle");
  }

  const card = state === "idle" || state === "error";
  const row = state === "waiting" || state === "sending";

  return (
    <div>
      <div className={card ? s.fold : `${s.fold} ${s.shut}`} inert={!card}>
        <div>
          {/* eslint-disable-next-line react-hooks/refs -- ask() ne lit la ref qu'au clic, jamais pendant le rendu */}
          {children(ask)}
          {state === "error" && <p className={s.error} role="alert">L&apos;annulation n&apos;a pas marché. Votre rendez-vous est toujours prévu.</p>}
        </div>
      </div>
      <div className={row ? s.fold : `${s.fold} ${s.shut}`} inert={!row}>
        <div>
          <div className={s.row} role="status">
            <span>{row ? "Annulation…" : ""}</span>
            <button type="button" onClick={keep} disabled={state !== "waiting"}>Garder le rendez-vous</button>
            {state === "waiting" && <i className={s.time} style={{ "--t": `${delay}ms` } as CSSProperties} />}
          </div>
        </div>
      </div>
    </div>
  );
}
