"use client";

import { useEffect, useState } from "react";
import type { Gestes } from "@/components/salle-attente/gestes";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, Liste } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { chercherPatient, envoyerGeste, type PatientConnu } from "@/lib/salle-attente/donnees";
import { heureDe, nomComplet, type MedecinSalle, type PatientSalle } from "@/lib/salle-attente/regles";
import { T } from "@/lib/salle-attente/textes";
import {
  chiffresTelephone, formaterTelephoneGN, INDICATIF_GN, MESSAGE_TELEPHONE_GN, telephoneGuineenValide, versTelephoneInternational,
} from "@/lib/telephone";

/* ---- Patient sans rendez-vous ----------------------------------------------------- */

export function SansRendezVous({ medecins, depart, coupe, onFermer }: {
  /** Ceux pour qui cette personne peut ajouter un patient. */
  medecins: MedecinSalle[];
  depart?: string;
  /** Hors connexion : la recherche des patients déjà suivis ne répond pas. */
  coupe?: boolean;
  onFermer: () => void;
}) {
  const verrou = useVerrou();
  const [medecin, setMedecin] = useState(depart ?? medecins[0].id);
  const [saisie, setSaisie] = useState({ prenom: "", nom: "", telephone: "", motif: "" });
  const [connu, setConnu] = useState<PatientConnu | null>(null);
  const [trouves, setTrouves] = useState<{ pour: string; liste: PatientConnu[] } | null>(null);
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Un nouvel essai après une coupure garde les mêmes identifiants : jamais deux fiches.
  const [ids] = useState(() => ({ action: crypto.randomUUID(), rdv: crypto.randomUUID() }));
  const maj = (p: Partial<typeof saisie>) => setSaisie((s) => ({ ...s, ...p }));

  const recherche = connu ? "" : `${saisie.prenom.trim()} ${saisie.nom.trim()}`.trim();
  const cle = recherche.length >= 2 ? `${medecin}|${recherche}` : null;
  useEffect(() => {
    if (!cle) return;
    let actif = true;
    const [m, texte] = [cle.slice(0, 36), cle.slice(37)];
    const minuteur = setTimeout(() => {
      chercherPatient(m, texte).then((r) => { if (actif) setTrouves({ pour: cle, liste: r.valeur ?? [] }); });
    }, 300);
    return () => { actif = false; clearTimeout(minuteur); };
  }, [cle]);
  const proposes = cle && trouves?.pour === cle ? trouves.liste : [];

  const fautes = {
    prenom: saisie.prenom.trim() ? null : "Indiquez le prénom.",
    nom: saisie.nom.trim() ? null : "Indiquez le nom.",
    telephone: !saisie.telephone || telephoneGuineenValide(saisie.telephone) ? null : MESSAGE_TELEPHONE_GN,
  };

  async function ajouter() {
    setTente(true);
    setErreur(null);
    if (!connu && (fautes.prenom || fautes.nom || fautes.telephone)) return;
    setEnCours(true);
    const { prenom, nom } = connu ?? saisie;
    const r = await envoyerGeste("salle_sans_rendez_vous", {
      p_rdv: ids.rdv, p_medecin: medecin, p_motif: saisie.motif.trim() || null, p_prenom: prenom.trim(), p_nom: nom.trim(),
      ...(connu ? { p_cle: connu.cle } : { p_telephone: saisie.telephone ? versTelephoneInternational(saisie.telephone) : null }),
    }, nomComplet({ prenom, nom }), ids.action);
    setEnCours(false);
    if (r.erreur !== undefined) return setErreur(r.erreur);
    notifier(T.fait.ajoute(nomComplet({ prenom, nom }), r.valeur.rdvs[0]?.ticket ?? null));
    onFermer();
  }

  return (
    <Fenetre
      titre={T.sansRdv} sousTitre="Il rejoint la file après les patients qui ont rendez-vous." onFermer={onFermer}
      onEnvoyer={() => verrou(ajouter)} bloquee={enCours} modifiee={!!(saisie.prenom || saisie.nom || saisie.motif || connu)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>{enCours ? "Ajout…" : "Ajouter à la file"}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {medecins.length > 1 && (
          <Liste libelle="Médecin" value={medecin} onChange={(e) => { setMedecin(e.target.value); setConnu(null); }}>
            {medecins.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
          </Liste>
        )}
        {connu ? (
          <Message ton="succes" annonce titre={nomComplet(connu)} action={<Bouton petit onClick={() => setConnu(null)}>Changer</Bouton>}>
            Patient déjà suivi{connu.fin_telephone && `, téléphone finissant par ${connu.fin_telephone}`}.
          </Message>
        ) : (
          <>
            {coupe && <Message ton="attente">{T.horsLigne.rechercheCoupee}</Message>}
            <Champ
              libelle="Prénom" required autoComplete="off" value={saisie.prenom} erreur={tente ? fautes.prenom : null}
              onChange={(e) => maj({ prenom: e.target.value })}
            />
            <Champ
              libelle="Nom" required autoComplete="off" value={saisie.nom} erreur={tente ? fautes.nom : null}
              onChange={(e) => maj({ nom: e.target.value })}
            />
            <div aria-live="polite">
              {proposes.length > 0 && (
                <div className="vt-pile-serree" role="group" aria-label="Patients déjà suivis">
                  <p className="vt-legende">Déjà suivi par ce médecin ? Choisissez-le pour ne pas ouvrir une seconde fiche.</p>
                  <div className="vt-valeurs">
                    {proposes.map((p) => (
                      <Bouton key={p.cle} onClick={() => setConnu(p)}>
                        {nomComplet(p)}{p.fin_telephone && ` (…${p.fin_telephone})`}
                      </Bouton>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <Champ
              libelle="Téléphone (facultatif)" type="tel" inputMode="numeric" autoComplete="off" prefixe={INDICATIF_GN}
              value={formaterTelephoneGN(saisie.telephone)} erreur={tente ? fautes.telephone : null}
              onChange={(e) => maj({ telephone: chiffresTelephone(e.target.value) })}
            />
          </>
        )}
        <Champ
          libelle="Motif (facultatif)" maxLength={300} autoComplete="off" value={saisie.motif}
          onChange={(e) => maj({ motif: e.target.value })}
        />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}

/* ---- Heure d'arrivée ------------------------------------------------------------------ */

export function ModifierArrivee({ patient, maintenant, gestes, onFermer }: {
  patient: PatientSalle;
  maintenant: number;
  gestes: Gestes;
  onFermer: () => void;
}) {
  const verrou = useVerrou();
  const [heure, setHeure] = useState(patient.arrive_a ? heureDe(patient.arrive_a) : "");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function enregistrer() {
    if (!heure) return setErreur("Indiquez l’heure d’arrivée. Exemple : 10:20.");
    if (heure > heureDe(maintenant)) return setErreur("Cette heure n’est pas encore passée.");
    setEnCours(true);
    const r = await gestes.modifierArrivee(patient, heure);
    setEnCours(false);
    if (r.erreur) setErreur(r.erreur);
    else onFermer();
  }

  return (
    <Fenetre
      titre={`Heure d’arrivée de ${nomComplet(patient)}`} onFermer={onFermer} onEnvoyer={() => verrou(enregistrer)} bloquee={enCours}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>Enregistrer l’heure</Bouton>
        </>
      }
    >
      <Champ
        libelle="Arrivé à" type="time" required value={heure} erreur={erreur} aide="L’attente est recalculée depuis cette heure."
        onChange={(e) => { setHeure(e.target.value); setErreur(null); }}
      />
    </Fenetre>
  );
}

/* ---- Trois appels sans réponse ---------------------------------------------------------- */

export function SansReponse({ patient, gestes, onFermer }: { patient: PatientSalle; gestes: Gestes; onFermer: () => void }) {
  const [enCours, setEnCours] = useState<"parti" | "neRepondPas" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const verrou = useVerrou();
  const choisir = (choix: "parti" | "neRepondPas") => verrou(async () => {
    setEnCours(choix);
    const r = await gestes[choix](patient);
    setEnCours(null);
    if (r.erreur) setErreur(r.erreur);
    else onFermer();
  });
  return (
    <Fenetre
      titre={`${nomComplet(patient)} ne répond pas`} sousTitre={`Déjà appelé ${patient.nb_appels} fois`} onFermer={onFermer} bloquee={!!enCours}
      pied={
        <>
          <Bouton className="vt-texte-danger" enCours={enCours === "parti"} onClick={() => choisir("parti")}>{T.marquerParti}</Bouton>
          <Bouton niveau="principal" enCours={enCours === "neRepondPas"} onClick={() => choisir("neRepondPas")}>{T.garderEnFile}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>S’il est reparti sans consulter, marquez-le parti. Sinon, il repasse en fin de file et vous pourrez le rappeler.</p>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
