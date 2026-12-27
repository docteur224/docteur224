"use client";

import { useState, type ReactNode } from "react";
import AdminShell from "@/components/admin/AdminShell";
import FenetreMotif from "@/components/admin/FenetreMotif";
import RevenuMensuel from "@/components/admin/RevenuMensuel";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Avatar, Bouton, Cellule, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs, Ligne,
  LignesAttente, Message, PiedPagination, Statut, Tableau, type Ton,
} from "@/components/vitalis/base";
import { Champ, Onglets, Recherche, Segments } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import {
  Ban, Calendar, Check, CircleCheck, Clock, Inbox, RefreshCw, Save, Undo2, Wallet, X, type Icone,
} from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  confirmerPaiement, refuserPaiement, rembourserPaiement, resilierAbonnement, useAbonnementsAdmin,
  useComptesEncaissement, useHistoriqueFinances, useKpiFinances, usePaiementsARapprocher, type AbonnementAdmin,
  type CompteEncaissement, type EtatLecture, type LigneFinance, type PaiementARapprocher,
} from "@/lib/admin";
import { formatDateIntl } from "@/lib/dates";
import { formatGNF } from "@/lib/format";

/*
 * Finances : ce que la plateforme encaisse, ce qu'elle doit encore vérifier,
 * ce qu'elle a rendu.
 *
 * « À rapprocher » est une FILE DE TRAVAIL (on y vient pour vider une liste) ;
 * les autres onglets sont des REGISTRES (on y vient pour chercher). La file
 * passe avant le graphique : c'est elle qui fait attendre un professionnel.
 */

type Onglet = "file" | "historique" | "abonnements" | "encaissement";

const FILTRES_PAIEMENT = [
  { cle: "tous", libelle: "Tous" },
  { cle: "confirme", libelle: "Encaissés" },
  { cle: "en_attente", libelle: "En attente" },
  { cle: "rembourse", libelle: "Remboursés" },
  { cle: "refuse", libelle: "Refusés" },
  { cle: "annule", libelle: "Annulés" },
];

const FILTRES_ABONNEMENT = [
  { cle: "tous", libelle: "Tous" },
  { cle: "actif", libelle: "Actifs" },
  { cle: "essai", libelle: "En essai" },
  { cle: "expire", libelle: "Expirés" },
  { cle: "annule", libelle: "Résiliés" },
];

const MOYENS: Record<string, string> = {
  orange_money: "Orange Money",
  mtn_momo: "MTN MoMo",
  carte: "Carte bancaire",
};

const STATUTS: Record<string, [libelle: string, ton: Ton, icone?: Icone]> = {
  confirme: ["Encaissé", "succes"],
  actif: ["Actif", "succes"],
  en_attente: ["En attente", "attente"],
  essai: ["Essai", "info", Clock],
  refuse: ["Refusé", "danger"],
  expire: ["Expiré", "danger", Clock],
  rembourse: ["Remboursé", "attente", Undo2],
  annule: ["Annulé", "neutre", Ban],
};

const TITULAIRES: Record<string, string> = { medecin: "Médecin", etablissement: "Établissement" };

/* Motifs envoyés tels quels au professionnel et au journal : ne pas les reformuler. */
const MOTIFS_REFUS = [
  "Aucun versement reçu à cette référence",
  "Montant reçu différent du montant dû",
  "Identifiant de transaction introuvable chez l'opérateur",
  "Doublon d'un paiement déjà confirmé",
];
const MOTIFS_REMBOURSEMENT = [
  "Double versement du professionnel",
  "Service non rendu",
  "Erreur de montant",
  "Résiliation anticipée",
  "Geste commercial",
];
const MOTIFS_RESILIATION = [
  "Demande du professionnel",
  "Cessation d'activité",
  "Impayé",
  "Manquement aux conditions d'utilisation",
];

