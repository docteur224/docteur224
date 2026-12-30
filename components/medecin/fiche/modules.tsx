"use client";

import dynamic from "next/dynamic";
import { Attente, Carte } from "@/components/vitalis/base";
import { useNonLus } from "@/lib/conversations";
import { useNombreDocuments } from "@/lib/documents";
import { lirePatientCle } from "@/lib/pro";
import type { ContexteFiche, ModuleFiche } from "./contexte";

/*
 * LES MODULES DE LA FICHE PATIENT — configuration unique.
 *
 * Ajouter un onglet = ajouter une entrée ici. La barre d'onglets, l'URL
 * (`?tab=<id>`), le chargement à la demande et l'attente suivent sans autre
 * modification.
 *
 * Chaque `Composant` passe par `dynamic()` : son code n'est téléchargé qu'à
 * la première ouverture de l'onglet. L'ordre du tableau est l'ordre
 * d'affichage ; le premier est l'onglet par défaut.
 */

export function AttenteModule() {
  return (
    <div aria-busy="true" aria-label="Chargement du module">
      <Carte><div className="vt-pile"><Attente largeur={180} hauteur={24} /><Attente hauteur={72} /><Attente hauteur={72} /></div></Carte>
    </div>
  );
}

const charger = () => <AttenteModule />;

const ModuleDossierClinique = dynamic(() => import("./clinique/ModuleDossierClinique"), { loading: charger });
const ModuleDocuments = dynamic(() => import("./ModuleDocuments"), { loading: charger });
const ModuleRelation = dynamic(() => import("./relation/ModuleRelation"), { loading: charger });

/**
 * Chiffres des onglets : pièces en cours au dossier, messages non lus du
 * patient. Pour la fiche d'un proche, la conversation est celle du titulaire :
 * pas de chiffre (il faudrait d'abord lire qui il est). `null` : pas encore su.
 */
export function useNombresModules(ctx: ContexteFiche): Record<string, number | null> {
  const { type, id } = lirePatientCle(ctx.cle);
  const documents = useNombreDocuments(ctx.pour, ctx.revision("documents"));
  const relation = useNonLus(type === "compte" ? id : null, ctx.medecinId, ctx.revision("relation"));
  return { documents, relation };
}

const seulementMedecin = (ctx: ContexteFiche) => ctx.role === "medecin";

export const MODULES: ModuleFiche[] = [
  {
    id: "dossier", libelle: "Dossier clinique", libelleCourt: "Clinique",
    Composant: ModuleDossierClinique, permission: seulementMedecin,
  },
  {
    id: "documents", libelle: "Ordonnances et documents", libelleCourt: "Ordonnances",
    Composant: ModuleDocuments, permission: seulementMedecin,
  },
  {
    id: "relation", libelle: "Relation patient", libelleCourt: "Relation",
    Composant: ModuleRelation, permission: seulementMedecin,
  },
];

export const MODULE_PAR_DEFAUT = MODULES[0].id;
