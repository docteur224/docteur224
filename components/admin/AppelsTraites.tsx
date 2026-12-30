"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Adresse, Attente, Avatar, Bouton, BoutonIcone, BoutonLien, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne,
  LignesAttente, Message, PiedPagination, Statut, Tableau, type Ton,
} from "@/components/vitalis/base";
import { Champ, Choix, Liste, Recherche, Valeur } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Menu, type EntreeFlottante } from "@/components/vitalis/flottants";
import {
  Ban, Calendar, CalendarCheck, CalendarPlus, CalendarX, Check, Ellipsis, Trash2, UserX, type Icone,
} from "@/components/vitalis/icones";
import {
  JOURS_COURTS, MOIS_COURTS, capitaliser, creneauPasse, depuisISO, formatDateLongue, versISO,
} from "@/lib/dates";
import { useDisponibilites } from "@/lib/disponibilites";
import { HEURES_JOURNEE, statutCreneau } from "@/lib/donnees";
import {
  APPELS_PAR_PAGE, FILTRES_APPELS, LIBELLE_TYPE_FICHE, annulerRdv, reprogrammerRdv, resumeEnvoi, supprimerRdv,
  tonEnvoi, useAppelsTraites, type AppelTraite, type EnvoiConfirmation,
} from "@/lib/rdv-centre-appel";
import { APPARENCE_STATUT, type StatutAffiche } from "@/lib/statuts-rdv";

/*
 * « Appels traités » : la main courante du centre d'appel. L'opérateur vient y
 * retrouver un rendez-vous, joindre l'appelant, puis déplacer, annuler ou
 * supprimer.
 *
 * Trois règles portées par la base et rappelées ici :
 *   - annuler exige un MOTIF : sans lui, l'opérateur suivant ne sait pas si le
 *     patient s'est décommandé ou si c'est une erreur de saisie ;
 *   - supprimer n'est possible qu'APRÈS annulation : la suppression ne
 *     prévient personne, l'annulation si ;
 *   - un rendez-vous portant un avis ne se supprime pas : l'avis partirait
 *     avec (`on delete cascade`, migration 0011).
 *
 * La portée « tous les rendez-vous » n'ouvre aucun droit nouveau (la RLS les
 * donne déjà à un administrateur) : elle sert à l'appelant qui veut annuler un
 * rendez-vous pris en ligne.
 */

const STATUTS: Record<string, [ton: Ton, icone: Icone]> = {
  confirme: ["succes", Check],
  present: ["info", CalendarCheck],
  honore: ["info", CalendarCheck],
  annule: ["danger", Ban],
  absent: ["danger", UserX],
  appele: ["info", CalendarCheck],
  en_consultation: ["info", CalendarCheck],
};

const COLONNES = [
  { titre: "Patient" }, { titre: "Praticien" }, { titre: "Rendez-vous" }, { titre: "Statut" },
  { titre: "Actions", droite: true },
];

/** « Jeu 24 déc. 2026 à 08:00 » */
const quandCourt = (date: string, heure: string) => {
  const d = depuisISO(date);
  return `${JOURS_COURTS[d.getDay()]} ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}. ${d.getFullYear()} à ${heure}`;
};

type Action = "details" | "deplacer" | "annuler" | "supprimer";
type Fini = (texte: string, envoi?: EnvoiConfirmation) => void;