const jour = (iso: string) => (iso ? formatDateIntl(iso, { day: "numeric", month: "long", year: "numeric" }) : "—");
const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1);
/** Au milieu d'une phrase, sans toucher aux sigles : « recharge 100 SMS ». */
const minuscule = (texte: string) => texte.charAt(0).toLowerCase() + texte.slice(1);
const pluriel = (n: number) => (n > 1 ? "s" : "");

function StatutFinance({ statut }: { statut: string }) {
  const [libelle, ton, icone] = STATUTS[statut] ?? [statut, "neutre"];
  return <Statut ton={ton} icone={icone}>{libelle}</Statut>;
}

type Decision =
  | { type: "confirmer" | "refuser"; paiement: PaiementARapprocher }
  | { type: "rembourser"; ligne: LigneFinance }
  | { type: "resilier"; abonnement: AbonnementAdmin };

export default function FinancesAdmin() {
  const indicateurs = useKpiFinances();
  const file = usePaiementsARapprocher();
  const historique = useHistoriqueFinances();
  const portefeuille = useAbonnementsAdmin();
  const [onglet, setOnglet] = useState<Onglet>("file");
  const [recherche, setRecherche] = useState("");
  const [decision, setDecision] = useState<Decision | null>(null);
  const { kpi } = indicateurs;
  const fermer = () => setDecision(null);

  /** Rend le message d'échec, ou annonce le résultat et relit les chiffres. */
  async function trancher(operation: Promise<{ erreur?: string }>, succes: string) {
    const { erreur } = await operation;
    if (erreur) return erreur;
    notifier(succes);
    [indicateurs, file, historique, portefeuille].forEach((lecture) => lecture.recharger());
  }

  /** Une donnée illisible n'est pas un zéro. */
  const chiffre = (valeur: number, precision: string) => ({
    chargement: indicateurs.chargement,
    valeur: indicateurs.erreur ? null : valeur,
    precision: indicateurs.erreur ? "Donnée indisponible" : precision,
  });
  const actifs = kpi.abonnements.actif ?? 0;

  return (
    <AdminShell permission="finance" refondu>
      <EnTetePage titre="Finances" description="Encaissements, abonnements et remboursements" />
      <div className="vt-pile">
        {indicateurs.erreur && (
          <Message ton="danger" action={<Bouton petit onClick={indicateurs.recharger}>Réessayer</Bouton>}>
            Les indicateurs n’ont pas pu être lus.
          </Message>
        )}
        <Indicateurs>
          <Indicateur
            libelle="Versements à rapprocher" icone={Clock}
            {...chiffre(kpi.attenteNb, kpi.attenteNb > 0 ? `${formatGNF(kpi.attenteMontant)}, à vérifier avant activation` : "Rien en attente")}
          />
          <Indicateur
            libelle="Revenu net" icone={Wallet} unite="GNF"
            {...chiffre(kpi.revenuMois, `Ce mois-ci${kpi.rembourseMois > 0 ? `, ${formatGNF(kpi.rembourseMois)} remboursés déduits` : ""}`)}
          />
          <Indicateur
            libelle="Revenu récurrent" icone={RefreshCw} unite="GNF par mois"
            {...chiffre(kpi.mrr, "Annuel ramené au douzième")}
          />
          <Indicateur
            libelle="Échéances" icone={Calendar} unite="sous 30 jours"
            {...chiffre(kpi.echeances30j, actifs ? `${actifs} abonnement${pluriel(actifs)} actif${pluriel(actifs)}` : "Aucun abonnement actif")}
          />
        </Indicateurs>

        <section className="vt-carte">
          <Onglets
            libelle="Vues des finances" idPanneau="panneau-finances" valeur={onglet} onChange={setOnglet}
            onglets={[
              { cle: "file", libelle: "À rapprocher", nombre: file.paiements.length || undefined },
              { cle: "historique", libelle: "Historique" },
              { cle: "abonnements", libelle: "Abonnements" },
              { cle: "encaissement", libelle: "Encaissement" },
            ]}
          />
          <div id="panneau-finances" role="tabpanel" aria-label="Contenu de l’onglet">
            {/* Masqués plutôt que démontés : chaque onglet garde son filtre et sa page. */}
            <div hidden={onglet !== "file"}><FileVersements {...file} onDecider={setDecision} /></div>
            <div hidden={onglet !== "historique"}>
              <Historique {...historique} recherche={recherche} onRecherche={setRecherche} onDecider={setDecision} />
            </div>
            <div hidden={onglet !== "abonnements"}>
              <Portefeuille {...portefeuille} recherche={recherche} onRecherche={setRecherche} onDecider={setDecision} />
            </div>
            <div hidden={onglet !== "encaissement"}><Encaissement /></div>
          </div>
        </section>

        {!indicateurs.erreur && !indicateurs.chargement && (
          <RevenuMensuel
            serie={kpi.serie}
            onVoirFile={() => {
              setOnglet("file");
              document.getElementById("panneau-finances")?.scrollIntoView({ block: "center" });
            }}
          />
        )}
      </div>

      {decision?.type === "confirmer" && (
        <Confirmation
          icone={CircleCheck} titre={`Confirmer le versement de ${decision.paiement.nom} ?`} action="Confirmer le versement"
          onFermer={fermer}
          onConfirmer={() =>
            trancher(
              confirmerPaiement(decision.paiement),
              `Versement ${decision.paiement.reference} confirmé : ${minuscule(decision.paiement.objet)} activé.`
            )
          }
        >
          <div className="vt-pile">
            <p className="vt-fort">{formatGNF(decision.paiement.montantGnf)}, {minuscule(decision.paiement.objet)}</p>
            <p>
              Vérifiez d’abord la réception sur le compte marchand.{" "}
              {decision.paiement.famille === "abonnement" ? "L’abonnement est activé" : "Les SMS sont crédités"} immédiatement.
            </p>
          </div>
        </Confirmation>
      )}
      {decision?.type === "refuser" && (
        <FenetreMotif
          destructif titre={`Refuser le versement de ${decision.paiement.nom} ?`} action="Refuser le versement"
          motifs={MOTIFS_REFUS} exemple="le versement vient d’un autre numéro." onFermer={fermer}
          onConfirmer={(motif) =>
            trancher(
              refuserPaiement(decision.paiement, motif),
              `Versement ${decision.paiement.reference} refusé. Le professionnel est prévenu.`
            )
          }
        >
          {formatGNF(decision.paiement.montantGnf)}, référence {decision.paiement.reference || "non précisée"}. Le motif
          est notifié au professionnel ; rien n’est activé.
        </FenetreMotif>
      )}
      {decision?.type === "rembourser" && (
        <Remboursement
          ligne={decision.ligne} onFermer={fermer}
          // Ce qui a déjà été rendu sur CE versement ; le serveur revérifie.
          dejaRendu={historique.lignes
            .filter((l) => l.famille === "remboursement" && l.sourceId === decision.ligne.id)
            .reduce((t, l) => t + l.montantGnf, 0)}
          onConfirmer={(montant, motif) =>
            trancher(rembourserPaiement(decision.ligne, montant, motif), `${formatGNF(montant)} remboursés à ${decision.ligne.nom}.`)
          }
        />
      )}
      {decision?.type === "resilier" && (
        <FenetreMotif
          destructif titre={`Résilier l’abonnement de ${decision.abonnement.nom} ?`} action="Résilier l’abonnement"
          motifs={MOTIFS_RESILIATION} exemple="le cabinet a changé de titulaire." onFermer={fermer}
          onConfirmer={(motif) =>
            trancher(resilierAbonnement(decision.abonnement, motif), `Abonnement de ${decision.abonnement.nom} résilié.`)
          }
        >
          Formule {decision.abonnement.formule}. L’échéance en cours n’est pas tronquée : le professionnel a payé
          jusque-là.
        </FenetreMotif>
      )}
    </AdminShell>
  );
}

