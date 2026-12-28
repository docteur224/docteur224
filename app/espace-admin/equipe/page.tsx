"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import FenetreMotDePasse from "@/components/admin/FenetreMotDePasse";
import {
  Adresse, Attente, Avatar, Bouton, BoutonIcone, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne, LignesAttente,
  Message, Statut, Tableau,
} from "@/components/vitalis/base";
import { Champ, Interrupteur, Liste, MotDePasse, Valeur } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Menu } from "@/components/vitalis/flottants";
import { Ban, Check, Ellipsis, KeyRound, Lock, ShieldCheck, Trash2, UserPlus, Users } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  changerMotDePassePrincipal, creerCompteAdmin, majPermissionsAdmin, majStatutAdmin, reinitialiser2faAdmin,
  supprimerCompteAdmin, useDroitsAdmin, useEquipeAdmin, type AdminEquipe,
} from "@/lib/admin";
import { formatDateIntl } from "@/lib/dates";
import {
  CATALOGUE_PERMISSIONS, libelleRole, motDePasseProvisoire, permissionsDuRole, ROLES, type CleRole,
} from "@/lib/permissions-admin";

/*
 * Équipe admin : comptes administrateurs, rôles et permissions.
 *
 * Mêmes garde-fous à l'écran qu'en base (migration 0043) :
 *   - un compte PRINCIPAL, qui détient tout et que personne ne peut
 *     désactiver, supprimer ni rétrograder : le recours quand plus personne ne
 *     peut rendre la main ;
 *   - personne ne modifie SES PROPRES droits, sinon la permission « Équipe
 *     admin » vaudrait toutes les autres en un clic ;
 *   - un compte désactivé perd ses droits en base (`est_admin()` exige
 *     `statut = 'actif'`) et sa session est fermée.
 *
 * Cloisonnement : aucun administrateur, principal ou non, n'accède aux dossiers
 * médicaux des patients.
 */

type Geste = "permissions" | "mot-de-passe" | "2fa" | "desactiver" | "supprimer";

const COLONNES = [
  { titre: "Compte" }, { titre: "Rôle" }, { titre: "Statut" }, { titre: "Dernière connexion" }, { titre: "Création" },
  { titre: "Actions", droite: true },
];

