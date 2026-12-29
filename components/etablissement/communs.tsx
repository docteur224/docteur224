import EtablissementShell from "@/components/etablissement/EtablissementShell";
import { BoutonLien, EtatErreur, EtatVide, Carte, Statut, type Ton } from "@/components/vitalis/base";
import { Ban, Clock, Hospital, Check, CircleX, type Icone } from "@/components/vitalis/icones";
import type { StatutMedecinRattache } from "@/lib/etablissement";

/* Ce que partagent les écrans de l'espace établissement. */

/** Page entière quand la fiche manque : panne de lecture, ou compte sans établissement. */
export function FicheAbsente({ erreur, recharger }: { erreur: boolean; recharger: () => void }) {
  return (
    <EtablissementShell>
      <h1 className="vt-cache">Espace établissement</h1>
      <Carte corps={false}>
        {erreur ? (
          <EtatErreur titre="La fiche de l’établissement n’a pas pu être chargée" reessayer={recharger} />
        ) : (
          <EtatVide
            icone={Hospital} titre="Aucun établissement sur ce compte"
            action={<BoutonLien niveau="principal" href="/inscription/professionnel">Reprendre l’inscription</BoutonLien>}
          >
            Ce compte n’est gestionnaire d’aucun établissement. Si vous venez de vous inscrire, terminez l’inscription
            professionnelle ; sinon, contactez l’administrateur de la plateforme.
          </EtatVide>
        )}
      </Carte>
    </EtablissementShell>
  );
}

const STATUT_MEDECIN: Record<StatutMedecinRattache, { ton: Ton; mot: string; icone: Icone }> = {
  actif: { ton: "succes", mot: "Actif", icone: Check },
  en_attente: { ton: "attente", mot: "En validation", icone: Clock },
  suspendu: { ton: "danger", mot: "Suspendu", icone: Ban },
  refuse: { ton: "danger", mot: "Refusé", icone: CircleX },
  ferme: { ton: "neutre", mot: "Compte fermé", icone: Ban },
};

export function StatutMedecin({ statut }: { statut: StatutMedecinRattache }) {
  const { ton, mot, icone } = STATUT_MEDECIN[statut];
  return <Statut ton={ton} icone={icone}>{mot}</Statut>;
}