/* ===== À rapprocher ===== */

function FileVersements({ paiements, chargement, erreur, recharger, onDecider }: {
  paiements: PaiementARapprocher[];
  onDecider: (d: Decision) => void;
} & EtatLecture) {
  const { tranche, setPage, ...pagination } = usePagination(paiements, 25);
  if (erreur && paiements.length === 0) return <EtatErreur titre="Les versements n’ont pas pu être lus" reessayer={recharger} />;
  if (chargement) return <div className="vt-carte-corps vt-pile"><Attente hauteur={40} /><Attente hauteur={40} /></div>;
  if (paiements.length === 0) {
    return (
      <EtatVide icone={CircleCheck} titre="Rien en attente de vérification">
        Les versements déclarés par les professionnels s’afficheront ici.
      </EtatVide>
    );
  }
  return (
    <>
      <div className="vt-carte-corps">
        <Message titre="Vérifiez la réception sur le compte marchand">
          Confirmer active l’abonnement ou crédite les SMS immédiatement.
        </Message>
      </div>
      <div className="vt-lignes">
        {tranche.map((p) => (
          <div key={p.id} className="vt-ligne">
            <Avatar nom={p.nom} />
            <div className="vt-ligne-texte">
              <p className="vt-fort">{p.nom}, {minuscule(p.objet)}</p>
              <p className="vt-meta vt-coupable">
                {[
                  (MOYENS[p.moyen] ?? p.moyen) || "Moyen non précisé",
                  `réf. ${p.reference || "—"}`,
                  jour(p.creeLe),
                  p.numeroPayeur ? `depuis le ${p.numeroPayeur}` : "numéro non précisé",
                  p.referenceOperateur ? `transaction ${p.referenceOperateur}` : "transaction non déclarée",
                ].join(", ")}
              </p>
            </div>
            <div className="vt-ligne-suite">
              <span className="vt-montant">{formatGNF(p.montantGnf)}</span>
              <Bouton icone={X} aria-label={`Refuser le versement de ${p.nom}`} onClick={() => onDecider({ type: "refuser", paiement: p })}>
                Refuser
              </Bouton>
              <Bouton
                niveau="principal" icone={Check} aria-label={`Confirmer le versement de ${p.nom}`}
                onClick={() => onDecider({ type: "confirmer", paiement: p })}
              >
                Confirmer le versement
              </Bouton>
            </div>
          </div>
        ))}
      </div>
      <PiedPagination {...pagination} onPage={setPage} libelle="versements" />
    </>
  );
}

