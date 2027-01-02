"use client";

/**
 * Barre de navigation à bulle flottante (anim 12 « Menu flottant »).
 *
 * Moteur d'animation repris TEL QUEL de la maquette fournie (ressort,
 * déformation du contour, fondu des icônes, glissement du doigt) : `barPath`,
 * `draw`, `tick` et la gestion du toucher ne sont pas modifiés, pas plus que
 * les durées et les courbes. Aucune dépendance d'animation.
 *
 * Adaptations au projet, et elles seules :
 *  - couleurs en tokens du thème (var(--…)) pour suivre la charte de chaque
 *    utilisateur ET le mode clair/sombre ;
 *  - icônes = composants du projet (passés via `items[].Icon`) ;
 *  - onglet actif fourni par l'appelant (`activeIndex`), dont la logique de
 *    surbrillance est plus fine que le `startsWith` par défaut (sous-pages) ;
 *  - chemin dessiné dès le rendu (pas de barre vide avant hydratation) ;
 *  - conteneur `md:hidden` + `data-barre-bas` (décale le chatbot au-dessus).
 *
 * C'est le composant PARTAGÉ : chaque rôle (patient, médecin, assistant,
 * établissement, admin) garde ses propres `items` ; seuls le design et
 * l'animation sont communs.
 */

import { useEffect, useRef, type ComponentType, type CSSProperties } from "react";
import { usePathname, useRouter } from "next/navigation";

export type NavItem = {
  label: string;
  href: string;
  Icon: ComponentType<{ size?: number; strokeWidth?: number; style?: CSSProperties }>;
  /** Affiche le point rouge */
  badge?: boolean;
};

// Palette Docteur 224, en tokens : suit la charte de l'utilisateur et le mode
// clair/sombre. Le bandeau reste un bloc de marque foncé (lisible sur fond
// clair comme sombre), la bulle un orbe teal lumineux.
//
// Rendu VERRE DÉPOLI : le corps du bandeau est une couche translucide floutée
// (backdrop-filter) découpée à la forme exacte de la barre (creux compris) ;
// par-dessus, un léger reflet en haut et le liseré teal. `--fnav-teinte` règle
// l'opacité de la teinte (plus bas = plus transparent). Repli propre si le
// navigateur ne gère pas backdrop-filter : la teinte translucide suffit.
const C = {
  glass: "color-mix(in srgb, var(--blue) var(--fnav-teinte, 68%), transparent)",
  sheenTop: "color-mix(in srgb, #ffffff 16%, transparent)",
  edgeTop: "var(--teal)",
  edgeBottom: "var(--blue-deep)",
  bubble: "radial-gradient(circle at 50% 22%, var(--teal), var(--blue) 72%)",
  rim: "var(--teal)",
  glow: "color-mix(in srgb, var(--teal) 50%, transparent)",
};

const H = 61; // hauteur de la barre
const R = 30.5; // rayon des coins
const DEPTH = 27.5; // profondeur du creux
const HALF = 46; // demi-largeur du creux
const PAD = 39; // centre du premier onglet

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Bord supérieur = coin arrondi et creux, fondus l'un dans l'autre. */
function barPath(w: number, cx: number) {
  const edge = (x: number) => {
    const d = Math.min(x, w - x);
    const corner = d < R ? R - Math.sqrt(R * R - (R - d) ** 2) : 0;
    const o = Math.abs(x - cx);
    const dip = o < HALF ? (DEPTH * (1 + Math.cos((Math.PI * o) / HALF))) / 2 : 0;
    const k = 14 * Math.min(1, corner / 7, dip / 7);
    const diff = Math.abs(corner - dip);
    const blend = k > 0 && diff < k ? (k - diff) ** 2 / (4 * k) : 0;
    return Math.min(R, Math.max(corner, dip) + blend);
  };
  const xs: number[] = [];
  const arc = (a: number) => R * (1 - Math.cos(((a / 20) * Math.PI) / 2));
  for (let a = 0; a <= 20; a++) xs.push(arc(a));
  for (let x = R + 1.5; x < w - R; x += 1.5) xs.push(x);
  for (let a = 20; a >= 0; a--) xs.push(w - arc(a));
  return (
    "M" +
    xs.map((x) => `${x.toFixed(2)} ${edge(x).toFixed(2)}`).join("L") +
    `A${R} ${R} 0 0 1 ${w - R} ${H}H${R}A${R} ${R} 0 0 1 0 ${R}Z`
  );
}

