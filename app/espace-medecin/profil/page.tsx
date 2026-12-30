"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import InvitationsRecues from "@/components/medecin/InvitationsRecues";
import MedecinShell from "@/components/medecin/MedecinShell";
import { ChampAuto, Commune, ZoneAuto, type Envoyer } from "@/components/medecin/profil/champs";
import Horaires from "@/components/medecin/profil/Horaires";
import { Assurances, ListeFiche } from "@/components/medecin/profil/Listes";
import Signature from "@/components/medecin/profil/Signature";
import Tarifs from "@/components/medecin/profil/Tarifs";
import GalerieVitalis from "@/components/pro/GalerieVitalis";
import PhotoVitalis from "@/components/pro/PhotoVitalis";
import { Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message, Statut } from "@/components/vitalis/base";
import { Interrupteur, Liste, Valeur } from "@/components/vitalis/champs";
import GardeSaisie from "@/components/vitalis/garde";
import { FileText, Lock, MapPin, Upload } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { trierParDemande } from "@/lib/catalogue-specialites";
import { CIVILITES } from "@/lib/civilites";
import { formatGNF } from "@/lib/format";
import { estCoordonnees, formaterPosition, lienCarte, recupererPositionActuelle } from "@/lib/geolocalisation";
import type { PlageHoraire } from "@/lib/horaires";
import {
  enregistrerIdentiteMedecin, enregistrerProfilMedecin, relireContextePro, televerserDocumentValidation, useContextePro,
  useDocumentsValidation,
} from "@/lib/pro";
import { creerClientNavigateur } from "@/lib/supabase/client";
import { chiffresTelephone, formaterTelephoneGN, INDICATIF_GN, MESSAGE_TELEPHONE_GN, telephoneGuineenValide } from "@/lib/telephone";
import { LIBELLES_LIEU } from "@/lib/tarifs";
import type { Medecin } from "@/types";

/*
 * Mon profil : tout ce qui a été saisi à l'inscription se corrige ici. Chaque
 * champ s'enregistre quand on en sort ; seuls les horaires et la signature ont
 * un bouton. L'assistant(e) consulte la fiche sans pouvoir la modifier.
 */
interface Dossier {
  prenom: string;
  nom: string;
  civilite: string;
  specialiteId: string;
  numeroOrdre: string;
  rccm: string;
  experience: string;
  presentation: string;
  villeId: string;
  commune: string;
  quartier: string;
  telephoneSecretariat: string;
  visiteDomicile: boolean;
  zoneDomicile: string;
  localisation: string;
  genre: string;
  langues: string[];
  diplomes: { titre: string; lieu: string }[];
  parcours: { lieu: string; duree: string }[];
}
interface Lu {
  dossier: Dossier;
  specialites: { id: string; nom: string }[];
  villes: { id: string; nom: string }[];
  plages: PlageHoraire[];
}

const STATUT_DOC = {
  en_attente: { ton: "attente", mot: "En vérification" }, valide: { ton: "succes", mot: "Validé" }, refuse: { ton: "danger", mot: "Refusé" },
} as const;
const SEXES = [["femme", "Femme"], ["homme", "Homme"], ["", "Ne pas préciser"]];

