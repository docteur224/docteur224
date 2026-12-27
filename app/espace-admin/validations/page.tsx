"use client";

import { useRef, useState, type ReactNode } from "react";
import AdminShell from "@/components/admin/AdminShell";
import FenetreMotif from "@/components/admin/FenetreMotif";
import { usePagination } from "@/components/site/Pagination";
import {
  Adresse, Attente, Avatar, Bouton, BoutonIcone, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne,
  LignesAttente, Message, PiedPagination, Statut, Tableau,
} from "@/components/vitalis/base";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Menu, type EntreeFlottante } from "@/components/vitalis/flottants";
import {
  Check, CircleCheck, CircleX, Ellipsis, ExternalLink, FileText, GraduationCap, IdCard, Mail, ScrollText,
  ShieldCheck, type Icone,
} from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  LIBELLE_PIECE, ancienneteDossier, deciderDossier, demanderComplement, nomJour, urlPieceValidation,
  useDetailDossier, useEtablissementsEnAttente, useMedecinsEnAttente, type DetailDossier, type DossierValidation,
  type EtatLecture, type PieceDossier,
} from "@/lib/admin";

/*
 * Validations : deux files (médecins, établissements), l'examen d'un dossier
 * en plein écran, et trois décisions : approuver, demander un complément,
 * rejeter. Chaque décision est tracée au journal d'audit.
 *
 * Rien de négatif ne part sans motif : le professionnel doit savoir ce qu'on
 * lui reproche, et la décision rester justifiable. L'approbation est la seule
 * à ne pas être motivée.
 *
 * Les pièces affichées sont celles réellement déposées : un dossier sans pièce
 * se voit comme tel.
 */

const PIECES: Record<string, Icone> = {
  identite: IdCard,
  diplome: GraduationCap,
  carte_ordre: ShieldCheck,
  autorisation_exercice: ScrollText,
};

/** Envoyés tels quels au professionnel et au journal : ne pas les reformuler. */
const MOTIFS = [
  "Document illisible ou incomplet",
  "Diplôme non conforme",
  "Pièce d'identité expirée",
  "Informations incohérentes",
];

type Motivee = "refuse" | "complement";

