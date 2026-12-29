"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import CompteSuspenduVitalis from "@/components/compte/CompteSuspenduVitalis";
import { MENU_ETABLISSEMENT } from "@/components/etablissement/menu-etablissement";
import { Coquille } from "@/components/vitalis/coquille";
import { CircleUser, Settings } from "@/components/vitalis/icones";
import { ESPACE_PAR_ROLE, type Role } from "@/lib/auth";
import { useEtablissementConnecte } from "@/lib/etablissement";
import { useParcoursInscription } from "@/lib/inscription-pro";
import { useProfilConnecte } from "@/lib/patient";

/** Coquille de l'espace établissement (identité VITALIS) : gardes d'accès et ossature. */
export default function EtablissementShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { etablissement } = useEtablissementConnecte();
  const { profil, chargement } = useProfilConnecte();

  /*
   * Garde d'accès : l'espace établissement exige un compte établissement.
   *
   * Elle manquait — c'était la seule des cinq coquilles sans garde de rôle.
   * Le proxy exige bien une session, mais pas un rôle : un patient, un
   * praticien ou un(e) assistant(e) déjà identifié(e) ouvrait donc la
   * console d'un établissement, menu et libellés compris, et pouvait y
   * arriver par un simple `/connexion?retour=/espace-etablissement`. La
   * base tenait (la RLS ne rendait aucune ligne, l'écran restait vide),
   * mais un écran vide n'est pas un refus : il laisse croire à une panne,
   * et il offre des boutons qui ne peuvent qu'échouer.
   */
  useEffect(() => {
    if (chargement) return;
    if (!profil) router.replace("/connexion");
    else if (profil.role !== "etablissement") {
      router.replace(ESPACE_PAR_ROLE[profil.role as Role] ?? "/connexion");
    }
  }, [chargement, profil, router]);

  // Parcours d'inscription inachevé → retour à l'étape courante du wizard.
  const parcours = useParcoursInscription();
  const enParcours = parcours.role === "etablissement" && parcours.etape !== null;
  useEffect(() => {
    if (!parcours.chargement && enParcours) {
      router.replace(`/inscription/professionnel/etapes/${parcours.etape}`);
    }
  }, [parcours.chargement, enParcours, parcours.etape, router]);

  // Tant que la redirection n'a pas eu lieu, ne pas monter les écrans : ils
  // interrogeraient les tables de l'établissement pour n'afficher que du vide.
  if (!chargement && profil?.role !== "etablissement") {
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-[13.5px] text-muted">
        Redirection…
      </div>
    );
  }

  const nom = etablissement?.nomCourt ?? "Établissement";
  return (
    <Coquille
      espace={{
        role: "etablissement",
        accueil: "/espace-etablissement",
        nomMenu: "Menu de l’établissement",
        menu: MENU_ETABLISSEMENT,
        compte: {
          libelle: "Compte de l’établissement",
          titre: nom,
          sousTitre: "Établissement",
          nomAvatar: nom,
          photo: etablissement?.photoUrl,
          entrees: [
            { libelle: "Mon compte", icone: CircleUser, href: "/espace-etablissement/mon-compte" },
            { libelle: "Compte et paramètres", icone: Settings, href: "/espace-etablissement/compte" },
          ],
        },
      }}
    >
      {enParcours ? (
        <p className="vt-meta">Redirection…</p>
      ) : profil?.statut === "suspendu" ? (
        <CompteSuspenduVitalis
          parAdmin={profil.suspenduParAdmin}
          consequence="La fiche de votre établissement ne paraît plus dans la recherche."
        />
      ) : (
        children
      )}
    </Coquille>
  );
}
