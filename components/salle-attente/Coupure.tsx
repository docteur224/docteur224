"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { Bouton, Message } from "@/components/vitalis/base";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { oublierRefus, relireJournee, trancher, type useJournee } from "@/lib/salle-attente/donnees";
import { formatDateLongue } from "@/lib/dates";
import { heureDe, nomComplet, type PatientSalle, type StatutSalle } from "@/lib/salle-attente/regles";
import { NOM_GESTE, STATUT_TERMINE, T } from "@/lib/salle-attente/textes";

/** Tout ce que l'écran dit d'une coupure : pendant, puis au retour. */
export default function Coupure({ coupeDepuis, aEnvoyer, refuses, dUnAutre, conflits, jour }: Pick<
  ReturnType<typeof useJournee>, "coupeDepuis" | "aEnvoyer" | "refuses" | "dUnAutre"
> & {
  /** Patients à trancher, parmi ceux dont cette personne gère les statuts. */
  conflits: PatientSalle[];
  /** La journée affichée. */
  jour: string;
}) {
  return (
    <>
      {coupeDepuis !== null ? (
        <Message
          ton="attente" annonce titre={`${T.horsLigne.titre(heureDe(coupeDepuis))}. ${T.horsLigne.aEnvoyer(aEnvoyer)}`}
          action={<Bouton petit onClick={() => void relireJournee()}>Réessayer</Bouton>}
        >
          {T.horsLigne.continuer}
        </Message>
      ) : aEnvoyer > 0 && <Message annonce>{T.horsLigne.envoi(aEnvoyer)}</Message>}
      {dUnAutre > 0 && <Message ton="attente">{T.horsLigne.dUnAutre(dUnAutre)}</Message>}
      {refuses.length > 0 && (
        <Message ton="danger" annonce titre={T.horsLigne.refuses}>
          <ul className="vt-salle-suites">
            {refuses.map((a) => (
              <li key={a.action}>
                <span>
                  <b>{a.nom}</b>, « {NOM_GESTE[a.fonction] ?? "Action"} » à {heureDe(a.clic)} : {lisible(a.refus ?? "")}
                </span>
                <Bouton petit aria-label={`${T.horsLigne.note}, ${a.nom}`} onClick={() => void oublierRefus(a)}>{T.horsLigne.note}</Bouton>
              </li>
            ))}
          </ul>
        </Message>
      )}
      {conflits.map((p) => <Conflit key={p.id} patient={p} aujourdhui={p.date === jour} />)}
    </>
  );
}

/** Un appel ou une consultation retrouvés après coup : le patient est venu, il redevient présent. */
const nomStatut = (s: StatutSalle) => STATUT_TERMINE[s] ?? T.present;

function Conflit({ patient, aujourdhui }: { patient: PatientSalle; aujourdhui: boolean }) {
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState<StatutSalle | null>(null);
  const { actuel, propose } = patient.conflit!;
  const choisir = (statut: StatutSalle) => verrou(async () => {
    setEnCours(statut);
    const r = await trancher(patient, statut);
    setEnCours(null);
    if (r.erreur !== undefined) notifier(lisible(r.erreur), "erreur");
    else notifier(`${nomComplet(patient)} : ${nomStatut(statut).toLowerCase()}.`);
  });
  return (
    <Message ton="attente" annonce titre={`${nomComplet(patient)} (${aujourdhui ? "" : `${formatDateLongue(patient.date)}, `}${patient.heure}) : ${T.horsLigne.trancher}`}>
      <p>
        Enregistré « {nomStatut(actuel)} » sur un appareil, et « {nomStatut(propose)} » pendant la coupure sur un autre.
      </p>
      <div className="vt-valeurs">
        {[actuel, propose].map((s) => (
          <Bouton key={s} petit enCours={enCours === s} disabled={!!enCours} aria-label={`${nomStatut(s)}, ${nomComplet(patient)}`} onClick={() => choisir(s)}>
            {nomStatut(s)}
          </Bouton>
        ))}
      </div>
    </Message>
  );
}
