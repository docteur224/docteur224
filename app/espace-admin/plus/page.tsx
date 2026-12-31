"use client";

import Link from "next/link";
import AdminShell from "@/components/admin/AdminShell";
import { useDeconnexion } from "@/components/vitalis/coquille";
import { viderCompteurs } from "@/lib/compteurs-admin";
import { MENU_ADMIN } from "@/components/admin/menu-admin";
import { Carte, EnTetePage } from "@/components/vitalis/base";
import { ChevronRight, LogOut } from "@/components/vitalis/icones";
import { useDroitsAdmin } from "@/lib/admin";
import { aPermission, PERMISSION_PAR_ROUTE } from "@/lib/permissions-admin";

/*
 * « Plus » : les pages qui n'ont pas d'onglet dans la barre basse du
 * téléphone, avec ce que chacune contient.
 */

/** Une page absente d'ici a déjà son onglet. */
const CONTENU: Record<string, string> = {
  "/espace-admin/nouveau-rdv": "Réserver pour un appelant",
  "/espace-admin/moderation": "Signalements et avis",
  "/espace-admin/etablissements": "Structures inscrites",
  "/espace-admin/pilotage": "Couverture, SMS, vedette",
  "/espace-admin/conseiller": "Contacts des soignants",
  "/espace-admin/annonces": "Diffuser un message",
  "/espace-admin/finances": "Revenus et abonnements",
  "/espace-admin/abonnements": "Configurer les offres",
  "/espace-admin/messagerie": "Canaux et configuration des envois",
  "/espace-admin/chatbot": "Conversations et réglages de l’assistant",
  "/espace-admin/parametres": "Spécialités, villes, réglages",
  "/espace-admin/conseils-sante": "Conseils publiés sur le site",
  "/espace-admin/blog": "Articles et catégories",
  "/espace-admin/medicaments": "Base de prescription, import Excel",
  "/espace-admin/actes": "Examens prescriptibles, import Excel",
  "/espace-admin/voix": "Annonces de la salle d’attente",
  "/espace-admin/equipe": "Comptes et rôles",
  "/espace-admin/audit": "Traçabilité",
  "/espace-admin/mon-compte": "Mot de passe et sécurité",
};

export default function PlusAdmin() {
  const deconnecter = useDeconnexion(viderCompteurs);
  // Même règle que le menu : seulement les sections que les permissions de
  // l'administrateur lui ouvrent (migration 0043).
  const { droits, chargement } = useDroitsAdmin();
  const pages = MENU_ADMIN.filter(({ href }) => {
    const requise = PERMISSION_PAR_ROUTE[href];
    return href in CONTENU && (!requise || chargement || aPermission(droits, requise));
  });
  const sections = [...new Set(pages.map((p) => p.section))];

  return (
    <AdminShell>
      <EnTetePage titre="Plus" description="Toutes les autres pages de la console" />
      {sections.map((section) => (
        <Carte key={section} titre={section} corps={false}>
          {pages.filter((p) => p.section === section).map(({ href, icone: Pictogramme, label }) => (
            <Link key={href} href={href} className="vt-ligne vt-ligne-lien">
              <Pictogramme />
              <span className="vt-ligne-texte">
                <span className="vt-fort">{label}</span>
                <span className="vt-meta vt-bloc">{CONTENU[href]}</span>
              </span>
              <ChevronRight taille={16} />
            </Link>
          ))}
          {section === "Console admin" && (
            <button type="button" className="vt-ligne vt-ligne-lien" onClick={deconnecter}>
              <LogOut />
              <span className="vt-ligne-texte vt-fort">Déconnexion</span>
            </button>
          )}
        </Carte>
      ))}
    </AdminShell>
  );
}
