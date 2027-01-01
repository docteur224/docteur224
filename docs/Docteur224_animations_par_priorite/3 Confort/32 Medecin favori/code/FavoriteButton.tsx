"use client";

import { useState } from "react";
import s from "./FavoriteButton.module.css";

type Props = {
  /** Nom du médecin, pour les lecteurs d'écran */
  name: string;
  favorite: boolean;
  /** Enregistre le choix. Doit échouer (throw) si le serveur refuse. */
  onToggle: (next: boolean) => Promise<void>;
};

export default function FavoriteButton({ name, favorite, onToggle }: Props) {
  const [on, setOn] = useState(favorite);
  const [known, setKnown] = useState(favorite);
  const [beat, setBeat] = useState(false);
  const [busy, setBusy] = useState(false);

  // Suit la valeur du serveur si elle change
  if (favorite !== known) {
    setKnown(favorite);
    setOn(favorite);
  }

  async function toggle() {
    if (busy) return;
    const next = !on;
    setOn(next); // réponse immédiate, avant le serveur
    setBeat(next);
    setBusy(true);
    try {
      await onToggle(next);
    } catch {
      setOn(!next); // refusé : on revient en arrière
      setBeat(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`${s.fav} ${on ? s.on : ""} ${beat ? s.beat : ""}`}
      aria-pressed={on}
      aria-label={`${name} en favori`}
      onClick={toggle}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 20.500 4 12.600a5 5 0 0 1 7.100-7.100l.9.900.900-.900A5 5 0 0 1 20 12.600z" />
      </svg>
    </button>
  );
}
