"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ComponentType, type CSSProperties } from "react";
import { useProfilConnecte } from "@/lib/patient";
import { useNotifications } from "@/lib/notifications";
import Icone, { type NomIcone } from "@/components/site/Icone";
import FloatingNavBar, { type NavItem } from "@/components/mobile/FloatingNavBar";

/**
 * Les icônes du projet (Icone : au trait, `currentColor`, suivent la charte)
 * présentées au format attendu par FloatingNavBar. Identité stable par nom,
 * mise en cache → pas de remontage à chaque rendu.
 */
const cacheIcone = new Map<NomIcone, ComponentType<{ size?: number; strokeWidth?: number; style?: CSSProperties }>>();
function compIcone(nom: NomIcone) {
  let comp = cacheIcone.get(nom);
  if (!comp) {
    comp = function IconeNav({ size, strokeWidth, style }: { size?: number; strokeWidth?: number; style?: CSSProperties }) {
      return (
        <span style={{ display: "block", lineHeight: 0, ...style }}>
          <Icone nom={nom} taille={size ?? 22} epaisseur={strokeWidth} />
        </span>
      );
    };
    cacheIcone.set(nom, comp);
  }
  return comp;
}

/**
 * Barre d'onglets basse mobile.
 *
 * Quatre destinations dans un bloc blanc flottant, la cinquième dans un
 * bouton rond détaché à sa droite (le hub du rôle : « Mon dossier » /
 * « Profil » / « Compte » / « Plus »). Rendue uniquement sous md ; au-delà,
 * chaque espace garde sa barre latérale.
 *
 * Les icônes sont au trait (`components/site/Icone`, donc `currentColor`) et
 * non des emoji : un emoji ne prend pas la couleur du texte et resterait
 * identique quelle que soit la charte choisie par l'utilisateur. Ici l'onglet
 * actif — et son pictogramme — prend la couleur de l'espace.
 *
 * La pastille rouge signale qu'une notification non lue mène à l'un des
 * écrans que porte l'onglet : on rapproche le lien de chaque notification des
 * préfixes de l'onglet, exactement comme pour l'onglet actif. Elle s'éteint
 * dès que tout est lu — c'est la même source que la cloche.
 */
type Onglet = {
  href: string;
  icone: NomIcone;
  label: string;
  prefixes: string[];
  /**
   * Faux pour un onglet de simple navigation : on y va chercher, on n'y
   * reçoit rien. Sans ce garde, une notification « laissez un avis » (lien
   * /medecin/<id>) allumerait la pastille de « Recherche », qui ne porte ce
   * préfixe que pour rester en surbrillance pendant la consultation d'une
   * fiche. La pastille signale du nouveau à lire, pas un endroit où aller.
   */
  pastille?: boolean;
};