export default function EquipeAdmin() {
  const { admins, chargement, erreur, recharger } = useEquipeAdmin();
  const { droits } = useDroitsAdmin();
  const [creation, setCreation] = useState(false);
  const [fenetre, setFenetre] = useState<{ geste: Geste; admin: AdminEquipe } | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  const illisible = erreur && admins.length === 0;
  // Réinitialiser la 2FA d'un membre : réservé au compte principal (la route le
  // revérifie).
  const jeSuisPrincipal = !!admins.find((a) => a.id === droits?.id)?.principal;
  const fermer = () => setFenetre(null);

  // La liste est relue à chaque succès : droits, statut et dernière connexion
  // viennent toujours de la base, jamais d'un état local qui divergerait.
  const terminer = (res: { erreur?: string }, succes: string) => {
    if (res.erreur) return res.erreur;
    notifier(succes);
    recharger();
  };

  async function reactiver(admin: AdminEquipe) {
    setEnCours(admin.id);
    const echec = terminer(await majStatutAdmin(admin.id, true), `Le compte de ${admin.nom} est réactivé.`);
    setEnCours(null);
    if (echec) notifier(echec, "erreur");
  }

  return (
    <AdminShell permission="equipe">
      <EnTetePage titre="Équipe admin" description="Comptes administrateurs, rôles et permissions">
        <Bouton niveau="principal" icone={UserPlus} onClick={() => setCreation(true)}>Créer un compte</Bouton>
      </EnTetePage>

      <Message titre="Cloisonnement médical">
        Aucun administrateur, y compris le compte principal, ne peut consulter les dossiers médicaux des patients.
        Ces données de santé ne sont jamais accessibles depuis l’espace d’administration.
      </Message>
      {erreur && !illisible && (
        <Message ton="danger" annonce action={<Bouton petit onClick={recharger}>Réessayer</Bouton>}>
          La liste n’a pas pu être actualisée. Elle montre la dernière lecture réussie.
        </Message>
      )}

      <Carte
        titre="Comptes administrateurs" corps={false}
        description={chargement ? <Attente largeur={80} /> : illisible ? undefined : `${admins.length} compte${admins.length > 1 ? "s" : ""}`}
      >
        {illisible ? (
          <EtatErreur titre="Les comptes n’ont pas pu être lus" reessayer={recharger} />
        ) : !chargement && admins.length === 0 ? (
          <EtatVide icone={Users} titre="Aucun compte administrateur" />
        ) : (
          <Tableau legende="Comptes administrateurs" colonnes={COLONNES} large>
            {chargement ? <LignesAttente lignes={3} colonnes={COLONNES.length} /> : admins.map((admin) => (
              <LigneAdmin
                key={admin.id} admin={admin} soi={admin.id === droits?.id} jeSuisPrincipal={jeSuisPrincipal}
                enCours={enCours === admin.id} onReactiver={() => void reactiver(admin)}
                ouvrir={(geste) => setFenetre({ geste, admin })}
              />
            ))}
          </Tableau>
        )}
      </Carte>

      {creation && (
        <FenetreCreation
          onFermer={() => setCreation(false)}
          onCree={(nom) => {
            setCreation(false);
            terminer({}, `Le compte de ${nom} a été créé.`);
          }}
        />
      )}
      {fenetre?.geste === "permissions" && (
        <FenetrePermissions
          admin={fenetre.admin} onFermer={fermer}
          onEnregistrer={async (permissions) => {
            const echec = terminer(
              await majPermissionsAdmin(fenetre.admin, permissions), `Permissions de ${fenetre.admin.nom} enregistrées.`
            );
            if (!echec) fermer();
            return echec;
          }}
        />
      )}
      {fenetre?.geste === "mot-de-passe" && (
        <FenetreMotDePasse
          sousTitre={`${fenetre.admin.email} · compte principal`} changer={changerMotDePassePrincipal}
          info="Le nouveau mot de passe s’applique immédiatement, sans lien par e-mail. Vous restez connecté sur cet appareil ; les autres sessions ouvertes sur ce compte sont fermées."
          aide="Un e-mail vous préviendra du changement." onFermer={fermer}
          onFait={() => {
            fermer();
            notifier("Votre mot de passe a été modifié.");
          }}
        />
      )}
      {fenetre?.geste === "2fa" && (
        <Confirmation
          destructif icone={ShieldCheck} titre={`Réinitialiser la double authentification de ${fenetre.admin.nom} ?`}
          action="Réinitialiser" onFermer={fermer}
          onConfirmer={async () => terminer(
            await reinitialiser2faAdmin(fenetre.admin.id),
            `La vérification en deux étapes de ${fenetre.admin.nom} a été réinitialisée.`
          )}
        >
          Le code de l’application d’authentification ne sera plus demandé à cette personne tant qu’elle ne
          l’aura pas activé de nouveau.
        </Confirmation>
      )}
      {fenetre?.geste === "desactiver" && (
        <Confirmation
          destructif icone={Ban} titre={`Désactiver le compte de ${fenetre.admin.nom} ?`} action="Désactiver le compte"
          onFermer={fermer}
          onConfirmer={async () => terminer(
            await majStatutAdmin(fenetre.admin.id, false), `Le compte de ${fenetre.admin.nom} est désactivé.`
          )}
        >
          Cette personne perd l’accès à la console et sa session est fermée. Vous pourrez réactiver son compte à
          tout moment.
        </Confirmation>
      )}
      {fenetre?.geste === "supprimer" && (
        <Confirmation
          destructif icone={Trash2} titre={`Supprimer le compte de ${fenetre.admin.nom} ?`} action="Supprimer le compte"
          onFermer={fermer}
          onConfirmer={async () => terminer(
            await supprimerCompteAdmin(fenetre.admin.id), `Le compte de ${fenetre.admin.nom} a été supprimé.`
          )}
        >
          La fermeture est définitive : le compte est anonymisé, ses permissions retirées et il ne pourra plus se
          connecter. Les décisions qu’il a prises restent au journal d’audit.
        </Confirmation>
      )}
    </AdminShell>
  );
}