export default function AppelsTraites() {
  const [saisie, setSaisie] = useState("");
  const [recherche, setRecherche] = useState("");
  const [statut, setStatut] = useState("");
  const [portee, setPortee] = useState<"console" | "tous">("console");
  const [page, setPage] = useState(0);
  const { appels, total, chargement, erreur, recharger } = useAppelsTraites(recherche, statut, portee, page);
  const [fenetre, setFenetre] = useState<{ action: Action; appel: AppelTraite } | null>(null);
  const [message, setMessage] = useState<{ ton: Ton; texte: string } | null>(null);

  useEffect(() => {
    const minuteur = setTimeout(() => {
      setRecherche(saisie.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(minuteur);
  }, [saisie]);

  const ouvrir = (action: Action, appel: AppelTraite) => {
    setMessage(null);
    setFenetre({ action, appel });
  };
  const fermer = () => setFenetre(null);
  // Le message reste à l'écran : il dit si le patient a vraiment été prévenu.
  const apresAction: Fini = (texte, envoi) => {
    setMessage({ ton: tonEnvoi(envoi), texte: `${texte} ${resumeEnvoi(envoi)}`.trim() });
    recharger();
  };

  return (
    <>
      <EnTetePage titre="Appels traités" description="Retrouver un rendez-vous, rappeler l’appelant, déplacer ou annuler">
        <BoutonLien niveau="principal" icone={CalendarPlus} href="/espace-admin/nouveau-rdv">Nouveau rendez-vous</BoutonLien>
      </EnTetePage>

      {message && <Message ton={message.ton} annonce>{message.texte}</Message>}

      <Carte corps={false}>
        <div className="vt-filtres">
          <Recherche libelle="Nom, téléphone, praticien, motif" valeur={saisie} onChange={setSaisie} />
          <div className="vt-rangee vt-filtres-listes">
            <Liste libelle="État du rendez-vous" compacte value={statut} onChange={(e) => { setStatut(e.target.value); setPage(0); }}>
              {FILTRES_APPELS.map((f) => <option key={f.cle} value={f.cle}>{f.label}</option>)}
            </Liste>
            <Liste
              libelle="Portée" compacte value={portee}
              onChange={(e) => { setPortee(e.target.value === "tous" ? "tous" : "console"); setPage(0); }}
            >
              <option value="console">Pris au centre d’appel</option>
              <option value="tous">Tous les rendez-vous</option>
            </Liste>
          </div>
        </div>
        {erreur ? (
          <EtatErreur titre="Les appels traités n’ont pas pu être lus" reessayer={recharger} />
        ) : !chargement && appels.length === 0 ? (
          <EtatVide icone={Calendar} titre="Aucun rendez-vous ne correspond à cette recherche">
            {portee === "console" && "La recherche ne porte que sur les rendez-vous pris au centre d’appel."}
          </EtatVide>
        ) : (
          <Tableau legende="Appels traités" colonnes={COLONNES}>
            {chargement ? (
              <LignesAttente colonnes={COLONNES.length} />
            ) : (
              appels.map((a) => <LigneAppel key={a.id} appel={a} ouvrir={(action) => ouvrir(action, a)} />)
            )}
          </Tableau>
        )}
        {!chargement && total > 0 && (
          total > APPELS_PAR_PAGE ? (
            <PiedPagination
              page={page} pages={Math.ceil(total / APPELS_PAR_PAGE)} total={total} premier={page * APPELS_PAR_PAGE + 1}
              dernier={Math.min(total, (page + 1) * APPELS_PAR_PAGE)} onPage={setPage} libelle="rendez-vous"
            />
          ) : (
            <p className="vt-pagination">
              {total} rendez-vous {portee === "console" ? "pris au centre d’appel" : "sur la plateforme"}
            </p>
          )
        )}
      </Carte>

      {fenetre?.action === "details" && (
        <FicheAppel appel={fenetre.appel} ouvrir={(action) => setFenetre({ action, appel: fenetre.appel })} onFermer={fermer} />
      )}
      {fenetre?.action === "deplacer" && <Deplacer appel={fenetre.appel} onFermer={fermer} onFini={apresAction} />}
      {fenetre?.action === "annuler" && <Annuler appel={fenetre.appel} onFermer={fermer} onFini={apresAction} />}
      {fenetre?.action === "supprimer" && (
        <Confirmation
          destructif icone={Trash2} titre={`Supprimer le rendez-vous de ${fenetre.appel.patient} ?`}
          action="Supprimer le rendez-vous" annuler="Revenir" onFermer={fermer}
          onConfirmer={async () => {
            const res = await supprimerRdv(fenetre.appel.id);
            if (res.erreur) return res.erreur;
            apresAction(`Rendez-vous de ${fenetre.appel.patient} supprimé définitivement.`);
          }}
        >
          <div className="vt-pile">
            <p className="vt-fort">{capitaliser(formatDateLongue(fenetre.appel.date))} à {fenetre.appel.heure}</p>
            <p>
              La ligne disparaît du dossier du patient et de l’agenda du praticien, et ne peut pas être rétablie. La
              trace au journal d’audit, elle, subsiste : elle dit qui a supprimé quoi.
            </p>
            <p>
              À réserver aux erreurs de saisie. Un rendez-vous annulé garde sa valeur d’historique : il montre qu’il a
              existé, et pourquoi il n’a pas eu lieu.
            </p>
          </div>
        </Confirmation>
      )}
    </>
  );
}

function StatutAppel({ statut }: { statut: string }) {
  const [ton, icone] = STATUTS[statut] ?? [statut === "en_attente" ? "attente" : "neutre"];
  return <Statut ton={ton as Ton} icone={icone as Icone | undefined}>{APPARENCE_STATUT[statut as StatutAffiche]?.libelle ?? statut}</Statut>;
}

/** Ce que l'état du rendez-vous permet, et pourquoi le reste est fermé. */
function droits({ statut }: AppelTraite) {
  const annule = statut === "annule";
  const clos = annule ? "Déjà annulé" : statut === "honore" ? "La consultation a déjà eu lieu" : undefined;
  return { clos, suppression: annule ? undefined : "Annulez d’abord : le patient doit être prévenu" };
}

function LigneAppel({ appel, ouvrir }: { appel: AppelTraite; ouvrir: (action: Action) => void }) {
  const { clos, suppression } = droits(appel);
  const entrees: EntreeFlottante[] = [
    { libelle: "Déplacer", icone: Calendar, desactive: !!clos, detail: clos, action: () => ouvrir("deplacer") },
    { libelle: "Annuler le rendez-vous", icone: CalendarX, desactive: !!clos, detail: clos, action: () => ouvrir("annuler") },
    { libelle: "Supprimer", icone: Trash2, danger: true, desactive: !!suppression, detail: suppression, action: () => ouvrir("supprimer") },
  ];
  return (
    <Ligne>
      <Cellule genre="principale">
        <span className="vt-identite">
          <Avatar nom={appel.patient} />
          <span>
            <b>{appel.patient}</b>
            <span className="vt-meta vt-bloc vt-coupable">
              {appel.telephone || "Aucun numéro"}{appel.email && <>, <Adresse>{appel.email}</Adresse></>}
            </span>
          </span>
        </span>
      </Cellule>
      <Cellule>{appel.medecin}</Cellule>
      <Cellule>{quandCourt(appel.date, appel.heure)}</Cellule>
      <Cellule genre="coin"><StatutAppel statut={appel.statut} /></Cellule>
      <Cellule genre="actions">
        <Bouton niveau="tertiaire" petit aria-label={`Détails du rendez-vous de ${appel.patient}`} onClick={() => ouvrir("details")}>
          Détails
        </Bouton>
        <Menu
          libelle={`Actions sur le rendez-vous de ${appel.patient}`} entrees={entrees}
          declencheur={(props) => (
            <BoutonIcone petit libelle={`Autres actions pour ${appel.patient}`} icone={Ellipsis} {...props} />
          )}
        />
      </Cellule>
    </Ligne>
  );
}

function FicheAppel({ appel, ouvrir, onFermer }: {
  appel: AppelTraite;
  ouvrir: (action: Action) => void;
  onFermer: () => void;
}) {
  const { clos, suppression } = droits(appel);
  const origine = { telephone: "au téléphone", cabinet: "au cabinet" }[appel.source] ?? "en ligne";
  return (
    <Fenetre
      format="tiroir" titre={appel.patient} sousTitre={capitaliser(`${formatDateLongue(appel.date)} à ${appel.heure}`)}
      onFermer={onFermer}
      pied={
        <>
          <BoutonFermer>Fermer</BoutonFermer>
          {!suppression && <Bouton niveau="destructif" icone={Trash2} onClick={() => ouvrir("supprimer")}>Supprimer</Bouton>}
          {!clos && (
            <>
              <Bouton icone={CalendarX} onClick={() => ouvrir("annuler")}>Annuler le rendez-vous</Bouton>
              <Bouton icone={Calendar} onClick={() => ouvrir("deplacer")}>Déplacer</Bouton>
            </>
          )}
        </>
      }
    >
      <dl className="vt-fiche">
        <Detail libelle="Statut"><StatutAppel statut={appel.statut} /></Detail>
        {appel.motifAnnulation && <Detail libelle="Motif d’annulation">{appel.motifAnnulation}</Detail>}
        <Detail libelle="Joindre l’appelant">
          {appel.telephone ? <a className="vt-lien" href={`tel:${appel.telephone}`}>{appel.telephone}</a> : "Aucun numéro enregistré"}
          <br />
          {appel.email ? <a className="vt-lien" href={`mailto:${appel.email}`}>{appel.email}</a> : "Pas d’adresse e-mail"}
        </Detail>
        <Detail libelle="Fiche">
          {LIBELLE_TYPE_FICHE[appel.typeFiche]}
          {appel.titulaire && `, rendez-vous pour un proche de ${appel.titulaire}`}
        </Detail>
        <Detail libelle="Lieu">
          {appel.lieu === "domicile"
            ? `À domicile${appel.adresseDomicile ? ` (${appel.adresseDomicile})` : ""}`
            : "Au cabinet"}
        </Detail>
        <Detail libelle="Praticien">
          {appel.medecin}{appel.medecinTelephone && `, ${appel.medecinTelephone}`}
        </Detail>
        <Detail libelle="Motif">{appel.motif || "Non précisé"}</Detail>
        <Detail libelle="Saisi par">{appel.prisPar || "—"}, {origine}</Detail>
      </dl>
    </Fenetre>
  );
}

const Detail = ({ libelle, children }: { libelle: string; children: ReactNode }) => (
  <div><dt>{libelle}</dt><dd>{children}</dd></div>
);

/* ===== Déplacer ===== */

function joursSuivants(nb: number): string[] {
  const curseur = new Date();
  return Array.from({ length: nb }, () => {
    const iso = versISO(curseur);
    curseur.setDate(curseur.getDate() + 1);
    return iso;
  });
}

function Deplacer({ appel, onFermer, onFini }: { appel: AppelTraite; onFermer: () => void; onFini: Fini }) {
  const { plages, etats, chargement } = useDisponibilites(appel.medecinId, { joursAvance: 30 });
  const jours = joursSuivants(21);
  const [jour, setJour] = useState(appel.date);
  const [heure, setHeure] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  // Comme à la prise : seuls les créneaux passés disparaissent.
  const creneaux = HEURES_JOURNEE.map((h) => ({ heure: h, statut: statutCreneau(plages, etats, jour, h) }))
    .filter((c) => c.statut !== "ferme" && !creneauPasse(jour, c.heure));

  async function deplacer() {
    if (!heure || enCours) return;
    setEnCours(true);
    setErreur("");
    const res = await reprogrammerRdv(appel.id, jour, heure);
    setEnCours(false);
    if (res.erreur) return setErreur(res.erreur);
    onFini(`Rendez-vous de ${appel.patient} déplacé au ${formatDateLongue(jour)} à ${heure}.`, res.envoi);
    onFermer();
  }

  return (
    <Fenetre
      format="large" titre={`Déplacer le rendez-vous de ${appel.patient}`} sousTitre={appel.medecin}
      onFermer={onFermer} bloquee={enCours} onEnvoyer={deplacer}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton niveau="principal" type="submit" disabled={!heure} enCours={enCours}>
            {enCours ? "Déplacement…" : "Déplacer et prévenir le patient"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>
          Actuellement le {formatDateLongue(appel.date)} à {appel.heure}. Le patient recevra le nouvel horaire.
        </p>
        <Liste libelle="Nouvelle date" value={jour} onChange={(e) => { setJour(e.target.value); setHeure(null); }}>
          {!jours.includes(appel.date) && <option value={appel.date}>{capitaliser(formatDateLongue(appel.date))}</option>}
          {jours.map((j) => <option key={j} value={j}>{capitaliser(formatDateLongue(j))}</option>)}
        </Liste>
        <div role="group" aria-labelledby="creneau-deplacement">
          <p id="creneau-deplacement" className="vt-legende">Créneau</p>
          {chargement ? (
            <Attente hauteur={40} />
          ) : creneaux.length === 0 ? (
            <p className="vt-meta">Rien d’ouvert ce jour-là chez ce praticien. Choisissez une autre date.</p>
          ) : (
            <div className="vt-valeurs vt-bloc-suivant">
              {creneaux.map((c) => {
                const pris = c.statut === "reserve" && !(jour === appel.date && c.heure === appel.heure);
                return (
                  <Valeur
                    key={c.heure} actif={heure === c.heure} disabled={pris} className={pris ? "vt-pris" : undefined}
                    title={pris ? "Créneau déjà réservé" : undefined} aria-label={pris ? `${c.heure}, déjà réservé` : undefined}
                    onClick={() => setHeure(c.heure)}
                  >
                    {c.heure}
                  </Valeur>
                );
              })}
            </div>
          )}
        </div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}

/* ===== Annuler ===== */

const MOTIFS_ANNULATION = [
  "Le patient s’est décommandé",
  "Le patient ne peut plus se déplacer",
  "Le praticien est indisponible",
  "Rendez-vous en double",
  "Erreur de saisie",
];

function Annuler({ appel, onFermer, onFini }: { appel: AppelTraite; onFermer: () => void; onFini: Fini }) {
  const [motif, setMotif] = useState("");
  const [autre, setAutre] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const retenu = motif === "autre" ? autre.trim() : motif;

  async function annuler() {
    if (!retenu || enCours) return;
    setEnCours(true);
    setErreur("");
    const res = await annulerRdv(appel.id, retenu);
    setEnCours(false);
    if (res.erreur) return setErreur(res.erreur);
    onFini(`Rendez-vous de ${appel.patient} annulé.`, res.envoi);
    onFermer();
  }

  return (
    <Fenetre
      titre={`Annuler le rendez-vous de ${appel.patient} ?`}
      sousTitre={capitaliser(`${formatDateLongue(appel.date)} à ${appel.heure}`)}
      onFermer={onFermer} bloquee={enCours} onEnvoyer={annuler}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Revenir</BoutonFermer>
          <Bouton niveau="destructif" type="submit" disabled={!retenu} enCours={enCours}>
            {enCours ? "Annulation…" : "Annuler et prévenir"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>
          Le patient et le praticien sont prévenus. Rien n’est effacé : le rendez-vous reste au dossier, marqué annulé.
        </p>
        <fieldset className="vt-pile-serree">
          <legend className="vt-legende">Motif obligatoire</legend>
          <p className="vt-meta">Le praticien le demandera, et l’opérateur suivant en a besoin.</p>
          {[...MOTIFS_ANNULATION, "autre"].map((m) => (
            <Choix key={m} type="radio" name="motif-annulation" checked={motif === m} onChange={() => setMotif(m)}>
              {m === "autre" ? "Autre motif" : m}
            </Choix>
          ))}
        </fieldset>
        {motif === "autre" && (
          <Champ libelle="Précisez le motif" required value={autre} onChange={(e) => setAutre(e.target.value)} />
        )}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
