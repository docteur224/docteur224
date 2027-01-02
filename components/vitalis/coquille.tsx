"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createElement, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import TabBarMobile from "@/components/mobile/TabBarMobile";
import { Avatar, Bouton, BoutonIcone, BoutonLien, EtatErreur, EtatVide } from "@/components/vitalis/base";
import { CroixFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Infobulles, Menu, Popover, type EntreeFlottante } from "@/components/vitalis/flottants";
import {
  Bell, CalendarCheck, CalendarX, Calendar, ChevronRight, CircleCheck, CircleHelp,
  ExternalLink, FileText, Globe, LogOut, Mail, Menu as IconeMenu, Moon, PanelLeftClose,
  PanelLeftOpen, RefreshCw, Star, Sun, TriangleAlert, type Icone,
} from "@/components/vitalis/icones";
import { notifier, ZoneNotifications } from "@/components/vitalis/notifications";
import { seDeconnecter } from "@/lib/auth";
import { basculerMode, instantaneMode, instantaneModeServeur, sAbonnerMode } from "@/lib/mode-affichage";
import { revealThemeDepuis } from "@/lib/theme-reveal";
import { ilYA, useNotifications } from "@/lib/notifications";
import { useProfilConnecte } from "@/lib/patient";
import { basculerPliage, instantanePliage, instantanePliageServeur, sAbonnerPliage } from "@/lib/pliage-menu";

/*
 * Ossature commune aux espaces VITALIS : barre latérale, en-tête unique,
 * tiroir de menu, barre d'onglets du téléphone et zone de contenu. Chaque
 * espace décrit la sienne par un objet `Espace` ; les gardes d'accès restent
 * dans sa coquille (AdminShell, EtablissementShell).
 *
 *   ≥ 1200 px     barre ouverte (248 px), que l'on peut réduire (68 px) ;
 *   768 à 1199    barre réduite, le menu complet s'ouvre en tiroir ;
 *   < 768 px      menu en tiroir, plus la barre d'onglets du bas.
 *
 * La largeur se décide en CSS (`data-sidebar` sur <html>, posé avant la
 * première peinture) : aucun saut au chargement.
 */

export interface EntreeMenu {
  href: string;
  icone: Icone;
  label: string;
  section: string;
  /** Reste allumée sur ses pages de détail : /mes-rendez-vous/[id]. */
  sousPages?: boolean;
}

export interface Espace {
  /** Rôle de la barre d'onglets du téléphone. */
  role: ComponentProps<typeof TabBarMobile>["role"];
  accueil: string;
  /** Nom du menu, lu par un lecteur d'écran : « Menu de la console ». */
  nomMenu: string;
  /** Toutes les pages, pour le fil d'Ariane. */
  menu: EntreeMenu[];
  /** Grand bouton en tête du tiroir de menu. */
  action?: { href: string; label: string; icone: Icone };
  /** Liens du site propres à cet espace, à la suite des liens communs du tiroir. */
  liensSite?: { href: string; label: string }[];
  /** Nom de la page affichée quand elle n'est pas au menu. */
  pageHorsMenu?: string;
  /** Files d'attente, par adresse de page. */
  compteurs?: Record<string, number>;
  /** À faire une fois la session close, avant de quitter l'espace. */
  apresDeconnexion?: () => void;
  compte: {
    /** Nom accessible du bouton. */
    libelle: string;
    titre: string;
    sousTitre: string;
    /** Pour les initiales ; la photo passe devant. */
    nomAvatar: string;
    photo?: string | null;
    entrees: EntreeFlottante[];
  };
}

const estOuverte = (entree: EntreeMenu, chemin: string) =>
  chemin === entree.href || (!!entree.sousPages && chemin.startsWith(`${entree.href}/`));

/** Liens du site public, tous repris des anciens bandeaux. */
const LIENS_SITE = [
  { href: "/", label: "Accueil" },
  { href: "/a-propos", label: "À propos" },
  { href: "/conseils-sante", label: "Conseils santé" },
  { href: "/blog", label: "Blog" },
  { href: "/urgences", label: "Urgences" },
  { href: "/inscription/professionnel", label: "Vous êtes médecin ?" },
];

const classeur = "/Docteur224_Logos_vectoriels/docteur224-";