function LigneAdmin({ admin, soi, jeSuisPrincipal, enCours, onReactiver, ouvrir }: {
  admin: AdminEquipe;
  /** Son propre compte : la base refuse qu'on touche à ses propres droits. */
  soi: boolean;
  jeSuisPrincipal: boolean;
  enCours: boolean;
  onReactiver: () => void;
  ouvrir: (geste: Geste) => void;
}) {
  // Le titulaire du compte principal, et lui seul, change son mot de passe :
  // celui qui le réécrirait prendrait la main sur un compte que personne ne
  // peut désactiver. La route le refuse également.
  const motDePasseOuvert = admin.principal && soi;
  const empeche = admin.principal
    ? `Le compte principal ne peut être ni modifié, ni désactivé, ni supprimé.${
        motDePasseOuvert ? " Vous pouvez en revanche changer son mot de passe." : ""
      }`
    : soi
      ? "Vous ne pouvez pas agir sur votre propre compte administrateur."
      : null;
  const bloque = !!empeche || enCours;

  return (
    <Ligne>
      <Cellule genre="principale">
        <span className="vt-identite">
          <Avatar nom={admin.nom} />
          <span className="vt-ligne-texte">
            <b>{admin.nom}</b>
            {(admin.principal || soi) && (
              <span className="vt-meta vt-bloc">{admin.principal ? `Compte principal${soi ? " (vous)" : ""}` : "Vous"}</span>
            )}
            <span className="vt-meta vt-bloc vt-coupe"><Adresse>{admin.email}</Adresse></span>
          </span>
        </span>
      </Cellule>
      <Cellule titre="Rôle">{libelleRole(admin.permissions)}</Cellule>
      <Cellule genre="coin">
        {admin.actif ? <Statut ton="succes">Actif</Statut> : <Statut ton="neutre" icone={Ban}>Désactivé</Statut>}
      </Cellule>
      <Cellule titre="Dernière connexion">{admin.derniereConnexionLibelle}</Cellule>
      <Cellule titre="Création">{formatDateIntl(admin.creeLe, { day: "numeric", month: "long", year: "numeric" })}</Cellule>
      <Cellule genre="actions">
        <Menu
          libelle={`Actions sur le compte de ${admin.nom}`}
          entete={empeche && <p className="vt-menu-entete">{empeche}</p>}
          entrees={[
            { libelle: "Modifier le rôle et les permissions", icone: ShieldCheck, desactive: bloque, action: () => ouvrir("permissions") },
            ...(motDePasseOuvert
              ? [{ libelle: "Modifier le mot de passe", icone: KeyRound, desactive: enCours, action: () => ouvrir("mot-de-passe") }]
              : []),
            ...(jeSuisPrincipal
              ? [{ libelle: "Réinitialiser la vérification en deux étapes", icone: Lock, desactive: bloque, action: () => ouvrir("2fa") }]
              : []),
            admin.actif
              ? { libelle: "Désactiver le compte", icone: Ban, desactive: bloque, action: () => ouvrir("desactiver") }
              : { libelle: "Réactiver le compte", icone: Check, desactive: bloque, action: onReactiver },
            { libelle: "Supprimer le compte", icone: Trash2, danger: true, desactive: bloque, action: () => ouvrir("supprimer") },
          ]}
          declencheur={(props) => <BoutonIcone petit libelle={`Gérer le compte de ${admin.nom}`} icone={Ellipsis} {...props} />}
        />
      </Cellule>
    </Ligne>
  );
}

/* ---- Fenêtres --------------------------------------------------------------------- */

