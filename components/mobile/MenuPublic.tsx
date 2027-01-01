"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import BasculeMode from "@/components/site/BasculeMode";
import Logo from "@/components/site/Logo";
import { seDeconnecter } from "@/lib/auth";
import { useProfilConnecte } from "@/lib/patient";
import s from "@/components/mobile/MenuPublic.module.css";

/**
 * Menu ☰ de la barre haute mobile — la navigation du *site* (pages
 * publiques), là où le tiroir de l'avatar porte celle du *compte*.
 *
 * Il est offert à tout le monde, connecté ou non : un visiteur n'a ni avatar
 * ni tabbar, c'était donc sa seule porte d'entrée vers À propos, la FAQ ou
 * l'inscription.
 */
const LIENS = [
  { href: "/", icone: "🏠", label: "Accueil" },
  { href: "/urgences", icone: "🚑", label: "Urgences" },
  { href: "/a-propos", icone: "ℹ️", label: "À propos" },
  { href: "/conseils-sante", icone: "🌿", label: "Conseils santé" },
  { href: "/blog", icone: "📰", label: "Blog" },
  { href: "/centre-aide", icone: "🛟", label: "Centre d’aide" },
];

export default function MenuPublic() {
  const { profil } = useProfilConnecte();
  const pathname = usePathname();
  const router = useRouter();

  // L'écran d'ouverture est porté par l'état : le menu se referme de lui-même
  // au changement d'URL, sans effet qui appellerait setState (interdit par
  // react-hooks/set-state-in-effect).
  const [etat, setEtat] = useState({ ouvert: false, chemin: pathname });
  const ouvert = etat.ouvert && etat.chemin === pathname;
  const fermer = useCallback(
    () => setEtat({ ouvert: false, chemin: pathname }),
    [pathname]
  );

  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermer();
    };
    document.addEventListener("keydown", surTouche);
    const debordement = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", surTouche);
      document.body.style.overflow = debordement;
    };
  }, [ouvert, fermer]);

  // Offert à tout le monde — visiteur, patient comme professionnel. C'est la
  // navigation du *site* (Accueil, Urgences, À propos, Blog, Centre d'aide),
  // là où le tiroir de l'avatar ne porte que celle du compte. Elle manquait
  // aux comptes pros sur les pages publiques : avec seulement leur tiroir de
  // compte, ils n'avaient aucune porte de retour vers l'accueil ou le blog.
  // La barre ne dépasse pas trois actions (cloche + avatar + ☰), comme chez
  // le patient : la recherche 🔎, seule quatrième action possible, ne paraît
  // que sur les écrans sans titre et jamais avec le ☰.

  return (
    <>
      <button
        type="button"
        className="tb-btn"
        aria-label="Menu du site"
        aria-haspopup="dialog"
        aria-expanded={ouvert}
        onClick={() => setEtat({ ouvert: true, chemin: pathname })}
      >
        <span className="tb-tirets" aria-hidden />
      </button>

      <div className={`tiroir-hote md:hidden${ouvert ? " ouvert" : ""}`} aria-hidden={!ouvert}>
        <button
          type="button"
          className="tiroir-voile"
          aria-label="Fermer le menu"
          tabIndex={ouvert ? 0 : -1}
          onClick={() => fermer()}
        />
        <div className="tiroir" role="dialog" aria-modal={ouvert} aria-label="Menu du site">
          <div className="tiroir-tete">
            <Logo hauteur={30} lien={null} />
            <button
              type="button"
              className="tb-btn"
              style={{ marginLeft: "auto" }}
              aria-label="Fermer le menu"
              tabIndex={ouvert ? 0 : -1}
              onClick={() => fermer()}
            >
              ✕
            </button>
          </div>

          <nav
            className={`tiroir-liens ${s.liens}${ouvert ? ` ${s.ouvert}` : ""}`}
            aria-label="Navigation du site"
          >
            {LIENS.map((l) => {
              const actif = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={actif ? "on" : undefined}
                  aria-current={actif ? "page" : undefined}
                  tabIndex={ouvert ? 0 : -1}
                >
                  <span className="i" aria-hidden>
                    {l.icone}
                  </span>
                  {l.label}
                </Link>
              );
            })}

            {/* Bascule clair/sombre — juste après « Conseils santé ». */}
            <BasculeMode variante="menu" />

            {/* Classe dédiée : `.tiroir-liens a` l'emporterait sur `.btn`
                (spécificité) et le bouton perdrait sa couleur. */}
            <Link href="/resultats" className="tiroir-cta" tabIndex={ouvert ? 0 : -1}>
              📅 Prendre rendez-vous
            </Link>

            <div className="tiroir-separateur" role="presentation" />

            {profil ? (
              <button
                type="button"
                className="tiroir-quitter"
                tabIndex={ouvert ? 0 : -1}
                onClick={async () => {
                  fermer();
                  const refus = await seDeconnecter();
                  if (refus) return window.alert(refus);
                  router.push("/");
                }}
              >
                <span className="i" aria-hidden>
                  ↩️
                </span>
                Se déconnecter
              </button>
            ) : (
              <Link href="/connexion" tabIndex={ouvert ? 0 : -1}>
                <span className="i" aria-hidden>
                  🔐
                </span>
                Se connecter
              </Link>
            )}
          </nav>
        </div>
      </div>
    </>
  );
}
