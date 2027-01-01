"use client";

import { useEffect, useState } from "react";
import BookingSteps from "./BookingSteps";

/*
 * Anime la barre d'étapes à l'affichage : elle part de l'état initial (rien de
 * fait) puis se remplit jusqu'à l'étape courante, ce qui déclenche les
 * transitions du composant fourni sans changer son code. « Réduire les
 * animations » est géré par le CSS du composant (transitions coupées) : le
 * changement d'étape y est alors instantané.
 */
export default function BookingStepsAnime({ steps, current }: { steps: string[]; current: number }) {
  const [valeur, setValeur] = useState(0);
  useEffect(() => {
    // Laisse la première peinture poser l'état initial avant d'animer.
    const t = setTimeout(() => setValeur(current), 60);
    return () => clearTimeout(t);
  }, [current]);
  return <BookingSteps steps={steps} current={valeur} />;
}
