"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Adresse, Avatar, Bouton, BoutonIcone, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne, LignesAttente, Message,
  PiedPagination, Statut, Tableau,
} from "@/components/vitalis/base";
import { Recherche, Segments } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Menu } from "@/components/vitalis/flottants";
import { Ban, Ellipsis, Eye, Trash2, Users } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  majStatutUtilisateur, supprimerCompteUtilisateur, useUtilisateurs, type UtilisateurAdmin,
} from "@/lib/admin";
import { formatDateIntl } from "@/lib/dates";

/*
 * Utilisateurs : filtres par rôle, recherche et liste des comptes réels.
 *
 * Suspendre, réactiver et supprimer passent par le serveur, qui refuse son
 * propre compte et tout compte administrateur, et inscrit l'action au journal.
 * La suppression est définitive : elle anonymise le compte et le bannit (voir
 * lib/suppression-compte.ts).
 */

const FILTRES = [
  { cle: "tous", libelle: "Tous" },
  { cle: "patient", libelle: "Patients" },
  { cle: "medecin", libelle: "Médecins" },
  { cle: "assistant", libelle: "Assistant(e)s" },
  { cle: "etablissement", libelle: "Établissements" },
] as const;

const COLONNES = [
  { titre: "Nom" }, { titre: "Rôle" }, { titre: "E-mail ou téléphone" }, { titre: "Statut" },
  { titre: "Actions", droite: true },
];

const LIBELLE_ROLE: Record<string, string> = {
  patient: "Patient",
  medecin: "Médecin",
  assistant: "Assistant(e)",
  etablissement: "Établissement",
  admin: "Administrateur",
};
const roleDe = (compte: UtilisateurAdmin) => LIBELLE_ROLE[compte.role] ?? compte.role;

export default function UtilisateursAdmin() {
  const { utilisateurs, total, chargement, erreur, recharger } = useUtilisateurs();
  const [filtre, setFiltre] = useState<(typeof FILTRES)[number]["cle"]>("tous");
  const [recherche, setRecherche] = useState("");
  const [fenetre, setFenetre] = useState<{ genre: "fiche" | "suspendre" | "supprimer"; compte: UtilisateurAdmin } | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  // La recherche porte aussi sur l'e-mail, souvent le seul identifiant qu'on
  // ait sous la main.
  const terme = recherche.trim().toLowerCase();
  const comptes = utilisateurs
    .filter((u) => filtre === "tous" || u.role === filtre)
    .filter((u) => u.nom.toLowerCase().includes(terme) || u.email.toLowerCase().includes(terme))
    // Les comptes fermés restent consultables, mais en fin de liste :
    // anonymisés, ils occuperaient sinon le haut de la première page.
    .sort((a, b) => Number(a.statut === "supprime") - Number(b.statut === "supprime"));
  const { tranche, setPage, ...pagination } = usePagination(comptes, 20);

  const fermer = () => setFenetre(null);

  // Une autre recherche ou un autre filtre se lit depuis le début de la liste.
  const chercher = (valeur: string) => { setRecherche(valeur); setPage(0); };
  const filtrer = (cle: typeof filtre) => { setFiltre(cle); setPage(0); };

  async function suspendre(compte: UtilisateurAdmin) {
    const res = await majStatutUtilisateur(compte.id, "suspendu");
    if (res.erreur) return res.erreur;
    notifier(`Le compte de ${compte.nom} est suspendu.`);
    recharger();
  }

  async function reactiver(compte: UtilisateurAdmin) {
    setEnCours(compte.id);
    const res = await majStatutUtilisateur(compte.id, "actif");
    setEnCours(null);
    if (res.erreur) notifier(res.erreur, "erreur");
    else notifier(`Le compte de ${compte.nom} est réactivé.`);
    recharger();
  }

  async function supprimer(compte: UtilisateurAdmin) {
    const res = await supprimerCompteUtilisateur(compte.id);
    if (res.erreur) return res.erreur;
    notifier(`Le compte de ${compte.nom} a été supprimé.`);
    recharger();
  }

  const vide = !chargement && comptes.length === 0;
  const illisible = erreur && utilisateurs.length === 0;

  return (
    <AdminShell permission="utilisateurs" refondu>
      <EnTetePage
        titre="Utilisateurs"
        description={chargement || illisible ? "Comptes de la plateforme" : `${total.toLocaleString("fr-FR")} comptes au total`}
      >
        <Recherche libelle="Rechercher un utilisateur" valeur={recherche} onChange={chercher} />
      </EnTetePage>

      {total > utilisateurs.length && (
        <Message>
          Seuls les {utilisateurs.length.toLocaleString("fr-FR")} comptes les plus récents sont affichés, et la
          recherche ne porte que sur eux.
        </Message>
      )}
      {erreur && !illisible && (
        <Message ton="danger" annonce action={<Bouton petit onClick={recharger}>Réessayer</Bouton>}>
          La liste n’a pas pu être actualisée. Elle montre la dernière lecture réussie.
        </Message>
      )}

      <Carte corps={false}>
        <div className="vt-filtres">
          <Segments libelle="Filtrer par rôle" options={FILTRES} valeur={filtre} onChange={filtrer} />
        </div>
        {illisible ? (
          <EtatErreur titre="Les comptes n’ont pas pu être lus" reessayer={recharger} />
        ) : vide ? (
          <EtatVide
            icone={Users} titre="Aucun compte ne correspond"
            action={(terme || filtre !== "tous") && (
              <Bouton onClick={() => { chercher(""); filtrer("tous"); }}>Afficher tous les comptes</Bouton>
            )}
          >
            {terme ? `Aucun nom, e-mail ou téléphone ne contient « ${recherche.trim()} ».` : "Aucun compte n’a encore ce rôle."}
          </EtatVide>
        ) : (
          <Tableau legende="Comptes de la plateforme" colonnes={COLONNES}>
            {chargement ? (
              <LignesAttente colonnes={COLONNES.length} />
            ) : (
              tranche.map((compte) => (
                <LigneCompte
                  key={compte.id} compte={compte} enCours={enCours === compte.id}
                  onReactiver={() => reactiver(compte)}
                  ouvrir={(genre) => setFenetre({ genre, compte })}
                />
              ))
            )}
          </Tableau>
        )}
        {!illisible && !chargement && <PiedPagination {...pagination} onPage={setPage} libelle="comptes" />}
      </Carte>

      {fenetre?.genre === "fiche" && <FicheCompte compte={fenetre.compte} onFermer={fermer} />}
      {fenetre?.genre === "suspendre" && (
        <Confirmation
          destructif icone={Ban} titre={`Suspendre le compte de ${fenetre.compte.nom} ?`} action="Suspendre le compte"
          onConfirmer={() => suspendre(fenetre.compte)} onFermer={fermer}
        >
          Cette personne ne pourra plus se connecter ni se réactiver elle-même. Vous pourrez réactiver son
          compte à tout moment.
        </Confirmation>
      )}
      {fenetre?.genre === "supprimer" && (
        <Confirmation
          destructif icone={Trash2} titre={`Supprimer le compte de ${fenetre.compte.nom} ?`} action="Supprimer le compte"
          onConfirmer={() => supprimer(fenetre.compte)} onFermer={fermer}
        >
          La suppression est définitive : le compte est anonymisé et ne pourra plus se connecter. Les
          rendez-vous à venir sont annulés ; l’historique déjà honoré reste au dossier.
        </Confirmation>
      )}
    </AdminShell>
  );
}

