"use client";

import { useEffect, useRef, useState } from "react";
import s from "./CopyLink.module.css";

export default function CopyLink({ url }: { url: string }) {
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    let next: "done" | "error" = "done";
    try { await navigator.clipboard.writeText(url); } catch { next = "error"; }
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2200);
  }

  return (
    <button type="button" className={`${s.btn} ${s[state]}`} onClick={copy}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <g className={s.link}><path d="M10 14a4.500 4.500 0 0 0 6.400 0l3-3a4.500 4.500 0 0 0-6.400-6.400l-1 1" /><path d="M14 10a4.500 4.500 0 0 0-6.400 0l-3 3a4.500 4.500 0 0 0 6.400 6.400l1-1" /></g>
        <path className={s.tick} pathLength={1} d="m5 12.500 4.500 4.500L19 7" />
      </svg>
      <span className={s.words} role="status">
        <span key={state}>{state === "done" ? "Lien copié" : state === "error" ? "Copie refusée" : "Copier le lien"}</span>
      </span>
    </button>
  );
}