const ONGLETS: Record<string, Onglet[]> = {
  public: [
    { href: "/", icone: "maison", label: "Accueil", prefixes: ["/"] },
    { href: "/mes-rendez-vous", icone: "calendrier", label: "Mes RDV", prefixes: ["/mes-rendez-vous"] },
    { href: "/patient/messages", icone: "message", label: "Messages", prefixes: ["/patient/messages"] },
    { href: "/resultats", icone: "loupe", label: "Recherche", prefixes: ["/resultats", "/medecin"], pastille: false },
    // Hub personnel du patient : la page documents EST son dossier médical
    // (ordonnances, résultats, pièces remises). Les autres pages de l'espace
    // n'ont pas d'onglet : aucun ne s'allume, plutôt que « Recherche ».
    // Pour un pro connecté, ce 5e onglet est remplacé par « Mon espace »
    // (voir HUB_PRO) : sans ça, il affichait « Mon dossier » et ne faisait que
    // rebondir vers l'espace pro (garde d'accès de /patient/*).
    { href: "/patient/documents", icone: "document", label: "Documents", prefixes: ["/patient/documents"] },
  ],
  medecin: [
    { href: "/espace-medecin", icone: "graphique", label: "Tableau", prefixes: ["/espace-medecin"] },
    {
      href: "/espace-medecin/agenda",
      icone: "calendrier",
      label: "Agenda",
      prefixes: ["/espace-medecin/agenda", "/espace-medecin/nouveau-rdv", "/espace-medecin/salle-attente"],
    },
    { href: "/espace-medecin/messages", icone: "message", label: "Messages", prefixes: ["/espace-medecin/messages"] },
    // Sorti du hub « Profil » (où il était seulement en surbrillance) vers un
    // onglet dédié : la patientèle du médecin est un accès de premier plan.
    { href: "/espace-medecin/patients", icone: "groupe", label: "Patients", prefixes: ["/espace-medecin/patients"] },
    {
      href: "/espace-medecin/compte",
      icone: "utilisateur",
      label: "Profil",
      prefixes: [
        "/espace-medecin/compte",
        "/espace-medecin/profil",
        "/espace-medecin/correspondance",
        "/espace-medecin/disponibilites",
        "/espace-medecin/statistiques",
        "/espace-medecin/suivi-absence",
        "/espace-medecin/equipe",
        "/espace-medecin/abonnement",
        /*
         * Manquaient à l'appel : ces écrans s'ouvrent depuis le hub
         * « Profil », mais aucun onglet ne s'allumait une fois dedans. Le
         * cas devient visible avec `mon-compte`, où la notification
         * d'invitation dépose maintenant le praticien (migration 0055).
         */
        "/espace-medecin/mon-compte",
        "/espace-medecin/avis",
        "/espace-medecin/paiements",
      ],
    },
  ],
  assistant: [
    { href: "/espace-assistant", icone: "maison", label: "Accueil", prefixes: ["/espace-assistant"] },
    {
      href: "/espace-assistant/rendez-vous",
      icone: "calendrier",
      label: "RDV",
      prefixes: ["/espace-assistant/rendez-vous", "/espace-assistant/nouveau-rdv", "/espace-assistant/salle-attente"],
    },
    { href: "/espace-assistant/messages", icone: "message", label: "Messages", prefixes: ["/espace-assistant/messages"] },
    // Sorti du hub « Compte » vers un onglet dédié. La page patients de
    // l'assistant applique déjà ses propres droits (vue administrative).
    { href: "/espace-assistant/patients", icone: "groupe", label: "Patients", prefixes: ["/espace-assistant/patients"] },
    {
      href: "/espace-assistant/compte",
      icone: "utilisateur",
      label: "Compte",
      prefixes: [
        "/espace-assistant/compte",
        "/espace-assistant/creneaux",
        "/espace-assistant/suivi-absence",
        // Manquait : c'est « Accueil » qui restait allumé.
        "/espace-assistant/mon-compte",
      ],
    },
  ],
  etablissement: [
    { href: "/espace-etablissement", icone: "maison", label: "Accueil", prefixes: ["/espace-etablissement"] },
    {
      href: "/espace-etablissement/medecins",
      icone: "groupe",
      label: "Médecins",
      prefixes: ["/espace-etablissement/medecins"],
    },
    // « RDV » = la vue agrégée des rendez-vous, pas un listing individuel :
    // le cloisonnement interdit à l'établissement de voir la patientèle. La
    // page Statistiques porte déjà « RDV ce mois », « RDV par mois » et la
    // charge par médecin. Simple navigation → pas de pastille.
    {
      href: "/espace-etablissement/statistiques",
      icone: "calendrier",
      label: "RDV",
      prefixes: ["/espace-etablissement/statistiques"],
      pastille: false,
    },
    {
      href: "/espace-etablissement/informations",
      icone: "hopital",
      label: "Infos",
      prefixes: ["/espace-etablissement/informations"],
    },
    {
      href: "/espace-etablissement/compte",
      icone: "utilisateur",
      label: "Compte",
      prefixes: [
        "/espace-etablissement/compte",
        "/espace-etablissement/abonnement",
        "/espace-etablissement/salle-attente",
        // Manquait : sur « Mon compte » aucun onglet ne s'allumait, et la
        // barre laissait croire qu'on avait quitté l'espace.
        "/espace-etablissement/mon-compte",
      ],
    },
  ],
  admin: [
    { href: "/espace-admin", icone: "maison", label: "Accueil", prefixes: ["/espace-admin"] },
    { href: "/espace-admin/validations", icone: "coche", label: "Valid.", prefixes: ["/espace-admin/validations"] },
    { href: "/espace-admin/utilisateurs", icone: "groupe", label: "Users", prefixes: ["/espace-admin/utilisateurs"] },
    // « Activité » = le journal d'audit (actions récentes : validations,
    // modération, finances…). Sorti du hub « Plus ». Comme « Valid. » et
    // « Users », l'onglet n'est pas filtré par permission — parité avec
    // l'existant ; le compte principal porte toutes les permissions, et le
    // tiroir, lui, masque bien l'entrée à qui n'a pas le droit `audit`.
    { href: "/espace-admin/audit", icone: "historique", label: "Activité", prefixes: ["/espace-admin/audit"], pastille: false },
    {
      href: "/espace-admin/plus",
      icone: "points",
      label: "Plus",
      prefixes: [
        "/espace-admin/plus",
        "/espace-admin/moderation",
        "/espace-admin/pilotage",
        "/espace-admin/annonces",
        "/espace-admin/etablissements",
        "/espace-admin/finances",
        "/espace-admin/abonnements",
        "/espace-admin/parametres",
        "/espace-admin/equipe",
        // Ces pages s'ouvrent aussi depuis « Plus » ou le menu : sans elles,
        // c'est « Accueil » qui restait allumé.
        "/espace-admin/nouveau-rdv",
        "/espace-admin/conseiller",
        "/espace-admin/messagerie",
        "/espace-admin/chatbot",
        "/espace-admin/conseils-sante",
        "/espace-admin/blog",
        "/espace-admin/medicaments",
        "/espace-admin/actes",
        "/espace-admin/voix",
        "/espace-admin/mon-compte",
      ],
    },
  ],
};

