"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import CommunesCouvertes from "@/components/admin/CommunesCouvertes";
import { useDeconnexion } from "@/components/vitalis/coquille";
import { viderCompteurs } from "@/lib/compteurs-admin";
import { CarteListe } from "@/components/admin/Referentiels";
import SpecialitesProposees from "@/components/admin/SpecialitesProposees";
import { Attente, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, Message } from "@/components/vitalis/base";
import { Champ, Interrupteur, ZoneTexte } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { ExternalLink, LogOut, Save, TriangleAlert } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useReglagesPlateforme } from "@/lib/admin";

/*
 * Paramètres de la plateforme : référentiels (spécialités, villes, assurances,
 * communes) et réglages généraux. Chaque bascule est tracée au journal d'audit.
 */

const REGLAGES = [
  { cle: "inscriptionsOuvertes", nom: "Inscriptions médecins ouvertes", detail: "Autoriser de nouvelles demandes." },
  { cle: "paiementEnLigne", nom: "Paiement en ligne activé", detail: "Orange Money, MTN MoMo." },
  { cle: "modeMaintenance", nom: "Mode maintenance", detail: "Rend la plateforme inaccessible aux patients." },
  { cle: "mfaAdminObligatoire", nom: "2FA administrateurs obligatoire", detail: "Exige un code d’application à la connexion des administrateurs." },
] as const;
type Cle = (typeof REGLAGES)[number]["cle"];

/** Réglages dont l'activation touche tout le monde : elle se confirme. */
const A_CONFIRMER: Partial<Record<Cle, { titre: string; texte: string; action: string }>> = {
  modeMaintenance: {
    titre: "Fermer la plateforme aux patients ?", action: "Activer la maintenance",
    texte: "Les patients voient la page de maintenance à la place du site, jusqu’à ce que vous la désactiviez.",
  },
  mfaAdminObligatoire: {
    titre: "Exiger la 2FA des administrateurs ?", action: "Exiger la 2FA",
    texte: "Chaque administrateur devra saisir un code d’application pour se connecter.",
  },
};

/** Convertit un ISO stocké (timestamptz) vers la valeur d'un <input datetime-local>. */
function versInputLocal(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Message et compte à rebours, visibles quand la maintenance est active. */
function EditeurMaintenance({ messageInitial, jusquaInitial, onEnregistrer }: {
  messageInitial: string;
  jusquaInitial: string;
  onEnregistrer: (message: string, jusqua: string) => Promise<string | null>;
}) {
  const [message, setMessage] = useState(messageInitial);
  const [jusqua, setJusqua] = useState(versInputLocal(jusquaInitial));
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function enregistrer() {
    setEnCours(true);
    setErreur(null);
    // La saisie locale est convertie en ISO ; vide : pas de compte à rebours.
    const echec = await onEnregistrer(message, jusqua ? new Date(jusqua).toISOString() : "");
    setEnCours(false);
    if (echec) setErreur(echec);
    else notifier("Message de maintenance enregistré.");
  }

  return (
    <div className="vt-encadre">
      <Message ton="attente">La plateforme est fermée aux patients. Personnalisez ce qu’ils voient sur la page de maintenance.</Message>
      <ZoneTexte
        libelle="Message affiché aux patients" rows={3} value={message} onChange={(e) => setMessage(e.target.value)}
        placeholder="Ex. : Nous améliorons la plateforme. Retour prévu à 14 h, merci de votre patience."
      />
      <div className="vt-champ-action vt-champ-etroit">
        <Champ libelle="Fin de la maintenance (facultatif)" aide="Affiche un compte à rebours." type="datetime-local" value={jusqua} onChange={(e) => setJusqua(e.target.value)} />
        {jusqua && <Bouton niveau="tertiaire" onClick={() => setJusqua("")}>Effacer</Bouton>}
      </div>
      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      <div className="vt-rangee">
        <Bouton niveau="principal" icone={Save} enCours={enCours} onClick={() => void enregistrer()}>Enregistrer le message</Bouton>
        <BoutonLien href="/maintenance" target="_blank" icone={ExternalLink}>Voir la page</BoutonLien>
      </div>
    </div>
  );
}

function Reglages() {
  const { reglages, basculer, enregistrerMaintenance, chargement, erreur, recharger } = useReglagesPlateforme();
  const [enCours, setEnCours] = useState<Cle | null>(null);
  const [aConfirmer, setAConfirmer] = useState<Cle | null>(null);

  async function changer(cle: Cle, valeur: boolean) {
    setEnCours(cle);
    const echec = await basculer(cle, valeur);
    setEnCours(null);
    return echec ?? undefined;
  }
  const demander = async (cle: Cle, valeur: boolean) => {
    if (valeur && A_CONFIRMER[cle]) return setAConfirmer(cle);
    const echec = await changer(cle, valeur);
    if (echec) notifier(echec, "erreur");
  };
  const question = aConfirmer && A_CONFIRMER[aConfirmer];

  if (erreur) return <Carte corps={false}><EtatErreur titre="Les réglages n’ont pas pu être lus" reessayer={recharger} /></Carte>;
  return (
    <Carte titre="Réglages" description="Chaque bascule est tracée dans le journal d’audit.">
      {REGLAGES.map(({ cle, nom, detail }) => (
        <div key={cle} className="vt-reglage-bloc">
          <div className="vt-reglage">
            <div>
              <p className="vt-fort">{nom}</p>
              <p className="vt-meta">{detail}</p>
            </div>
            {chargement
              ? <Attente largeur={44} hauteur={24} />
              : <Interrupteur libelle={nom} actif={reglages[cle]} disabled={enCours !== null} onChange={(v) => void demander(cle, v)} />}
          </div>
          {cle === "modeMaintenance" && reglages.modeMaintenance && (
            <EditeurMaintenance
              key={`${reglages.maintenanceMessage}-${reglages.maintenanceJusqua}`}
              messageInitial={reglages.maintenanceMessage} jusquaInitial={reglages.maintenanceJusqua}
              onEnregistrer={enregistrerMaintenance}
            />
          )}
        </div>
      ))}
      <div className="vt-reglage-bloc">
        <div className="vt-reglage">
          <div>
            <p className="vt-fort">Langue par défaut</p>
            <p className="vt-meta">Le choix d’une autre langue viendra dans une phase ultérieure.</p>
          </div>
          <span>Français</span>
        </div>
      </div>
      {aConfirmer && question && (
        <Confirmation
          icone={TriangleAlert} titre={question.titre} action={question.action}
          onConfirmer={() => changer(aConfirmer, true)} onFermer={() => setAConfirmer(null)}
        >
          {question.texte}
        </Confirmation>
      )}
    </Carte>
  );
}

export default function ParametresAdmin() {
  const deconnecter = useDeconnexion(viderCompteurs);
  return (
    <AdminShell permission="parametres">
      <EnTetePage titre="Paramètres" description="Contenu et réglages généraux de la plateforme." />
      <div className="vt-pile">
        <SpecialitesProposees />
        <div className="vt-duo">
          <CarteListe cle="villes" titre="Villes couvertes" objet="ville" />
          <CarteListe cle="assurances" titre="Assurances référencées" objet="assurance" />
        </div>
        <CommunesCouvertes />
        <Reglages />
        <div className="vt-rangee"><Bouton icone={LogOut} onClick={deconnecter}>Se déconnecter</Bouton></div>
      </div>
    </AdminShell>
  );
}