export default function ValidationsAdmin() {
  const medecins = useMedecinsEnAttente();
  const etablissements = useEtablissementsEnAttente();
  const [examen, setExamen] = useState<DossierValidation | null>(null);
  const [motivation, setMotivation] = useState<{ dossier: DossierValidation; action: Motivee } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const envoi = useRef(false);

  /** Rend le message d'échec, ou rien si la décision est enregistrée. */
  async function decider(dossier: DossierValidation, decision: "valide" | "refuse", motif?: string) {
    if (envoi.current) return "Une décision est déjà en cours d’enregistrement.";
    envoi.current = true;
    setEnCours(true);
    const res = await deciderDossier(dossier, decision, motif);
    envoi.current = false;
    setEnCours(false);
    if (res.erreur) return res.erreur;
    notifier(decision === "valide" ? `${dossier.nom} a été approuvé.` : `${dossier.nom} a été rejeté.`);
    setExamen(null);
    setMotivation(null);
    medecins.recharger();
    etablissements.recharger();
  }

  async function demander(dossier: DossierValidation, motif: string) {
    const res = await demanderComplement(dossier, motif);
    if (res.erreur) return res.erreur;
    notifier(`Complément demandé à ${dossier.nom}. Le dossier reste en attente.`);
  }

  const commun = {
    enCours,
    onExaminer: setExamen,
    onRejeter: (dossier: DossierValidation) => setMotivation({ dossier, action: "refuse" as const }),
    onApprouver: async (dossier: DossierValidation) => {
      const echec = await decider(dossier, "valide");
      if (echec) notifier(echec, "erreur");
    },
  };

  const fenetreMotif = motivation && (
    motivation.action === "refuse" ? (
      <FenetreMotif
        destructif titre={`Rejeter le dossier de ${motivation.dossier.nom} ?`} action="Rejeter le dossier"
        motifs={MOTIFS} exemple="le diplôme est coupé en bas de page." onFermer={() => setMotivation(null)}
        onConfirmer={(motif) => decider(motivation.dossier, "refuse", motif)}
      >
        Le dossier quitte la file d’attente. Le motif est transmis au professionnel et tracé dans le journal d’audit.
      </FenetreMotif>
    ) : (
      <FenetreMotif
        titre={`Demander un complément à ${motivation.dossier.nom}`} action="Demander le complément"
        motifs={MOTIFS} exemple="le diplôme est coupé en bas de page." onFermer={() => setMotivation(null)}
        onConfirmer={(motif) => demander(motivation.dossier, motif)}
      >
        Le professionnel est prévenu et le dossier reste en attente. Le motif est tracé dans le journal d’audit.
      </FenetreMotif>
    )
  );

  return (
    <AdminShell permission="validations" refondu>
      <EnTetePage titre="Validations" description="Vérifiez et approuvez les professionnels et les établissements" />
      <div className="vt-pile">
        <Message>
          Vérifiez les pièces (diplôme, carte de l’ordre des médecins, autorisation d’exercice, pièce d’identité) avant
          d’approuver. Un professionnel validé obtient le badge <b className="vt-fort">Vérifié</b>.
        </Message>
        <FileAttente titre="Médecins en attente" vide="Aucun médecin en attente" colonne="Médecin" file={medecins} {...commun} />
        <FileAttente
          titre="Établissements en attente" vide="Aucun établissement en attente" colonne="Établissement"
          file={etablissements} {...commun}
        />
      </div>

      {examen && (
        <Examen
          dossier={examen} enCours={enCours} onFermer={() => setExamen(null)}
          onApprouver={() => decider(examen, "valide")}
          onMotiver={(action) => setMotivation({ dossier: examen, action })}
        >
          {/* Dans l'examen, pour s'ouvrir par-dessus lui. */}
          {fenetreMotif}
        </Examen>
      )}
      {!examen && fenetreMotif}
    </AdminShell>
  );
}

/* ===== File d'attente ===== */

function FileAttente({ titre, vide, colonne, file, enCours, onExaminer, onApprouver, onRejeter }: {
  titre: string;
  vide: string;
  colonne: string;
  file: { dossiers: DossierValidation[] } & EtatLecture;
  enCours: boolean;
  onExaminer: (d: DossierValidation) => void;
  onApprouver: (d: DossierValidation) => void;
  onRejeter: (d: DossierValidation) => void;
}) {
  const { dossiers, chargement, erreur, recharger } = file;
  const { tranche, setPage, ...pagination } = usePagination(dossiers, 10);
  const colonnes = [{ titre: colonne }, { titre: "Dépôt" }, { titre: "Pièces" }, { titre: "Actions", droite: true }];
  const illisible = erreur && dossiers.length === 0;

  return (
    <Carte
      titre={titre} corps={false}
      action={!chargement && !illisible && dossiers.length > 0 && <Statut ton="attente">{dossiers.length} à examiner</Statut>}
    >
      {illisible ? (
        <EtatErreur titre="La file n’a pas pu être lue" reessayer={recharger} />
      ) : !chargement && dossiers.length === 0 ? (
        <EtatVide icone={CircleCheck} titre={vide}>Les nouveaux dossiers complets s’afficheront ici.</EtatVide>
      ) : (
        <Tableau legende={titre} colonnes={colonnes}>
          {chargement ? (
            <LignesAttente lignes={2} colonnes={colonnes.length} />
          ) : (
            tranche.map((d) => {
              const entrees: EntreeFlottante[] = [
                { libelle: "Approuver", icone: Check, desactive: enCours, action: () => onApprouver(d) },
                { libelle: "Rejeter", icone: CircleX, danger: true, desactive: enCours, action: () => onRejeter(d) },
              ];
              return (
                <Ligne key={d.id}>
                  <Cellule genre="principale">
                    <span className="vt-identite">
                      <Avatar nom={d.nom.replace(/^(Dr|Pr) /, "")} />
                      <span>
                        <b>{d.nom}</b>
                        <span className="vt-meta vt-bloc">{d.detail}</span>
                      </span>
                    </span>
                  </Cellule>
                  <Cellule>{majuscule(ancienneteDossier(d.depotLe))}</Cellule>
                  <Cellule genre="coin"><NombrePieces dossier={d} /></Cellule>
                  <Cellule genre="actions">
                    <Bouton petit aria-label={`Examiner le dossier de ${d.nom}`} onClick={() => onExaminer(d)}>Examiner</Bouton>
                    <Menu
                      libelle={`Actions sur le dossier de ${d.nom}`} entrees={entrees}
                      declencheur={(props) => (
                        <BoutonIcone petit libelle={`Autres actions pour ${d.nom}`} icone={Ellipsis} {...props} />
                      )}
                    />
                  </Cellule>
                </Ligne>
              );
            })
          )}
        </Tableau>
      )}
      <PiedPagination {...pagination} onPage={setPage} libelle="dossiers" />
    </Carte>
  );
}