/* ===== Registres : historique et portefeuille ===== */

/** Recherche, filtre avec compteurs, tableau, pagination : même gabarit pour les deux. */
function Registre<T extends { statut: string }>({
  lignes, trouve, filtres, recherche, onRecherche, colonnes, legende, libelle, vide, note, chargement, erreur, recharger, ligne,
}: {
  lignes: T[];
  trouve: (l: T, terme: string) => boolean;
  filtres: { cle: string; libelle: string }[];
  recherche: string;
  onRecherche: (valeur: string) => void;
  colonnes: { titre: string; droite?: boolean }[];
  legende: string;
  libelle: string;
  vide: string;
  note?: ReactNode;
  ligne: (l: T) => ReactNode;
} & EtatLecture) {
  const [filtre, setFiltre] = useState("tous");
  const terme = recherche.trim().toLowerCase();
  const retenues = lignes.filter((l) => (filtre === "tous" || l.statut === filtre) && (terme === "" || trouve(l, terme)));
  const { tranche, setPage, ...pagination } = usePagination(retenues, 25);

  if (erreur && lignes.length === 0) return <EtatErreur titre="Cette liste n’a pas pu être lue" reessayer={recharger} />;
  return (
    <>
      <div className="vt-filtres">
        <Recherche
          libelle="Nom ou référence" valeur={recherche}
          onChange={(valeur) => { onRecherche(valeur); setPage(0); }}
        />
        <Segments
          libelle="Filtrer par état" valeur={filtre} onChange={(cle) => { setFiltre(cle); setPage(0); }}
          options={filtres.map((f) => ({
            ...f, nombre: chargement ? undefined : f.cle === "tous" ? lignes.length : lignes.filter((l) => l.statut === f.cle).length,
          }))}
        />
      </div>
      {note}
      {!chargement && retenues.length === 0 ? (
        <EtatVide icone={Inbox} titre={vide}>{terme ? "Vérifiez le nom ou la référence recherchés." : null}</EtatVide>
      ) : (
        <Tableau large legende={legende} colonnes={colonnes}>
          {chargement ? <LignesAttente colonnes={colonnes.length} /> : tranche.map(ligne)}
        </Tableau>
      )}
      <PiedPagination {...pagination} onPage={setPage} libelle={libelle} />
    </>
  );
}

