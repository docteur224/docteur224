"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import CompteSuspenduVitalis from "@/components/compte/CompteSuspenduVitalis";
import { MENU_PATIENT } from "@/components/patient/menu-patient";
import { Coquille } from "@/components/vitalis/coquille";
import { CircleUser, IdCard, Search, Settings } from "@/components/vitalis/icones";
import { ESPACE_PAR_ROLE, type Role } from "@/lib/auth";
import { useProfilConnecte } from "@/lib/patient";

/** Coquille de l'espace patient (identité VITALIS) : garde d'accès et ossature. */
export default function PatientShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { profil, chargement } = useProfilConnecte();

  // Garde d'accès : l'espace exige un compte patient. Un autre rôle n'a pas de
  // fiche dans `patients`, et la base refuserait ses écritures.
  useEffect(() => {
    if (chargement) return;
    if (!profil) router.replace("/connexion");
    else if (profil.role !== "patient") router.replace(ESPACE_PAR_ROLE[profil.role as Role] ?? "/connexion");
  }, [chargement, profil, router]);

  // Tant que la redirection n'a pas eu lieu, ne pas monter les écrans : leurs
  // formulaires écriraient dans des tables où l'intrus n'a pas de fiche.
  if (!chargement && profil?.role !== "patient") {
    return <div className="grid min-h-screen place-items-center bg-bg text-[13.5px] text-muted">Redirection…</div>;
  }

  const nom = profil ? `${profil.prenom} ${profil.nom}`.trim() : "";
  return (
    <Coquille
      espace={{
        role: "public",
        accueil: "/patient",
        nomMenu: "Menu de l’espace patient",
        menu: MENU_PATIENT,
        pageHorsMenu: "Mon espace",
        action: { href: "/resultats", label: "Trouver un médecin", icone: Search },
        liensSite: [{ href: "/#comment-ca-marche", label: "Comment ça marche" }],
        compte: {
          libelle: "Mon compte",
          titre: nom || "Mon compte",
          sousTitre: profil?.genre === "M" ? "Patient" : profil?.genre === "F" ? "Patiente" : "Espace patient",
          nomAvatar: nom,
          entrees: [
            { libelle: "Mon profil", icone: IdCard, href: "/patient/profil" },
            { libelle: "Mon compte", icone: CircleUser, href: "/patient/mon-compte" },
            { libelle: "Paramètres", icone: Settings, href: "/patient/parametres" },
          ],
        },
      }}
    >
      {profil?.statut === "suspendu" ? (
        <CompteSuspenduVitalis
          parAdmin={profil.suspenduParAdmin}
          consequence="Vous ne pouvez plus réserver de rendez-vous."
        />
      ) : (
        children
      )}
    </Coquille>
  );
}