const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1);

function NombrePieces({ dossier: { documents } }: { dossier: DossierValidation }) {
  if (documents.length === 0) return <Statut ton="danger">Aucune pièce</Statut>;
  return <Statut ton="info" icone={FileText}>{documents.length} pièce{documents.length > 1 ? "s" : ""}</Statut>;
}

/* ===== Examen d'un dossier ===== */

function Examen({ dossier, enCours, onFermer, onApprouver, onMotiver, children }: {
  dossier: DossierValidation;
  enCours: boolean;
  onFermer: () => void;
  onApprouver: () => Promise<string | undefined>;
  onMotiver: (action: Motivee) => void;
  children: ReactNode;
}) {
  const { detail, chargement, erreur, recharger } = useDetailDossier(dossier);
  const [echec, setEchec] = useState<string | undefined>();

  return (
    <Fenetre
      format="plein" titre={`Dossier de ${dossier.nom}`} bloquee={enCours} onFermer={onFermer}
      sousTitre={`${dossier.etablissement ? "Établissement" : "Médecin"}, ${ancienneteDossier(dossier.depotLe)}`}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Fermer</BoutonFermer>
          {/* Neutre ici : le rouge est réservé au bouton qui rejette vraiment. */}
          <Bouton icone={CircleX} disabled={enCours} onClick={() => onMotiver("refuse")}>Rejeter le dossier</Bouton>
          <Bouton icone={Mail} disabled={enCours} onClick={() => onMotiver("complement")}>Demander un complément</Bouton>
          <Bouton
            niveau="principal" icone={Check} enCours={enCours}
            onClick={async () => { setEchec(undefined); setEchec(await onApprouver()); }}
          >
            Approuver le dossier
          </Bouton>
        </>
      }
    >
      <div className="vt-centre vt-pile">
        {echec && <Message ton="danger" annonce>{echec}</Message>}
        <div className="vt-colonnes">
          <Carte titre="Profil déclaré" description="Tel qu’il sera publié si le dossier est approuvé" corps={false}>
            {erreur ? (
              <EtatErreur titre="Le profil n’a pas pu être lu" reessayer={recharger} />
            ) : (
              <div className="vt-carte-corps"><Profil detail={detail} chargement={chargement} /></div>
            )}
          </Carte>
          <aside className="vt-pile">
            <Carte titre="Pièces justificatives" corps={false}>
              {dossier.documents.length > 0 ? (
                dossier.documents.map((p) => <Piece key={p.id} piece={p} />)
              ) : (
                <div className="vt-carte-corps">
                  <Message ton="attente">Aucune pièce déposée. Demandez un complément avant d’approuver.</Message>
                </div>
              )}
            </Carte>
            <Message ton="neutre">
              Chaque décision (approbation, rejet, demande de complément) est horodatée et tracée dans le journal d’audit.
            </Message>
          </aside>
        </div>
      </div>
      {children}
    </Fenetre>
  );
}

