"use client";

import { useState } from "react";
import { ApercuSeuils, CANAUX } from "@/components/assistant/FenetresSuivi";
import { lisible, useVerrou } from "@/components/assistant/communs";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, Liste, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { notifier } from "@/components/vitalis/notifications";
import { BORNES_SEUILS, MODELE_AVERTISSEMENT_DEFAUT } from "@/lib/suivi-absence";
import { enregistrerParametresSuivi, type ParametresSuivi } from "@/lib/suivi-absence-donnees";

/** Seuils, période, canal et modèle de message du suivi d'absence. Médecin seulement : la base refuse les autres. */

const { seuil, taux, miniRdv } = BORNES_SEUILS;

/** Entier dans ses bornes, ou nul. */
const lire = (texte: string, { min, max }: { min: number; max: number }) => {
  const n = Number(texte);
  return texte.trim() && Number.isInteger(n) && n >= min && n <= max ? n : null;
};

export default function ReglagesAbsence({ medecinId, parametres, onFermer, apres }: {
  medecinId: string;
  parametres: ParametresSuivi;
  onFermer: () => void;
  /** Après un enregistrement réussi. */
  apres: () => void;
}) {
  const verrou = useVerrou();
  const [depart] = useState(() => ({
    bas: `${parametres.seuilBas}`, haut: `${parametres.seuilHaut}`, taux: `${Math.round(parametres.tauxHaut * 100)}`,
    mini: `${parametres.miniRdv}`, periode: parametres.periodeMois, canal: parametres.canalDefaut, modele: parametres.modele,
  }));
  const [saisie, setSaisie] = useState(depart);
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const poser = (champs: Partial<typeof saisie>) => {
    setSaisie({ ...saisie, ...champs });
    setErreur("");
  };

  const lu = {
    seuilBas: lire(saisie.bas, seuil), seuilHaut: lire(saisie.haut, seuil),
    tauxHaut: lire(saisie.taux, taux), miniRdv: lire(saisie.mini, miniRdv),
  };
  // Un pourcentage non touché garde sa valeur exacte, sans l'arrondi de l'écran.
  const part = saisie.taux === depart.taux ? parametres.tauxHaut : lu.tauxHaut === null ? null : lu.tauxHaut / 100;
  const complet: ParametresSuivi | null =
    lu.seuilBas !== null && lu.seuilHaut !== null && part !== null && lu.miniRdv !== null
      ? {
        seuilBas: lu.seuilBas, seuilHaut: lu.seuilHaut, tauxHaut: part, miniRdv: lu.miniRdv,
        periodeMois: saisie.periode, canalDefaut: saisie.canal, modele: saisie.modele,
      }
      : null;
  const faute = (valeur: number | null, { min, max }: { min: number; max: number }) =>
    tente && valeur === null ? `Indiquez un nombre entier de ${min} à ${max}.` : null;
  const modeleCourt = saisie.modele.trim().length < 20;

  async function enregistrer() {
    setTente(true);
    if (!complet || modeleCourt) return;
    if (complet.seuilHaut < complet.seuilBas) {
      return setErreur("Le seuil « Absences répétées » doit être au moins égal au seuil « À surveiller ».");
    }
    setEnCours(true);
    setErreur("");
    const res = await enregistrerParametresSuivi(medecinId, complet).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    notifier("Réglages enregistrés.");
    apres();
    onFermer();
  }

  return (
    <Fenetre
      titre="Réglages du suivi" sousTitre="Seuils, période et message" onFermer={onFermer} bloquee={enCours}
      modifiee={JSON.stringify(saisie) !== JSON.stringify(depart)} onEnvoyer={() => verrou(enregistrer)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton niveau="principal" type="submit" enCours={enCours}>{enCours ? "Enregistrement…" : "Enregistrer"}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <div className="vt-grille">
          <Champ
            libelle="« À surveiller » à partir de" aide="Nombre d’absences" type="number" inputMode="numeric" {...seuil}
            value={saisie.bas} erreur={faute(lu.seuilBas, seuil)} onChange={(e) => poser({ bas: e.target.value })}
          />
          <Champ
            libelle="« Absences répétées » à partir de" aide="Nombre d’absences" type="number" inputMode="numeric" {...seuil}
            value={saisie.haut} erreur={faute(lu.seuilHaut, seuil)} onChange={(e) => poser({ haut: e.target.value })}
          />
          <Champ
            libelle="Ou un taux d’absence de" aide="En pourcentage" type="number" inputMode="numeric" {...taux}
            value={saisie.taux} erreur={faute(lu.tauxHaut, taux)} onChange={(e) => poser({ taux: e.target.value })}
          />
          <Champ
            libelle="Taux compté à partir de" aide="Nombre de rendez-vous terminés" type="number" inputMode="numeric" {...miniRdv}
            value={saisie.mini} erreur={faute(lu.miniRdv, miniRdv)} onChange={(e) => poser({ mini: e.target.value })}
          />
        </div>
        {complet && <ApercuSeuils seuils={complet} />}
        <div className="vt-grille">
          <Liste libelle="Période observée" value={saisie.periode} onChange={(e) => poser({ periode: Number(e.target.value) })}>
            {[...new Set([3, 6, 12, 24, depart.periode])].map((m) => <option key={m} value={m}>{m} mois glissants</option>)}
          </Liste>
          <Liste
            libelle="Canal d’avertissement par défaut" value={saisie.canal}
            onChange={(e) => poser({ canal: e.target.value as ParametresSuivi["canalDefaut"] })}
          >
            {Object.entries(CANAUX).map(([cle, libelle]) => <option key={cle} value={cle}>{libelle}</option>)}
          </Liste>
        </div>
        <ZoneTexte
          libelle="Modèle de message" rows={5} maxLength={1000} value={saisie.modele}
          erreur={tente && modeleCourt ? "Écrivez au moins 20 caractères." : null}
          aide="[Prénom] et [professionnel] sont remplacés à l’envoi. Le message se relit, patient par patient, avant de partir."
          onChange={(e) => poser({ modele: e.target.value })}
        />
        {saisie.modele !== MODELE_AVERTISSEMENT_DEFAUT && (
          <div><Bouton onClick={() => poser({ modele: MODELE_AVERTISSEMENT_DEFAUT })}>Rétablir le modèle d’origine</Bouton></div>
        )}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
