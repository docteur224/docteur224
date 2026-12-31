"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Gestes } from "@/components/salle-attente/gestes";
import { Attente, Bouton, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { Champ, Choix, Liste, Valeur } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { CalendarX, UserX } from "@/components/vitalis/icones";
import { useVerrou } from "@/components/vitalis/verrou";
import { formatDateLongue } from "@/lib/dates";
import { chargerDestinations, noterAccordSms, relireJournee } from "@/lib/salle-attente/donnees";
import { etatsMedecins, heureDe, nomComplet, type Journee, type MedecinSalle, type PatientSalle } from "@/lib/salle-attente/regles";
import { aVenir, effetTransfert, pourLaBase, repartir, type Destination, type Effet } from "@/lib/salle-attente/repartition";
import { T } from "@/lib/salle-attente/textes";

/*
 * Transférer un patient, déclarer un médecin absent, décaler un rendez-vous.
 * Rien ne part sans confirmation, et le patient n'est prévenu que 15 secondes
 * après : « Annuler » remet tout comme avant.
 */

const O = T.organiser;

/** Les confrères et leurs créneaux libres. Hors connexion : ceux que l'on voit, créneaux inconnus. */
function useDestinations(medecin: string, date: string, journee: Journee, coupe: boolean) {
  const [version, setVersion] = useState(0);
  const [lu, setLu] = useState<{ cle: string; liste: Destination[] | null } | null>(null);
  const cle = `${medecin}|${date}|${version}`;
  useEffect(() => {
    if (coupe) return;
    let actif = true;
    chargerDestinations(medecin, date).then((r) => { if (actif) setLu({ cle, liste: r.valeur ?? null }); });
    return () => { actif = false; };
  }, [medecin, date, cle, coupe]);

  const recharger = () => setVersion((v) => v + 1);
  if (coupe) {
    const salle = journee.medecins.find((m) => m.id === medecin)?.salle_id;
    const liste = etatsMedecins(journee).filter((e) => e.medecin.salle_id === salle).map(({ medecin: m, enAttente }) => (
      { id: m.id, nom: m.nom, cabinet: m.cabinet, absent: m.absent, en_attente: enAttente, libres: null }));
    return { liste, chargement: false, recharger };
  }
  const aJour = lu?.cle === cle;
  return { liste: aJour ? lu.liste : null, chargement: !aJour, recharger };
}

/** Un accord coché ou retiré n'est enregistré qu'avec le reste. */
function useAccords(patients: PatientSalle[]) {
  const [saisis, setSaisis] = useState<Record<string, boolean>>({});
  const accordDe = (p: PatientSalle) => saisis[p.id] ?? p.contact === "sms";
  return {
    accordDe,
    cocher: (p: PatientSalle, accord: boolean) => setSaisis((s) => ({ ...s, [p.id]: accord })),
    async enregistrer(concernes: PatientSalle[]): Promise<string | undefined> {
      for (const p of patients.filter((x) => concernes.includes(x) && accordDe(x) !== (x.contact === "sms"))) {
        const r = await noterAccordSms(p.id, accordDe(p));
        if (r.erreur !== undefined) return r.erreur;
      }
    },
  };
}
type Accords = ReturnType<typeof useAccords>;

/** Comment ce patient saura que son rendez-vous change. */
function Prevenir({ patient, accords, bloque }: { patient: PatientSalle; accords: Accords; bloque: boolean }) {
  if (patient.contact === "sms" || patient.contact === "accord") {
    return (
      <div>
        <Choix checked={accords.accordDe(patient)} disabled={bloque} onChange={(e) => accords.cocher(patient, e.target.checked)}>{O.accord}</Choix>
        <p className="vt-meta">{O.previent.accord}</p>
      </div>
    );
  }
  return <p className="vt-meta">{patient.contact === "aucun" ? O.previent.aucun : O.previent.compte}</p>;
}

const Pied = ({ enCours, bloque, children }: { enCours: boolean; bloque: boolean; children: ReactNode }) => (
  <>
    <BoutonFermer disabled={enCours} />
    <Bouton type="submit" niveau="principal" disabled={bloque} enCours={enCours}>{children}</Bouton>
  </>
);

function Heures({ heures, valeur, onChange, bloque }: { heures: string[]; valeur: string; onChange: (h: string) => void; bloque: boolean }) {
  return [["Matin", heures.filter((h) => h < "13:00")], ["Après-midi", heures.filter((h) => h >= "13:00")]].map(([titre, liste]) => liste.length > 0 && (
    <div key={titre as string} role="group" aria-label={`Créneaux libres, ${(titre as string).toLowerCase()}`}>
      <p className="vt-legende">{titre}</p>
      <div className="vt-valeurs vt-bloc-suivant">
        {(liste as string[]).map((h) => <Valeur key={h} actif={h === valeur} disabled={bloque} onClick={() => onChange(h)}>{h}</Valeur>)}
      </div>
    </div>
  ));
}

/* ---- Transférer un patient ------------------------------------------------------------ */

export function Transferer({ patient, journee, coupe, maintenant, gestes, onFermer }: {
  patient: PatientSalle;
  journee: Journee;
  coupe: boolean;
  maintenant: number;
  gestes: Gestes;
  onFermer: () => void;
}) {
  const verrou = useVerrou();
  const { liste, chargement, recharger } = useDestinations(patient.medecin_id, patient.date, journee, coupe);
  const accords = useAccords([patient]);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [heure, setHeure] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const nom = nomComplet(patient);
  const present = patient.statut === "present";
  const possibles = (liste ?? []).filter((d) => d.id !== patient.medecin_id && !d.absent);
  const vers = possibles.find((d) => d.id === choisi) ?? (possibles.length === 1 ? possibles[0] : undefined);
  const effet = vers && effetTransfert(patient, vers.libres, maintenant);
  const heures = effet?.genre === "nouvelle" ? aVenir(vers!.libres, maintenant) : [];
  const pret = !!effet && effet.genre !== "impossible" && (effet.genre !== "nouvelle" || heures.includes(heure));
  const actuel = journee.medecins.find((m) => m.id === patient.medecin_id)?.nom;

  async function transferer() {
    if (!vers || !effet || !pret) return;
    setEnCours(true);
    setErreur(null);
    const refus = present ? undefined : await accords.enregistrer([patient]);
    const r = refus ? { erreur: refus } : await gestes.transferer(patient, vers, effet.genre === "nouvelle" ? heure : null);
    setEnCours(false);
    if (!r.erreur) return onFermer();
    setErreur(r.erreur);
    setHeure("");
    recharger();
  }

  return (
    <Fenetre
      titre={`${O.transferer} ${nom}`} onFermer={onFermer} onEnvoyer={() => verrou(transferer)} bloquee={enCours}
      sousTitre={[
        actuel && `Actuellement chez ${actuel}`, !patient.sans_rendez_vous && `rendez-vous de ${patient.heure}`,
        patient.arrive_a && `arrivée à ${heureDe(patient.arrive_a)}`,
      ].filter(Boolean).join(", ")}
      pied={<Pied enCours={enCours} bloque={!pret}>{vers ? `Transférer à ${vers.nom}` : O.transferer}</Pied>}
    >
      <div className="vt-pile">
        {chargement ? <Attente hauteur={140} />
          : !liste ? <EtatErreur titre={O.creneauxPerdus} reessayer={recharger} />
          : possibles.length === 0 ? <EtatVide icone={UserX} titre={O.personne}>{O.personneAide}</EtatVide> : (
            <div className="vt-pile-serree" role="radiogroup" aria-label="Nouveau médecin">
              {possibles.map((d) => (
                <label key={d.id} className="vt-salle-vers">
                  <input type="radio" name="vers" value={d.id} checked={vers?.id === d.id} disabled={enCours} onChange={() => { setChoisi(d.id); setHeure(""); }} />
                  <span><b>{d.nom}</b>{d.cabinet && <span className="vt-meta">{T.cabinet(d.cabinet)}</span>}</span>
                  <span className="vt-meta">{d.en_attente} {T.enAttente}</span>
                </label>
              ))}
            </div>
          )}
        {vers && effet && (
          <Message ton={effet.genre === "impossible" ? "attente" : "neutre"} annonce>
            {effet.genre === "garde" ? O.explication.garde(vers.nom, effet.heure)
              : effet.genre === "apres" ? (vers.libres ? O.explication.apres(vers.nom, effet.heure) : O.explication.apresCoupe)
              : effet.genre === "nouvelle" ? O.explication.nouvelle(vers.nom, patient.heure)
              : O.explication[effet.genre](vers.nom)}
            {present && ` ${O.explication.ticket}`} {O.dossier}
          </Message>
        )}
        <Heures heures={heures} valeur={heure} onChange={setHeure} bloque={enCours} />
        {vers && !present && <Prevenir patient={patient} accords={accords} bloque={enCours} />}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}

/* ---- Décaler ou reporter ---------------------------------------------------------------- */

export function Decaler({ patient, journee, maintenant, gestes, onFermer }: {
  patient: PatientSalle;
  journee: Journee;
  maintenant: number;
  gestes: Gestes;
  onFermer: () => void;
}) {
  const verrou = useVerrou();
  const demain = new Date(Date.parse(`${patient.date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const [date, setDate] = useState(patient.date);
  const [heure, setHeure] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const { liste, chargement, recharger } = useDestinations(patient.medecin_id, date, journee, false);
  const accords = useAccords([patient]);
  const libres = liste?.find((d) => d.id === patient.medecin_id)?.libres ?? [];
  const heures = date === patient.date ? aVenir(libres, maintenant) : libres;
  const changer = (jour: string) => {
    if (!jour) return;
    setDate(jour);
    setHeure("");
    setErreur(null);
  };

  async function decaler() {
    if (!heures.includes(heure)) return;
    setEnCours(true);
    setErreur(null);
    const refus = await accords.enregistrer([patient]);
    const r = refus ? { erreur: refus } : await gestes.deplacer(patient, date, heure);
    setEnCours(false);
    if (!r.erreur) return onFermer();
    setErreur(r.erreur);
    setHeure("");
    recharger();
  }

  return (
    <Fenetre
      titre={O.decalage.titre(nomComplet(patient))} onFermer={onFermer} onEnvoyer={() => verrou(decaler)} bloquee={enCours}
      sousTitre={O.decalage.actuel(journee.medecins.find((m) => m.id === patient.medecin_id)?.nom ?? "", patient.heure)}
      pied={
        <Pied enCours={enCours} bloque={!heures.includes(heure)}>
          {!heure ? O.decaler : date === patient.date ? `Décaler à ${heure}` : `Reporter au ${formatDateLongue(date)}, ${heure}`}
        </Pied>
      }
    >
      <div className="vt-pile">
        <div className="vt-valeurs">
          <Valeur actif={date === patient.date} disabled={enCours} onClick={() => changer(patient.date)}>{O.decalage.aujourdhui}</Valeur>
          <Valeur actif={date === demain} disabled={enCours} onClick={() => changer(demain)}>{O.decalage.demain}</Valeur>
        </div>
        <Champ libelle={O.decalage.date} type="date" min={patient.date} value={date} disabled={enCours} onChange={(e) => changer(e.target.value)} />
        <div aria-live="polite">
          {chargement ? <Attente hauteur={120} />
            : !liste ? <EtatErreur titre={O.creneauxPerdus} reessayer={recharger} />
            : heures.length === 0 ? <EtatVide icone={CalendarX} titre={O.decalage.vide}>{O.decalage.videAide}</EtatVide>
            : <div className="vt-pile"><Heures heures={heures} valeur={heure} onChange={setHeure} bloque={enCours} /></div>}
        </div>
        {patient.statut === "en_attente" && <p className="vt-meta">{O.decalage.confirme}</p>}
        <Prevenir patient={patient} accords={accords} bloque={enCours} />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}

/* ---- Médecin absent ----------------------------------------------------------------------- */

const libelleEffet = (e: Effet) => (e.genre === "file" || e.genre === "impossible" ? O.effet[e.genre] : O.effet[e.genre](e.heure));

export function DeclarerAbsent({ medecin, journee, coupe, maintenant, gestes, onFermer }: {
  medecin: MedecinSalle;
  journee: Journee;
  coupe: boolean;
  maintenant: number;
  gestes: Gestes;
  onFermer: () => void;
}) {
  const verrou = useVerrou();
  const { liste, chargement, recharger } = useDestinations(medecin.id, journee.date, journee, coupe);
  const [choix, setChoix] = useState<Record<string, string | null>>({});
  const [tous, setTous] = useState<string | null>(null);
  const [retour, setRetour] = useState(medecin.retour ?? "");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const siens = journee.rdvs.filter((p) => p.medecin_id === medecin.id);
  const appel = siens.find((p) => p.statut === "appele");
  const consultation = siens.find((p) => p.statut === "en_consultation");
  const patients = siens.filter((p) => ["en_attente", "confirme", "present"].includes(p.statut));
  // Hors connexion, seuls les présents changent de médecin : les créneaux ne sont pas à jour.
  const traites = patients.filter((p) => !coupe || p.statut === "present");
  const accords = useAccords(patients);
  const autres = (liste ?? []).filter((d) => d.id !== medecin.id && !d.absent);
  const lignes = repartir(traites, autres, maintenant, choix, retour || null);
  const retourPasse = !!retour && retour <= heureDe(maintenant);
  const repartition = pourLaBase(lignes);
  const aPrevenir = lignes.filter((l) => l.vers && l.patient.statut !== "present").map((l) => l.patient);

  async function confirmer() {
    if (retourPasse) return setErreur(O.absence.retourPasse);
    setEnCours(true);
    setErreur(null);
    const refus = await accords.enregistrer(aPrevenir);
    const r = refus ? { erreur: refus } : await gestes.declarerAbsent(medecin, repartition, retour || null, patients.length - repartition.length);
    setEnCours(false);
    if (!r.erreur) return onFermer();
    setErreur(r.erreur);
    // Un créneau pris, un patient modifié ailleurs : la proposition est refaite sur l'état actuel.
    recharger();
    void relireJournee();
  }

  return (
    <Fenetre
      format="large" className="vt-salle-absence" titre={O.absence.titre(medecin.nom)} sousTitre={O.absence.sousTitre} onFermer={onFermer}
      onEnvoyer={() => verrou(confirmer)} bloquee={enCours}
      pied={<Pied enCours={enCours} bloque={chargement || (!liste && !coupe)}>{O.absence.confirmer(repartition.length)}</Pied>}
    >
      <div className="vt-pile">
        {consultation && <p className="vt-meta">{O.absence.consultation(nomComplet(consultation))}</p>}
        {appel && <Message ton="attente">{O.absence.appel(nomComplet(appel))}</Message>}
        {chargement ? <Attente hauteur={200} />
          : !liste ? <EtatErreur titre={O.creneauxPerdus} reessayer={recharger} />
          : patients.length === 0 ? <p>{O.absence.vide}</p> : (
            <>
              {autres.length === 0 ? <Message ton="attente">{O.absence.seul}</Message> : (
                <div className="vt-valeurs" role="group" aria-label="Répartition">
                  <Valeur actif={tous === null && Object.keys(choix).length === 0} disabled={enCours} onClick={() => { setTous(null); setChoix({}); }}>
                    {O.absence.auto}
                  </Valeur>
                  {autres.map((d) => (
                    <Valeur
                      key={d.id} actif={tous === d.id} disabled={enCours}
                      onClick={() => { setTous(d.id); setChoix(Object.fromEntries(traites.map((p) => [p.id, d.id]))); }}
                    >
                      {O.absence.tousA(d.nom)}
                    </Valeur>
                  ))}
                </div>
              )}
              <ul className="vt-salle-repartition">
                {lignes.map(({ patient: p, vers, effet }) => (
                  <li key={p.id}>
                    <b className="vt-num">{p.heure}</b>
                    <div className="vt-coupe">
                      <p className="vt-fort">{nomComplet(p)}</p>
                      <p className="vt-meta">{p.arrive_a ? `Présent, arrivée à ${heureDe(p.arrive_a)}` : "Pas encore arrivé"}</p>
                      {vers && p.statut !== "present" && (p.contact === "accord" || p.contact === "sms") && (
                        <Choix checked={accords.accordDe(p)} disabled={enCours} onChange={(e) => accords.cocher(p, e.target.checked)}>
                          {O.accordCourt}<span className="vt-cache">, {nomComplet(p)}</span>
                        </Choix>
                      )}
                      {vers && p.statut !== "present" && p.contact === "aucun" && <p className="vt-meta">{O.aPrevenir}</p>}
                    </div>
                    <Liste
                      compacte libelle={`Médecin pour ${nomComplet(p)}`} value={(choix[p.id] === undefined ? vers : choix[p.id]) ?? ""} disabled={enCours}
                      onChange={(e) => { setTous(null); setChoix((c) => ({ ...c, [p.id]: e.target.value || null })); }}
                    >
                      {autres.map((d) => <option key={d.id} value={d.id}>{d.nom}</option>)}
                      <option value="">{O.absence.garder}</option>
                    </Liste>
                    <span className={effet?.genre === "nouvelle" || effet?.genre === "impossible" ? "vt-salle-effet vt-salle-effet-change" : "vt-salle-effet"}>
                      {effet && libelleEffet(effet)}
                    </span>
                  </li>
                ))}
                {patients.filter((p) => !traites.includes(p)).map((p) => (
                  <li key={p.id}>
                    <b className="vt-num">{p.heure}</b>
                    <div className="vt-coupe"><p className="vt-fort">{nomComplet(p)}</p><p className="vt-meta">Pas encore arrivé</p></div>
                    <span className="vt-meta">{O.absence.retourReseau}</span>
                  </li>
                ))}
              </ul>
              {aPrevenir.length > 0 && <p className="vt-meta">{O.absence.prevenus}</p>}
              {repartition.length > 0 && <p className="vt-meta">{O.dossier}</p>}
            </>
          )}
        <Champ
          libelle={O.absence.retour} type="time" value={retour} disabled={enCours} aide={O.absence.retourAide}
          erreur={retourPasse ? O.absence.retourPasse : null} onChange={(e) => { setRetour(e.target.value); setErreur(null); }}
        />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
