"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import {
  Attente, Bouton, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne, LignesAttente, Message, Statut, Tableau,
} from "@/components/vitalis/base";
import { Interrupteur } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Check, MessageSquare, Save, TriangleAlert, X } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  ecrireReglageBool, tracerAudit, useConfigAbonnements, useConsommationSms, useReglagesBool, type LigneTarif,
} from "@/lib/admin";
import { COUT_SEGMENT_GNF } from "@/lib/messagerie/cout";

/*
 * Abonnements : tarifs des formules médecin, paliers établissement,
 * consommation SMS, réglages de lancement et de paiement. Tout part en un seul
 * enregistrement, inscrit au journal d'audit.
 *
 * Rien n'est modifiable tant que les valeurs réelles ne sont pas lues : un
 * formulaire rempli de zéros par une lecture en échec écraserait la grille.
 */

/** Ce que l'on saisit, en texte : « 50 000 ». */
type Champ = "mensuel" | "annuel" | "sms" | "assistants" | "min" | "max";

/*
 * Le tarif annuel est saisissable au même titre que le mensuel, et le quota SMS
 * fait partie du plan tarifaire : il porte le coût variable de l'offre. Un
 * quota de 15 000 SMS dépasse le prix de l'abonnement dès que le SMS coûte plus
 * de 33 GNF.
 */
const COLONNES: { champ: Champ; titre: string; nom: string }[] = [
  { champ: "mensuel", titre: "Mensuel (GNF)", nom: "mensuel" },
  { champ: "annuel", titre: "Annuel (GNF)", nom: "annuel" },
  { champ: "sms", titre: "SMS inclus", nom: "quota SMS" },
  { champ: "assistants", titre: "Assistant(e)s", nom: "assistants inclus" },
];

const FORMULES = [
  { formule: "standard", nom: "Standard", miseEnAvant: false },
  { formule: "premium", nom: "Premium", miseEnAvant: true },
];

/*
 * Les quatre paliers établissement, dans l'ordre de la grille. « Structure »
 * est le palier d'entrée : postes et centres de santé, soins infirmiers, kinés,
 * opticiens. Les bornes de taille guident la requalification d'une structure
 * qui grandit ; à l'inscription, le palier découle du type déclaré (voir
 * `lib/types-etablissement`), aucun médecin n'étant encore rattaché.
 */
const PALIERS = [
  { formule: "structure", nom: "Structure de proximité" },
  { formule: "cabinet", nom: "Cabinet / plateau technique" },
  { formule: "clinique", nom: "Clinique / centre médical" },
  { formule: "hopital", nom: "Hôpital / centre hospitalier" },
];

const NOMS: Record<string, string> = Object.fromEntries([...FORMULES, ...PALIERS].map((f) => [f.formule, f.nom]));

/*
 * La période gratuite l'emporte sur l'essai (voir l'ordre de précédence de
 * /api/inscription/finaliser) : tant qu'elle est active, basculer l'essai ne
 * change rien pour personne.
 */
const LANCEMENT = [
  {
    cle: "periode_gratuite", titre: "Période gratuite de lancement",
    detail: "Aucune facturation des professionnels pendant la phase pilote",
  },
  { cle: "essai_gratuit", titre: "Essai gratuit à l’inscription", detail: "30 jours" },
];

/*
 * Ces interrupteurs commandent les tuiles de l'écran de paiement (migration
 * 0040) : éteindre un moyen le retire du choix des professionnels, et la
 * fonction serveur refuse toute demande le citant.
 */
const MOYENS = [
  { cle: "orange_money", titre: "Orange Money" },
  { cle: "mtn_momo", titre: "MTN MoMo" },
  { cle: "carte_bancaire", titre: "Carte bancaire", detail: "Lien de paiement envoyé par e-mail" },
];

const REGLAGES = [...LANCEMENT, ...MOYENS];
const CLES = REGLAGES.map((r) => r.cle);

const fmt = (n: number) => n.toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ");
const nombre = (t: string) => Number(t.replace(/[^0-9]/g, "")) || 0;

/*
 * Bornes de taille. Un champ vide n'est pas zéro : sur le maximum il vaut « pas
 * de plafond » (le « + » de « 16+ »), et la colonne accepte NULL pour ça.
 */
const borne = (t: string): number | null => {
  const chiffres = t.replace(/[^0-9]/g, "");
  return chiffres === "" ? null : Number(chiffres);
};

