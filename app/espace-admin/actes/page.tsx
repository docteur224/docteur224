"use client";

import ReferentielMedical, { type FicheReferentiel, type Reglages } from "@/components/admin/ReferentielMedical";
import { Microscope } from "@/components/vitalis/icones";
import { ecrireSynonymes, lireSynonymes } from "@/lib/import-actes";
import { lireTout } from "@/lib/lecture-complete";
import { creerClientNavigateur } from "@/lib/supabase/client";

/*
 * Référentiel des actes prescriptibles (migration 0068) : biologie, amorcée sur
 * la liste modèle OMS des diagnostics in vitro essentiels, et imagerie, dont le
 * catalogue est curé. Écran commun : components/admin/ReferentielMedical.
 *
 * Les SYNONYMES sont le cœur du sujet : un médecin cherche « hémogramme »,
 * « TGO », « écho ». Sans eux, il ne trouve pas et saisit hors référentiel.
 */

interface Acte extends FicheReferentiel {
  domaine: "biologie" | "imagerie";
  libelle: string;
  synonymes: string[] | null;
  code: string | null;
  categorie: string | null;
}

const DOMAINES = [
  { cle: "biologie", libelle: "Biologie" },
  { cle: "imagerie", libelle: "Imagerie" },
] as const;

const REGLAGES: Reglages<Acte> = {
  titre: "Analyses et imagerie",
  description: "Ce que les médecins trouvent en rédigeant une ordonnance de biologie ou d’imagerie. Les synonymes décident de ce qu’on peut taper pour retrouver un acte. Biologie amorcée sur la liste OMS des diagnostics in vitro essentiels.",
  icone: Microscope,
  table: "actes_prescriptibles",
  route: "actes",
  un: "un acte",
  le: "l’acte",
  des: "des actes",
  pluriel: "actes",
  aucun: "Aucun acte ne correspond",
  lire: () => {
    const supabase = creerClientNavigateur();
    return lireTout<Acte>((de, a) => supabase
      .from("actes_prescriptibles")
      .select("id, domaine, libelle, synonymes, code, categorie, actif, origine")
      .order("domaine")
      .order("categorie")
      .order("libelle")
      .order("id")
      .range(de, a));
  },
  nom: (a) => a.libelle,
  complement: (a) => (a.code ? `· ${a.code}` : ""),
  cherchable: (a) => `${a.libelle} ${(a.synonymes ?? []).join(" ")} ${a.categorie ?? ""} ${a.code ?? ""}`,
  inviteRecherche: "Libellé, synonyme ou catégorie",
  colonnes: [
    {
      titre: "Synonymes",
      valeur: (a) => (a.synonymes?.length ? ecrireSynonymes(a.synonymes) : <span className="vt-texte-attente">Aucun</span>),
    },
    { titre: "Catégorie", valeur: (a) => a.categorie },
  ],
  indicateurs: (liste) => {
    const actifs = liste.filter((a) => a.actif);
    return [
      { libelle: "Actifs", valeur: actifs.length },
      { libelle: "Retirés", valeur: liste.length - actifs.length },
      { libelle: "Sans synonyme", valeur: actifs.filter((a) => !a.synonymes?.length).length },
    ];
  },
  onglets: { libelle: "Domaine", champ: "domaine", valeurs: DOMAINES },
  champs: [
    { cle: "domaine", libelle: "Domaine", large: true, choix: DOMAINES },
    { cle: "libelle", libelle: "Libellé", aide: "Tel qu’il s’imprimera sur l’ordonnance.", nomme: true, large: true },
    {
      cle: "synonymes", libelle: "Synonymes", large: true,
      aide: "Séparés par un point-virgule : nfs ; hemogramme ; numeration. Ils décident de ce qu’un médecin peut taper pour retrouver l’acte : sans eux, il faut écrire le libellé exact, et l’acte sera saisi hors référentiel. Les accents n’ont pas d’importance.",
    },
    { cle: "categorie", libelle: "Catégorie", aide: "Hématologie, échographie…" },
    { cle: "code", libelle: "Code", aide: "Nomenclature locale." },
  ],
  saisie: (a) => ({
    domaine: a.domaine, libelle: a.libelle, synonymes: ecrireSynonymes(a.synonymes ?? []), code: a.code ?? "", categorie: a.categorie ?? "",
  }),
  corps: (s) => ({
    domaine: s.domaine,
    libelle: s.libelle.trim(),
    synonymes: lireSynonymes(s.synonymes),
    code: s.code.trim() || null,
    categorie: s.categorie.trim() || null,
  }),
  doublon: "Cet acte existe déjà dans ce domaine.",
  journal: {
    ajout: "A ajouté un acte au référentiel",
    modification: "A modifié un acte du référentiel",
    retrait: "A retiré un acte du référentiel",
    reactivation: "A réactivé un acte du référentiel",
    cible: (fiche) => {
      const a = fiche as Acte;
      return `${DOMAINES.find((d) => d.cle === a.domaine)!.libelle} · ${a.libelle}`;
    },
  },
  ajoute: "ajouté au référentiel",
  importer: {
    regles: (
      <>
        <li>
          Partez de l’<b>export Excel</b> : mêmes colonnes (Domaine, Libellé, Synonymes, Code, Catégorie, Actif). Le{" "}
          <b>domaine</b> et le <b>libellé</b> sont obligatoires.
        </li>
        <li>Les <b>synonymes</b> d’une même ligne se séparent par un point-virgule, pas par une virgule.</li>
        <li>Une ligne qui retrouve le même domaine et le même libellé met à jour ; sinon, elle ajoute.</li>
        <li>Un import ne supprime rien. Pour retirer un acte, mettez « non » dans la colonne Actif.</li>
      </>
    ),
    creation: (c) => [c.libelle, c.domaine, c.categorie].filter(Boolean).join(" · "),
  },
};

export default function PageActes() {
  return <ReferentielMedical reglages={REGLAGES} />;
}