function FenetreCreation({ onFermer, onCree }: { onFermer: () => void; onCree: (nom: string) => void }) {
  const [saisie, setSaisie] = useState({ nom: "", email: "", motDePasse: "" });
  const [role, setRole] = useState<CleRole>("support");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const maj = (p: Partial<typeof saisie>) => setSaisie((s) => ({ ...s, ...p }));

  async function soumettre() {
    setErreur(null);
    setEnCours(true);
    const nomComplet = saisie.nom.trim();
    const res = await creerCompteAdmin({
      nomComplet, email: saisie.email.trim(), motDePasse: saisie.motDePasse, permissions: permissionsDuRole(role),
    });
    setEnCours(false);
    if (res.erreur) setErreur(res.erreur);
    else onCree(nomComplet);
  }

  return (
    <Fenetre
      titre="Créer un compte administrateur" onFermer={onFermer} onEnvoyer={() => void soumettre()} bloquee={enCours}
      modifiee={!!(saisie.nom || saisie.email || saisie.motDePasse)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>Créer le compte</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <Champ
          libelle="Nom complet" required autoComplete="off" placeholder="Ex. Aïssatou Ba" value={saisie.nom}
          onChange={(e) => maj({ nom: e.target.value })}
        />
        <Champ
          libelle="Adresse e-mail" type="email" required autoComplete="off" placeholder="prenom@docteur224.com" value={saisie.email}
          aide="Doit être différente des adresses des comptes membres : un compte ne peut pas être à la fois patient et administrateur."
          onChange={(e) => maj({ email: e.target.value })}
        />
        <div className="vt-champ-action">
          <MotDePasse
            libelle="Mot de passe provisoire" value={saisie.motDePasse}
            aide="Communiquez-le à la personne : elle pourra le changer une fois connectée. Huit caractères au minimum."
            onChange={(e) => maj({ motDePasse: e.target.value })}
          />
          <Bouton onClick={() => maj({ motDePasse: motDePasseProvisoire() })}>Générer</Bouton>
        </div>
        <Liste
          libelle="Rôle" value={role} onChange={(e) => setRole(e.target.value as CleRole)}
          aide={`${ROLES.find((r) => r.cle === role)!.detail}. Les permissions se règlent ensuite une par une depuis la liste.`}
        >
          {ROLES.map((r) => <option key={r.cle} value={r.cle}>{r.libelle}</option>)}
        </Liste>
      </div>
    </Fenetre>
  );
}

function FenetrePermissions({ admin, onFermer, onEnregistrer }: {
  admin: AdminEquipe;
  onFermer: () => void;
  /** Rend le message d'échec, ou rien. La réussite ferme la fenêtre. */
  onEnregistrer: (permissions: string[]) => Promise<string | void>;
}) {
  const [brouillon, setBrouillon] = useState<string[]>(admin.permissions);
  const [confirmation, setConfirmation] = useState(false);
  const role = libelleRole(brouillon);
  const titres = (cles: string[], sauf: string[]) =>
    CATALOGUE_PERMISSIONS.filter((p) => cles.includes(p.cle) && !sauf.includes(p.cle)).map((p) => p.titre).join(", ");
  const ajoutees = titres(brouillon, admin.permissions);
  const retirees = titres(admin.permissions, brouillon);

  return (
    <Fenetre
      format="tiroir" titre={`Permissions de ${admin.nom}`} sousTitre={`Rôle : ${role}`} onFermer={onFermer}
      modifiee={!!(ajoutees || retirees)}
      pied={
        <>
          <BoutonFermer />
          <Bouton niveau="principal" disabled={!ajoutees && !retirees} onClick={() => setConfirmation(true)}>Enregistrer</Bouton>
        </>
      }
    >
      {confirmation && (
        <Confirmation
          icone={ShieldCheck} titre={`Modifier les permissions de ${admin.nom} ?`} action="Modifier les permissions"
          onConfirmer={() => onEnregistrer(brouillon)} onFermer={() => setConfirmation(false)}
        >
          {ajoutees && <p><b>Accès ouvert :</b> {ajoutees}</p>}
          {retirees && <p><b>Accès retiré :</b> {retirees}</p>}
        </Confirmation>
      )}
      <div className="vt-pile">
        {/* Les rôles ne sont que des raccourcis : ce qui est enregistré, et ce
            qui commande la base, reste la liste des permissions. */}
        <div>
          <p className="vt-legende" id="roles-admin">Appliquer un rôle</p>
          <div className="vt-rangee" role="group" aria-labelledby="roles-admin">
            {ROLES.map((r) => (
              <Valeur key={r.cle} actif={role === r.libelle} data-infobulle={r.detail} onClick={() => setBrouillon(permissionsDuRole(r.cle))}>
                {r.libelle}
              </Valeur>
            ))}
          </div>
        </div>
        <div>
          <p className="vt-legende">Permissions</p>
          {CATALOGUE_PERMISSIONS.map((p) => (
            <div key={p.cle} className="vt-reglage">
              <div>
                <p className="vt-fort">{p.titre}</p>
                <p className="vt-meta">{p.detail}</p>
              </div>
              <Interrupteur
                libelle={p.titre} actif={brouillon.includes(p.cle)}
                onChange={(v) => setBrouillon((actuel) => (v ? [...new Set([...actuel, p.cle])] : actuel.filter((c) => c !== p.cle)))}
              />
            </div>
          ))}
          <div className="vt-reglage">
            <div>
              <p className="vt-fort">Dossiers médicaux des patients</p>
              <p className="vt-meta">Aucune permission ne les ouvre, à personne.</p>
            </div>
            <Statut ton="danger" icone={Lock}>Verrouillé</Statut>
          </div>
        </div>
      </div>
    </Fenetre>
  );
}