/** Versions claire et sombre ; `lazy` ne charge que celle qui s'affiche. */
export function LogoVitalis({ dessin, className, largeur, hauteur }: {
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

/** Ferme réellement la session ; la garde de l'espace mène alors à la connexion. */
export function useDeconnexion(apres?: () => void) {
  const router = useRouter();
  return async () => {
    const refus = await seDeconnecter();
    if (refus) return notifier(refus, "erreur");
    apres?.();
    router.push("/");
  };
}

function useMode() {
  const sombre = useSyncExternalStore(sAbonnerMode, instantaneMode, instantaneModeServeur) === "dark";
  return { icone: sombre ? Sun : Moon, libelle: sombre ? "Passer en mode clair" : "Passer en mode sombre" };
}

/* ---- Liens du menu ----------------------------------------------------------- */

function LiensMenu({ espace, liens, auClic }: { espace: Espace; liens: EntreeMenu[]; auClic?: () => void }) {
  const pathname = usePathname();
  const deconnecter = useDeconnexion(espace.apresDeconnexion);
  const sections = [...new Set(liens.map((l) => l.section))];
  return sections.map((section, i) => (
    <div key={section} role="group" aria-label={section}>
      <p className="vt-nav-titre" aria-hidden="true"><span>{section}</span></p>
      {liens.filter((l) => l.section === section).map((entree) => {
        const { href, icone: Pictogramme, label } = entree;
        const nombre = espace.compteurs?.[href] ?? 0;
        return (
          <Link
            key={href} href={href} className="vt-nav-lien" onClick={auClic}
            aria-current={estOuverte(entree, pathname) ? "page" : undefined} data-infobulle={label}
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

function Barre({ espace, liens }: { espace: Espace; liens: EntreeMenu[] }) {
  return (
    <aside className="vt-barre" id="menu-espace">
      <Link href={espace.accueil} className="vt-barre-logo" aria-label="Docteur 224, tableau de bord">
        <LogoVitalis dessin="horizontal" className="vt-logo-long" largeur={150} hauteur={44} />
        <LogoVitalis dessin="symbole" className="vt-logo-court" largeur={32} hauteur={42} />
      </Link>
      <nav className="vt-nav" aria-label={espace.nomMenu}>
        <LiensMenu espace={espace} liens={liens} />
      </nav>
    </aside>
  );
}

/** Menu complet, avec les liens que l'en-tête n'a pas la place de montrer. */
function TiroirMenu({ espace, liens, onFermer }: { espace: Espace; liens: EntreeMenu[]; onFermer: () => void }) {
  const mode = useMode();
  const Mode = mode.icone;
  return (
    <Fenetre
      format="menu"
      titre={espace.nomMenu}
      onFermer={onFermer}
      enTete={
        <div className="vt-tiroir-tete">
          <LogoVitalis dessin="horizontal" largeur={143} hauteur={42} />
          <CroixFermer libelle="Fermer le menu" />
        </div>
      }
    >
      {espace.action && (
        <BoutonLien niveau="principal" className="vt-tiroir-action" icone={espace.action.icone} href={espace.action.href} onClick={onFermer}>
          {espace.action.label}
        </BoutonLien>
      )}
      <nav aria-label={espace.nomMenu}><LiensMenu espace={espace} liens={liens} auClic={onFermer} /></nav>
      <nav aria-label="Site public">
        <p className="vt-nav-titre" aria-hidden="true">Site public</p>
        {[...LIENS_SITE, ...(espace.liensSite ?? []), { href: "/centre-aide", label: "Centre d’aide" }].map((l) => (
          <Link key={l.href} href={l.href} className="vt-nav-lien">
            {l.href === "/centre-aide" ? <CircleHelp /> : <ExternalLink />}
            {l.label}
          </Link>
        ))}
      </nav>
      <p className="vt-nav-titre">Affichage</p>
      <button type="button" className="vt-nav-lien" onClick={(e) => revealThemeDepuis(e, basculerMode)}><Mode />{mode.libelle}</button>
      <p className="vt-nav-lien vt-inerte"><Globe />Langue : français</p>
    </Fenetre>
  );
}

/* ---- En-tête -------------------------------------------------------------------- */

function EnTete({ espace, liens }: { espace: Espace; liens: EntreeMenu[] }) {
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const plie = useSyncExternalStore(sAbonnerPliage, instantanePliage, instantanePliageServeur) === "plie";
  const mode = useMode();
  const page = espace.menu.find((l) => estOuverte(l, pathname));

  return (
    <header className="vt-entete">
      <BoutonIcone
        libelle={plie ? "Déplier le menu" : "Réduire le menu"} icone={plie ? PanelLeftOpen : PanelLeftClose}
        className="vt-large" aria-expanded={!plie} aria-controls="menu-espace" onClick={basculerPliage}
      />
      <BoutonIcone
        libelle="Ouvrir le menu" icone={IconeMenu} className="vt-pas-large"
        aria-haspopup="dialog" onClick={() => setMenu(true)}
      />
      <Link href={espace.accueil} className="vt-entete-logo" aria-label="Docteur 224, tableau de bord">
        <LogoVitalis dessin="horizontal" largeur={143} hauteur={42} />
      </Link>
      <nav className="vt-fil" aria-label="Fil d’Ariane">
        <ol>
          {page && <li>{page.section}<ChevronRight taille={16} /></li>}
          <li aria-current="page">{page?.label ?? espace.pageHorsMenu}</li>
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
        <BoutonIcone libelle={mode.libelle} icone={mode.icone} className="vt-md" onClick={(e) => revealThemeDepuis(e, basculerMode)} />
        <Notifications />
        <Compte espace={espace} />
      </div>
      {menu && <TiroirMenu espace={espace} liens={liens} onFermer={() => setMenu(false)} />}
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

export const IconeNotification = ({ type }: { type: string }) =>
  createElement(ICONE_PAR_TYPE.find(([p]) => type.startsWith(p))?.[1] ?? Bell);

/** Même source et mêmes actions que la cloche des autres espaces. */
function Notifications() {
  const router = useRouter();
  const { profil } = useProfilConnecte();
  const { notifications, nonLues, erreur, marquerLue, toutMarquerLu, recharger } = useNotifications();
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
            {erreur && notifications.length === 0 ? (
              <EtatErreur titre="Vos notifications n’ont pas pu être chargées" reessayer={recharger} />
            ) : notifications.length === 0 ? (
              <EtatVide icone={Bell} titre="Aucune notification">
                Les événements qui vous concernent s’afficheront ici.
              </EtatVide>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id} type="button" className="vt-notif"
                  onClick={() => {
                    marquerLue(n.id);
                    fermer();
                    if (n.lien) router.push(n.lien);
                  }}
                >
                  <IconeNotification type={n.type} />
                  <span className="vt-ligne-texte">
                    <b>{n.titre}</b>
                    {n.corps && <span className="vt-meta vt-bloc">{n.corps}</span>}
                    <time dateTime={n.creeLe} className="vt-meta vt-bloc">{ilYA(n.creeLe)}</time>
                  </span>
                  {!n.lu && <span className="vt-notif-point"><span className="vt-cache">Non lue</span></span>}
                </button>
              ))
            )}
          </div>
        </>
      )}
    </Popover>
  );
}

function Compte({ espace }: { espace: Espace }) {
  const { profil } = useProfilConnecte();
  const deconnecter = useDeconnexion(espace.apresDeconnexion);
  const nom = profil ? `${profil.prenom} ${profil.nom}`.trim() : "";
  const { libelle, titre, sousTitre, nomAvatar, photo, entrees } = espace.compte;
  return (
    <Menu
      libelle="Compte"
      entete={nom && <p className="vt-menu-entete">Connecté : <b>{nom}</b></p>}
      entrees={[...entrees, { libelle: "Déconnexion", icone: LogOut, action: deconnecter }]}
      declencheur={(props) => (
        <button type="button" className="vt-compte" aria-label={libelle} {...props}>
          <Avatar nom={nomAvatar} photo={photo} />
          <span className="vt-compte-nom">
            <span className="vt-fort vt-une-ligne">{titre}</span>
            <span className="vt-meta">{sousTitre}</span>
          </span>
        </button>
      )}
    />
  );
}

/*
 * Faux dans la page compilée et pendant l'hydratation, vrai ensuite.
 * Les pages connectées sont préparées à la compilation : leur date du jour y
 * restait celle de la mise en ligne, et React signalait un écart (erreur 418).
 */
const sansAbonnement = () => () => {};
const useDansLeNavigateur = () => useSyncExternalStore(sansAbonnement, () => true, () => false);

/* ---- Assemblage -------------------------------------------------------------------- */

export function Coquille({ espace, liens = espace.menu, children }: {
  espace: Espace;
  /** Pages ouvertes à ce compte ; toutes par défaut. */
  liens?: EntreeMenu[];
  children: ReactNode;
}) {
  const pret = useDansLeNavigateur();
  return (
    <div className="vt-cadre">
      <a href="#contenu" className="vt-evitement">Aller au contenu</a>
      <Barre espace={espace} liens={liens} />
      <div className="vt-colonne">
        <EnTete espace={espace} liens={liens} />
        <main id="contenu" tabIndex={-1} className="vt-main ui-contenu-page with-tabbar">
          <div className="vt-page">{pret && children}</div>
        </main>
      </div>
      <TabBarMobile role={espace.role} />
      <ZoneNotifications />
      <Infobulles />
    </div>
  );
}
