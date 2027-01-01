"use client";

import { useEffect, useRef, useState } from "react";
import s from "./CalendarButton.module.css";

type Props = {
  title: string;
  /** Début et fin au format ISO */
  start: string;
  end: string;
  place?: string;
  /** Logique de téléchargement déjà en place ; si fournie, remplace le .ics interne (l'animation reste). */
  onAdd?: () => void;
};

const stamp = (iso: string | Date) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");
const clean = (t: string) => t.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

export default function CalendarButton({ title, start, end, place = "", onAdd }: Props) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function add() {
    if (onAdd) { onAdd(); marquerFait(); return; }
    // Fichier .ics : lu par Google Agenda, Samsung, Apple et Outlook
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Docteur 224//FR", "BEGIN:VEVENT",
      `UID:${stamp(start)}-${encodeURIComponent(title).slice(0, 40)}@docteur224.com`,
      `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
      `SUMMARY:${clean(title)}`, `LOCATION:${clean(place)}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT2H", `DESCRIPTION:${clean(title)}`, "END:VALARM",
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "rendez-vous-docteur224.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);

    marquerFait();
  }

  function marquerFait() {
    setDone(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 4000);
  }

  return (
    <button type="button" className={done ? `${s.btn} ${s.done}` : s.btn} onClick={add}>
      <svg className={s.icon} viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4.500" width="18" height="16.500" rx="3" />
        <path className={s.top} d="M8 2.500v4M16 2.500v4M3 9.500h18" />
        <path className={s.plus} d="M12 12v6M9 15h6" />
        <path className={s.check} d="m8 15 3 3 5-5.500" pathLength={1} />
      </svg>
      <span role="status">{done ? "Fichier prêt : ouvrez-le" : "Ajouter à mon agenda"}</span>
    </button>
  );
}
