"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { AgendaRestreint, lisible, useCreneauxDuJour, useVerrou } from "@/components/assistant/communs";
import {
  Attente, Avatar, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, Message,
} from "@/components/vitalis/base";
import { Champ, Valeur, ZoneTexte } from "@/components/vitalis/champs";
import { CreationFiche, Etape, Recap, allerA, type NouvelleFiche } from "@/components/vitalis/etapes";
import { ArrowLeft, Check, Plus, Search } from "@/components/vitalis/icones";
import { capitaliser, creneauPasse, formatDateLongue, jourPasse, versISO } from "@/lib/dates";
import { creerRdvDelegue, useContextePro, usePatientsCabinet, type PatientCabinet } from "@/lib/pro";
import { formatTelephone } from "@/lib/rdv-utils";
import { formaterTelephoneGN, versTelephoneInternational } from "@/lib/telephone";

/*
 * Réserver au nom d'un patient, existant ou nouveau (fiche minimale, sans
 * compte), depuis l'espace médecin ou assistant(e). Le rendez-vous est tracé
 * « téléphone ». La base refuse sans la permission « Créer un rendez-vous ».
 *
 * Le passé ne se réserve pas. Le délai de prévenance du parcours patient ne
 * s'applique pas : « je peux venir tout de suite ? » se demande au téléphone.
 *
 * L'adresse peut porter le patient (`?patient=`, depuis sa fiche) et le créneau
 * (`?date=&heure=`, depuis l'agenda). Un créneau écoulé y est ignoré.
 */
/** « c- », « p- » ou « s- » suivi d'un uuid, tel que la liste des patients les forge. */
const CLE_PATIENT = /^[cps]-[0-9a-f-]{36}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const HEURE = /^\d{2}:\d{2}$/;
const AFFICHES = 5;

const demain = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return versISO(d);
};
const telephoneDe = (p: PatientCabinet) => (p.telephone ? formatTelephone(p.telephone) : "Aucun numéro");
const nomDe = (p: { prenom: string; nom: string }) => `${p.prenom} ${p.nom}`.trim();

