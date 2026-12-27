"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Adresse, Attente, Bouton, BoutonIcone, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne, LignesAttente,
  PiedPagination, Statut, Tableau,
} from "@/components/vitalis/base";
import { Champ, Segments } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Menu } from "@/components/vitalis/flottants";
import { Ellipsis, Inbox, Save, Trash2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  majEmailNotificationConseiller, marquerDemandeConseiller, supprimerDemandeConseiller, useDemandesConseiller,
  type DemandeConseiller, type VueConseiller,
} from "@/lib/admin";
import { formatDateIntl } from "@/lib/dates";

/*
 * Demandes conseiller : contacts déposés depuis /info-docteur224 (formulaire
 * « Échangez avec un conseiller »). Lecture et écritures passent par
 * /api/admin/conseiller, la table n'ayant aucune policy.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const VIDES: Record<VueConseiller, string> = {
  nouvelles: "Aucune nouvelle demande à traiter",
  traitees: "Aucune demande traitée pour l’instant",
  toutes: "Aucune demande pour l’instant",
};

const COLONNES = [
  { titre: "Contact" }, { titre: "Demande" }, { titre: "Coordonnées" }, { titre: "Statut" },
  { titre: "Actions", droite: true },
];

const quand = (iso: string) =>
  formatDateIntl(iso, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const nomDe = (d: DemandeConseiller) => `${d.prenom} ${d.nom}`.trim();

export default function DemandesConseillerAdmin() {
  const [vue, setVue] = useState<VueConseiller>("nouvelles");
  const file = useDemandesConseiller(vue);
  const { demandes, nouvelles, chargement, erreur, recharger } = file;
  const [occupe, setOccupe] = useState<string | null>(null);
  const [aSupprimer, setASupprimer] = useState<DemandeConseiller | null>(null);
  const { tranche, setPage, ...pagination } = usePagination(demandes, 12);

  async function marquer(d: DemandeConseiller) {
    setOccupe(d.id);
    const { erreur: echec } = await marquerDemandeConseiller(d.id, !d.traite);
    setOccupe(null);
    if (echec) return notifier(echec, "erreur");
    notifier(d.traite ? `Demande de ${nomDe(d)} rouverte.` : `Demande de ${nomDe(d)} traitée.`);
    recharger();
  }

  return (
    <AdminShell permission="pilotage" refondu>
      <EnTetePage
        titre="Demandes conseiller"
        description="Contacts déposés depuis « Échangez avec un conseiller », sur la page Soignants"
      />
      <div className="vt-pile">
        <Carte titre="Demandes" corps={false}>
          <div className="vt-filtres">
            <Segments
              libelle="Filtrer les demandes" valeur={vue} onChange={(v) => { setVue(v); setPage(0); }}
              options={[
                { cle: "nouvelles", libelle: "Nouvelles", nombre: chargement || erreur ? undefined : nouvelles },
                { cle: "traitees", libelle: "Traitées" },
                { cle: "toutes", libelle: "Toutes" },
              ]}
            />
          </div>
          {erreur ? (
            <EtatErreur titre="Les demandes n’ont pas pu être lues" reessayer={recharger} />
          ) : !chargement && demandes.length === 0 ? (
            <EtatVide icone={Inbox} titre={VIDES[vue]}>Les demandes du formulaire public arrivent ici.</EtatVide>
          ) : (
            <Tableau large legende="Demandes conseiller" colonnes={COLONNES}>
              {chargement ? <LignesAttente lignes={3} colonnes={COLONNES.length} /> : tranche.map((d) => (
                <Ligne key={d.id}>
                  <Cellule genre="principale">
                    <b className="vt-fort">{nomDe(d)}</b>
                    {d.specialite && <span className="vt-meta vt-bloc">{d.specialite}</span>}
                  </Cellule>
                  <Cellule>
                    {d.objet}
                    <span className="vt-meta vt-bloc">Reçue le {quand(d.cree_le)}</span>
                  </Cellule>
                  <Cellule genre="longue">
                    <span className="vt-coordonnees">
                      <a className="vt-lien" href={`mailto:${d.email}`}><Adresse>{d.email}</Adresse></a>
                      <a className="vt-lien" href={`tel:${d.telephone}`}>{d.telephone}</a>
                    </span>
                  </Cellule>
                  <Cellule genre="coin">
                    {d.traite ? <Statut ton="succes">Traitée</Statut> : <Statut ton="attente">Nouvelle</Statut>}
                  </Cellule>
                  <Cellule genre="actions">
                    <Bouton
                      petit enCours={occupe === d.id} onClick={() => marquer(d)}
                      aria-label={`${d.traite ? "Rouvrir" : "Marquer traitée"} la demande de ${nomDe(d)}`}
                    >
                      {d.traite ? "Rouvrir" : "Marquer traitée"}
                    </Bouton>
                    <Menu
                      libelle={`Actions sur la demande de ${nomDe(d)}`}
                      entrees={[{ libelle: "Supprimer", icone: Trash2, danger: true, desactive: occupe === d.id, action: () => setASupprimer(d) }]}
                      declencheur={(props) => (
                        <BoutonIcone petit libelle={`Autres actions pour ${nomDe(d)}`} icone={Ellipsis} {...props} />
                      )}
                    />
                  </Cellule>
                </Ligne>
              ))}
            </Tableau>
          )}
          <PiedPagination {...pagination} onPage={setPage} libelle="demandes" />
        </Carte>

        <Notification key={file.emailNotification} actuelle={file.emailNotification} chargement={chargement} illisible={erreur} onEnregistre={recharger} />
      </div>

      {aSupprimer && (
        <Confirmation
          destructif titre={`Supprimer la demande de ${nomDe(aSupprimer)} ?`} action="Supprimer la demande"
          onFermer={() => setASupprimer(null)}
          onConfirmer={async () => {
            const { erreur: echec } = await supprimerDemandeConseiller(aSupprimer.id);
            if (echec) return echec;
            notifier("Demande supprimée.");
            recharger();
          }}
        >
          Ses coordonnées sont effacées définitivement. Pour la garder dans l’historique, marquez-la traitée.
        </Confirmation>
      )}
    </AdminShell>
  );
}

/** Adresse prévenue à chaque nouvelle demande. Lue par /api/conseiller à l'envoi. */
function Notification({ actuelle, chargement, illisible, onEnregistre }: {
  actuelle: string;
  chargement: boolean;
  illisible: boolean;
  onEnregistre: () => void;
}) {
  const [valeur, setValeur] = useState(actuelle);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const saisie = valeur.trim();

  async function enregistrer() {
    if (!EMAIL.test(saisie)) return setErreur("Saisissez une adresse complète, par exemple equipe@exemple.com.");
    setEnCours(true);
    const { erreur: echec } = await majEmailNotificationConseiller(saisie);
    setEnCours(false);
    if (echec) return setErreur(echec);
    notifier("Adresse de notification enregistrée.");
    onEnregistre();
  }

  if (illisible) return null;
  return (
    <Carte titre="Notification par e-mail" description="Chaque nouvelle demande envoie un e-mail à cette adresse.">
      {chargement ? <Attente hauteur={64} /> : (
        <form className="vt-champ-action vt-champ-etroit" onSubmit={(e) => { e.preventDefault(); enregistrer(); }}>
          <Champ
            libelle="Adresse prévenue" type="email" autoComplete="off" placeholder="equipe@exemple.com" erreur={erreur}
            value={valeur} onChange={(e) => { setValeur(e.target.value); setErreur(null); }}
          />
          <Bouton type="submit" icone={Save} enCours={enCours} disabled={!saisie || saisie === actuelle}>Enregistrer</Bouton>
        </form>
      )}
    </Carte>
  );
}