/**
 * Barre publique vue par un PRO connecté : le 5e onglet (hub) ne doit pas
 * l'envoyer vers le dossier patient — barré par la garde d'accès — mais droit
 * à son espace.
 */
const HUB_PRO: Record<string, Onglet> = {
  medecin: { href: "/espace-medecin", icone: "utilisateur", label: "Mon espace", prefixes: ["/espace-medecin"] },
  assistant: { href: "/espace-assistant", icone: "utilisateur", label: "Mon espace", prefixes: ["/espace-assistant"] },
  etablissement: { href: "/espace-etablissement", icone: "utilisateur", label: "Mon espace", prefixes: ["/espace-etablissement"] },
  admin: { href: "/espace-admin", icone: "utilisateur", label: "Mon espace", prefixes: ["/espace-admin"] },
};

/**
 * 4e onglet de la barre publique : « Recherche » (trouver un médecin) ne sert
 * guère à un médecin/assistant, qui préfère sa patientèle. On le remplace donc
 * par « Patients » pour eux seuls — l'établissement, cloisonné, ne voit pas la
 * patientèle, et le patient/visiteur garde « Recherche ».
 */
const ONGLET_PATIENTS: Record<string, Onglet> = {
  medecin: { href: "/espace-medecin/patients", icone: "groupe", label: "Patients", prefixes: ["/espace-medecin/patients"] },
  assistant: { href: "/espace-assistant/patients", icone: "groupe", label: "Patients", prefixes: ["/espace-assistant/patients"] },
};

/**
 * 2e et 3e onglets : « Mes RDV » et « Messages » de la barre publique pointent
 * vers les routes patient et rebondissent pour un pro. On les redirige vers
 * l'agenda et la messagerie de son espace (médecin / assistant), pour que la
 * barre publique soit entièrement cohérente côté pro.
 */
