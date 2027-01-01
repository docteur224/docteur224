"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import s from "./SlotTaken.module.css";

export type FreeSlot = { id: string; day: string; time: string };

type Props = {
  /** L'heure perdue, ex. « 08:30 » */
  time: string;
  /** Les créneaux libres les plus proches, relus sur le serveur (3 au plus) */
  slots: FreeSlot[];
  onPick: (slot: FreeSlot) => void;
  onSeeAll: () => void;
};

export default function SlotTaken({ time, slots, onPick, onSeeAll }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  // Le lecteur d'écran et le clavier arrivent directement sur le message
  useEffect(() => title.current?.focus(), []);

  return (
    <section className={s.box}>
      <div className={s.lost} aria-hidden="true">
        <span>{time}<i /></span>
      </div>
      <h2 ref={title} tabIndex={-1}>Le créneau de {time} vient d&apos;être pris</h2>
      <p>{slots.length ? "Votre rendez-vous n'est pas encore réservé. Voici les horaires libres les plus proches :" : "Votre rendez-vous n'est pas encore réservé. Il n'y a plus d'horaire proche ce jour-là."}</p>
      {slots.length > 0 && (
        <ul>
          {slots.slice(0, 3).map((slot, i) => (
            <li key={slot.id} style={{ "--i": i } as CSSProperties}>
              <button type="button" onClick={() => onPick(slot)}>
                <small>{slot.day}</small>
                <b>{slot.time}</b>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className={s.all} onClick={onSeeAll}>Voir tous les créneaux</button>
    </section>
  );
}
