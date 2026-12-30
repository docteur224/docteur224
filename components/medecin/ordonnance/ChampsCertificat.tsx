"use client";

import { useState } from "react";
import { Message } from "@/components/vitalis/base";
import { Champ, Choix, Liste } from "@/components/vitalis/champs";
import {
  joursArret,
  MODELES,
  remplirModele,
  type CleModele,
  type ContexteModele,
} from "@/lib/modeles-certificats";

/*
 * Certificats médicaux et arrêts de travail : le modèle choisi pré-remplit
 * le titre et le texte avec l'identité du patient et du médecin.
 *
 * Le texte reste modifiable dessous : changer un champ ici le RÉÉCRIT (le
 * modèle repart de zéro), modifier le texte lui-même ne touche à rien ici.
 */

export type BaseModele = Omit<ContexteModele, "aujourdhui">;

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const plusJours = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

interface Champs {
  cle: CleModele;
  sport: string;
  competition: boolean;
  debut: string;
  fin: string;
  sortiesAutorisees: boolean;
  prolongation: boolean;
}

export function champsInitiaux(type: "certificat" | "arret_travail"): Champs {
  const j = aujourdhui();
  return {
    cle: type === "arret_travail" ? "arret" : "constatation",
    sport: "",
    competition: false,
    debut: j,
    fin: plusJours(j, 2),
    sortiesAutorisees: true,
    prolongation: false,
  };
}

/** Titre et texte du modèle pour ces champs. */
export function texteModele(base: BaseModele, c: Champs) {
  return remplirModele(c.cle, { ...base, ...c, aujourdhui: aujourdhui() });
}

export default function ChampsCertificat({
  type,
  base,
  onRemplir,
}: {
  type: "certificat" | "arret_travail";
  base: BaseModele;
  onRemplir: (r: { titre: string; texte: string }) => void;
}) {
  const [champs, setChamps] = useState<Champs>(() => champsInitiaux(type));
  const modeles = MODELES.filter((m) => m.type === type);

  function changer(partiel: Partial<Champs>) {
    const suivant = { ...champs, ...partiel };
    setChamps(suivant);
    onRemplir(texteModele(base, suivant));
  }

  const jours = joursArret(champs.debut, champs.fin);

  return (
    <div className="vt-pile">
      {modeles.length > 1 && (
        <Liste libelle="Modèle" value={champs.cle} onChange={(e) => changer({ cle: e.target.value as CleModele })}>
          {modeles.map((m) => <option key={m.cle} value={m.cle}>{m.libelle}</option>)}
        </Liste>
      )}

      {champs.cle === "sport" && (
        <>
          <Champ libelle="Sport" placeholder="football, athlétisme…" value={champs.sport} onChange={(e) => changer({ sport: e.target.value })} />
          <div><Choix checked={champs.competition} onChange={(e) => changer({ competition: e.target.checked })}>En compétition</Choix></div>
        </>
      )}

      {champs.cle === "arret" && (
        <>
          <div className="vt-grille">
            <Champ libelle="Du" type="date" value={champs.debut} onChange={(e) => changer({ debut: e.target.value })} />
            <Champ libelle="Au (inclus)" type="date" min={champs.debut} value={champs.fin} onChange={(e) => changer({ fin: e.target.value })} />
          </div>
          {jours
            ? <p className="vt-fort">{jours} jour{jours > 1 ? "s" : ""} d’arrêt</p>
            : <Message ton="danger" compact>La date de fin précède la date de début.</Message>}
          <div className="vt-rangee vt-rangee-aeree">
            <Choix checked={champs.sortiesAutorisees} onChange={(e) => changer({ sortiesAutorisees: e.target.checked })}>Sorties autorisées</Choix>
            <Choix checked={champs.prolongation} onChange={(e) => changer({ prolongation: e.target.checked })}>Prolongation</Choix>
          </div>
          <p className="vt-meta">L’arrêt de travail ne mentionne aucun diagnostic : il est destiné à l’employeur.</p>
        </>
      )}

      <p className="vt-meta">Texte pré-rempli ci-dessous, à relire et compléter. Changer un champ ici réécrit le texte.</p>
    </div>
  );
}