/** Le dossier du médecin connecté. Une lecture qui échoue ne passe jamais pour un dossier vide. */
async function lireDossier(medecinId: string): Promise<Lu | null> {
  const supabase = creerClientNavigateur();
  const [specs, villes, m, u, h] = await Promise.all([
    supabase.from("specialites").select("id, nom"),
    supabase.from("villes").select("id, nom").order("nom"),
    supabase.from("medecins").select(`
      civilite, specialite_id, ville_id, commune, quartier, numero_ordre, rccm, visite_domicile, zone_domicile, annees_experience,
      presentation, telephone_secretariat, localisation, genre, langues, diplomes, parcours
    `).eq("id", medecinId).maybeSingle(),
    supabase.from("utilisateurs").select("nom, prenom").eq("id", medecinId).maybeSingle(),
    supabase.from("horaires_types").select("jour_semaine, heure_debut, heure_fin").eq("medecin_id", medecinId),
  ]);
  if (specs.error || villes.error || h.error || !m.data || !u.data) return null;
  const d = m.data;
  return {
    specialites: trierParDemande(specs.data ?? [], (s: { nom: string }) => s.nom),
    villes: villes.data ?? [],
    plages: h.data ?? [],
    dossier: {
      prenom: u.data.prenom ?? "", nom: u.data.nom ?? "", civilite: d.civilite ?? "Dr", specialiteId: d.specialite_id ?? "",
      numeroOrdre: d.numero_ordre ?? "", rccm: d.rccm ?? "", experience: d.annees_experience != null ? String(d.annees_experience) : "",
      presentation: d.presentation ?? "", villeId: d.ville_id ?? "", commune: d.commune ?? "", quartier: d.quartier ?? "",
      telephoneSecretariat: chiffresTelephone(d.telephone_secretariat ?? ""), visiteDomicile: !!d.visite_domicile,
      zoneDomicile: d.zone_domicile ?? "", localisation: d.localisation ?? "", genre: d.genre ?? "",
      langues: d.langues ?? [], diplomes: d.diplomes ?? [], parcours: d.parcours ?? [],
    },
  };
}

export default function ProfilMedecin() {
  const { medecin, medecinId, role, chargement } = useContextePro();
  const [lu, setLu] = useState<Lu | null>(null);
  const [erreur, setErreur] = useState(false);
  const [essai, setEssai] = useState(0);
  const titulaire = role === "medecin" ? medecinId : null;

  useEffect(() => {
    if (!titulaire) return;
    let actif = true;
    lireDossier(titulaire).catch(() => null).then((d) => {
      if (!actif) return;
      setErreur(!d);
      setLu(d);
    });
    return () => {
      actif = false;
    };
  }, [titulaire, essai]);

  const nom = medecin ? `${medecin.civilite} ${medecin.prenom} ${medecin.nom}` : "";
  return (
    <MedecinShell refondu>
      <EnTetePage
        titre="Mon profil"
        description={role === "assistant" ? "Informations affichées aux patients"
          : "Informations affichées aux patients. Chaque champ s’enregistre dès que vous en sortez."}
      />
      {role === "assistant" ? (
        chargement ? <Attente hauteur={240} /> : medecin ? <Consultation medecin={medecin} nom={nom} /> : (
          <Carte corps={false}><EtatErreur titre="Le profil n’a pas pu être chargé" reessayer={relireContextePro} /></Carte>
        )
      ) : erreur ? (
        <Carte corps={false}><EtatErreur titre="Votre profil n’a pas pu être chargé" reessayer={() => setEssai((n) => n + 1)} /></Carte>
      ) : !lu || !titulaire ? (
        <>
          <Carte titre="Identité et exercice"><Attente hauteur={320} /></Carte>
          <Carte titre="Soins, actes et tarifs"><Attente hauteur={160} /></Carte>
        </>
      ) : <Edition medecinId={titulaire} lu={lu} photo={medecin?.photoUrl ?? null} />}
    </MedecinShell>
  );
}