function Historique({ lignes, incomplet, onDecider, ...reste }: {
  lignes: LigneFinance[];
  incomplet: boolean;
  recherche: string;
  onRecherche: (valeur: string) => void;
  onDecider: (d: Decision) => void;
} & EtatLecture) {
  return (
    <Registre
      {...reste} lignes={lignes} filtres={FILTRES_PAIEMENT} legende="Historique des mouvements" libelle="mouvements"
      vide="Aucun mouvement pour ce filtre"
      trouve={(l, terme) => [l.nom, l.reference, l.objet].some((v) => v.toLowerCase().includes(terme))}
      note={incomplet && (
        <div className="vt-carte-corps">
          <Message ton="attente">Seuls les mouvements les plus récents sont affichés. Les plus anciens restent enregistrés.</Message>
        </div>
      )}
      colonnes={[
        { titre: "Professionnel" }, { titre: "Objet" }, { titre: "Référence" }, { titre: "État" },
        { titre: "Date", droite: true }, { titre: "Montant (GNF)", droite: true }, { titre: "Actions", droite: true },
      ]}
      ligne={(l) => (
        <Ligne key={`${l.famille}-${l.id}`}>
          <Cellule genre="principale"><b className="vt-fort">{l.nom}</b></Cellule>
          <Cellule>{l.objet}{l.motif && <span className="vt-meta vt-bloc">{l.motif}</span>}</Cellule>
          <Cellule genre="longue">
            {l.reference || "—"}{l.moyen && <span className="vt-meta vt-bloc">{MOYENS[l.moyen] ?? l.moyen}</span>}
          </Cellule>
          <Cellule genre="coin"><StatutFinance statut={l.statut} /></Cellule>
          <Cellule genre="droite" titre="Date">{jour(l.date)}</Cellule>
          <Cellule genre="droite" titre="Montant (GNF)">
            <span className="vt-fort">{l.famille === "remboursement" ? "− " : ""}{l.montantGnf.toLocaleString("fr-FR")}</span>
          </Cellule>
          <Cellule genre="actions">
            {/* Rembourser n'a de sens que sur un versement réellement encaissé :
                ni une demande en attente, ni un refus, ni un remboursement. */}
            {l.statut === "confirme" && l.famille !== "remboursement" && (
              <Bouton petit aria-label={`Rembourser ${l.nom}, ${l.objet}`} onClick={() => onDecider({ type: "rembourser", ligne: l })}>
                Rembourser
              </Bouton>
            )}
          </Cellule>
        </Ligne>
      )}
    />
  );
}

