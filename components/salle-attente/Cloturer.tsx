"use client";

import { useState } from "react";
import type { Gestes } from "@/components/salle-attente/gestes";
import { Bouton, Message } from "@/components/vitalis/base";
import { Choix, Liste } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { useVerrou } from "@/components/vitalis/verrou";
import { formatDateLongue } from "@/lib/dates";
import {
  aCloturer, duree, finProposee, finsPossibles, heureDe, nomComplet, sansStatutFinal, suspendu, type Journee, type PatientSalle, type StatutFinal,
} from "@/lib/salle-attente/regles";
import { T } from "@/lib/salle-attente/textes";

const C = T.cloture;

function etatDe(p: PatientSalle): string {
  const heure = p.arrive_a ? heureDe(p.arrive_a) : p.heure;
  return p.statut in C.etat ? C.etat[p.statut as keyof typeof C.etat](heure) : "";
}

/** Un statut final par patient, pour aujourd'hui ou pour les jours passés. Rien n'est enregistré sans « Valider ». */
export default function Cloturer({ journee, passes, coupe, maintenant, gestes, onFermer }: {
  journee: Journee;
  /** Les jours passés, plutôt qu'aujourd'hui. */
  passes?: boolean;
  coupe: boolean;
  maintenant: number;
  gestes: Gestes;
  onFermer: () => void;
}) {
  const verrou = useVerrou();
  const [choix, setChoix] = useState<Record<string, StatutFinal | "">>({});
  const [enCours, setEnCours] = useState<"statuts" | "coupure" | null>(null);
  const [erreurs, setErreurs] = useState<string[]>([]);
  /** La case répond au doigt ; la base confirme ensuite. */
  const [coche, setCoche] = useState<boolean | null>(null);

  const jour = aCloturer(journee, maintenant);
  const patients = passes ? (journee.fin?.veille ?? []).filter(sansStatutFinal) : jour.patients;
  const medecins = journee.medecins.filter((m) => m.droits.statuts);
  const salles = journee.salles.filter((s) => medecins.some((m) => m.salle_id === s.id));
  const signalee = coche ?? (salles.length > 0 && salles.every((s) => journee.fin?.signalees.includes(s.id)));
  const medecinDe = (p: PatientSalle) => journee.medecins.find((m) => m.id === p.medecin_id);
  const valeurDe = (p: PatientSalle) => {
    const m = medecinDe(p);
    // Un choix devenu impossible (patient arrivé entre-temps) ne compte plus.
    const choisi = choix[p.id];
    return choisi === "" || (choisi && finsPossibles(p).includes(choisi)) ? choisi : finProposee(p, !!passes || !m || suspendu(journee, m, coupe || signalee)) ?? "";
  };
  const retenus = patients.flatMap((patient) => {
    const statut = valeurDe(patient);
    return statut ? [{ patient, statut }] : [];
  });

  const valider = () => verrou(async () => {
    if (retenus.length === 0) return;
    setEnCours("statuts");
    setErreurs([]);
    const refus = await gestes.cloturer(retenus);
    setEnCours(null);
    if (refus.length === 0) onFermer();
    else setErreurs(refus);
  });
  const signaler = (coupure: boolean) => verrou(async () => {
    setEnCours("coupure");
    setCoche(coupure);
    const erreur = await gestes.signalerCoupure(salles, coupure);
    setEnCours(null);
    setCoche(null);
    setErreurs(erreur ? [erreur] : []);
  });

  return (
    <Fenetre
      titre={passes ? C.veille.titre : C.titre} sousTitre={passes ? C.veille.sousTitre : C.aFinir(patients.length, jour.futurs, jour.demandes)}
      onFermer={onFermer} onEnvoyer={valider} bloquee={!!enCours}
      pied={
        <>
          <BoutonFermer disabled={!!enCours}>Fermer</BoutonFermer>
          <Bouton type="submit" niveau="principal" disabled={retenus.length === 0 || enCours === "coupure"} enCours={enCours === "statuts"}>
            {C.valider(retenus.length)}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {!passes && (
          <div>
            <Choix checked={signalee} disabled={!!enCours} onChange={(e) => signaler(e.target.checked)}>{C.coupure}</Choix>
            <p className="vt-meta" aria-live="polite">{signalee ? C.minuitSuspendu : C.minuit}</p>
          </div>
        )}
        {!passes && !signalee && medecins.map((m) => {
          const minutes = journee.fin?.medecins[m.id]?.coupure;
          if (minutes) return <Message key={m.id} ton="attente">{C.constatee(m.nom, duree(minutes))}</Message>;
          return m.absent && patients.some((p) => p.medecin_id === m.id && p.statut === "confirme")
            ? <Message key={m.id} ton="attente">{C.absent(m.nom)}</Message> : null;
        })}
        {patients.length > 0 && (
          <ul className="vt-salle-repartition vt-salle-cloture">
            {patients.map((p) => (
              <li key={p.id}>
                <div className="vt-coupe">
                  <p className="vt-fort">{nomComplet(p)}</p>
                  <p className="vt-meta">{[passes && formatDateLongue(p.date), medecinDe(p)?.nom, etatDe(p)].filter(Boolean).join(", ")}</p>
                </div>
                <Liste
                  compacte libelle={C.statutDe(nomComplet(p))} value={valeurDe(p)} disabled={!!enCours}
                  onChange={(e) => setChoix((x) => ({ ...x, [p.id]: e.target.value as StatutFinal | "" }))}
                >
                  <option value="">{C.aDecider}</option>
                  {finsPossibles(p).map((s) => <option key={s} value={s}>{C.choix[s]}</option>)}
                </Liste>
              </li>
            ))}
          </ul>
        )}
        {retenus.some((x) => x.statut === "absent") && <p className="vt-meta">{C.prevenus}</p>}
        {erreurs.length > 0 && (
          <Message ton="danger" annonce titre={C.refus}>
            <ul>{erreurs.map((e) => <li key={e}>{e}</li>)}</ul>
          </Message>
        )}
      </div>
    </Fenetre>
  );
}

/** L'heure de fermeture est passée, et il reste des patients à clore : le rappel porte alors le bouton. */
export function rappelCloture(journee: Journee, maintenant: number): boolean {
  const jour = aCloturer(journee, maintenant);
  return !!journee.fin && jour.heure && jour.patients.length > 0;
}

/** Deux rappels : à l'heure de fermeture, puis le lendemain pour ce qui reste. */
export function RappelsCloture({ journee, maintenant, ouvrir }: { journee: Journee; maintenant: number; ouvrir: (passes: boolean) => void }) {
  if (!journee.fin) return null;
  const restants = journee.fin.veille.filter(sansStatutFinal);
  const jour = aCloturer(journee, maintenant);
  return (
    <>
      {restants.length > 0 && (
        <Message ton="attente" titre={C.veille.rappel(restants.length)} action={<Bouton petit onClick={() => ouvrir(true)}>{C.veille.bouton}</Bouton>}>
          {restants.some((p) => p.coupure) ? C.veille.coupure : C.veille.autre}
        </Message>
      )}
      {rappelCloture(journee, maintenant) && (
        <Message titre={C.rappel(jour.patients.length)} action={<Bouton petit onClick={() => ouvrir(false)}>{C.bouton}</Bouton>} />
      )}
    </>
  );
}