function Edition({ medecinId, lu, photo }: { medecinId: string; lu: Lu; photo: string | null }) {
  const [d, setD] = useState(lu.dossier);
  const [aGarder, setAGarder] = useState({ horaires: false, signature: false });
  const horairesModifies = useCallback((horaires: boolean) => setAGarder((a) => ({ ...a, horaires })), []);
  const signatureModifiee = useCallback((signature: boolean) => setAGarder((a) => ({ ...a, signature })), []);

  // Une écriture à la fois : deux champs quittés coup sur coup partent dans l'ordre.
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const envoyer: Envoyer = (envoi, succes = "Enregistré.") => {
    const suite = file.current.then(envoi).catch((e: Error) => ({ erreur: e.message })).then((res: { erreur?: string }) => {
      if (res.erreur) return lisible(res.erreur);
      notifier(succes);
      relireContextePro();
    });
    file.current = suite;
    return suite;
  };

  type Champs = Parameters<typeof enregistrerProfilMedecin>[0];
  const profil = (champs: Champs, succes?: string) => envoyer(() => enregistrerProfilMedecin(champs), succes);
  /** Écrit une liste ou un choix, qui ne change à l'écran qu'une fois en base. */
  const ecrire = async (champs: Champs, maj: Partial<Dossier>) => {
    const echec = await profil(champs);
    if (!echec) setD((avant) => ({ ...avant, ...maj }));
    return echec;
  };
  /** Choix montré tout de suite, et repris si l'écriture échoue. */
  const choisir = async (maj: Partial<Dossier>, envoi: () => Promise<{ erreur?: string }>) => {
    const avant = Object.fromEntries(Object.keys(maj).map((c) => [c, d[c as keyof Dossier]]));
    setD((x) => ({ ...x, ...maj }));
    const echec = await envoyer(envoi);
    if (!echec) return;
    setD((x) => ({ ...x, ...avant }));
    notifier(`Le changement n’a pas été enregistré. ${echec}`, "erreur");
  };

  return (
    <>
      <GardeSaisie active={aGarder.horaires || aGarder.signature} titre="Quitter sans enregistrer ?" action="Quitter la page">
        {aGarder.horaires && aGarder.signature ? "Vos nouveaux horaires et votre signature ne sont pas enregistrés."
          : aGarder.horaires ? "Vos nouveaux horaires ne sont pas enregistrés." : "Votre signature n’est pas enregistrée."}
      </GardeSaisie>

      <Carte titre="Identité et exercice">
        <div className="vt-pile">
          <PhotoVitalis photoUrl={photo} nom={`${d.prenom} ${d.nom}`} onChangement={relireContextePro} />
          <div className="vt-grille vt-grille-large">
            <ChampAuto
              libelle="Prénom" required autoComplete="off" valeur={d.prenom} controler={(v) => (v ? null : "Indiquez votre prénom.")}
              enregistrer={(prenom) => envoyer(() => enregistrerIdentiteMedecin({ prenom }))}
            />
            <ChampAuto
              libelle="Nom" required autoComplete="off" valeur={d.nom} controler={(v) => (v ? null : "Indiquez votre nom.")}
              enregistrer={(nom) => envoyer(() => enregistrerIdentiteMedecin({ nom }))}
            />
            <Liste libelle="Civilité" value={d.civilite} onChange={(e) => {
              const civilite = e.target.value;
              void choisir({ civilite }, () => enregistrerIdentiteMedecin({ civilite }));
            }}>
              {CIVILITES.map((c) => <option key={c.valeur} value={c.valeur}>{c.label}</option>)}
            </Liste>
            <Liste libelle="Spécialité" value={d.specialiteId} onChange={(e) => {
              const specialiteId = e.target.value;
              void choisir({ specialiteId }, () => enregistrerProfilMedecin({ specialiteId }));
            }}>
              <option value="">— Choisir —</option>
              {lu.specialites.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
            </Liste>
            <ChampAuto libelle="Numéro d’ordre médical" placeholder="Ex. ONMG-2014-0873" valeur={d.numeroOrdre} enregistrer={(numeroOrdre) => profil({ numeroOrdre })} />
            <ChampAuto libelle="RCCM" placeholder="Ex. GC-KAL/123.456A/2021" valeur={d.rccm} enregistrer={(rccm) => profil({ rccm })} />
            <ChampAuto
              libelle="Années d’expérience" inputMode="numeric" valeur={d.experience} filtrer={(v) => v.replace(/\D/g, "")}
              enregistrer={(v) => profil({ anneesExperience: v ? Number(v) : null })}
            />
            <div className="vt-toute-largeur">
              <ZoneAuto
                libelle="Présentation (« À propos »)" rows={4} placeholder="Présentez votre pratique en quelques phrases…"
                valeur={d.presentation} enregistrer={(presentation) => profil({ presentation })}
              />
            </div>
          </div>
        </div>
      </Carte>

      <Carte
        titre="Soins, actes et tarifs"
        description="Cette liste est celle que le patient voit sur votre fiche, et dans laquelle il choisit son motif en réservant. Laissez le prix vide si le montant dépend du cas : l’acte s’affichera « selon le cas »."
      >
        <Tarifs medecinId={medecinId} visiteDomicile={d.visiteDomicile} envoyer={envoyer} />
      </Carte>

      <Carte titre="Visites à domicile">
        <div className="vt-reglage">
          <div>
            <p className="vt-fort">J’accepte les visites à domicile</p>
            <p className="vt-meta">
              Le patient choisit son lieu de consultation au moment de réserver, et l’information apparaît sur votre fiche.
            </p>
          </div>
          <Interrupteur
            libelle="J’accepte les visites à domicile" actif={d.visiteDomicile}
            onChange={(visiteDomicile) => void choisir({ visiteDomicile }, () => enregistrerProfilMedecin({ visiteDomicile }))}
          />
        </div>
        {d.visiteDomicile && (
          <ChampAuto
            libelle="Zones desservies" placeholder="Ex. Ratoma, Dixinn, Matam" valeur={d.zoneDomicile}
            aide="Affichées au patient avant qu’il ne réserve. Précisez le lieu d’application de chaque soin dans la liste ci-dessus."
            enregistrer={(zoneDomicile) => ecrire({ zoneDomicile }, { zoneDomicile })}
          />
        )}
      </Carte>

      <Carte titre="Adresse du cabinet">
        <div className="vt-grille vt-grille-large">
          <Liste libelle="Ville" value={d.villeId} onChange={(e) => {
            const villeId = e.target.value;
            void choisir({ villeId }, () => enregistrerProfilMedecin({ villeId }));
          }}>
            <option value="">— Choisir —</option>
            {lu.villes.map((v) => <option key={v.id} value={v.id}>{v.nom}</option>)}
          </Liste>
          <Commune villeId={d.villeId} valeur={d.commune} enregistrer={(commune) => ecrire({ commune }, { commune })} />
          <ChampAuto libelle="Quartier" placeholder="Ex. Kipé, Nongo…" valeur={d.quartier} enregistrer={(quartier) => profil({ quartier })} />
          <ChampAuto
            libelle="Téléphone du secrétariat" prefixe={INDICATIF_GN} inputMode="numeric" autoComplete="tel-national" placeholder="6XX XX XX XX"
            valeur={formaterTelephoneGN(d.telephoneSecretariat)} filtrer={(v) => formaterTelephoneGN(chiffresTelephone(v))}
            controler={(v) => (v && !telephoneGuineenValide(v) ? MESSAGE_TELEPHONE_GN : null)}
            enregistrer={(v) => profil({ telephoneSecretariat: v ? `+224${chiffresTelephone(v)}` : "" })}
          />
        </div>
      </Carte>

      <InvitationsRecues rattachement="toujours" />

      <Carte
        titre="Horaires de consultation"
        description="Ils déterminent les créneaux réservables et s’affichent sur votre fiche. Les fermetures ponctuelles se gèrent dans « Mes disponibilités »."
      >
        <Horaires plages={lu.plages} onModifie={horairesModifies} />
      </Carte>

      <Localisation valeur={d.localisation} enregistrer={(lienMaps) => ecrire({ lienMaps }, { localisation: lienMaps })} />
      <DocumentsValidation />

      <div className="vt-duo">
        <ListeFiche
          titre="Diplômes et formation" vide="Aucun diplôme renseigné. Il apparaîtra sur votre fiche publique."
          elements={d.diplomes.map((x) => ({ titre: x.titre, detail: x.lieu }))}
          ajout={{
            bouton: "Ajouter un diplôme", libelle: "Intitulé du diplôme", exemple: "Doctorat en médecine",
            detail: { libelle: "Établissement et année", exemple: "Université de Conakry, 2014" },
          }}
          retrait={{ action: "Retirer le diplôme", nom: "le diplôme" }}
          enregistrer={(liste) => {
            const diplomes = liste.map((x) => ({ titre: x.titre, lieu: x.detail ?? "" }));
            return ecrire({ diplomes }, { diplomes });
          }}
        />
        <ListeFiche
          titre="Parcours professionnel" vide="Aucune étape renseignée. Elle apparaîtra sur votre fiche publique."
          elements={d.parcours.map((x) => ({ titre: x.lieu, detail: x.duree }))}
          ajout={{
            bouton: "Ajouter une étape", libelle: "Établissement ou service", exemple: "CHU de Donka",
            detail: { libelle: "Période", exemple: "2018 – 2024" },
          }}
          retrait={{ action: "Retirer l’étape", nom: "l’étape" }}
          enregistrer={(liste) => {
            const parcours = liste.map((x) => ({ lieu: x.titre, duree: x.detail ?? "" }));
            return ecrire({ parcours }, { parcours });
          }}
        />
        <ListeFiche
          titre="Langues parlées" vide="Aucune langue renseignée." elements={d.langues.map((titre) => ({ titre }))}
          ajout={{ bouton: "Ajouter une langue", libelle: "Langue", exemple: "Soussou" }}
          retrait={{ action: "Retirer la langue", nom: "la langue" }}
          enregistrer={(liste) => {
            const langues = liste.map((x) => x.titre);
            return ecrire({ langues }, { langues });
          }}
        />
        <Carte
          titre="Sexe"
          description="Certains patients préfèrent consulter une femme ou un homme. Cette information alimente un filtre de recherche ; vous pouvez ne pas la préciser."
        >
          <div className="vt-valeurs" role="group" aria-label="Sexe">
            {SEXES.map(([genre, libelle]) => (
              <Valeur key={libelle} actif={d.genre === genre} onClick={() => d.genre !== genre && void choisir({ genre }, () => enregistrerProfilMedecin({ genre }))}>
                {libelle}
              </Valeur>
            ))}
          </div>
        </Carte>
      </div>

      <Assurances medecinId={medecinId} envoyer={envoyer} />

      <Carte titre="Photos du cabinet" description="Affichées sur votre fiche publique.">
        <GalerieVitalis proprietaireId={medecinId} type="medecin" />
      </Carte>

      <Carte
        titre="Signature électronique"
        description="Apposée sur vos ordonnances, certificats et arrêts de travail, avec un QR de vérification."
      >
        <Signature envoyer={envoyer} onModifie={signatureModifiee} />
      </Carte>
    </>
  );
}

function Localisation({ valeur, enregistrer }: { valeur: string; enregistrer: (valeur: string) => Promise<string | undefined> }) {
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [precision, setPrecision] = useState<number | null>(null);
  const position = estCoordonnees(valeur) ? valeur : "";

  async function localiser() {
    setErreur(null);
    setEnCours(true);
    const { position: relevee, erreur: refus } = await recupererPositionActuelle();
    const echec = relevee ? await enregistrer(formaterPosition(relevee)) : (refus ?? "Localisation impossible pour le moment.");
    setEnCours(false);
    if (echec) setErreur(echec);
    else setPrecision(relevee!.precision);
  }

  return (
    <Carte
      titre="Localisation du cabinet"
      description="Relevez votre position pendant que vous êtes sur place, ou collez un lien Google Maps. Elle alimente le bouton « Voir l’itinéraire » côté patient."
    >
      <div className="vt-pile">
        <div><Bouton icone={MapPin} enCours={enCours} onClick={() => verrou(localiser)}>{enCours ? "Localisation en cours…" : "Relever ma position actuelle"}</Bouton></div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <p>
          {position ? (
            <>
              Position enregistrée : <b className="vt-fort">{position}</b>{precision !== null && ` (à ${Math.round(precision)} m près)`}.{" "}
              <a className="vt-lien" href={lienCarte(position)} target="_blank" rel="noopener noreferrer">Vérifier sur la carte</a>
            </>
          ) : valeur ? "Un lien Google Maps est enregistré." : "Aucune position enregistrée pour le moment."}
        </p>
        <ChampAuto key={valeur} libelle="Lien Google Maps (facultatif)" type="url" placeholder="https://maps…" valeur={position ? "" : valeur} enregistrer={enregistrer} />
      </div>
    </Carte>
  );
}

function DocumentsValidation() {
  const { documents, chargement, erreur: illisible, recharger } = useDocumentsValidation();
  const champ = useRef<HTMLInputElement>(null);
  const verrou = useVerrou();
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function envoyer(fichier: File) {
    setErreur(null);
    setEnvoi(true);
    const res = await televerserDocumentValidation(fichier).catch((e: Error) => ({ erreur: e.message }));
    setEnvoi(false);
    if (res.erreur) return setErreur(`Le document n’a pas été envoyé. ${lisible(res.erreur)}`);
    notifier("Document envoyé. Il sera vérifié par notre équipe.");
    recharger();
  }

  return (
    <Carte
      titre="Documents de validation" corps={false}
      description="Autorisation d’exercice, diplôme, carte de l’ordre, pièce d’identité. PDF ou image."
      action={<Bouton icone={Upload} enCours={envoi} onClick={() => champ.current?.click()}>{envoi ? "Envoi…" : "Charger un document"}</Bouton>}
    >
      <input
        ref={champ} type="file" accept=".pdf,image/*" hidden
        onChange={(e) => {
          const fichier = e.target.files?.[0];
          e.target.value = "";
          if (fichier) void verrou(() => envoyer(fichier));
        }}
      />
      {erreur && <div className="vt-ligne"><Message ton="danger" annonce>{erreur}</Message></div>}
      {illisible ? <EtatErreur titre="Vos documents n’ont pas pu être chargés" reessayer={recharger} />
        : chargement ? <div className="vt-ligne"><Attente hauteur={24} /></div>
        : documents.length === 0 ? <EtatVide icone={FileText} titre="Aucun document envoyé" />
        : documents.map((x) => {
          const statut = STATUT_DOC[x.statut as keyof typeof STATUT_DOC];
          return (
            <div key={x.id} className="vt-ligne">
              <FileText />
              <p className="vt-fort vt-ligne-texte">{x.fichier.split("/").pop() || x.type}</p>
              <Statut ton={statut?.ton ?? "neutre"}>{statut?.mot ?? x.statut}</Statut>
            </div>
          );
        })}
      <div className="vt-ligne">
        <Lock />
        <p className="vt-meta vt-ligne-texte">
          <b className="vt-fort">Privé.</b> Ces documents sont visibles uniquement par l’administrateur lors de la validation. Ils ne
          sont jamais affichés aux patients.
        </p>
      </div>
    </Carte>
  );
}

/** La fiche telle que l'assistant(e) la consulte : la base n'accepte que les écritures du médecin. */
function Consultation({ medecin, nom }: { medecin: Medecin; nom: string }) {
  const lignes: [string, string][] = [
    ["Nom", nom], ["Spécialité", medecin.specialite],
    ["Années d’expérience", medecin.anneesExperience ? String(medecin.anneesExperience) : ""],
    ["Adresse", [medecin.quartier, medecin.commune, medecin.ville].filter(Boolean).join(", ")],
    ["Téléphone du secrétariat", medecin.telephoneSecretariat ?? ""],
    ["Visites à domicile", medecin.visiteDomicile ? (medecin.zoneDomicile || "Oui") : "Non"],
    ["Horaires", [medecin.horaires.jours, medecin.horaires.detail].filter(Boolean).join(", ")],
    ["Langues", medecin.langues.join(", ")],
    ["Assurances", (medecin.assurances ?? []).join(", ")],
    ["Diplômes", medecin.diplomes.map((x) => [x.titre, x.lieu].filter(Boolean).join(", ")).join(" ; ")],
    ["Parcours", medecin.parcours.map((x) => [x.lieu, x.duree].filter(Boolean).join(", ")).join(" ; ")],
    ["Présentation", medecin.aPropos],
  ];
  return (
    <>
      <Message titre="Fiche en lecture seule">Seul le médecin peut modifier son profil, depuis son propre compte.</Message>
      <Carte titre="Fiche du médecin">
        <dl className="vt-recap">{lignes.map(([cle, valeur]) => <div key={cle}><dt>{cle}</dt><dd>{valeur || "—"}</dd></div>)}</dl>
      </Carte>
      <Carte titre="Soins, actes et tarifs">
        {!medecin.tarifs?.length ? <p className="vt-meta">Aucun soin renseigné.</p> : medecin.tarifs.map((t, i) => (
          <div key={i} className="vt-reglage">
            <div>
              <p className="vt-fort">{t.libelle}</p>
              {medecin.visiteDomicile && <p className="vt-meta">{LIBELLES_LIEU[t.lieu]}</p>}
            </div>
            <span>{t.montant === null ? "Selon le cas" : formatGNF(t.montant)}</span>
          </div>
        ))}
      </Carte>
    </>
  );
}