function Portefeuille({ abonnements, total, onDecider, ...reste }: {
  abonnements: AbonnementAdmin[];
  total: number;
  recherche: string;
  onRecherche: (valeur: string) => void;
  onDecider: (d: Decision) => void;
} & EtatLecture) {
  return (
    <Registre
      {...reste} lignes={abonnements} filtres={FILTRES_ABONNEMENT} legende="Abonnements" libelle="abonnements"
      vide="Aucun abonnement pour ce filtre"
      trouve={(a, terme) => a.nom.toLowerCase().includes(terme) || a.formule.includes(terme)}
      note={total > abonnements.length && (
        <div className="vt-carte-corps">
          <Message ton="attente">
            Les {abonnements.length.toLocaleString("fr-FR")} abonnements les plus récents sont affichés, sur{" "}
            {total.toLocaleString("fr-FR")}.
          </Message>
        </div>
      )}
      colonnes={[
        { titre: "Professionnel" }, { titre: "Formule" }, { titre: "État" }, { titre: "Depuis", droite: true },
        { titre: "Échéance", droite: true }, { titre: "Actions", droite: true },
      ]}
      ligne={(a) => (
        <Ligne key={a.id}>
          <Cellule genre="principale">
            <b className="vt-fort">{a.nom}</b><span className="vt-meta vt-bloc">{TITULAIRES[a.role] ?? a.role}</span>
          </Cellule>
          <Cellule>
            {majuscule(a.formule)}<span className="vt-meta vt-bloc">{a.periode === "annuel" ? "Annuel" : "Mensuel"}</span>
          </Cellule>
          <Cellule genre="coin">
            {/* Résilié, et non « Annulé » : le même mot que le filtre. */}
            {a.statut === "annule" ? <Statut ton="neutre" icone={Ban}>Résilié</Statut> : <StatutFinance statut={a.statut} />}
          </Cellule>
          <Cellule genre="droite" titre="Depuis">{jour(a.dateDebut)}</Cellule>
          <Cellule genre="droite" titre="Échéance">
            {a.dateFin ? jour(a.dateFin) : "Sans échéance"}
            {a.echeanceProche && <span className="vt-meta vt-bloc vt-texte-attente">Sous 30 jours</span>}
          </Cellule>
          <Cellule genre="actions">
            {a.statut !== "annule" && (
              <Bouton petit aria-label={`Résilier l’abonnement de ${a.nom}`} onClick={() => onDecider({ type: "resilier", abonnement: a })}>
                Résilier
              </Bouton>
            )}
          </Cellule>
        </Ligne>
      )}
    />
  );
}

/** Le montant est pré-rempli au reste dû, le cas courant ; le serveur refuse tout dépassement. */
function Remboursement({ ligne, dejaRendu, onConfirmer, onFermer }: {
  ligne: LigneFinance;
  dejaRendu: number;
  onConfirmer: (montant: number, motif: string) => Promise<string | undefined>;
  onFermer: () => void;
}) {
  const maximum = Math.max(0, ligne.montantGnf - dejaRendu);
  const [somme, setSomme] = useState(String(maximum));
  const lire = (texte: string) => Number(texte.replace(/\s/g, ""));
  const valable = (texte: string) => lire(texte) > 0 && lire(texte) <= maximum;
  const constat = (texte: string) =>
    valable(texte) ? null
      : maximum === 0 ? "Ce versement a déjà été entièrement remboursé."
      : `Indiquez un montant de 1 à ${maximum.toLocaleString("fr-FR")}.`;
  return (
    <FenetreMotif
      destructif titre={`Rembourser ${ligne.nom} ?`} action="Rembourser" motifs={MOTIFS_REMBOURSEMENT}
      exemple="le service a été interrompu dix jours." bloque={!valable(somme)} onFermer={onFermer}
      onConfirmer={(motif) => onConfirmer(lire(somme), motif)}
      champs={(tente) => (
        <Champ
          libelle="Montant à rendre" required suffixe="GNF" inputMode="numeric" value={somme} valider={constat}
          aide={`Maximum ${formatGNF(maximum)}`} erreur={tente ? constat(somme) : null}
          onChange={(e) => setSomme(e.target.value)}
        />
      )}
    >
      {ligne.objet}, versement de {formatGNF(ligne.montantGnf)}
      {ligne.reference && `, référence ${ligne.reference}`}. Un remboursement intégral résilie l’abonnement ou retire les
      crédits SMS.
    </FenetreMotif>
  );
}

