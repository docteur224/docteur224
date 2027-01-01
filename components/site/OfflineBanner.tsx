"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import s from "./OfflineBanner.module.css";

function subscribe(update: () => void) {
  addEventListener("online", update);
  addEventListener("offline", update);
  return () => {
    removeEventListener("online", update);
    removeEventListener("offline", update);
  };
}

export default function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const [was, setWas] = useState(true);
  const [back, setBack] = useState(false);

  if (online !== was) {
    setWas(online);
    setBack(online); // vert seulement si l'on revient d'une coupure
  }

  useEffect(() => {
    if (!back) return;
    const t = setTimeout(() => setBack(false), 2200);
    return () => clearTimeout(t);
  }, [back]);

  const shown = !online || back;
  return (
    <div className={`${s.banner} ${shown ? s.shown : ""} ${online ? s.online : ""}`} role="status">
      <i className={s.dot} aria-hidden="true" />
      <span>{!shown ? "" : online ? "Connexion rétablie" : "Hors ligne. Vérifiez votre connexion."}</span>
    </div>
  );
}
