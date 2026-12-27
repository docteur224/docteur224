"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Attente, Avatar, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, Statut,
} from "@/components/vitalis/base";
import { Champ, Choix, Liste, Valeur, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import {
  Check, Clock, House, ListChecks, Phone, Plus, Search, Stethoscope,
} from "@/components/vitalis/icones";
import {
  MOIS_COURTS, calculerAge, capitaliser, creneauPasse, depuisISO, formatDateCourte, formatDateLongue, formatDateRelative,
  prochainsJours,
} from "@/lib/dates";
import { useDisponibilites } from "@/lib/disponibilites";
import { HEURES_JOURNEE, statutCreneau, type MedecinAvecPlages } from "@/lib/donnees";
import { formatGNF, formatNote } from "@/lib/format";
import {
  JOURS_DISPO, LIBELLE_TYPE_FICHE, LONGUEUR_RECHERCHE_MINI, creerRdvCentreAppel, resumeEnvoi, tonEnvoi,
  useAnnuaireMedecins, useCommunesDeLaVille, useMedecinsFiltres, useProchainesDispos, useRdvRecents,
  useRecherchePatients, type DispoMedecin, type EnvoiConfirmation, type FichePatient,
} from "@/lib/rdv-centre-appel";
import { chiffresTelephone, formaterTelephoneGN, telephoneGuineenValide, versTelephoneInternational } from "@/lib/telephone";

/*
 * Prise de rendez-vous au téléphone, au nom d'un patient qui appelle.
 *
 * L'écran du praticien réserve sur SON agenda ; l'opérateur doit d'abord
 * trouver l'appelant dans toute la plateforme, puis choisir le praticien.
 * D'où quatre étapes, dans l'ordre de la conversation :
 *
 *   1. Qui appelle ?      recherche unifiée (comptes, proches, fiches)
 *   2. Quel praticien ?   annuaire filtrable, classé par « le plus tôt »
 *   3. Quel créneau ?     agenda réel du praticien retenu
 *   4. Motif et lieu      soin de sa grille tarifaire, cabinet ou domicile
 *
 * La fiche d'appel, à droite, se remplit au fur et à mesure ; une fois le
 * rendez-vous posé, l'écran donne la phrase exacte à relire à l'appelant.
 *
 * Au clavier, chaque choix mène au titre de l'étape suivante (`allerA`).
 */

interface NouvelleFiche {
  nom: string;
  prenom: string;
  telephone: string;
}

/** « mardi 18 août à 09:30 » : la forme lue au téléphone. */
const quandLisible = (dateISO: string, heure: string) => `${formatDateLongue(dateISO)} à ${heure}`;
const nomMedecin = (m: MedecinAvecPlages) => `${m.civilite} ${m.prenom} ${m.nom}`;
const pluriel = (n: number) => (n > 1 ? "s" : "");

/** Après le rendu : le bouton cliqué a souvent disparu avec son étape. */
const allerA = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

export default function PriseRdvCentreAppel() {
  /* ----- 1. L'appelant ----- */
  const [saisiePatient, setSaisiePatient] = useState("");
  const [recherchePatient, setRecherchePatient] = useState("");
  const { fiches, chargement: chargementFiches, erreur: erreurRecherche } = useRecherchePatients(recherchePatient);
  const [patient, setPatient] = useState<FichePatient | null>(null);
  const [nouveau, setNouveau] = useState<NouvelleFiche | null>(null);
  const [creationOuverte, setCreationOuverte] = useState(false);

  // Frappe temporisée : une requête par caractère saturerait la base, et
  // l'opérateur tape un numéro complet avant d'attendre quoi que ce soit.
  useEffect(() => {
    const minuteur = setTimeout(() => setRecherchePatient(saisiePatient.trim()), 300);
    return () => clearTimeout(minuteur);
  }, [saisiePatient]);

  /* ----- 2. Le praticien ----- */
  const annuaire = useAnnuaireMedecins();
  const { medecins } = annuaire;
  const [rechercheMedecin, setRechercheMedecin] = useState("");
  const [specialite, setSpecialite] = useState("");
  const [ville, setVille] = useState("");
  const [commune, setCommune] = useState("");
  const [domicileSeulement, setDomicileSeulement] = useState(false);
  const [tri, setTri] = useState<"plus_tot" | "note">("plus_tot");
  const [medecin, setMedecin] = useState<MedecinAvecPlages | null>(null);

  const idsMedecins = useMemo(() => medecins.map((m) => m.id), [medecins]);
  const lectureDispos = useProchainesDispos(idsMedecins);
  const { dispos } = lectureDispos;
  const communes = useCommunesDeLaVille(medecins, ville);
  // Changer de ville périme la commune retenue. Elle est neutralisée au rendu
  // plutôt que remise à zéro dans un effet, que le linter React interdit.
  const communeActive = communes.some((c) => c.cle === commune) ? commune : "";
  const resultatsMedecins = useMedecinsFiltres(
    medecins,
    { recherche: rechercheMedecin, specialite, ville, commune: communeActive, domicile: domicileSeulement },
    dispos,
    tri
  );
  const valeursDe = (lire: (m: MedecinAvecPlages) => string) =>
    [...new Set(medecins.map(lire).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));

  /* ----- 3 et 4. Créneau, motif ----- */
  const [creneau, setCreneau] = useState<{ date: string; heure: string } | null>(null);
  const [lieu, setLieu] = useState<"cabinet" | "domicile">("cabinet");
  const [soin, setSoin] = useState("");
  const [precision, setPrecision] = useState("");
  const [adresse, setAdresse] = useState("");

  /* ----- Envoi ----- */
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [confirme, setConfirme] = useState<RendezVousPose | null>(null);
  const recents = useRdvRecents();

  const patientPret = patient !== null || nouveau !== null;
  const nomPatient = patient?.nomComplet ?? (nouveau ? `${nouveau.prenom} ${nouveau.nom}`.trim() : null);

  // Soins proposés au lieu retenu ; « tous » vaut pour les deux. La grille
  // tarifaire du praticien est la seule liste de ses actes (migration 0027).
  const soins = (medecin?.tarifs ?? []).filter((t) => t.lieu === lieu || t.lieu === "tous");
  const soinRetenu = soins.find((t) => t.libelle === soin) ?? null;
  // Trois cas distincts, qu'un `??` confondrait : aucun soin retenu → tarif de
  // référence ; soin tarifé → son prix ; soin sans prix ferme → rien à annoncer.
  const montant = soinRetenu ? soinRetenu.montant : (medecin?.tarifConsultation ?? null);

  const adresseValide = lieu === "cabinet" || adresse.trim() !== "";
  const complet = patientPret && medecin !== null && creneau !== null && adresseValide;
  const manque = !patientPret
    ? "Identifiez d’abord l’appelant."
    : !medecin
      ? "Choisissez un praticien."
      : !creneau
        ? "Choisissez un créneau."
        : !adresseValide
          ? "Renseignez l’adresse de la visite."
          : null;

  function nouvelAppel() {
    setSaisiePatient("");
    setRecherchePatient("");
    setPatient(null);
    setNouveau(null);
    setMedecin(null);
    setCreneau(null);
    setLieu("cabinet");
    setSoin("");
    setPrecision("");
    setAdresse("");
    setErreur("");
    setConfirme(null);
    allerA("recherche-appelant");
  }

  function choisirMedecin(m: MedecinAvecPlages) {
    setMedecin(m);
    setCreneau(null);
    setSoin("");
    // Un praticien qui ne se déplace pas ne doit pas hériter du choix
    // « domicile » fait sur le précédent : le trigger de la base le refuserait.
    if (!m.visiteDomicile) setLieu("cabinet");
    setErreur("");
    allerA("etape-3");
  }

  async function enregistrer() {
    if (!complet || !medecin || !creneau || enCours) return;
    setEnCours(true);
    setErreur("");
    const motif = [soinRetenu?.libelle, precision.trim()].filter(Boolean).join(" — ");
    const res = await creerRdvCentreAppel({
      medecinId: medecin.id,
      date: creneau.date,
      heure: creneau.heure,
      motif,
      lieu,
      adresseDomicile: adresse.trim(),
      patientCle: patient?.cle,
      nouvelleFiche:
        patient || !nouveau ? undefined : { ...nouveau, telephone: versTelephoneInternational(nouveau.telephone) },
    });
    setEnCours(false);
    if (res.erreur) {
      setErreur(res.erreur);
      return;
    }
    setConfirme({
      patient: nomPatient ?? "—",
      medecin: nomMedecin(medecin),
      ...creneau,
      lieu,
      adresse: adresse.trim(),
      motif: motif || "Consultation",
      montant,
      envoi: res.envoi ?? null,
    });
    lectureDispos.recharger();
    recents.recharger();
    allerA("rdv-enregistre");
  }

  if (confirme) return <RendezVousEnregistre rdv={confirme} onNouvelAppel={nouvelAppel} />;

  const dispoDe = (m: MedecinAvecPlages) => (
    <Disponibilite dispo={dispos.get(m.id)} chargement={lectureDispos.chargement} erreur={lectureDispos.erreur} />
  );

  return (
    <>
      <EnTetePage titre="Prise de rendez-vous" description="Réserver au nom d’un patient qui appelle la plateforme">
        <BoutonLien icone={ListChecks} href="/espace-admin/nouveau-rdv?vue=appels">Appels traités</BoutonLien>
      </EnTetePage>

      <div className="vt-colonnes">
        <div className="vt-pile">
          <Etape numero={1} titre="Qui appelle ?" faite={patientPret}>
            {patient ? (
              <LigneFiche fiche={patient} choisie>
                <Bouton onClick={() => { setPatient(null); allerA("recherche-appelant"); }}>Changer</Bouton>
              </LigneFiche>
            ) : nouveau ? (
              <div className="vt-ligne vt-ligne-choisie">
                <Avatar nom={nomPatient!} />
                <div className="vt-ligne-texte">
                  <p className="vt-fort">{nomPatient}</p>
                  <p className="vt-meta">Nouvelle fiche, +224 {formaterTelephoneGN(nouveau.telephone)}</p>
                </div>
                <div className="vt-ligne-suite">
                  <Bouton niveau="tertiaire" onClick={() => { setNouveau(null); allerA("recherche-appelant"); }}>Annuler la création</Bouton>
                  <Bouton onClick={() => setCreationOuverte(true)}>Modifier</Bouton>
                </div>
              </div>
            ) : (
              <>
                <div className="vt-carte-corps vt-recherche-patient">
                  <Champ
                    id="recherche-appelant" libelle="Nom ou numéro de téléphone" icone={Search} type="search" autoComplete="off"
                    placeholder="Exemple : 622 00 00 00" value={saisiePatient} erreur={erreurRecherche || null}
                    aide="Comptes patients, proches déclarés et fiches créées au cabinet."
                    onChange={(e) => setSaisiePatient(e.target.value)}
                  />
                  <Bouton icone={Plus} onClick={() => setCreationOuverte(true)}>Créer une fiche patient</Bouton>
                </div>
                <div aria-live="polite">
                  {chargementFiches && <div className="vt-ligne"><Attente largeur="60%" /></div>}
                  {!chargementFiches && !erreurRecherche && recherchePatient.length >= LONGUEUR_RECHERCHE_MINI && fiches.length === 0 && (
                    <p className="vt-ligne vt-meta">Personne de ce nom sur la plateforme. Créez une fiche patient.</p>
                  )}
                </div>
                {fiches.map((f) => (
                  <LigneFiche key={f.cle} fiche={f}>
                    <Bouton
                      aria-label={`Choisir ${f.nomComplet}`}
                      onClick={() => { setPatient(f); allerA(medecin ? "etape-3" : "etape-2"); }}
                    >
                      Choisir
                    </Bouton>
                  </LigneFiche>
                ))}
              </>
            )}
          </Etape>

          <Etape numero={2} titre="Quel praticien ?" faite={medecin !== null}>
            {medecin ? (
              <LigneMedecin medecin={medecin} dispo={dispoDe(medecin)} choisi>
                <Bouton onClick={() => { setMedecin(null); setCreneau(null); allerA("etape-2"); }}>Changer</Bouton>
              </LigneMedecin>
            ) : (
              <>
                <div className="vt-carte-corps vt-pile">
                  <div className="vt-grille">
                    <Champ
                      libelle="Praticien" icone={Search} type="search" placeholder="Nom" value={rechercheMedecin}
                      onChange={(e) => setRechercheMedecin(e.target.value)}
                    />
                    <Liste libelle="Spécialité" value={specialite} onChange={(e) => setSpecialite(e.target.value)}>
                      <option value="">Toutes</option>
                      {valeursDe((m) => m.specialite).map((s) => <option key={s} value={s}>{s}</option>)}
                    </Liste>
                    <Liste libelle="Ville" value={ville} onChange={(e) => setVille(e.target.value)}>
                      <option value="">Toutes</option>
                      {valeursDe((m) => m.ville).map((v) => <option key={v} value={v}>{v}</option>)}
                    </Liste>
                    {/* Sans ville, la liste n'aurait aucun sens : les mêmes noms
                        de quartier se répètent d'une ville à l'autre. */}
                    <Liste
                      libelle="Commune" value={communeActive} disabled={!ville || communes.length === 0}
                      onChange={(e) => setCommune(e.target.value)}
                    >
                      <option value="">
                        {!ville ? "Choisissez une ville" : communes.length === 0 ? "Aucune commune renseignée" : "Toutes"}
                      </option>
                      {communes.map((c) => <option key={c.cle} value={c.cle}>{c.libelle} ({c.nb})</option>)}
                    </Liste>
                    <Liste libelle="Trier par" value={tri} onChange={(e) => setTri(e.target.value === "note" ? "note" : "plus_tot")}>
                      <option value="plus_tot">Disponible le plus tôt</option>
                      <option value="note">Mieux notés</option>
                    </Liste>
                    <div className="vt-case-alignee">
                      <Choix checked={domicileSeulement} onChange={(e) => setDomicileSeulement(e.target.checked)}>
                        Se déplace à domicile
                      </Choix>
                    </div>
                  </div>
                  {!annuaire.chargement && !annuaire.erreur && (
                    <p className="vt-meta" aria-live="polite">
                      {resultatsMedecins.length} praticien{pluriel(resultatsMedecins.length)}. Disponibilités calculées
                      sur {JOURS_DISPO} jours.
                    </p>
                  )}
                </div>
                {annuaire.erreur ? (
                  <EtatErreur titre="L’annuaire n’a pas pu être lu" reessayer={annuaire.recharger} />
                ) : annuaire.chargement ? (
                  [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={32} /></div>)
                ) : resultatsMedecins.length === 0 ? (
                  <EtatVide icone={Stethoscope} titre="Aucun praticien ne correspond à ces critères">
                    Élargissez la ville ou la spécialité.
                  </EtatVide>
                ) : (
                  <div className="vt-lignes-hautes">
                    {resultatsMedecins.map((m) => (
                      <LigneMedecin key={m.id} medecin={m} dispo={dispoDe(m)}>
                        <Bouton aria-label={`Choisir ${nomMedecin(m)}`} onClick={() => choisirMedecin(m)}>Choisir</Bouton>
                      </LigneMedecin>
                    ))}
                  </div>
                )}
              </>
            )}
          </Etape>

          {medecin && (
            <Etape numero={3} titre="Quel créneau ?" faite={creneau !== null}>
              <div className="vt-carte-corps">
                <ChoixCreneau
                  medecin={medecin} choisi={creneau} dispo={dispos.get(medecin.id)}
                  onChoisir={(date, heure) => { setCreneau({ date, heure }); setErreur(""); }}
                />
              </div>
            </Etape>
          )}

          {medecin && creneau && (
            <Etape numero={4} titre="Motif et lieu" faite={adresseValide}>
              <div className="vt-carte-corps vt-pile">
                {medecin.visiteDomicile ? (
                  <div className="vt-grille" role="group" aria-label="Lieu de la consultation">
                    {(["cabinet", "domicile"] as const).map((l) => (
                      <Valeur key={l} actif={lieu === l} onClick={() => { setLieu(l); setSoin(""); }}>
                        {l === "cabinet" ? "Au cabinet" : "À domicile"}
                        <small className="vt-bloc">
                          {l === "cabinet"
                            ? [medecin.quartier, medecin.commune, medecin.ville].filter(Boolean).join(", ") || "Adresse du praticien"
                            : medecin.zoneDomicile || "Zone de déplacement non précisée"}
                        </small>
                      </Valeur>
                    ))}
                  </div>
                ) : (
                  <Message compact>Consultation au cabinet : ce praticien ne se déplace pas à domicile.</Message>
                )}
                {lieu === "domicile" && (
                  <Champ
                    libelle="Adresse de la visite" required placeholder="Quartier, repère, indications d’accès"
                    aide="Demandez un repère à l’appelant : le praticien s’y rend sans autre indication."
                    valider={(v) => (v.trim() ? null : "Indiquez où se rendre. Exemple : Kipé, face à la pharmacie.")}
                    value={adresse} onChange={(e) => setAdresse(e.target.value)}
                  />
                )}
                <div role="group" aria-labelledby="motif-consultation">
                  <p id="motif-consultation" className="vt-legende">Motif de la consultation</p>
                  {soins.length === 0 ? (
                    <p className="vt-meta">
                      Ce praticien n’a pas encore publié de grille tarifaire pour ce lieu. Précisez le motif en clair ci-dessous.
                    </p>
                  ) : (
                    <div className="vt-valeurs vt-bloc-suivant">
                      {soins.map((t) => (
                        <Valeur key={t.libelle} actif={soin === t.libelle} onClick={() => setSoin(soin === t.libelle ? "" : t.libelle)}>
                          {t.libelle} <small>{t.montant === null ? "sur demande" : formatGNF(t.montant)}</small>
                        </Valeur>
                      ))}
                    </div>
                  )}
                </div>
                <ZoneTexte
                  libelle="Précisions (facultatif)" rows={2} value={precision} onChange={(e) => setPrecision(e.target.value)}
                  placeholder="Ce que dit l’appelant : fièvre depuis 3 jours, suivi de grossesse…"
                />
              </div>
            </Etape>
          )}
        </div>

        <aside className="vt-pile">
          <Carte titre="Fiche d’appel" description="Réservation gratuite, consultation réglée sur place">
            <dl className="vt-recap">
              <Recap libelle="Patient" valeur={nomPatient} />
              <Recap
                libelle="Praticien" valeur={medecin && nomMedecin(medecin)}
                detail={medecin && [medecin.specialite, medecin.ville].filter(Boolean).join(", ")}
              />
              <Recap libelle="Rendez-vous" valeur={creneau && capitaliser(quandLisible(creneau.date, creneau.heure))} />
              <Recap
                libelle="Lieu" valeur={medecin && (lieu === "domicile" ? "À domicile" : "Au cabinet")}
                detail={lieu === "domicile" ? adresse.trim() : null}
              />
              <Recap
                libelle="Motif" valeur={soinRetenu?.libelle || precision.trim() || (creneau ? "Consultation" : null)}
                detail={montant !== null && montant > 0 && creneau ? `${formatGNF(montant)} à régler sur place` : null}
              />
            </dl>
            <div className="vt-pile vt-bloc-suivant">
              {erreur && <Message ton="danger" annonce>{erreur}</Message>}
              <Bouton
                niveau="principal" icone={Check} disabled={!complet} enCours={enCours} aria-describedby="fiche-manque"
                onClick={enregistrer}
              >
                {enCours ? "Enregistrement…" : "Enregistrer le rendez-vous"}
              </Bouton>
              <p id="fiche-manque" className="vt-meta">
                {manque && <><b className="vt-fort">{manque}</b> </>}
                Le rendez-vous est tracé « pris par l’administration, téléphone » et inscrit au journal d’audit.
              </p>
            </div>
          </Carte>

          <Carte titre="Derniers appels traités" corps={false}>
            {recents.erreur ? (
              <div className="vt-carte-corps">
                <Message ton="danger" action={<Bouton petit onClick={recents.recharger}>Réessayer</Bouton>}>Liste non lue.</Message>
              </div>
            ) : recents.chargement ? (
              <div className="vt-ligne"><Attente hauteur={32} /></div>
            ) : recents.rdvs.length === 0 ? (
              <p className="vt-ligne vt-meta">Aucun rendez-vous encore pris depuis la console.</p>
            ) : (
              recents.rdvs.map((r) => (
                <div key={r.id} className="vt-ligne">
                  <div className="vt-ligne-texte">
                    <p className="vt-fort">{r.patient}</p>
                    <p className="vt-meta">{r.medecin}, {formatDateRelative(r.date)} {r.heure}</p>
                    <p className="vt-meta">Par {r.prisPar || "un administrateur"}{r.statut === "annule" ? ", annulé" : ""}</p>
                  </div>
                </div>
              ))
            )}
            <div className="vt-ligne">
              <BoutonLien niveau="tertiaire" petit href="/espace-admin/nouveau-rdv?vue=appels">Tout voir</BoutonLien>
            </div>
          </Carte>
        </aside>
      </div>

      {creationOuverte && (
        <CreationFiche
          depart={nouveau ?? { nom: "", prenom: "", telephone: "" }}
          onValider={(fiche) => {
            setNouveau(fiche);
            setCreationOuverte(false);
            if (!medecin) allerA("etape-2");
          }}
          onFermer={() => setCreationOuverte(false)}
        />
      )}
    </>
  );
}

/* ===== Rendez-vous posé ===== */

interface RendezVousPose {
  patient: string;
  medecin: string;
  date: string;
  heure: string;
  lieu: "cabinet" | "domicile";
  adresse: string;
  motif: string;
  montant: number | null;
  envoi: EnvoiConfirmation | null;
}

function RendezVousEnregistre({ rdv, onNouvelAppel }: { rdv: RendezVousPose; onNouvelAppel: () => void }) {
  const { envoi } = rdv;
  const destinataires = envoi?.telephone ? [envoi.telephone, envoi.email].filter(Boolean).join(", ") : "";
  return (
    <>
      <EnTetePage titre="Rendez-vous enregistré" description="Le praticien voit le rendez-vous dans son agenda.">
        <BoutonLien href="/espace-admin">Retour au tableau de bord</BoutonLien>
        <Bouton niveau="principal" icone={Phone} onClick={onNouvelAppel}>Nouvel appel</Bouton>
      </EnTetePage>
      {/* Ce qui est VRAIMENT parti, canal par canal. En mode simulé, le patient
          ne reçoit rien : le taire ferait raccrocher l'opérateur en croyant le
          contraire. */}
      {envoi && (
        <Message ton={tonEnvoi(envoi)} annonce>
          {resumeEnvoi(envoi)}{destinataires && ` (${destinataires})`}
        </Message>
      )}
      {/* Ce que l'opérateur relit avant de raccrocher : la seule chose qui
          compte à cet instant. */}
      <section className="vt-carte vt-a-relire">
        <h2 id="rdv-enregistre" tabIndex={-1} className="vt-fort"><Phone taille={16} trait={2} />À relire à l’appelant</h2>
        <p>
          « C’est noté&nbsp;: <b>{rdv.patient}</b> a rendez-vous avec <b>{rdv.medecin}</b> le{" "}
          <b>{quandLisible(rdv.date, rdv.heure)}</b>
          {rdv.lieu === "domicile" ? <>, en <b>visite à domicile</b> au <b>{rdv.adresse}</b></> : " au cabinet"}. Motif&nbsp;:{" "}
          {rdv.motif}.
          {rdv.montant !== null && rdv.montant > 0 && (
            <> La consultation coûte <b>{formatGNF(rdv.montant)}</b>, à régler sur place.</>
          )}{" "}
          La réservation, elle, est gratuite. »
        </p>
      </section>
    </>
  );
}

/* ===== Nouvelle fiche ===== */

/** La fiche n'est créée en base qu'avec le rendez-vous, en une seule écriture. */
function CreationFiche({ depart, onValider, onFermer }: {
  depart: NouvelleFiche;
  onValider: (fiche: NouvelleFiche) => void;
  onFermer: () => void;
}) {
  const [fiche, setFiche] = useState(depart);
  const [tente, setTente] = useState(false);
  const poser = (champ: keyof NouvelleFiche) => (valeur: string) => setFiche({ ...fiche, [champ]: valeur });
  const erreurNom = (v: string) => (v.trim() ? null : "Indiquez le nom. Exemple : Camara.");
  const erreurPrenom = (v: string) => (v.trim() ? null : "Indiquez le prénom. Exemple : Mariama.");
  const erreurTelephone = (v: string) =>
    telephoneGuineenValide(chiffresTelephone(v))
      ? null
      : "Le numéro doit comporter 9 chiffres et commencer par 6. Exemple : 622 00 00 00.";
  const valide = !erreurNom(fiche.nom) && !erreurPrenom(fiche.prenom) && !erreurTelephone(fiche.telephone);

  return (
    <Fenetre
      titre="Créer une fiche patient" onFermer={onFermer}
      modifiee={fiche.nom !== depart.nom || fiche.prenom !== depart.prenom || fiche.telephone !== depart.telephone}
      onEnvoyer={() => {
        if (valide) onValider({ nom: fiche.nom.trim(), prenom: fiche.prenom.trim(), telephone: fiche.telephone });
        else setTente(true);
      }}
      pied={
        <>
          <BoutonFermer />
          <Bouton niveau="principal" type="submit">Utiliser cette fiche</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Message>
          Le patient n’a pas besoin de compte : une fiche minimale suffit, il pourra la réclamer plus tard.
        </Message>
        <Champ
          libelle="Nom" required autoComplete="off" value={fiche.nom} valider={erreurNom}
          erreur={tente ? erreurNom(fiche.nom) : null} onChange={(e) => poser("nom")(e.target.value)}
        />
        <Champ
          libelle="Prénom" required autoComplete="off" value={fiche.prenom} valider={erreurPrenom}
          erreur={tente ? erreurPrenom(fiche.prenom) : null} onChange={(e) => poser("prenom")(e.target.value)}
        />
        <Champ
          libelle="Téléphone" required prefixe="+224" inputMode="numeric" autoComplete="off" placeholder="6XX XX XX XX"
          aide="C’est sur ce numéro que part la confirmation par SMS."
          value={formaterTelephoneGN(fiche.telephone)} valider={erreurTelephone}
          erreur={tente ? erreurTelephone(fiche.telephone) : null}
          onChange={(e) => poser("telephone")(chiffresTelephone(e.target.value))}
        />
      </div>
    </Fenetre>
  );
}

/* ===== Éléments ===== */

function Etape({ numero, titre, faite, children }: { numero: number; titre: string; faite: boolean; children: ReactNode }) {
  return (
    <section className="vt-carte" aria-labelledby={`etape-${numero}`}>
      <div className="vt-etape-tete">
        <span className={`vt-etape-numero${faite ? " vt-faite" : ""}`} aria-hidden="true">
          {faite ? <Check taille={16} trait={2} /> : numero}
        </span>
        <h2 id={`etape-${numero}`} tabIndex={-1}>
          <span className="vt-cache">Étape {numero}{faite ? ", remplie" : ""} : </span>{titre}
        </h2>
      </div>
      <div className="vt-lignes">{children}</div>
    </section>
  );
}

function Recap({ libelle, valeur, detail }: { libelle: string; valeur: string | null; detail?: string | null }) {
  return (
    <div>
      <dt>{libelle}</dt>
      <dd>
        {valeur ? <b className="vt-fort">{valeur}</b> : "—"}
        {valeur && detail && <span className="vt-meta vt-bloc">{detail}</span>}
      </dd>
    </div>
  );
}

/** Détail sous le nom d'une fiche patient : âge, ville, titulaire… */
function detailFiche(f: FichePatient): string {
  const morceaux = [LIBELLE_TYPE_FICHE[f.type]];
  if (f.type === "proche" && f.titulaire) morceaux.push(`${f.lien} de ${f.titulaire}`);
  if (f.dateNaissance) morceaux.push(`${calculerAge(f.dateNaissance)} ans`);
  if (f.ville) morceaux.push(f.ville);
  return morceaux.join(", ");
}

function LigneFiche({ fiche, choisie, children }: { fiche: FichePatient; choisie?: boolean; children: ReactNode }) {
  const { prochainRdv, nbRdv } = fiche;
  return (
    <div className={`vt-ligne${choisie ? " vt-ligne-choisie" : ""}`}>
      <Avatar nom={fiche.nomComplet} />
      <div className="vt-ligne-texte">
        <p className="vt-fort">{fiche.nomComplet}</p>
        <p className="vt-meta">{detailFiche(fiche)}</p>
        <p className="vt-meta vt-num">{fiche.telephone || "Aucun numéro"}</p>
        {/* Le doublon le plus fréquent au téléphone : l'appelant a déjà un
            rendez-vous et rappelle pour le confirmer. */}
        {!choisie && prochainRdv && (
          <Message compact ton="attente">
            Déjà un rendez-vous le {formatDateCourte(prochainRdv.date)} à {prochainRdv.heure}, {prochainRdv.medecin}
            {nbRdv > 1 ? ` (+${nbRdv - 1} autre${pluriel(nbRdv - 1)})` : ""}
          </Message>
        )}
        {!choisie && fiche.statutCompte === "suspendu" && (
          <Message compact ton="danger">Compte suspendu : le patient ne peut plus réserver lui-même.</Message>
        )}
      </div>
      <div className="vt-ligne-suite">{children}</div>
    </div>
  );
}

/** Première disponibilité : le repère que l'opérateur lit en premier. */
function Disponibilite({ dispo, chargement, erreur }: { dispo?: DispoMedecin; chargement: boolean; erreur: boolean }) {
  if (chargement) return <Attente largeur={150} hauteur={24} />;
  if (erreur) return <Statut ton="danger">Disponibilités non lues</Statut>;
  if (!dispo) return <Statut ton="neutre">Aucun créneau sous {JOURS_DISPO} jours</Statut>;
  return (
    <Statut ton="succes" icone={Clock}>
      {formatDateRelative(dispo.date)} {dispo.heure}, {dispo.libresCeJour} libre{pluriel(dispo.libresCeJour)}
    </Statut>
  );
}

function LigneMedecin({ medecin, dispo, choisi, children }: {
  medecin: MedecinAvecPlages;
  dispo: ReactNode;
  choisi?: boolean;
  children: ReactNode;
}) {
  const adresse = choisi ? [medecin.quartier, medecin.commune, medecin.ville] : [medecin.commune, medecin.ville];
  return (
    <div className={`vt-ligne${choisi ? " vt-ligne-choisie" : ""}`}>
      <Avatar nom={`${medecin.prenom} ${medecin.nom}`} photo={medecin.photoUrl} />
      <div className="vt-ligne-texte">
        <p className="vt-fort">{nomMedecin(medecin)}</p>
        <p className="vt-meta">{[medecin.specialite, ...adresse].filter(Boolean).join(", ")}</p>
        {medecin.visiteDomicile && <p className="vt-meta vt-avec-icone"><House taille={14} />Se déplace à domicile</p>}
      </div>
      <div className="vt-ligne-suite">
        {dispo}
        {!choisi && (
          <>
            <span className="vt-meta vt-num">
              {medecin.nbAvis > 0 ? `${formatNote(medecin.note)} (${medecin.nbAvis} avis)` : "Aucun avis"}
            </span>
            {medecin.tarifConsultation > 0 && <span className="vt-fort vt-num">{formatGNF(medecin.tarifConsultation)}</span>}
          </>
        )}
        {children}
      </div>
    </div>
  );
}

/**
 * Agenda réel du praticien retenu.
 *
 * Monté seulement une fois le praticien choisi : `useDisponibilites` part en
 * requête dès son montage.
 *
 * Le délai de prévenance du parcours patient n'est PAS appliqué ici : « je
 * peux venir tout de suite ? » est une demande courante au téléphone. Seuls
 * les créneaux réellement passés disparaissent (`creneauPasse`), et la base
 * applique la même règle (`creer_rdv_centre_appel`).
 */
function ChoixCreneau({ medecin, choisi, dispo, onChoisir }: {
  medecin: MedecinAvecPlages;
  choisi: { date: string; heure: string } | null;
  dispo: DispoMedecin | undefined;
  onChoisir: (date: string, heure: string) => void;
}) {
  const { plages, etats, chargement } = useDisponibilites(medecin.id, { joursAvance: 30 });
  const [jourVoulu, setJourVoulu] = useState<string | null>(null);

  const joursOuverts = new Set(plages.map((p) => p.jour_semaine));
  const jours = prochainsJours([0, 1, 2, 3, 4, 5, 6].filter((j) => !joursOuverts.has(j)), 14);
  // Le jour affiché suit la première disponibilité tant que l'opérateur n'a
  // rien choisi : dérivé au rendu, `dispo` arrivant de façon asynchrone.
  const jour = jourVoulu ?? choisi?.date ?? dispo?.date ?? jours[0].iso;

  const creneauxDu = (iso: string) =>
    HEURES_JOURNEE.map((heure) => ({ heure, statut: statutCreneau(plages, etats, iso, heure) }))
      .filter((c) => c.statut !== "ferme" && !creneauPasse(iso, c.heure));
  const creneaux = creneauxDu(jour);
  const libres = creneaux.filter((c) => c.statut === "ouvert").length;

  return (
    <div className="vt-pile">
      <div className="vt-jours-ligne">
        {/* Défilement plutôt que retour à la ligne : une rangée orpheline d'un
            seul jour se lit comme une erreur de mise en page. */}
        <div className="vt-jours" role="group" aria-label="Jour du rendez-vous">
          {jours.map((j) => (
            <Valeur
              key={j.iso} actif={j.iso === jour} aria-label={formatDateLongue(j.iso)}
              // Jour fermé par le praticien ou, une fois l'agenda lu, sans plus
              // rien à proposer. Jamais grisé pendant la lecture.
              disabled={j.ferme || (!chargement && creneauxDu(j.iso).length === 0)}
              onClick={() => setJourVoulu(j.iso)}
            >
              <small>{j.labelJour}</small>
              <span>{j.numero}</span>
              <small>{MOIS_COURTS[depuisISO(j.iso).getMonth()]}.</small>
            </Valeur>
          ))}
        </div>
        {dispo && dispo.date !== jour && (
          <Bouton icone={Clock} onClick={() => setJourVoulu(dispo.date)}>Premier créneau libre</Bouton>
        )}
      </div>
      <p aria-live="polite">
        <b className="vt-fort">{capitaliser(formatDateLongue(jour))}</b>{" "}
        {!chargement && <span className="vt-meta">{libres} créneau{libres > 1 ? "x" : ""} libre{pluriel(libres)}</span>}
      </p>
      {chargement ? (
        <Attente hauteur={40} />
      ) : creneaux.length === 0 ? (
        <Message ton="neutre">Rien d’ouvert ce jour-là chez ce praticien. Choisissez une autre date.</Message>
      ) : (
        <div className="vt-valeurs" role="group" aria-label="Heure du rendez-vous">
          {creneaux.map((c) => {
            const pris = c.statut === "reserve";
            return (
              <Valeur
                key={c.heure} actif={choisi?.date === jour && choisi.heure === c.heure} disabled={pris}
                className={pris ? "vt-pris" : undefined} title={pris ? "Créneau déjà réservé" : undefined}
                aria-label={pris ? `${c.heure}, déjà réservé` : undefined}
                onClick={() => onChoisir(jour, c.heure)}
              >
                {c.heure}
              </Valeur>
            );
          })}
        </div>
      )}
    </div>
  );
}
