"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { LIENS_SITE, MENU_ADMIN, type EntreeMenuAdmin } from "@/components/admin/menu-admin";
import { Avatar, Bouton, BoutonIcone, BoutonLien, EtatVide } from "@/components/vitalis/base";
import { CroixFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Menu, Popover } from "@/components/vitalis/flottants";
import {
  Bell, CalendarCheck, CalendarX, Calendar, ChevronRight, CircleCheck, CircleHelp, CircleUser,
  ExternalLink, FileText, Globe, LogOut, Mail, Menu as IconeMenu, Moon, PanelLeftClose,
  PanelLeftOpen, RefreshCw, Star, Sun, TriangleAlert, type Icone,
} from "@/components/vitalis/icones";
import { seDeconnecter } from "@/lib/auth";
import { useCompteursMenu, viderCompteurs } from "@/lib/compteurs-admin";
import { basculerMode, instantaneMode, instantaneModeServeur, sAbonnerMode } from "@/lib/mode-affichage";
import { ilYA, useNotifications } from "@/lib/notifications";
import { useProfilConnecte } from "@/lib/patient";
import { basculerPliage, instantanePliage, instantanePliageServeur, sAbonnerPliage } from "@/lib/pliage-menu";

/*
 * Ossature de la console : barre latérale, en-tête unique et tiroir de menu.
 *
 *   ≥ 1200 px     barre ouverte (248 px), que l'on peut réduire (68 px) ;
 *   768 à 1199    barre réduite, le menu complet s'ouvre en tiroir ;
 *   < 768 px      menu en tiroir, plus la barre d'onglets du bas.
 *
 * La largeur se décide en CSS (`data-sidebar` sur <html>, posé avant la
 * première peinture) : aucun saut au chargement.
 */

const classeur = "/Docteur224_Logos_vectoriels/docteur224-";

/** Versions claire et sombre ; `lazy` ne charge que celle qui s'affiche. */
export function LogoConsole({ dessin, className, largeur, hauteur }: {
  dessin: "horizontal" | "symbole";
  className?: string;
  largeur: number;
  hauteur: number;
}) {
  return (["clair", "sombre"] as const).map((fond) => (
    // SVG local : next/image ne l'optimiserait pas.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={fond} alt="" width={largeur} height={hauteur} loading="lazy"
      src={`${classeur}${dessin}${fond === "sombre" ? "-fond-sombre" : ""}.svg`}
      className={`vt-logo-${fond}${className ? ` ${className}` : ""}`}
    />
  ));
}

/** Ferme réellement la session ; la garde de la console mène alors à la connexion. */
export function useDeconnexion() {
  const router = useRouter();
  return async () => {
    await seDeconnecter();
    viderCompteurs();
    router.push("/");
  };
}

function useMode() {
  const sombre = useSyncExternalStore(sAbonnerMode, instantaneMode, instantaneModeServeur) === "dark";
  return { icone: sombre ? Sun : Moon, libelle: sombre ? "Passer en mode clair" : "Passer en mode sombre" };
}

/* ---- Liens du menu ----------------------------------------------------------- */

function LiensMenu({ liens, auClic }: { liens: EntreeMenuAdmin[]; auClic?: () => void }) {
  const pathname = usePathname();
  const compteurs = useCompteursMenu();
  const deconnecter = useDeconnexion();
  const sections = [...new Set(liens.map((l) => l.section))];
  return sections.map((section, i) => (
    <div key={section} role="group" aria-label={section}>
      <p className="vt-nav-titre" aria-hidden="true"><span>{section}</span></p>
      {liens.filter((l) => l.section === section).map(({ href, icone: Pictogramme, label }) => {
        const nombre = compteurs[href] ?? 0;
        return (
          <Link
            key={href} href={href} className="vt-nav-lien" onClick={auClic}
            aria-current={pathname === href ? "page" : undefined} data-infobulle={label}
          >
            <Pictogramme />
            <span className="vt-nav-libelle" data-libelle>{label}</span>
            {nombre > 0 && (
              <span className="vt-compteur">
                {nombre > 99 ? "99+" : nombre}
                <span className="vt-cache"> en attente</span>
              </span>
            )}
          </Link>
        );
      })}
      {i === sections.length - 1 && (
        <button type="button" className="vt-nav-lien" data-infobulle="Déconnexion" onClick={deconnecter}>
          <LogOut />
          <span className="vt-nav-libelle" data-libelle>Déconnexion</span>
        </button>
      )}
    </div>
  ));
}

