"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import FenetreMotDePasse from "@/components/admin/FenetreMotDePasse";
import CouleursConsole from "@/components/admin/compte/CouleursConsole";
import CouleursSitePublic from "@/components/admin/compte/CouleursSitePublic";
import DeuxFacteurs from "@/components/admin/compte/DeuxFacteurs";
import { Adresse, Attente, Avatar, Bouton, Carte, EnTetePage, Message, Statut } from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Ban } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useDroitsAdmin } from "@/lib/admin";
import { basculerSuspension, droitsDuCompte, fermerMonCompte, MESSAGE_SANS_ABONNEMENT } from "@/lib/compte";
import { formatDateIntl } from "@/lib/dates";
import { changerMotDePasse, useProfilConnecte } from "@/lib/patient";
import { aPermission, PERMISSIONS } from "@/lib/permissions-admin";

/*
 * Mon compte, côté console. Aucune permission requise : tout administrateur
 * gère SON compte, quelles que soient les sections qui lui sont ouvertes.
 *
 * Les actions refusées par la base sont expliquées, jamais proposées pour
 * échouer ensuite : un super-administrateur lit pourquoi il ne peut ni
 * suspendre ni fermer son compte.
 */

const MOT_DE_CONFIRMATION = "FERMER";

export default function MonCompteAdmin() {
  const { profil, chargement } = useProfilConnecte();
  const { droits, chargement: droitsEnAttente } = useDroitsAdmin();
  const [motDePasse, setMotDePasse] = useState(false);
  const suspendu = profil?.statut === "suspendu";
  const acces = droitsDuCompte(profil?.role, droits, PERMISSIONS.length);
  const nom = `${profil?.prenom ?? ""} ${profil?.nom ?? ""}`.trim() || profil?.email || "";

  return (
    <AdminShell>
      <EnTetePage titre="Mon compte" description="Identité, sécurité, couleurs et fermeture du compte" />

      <Carte>
        {chargement || !profil ? <Attente hauteur={48} /> : (
          <div className="vt-identite">
            <Avatar nom={nom} />
            <div className="vt-ligne-texte">
              <p className="vt-fort">{nom}</p>
              <p className="vt-meta vt-coupe">Administrateur · <Adresse>{profil.email || profil.telephone || "—"}</Adresse></p>
              {profil.creeLe && (
                <p className="vt-meta">
                  Membre depuis le {formatDateIntl(profil.creeLe, { day: "numeric", month: "long", year: "numeric" })}
                </p>
              )}
            </div>
            {suspendu ? <Statut ton="attente">Suspendu</Statut> : <Statut ton="succes">Actif</Statut>}
          </div>
        )}
      </Carte>

      <Carte titre="Sécurité">
        <div className="vt-reglage">
          <div>
            <p className="vt-fort">Mot de passe</p>
            <p className="vt-meta">Changez le mot de passe de connexion à votre compte.</p>
          </div>
          <Bouton aria-label="Modifier le mot de passe" onClick={() => setMotDePasse(true)}>Modifier</Bouton>
        </div>
        <DeuxFacteurs />
      </Carte>

      <CouleursConsole />
      {/* Habillage de campagne du SITE PUBLIC : il touche les pages publiques,
          pour tout le monde. Réservé à la permission Paramètres. */}
      {aPermission(droits, "parametres") && <CouleursSitePublic />}

      <Carte titre="Abonnement"><p>{MESSAGE_SANS_ABONNEMENT}</p></Carte>

      {/* Les droits d'abord : sans eux, on proposerait un instant au compte
          principal de se fermer. */}
      {droitsEnAttente || chargement ? (
        <Carte titre="Suspendre ou fermer mon compte"><Attente hauteur={48} /></Carte>
      ) : acces.motifBlocage ? (
        <Carte titre="Suspendre ou fermer mon compte"><p>{acces.motifBlocage}</p></Carte>
      ) : (
        <ZoneSensible suspendu={suspendu} />
      )}

      {motDePasse && (
        <FenetreMotDePasse
          changer={changerMotDePasse} onFermer={() => setMotDePasse(false)}
          onFait={() => {
            setMotDePasse(false);
            notifier("Mot de passe modifié.");
          }}
        />
      )}
    </AdminShell>
  );
}

