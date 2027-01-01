"use client";

import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import s from "./PhotoGallery.module.css";

type Photo = { src: string; alt: string };

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Images clés pour passer de la miniature (recadrée) à la photo entière */
function frames(thumb: DOMRect, full: DOMRect): Keyframe[] {
  const k = Math.max(thumb.width / full.width, thumb.height / full.height);
  const x = thumb.left + thumb.width / 2 - (full.left + full.width / 2);
  const y = thumb.top + thumb.height / 2 - (full.top + full.height / 2);
  const cx = Math.max(0, (full.width - thumb.width / k) / 2);
  const cy = Math.max(0, (full.height - thumb.height / k) / 2);
  return [
    { transform: `translate(${x}px, ${y}px) scale(${k})`, clipPath: `inset(${cy}px ${cx}px round ${14 / k}px)` },
    { transform: "none", clipPath: "inset(0px 0px round 0px)" },
  ];
}

export default function PhotoGallery({ photos }: { photos: Photo[] }) {
  const [at, setAt] = useState<number | null>(null);
  const thumbs = useRef<(HTMLButtonElement | null)[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const opening = useRef(false);
  const drag = useRef<number | null>(null);

  useLayoutEffect(() => {
    const d = dialog.current;
    if (at === null || !d) return;
    if (!d.open) d.showModal();
    if (!opening.current) return;
    opening.current = false;
    const img = image.current!;
    const run = () => {
      const t = thumbs.current[at];
      if (t && !calm()) img.animate(frames(t.getBoundingClientRect(), img.getBoundingClientRect()), { duration: 360, easing: "cubic-bezier(.2, .85, .25, 1)" });
    };
    if (img.complete) run(); else img.addEventListener("load", run, { once: true });
  }, [at]);

  async function close() {
    const d = dialog.current, img = image.current;
    if (at === null || !d || !img) return;
    const t = thumbs.current[at];
    if (t && !calm()) {
      const now = getComputedStyle(img).transform;
      const [small] = frames(t.getBoundingClientRect(), (img.style.transform = "", img.getBoundingClientRect()));
      d.classList.add(s.leaving);
      await img.animate([{ transform: now, clipPath: "inset(0px 0px round 0px)" }, small], { duration: 280, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" }).finished;
      d.classList.remove(s.leaving);
    }
    d.style.removeProperty("--dim");
    d.close();
    setAt(null);
    t?.focus({ preventScroll: true });
  }

  const step = (n: number) => setAt((i) => (i === null ? i : (i + n + photos.length) % photos.length));

  function down(e: PointerEvent<HTMLImageElement>) {
    drag.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLImageElement>) {
    if (drag.current === null) return;
    const y = Math.max(0, e.clientY - drag.current);
    e.currentTarget.style.transform = `translateY(${y}px) scale(${1 - Math.min(0.25, y / 1400)})`;
    dialog.current?.style.setProperty("--dim", String(1 - Math.min(0.8, y / 420)));
  }
  function up(e: PointerEvent<HTMLImageElement>) {
    if (drag.current === null) return;
    const y = e.clientY - drag.current;
    drag.current = null;
    if (y > 90) return void close();
    const img = e.currentTarget;
    const from = getComputedStyle(img).transform;
    img.style.transform = "";
    dialog.current?.style.removeProperty("--dim");
    if (!calm()) img.animate([{ transform: from }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.3, 1.3, .4, 1)" });
  }

  return (
    <>
      <div className={s.grid}>
        {photos.map((p, i) => (
          <button key={p.src} ref={(el) => { thumbs.current[i] = el; }} type="button" aria-label={`Agrandir : ${p.alt}`} onClick={() => { opening.current = true; setAt(i); }}>
            <img src={p.src} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <dialog
        ref={dialog}
        className={s.view}
        aria-label="Photo"
        onCancel={(e) => { e.preventDefault(); void close(); }}
        onKeyDown={(e) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); }}
      >
        <div className={s.shade} onClick={() => void close()} />
        {at !== null && (
          <>
            <img ref={image} src={photos[at].src} alt={photos[at].alt} draggable={false} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
            <div className={s.tools}>
              <button type="button" onClick={() => step(-1)} aria-label="Photo précédente" hidden={photos.length < 2}>‹</button>
              <span>{at + 1} / {photos.length}</span>
              <button type="button" onClick={() => step(1)} aria-label="Photo suivante" hidden={photos.length < 2}>›</button>
              <button type="button" onClick={() => void close()} aria-label="Fermer">✕</button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