export function BarreConsole({ liens }: { liens: EntreeMenuAdmin[] }) {
  return (
    <aside className="vt-barre" id="menu-console">
      <Link href="/espace-admin" className="vt-barre-logo" aria-label="Docteur 224, tableau de bord">
        <LogoConsole dessin="horizontal" className="vt-logo-long" largeur={150} hauteur={44} />
        <LogoConsole dessin="symbole" className="vt-logo-court" largeur={32} hauteur={42} />
      </Link>
      <nav className="vt-nav" aria-label="Menu de la console">
        <LiensMenu liens={liens} />
      </nav>
    </aside>
  );
}

/** Menu complet, avec les liens que l'en-tête n'a pas la place de montrer. */
function TiroirMenu({ liens, onFermer }: { liens: EntreeMenuAdmin[]; onFermer: () => void }) {
  const mode = useMode();
  const Mode = mode.icone;
  return (
    <Fenetre
      format="menu"
      titre="Menu de la console"
      onFermer={onFermer}
      enTete={
        <div className="vt-tiroir-tete">
          <LogoConsole dessin="horizontal" largeur={143} hauteur={42} />
          <CroixFermer libelle="Fermer le menu" />
        </div>
      }
    >
      <nav aria-label="Menu de la console"><LiensMenu liens={liens} auClic={onFermer} /></nav>
      <nav aria-label="Site public">
        <p className="vt-nav-titre" aria-hidden="true">Site public</p>
        {[...LIENS_SITE, { href: "/centre-aide", label: "Centre d’aide" }].map((l) => (
          <Link key={l.href} href={l.href} className="vt-nav-lien">
            {l.href === "/centre-aide" ? <CircleHelp /> : <ExternalLink />}
            {l.label}
          </Link>
        ))}
      </nav>
      <p className="vt-nav-titre">Affichage</p>
      <button type="button" className="vt-nav-lien" onClick={basculerMode}><Mode />{mode.libelle}</button>
      <p className="vt-nav-lien vt-inerte"><Globe />Langue : français</p>
    </Fenetre>
  );
}

/* ---- En-tête -------------------------------------------------------------------- */

export function EnTeteConsole({ liens }: { liens: EntreeMenuAdmin[] }) {
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const plie = useSyncExternalStore(sAbonnerPliage, instantanePliage, instantanePliageServeur) === "plie";
  const mode = useMode();
  const page = MENU_ADMIN.find((l) => l.href === pathname);

  return (
    <header className="vt-entete">
      <BoutonIcone
        libelle={plie ? "Déplier le menu" : "Réduire le menu"} icone={plie ? PanelLeftOpen : PanelLeftClose}
        className="vt-large" aria-expanded={!plie} aria-controls="menu-console" onClick={basculerPliage}
      />
      <BoutonIcone
        libelle="Ouvrir le menu" icone={IconeMenu} className="vt-pas-large"
        aria-haspopup="dialog" onClick={() => setMenu(true)}
      />
      <Link href="/espace-admin" className="vt-entete-logo" aria-label="Docteur 224, tableau de bord">
        <LogoConsole dessin="horizontal" largeur={143} hauteur={42} />
      </Link>
      <nav className="vt-fil" aria-label="Fil d’Ariane">
        <ol>
          {page && <li>{page.section}<ChevronRight taille={16} /></li>}
          <li aria-current="page">{page?.label ?? "Plus"}</li>
        </ol>
      </nav>

      <div className="vt-entete-droite">
        <span className="vt-md">
          <Menu
            libelle="Pages du site public"
            entrees={LIENS_SITE.map((l) => ({ libelle: l.label, href: l.href }))}
            declencheur={(props) => (
              <Bouton niveau="tertiaire" className="vt-btn-entete" icone={ExternalLink} aria-label="Voir le site" data-infobulle="Voir le site" {...props}>
                <span className="vt-large" data-libelle>Voir le site</span>
              </Bouton>
            )}
          />
        </span>
        <BoutonLien niveau="tertiaire" className="vt-btn-entete vt-md" icone={CircleHelp} href="/centre-aide" aria-label="Centre d’aide" data-infobulle="Centre d’aide">
          <span className="vt-large" data-libelle>Centre d’aide</span>
        </BoutonLien>
        {/* Une seule langue existe : c'est une indication, pas un bouton. */}
        <span className="vt-langue vt-md">
          <Globe taille={16} /><span aria-hidden="true">FR</span><span className="vt-cache">Langue : français</span>
        </span>
        <BoutonIcone libelle={mode.libelle} icone={mode.icone} className="vt-md" onClick={basculerMode} />
        <Notifications />
        <Compte />
      </div>
      {menu && <TiroirMenu liens={liens} onFermer={() => setMenu(false)} />}
    </header>
  );
}

