"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { MENU_ASSISTANT } from "@/components/assistant/menu-assistant";
import CompteSuspenduVitalis from "@/components/compte/CompteSuspenduVitalis";
import { Coquille } from "@/components/vitalis/coquille";
import { CircleUser, ShieldCheck } from "@/components/vitalis/icones";
import { useProfilConnecte } from "@/lib/patient";
import { useContextePro } from "@/lib/pro";

/** Coquille de l'espace assistant(e) (identité VITALIS) : garde d'accès et ossature. */
export default function AssistantShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { medecin, utilisateur, chargement, role } = useContextePro();
  const { profil } = useProfilConnecte();

  // Garde d'accès : l'espace assistant exige un compte assistant (ou médecin).
  const refuse = !chargement && role !== "medecin" && role !== "assistant";
  useEffect(() => {
    if (refuse) router.replace("/connexion");
  }, [refuse, router]);

  // Tant que la redirection n'a pas eu lieu, ne pas monter les écrans : un
  // patient ou un établissement voyait sinon les rendez-vous et la patientèle
  // du cabinet se dessiner le temps d'une navigation.
  if (refuse) {
    return <div className="grid min-h-screen place-items-center bg-bg text-[13.5px] text-muted">Redirection…</div>;
  }

  const nom = utilisateur ? `${utilisateur.prenom} ${utilisateur.nom}`.trim() : "";
  return (
    <Coquille
      espace={{
        role: "assistant",
        accueil: "/espace-assistant",
        nomMenu: "Menu de l’espace assistant(e)",
        menu: MENU_ASSISTANT,
        pageHorsMenu: "Nouveau rendez-vous",
        compte: {
          libelle: "Mon compte",
          titre: nom || "Assistant(e)",
          sousTitre: medecin ? `Assistant(e) · ${medecin.civilite} ${medecin.prenom.charAt(0)}. ${medecin.nom}` : "Assistant(e)",
          nomAvatar: nom,
          entrees: [
            { libelle: "Mon compte", icone: CircleUser, href: "/espace-assistant/mon-compte" },
            { libelle: "Mes permissions", icone: ShieldCheck, href: "/espace-assistant/compte" },
          ],
        },
      }}
    >
      {/* Compte en pause : laisser l'interface ouverte donnerait des boutons
          que la base refuse (migration 0045). */}
      {profil?.statut === "suspendu" ? (
        <CompteSuspenduVitalis
          parAdmin={profil.suspenduParAdmin}
          consequence="Vous n’avez plus accès à l’agenda du cabinet."
        />
      ) : (
        children
      )}
    </Coquille>
  );
}
