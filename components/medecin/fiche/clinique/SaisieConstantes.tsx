"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, Liste } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { useVerrou } from "@/components/vitalis/verrou";
import { formatDateCourte } from "@/lib/dates";
import { ajouterConstantes, type Beneficiaire } from "@/lib/dossier-clinique";
import { evaluerGlycemie, evaluerTension, LIBELLES_CONTEXTE, lireNombre, tropPrecis, type ContexteGlycemie } from "@/lib/normes-constantes";
import type { RdvDossier } from "@/lib/pro";
import { useSaisieEnCours } from "../contexte";
import { StatutValeur } from "./commun";

/*
 * Saisie rapide des constantes : une, deux ou les trois mesures d'un coup.
 *
 * Pensée pour le téléphone posé sur le bureau de consultation : clavier
 * numérique, virgule acceptée, unité affichée dans le champ, et l'état de la
 * valeur (normale, élevée…) qui s'affiche pendant la frappe — on voit
 * l'anomalie avant d'enregistrer, pas après.
 */

/** « 2026-10-24T09:30 » à l'heure de l'appareil, pour un champ datetime-local. */
function maintenantLocal(): string {
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

export default function SaisieConstantes({ beneficiaire, nomPatient, consultations, onFermer, onEnregistre }: {
  beneficiaire: Beneficiaire;
  nomPatient: string;
  consultations: RdvDossier[];
  onFermer: () => void;
  onEnregistre: (message: string) => void;
}) {
  const [quand, setQuand] = useState(maintenantLocal);
  const [poids, setPoids] = useState("");
  const [sys, setSys] = useState("");
  const [dia, setDia] = useState("");
  const [glycemie, setGlycemie] = useState("");
  const [contexte, setContexte] = useState<ContexteGlycemie>("a_jeun");
  const [rdv, setRdv] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const verrou = useVerrou();

  const vPoids = lireNombre(poids);
  const vSys = lireNombre(sys);
  const vDia = lireNombre(dia);
  const vGly = lireNombre(glycemie);

  // Ce qui empêche d'enregistrer, mesure par mesure.
  const erreurPoids = Number.isNaN(vPoids) ? "Un nombre, par exemple 72,5."
    : tropPrecis(vPoids) ? "Deux décimales au plus, par exemple 3,25." : null;
  const erreurGlycemie = Number.isNaN(vGly) ? "Un nombre en g/L, par exemple 1,05."
    : tropPrecis(vGly) ? "Deux décimales au plus, par exemple 1,05." : null;
  const erreurTension =
    Number.isNaN(vSys) || Number.isNaN(vDia) ? "Tension : deux nombres entiers, par exemple 120 et 80."
      : (vSys === null) !== (vDia === null) ? "Tension : renseignez la systolique ET la diastolique."
        : vSys !== null && vDia !== null && vSys <= vDia ? "Tension : la systolique doit dépasser la diastolique." : null;
  const aucune = vPoids === null && vSys === null && vDia === null && vGly === null;
  const envoyable = !aucune && !erreurPoids && !erreurTension && !erreurGlycemie;
  const modifiee = [poids, sys, dia, glycemie].some((v) => v.trim() !== "");
  useSaisieEnCours(modifiee);

  const tension = vSys !== null && vDia !== null && !erreurTension ? evaluerTension(vSys, vDia) : null;
  const gly = vGly !== null && !erreurGlycemie ? evaluerGlycemie(vGly, contexte) : null;

  async function enregistrer() {
    if (!envoyable) return;
    setEnCours(true);
    setErreur(null);
    const res = await ajouterConstantes(beneficiaire, {
      le: quand ? new Date(quand).toISOString() : null,
      poidsKg: vPoids,
      sys: vSys,
      dia: vDia,
      glycemie: vGly,
      contexte: vGly === null ? null : contexte,
      rendezVousId: rdv || null,
    }).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    const alerte = [tension, gly].some((e) => e && e.niveau !== "normal");
    onEnregistre(alerte ? "Constantes enregistrées. Une valeur sort des repères usuels." : "Constantes enregistrées.");
  }

  return (
    <Fenetre
      titre="Saisir des constantes" sousTitre={nomPatient} format="large"
      modifiee={modifiee} bloquee={enCours} onFermer={onFermer} onEnvoyer={() => verrou(enregistrer)}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Annuler</BoutonFermer>
          <Bouton type="submit" niveau="principal" enCours={enCours} disabled={!envoyable}>Enregistrer</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <div className="vt-grille">
          <Champ
            libelle="Poids" suffixe="kg" inputMode="decimal" autoComplete="off" placeholder="72,5" value={poids} erreur={erreurPoids}
            onChange={(e) => setPoids(e.target.value)}
          />
        </div>
        <fieldset className="vt-pile-serree">
          <legend className="vt-legende">Tension artérielle</legend>
          <div className="vt-grille">
            <Champ
              libelle="Systolique" suffixe="mmHg" inputMode="numeric" autoComplete="off" placeholder="120" value={sys}
              onChange={(e) => setSys(e.target.value)}
            />
            <Champ
              libelle="Diastolique" suffixe="mmHg" inputMode="numeric" autoComplete="off" placeholder="80" value={dia}
              onChange={(e) => setDia(e.target.value)}
            />
          </div>
          {erreurTension && <Message ton="danger" compact>{erreurTension}</Message>}
          {tension && <div><StatutValeur {...tension} /></div>}
        </fieldset>
        <fieldset className="vt-pile-serree">
          <legend className="vt-legende">Glycémie</legend>
          <div className="vt-grille">
            <Champ
              libelle="Glycémie" suffixe="g/L" inputMode="decimal" autoComplete="off" placeholder="1,05" value={glycemie}
              erreur={erreurGlycemie} onChange={(e) => setGlycemie(e.target.value)}
            />
            <Liste libelle="Moment de la mesure" value={contexte} onChange={(e) => setContexte(e.target.value as ContexteGlycemie)}>
              {(Object.keys(LIBELLES_CONTEXTE) as ContexteGlycemie[]).map((c) => <option key={c} value={c}>{LIBELLES_CONTEXTE[c]}</option>)}
            </Liste>
          </div>
          {gly && <div><StatutValeur {...gly} /></div>}
        </fieldset>
        <div className="vt-grille">
          <Champ libelle="Mesurée le" type="datetime-local" value={quand} onChange={(e) => setQuand(e.target.value)} />
          <Liste libelle="Consultation" value={rdv} onChange={(e) => setRdv(e.target.value)}>
            <option value="">Aucune</option>
            {consultations.map((r) => <option key={r.id} value={r.id}>{formatDateCourte(r.date)} à {r.heure}</option>)}
          </Liste>
        </div>
        <p className="vt-meta">Repères adultes usuels : une aide à la lecture, pas un diagnostic.</p>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