function ZoneSensible({ suspendu }: { suspendu: boolean }) {
  const [fenetre, setFenetre] = useState<"suspendre" | "fermer" | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function basculer() {
    const { erreur } = await basculerSuspension(!suspendu);
    if (erreur) return erreur;
    // Rechargement complet : le statut commande toute la console, et le cache
    // du profil vit au niveau du module.
    window.location.reload();
  }

  async function reactiver() {
    setEnCours(true);
    const erreur = await basculer();
    setEnCours(false);
    if (erreur) notifier(erreur, "erreur");
  }

  return (
    <Carte titre="Zone sensible">
      <div className="vt-reglage">
        <div>
          <p className="vt-fort">{suspendu ? "Réactiver mon compte" : "Suspendre mon compte"}</p>
          <p className="vt-meta">
            {suspendu
              ? "Vous pouvez de nouveau utiliser la plateforme."
              : "Mise en pause réversible : rien n’est effacé. Vos droits d’administration s’arrêtent tant que le compte est en pause."}
          </p>
        </div>
        <Bouton enCours={enCours} onClick={() => (suspendu ? void reactiver() : setFenetre("suspendre"))}>
          {suspendu ? "Réactiver mon compte" : "Suspendre mon compte"}
        </Bouton>
      </div>
      <div className="vt-reglage">
        <div>
          <p className="vt-fort">Fermer définitivement mon compte</p>
          <p className="vt-meta">Votre compte est anonymisé et la connexion devient impossible.</p>
        </div>
        <Bouton niveau="destructif" onClick={() => setFenetre("fermer")}>Fermer mon compte</Bouton>
      </div>

      {fenetre === "suspendre" && (
        <Confirmation
          destructif icone={Ban} titre="Suspendre mon compte ?" action="Suspendre mon compte"
          onConfirmer={basculer} onFermer={() => setFenetre(null)}
        >
          Vos droits d’administration s’arrêtent aussitôt. Rien n’est effacé, et vous pourrez réactiver votre compte à
          tout moment.
        </Confirmation>
      )}
      {fenetre === "fermer" && <FenetreFermeture onFermer={() => setFenetre(null)} />}
    </Carte>
  );
}

function FenetreFermeture({ onFermer }: { onFermer: () => void }) {
  const [saisie, setSaisie] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const confirme = saisie.trim().toUpperCase() === MOT_DE_CONFIRMATION;

  async function fermer() {
    if (!confirme || enCours) return;
    setErreur(null);
    setEnCours(true);
    const res = await fermerMonCompte();
    if (res.erreur) {
      setEnCours(false);
      return setErreur(res.erreur);
    }
    // Rechargement complet plutôt qu'une navigation : la session est close et
    // tous les caches de module doivent repartir à zéro.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- rechargement voulu, router.push garderait les caches
    window.location.assign("/");
  }

  return (
    <Fenetre
      titre="Fermer définitivement mon compte ?" onFermer={onFermer} bloquee={enCours} onEnvoyer={() => void fermer()}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="destructif" enCours={enCours} disabled={!confirme}>Fermer définitivement</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Message ton="danger" titre="Cette action est définitive">
          <ul className="vt-puces">
            <li>Vous perdez immédiatement l’accès à la console d’administration.</li>
            <li>Les décisions que vous avez prises restent au journal d’audit, à votre nom.</li>
          </ul>
        </Message>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <Champ
          libelle={`Tapez « ${MOT_DE_CONFIRMATION} » pour confirmer`} placeholder={MOT_DE_CONFIRMATION} autoComplete="off"
          value={saisie} onChange={(e) => setSaisie(e.target.value)}
        />
      </div>
    </Fenetre>
  );
}