export default function FormulaireRdv({ agenda, fichePatient, reservePar }: {
  /** Page de l'agenda, où l'on revient. */
  agenda: string;
  /** Médecin seulement : dossier auquel revenir quand il a ouvert ce formulaire. */
  fichePatient?: (cle: string) => string;
  /** « l’assistant(e) », « le cabinet » : la trace laissée sur le rendez-vous. */
  reservePar: string;
}) {
  const { medecin, medecinId } = useContextePro();
  const lecture = usePatientsCabinet(medecinId ?? undefined);
  const parametres = useSearchParams();
  const demande = parametres.get("patient") ?? "";
  const [creneau] = useState(() => {
    const [date, heure] = [parametres.get("date") ?? "", parametres.get("heure") ?? ""];
    if (!ISO.test(date) || jourPasse(date)) return null;
    if (!HEURE.test(heure)) return { date, heure: null };
    return creneauPasse(date, heure) ? null : { date, heure };
  });
  const retour = fichePatient && CLE_PATIENT.test(demande)
    ? { href: fichePatient(demande), libelle: "Retour à la fiche patient" }
    : { href: agenda, libelle: fichePatient ? "Retour à l’agenda" : "Retour aux rendez-vous" };

  const verrou = useVerrou();
  const [recherche, setRecherche] = useState("");
  // Tant que rien n'est touché, le patient de l'adresse vaut ; ensuite, le choix fait ici.
  const [choix, setChoix] = useState<{ patient: PatientCabinet | null } | null>(null);
  const patient = choix ? choix.patient
    : (CLE_PATIENT.test(demande) ? lecture.patients.find((p) => p.id === demande) ?? null : null);
  const [nouveau, setNouveau] = useState<NouvelleFiche | null>(null);
  const [creation, setCreation] = useState(false);
  const [dateISO, setDateISO] = useState(() => creneau?.date ?? demain());
  const [heure, setHeure] = useState<string | null>(creneau?.heure ?? null);
  const [motif, setMotif] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [pose, setPose] = useState<{ patient: string; date: string; heure: string } | null>(null);
  const jour = useCreneauxDuJour(dateISO);

  const filtre = recherche.trim().toLowerCase();
  const chiffres = filtre.replace(/\s/g, "");
  const trouves = filtre === "" ? [] : lecture.patients.filter(
    (p) => nomDe(p).toLowerCase().includes(filtre) || p.telephone.replace(/\s/g, "").includes(chiffres)
  );
  const ouverts = jour.creneaux.filter((c) => c.statut === "ouvert");
  const libres = ouverts.filter((c) => !creneauPasse(dateISO, c.heure));

  const personne = patient ?? nouveau;
  const nomMedecin = medecin ? `${medecin.civilite} ${nomDe(medecin)}` : null;
  const manque = !personne ? "Choisissez d’abord le patient." : !heure ? "Choisissez un créneau." : null;

  async function enregistrer() {
    if (!personne || !heure || !medecinId) return;
    // La page a pu rester ouverte jusqu'à ce que l'heure passe : le dire avant
    // de créer quoi que ce soit.
    if (creneauPasse(dateISO, heure)) {
      setErreur("Ce créneau est déjà passé. Choisissez-en un autre.");
      setHeure(null);
      return;
    }
    setEnCours(true);
    setErreur("");
    const res = await creerRdvDelegue({
      medecinId, date: dateISO, heure, motif: motif.trim() || "Consultation", source: "telephone",
      patientCle: patient?.id,
      nouvelleFiche: patient || !nouveau ? undefined : { ...nouveau, telephone: versTelephoneInternational(nouveau.telephone) },
    }).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    jour.recharger();
    if (res.erreur) return setErreur(lisible(res.erreur));
    lecture.recharger();
    setPose({ patient: nomDe(personne), date: dateISO, heure });
    allerA("rdv-enregistre");
  }

  function recommencer() {
    setRecherche("");
    setChoix({ patient: null });
    setNouveau(null);
    setHeure(null);
    setMotif("");
    setErreur("");
    setPose(null);
    allerA("recherche-patient");
  }

  if (pose) {
    return (
      <>
        <EnTetePage titre="Rendez-vous enregistré" description={fichePatient ? "Il figure dans l’agenda." : "Il figure dans l’agenda du médecin."}>
          {retour.href !== agenda && <BoutonLien icone={ArrowLeft} href={retour.href}>{retour.libelle}</BoutonLien>}
          <BoutonLien href={agenda}>Voir l’agenda</BoutonLien>
          <Bouton niveau="principal" icone={Plus} onClick={recommencer}>Nouveau rendez-vous</Bouton>
        </EnTetePage>
        <section className="vt-carte vt-a-relire">
          <h2 id="rdv-enregistre" tabIndex={-1} className="vt-fort"><Check taille={16} trait={2} />Confirmé</h2>
          <p>
            Le rendez-vous de <b>{pose.patient}</b>{nomMedecin && <> avec <b>{nomMedecin}</b></>} est réservé pour le{" "}
            <b>{formatDateLongue(pose.date)} à {pose.heure}</b>.
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <EnTetePage titre="Nouveau rendez-vous" description="Réserver au nom d’un patient : réservation gratuite, consultation réglée sur place">
        <BoutonLien icone={ArrowLeft} href={retour.href}>{retour.libelle}</BoutonLien>
      </EnTetePage>
      <AgendaRestreint />

      <div className="vt-colonnes">
        <div className="vt-pile">
          <Etape numero={1} titre="Patient" faite={!!personne}>
            {patient ? (
              <LignePatient nom={nomDe(patient)} detail={telephoneDe(patient)} choisie>
                <Bouton onClick={() => { setChoix({ patient: null }); allerA("recherche-patient"); }}>Changer</Bouton>
              </LignePatient>
            ) : nouveau ? (
              <LignePatient nom={nomDe(nouveau)} detail={`Nouvelle fiche, +224 ${formaterTelephoneGN(nouveau.telephone)}`} choisie>
                <Bouton niveau="tertiaire" onClick={() => { setNouveau(null); allerA("recherche-patient"); }}>Annuler la création</Bouton>
                <Bouton onClick={() => setCreation(true)}>Modifier</Bouton>
              </LignePatient>
            ) : (
              <>
                <div className="vt-carte-corps vt-recherche-patient">
                  <Champ
                    id="recherche-patient" libelle="Nom ou téléphone" icone={Search} type="search" autoComplete="off"
                    placeholder="Exemple : 622 00 00 00" value={recherche} onChange={(e) => setRecherche(e.target.value)}
                  />
                  <Bouton icone={Plus} onClick={() => setCreation(true)}>Créer une fiche patient</Bouton>
                </div>
                {lecture.erreur && !lecture.chargement ? (
                  <EtatErreur titre="La liste des patients n’a pas pu être chargée" reessayer={lecture.recharger} />
                ) : (
                  <>
                    <div aria-live="polite">
                      {filtre !== "" && lecture.chargement && <div className="vt-ligne"><Attente largeur="60%" /></div>}
                      {filtre !== "" && !lecture.chargement && trouves.length === 0 && (
                        <p className="vt-ligne vt-meta">Aucun patient du cabinet à ce nom. Créez une fiche patient.</p>
                      )}
                    </div>
                    {trouves.slice(0, AFFICHES).map((p) => (
                      <LignePatient key={p.id} nom={nomDe(p)} detail={telephoneDe(p)}>
                        <Bouton aria-label={`Choisir ${nomDe(p)}`} onClick={() => { setChoix({ patient: p }); allerA("etape-2"); }}>
                          Choisir
                        </Bouton>
                      </LignePatient>
                    ))}
                    {trouves.length > AFFICHES && (
                      <p className="vt-ligne vt-meta">Et {trouves.length - AFFICHES} de plus : précisez le nom ou le numéro.</p>
                    )}
                  </>
                )}
              </>
            )}
          </Etape>

          <Etape numero={2} titre="Créneau" faite={heure !== null}>
            <div className="vt-carte-corps vt-pile">
              <Champ
                libelle="Date" type="date" min={versISO(new Date())} value={dateISO}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setDateISO(e.target.value);
                  setHeure(null);
                }}
              />
              <p aria-live="polite"><b className="vt-fort">{capitaliser(formatDateLongue(dateISO))}</b></p>
              {jour.chargement ? (
                <Attente hauteur={88} />
              ) : jour.erreur ? (
                <EtatErreur titre="Les créneaux n’ont pas pu être chargés" reessayer={jour.recharger} />
              ) : libres.length === 0 ? (
                <Message ton="neutre">
                  {ouverts.length > 0 ? "Plus aucun créneau à venir aujourd’hui." : "Aucun créneau ouvert à cette date."} Choisissez une
                  autre date.
                </Message>
              ) : (
                <div className="vt-valeurs" role="group" aria-label="Heure du rendez-vous">
                  {libres.map((c) => (
                    <Valeur key={c.heure} actif={heure === c.heure} onClick={() => { setHeure(c.heure); setErreur(""); }}>
                      {c.heure}
                    </Valeur>
                  ))}
                </div>
              )}
            </div>
          </Etape>

          <Etape numero={3} titre="Motif" faite={motif.trim() !== ""}>
            <div className="vt-carte-corps">
              <ZoneTexte
                libelle="Motif (facultatif)" rows={3} placeholder="Exemple : vaccination, suivi, fièvre…"
                value={motif} onChange={(e) => setMotif(e.target.value)}
              />
            </div>
          </Etape>
        </div>

        <aside>
          <Carte titre="Récapitulatif">
            <dl className="vt-recap">
              <Recap libelle="Patient" valeur={personne && nomDe(personne)} />
              <Recap libelle="Médecin" valeur={nomMedecin} detail={medecin?.specialite} />
              <Recap libelle="Rendez-vous" valeur={heure && capitaliser(`${formatDateLongue(dateISO)} à ${heure}`)} />
              <Recap libelle="Motif" valeur={motif.trim() || (heure ? "Consultation" : null)} />
            </dl>
            <div className="vt-pile vt-bloc-suivant">
              {erreur && <Message ton="danger" annonce>{erreur}</Message>}
              <Bouton
                niveau="principal" icone={Check} disabled={manque !== null} enCours={enCours} aria-describedby="rdv-manque"
                onClick={() => verrou(enregistrer)}
              >
                {enCours ? "Enregistrement…" : "Enregistrer le rendez-vous"}
              </Bouton>
              <p id="rdv-manque" className="vt-meta">
                {manque && <><b className="vt-fort">{manque}</b> </>}
                Le rendez-vous est tracé « réservé par {reservePar}, téléphone ».
              </p>
            </div>
          </Carte>
        </aside>
      </div>

      {creation && (
        <CreationFiche
          depart={nouveau ?? { nom: "", prenom: "", telephone: "" }}
          onValider={(fiche) => {
            setNouveau(fiche);
            setCreation(false);
            allerA("etape-2");
          }}
          onFermer={() => setCreation(false)}
        />
      )}
    </>
  );
}

function LignePatient({ nom, detail, choisie, children }: {
  nom: string;
  detail: string;
  choisie?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`vt-ligne${choisie ? " vt-ligne-choisie" : ""}`}>
      <Avatar nom={nom} />
      <div className="vt-ligne-texte">
        <p className="vt-fort">{nom}</p>
        <p className="vt-meta vt-num">{detail}</p>
      </div>
      <div className="vt-ligne-suite">{children}</div>
    </div>
  );
}
