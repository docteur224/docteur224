"use client";

import ReferentielMedical, { type FicheReferentiel, type Reglages } from "@/components/admin/ReferentielMedical";
import { Pill } from "@/components/vitalis/icones";
import { lireTout } from "@/lib/lecture-complete";
import { creerClientNavigateur } from "@/lib/supabase/client";

/*
 * Base de médicaments (migration 0065), amorcée sur la Liste modèle OMS des
 * médicaments essentiels. Écran commun : components/admin/ReferentielMedical.
 *
 * La CLASSE alimente l'alerte allergie des ordonnances : « pénicillines »,
 * « ains », « sulfamides »… en minuscules, au pluriel. Les dosages s'affichent
 * tels qu'ils sont enregistrés.
 */

interface Medicament extends FicheReferentiel {
  dci: string;
  nom_commercial: string | null;
  dosage: string | null;
  forme: string | null;
  voie: string | null;
  classe: string | null;
}

const joindre = (...parties: unknown[]) => parties.filter(Boolean).join(" · ");

const REGLAGES: Reglages<Medicament> = {
  titre: "Médicaments",
  description: "Ce que les médecins trouvent en rédigeant une ordonnance. La classe alimente l’alerte allergie. Base amorcée sur la liste modèle OMS des médicaments essentiels.",
  icone: Pill,
  table: "medicaments",
  route: "medicaments",
  un: "un médicament",
  le: "le médicament",
  des: "des médicaments",
  pluriel: "médicaments",
  aucun: "Aucun médicament ne correspond",
  lire: () => {
    const supabase = creerClientNavigateur();
    return lireTout<Medicament>((de, a) => supabase
      .from("medicaments")
      .select("id, dci, nom_commercial, dosage, forme, voie, classe, actif, origine")
      .order("dci")
      .order("dosage")
      .order("id")
      .range(de, a));
  },
  nom: (m) => m.dci,
  complement: (m) => (m.nom_commercial ? `(${m.nom_commercial})` : ""),
  cherchable: (m) => `${m.dci} ${m.nom_commercial ?? ""} ${m.classe ?? ""}`,
  inviteRecherche: "DCI, nom commercial ou classe",
  colonnes: [
    { titre: "Dosage · forme · voie", valeur: (m) => joindre(m.dosage, m.forme, m.voie) },
    { titre: "Classe", valeur: (m) => m.classe },
  ],
  indicateurs: (liste) => {
    const actifs = liste.filter((m) => m.actif).length;
    return [
      { libelle: "Médicaments actifs", valeur: actifs },
      { libelle: "Retirés", valeur: liste.length - actifs },
      { libelle: "Issus de la liste OMS", valeur: liste.filter((m) => m.origine === "oms").length },
    ];
  },
  champs: [
    { cle: "dci", libelle: "DCI", aide: "Dénomination commune internationale.", nomme: true, large: true },
    { cle: "nom_commercial", libelle: "Nom commercial" },
    { cle: "dosage", libelle: "Dosage", aide: "500 mg, 5 %…" },
    { cle: "forme", libelle: "Forme", aide: "Comprimé, sirop…" },
    { cle: "voie", libelle: "Voie", aide: "Orale, injectable…" },
    { cle: "classe", libelle: "Classe", aide: "pénicillines, ains, sulfamides… Elle sert à l’alerte allergie.", large: true },
  ],
  saisie: (m) => ({
    dci: m.dci, nom_commercial: m.nom_commercial ?? "", dosage: m.dosage ?? "", forme: m.forme ?? "", voie: m.voie ?? "", classe: m.classe ?? "",
  }),
  corps: (s) => ({
    dci: s.dci.trim(),
    nom_commercial: s.nom_commercial.trim() || null,
    dosage: s.dosage.trim() || null,
    forme: s.forme.trim() || null,
    voie: s.voie.trim() || null,
    classe: s.classe.trim() || null,
  }),
  doublon: "Ce médicament existe déjà (même DCI, dosage et forme).",
  journal: {
    ajout: "A ajouté un médicament à la base",
    modification: "A modifié un médicament de la base",
    retrait: "A retiré un médicament de la base",
    reactivation: "A réactivé un médicament de la base",
    cible: (fiche) => {
      const m = fiche as Medicament;
      return joindre(m.dci, m.dosage, m.forme);
    },
  },
  ajoute: "ajouté à la base",
  importer: {
    regles: (
      <>
        <li>
          Partez de l’<b>export Excel</b> : mêmes colonnes (DCI, Nom commercial, Dosage, Forme, Voie, Classe, Actif).
          Seule la DCI est obligatoire.
        </li>
        <li>Une ligne qui retrouve la même DCI, le même dosage et la même forme met à jour ; sinon, elle ajoute.</li>
        <li>Un import ne supprime rien. Pour retirer un médicament, mettez « non » dans la colonne Actif.</li>
      </>
    ),
    creation: (c) => joindre(c.dci, c.dosage, c.forme, c.classe),
  },
};

export default function PageMedicaments() {
  return <ReferentielMedical reglages={REGLAGES} />;
}
