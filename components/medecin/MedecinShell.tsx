"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import CompteSuspenduVitalis from "@/components/compte/CompteSuspenduVitalis";
import { MENU_MEDECIN, SALLE_MEDECIN } from "@/components/medecin/menu-medecin";
import { BoutonLien, Carte, EtatVide } from "@/components/vitalis/base";
import { Coquille } from "@/components/vitalis/coquille";
import { ArrowLeft, CircleUser, KeyRound, Lock } from "@/components/vitalis/icones";
import { useParcoursInscription } from "@/lib/inscription-pro";
import { useProfilConnecte } from "@/lib/patient";
import { useContextePro } from "@/lib/pro";
import { useAttenteSalle } from "@/lib/salle-attente/donnees";
import { useTv } from "@/lib/salle-attente/tv/lien";

/**
 * Coquille de l'espace médecin (identité VITALIS) : gardes d'accès et ossature.
 *
 * L'espace est partagé avec les assistant(e)s, sous les permissions accordées
 * par leur médecin. Le dossier des patients, l'équipe et l'argent ne leur
 * reviennent pas : le menu les masque, et `reserveAuMedecin` ferme la page, un
 * lien masqué restant tapable dans la barre d'adresse. La RLS reste la vraie
 * barrière.
 */
export default function MedecinShell({ children, reserveAuMedecin = false }: {
  children: React.ReactNode;
  /** Page interdite aux assistant(e)s (dossier d’un patient, équipe, abonnement, paiements). */
  reserveAuMedecin?: boolean;
}) {
  const router = useRouter();
  const chemin = usePathname();
  const { medecin, chargement, role } = useContextePro();
  const { profil } = useProfilConnecte();
  const salle = useAttenteSalle(role === "medecin" && profil?.statut !== "suspendu");
  useTv(); // la TV de la salle reste à jour, quelle que soit la page ouverte
  // Rattaché à un établissement, il n'a rien à y régler tant qu'elle est fermée.
  const montrerSalle = salle.ouverte || (salle.connue && !!medecin && !medecin.etablissementId);

  // Garde d'accès : l'espace médecin exige un compte medecin ou assistant.
  // Sans ça, un patient (ou une session expirée) restait bloqué sur « Chargement… ».
  useEffect(() => {
    if (!chargement && role !== "medecin" && role !== "assistant") {
      router.replace("/connexion");
    }
  }, [chargement, role, router]);

  // Parcours d'inscription inachevé → retour à l'étape courante du wizard.
  const parcours = useParcoursInscription();
  const enParcours = parcours.role === "medecin" && parcours.etape !== null;
  useEffect(() => {
    if (!parcours.chargement && enParcours) {
      router.replace(`/inscription/professionnel/etapes/${parcours.etape}`);
    }
  }, [parcours.chargement, enParcours, parcours.etape, router]);
  /*
   * Tant que la redirection n'a pas eu lieu, ne pas monter les écrans.
   * La garde ci-dessus demandait bien la redirection, mais les pages
   * partaient quand même : un patient ou un établissement voyait l'agenda
   * et la patientèle d'un cabinet se dessiner le temps d'une navigation —
   * vides, la RLS ne rendant rien, mais affichés. Même règle que
   * PatientShell et AdminShell.
   */
  if (!chargement && role !== "medecin" && role !== "assistant") {
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-[13.5px] text-muted">
        Redirection…
      </div>
    );
  }

  const refuse = reserveAuMedecin && !chargement && role !== "medecin";
  const nom = medecin ? `${medecin.civilite} ${medecin.prenom.charAt(0)}. ${medecin.nom}` : "";

  return (
    <Coquille
      liens={MENU_MEDECIN.filter((lien) => (!lien.medecinSeul || chargement || role === "medecin") && (lien.href !== SALLE_MEDECIN || montrerSalle))}
      espace={{
        role: "medecin",
        accueil: "/espace-medecin",
        nomMenu: "Menu de l’espace médecin",
        menu: MENU_MEDECIN,
        compteurs: { [SALLE_MEDECIN]: salle.enAttente },
        pageHorsMenu: chemin === "/espace-medecin/compte" ? "Mon compte" : "Nouveau rendez-vous",
        compte: {
          libelle: "Mon compte",
          titre: nom || "Médecin",
          sousTitre: medecin?.specialite ?? "",
          nomAvatar: medecin ? `${medecin.prenom} ${medecin.nom}` : "",
          photo: medecin?.photoUrl,
          entrees: [
            { libelle: "Mon profil", icone: CircleUser, href: "/espace-medecin/profil" },
            { libelle: "Mon compte", icone: KeyRound, href: "/espace-medecin/mon-compte" },
          ],
        },
      }}
    >
      {enParcours ? (
        <p className="vt-meta">Redirection…</p>
      ) : profil?.statut === "suspendu" ? (
        <CompteSuspenduVitalis
          parAdmin={profil.suspenduParAdmin}
          consequence={
            role === "assistant"
              ? "Vous n’avez plus accès à l’agenda du cabinet."
              : "Votre fiche ne paraît plus dans la recherche et vous ne recevez plus de nouveaux rendez-vous."
          }
        />
      ) : refuse ? (
        <Carte corps={false}>
          <EtatVide
            icone={Lock} titre="Réservé au médecin"
            action={<BoutonLien icone={ArrowLeft} href="/espace-medecin">Retour au tableau de bord</BoutonLien>}
          >
            Cette page est réservée au médecin : dossiers médicaux, composition de l’équipe, abonnement et paiements ne
            sont pas accessibles aux assistant(e)s.
          </EtatVide>
        </Carte>
      ) : (
        children
      )}
    </Coquille>
  );
}
