"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ESPACE_PAR_ROLE, type Role } from "@/lib/auth";
import { useProfilConnecte } from "@/lib/patient";
import { useDroitsAdmin } from "@/lib/admin";
import {
  aPermission,
  PERMISSION_PAR_ROUTE,
  type Permission,
} from "@/lib/permissions-admin";
import CompteSuspendu from "@/components/compte/CompteSuspendu";
import { MENU_ADMIN } from "@/components/admin/menu-admin";
import { BoutonLien, EtatVide } from "@/components/vitalis/base";
import { Coquille } from "@/components/vitalis/coquille";
import { CircleUser, LockKeyhole } from "@/components/vitalis/icones";
import { useCompteursMenu, viderCompteurs } from "@/lib/compteurs-admin";
import { etatMfaAdmin } from "@/lib/mfa";

/**
 * Coquille de la console (identité VITALIS) : gardes d'accès, barre latérale,
 * en-tête unique et zone de contenu.
 *
 * Depuis la migration 0043, le menu n'affiche que les sections ouvertes à
 * l'administrateur connecté, et `permission` ferme la page elle-même : un
 * lien masqué reste tapable dans la barre d'adresse. C'est une commodité
 * d'affichage, pas la sécurité — celle-ci vit dans la RLS.
 */
export default function AdminShell({
  children,
  permission,
}: {
  children: React.ReactNode;
  /** Section dont la page relève ; absente, la page est ouverte à tout admin. */
  permission?: Permission;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { profil, chargement } = useProfilConnecte();
  const { droits, chargement: chargementDroits } = useDroitsAdmin();
  const compteurs = useCompteursMenu();

  // Garde d'accès : l'espace admin exige un compte admin. Elle manquait — comme
  // elle manquait à PatientShell — et TOUT visiteur, y compris anonyme, ouvrait
  // la console d'administration. La base tenait bon (la RLS refusait les
  // écritures), mais l'écran offrait des boutons qui ne pouvaient qu'échouer.
  useEffect(() => {
    if (chargement) return;
    // Sans session : la porte dédiée, pas /connexion — cet écran-là ne propose
    // aucun onglet « Admin » et ne dit donc rien à un administrateur égaré.
    if (!profil) {
      router.replace("/espace-admin/connexion");
      return;
    }
    if (profil.role !== "admin") {
      router.replace(ESPACE_PAR_ROLE[profil.role as Role] ?? "/espace-admin/connexion");
      return;
    }
    // Deuxième facteur — miroir de la garde serveur `verifierAdmin` : on guide
    // l'administrateur vers le code (session restée au mot de passe) ou vers
    // l'enrôlement (interrupteur « 2FA obligatoire » et aucun facteur). La
    // page « Mon compte » reste atteignable, sinon on ne pourrait pas s'y
    // enrôler.
    let actif = true;
    etatMfaAdmin().then((e) => {
      if (!actif) return;
      if (e.doitVerifier) router.replace("/espace-admin/connexion");
      else if (e.doitEnroler && pathname !== "/espace-admin/mon-compte") {
        router.replace("/espace-admin/mon-compte");
      }
    });
    return () => {
      actif = false;
    };
  }, [chargement, profil, router, pathname]);

  // Tant que la redirection n'a pas eu lieu, ne pas monter les écrans : ils
  // interrogeraient les tables d'administration pour n'afficher que du vide.
  if (!chargement && profil?.role !== "admin") {
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-[13.5px] text-muted">
        Redirection…
      </div>
    );
  }

  const liens = MENU_ADMIN.filter((lien) => {
    const requise = PERMISSION_PAR_ROUTE[lien.href];
    // Tant que les droits ne sont pas lus, on montre le menu complet plutôt
    // qu'un menu qui s'amputerait sous les yeux de l'administrateur.
    return !requise || chargementDroits || aPermission(droits, requise);
  });

  const refuse = permission && !chargementDroits && !aPermission(droits, permission);
  // Compte mis en pause par son titulaire : l'espace se referme sur l'écran
  // de réactivation. Laisser l'interface ouverte donnerait des boutons que
  // la base refuse (migration 0045).
  const contenu =
    profil?.statut === "suspendu" ? (
      <CompteSuspendu role="admin" parAdmin={profil.suspenduParAdmin} />
    ) : refuse ? (
      <SectionFermee />
    ) : (
      children
    );

  const nom = profil ? `${profil.prenom} ${profil.nom}`.trim() : "";
  return (
    <Coquille
      liens={liens}
      espace={{
        role: "admin",
        accueil: "/espace-admin",
        nomMenu: "Menu de la console",
        menu: MENU_ADMIN,
        pageHorsMenu: "Plus",
        compteurs,
        apresDeconnexion: viderCompteurs,
        compte: {
          libelle: "Compte administrateur",
          titre: "Administrateur",
          sousTitre: "Docteur 224",
          nomAvatar: nom || "Docteur Administrateur",
          entrees: [{ libelle: "Mon compte", icone: CircleUser, href: "/espace-admin/mon-compte" }],
        },
      }}
    >
      {contenu}
    </Coquille>
  );
}

/**
 * Section fermée : on dit ce qui manque et à qui le demander, plutôt que de
 * rediriger vers le tableau de bord — un écran qui se dérobe sans explication
 * passe pour une panne.
 */
function SectionFermee() {
  return (
    <EtatVide
      icone={LockKeyhole}
      titre="Section réservée"
      action={<BoutonLien niveau="principal" href="/espace-admin">Revenir au tableau de bord</BoutonLien>}
    >
      Votre compte administrateur ne dispose pas de la permission nécessaire pour ouvrir cette
      section. Demandez-la à un administrateur en charge de l’équipe.
    </EtatVide>
  );
}