const CHAMP_VERS_TEXTE: Record<Champ, (t: LigneTarif | undefined) => string> = {
  mensuel: (t) => fmt(t?.prixMensuel ?? 0),
  annuel: (t) => fmt(t?.prixAnnuel ?? 0),
  sms: (t) => fmt(t?.quotaSms ?? 0),
  assistants: (t) => String(t?.assistantsInclus ?? 0),
  min: (t) => (t?.medecinsMin == null ? "" : String(t.medecinsMin)),
  max: (t) => (t?.medecinsMax == null ? "" : String(t.medecinsMax)),
};

interface Changement { quoi: string; avant: string; apres: string }

const estBorne = (champ: Champ) => champ === "min" || champ === "max";
const pareil = (champ: Champ, a: string, b: string) => (estBorne(champ) ? borne(a) === borne(b) : nombre(a) === nombre(b));

export default function AbonnementsAdmin() {
  const grille = useConfigAbonnements();
  const lectureReglages = useReglagesBool(CLES);
  const conso = useConsommationSms();
  /** Saisies en cours, par « formule.champ », et interrupteurs changés. */
  const [textes, setTextes] = useState<Record<string, string>>({});
  const [bascules, setBascules] = useState<Record<string, boolean>>({});
  /** Changements soumis à confirmation, figés : un échec partiel relit la base. */
  const [confirmation, setConfirmation] = useState<Changement[] | null>(null);

  const chargement = grille.chargement || lectureReglages.chargement;
  const erreur = grille.erreur || lectureReglages.erreur;

  const enBase = (formule: string, champ: Champ) => CHAMP_VERS_TEXTE[champ](grille.tarifs.find((t) => t.formule === formule));
  const valeur = (formule: string, champ: Champ) => textes[`${formule}.${champ}`] ?? enBase(formule, champ);
  // Absent de la base : actif, comme le lit le reste de la plateforme.
  const reglageEnBase = (cle: string) => lectureReglages.reglages[cle] ?? true;
  const reglage = (cle: string) => bascules[cle] ?? reglageEnBase(cle);

  const changements: Changement[] = [
    ...[...FORMULES, ...PALIERS].flatMap(({ formule, nom }) =>
      (["min", "max", ...COLONNES.map((c) => c.champ)] as Champ[])
        .filter((champ) => !pareil(champ, valeur(formule, champ), enBase(formule, champ)))
        .map((champ) => {
          const lire = (t: string) => (estBorne(champ) ? String(borne(t) ?? (champ === "max" ? "sans plafond" : "aucun")) : fmt(nombre(t)));
          const intitule = champ === "min" ? "médecins minimum" : champ === "max" ? "médecins maximum" : COLONNES.find((c) => c.champ === champ)!.nom;
          return { quoi: `${nom}, ${intitule}`, avant: lire(enBase(formule, champ)), apres: lire(valeur(formule, champ)) };
        })
    ),
    ...REGLAGES.filter(({ cle }) => reglage(cle) !== reglageEnBase(cle)).map(({ cle, titre }) => ({
      quoi: titre, avant: reglageEnBase(cle) ? "Actif" : "Inactif", apres: reglage(cle) ? "Actif" : "Inactif",
    })),
  ];

  async function enregistrer() {
    const resultats = await Promise.all([
      ...[...FORMULES, ...PALIERS].map(({ formule }) =>
        grille.enregistrer(formule, {
          prixMensuel: nombre(valeur(formule, "mensuel")),
          prixAnnuel: nombre(valeur(formule, "annuel")),
          quotaSms: nombre(valeur(formule, "sms")),
          assistantsInclus: nombre(valeur(formule, "assistants")),
          ...(PALIERS.some((p) => p.formule === formule) && {
            medecinsMin: borne(valeur(formule, "min")),
            medecinsMax: borne(valeur(formule, "max")),
          }),
        })
      ),
      ...CLES.map((cle) => ecrireReglageBool(cle, reglage(cle))),
    ]);
    // Relus même après un échec : une partie a pu être écrite. La saisie, elle,
    // reste à l'écran tant que tout n'est pas enregistré.
    lectureReglages.recharger();
    const messages = [...new Set(resultats.map((r) => r.erreur).filter(Boolean))];
    if (messages.length) return messages.join(" ");
    const detail = (f: string) =>
      `${valeur(f, "mensuel")}/mois · ${valeur(f, "annuel")}/an · ${valeur(f, "sms")} SMS · ${valeur(f, "assistants")} assistant(e)s`;
    await tracerAudit(
      "A modifié la configuration des abonnements",
      [
        ...FORMULES.map((f) => `${f.nom} ${detail(f.formule)}`),
        ...PALIERS.map(
          (p) => `${p.nom} (${valeur(p.formule, "min") || 0}–${valeur(p.formule, "max") || "∞"} médecins) ${detail(p.formule)}`
        ),
      ].join(" · ")
    );
    setTextes({});
    setBascules({});
    notifier("Configuration enregistrée.");
  }

  const saisie = (formule: string, champ: Champ, nom: string) => (
    <input
      className={`vt-saisie${estBorne(champ) ? " vt-saisie-courte" : ""}`} inputMode="numeric" autoComplete="off"
      aria-label={`${NOMS[formule]}, ${nom}`} placeholder={champ === "max" ? "∞" : undefined}
      value={valeur(formule, champ)} onChange={(e) => setTextes({ ...textes, [`${formule}.${champ}`]: e.target.value })}
    />
  );
  const cellulesTarif = (formule: string) =>
    COLONNES.map((c) => <Cellule key={c.champ} genre="droite" titre={c.titre}>{saisie(formule, c.champ, c.nom)}</Cellule>);

  const etat = changements.length
    ? `${changements.length} modification${changements.length > 1 ? "s" : ""} à enregistrer`
    : "Aucune modification";
  const boutonEnregistrer = (
    <Bouton niveau="principal" icone={Save} disabled={!changements.length} onClick={() => setConfirmation(changements)}>Enregistrer</Bouton>
  );

  return (
    <AdminShell permission="finance" refondu>
      <EnTetePage titre="Abonnements" description="Configurer les offres de la plateforme">
        {!erreur && !chargement && (
          <>
            <p className="vt-meta vt-md" aria-live="polite">{etat}</p>
            <span className="vt-md">{boutonEnregistrer}</span>
          </>
        )}
      </EnTetePage>

      <div className="vt-pile">
        {erreur ? (
          <Carte corps={false}>
            <EtatErreur
              titre="Les tarifs n’ont pas pu être lus"
              reessayer={() => { grille.recharger(); lectureReglages.recharger(); }}
            />
          </Carte>
        ) : (
          <>
            <Carte titre="Formules médecin" corps={false}>
              <Tableau
                large legende="Formules médecin"
                colonnes={[{ titre: "Formule" }, ...COLONNES.map((c) => ({ titre: c.titre, droite: true })), { titre: "Mise en avant", droite: true }]}
              >
                {chargement ? <LignesAttente lignes={2} colonnes={6} /> : FORMULES.map((f) => (
                  <Ligne key={f.formule}>
                    <Cellule genre="principale"><b className="vt-fort">{f.nom}</b></Cellule>
                    {cellulesTarif(f.formule)}
                    <Cellule genre="droite" titre="Mise en avant">
                      {f.miseEnAvant ? <Statut ton="succes" icone={Check}>Incluse</Statut> : <Statut ton="neutre" icone={X}>Non incluse</Statut>}
                    </Cellule>
                  </Ligne>
                ))}
              </Tableau>
              <div className="vt-carte-corps">
                <Message titre="Assistant(e)s">
                  Nombre de comptes qu’un médecin de cette formule peut ouvrir depuis « Mes assistant(e)s ». Le relever ici
                  suffit : la base applique le nouveau plafond immédiatement, sans toucher aux comptes déjà créés.
                </Message>
              </div>
            </Carte>

            <Carte titre="Paliers établissement" corps={false}>
              <Tableau
                large legende="Paliers établissement"
                colonnes={[{ titre: "Palier" }, { titre: "Médecins", droite: true }, ...COLONNES.map((c) => ({ titre: c.titre, droite: true }))]}
              >
                {chargement ? <LignesAttente lignes={4} colonnes={6} /> : PALIERS.map((p) => (
                  <Ligne key={p.formule}>
                    <Cellule genre="principale"><b className="vt-fort">{p.nom.replace(" / ", ", ")}</b></Cellule>
                    <Cellule genre="droite" titre="Médecins">
                      <span className="vt-bornes">
                        {saisie(p.formule, "min", "médecins minimum")}<span className="vt-meta">à</span>
                        {saisie(p.formule, "max", "médecins maximum")}
                      </span>
                    </Cellule>
                    {cellulesTarif(p.formule)}
                  </Ligne>
                ))}
              </Tableau>
              <div className="vt-carte-corps">
                <Message>
                  Le palier de départ découle du type déclaré à l’inscription ; les bornes de taille servent à requalifier une
                  structure qui grandit. Laissez le maximum vide pour un palier sans plafond. Un médecin couvert par le plan de
                  son établissement ne paie pas en plus (pas de double facturation). La colonne « Assistant(e)s » s’entend par
                  médecin : un(e) assistant(e) est rattaché(e) à un praticien, jamais à une structure.
                </Message>
              </div>
            </Carte>
          </>
        )}

        <Consommation {...conso} />

        {!erreur && (
          <div className="vt-duo">
            {[{ titre: "Lancement", lignes: LANCEMENT }, { titre: "Moyens de paiement", lignes: MOYENS }].map((bloc) => (
              <Carte key={bloc.titre} titre={bloc.titre} corps={false}>
                {bloc.lignes.map(({ cle, titre, detail }: { cle: string; titre: string; detail?: string }) => (
                  <div key={cle} className="vt-ligne">
                    <div className="vt-ligne-texte">
                      <p className="vt-fort">{titre}</p>
                      {detail && <p className="vt-meta">{detail}</p>}
                      {cle === "essai_gratuit" && !chargement && reglage("periode_gratuite") && (
                        <Message compact ton="attente">Sans effet tant que la période gratuite de lancement est active.</Message>
                      )}
                    </div>
                    {chargement
                      ? <Attente largeur={44} hauteur={24} />
                      : <Interrupteur libelle={titre} actif={reglage(cle)} onChange={(v) => setBascules({ ...bascules, [cle]: v })} />}
                  </div>
                ))}
              </Carte>
            ))}
          </div>
        )}

        {/* Sur téléphone, l'en-tête est loin de la saisie. */}
        {changements.length > 0 && (
          <div className="vt-barre-enregistrer"><p aria-live="polite">{etat}</p>{boutonEnregistrer}</div>
        )}
      </div>

      {confirmation && (
        <Confirmation
          icone={TriangleAlert} titre="Enregistrer cette configuration ?" action="Enregistrer"
          onFermer={() => setConfirmation(null)} onConfirmer={enregistrer}
        >
          <div className="vt-pile">
            <dl className="vt-recap">
              {confirmation.map((c) => (
                <div key={c.quoi}><dt>{c.quoi}</dt><dd>{c.avant} → <b className="vt-fort">{c.apres}</b></dd></div>
              ))}
            </dl>
            <p>Ces valeurs s’appliquent à la plateforme dès l’enregistrement, inscrit au journal d’audit.</p>
          </div>
        </Confirmation>
      )}
    </AdminShell>
  );
}