/* ===== Coordonnées d'encaissement ===== */

function Encaissement() {
  const { comptes, chargement, erreur, recharger, enregistrer } = useComptesEncaissement();
  const [numeros, setNumeros] = useState<Record<string, string>>({});
  const [aConfirmer, setAConfirmer] = useState<CompteEncaissement | null>(null);
  // La carte bancaire n'a pas de numéro marchand : elle passe par un lien.
  const mobiles = comptes.filter((c) => c.code !== "carte");
  const manquants = mobiles.filter((c) => !c.numeroMarchand);
  const saisi = (c: CompteEncaissement) => numeros[c.code] ?? c.numeroMarchand;

  if (erreur && comptes.length === 0) return <EtatErreur titre="Les numéros marchands n’ont pas pu être lus" reessayer={recharger} />;
  return (
    <div className="vt-carte-corps vt-pile">
      <div>
        <h2 className="vt-fort">Où les professionnels versent</h2>
        <p className="vt-meta">
          Ces numéros s’affichent dans les instructions de paiement. Tant qu’ils sont vides, l’écran du professionnel
          n’annonce aucun numéro : il ne montre pas un numéro faux.
        </p>
      </div>
      {!chargement && manquants.length > 0 && (
        <Message ton="attente">{manquants.map((c) => c.libelle).join(", ")} : numéro marchand non renseigné.</Message>
      )}
      <div className="vt-grille">
        {chargement ? <Attente hauteur={88} /> : mobiles.map((c) => (
          <form
            key={c.code} className="vt-champ-action"
            onSubmit={(e) => { e.preventDefault(); if (saisi(c).trim() !== c.numeroMarchand) setAConfirmer(c); }}
          >
            <Champ
              libelle={`Numéro marchand ${c.libelle}`} inputMode="numeric" autoComplete="off" aide={`Code à composer : ${c.codeUssd || "—"}`}
              value={saisi(c)} onChange={(e) => setNumeros({ ...numeros, [c.code]: e.target.value })}
            />
            <Bouton type="submit" icone={Save} disabled={saisi(c).trim() === c.numeroMarchand} aria-label={`Enregistrer le numéro marchand ${c.libelle}`}>
              Enregistrer
            </Bouton>
          </form>
        ))}
      </div>
      <Message ton="neutre" titre="Paiement des consultations">
        La consultation se règle sur place, chez le médecin : aucune somme patient ne transite par la plateforme, il n’y a
        donc rien à réconcilier de ce côté. Seuls les abonnements et les recharges SMS passent par la caisse de Docteur 224.
      </Message>
      {aConfirmer && (
        <Confirmation
          titre={saisi(aConfirmer).trim() ? `Changer le numéro marchand ${aConfirmer.libelle} ?` : `Retirer le numéro marchand ${aConfirmer.libelle} ?`}
          action={saisi(aConfirmer).trim() ? "Changer le numéro" : "Retirer le numéro"} onFermer={() => setAConfirmer(null)}
          onConfirmer={async () => {
            const res = await enregistrer(aConfirmer, saisi(aConfirmer));
            if (res.erreur) return res.erreur;
            notifier("Coordonnées enregistrées.");
          }}
        >
          <div className="vt-pile">
            <dl className="vt-recap">
              <div><dt>Actuel</dt><dd>{aConfirmer.numeroMarchand || "Aucun"}</dd></div>
              <div><dt>Nouveau</dt><dd className="vt-fort">{saisi(aConfirmer).trim() || "Aucun"}</dd></div>
            </dl>
            <p>
              {saisi(aConfirmer).trim()
                ? "Les professionnels verseront à ce numéro dès maintenant."
                : "Les professionnels ne verront plus de numéro où verser."}{" "}
              Le changement est inscrit au journal d’audit.
            </p>
          </div>
        </Confirmation>
      )}
    </div>
  );
}