function indexFor(items: NavItem[], pathname: string) {
  let best = 0;
  items.forEach((it, i) => {
    const match = pathname === it.href || (it.href !== "/" && pathname.startsWith(it.href + "/"));
    if (match && it.href.length >= items[best].href.length) best = i;
  });
  return best;
}

const dot: CSSProperties = {
  position: "absolute", top: -3, right: -4, width: 8, height: 8, borderRadius: "50%",
  background: "var(--red)", boxShadow: "0 0 0 2px var(--blue)",
};

export default function FloatingNavBar({ items, activeIndex }: { items: NavItem[]; activeIndex?: number }) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const active = activeIndex ?? indexFor(items, pathname);

  const navRef = useRef<HTMLElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const glassRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  const showRef = useRef<(i: number) => void>(() => {});
  const goRef = useRef<(i: number) => void>(() => {});

  goRef.current = (i) => {
    showRef.current(i);
    if (i !== activeRef.current) router.push(items[i].href);
  };

  // Le menu suit la route (lien, bouton retour…)
  useEffect(() => {
    activeRef.current = active;
    showRef.current(active);
  }, [active]);

  // L'animation écrit directement dans le DOM : aucun re-render par image
  useEffect(() => {
    const nav = navRef.current!;
    const path = pathRef.current!;
    const glass = glassRef.current!;
    const bubble = bubbleRef.current!;
    const btns = Array.from(nav.querySelectorAll<HTMLButtonElement>("button"));
    const icos = Array.from(bubble.children) as HTMLElement[];
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const n = items.length;

    let w = 356, step = 69.5, shown = activeRef.current;
    let x = 0, v = 0, squash = 0, lift = 0, tilt = 0, raf = 0, last = 0;
    const center = (i: number) => PAD + i * step;

    const draw = () => {
      const dd = barPath(w, clamp(x, center(0), center(n - 1)));
      path.setAttribute("d", dd);
      // La couche verre dépoli épouse la même forme que la barre (creux compris)
      glass.style.clipPath = `path("${dd}")`;
      glass.style.setProperty("-webkit-clip-path", `path("${dd}")`);
      bubble.style.transform = `translate(${x}px,${-5 * lift}px) scale(${1 + 0.12 * squash},${1 - 0.13 * squash})`;
      btns.forEach((b, i) => {
        const d = Math.abs(x - center(i)) / step; // 0 = sous la bulle
        (b.children[0] as HTMLElement).style.opacity = String(clamp((d - 0.3) / 0.4, 0, 1));
        (b.children[1] as HTMLElement).style.transform = `translateY(${3 * clamp(1 - d, 0, 1)}px)`;
        icos[i].style.opacity = String(clamp(1 - d / 0.5, 0, 1));
        icos[i].style.transform = `rotate(${tilt}deg)`;
      });
    };

    const tick = (now: number) => {
      let t = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      const goal = center(shown);
      for (; t > 0; t -= 0.004) {
        const dt = Math.min(t, 0.004);
        v += (-420 * (x - goal) - 27 * v) * dt; // ressort : raideur 420, amorti 27
        x += v * dt;
        const s = clamp(Math.abs(v) / 260, 0, 1);
        squash += (s - squash) * dt * 28;
        lift += (s - lift) * dt * 13;
        tilt += (clamp(v / 22, -22, 22) - tilt) * dt * 16;
      }
      const done = Math.abs(x - goal) < 0.05 && Math.abs(v) < 1 && lift < 0.01 && Math.abs(tilt) < 0.1;
      if (done) {
        x = goal;
        v = squash = lift = tilt = 0;
      }
      draw();
      raf = done ? 0 : requestAnimationFrame(tick);
    };

    const show = (i: number) => {
      shown = i;
      if (still.matches) {
        x = center(i);
        draw();
      } else if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    showRef.current = show;

    // Toucher un onglet, ou glisser le doigt : la page change au relâchement
    let down = false;
    const at = (e: PointerEvent) =>
      clamp(Math.round((e.clientX - nav.getBoundingClientRect().left - PAD) / step), 0, n - 1);
    const onDown = (e: PointerEvent) => {
      if (e.button) return;
      down = true;
      nav.setPointerCapture(e.pointerId);
      show(at(e));
    };
    const onMove = (e: PointerEvent) => { if (down) show(at(e)); };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      down = false;
      goRef.current(at(e));
    };
    const onCancel = () => { down = false; show(activeRef.current); };
    nav.addEventListener("pointerdown", onDown);
    nav.addEventListener("pointermove", onMove);
    nav.addEventListener("pointerup", onUp);
    nav.addEventListener("pointercancel", onCancel);

    const ro = new ResizeObserver(() => {
      w = nav.clientWidth;
      step = (w - 2 * PAD) / (n - 1);
      btns.forEach((b, i) => {
        b.style.left = `${center(i) - step / 2}px`;
        b.style.width = `${step}px`;
      });
      x = center(shown);
      v = 0;
      draw();
    });
    ro.observe(nav);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      nav.removeEventListener("pointerdown", onDown);
      nav.removeEventListener("pointermove", onMove);
      nav.removeEventListener("pointerup", onUp);
      nav.removeEventListener("pointercancel", onCancel);
    };
  }, [items.length]);

  // Chemin initial (avant hydratation / premier effet) : évite une barre vide.
  const n0 = items.length;
  const w0 = 356;
  const step0 = n0 > 1 ? (w0 - 2 * PAD) / (n0 - 1) : 0;
  const d0 = barPath(w0, PAD + active * step0);

  return (
    <div
      className="md:hidden"
      data-barre-bas
      style={{
        position: "fixed", left: 12, right: 12, zIndex: 50, pointerEvents: "none",
        bottom: "calc(16px + env(safe-area-inset-bottom))",
      }}
    >
      <nav
        ref={navRef}
        aria-label="Navigation principale"
        style={{
          position: "relative", maxWidth: 356, height: H, margin: "0 auto", pointerEvents: "auto",
          touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none", cursor: "pointer",
          WebkitTapHighlightColor: "transparent", // pas de rectangle au toucher sur Android
        }}
      >
        {/* Corps verre dépoli : teinte translucide + flou d'arrière-plan,
            découpé à la forme exacte de la barre (clip-path mis à jour par draw). */}
        <div
          ref={glassRef}
          aria-hidden
          style={{
            position: "absolute", inset: 0, pointerEvents: "none", background: C.glass,
            backdropFilter: "blur(14px) saturate(1.3)", WebkitBackdropFilter: "blur(14px) saturate(1.3)",
            clipPath: `path("${d0}")`, WebkitClipPath: `path("${d0}")`,
          } as CSSProperties}
        />

        <svg aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
          <defs>
            <linearGradient id="fnavSheen" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor={C.sheenTop} />
              <stop offset="0.45" stopColor="transparent" />
            </linearGradient>
            <linearGradient id="fnavEdge" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor={C.edgeTop} />
              <stop offset="1" stopColor={C.edgeBottom} />
            </linearGradient>
          </defs>
          <path ref={pathRef} d={d0} fill="url(#fnavSheen)" stroke="url(#fnavEdge)" />
        </svg>

        {items.map(({ label, Icon, badge }, i) => (
          <button
            key={label}
            type="button"
            aria-label={badge ? `${label}, du nouveau` : label}
            aria-current={i === active ? "page" : undefined}
            onClick={(e) => { if (e.detail === 0) goRef.current(i); }} // clavier
            style={{
              position: "absolute", top: 0, height: H, padding: 0, border: 0, background: "none",
              color: "#eefaf7", cursor: "pointer", WebkitTapHighlightColor: "transparent",
            }}
          >
            <span style={{ position: "absolute", top: 14, left: "50%", marginLeft: -9 }}>
              <Icon size={18} strokeWidth={2.1} style={{ display: "block" }} />
              {badge && <span style={dot} />}
            </span>
            <span
              style={{
                position: "absolute", top: 38, left: 0, right: 0, textAlign: "center",
                whiteSpace: "nowrap", fontSize: "clamp(9.5px, 3.05vw, 11px)", lineHeight: 1, fontWeight: 600,
              }}
            >
              {label}
            </span>
          </button>
        ))}

        <div
          ref={bubbleRef}
          aria-hidden
          style={{
            position: "absolute", left: -24.5, top: -23, width: 49, height: 49, boxSizing: "border-box",
            borderRadius: "50%", pointerEvents: "none", color: "#f2fffb", background: C.bubble,
            border: `1px solid ${C.rim}`, boxShadow: `0 0 15px 1px ${C.glow}, 0 5px 14px ${C.glow}`,
          }}
        >
          {items.map(({ label, Icon, badge }) => (
            <div key={label} style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", opacity: 0 }}>
              <span style={{ position: "relative", display: "block" }}>
                <Icon size={19} strokeWidth={2.1} style={{ display: "block" }} />
                {badge && <span style={dot} />}
              </span>
            </div>
          ))}
        </div>
      </nav>
    </div>
  );
}