const ICONE_PAR_TYPE: [prefixe: string, icone: Icone][] = [
  ["rdv_annule", CalendarX],
  ["rdv_confirme", CalendarCheck],
  ["rdv_reprogramme", RefreshCw],
  ["rdv_", Calendar],
  ["avis_", Star],
  ["compte_valide", CircleCheck],
  ["compte_refuse", TriangleAlert],
  ["document", FileText],
  ["invitation_", Mail],
  ["transmission", Mail],
  ["demande_conseiller", Mail],
];

/** Même source et mêmes actions que la cloche des autres espaces. */
function Notifications() {
  const router = useRouter();
  const { profil } = useProfilConnecte();
  const { notifications, nonLues, marquerLue, toutMarquerLu } = useNotifications();
  if (!profil) return null;
  const libelle = nonLues > 0 ? `Notifications, ${nonLues} non lue${nonLues > 1 ? "s" : ""}` : "Notifications";
  return (
    <Popover
      libelle="Notifications"
      declencheur={(props) => (
        <BoutonIcone libelle={libelle} icone={Bell} className="vt-ancre" {...props}>
          {nonLues > 0 && <span className="vt-pastille-non-lues" aria-hidden="true">{nonLues > 9 ? "9+" : nonLues}</span>}
        </BoutonIcone>
      )}
    >
      {(fermer) => (
        <>
          <div className="vt-popover-tete">
            Notifications
            {nonLues > 0 && <Bouton niveau="tertiaire" petit onClick={toutMarquerLu}>Tout marquer lu</Bouton>}
          </div>
          <div className="vt-popover-corps">
            {notifications.length === 0 ? (
              <EtatVide icone={Bell} titre="Aucune notification">
                Les événements qui vous concernent s’afficheront ici.
              </EtatVide>
            ) : (
              notifications.map((n) => {
                const Pictogramme = ICONE_PAR_TYPE.find(([p]) => n.type.startsWith(p))?.[1] ?? Bell;
                return (
                  <button
                    key={n.id} type="button" className="vt-notif"
                    onClick={() => {
                      marquerLue(n.id);
                      fermer();
                      if (n.lien) router.push(n.lien);
                    }}
                  >
                    <Pictogramme />
                    <span className="vt-ligne-texte">
                      <b>{n.titre}</b>
                      {n.corps && <span className="vt-meta vt-bloc">{n.corps}</span>}
                      <time dateTime={n.creeLe} className="vt-meta vt-bloc">{ilYA(n.creeLe)}</time>
                    </span>
                    {!n.lu && <span className="vt-notif-point"><span className="vt-cache">Non lue</span></span>}
                  </button>
                );
              })
            )}
          </div>
        </>
      )}
    </Popover>
  );
}

function Compte() {
  const { profil } = useProfilConnecte();
  const deconnecter = useDeconnexion();
  const nom = profil ? `${profil.prenom} ${profil.nom}`.trim() : "";
  return (
    <Menu
      libelle="Compte"
      entete={nom && <p className="vt-menu-entete">Connecté : <b>{nom}</b></p>}
      entrees={[
        { libelle: "Mon compte", icone: CircleUser, href: "/espace-admin/mon-compte" },
        { libelle: "Déconnexion", icone: LogOut, action: deconnecter },
      ]}
      declencheur={(props) => (
        <button type="button" className="vt-compte" aria-label="Compte administrateur" {...props}>
          <Avatar nom={nom || "Docteur Administrateur"} />
          <span className="vt-compte-nom">
            <span className="vt-fort">Administrateur</span>
            <span className="vt-meta">Docteur 224</span>
          </span>
        </button>
      )}
    />
  );
}
