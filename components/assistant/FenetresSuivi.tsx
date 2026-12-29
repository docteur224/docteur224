"use client";

import { useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import { Adresse, Bouton, BoutonLien, Message, Statut } from "@/components/vitalis/base";
import { Valeur, ZoneTexte } from "@/components/vitalis/champs";
import { Recap } from "@/components/vitalis/etapes";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { ArrowLeft, Check, CircleUser, Eye, RotateCcw, Send, TriangleAlert } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { formatDateCourte } from "@/lib/dates";
import { formatTelephone } from "@/lib/rdv-utils";
import {
  formatPourcent as pourcentage, libelleNiveau, niveauRisque, remplirModele, tauxNoShow, type NiveauAbsence, type SeuilsAbsence,
} from "@/lib/suivi-absence";
import { avertirPatient, reinitialiserCompteur, type LigneSuivi, type ParametresSuivi } from "@/lib/suivi-absence-donnees";

const APPARENCE = { correct: ["neutre", Check], a_surveiller: ["attente", Eye], a_risque: ["danger", TriangleAlert] } as const;

export function StatutAbsence({ niveau }: { niveau: NiveauAbsence }) {
  const [ton, icone] = APPARENCE[niveau];
  return <Statut ton={ton} icone={icone}>{libelleNiveau(niveau)}</Statut>;
}

/** « 100 % » d'un seul tenant. */
export const formatPourcent = (part: number) => pourcentage(part).replace(/\s/, "\u00a0");

/** « Surveillé » n'est dit que d'un patient réellement signalé. */
export function libelleSuivi(l: LigneSuivi): string {
  if (!l.avertiLe) return l.niveau === "correct" ? "—" : "Surveillé";
  const fois = l.nbAvertissements > 1 ? ` (${l.nbAvertissements} fois)` : "";
  return `Averti le ${formatDateCourte(l.avertiLe.slice(0, 10))}${fois}`;
}

const pluriel = (n: number) => (n > 1 ? "s" : "");

/* ---- Un patient : avertir, ou remettre le compteur à zéro ---------------------- */

type Canal = ParametresSuivi["canalDefaut"];
export const CANAUX: Record<Canal, string> = { whatsapp: "WhatsApp", sms: "SMS", email: "E-mail" };

export function PatientSuivi({ ligne, nom, parametres, professionnel, lienFiche, onFermer, apres }: {
  ligne: LigneSuivi;
  nom: string;
  parametres: ParametresSuivi;
  /** Nom du médecin, tel que le patient le lira. */
  professionnel: string;
  /** Dossier du patient, dans l'espace médecin seulement. */
  lienFiche?: string;
  onFermer: () => void;
  /** Après un geste réussi. */
  apres: () => void;
}) {
  const verrou = useVerrou();
  const [vue, setVue] = useState<"detail" | "avertir" | "zero">("detail");
  const joignable = (c: Canal) => !!(c === "email" ? ligne.email : ligne.telephone);
  const canaux = Object.keys(CANAUX) as Canal[];
  const premier = joignable(parametres.canalDefaut) ? parametres.canalDefaut : canaux.find(joignable);
  const [canal, setCanal] = useState(premier);
  const [modele] = useState(() => remplirModele(parametres.modele, { prenom: ligne.prenom, professionnel }));
  const [texte, setTexte] = useState(modele);
  const [motif, setMotif] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  const reussi = (annonce: string) => {
    notifier(annonce);
    apres();
    onFermer();
  };
  const revenir = () => {
    setVue("detail");
    setErreur("");
  };

  async function avertir() {
    if (!canal) return;
    if (texte.trim().length < 20) return setErreur("Le message est trop court pour être envoyé.");
    setEnCours(true);
    setErreur("");
    const { erreur: echec, resultat } = await avertirPatient({ cle: ligne.cle, texte: texte.trim(), canal })
      .catch((e: Error): Awaited<ReturnType<typeof avertirPatient>> => ({ erreur: e.message }));
    setEnCours(false);
    if (echec) return setErreur(lisible(echec));
    if (!resultat?.previenu) return setErreur(resultat?.erreurs?.[0] ?? "Le message n’a pas pu partir.");
    reussi(
      resultat.simule ? "Message préparé, mais non parti : l’envoi réel n’est pas encore en service."
        : `Message envoyé par ${{ email: "e-mail", sms: "SMS" }[resultat.canal ?? ""] ?? "WhatsApp"}.`
    );
  }

  async function remettreAZero() {
    setEnCours(true);
    setErreur("");
    const res = await reinitialiserCompteur(ligne.cle, motif).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    reussi("Compteur remis à zéro. Les rendez-vous restent au dossier.");
  }

  const retour = <Bouton icone={ArrowLeft} disabled={enCours} onClick={revenir}>Retour</Bouton>;
  return (
    <Fenetre
      titre={nom} onFermer={onFermer} bloquee={enCours} modifiee={texte !== modele || motif !== ""}
      sousTitre={
        vue === "avertir" ? "Rappel de ponctualité" : vue === "zero" ? "Remettre le compteur à zéro"
          : `${ligne.absences} absence${pluriel(ligne.absences)} sur ${ligne.termines} rendez-vous`
      }
      pied={
        vue === "detail" ? (
          <>
            <Bouton icone={RotateCcw} onClick={() => setVue("zero")}>Remettre à zéro</Bouton>
            <Bouton niveau="principal" icone={Send} disabled={!premier} onClick={() => setVue("avertir")}>Avertir</Bouton>
          </>
        ) : vue === "avertir" ? (
          <>{retour}<Bouton niveau="principal" icone={Send} enCours={enCours} onClick={() => verrou(avertir)}>{enCours ? "Envoi…" : "Envoyer"}</Bouton></>
        ) : (
          <>{retour}<Bouton niveau="principal" enCours={enCours} onClick={() => verrou(remettreAZero)}>{enCours ? "Enregistrement…" : "Remettre à zéro"}</Bouton></>
        )
      }
    >
      <div className="vt-pile">
        {vue === "detail" && (
          <>
            <div><StatutAbsence niveau={ligne.niveau} /></div>
            <dl className="vt-recap">
              <Recap libelle="Taux d’absence" valeur={formatPourcent(tauxNoShow(ligne))} />
              <Recap libelle="Dernière absence" valeur={ligne.derniereAbsence && formatDateCourte(ligne.derniereAbsence)} />
              <Recap libelle="Suivi" valeur={libelleSuivi(ligne)} />
              <Recap libelle="Téléphone" valeur={ligne.telephone ? formatTelephone(ligne.telephone) : "Aucun numéro connu"} />
              <div>
                <dt>E-mail</dt>
                <dd className="vt-fort">{ligne.email ? <Adresse>{ligne.email}</Adresse> : "Aucune adresse connue"}</dd>
              </div>
            </dl>
            {ligne.remisAZeroLe && (
              <Message>
                Compteur remis à zéro le {formatDateCourte(ligne.remisAZeroLe.slice(0, 10))}
                {ligne.motif && <> (motif : {ligne.motif})</>}. Seules les absences postérieures sont comptées ; les rendez-vous antérieurs
                restent au dossier.
              </Message>
            )}
            {!premier && <Message ton="attente">Aucun numéro ni adresse connus : ce patient ne peut pas être averti d’ici.</Message>}
            {lienFiche && <div><BoutonLien icone={CircleUser} href={lienFiche}>Voir la fiche et l’historique</BoutonLien></div>}
            <p className="vt-meta">
              Cet écran informe : il n’empêche aucune réservation et ne restreint rien pour ce patient.
              {lienFiche && " Vous pouvez continuer à confirmer ses rendez-vous comme ceux de tout le monde."}
            </p>
          </>
        )}
        {vue === "avertir" && (
          <>
            <div role="group" aria-labelledby="suivi-canal">
              <p id="suivi-canal" className="vt-legende">Canal</p>
              <div className="vt-valeurs vt-bloc-suivant">
                {canaux.map((c) => (
                  <Valeur
                    key={c} actif={c === canal} disabled={!joignable(c)} onClick={() => setCanal(c)}
                    title={joignable(c) ? undefined : "Coordonnée inconnue pour ce patient"}
                  >
                    {CANAUX[c]}
                  </Valeur>
                ))}
              </div>
            </div>
            <ZoneTexte
              libelle="Message" rows={7} maxLength={1000} value={texte} onChange={(e) => setTexte(e.target.value)}
              aide={`${texte.length} sur 1000 caractères. ${
                canal === "sms" ? "Un SMS de plus de 160 caractères est facturé en plusieurs segments."
                  : "Relisez : le message part tel quel au patient."
              }`}
            />
            <p className="vt-meta">
              Ce message informe et sensibilise. Il n’annonce aucune sanction, et aucune n’est appliquée : le patient garde exactement les
              mêmes droits de réservation.
            </p>
          </>
        )}
        {vue === "zero" && (
          <>
            <p>
              Le compteur de <b className="vt-fort">{nom}</b> repartira de zéro à partir d’aujourd’hui. {ligne.absences > 1
                ? `Ses ${ligne.absences} absences restent` : "Son absence reste"} au dossier et dans l’historique de ses rendez-vous.
            </p>
            <ZoneTexte
              libelle="Motif (facultatif)" rows={3} maxLength={500} placeholder="Exemple : hospitalisation, erreur de saisie, patient contacté…"
              aide="Le geste est inscrit au journal d’audit, avec son auteur et sa date."
              value={motif} onChange={(e) => setMotif(e.target.value)}
            />
          </>
        )}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}

/* ---- Réglages, en lecture seule --------------------------------------------------- */

const EXEMPLES = [[1, 1], [1, 3], [3, 40]];

/** Trois cas concrets, jugés par la règle qui décide des signaux. */
export function ApercuSeuils({ seuils }: { seuils: SeuilsAbsence }) {
  return (
    <div>
      <p className="vt-legende">Avec ces réglages</p>
      <ul className="vt-pile-serree vt-bloc-suivant">
        {EXEMPLES.map(([absences, termines]) => (
          <li key={termines} className="vt-rangee vt-entre">
            <span>{absences} absence{pluriel(absences)} sur {termines} rendez-vous</span>
            <StatutAbsence niveau={niveauRisque({ absences, termines }, seuils)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReglagesSuivi({ parametres: p, onFermer }: { parametres: ParametresSuivi; onFermer: () => void }) {
  return (
    <Fenetre titre="Réglages du suivi" sousTitre="Lecture seule" onFermer={onFermer} pied={<BoutonFermer>Fermer</BoutonFermer>}>
      <div className="vt-pile">
        <Message>
          Ces seuils relèvent du compte du médecin. Vous les voyez pour savoir ce que signifient les signaux ; il les modifie depuis son
          espace.
        </Message>
        <dl className="vt-recap">
          <Recap libelle="« À surveiller »" valeur={`Dès ${p.seuilBas} absence${pluriel(p.seuilBas)}`} />
          <Recap
            libelle="« Absences répétées »" valeur={`Dès ${p.seuilHaut} absence${pluriel(p.seuilHaut)}`}
            detail={`ou ${formatPourcent(p.tauxHaut)} d’absence, à partir de ${p.miniRdv} rendez-vous terminés`}
          />
          <Recap libelle="Période observée" valeur={`${p.periodeMois} mois glissants`} />
          <Recap libelle="Canal par défaut" valeur={CANAUX[p.canalDefaut]} />
        </dl>
        <ApercuSeuils seuils={p} />
        <div>
          <p className="vt-legende">Modèle de message</p>
          <p className="vt-texte-libre vt-bloc-suivant">{p.modele}</p>
          <p className="vt-meta vt-bloc-suivant">[Prénom] et [professionnel] sont remplacés à l’envoi. Le message se relit avant de partir.</p>
        </div>
      </div>
    </Fenetre>
  );
}