/** Profil déclaré par le professionnel, tel qu'il sera publié s'il est validé. */
function Profil({ detail, chargement }: { detail: DetailDossier | null; chargement: boolean }) {
  if (chargement) return <div className="vt-pile">{[60, 80, 70, 40].map((l) => <Attente key={l} largeur={`${l}%`} />)}</div>;
  if (!detail) return <p className="vt-meta">Profil indisponible.</p>;

  const champs = detail.champs.filter((c) => c.valeur);
  const textes = detail.textes.filter((t) => t.valeur);
  const listes = detail.listes.filter((l) => l.valeurs.length);
  const vide = !champs.length && !textes.length && !listes.length && !detail.horaires.length;
  const { contact } = detail;

  return (
    <div className="vt-pile">
      {vide && <Message ton="danger">Ce dossier ne contient aucune information de profil.</Message>}
      <dl className="vt-fiche vt-fiche-colonnes">
        <div><dt>Nom</dt><dd className="vt-fort">{`${contact.prenom} ${contact.nom}`.trim() || "—"}</dd></div>
        <div><dt>E-mail</dt><dd>{contact.email ? <Adresse>{contact.email}</Adresse> : "—"}</dd></div>
        {contact.telephone && <div><dt>Téléphone</dt><dd>{contact.telephone}</dd></div>}
        {champs.map((c) => <div key={c.label}><dt>{c.label}</dt><dd>{c.valeur}</dd></div>)}
      </dl>
      {listes.map((l) => (
        <div key={l.label}>
          <h3 className="vt-legende">{l.label}</h3>
          <ul className="vt-etiquettes">{l.valeurs.map((v) => <li key={v} className="vt-etiquette">{v}</li>)}</ul>
        </div>
      ))}
      {textes.map((t) => (
        <div key={t.label}><h3 className="vt-legende">{t.label}</h3><p className="vt-texte-libre">{t.valeur}</p></div>
      ))}
      {detail.horaires.length > 0 && (
        <div>
          <h3 className="vt-legende">Horaires de consultation</h3>
          <ul className="vt-etiquettes">
            {detail.horaires.map((h) => (
              <li key={`${h.jour}-${h.debut}`} className="vt-etiquette vt-num">{nomJour(h.jour)} {h.debut} à {h.fin}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Pièce réellement déposée : s'ouvre par une adresse signée, valable cinq minutes. */
function Piece({ piece }: { piece: PieceDossier }) {
  const [ouverture, setOuverture] = useState(false);
  const Pictogramme = PIECES[piece.type] ?? FileText;
  const libelle = LIBELLE_PIECE[piece.type] ?? piece.type;

  async function ouvrir() {
    setOuverture(true);
    // L'onglet doit être ouvert AVANT l'attente réseau, sinon le navigateur le
    // bloque comme fenêtre surgissante.
    const onglet = window.open("", "_blank");
    const url = await urlPieceValidation(piece.fichierPath);
    setOuverture(false);
    if (!url) {
      onglet?.close();
      notifier(`La pièce « ${libelle} » n’a pas pu être ouverte. Réessayez dans un instant.`, "erreur");
      return;
    }
    if (onglet) onglet.location.href = url;
  }

  return (
    <div className="vt-ligne">
      <Pictogramme />
      <p className="vt-ligne-texte vt-fort">{libelle}</p>
      <Bouton petit icone={ExternalLink} enCours={ouverture} aria-label={`Ouvrir la pièce ${libelle} dans un nouvel onglet`} onClick={ouvrir}>
        Ouvrir
      </Bouton>
    </div>
  );
}
