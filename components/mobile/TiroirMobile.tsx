"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { LIBELLE_ROLE, RACCOURCIS_PATIENT, menuDuRole, type EntreeMenu } from "@/components/mobile/menus-roles";
import BasculeMode from "@/components/site/BasculeMode";
import { seDeconnecter } from "@/lib/auth";
import { useDroitsAdmin } from "@/lib/admin";
import { useContextePro } from "@/lib/pro";
import { useEtablissementConnecte } from "@/lib/etablissement";
import { aPermission, PERMISSION_PAR_ROUTE } from "@/lib/permissions-admin";
import type { ProfilConnecte } from "@/lib/patient";
import PastilleProfil from "@/components/mobile/PastilleProfil";

/**
 * Tiroir de navigation mobile — le menu complet du rôle connecté, ouvert par
 * l'avatar de la barre haute. Il existe parce que la tabbar ne porte que 4
 * destinations : sans lui, la moitié des écrans de chaque espace (visibles
 * dans la sidebar web) n'étaient atteignables que par des pages « hub ».
 *
 * Les entrées sont le miroir des sidebars (components/mobile/menus-roles.ts).
 */
export default function TiroirMobile({
  ouvert,
  fermer,
  profil,
}: {
  ouvert: boolean;
  fermer: () => void;
  profil: ProfilConnecte;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { panneau, glissement } = useGlissementFermeture(fermer, ouvert);
  const { role, groupes } = menuDuRole(profil.role);
  const initiales = `${profil.prenom.charAt(0)}${profil.nom.charAt(0)}`.toUpperCase() || "?";

  // Miroir de la barre latérale web : un administrateur ne voit que les
  // sections que ses permissions lui ouvrent (migration 0043).
  const { droits, chargement: chargementDroits } = useDroitsAdmin(role === "admin");
  // Assistant(e) : le médecin décide quelles entrées sont visibles. Le
  // contexte renvoie des valeurs neutres hors espace pro — inoffensif ici.
  const ctxPro = useContextePro();

  const entreeVisible = (e: EntreeMenu) => {
    const requiseAdmin = PERMISSION_PAR_ROUTE[e.href];
    const okAdmin = !requiseAdmin || chargementDroits || aPermission(droits, requiseAdmin);
    const okAssistant = !e.permission || ctxPro.chargement || ctxPro.permissions[e.permission];
    return okAdmin && okAssistant;
  };

  // Complément affiché sous le rôle, dans l'en-tête : l'établissement pour le
  // médecin (quand il est renseigné), le médecin de rattachement pour
  // l'assistant(e), le téléphone pour les autres rôles (comportement d'avant).
  const complementEntete = (() => {
    if (role === "medecin") {
      const etab = ctxPro.medecin?.etablissementNom?.trim();
      return etab ? ` · ${etab}` : "";
    }
    if (role === "assistant") {
      const m = ctxPro.medecin;
      return m ? ` · Rattaché à ${m.civilite} ${m.prenom.charAt(0)}. ${m.nom}` : "";
    }
    return profil.telephone ? ` · ${profil.telephone}` : "";
  })();

  const avecReglagesTitre = role === "medecin" || role === "assistant" || role === "etablissement";

  // Fermeture au changement d'écran : sans cela, le tiroir resterait ouvert
  // par-dessus la page d'arrivée après un clic sur un lien.
  useEffect(() => {
    if (ouvert) fermer();
    // `fermer` est stable côté appelant ; on ne réagit qu'au changement d'URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Échap, fond de page figé, et focus amené dans le tiroir.
  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermer();
      if (e.key === "Tab") piegerFocus(e, panneau.current);
    };
    document.addEventListener("keydown", surTouche);
    const debordement = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panneau.current?.querySelector<HTMLElement>("[data-focus-initial]")?.focus();
    return () => {
      document.removeEventListener("keydown", surTouche);
      document.body.style.overflow = debordement;
    };
  }, [ouvert, fermer, panneau]);

  return (
    <div className={`tiroir-hote md:hidden${ouvert ? " ouvert" : ""}`} aria-hidden={!ouvert}>
      <button
        type="button"
        className="tiroir-voile"
        aria-label="Fermer le menu"
        tabIndex={ouvert ? 0 : -1}
        onClick={fermer}
      />
      <div
        ref={panneau}
        className="tiroir"
        role="dialog"
        aria-modal={ouvert}
        aria-label="Menu"
        {...glissement}
      >
        <div className="tiroir-tete">
          <span className="tb-avatar" aria-hidden>
            <PastilleProfil photo={profil.photoUrl} initiales={initiales} />
          </span>
          <div className="tiroir-qui">
            <b>
              {profil.prenom} {profil.nom}
            </b>
            <small>
              {LIBELLE_ROLE[role]}
              {role === "etablissement" ? <ComplementEtablissement /> : complementEntete}
            </small>
          </div>
          <button
            type="button"
            className="tb-btn"
            aria-label="Fermer le menu"
            data-focus-initial
            tabIndex={ouvert ? 0 : -1}
            onClick={fermer}
          >
            ✕
          </button>
        </div>

        <nav className="tiroir-liens" aria-label={`Menu ${LIBELLE_ROLE[role]}`}>
          {groupes.map((groupe, idx) => {
            const visibles = groupe.entrees.filter(entreeVisible);
            if (visibles.length === 0) return null;
            return (
              <div className="tiroir-groupe" key={groupe.titre ?? idx}>
                {groupe.titre && <p className="tiroir-titre">{groupe.titre}</p>}
                {visibles.map((e) => {
                  const actif = pathname === e.href || pathname.startsWith(`${e.href}/`);
                  return (
                    <Link
                      key={e.href}
                      href={e.href}
                      className={actif ? "on" : undefined}
                      aria-current={actif ? "page" : undefined}
                      tabIndex={ouvert ? 0 : -1}
                    >
                      <span className="i" aria-hidden>
                        {e.icone}
                      </span>
                      {e.label}
                    </Link>
                  );
                })}
              </div>
            );
          })}

          {role === "patient" && (
            <>
              <div className="tiroir-separateur" role="presentation" />
              {RACCOURCIS_PATIENT.map((e) => (
                <Link key={e.href} href={e.href} tabIndex={ouvert ? 0 : -1}>
                  <span className="i" aria-hidden>
                    {e.icone}
                  </span>
                  {e.label}
                </Link>
              ))}
            </>
          )}

          <div className="tiroir-separateur" role="presentation" />
          {avecReglagesTitre && <p className="tiroir-titre">Réglages</p>}
          {/* Sélecteur de langue : décoratif, comme le « FR ⌄ » du TopNav web. */}
          <div className="tiroir-info">
            <span className="i" aria-hidden>
              🌐
            </span>
            Langue
            <b>Français</b>
          </div>
          {/* Bascule clair/sombre — juste avant « Déconnexion ». */}
          <BasculeMode variante="menu" />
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
            Déconnexion
          </button>
        </nav>
      </div>
    </div>
  );
}