function Consommation({ formules, total, chargement, erreur, recharger }: ReturnType<typeof useConsommationSms>) {
  const lignes = [...formules, ...(formules.length ? [total] : [])];
  return (
    <Carte
      titre="Consommation SMS du mois" corps={false}
      description={`Ce que la plateforme doit à l’agrégateur ce mois-ci, à ${fmt(COUT_SEGMENT_GNF)} GNF le segment. Le compteur se remet à zéro le 1er.`}
    >
      {erreur && !formules.length ? (
        <EtatErreur titre="La consommation n’a pas pu être lue" reessayer={recharger} />
      ) : !chargement && !formules.length ? (
        <EtatVide icone={MessageSquare} titre="Aucun SMS envoyé ce mois-ci">Les envois s’afficheront ici, formule par formule.</EtatVide>
      ) : (
        <Tableau
          legende="Consommation SMS du mois"
          colonnes={[
            { titre: "Formule" }, { titre: "Abonnés", droite: true }, { titre: "Quota du mois", droite: true },
            { titre: "Consommés", droite: true }, { titre: "Coût (GNF)", droite: true },
          ]}
        >
          {chargement ? <LignesAttente lignes={3} colonnes={5} /> : lignes.map((f) => {
            // Au-delà de 80 % du quota global d'une formule, le palier est
            // sous-dimensionné : c'est le moment de le corriger, pas quand les
            // dépassements arrivent.
            const part = f.quotaTotal > 0 && f !== total ? f.consommes / f.quotaTotal : 0;
            return (
              <Ligne key={f.formule}>
                <Cellule genre="principale"><b className="vt-fort">{(NOMS[f.formule] ?? f.formule).replace(" / ", ", ")}</b></Cellule>
                <Cellule genre="droite" titre="Abonnés">{f.abonnes}</Cellule>
                <Cellule genre="droite" titre="Quota du mois">{fmt(f.quotaTotal)}</Cellule>
                <Cellule genre="droite" titre="Consommés">
                  {part >= 0.8
                    ? <Statut ton="attente" icone={TriangleAlert}>{fmt(f.consommes)} ({Math.round(part * 100)} %)</Statut>
                    : fmt(f.consommes)}
                </Cellule>
                <Cellule genre="droite" titre="Coût (GNF)">{f === total ? <b className="vt-fort">{fmt(f.coutGnf)}</b> : fmt(f.coutGnf)}</Cellule>
              </Ligne>
            );
          })}
        </Tableau>
      )}
    </Carte>
  );
}