const RDV_PRO: Record<string, Onglet> = {
  medecin: { href: "/espace-medecin/agenda", icone: "calendrier", label: "Agenda", prefixes: ["/espace-medecin/agenda"] },
  assistant: { href: "/espace-assistant/rendez-vous", icone: "calendrier", label: "RDV", prefixes: ["/espace-assistant/rendez-vous"] },
};
const MESSAGES_PRO: Record<string, Onglet> = {
  medecin: { href: "/espace-medecin/messages", icone: "message", label: "Messages", prefixes: ["/espace-medecin/messages"] },
  assistant: { href: "/espace-assistant/messages", icone: "message", label: "Messages", prefixes: ["/espace-assistant/messages"] },
};

/**
 * L'onglet dont un préfixe correspond le mieux à ce chemin — le plus long
 * l'emporte. Sert à la fois à l'onglet actif et à l'affectation des pastilles.
 */
function ongletPour(onglets: Onglet[], chemin: string): string | null {
  let meilleur: { href: string; longueur: number } | null = null;
  for (const o of onglets) {
    for (const p of o.prefixes) {
      const exact = chemin === p;
      const prefixe = p !== "/" && chemin.startsWith(p + "/");
      if ((exact || prefixe || (p === "/" && chemin === "/")) && (!meilleur || p.length > meilleur.longueur)) {
        meilleur = { href: o.href, longueur: p.length };
      }
    }
  }
  return meilleur?.href ?? null;
}

export default function TabBarMobile({
  role,
}: {
  role: "public" | "medecin" | "assistant" | "etablissement" | "admin";
}) {
  const pathname = usePathname();
  const { profil, chargement } = useProfilConnecte();
  const { notifications } = useNotifications();
  // Barre publique vue par un pro connecté : pour un médecin / assistant, les
  // onglets 2 à 4 (RDV, Messages, Patients) mènent à son espace plutôt qu'aux
  // routes patient, et le 5e (hub) devient « Mon espace ». L'onglet Accueil
  // reste la page publique. Patient / visiteur : barre publique telle quelle.
  const onglets = (() => {
    const roleProfil = profil?.role;
    if (role !== "public" || !roleProfil || !HUB_PRO[roleProfil]) return ONGLETS[role];
    const base = ONGLETS.public.slice(0, 4);
    if (RDV_PRO[roleProfil]) base[1] = RDV_PRO[roleProfil];
    if (MESSAGES_PRO[roleProfil]) base[2] = MESSAGES_PRO[roleProfil];
    if (ONGLET_PATIENTS[roleProfil]) base[3] = ONGLET_PATIENTS[roleProfil];
    return [...base, HUB_PRO[roleProfil]];
  })();
  const actif = ongletPour(onglets, pathname);
  const affichee = !chargement && profil !== null;

  // Les hrefs d'onglet porteurs d'au moins une notification non lue — hors
  // onglets de simple navigation, qui ne reçoivent rien.
  const sansPastille = new Set(onglets.filter((o) => o.pastille === false).map((o) => o.href));
  const avecPastille = new Set<string>();
  for (const n of notifications) {
    if (n.lu || !n.lien) continue;
    const href = ongletPour(onglets, n.lien.split("?")[0]);
    if (href && !sansPastille.has(href)) avecPastille.add(href);
  }

  // La tabbar est la navigation d'un compte : un visiteur n'a ni rendez-vous
  // ni profil à consulter. La classe posée sur <html> retire au passage les
  // pixels que `.with-tabbar` réservait pour elle.
  useEffect(() => {
    document.documentElement.classList.toggle("sans-tabbar", !affichee);
    return () => document.documentElement.classList.remove("sans-tabbar");
  }, [affichee]);

  if (!affichee) return null;

  // Les onglets du rôle, au format partagé. Le design et l'animation sont
  // communs (FloatingNavBar) ; seuls ces items changent d'un compte à l'autre.
  const items: NavItem[] = onglets.map((o) => ({
    label: o.label,
    href: o.href,
    Icon: compIcone(o.icone),
    badge: avecPastille.has(o.href),
  }));
  const indexActif = Math.max(0, onglets.findIndex((o) => o.href === actif));

  return <FloatingNavBar items={items} activeIndex={indexActif} />;
}
