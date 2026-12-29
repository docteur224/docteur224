"use client";

import { useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import {
  Attente, Bouton, Carte, EtatErreur, EtatVide, Message, Statut, type Ton,
} from "@/components/vitalis/base";
import { Champ, Choix, Liste, Segments } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Calendar, Plus, RefreshCw, type Icone } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  LIBELLE_ETAT, ajouterAbsence, erreurSaisie, etatAbsence, modifierAbsence, periodeLisible, rdvPendantAbsence,
  saisieVierge, supprimerAbsence, useAbsences, versSaisie, type Absence, type EtatAbsence, type SaisieAbsence,
} from "@/lib/absences";
import { JOURS_NOMS, ORDRE_SEMAINE } from "@/lib/horaires";
import { useContextePro } from "@/lib/pro";

/*
 * Congés et absences du médecin, vus par l'assistant(e). Jumeau de
 * components/pro/CongesAbsences, qui sert encore à l'espace médecin. La
 * fermeture des créneaux est jugée en base (`absence_couvre`).
 */
const TONS: Record<EtatAbsence, [Ton, Icone?]> = {
  en_cours: ["attente"], programme: ["info", Calendar], recurrent: ["info", RefreshCw], passe: ["neutre"],
};

export default function Conges({ medecinId, peutModifier, apres }: {
  medecinId: string | null;
  peutModifier: boolean;
  /** Après chaque écriture. */
  apres: () => void;
}) {
  const { chargement: contexte } = useContextePro();
  const { absences, chargement, erreur, recharger } = useAbsences(medecinId ?? undefined);
  const [saisie, setSaisie] = useState<"nouvelle" | Absence | null>(null);
  const [aSupprimer, setASupprimer] = useState<Absence | null>(null);
  const relire = () => {
    recharger();
    apres();
  };

  return (
    <Carte
      titre="Congés et absences" corps={false}
      description="Les créneaux couverts par une absence ne sont plus proposés aux patients."
      action={peutModifier && <Bouton icone={Plus} onClick={() => setSaisie("nouvelle")}>Ajouter une absence</Bouton>}
    >
      {chargement || (!medecinId && contexte) ? (
        [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={40} /></div>)
      ) : erreur || !medecinId ? (
        <EtatErreur titre="Les absences n’ont pas pu être chargées" reessayer={recharger} />
      ) : absences.length === 0 ? (
        <EtatVide icone={Calendar} titre="Aucune absence enregistrée">
          Vacances, formation ou jour de repos du médecin apparaîtront ici.
        </EtatVide>
      ) : (
        <div className="vt-lignes vt-lignes-sans-avatar">
          {absences.map((a) => {
            const etat = etatAbsence(a);
            const [ton, icone] = TONS[etat];
            return (
              <div key={a.id} className="vt-ligne">
                <div className="vt-ligne-texte">
                  <p className="vt-fort vt-coupable">{a.motif}</p>
                  <p className="vt-meta">{periodeLisible(a)}</p>
                </div>
                <div className="vt-ligne-suite">
                  <Statut ton={ton} icone={icone}>{LIBELLE_ETAT[etat]}</Statut>
                  {peutModifier && (
                    <div className="vt-rangee">
                      <Bouton aria-label={`Modifier l’absence ${a.motif}`} onClick={() => setSaisie(a)}>Modifier</Bouton>
                      <Bouton className="vt-texte-danger" aria-label={`Annuler l’absence ${a.motif}`} onClick={() => setASupprimer(a)}>
                        Annuler
                      </Bouton>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {saisie && medecinId && (
        <SaisieConge
          medecinId={medecinId} absence={saisie === "nouvelle" ? null : saisie}
          onFermer={() => setSaisie(null)} apres={relire}
        />
      )}
      {aSupprimer && (
        <Confirmation
          titre={`Annuler l’absence « ${aSupprimer.motif} » ?`} action="Annuler l’absence" annuler="Garder" destructif
          onFermer={() => setASupprimer(null)}
          onConfirmer={async () => {
            const res = await supprimerAbsence(aSupprimer.id);
            if (res.erreur) return lisible(res.erreur);
            notifier("Absence annulée.");
            relire();
          }}
        >
          {periodeLisible(aSupprimer)}. Les créneaux concernés redeviendront réservables.
        </Confirmation>
      )}
    </Carte>
  );
}

const FORMES = [
  { cle: "periode", libelle: "Sur une période" },
  { cle: "recurrente", libelle: "Chaque semaine" },
] as const;

function SaisieConge({ medecinId, absence, onFermer, apres }: {
  medecinId: string;
  /** Nulle : nouvelle absence. */
  absence: Absence | null;
  onFermer: () => void;
  apres: () => void;
}) {
  const verrou = useVerrou();
  const [depart] = useState<SaisieAbsence>(() => (absence ? versSaisie(absence) : saisieVierge()));
  const [saisie, setSaisie] = useState(depart);
  const [enCours, setEnCours] = useState<"compte" | "envoi" | null>(null);
  const [erreur, setErreur] = useState("");
  /** Rendez-vous déjà pris sur la période : un avertissement, pas un refus. */
  const [conflits, setConflits] = useState<number | "illisible" | null>(null);

  // Le comptage parle de ce qui est à l'écran : toute saisie le périme.
  const poser = (champs: Partial<SaisieAbsence>) => {
    setSaisie({ ...saisie, ...champs });
    setErreur("");
    setConflits(null);
  };

  async function verifier() {
    const faute = erreurSaisie({ ...saisie, motif: "Vérification" });
    if (faute) return setErreur(faute);
    setEnCours("compte");
    const nb = await rdvPendantAbsence(medecinId, saisie).catch(() => null);
    setEnCours(null);
    setConflits(nb ?? "illisible");
  }

  async function enregistrer() {
    setEnCours("envoi");
    setErreur("");
    const res = await (absence ? modifierAbsence(absence.id, saisie) : ajouterAbsence(medecinId, saisie))
      .catch((e: Error) => ({ erreur: e.message }));
    setEnCours(null);
    if (res.erreur) return setErreur(lisible(res.erreur));
    notifier(absence ? "Absence modifiée." : "Absence enregistrée.");
    apres();
    onFermer();
  }

  return (
    <Fenetre
      titre={absence ? "Modifier l’absence" : "Nouvelle absence"}
      sousTitre="Les créneaux concernés seront fermés à la réservation."
      onFermer={onFermer} bloquee={enCours === "envoi"} modifiee={JSON.stringify(saisie) !== JSON.stringify(depart)}
      onEnvoyer={() => verrou(enregistrer)}
      pied={
        <>
          <BoutonFermer disabled={enCours === "envoi"} />
          <Bouton niveau="principal" type="submit" enCours={enCours === "envoi"}>
            {enCours === "envoi" ? "Enregistrement…" : absence ? "Enregistrer" : "Ajouter l’absence"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Champ
          libelle="Motif" required maxLength={80} placeholder="Vacances annuelles, congrès, formation…"
          value={saisie.motif} onChange={(e) => poser({ motif: e.target.value })}
        />
        <div><Segments libelle="Type d’absence" options={FORMES} valeur={saisie.forme} onChange={(forme) => poser({ forme })} /></div>
        {saisie.forme === "periode" ? (
          <div className="vt-grille">
            <Champ
              libelle="Du" type="date" required value={saisie.dateDebut}
              // La fin suit le début tant qu'elle le précède : jamais de période à l'envers.
              onChange={(e) => poser({
                dateDebut: e.target.value, dateFin: saisie.dateFin < e.target.value ? e.target.value : saisie.dateFin,
              })}
            />
            <Champ
              libelle="Au" type="date" required min={saisie.dateDebut} value={saisie.dateFin}
              onChange={(e) => poser({ dateFin: e.target.value })}
            />
          </div>
        ) : (
          <Liste libelle="Jour de la semaine" value={saisie.jourSemaine} onChange={(e) => poser({ jourSemaine: Number(e.target.value) })}>
            {ORDRE_SEMAINE.map((j) => <option key={j} value={j}>{JOURS_NOMS[j]}</option>)}
          </Liste>
        )}
        <Choix checked={saisie.journeeEntiere} onChange={(e) => poser({ journeeEntiere: e.target.checked })}>Journée entière</Choix>
        {!saisie.journeeEntiere && (
          <div className="vt-grille">
            <Champ libelle="De" type="time" step={1800} required value={saisie.heureDebut} onChange={(e) => poser({ heureDebut: e.target.value })} />
            <Champ libelle="À" type="time" step={1800} required value={saisie.heureFin} onChange={(e) => poser({ heureFin: e.target.value })} />
          </div>
        )}
        <div><Bouton enCours={enCours === "compte"} onClick={() => verrou(verifier)}>Vérifier les rendez-vous déjà pris</Bouton></div>
        {conflits === "illisible" ? (
          <Message ton="danger" annonce>La vérification n’a pas abouti. Vous pouvez réessayer, ou enregistrer sans elle.</Message>
        ) : conflits === 0 ? (
          <Message ton="succes" annonce>Aucun rendez-vous n’est pris sur cette période.</Message>
        ) : conflits !== null && (
          <Message ton="attente" annonce>
            {conflits} rendez-vous {conflits > 1 ? "sont déjà pris" : "est déjà pris"} sur cette période. Ils ne seront pas annulés :
            prévenez ces patients depuis l’agenda.
          </Message>
        )}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