/**
 * Complément d'en-tête pour l'établissement : son nom. Isolé dans un composant
 * pour que `useEtablissementConnecte` (qui interroge la base) ne soit monté que
 * lorsqu'un établissement ouvre le tiroir, et non sur chaque page mobile.
 */
function ComplementEtablissement() {
  const { etablissement } = useEtablissementConnecte();
  const nom = etablissement?.nomCourt;
  return <>{nom ? ` · ${nom}` : ""}</>;
}

/** Garde la tabulation à l'intérieur du tiroir tant qu'il est ouvert. */
function piegerFocus(e: KeyboardEvent, panneau: HTMLElement | null) {
  if (!panneau) return;
  const focalisables = panneau.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  if (focalisables.length === 0) return;
  const premier = focalisables[0];
  const dernier = focalisables[focalisables.length - 1];
  if (e.shiftKey && document.activeElement === premier) {
    e.preventDefault();
    dernier.focus();
  } else if (!e.shiftKey && document.activeElement === dernier) {
    e.preventDefault();
    premier.focus();
  }
}

/**
 * Fermeture au glissement vers la droite. La translation est écrite
 * directement sur le nœud pendant le geste : suivre le doigt par un état
 * React re-rendrait le tiroir à chaque pixel.
 *
 * Le hook porte lui-même la référence du panneau et la rend à l'appelant :
 * écrire dans un ref reçu en argument est refusé par react-hooks/immutability.
 */
function useGlissementFermeture(fermer: () => void, ouvert: boolean) {
  const panneau = useRef<HTMLDivElement | null>(null);
  const depart = useRef<number | null>(null);

  const finir = (annuler: boolean) => {
    const noeud = panneau.current;
    if (!noeud) return;
    noeud.style.transition = "";
    noeud.style.transform = "";
    depart.current = null;
    if (!annuler) fermer();
  };

  const glissement = {
    onTouchStart: (e: React.TouchEvent) => {
      if (!ouvert) return;
      depart.current = e.touches[0].clientX;
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (depart.current === null || !panneau.current) return;
      const ecart = e.touches[0].clientX - depart.current;
      if (ecart <= 0) return; // vers la gauche : rien à fermer
      panneau.current.style.transition = "none";
      panneau.current.style.transform = `translateX(${ecart}px)`;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (depart.current === null) return;
      const ecart = (e.changedTouches[0]?.clientX ?? depart.current) - depart.current;
      finir(ecart <= 70);
    },
    onTouchCancel: () => finir(true),
  };

  return { panneau, glissement };
}