function StatutCompte({ statut }: { statut: string }) {
  if (statut === "actif") return <Statut ton="succes">Actif</Statut>;
  if (statut === "supprime") return <Statut ton="neutre" icone={Trash2}>Supprimé</Statut>;
  return <Statut ton="danger" icone={Ban}>Suspendu</Statut>;
}

function LigneCompte({ compte, enCours, onReactiver, ouvrir }: {
  compte: UtilisateurAdmin;
  enCours: boolean;
  onReactiver: () => void;
  ouvrir: (genre: "fiche" | "suspendre" | "supprimer") => void;
}) {
  const actif = compte.statut === "actif";
  const ferme = compte.statut === "supprime";
  // Un compte administrateur se gère dans « Équipe admin » : le serveur refuse
  // toute mesure prise d'ici, et l'écran ne la propose pas.
  const protege = compte.role === "admin";
  return (
    <Ligne>
      <Cellule genre="principale">
        <span className="vt-identite"><Avatar nom={compte.nom} /><b>{compte.nom}</b></span>
      </Cellule>
      <Cellule>{roleDe(compte)}</Cellule>
      <Cellule genre="longue"><Adresse>{compte.email || "—"}</Adresse></Cellule>
      <Cellule genre="coin"><StatutCompte statut={compte.statut} /></Cellule>
      <Cellule genre="actions">
        {protege ? (
          <span className="vt-meta">Protégé</span>
        ) : !ferme && (
          <Bouton
            niveau="tertiaire" petit enCours={enCours}
            aria-label={`${actif ? "Suspendre" : "Réactiver"} le compte de ${compte.nom}`}
            onClick={() => (actif ? ouvrir("suspendre") : onReactiver())}
          >
            {actif ? "Suspendre" : "Réactiver"}
          </Bouton>
        )}
        <Menu
          libelle={`Actions sur le compte de ${compte.nom}`}
          entrees={[
            { libelle: "Voir le compte", icone: Eye, action: () => ouvrir("fiche") },
            ...(protege || ferme
              ? []
              : [{ libelle: "Supprimer le compte", icone: Trash2, danger: true, desactive: enCours, action: () => ouvrir("supprimer") }]),
          ]}
          declencheur={(props) => (
            <BoutonIcone petit libelle={`Autres actions pour ${compte.nom}`} icone={Ellipsis} {...props} />
          )}
        />
      </Cellule>
    </Ligne>
  );
}

/** Ce que la liste a déjà lu, rien de plus : aucune donnée de santé. */
function FicheCompte({ compte, onFermer }: { compte: UtilisateurAdmin; onFermer: () => void }) {
  return (
    <Fenetre
      format="tiroir" titre={compte.nom} sousTitre={roleDe(compte)} onFermer={onFermer}
      pied={<BoutonFermer>Fermer</BoutonFermer>}
    >
      <dl className="vt-fiche">
        <div><dt>Statut</dt><dd><StatutCompte statut={compte.statut} /></dd></div>
        <div><dt>E-mail ou téléphone</dt><dd><Adresse>{compte.email || "—"}</Adresse></dd></div>
        <div>
          <dt>Inscription</dt>
          <dd>{formatDateIntl(compte.creeLe, { day: "numeric", month: "long", year: "numeric" })}</dd>
        </div>
      </dl>
    </Fenetre>
  );
}
