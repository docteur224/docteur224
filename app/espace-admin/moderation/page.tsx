"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import IndicateursAvis from "@/components/admin/IndicateursAvis";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Bouton, BoutonIcone, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination, Statut,
} from "@/components/vitalis/base";
import { Onglets, ZoneTexte } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Menu } from "@/components/vitalis/flottants";
import { Check, CircleCheck, Ellipsis, EyeOff, Flag, Star, Trash2, TriangleAlert } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  avertirSignalement, classerSignalement, modererAvis, useAvisAModerer, useSignalements, type AvisAModerer, type Signalement,
} from "@/lib/admin";
import { LONGUEUR_AVERTISSEMENT, MESSAGE_AVERTISSEMENT } from "@/lib/annonces";
import { formatDateIntl } from "@/lib/dates";

/*
 * Modération : signalements et avis à traiter. Chaque décision retire l'élément
 * de la file et s'inscrit au journal d'audit.
 *
 * Deux métiers, deux onglets : la file est l'action du quotidien, les
 * indicateurs servent à piloter et à récompenser.
 */

type Decision =
  | { type: "avertir"; signalement: Signalement }
  | { type: "masquer" | "supprimer"; avis: AvisAModerer };

const CIBLES: Record<string, string> = { avis: "Avis", medecin: "Médecin", etablissement: "Établissement", compte: "Compte" };

export default function ModerationAdmin() {
  const signalements = useSignalements();
  const file = useAvisAModerer();
  const [vue, setVue] = useState<"file" | "indicateurs">("file");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [avertissement, setAvertissement] = useState(MESSAGE_AVERTISSEMENT);
  const [enCours, setEnCours] = useState(false);

  const nombre = signalements.signalements.length + file.avis.length;
  const fermer = () => setDecision(null);

  /** Rend le message d'échec, ou annonce le résultat. Un avis signalé figure
      dans les deux listes : elles se relisent ensemble. */
  async function trancher(operation: Promise<{ erreur?: string }>, succes: string) {
    const { erreur } = await operation;
    signalements.recharger();
    file.recharger();
    if (erreur) return erreur;
    notifier(succes);
  }

  /** Décision sans confirmation : l'échec s'affiche en notification. */
  async function trancherAussitot(operation: () => Promise<{ erreur?: string }>, succes: string) {
    if (enCours) return;
    setEnCours(true);
    const erreur = await trancher(operation(), succes);
    if (erreur) notifier(erreur, "erreur");
    setEnCours(false);
  }

  return (
    <AdminShell permission="moderation">
      <EnTetePage titre="Modération" description="Traiter ce qui est signalé et suivre la qualité perçue des médecins" />
      <Onglets
        libelle="Vues de la modération" idPanneau="panneau-moderation" valeur={vue} onChange={setVue}
        onglets={[
          { cle: "file", libelle: "File de modération", nombre: nombre || undefined },
          { cle: "indicateurs", libelle: "Indicateurs et classements" },
        ]}
      />
      <div id="panneau-moderation" role="tabpanel" aria-label="Contenu de l’onglet">
        {vue === "indicateurs" ? <IndicateursAvis /> : (
          <div className="vt-pile">
            <Message>
              Un signalement confirmé peut entraîner un avertissement ou une suspension du compte concerné. La suspension se
              fait depuis la page Utilisateurs.
            </Message>
            <Signalements
              {...signalements} enCours={enCours}
              onClasser={(s) => trancherAussitot(() => classerSignalement(s), "Signalement classé.")}
              onAvertir={(signalement) => { setAvertissement(MESSAGE_AVERTISSEMENT); setDecision({ type: "avertir", signalement }); }}
            />
            <Avis
              {...file} enCours={enCours}
              onConserver={(a) => trancherAussitot(() => modererAvis(a, "conservé"), "Avis conservé.")}
              onDecider={(type, avis) => setDecision({ type, avis })}
            />
          </div>
        )}
      </div>

      {decision?.type === "avertir" && (
        <Confirmation
          icone={TriangleAlert} titre="Avertir la personne concernée ?" action="Envoyer l’avertissement" onFermer={fermer}
          onConfirmer={async () => {
            if (!avertissement.trim()) return "Écrivez le message à envoyer.";
            return trancher(avertirSignalement(decision.signalement, avertissement.trim()), "Avertissement envoyé, signalement classé.");
          }}
        >
          <div className="vt-pile">
            <p className="vt-fort">{decision.signalement.titre}</p>
            <p>
              La personne signalée reçoit ce message en notification et par e-mail, sans le motif ni le nom de la personne qui
              l’a signalée. Le signalement quitte la file.
            </p>
            <ZoneTexte
              libelle="Message envoyé" rows={5} required maxLength={LONGUEUR_AVERTISSEMENT}
              value={avertissement} onChange={(e) => setAvertissement(e.target.value)}
            />
          </div>
        </Confirmation>
      )}
      {decision?.type === "masquer" && (
        <Confirmation
          icone={EyeOff} titre={`Masquer cet avis sur ${decision.avis.medecin} ?`} action="Masquer l’avis" onFermer={fermer}
          onConfirmer={() => trancher(modererAvis(decision.avis, "masqué"), "Avis masqué.")}
        >
          Il disparaît de la fiche du médecin et de sa note. La console ne permet pas de le publier à nouveau.
        </Confirmation>
      )}
      {decision?.type === "supprimer" && (
        <Confirmation
          destructif titre={`Supprimer cet avis sur ${decision.avis.medecin} ?`} action="Supprimer l’avis" onFermer={fermer}
          onConfirmer={() => trancher(modererAvis(decision.avis, "supprimé"), "Avis supprimé.")}
        >
          L’avis est effacé définitivement. Pour le retirer de la fiche en gardant sa trace, masquez-le.
        </Confirmation>
      )}
    </AdminShell>
  );
}

function LignesEnAttente() {
  return [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente largeur="60%" /></div>);
}

function Signalements({ signalements, chargement, erreur, recharger, enCours, onClasser, onAvertir }: ReturnType<typeof useSignalements> & {
  enCours: boolean;
  onClasser: (s: Signalement) => void;
  onAvertir: (s: Signalement) => void;
}) {
  const { tranche, setPage, ...pagination } = usePagination(signalements, 10);
  const vide = signalements.length === 0;
  return (
    <Carte
      titre="Signalements" corps={false}
      description="« Classer » referme un signalement après examen. Chaque décision est inscrite au journal d’audit."
      action={!vide && <Statut ton="attente">{signalements.length} à traiter</Statut>}
    >
      {chargement ? <LignesEnAttente /> : erreur && vide ? (
        <EtatErreur titre="Les signalements n’ont pas pu être lus" reessayer={recharger} />
      ) : vide ? (
        <EtatVide icone={CircleCheck} titre="Tous les signalements sont traités">Les nouveaux s’afficheront ici.</EtatVide>
      ) : tranche.map((s) => (
        <div key={s.id} className="vt-ligne vt-file">
          <Flag />
          <div className="vt-ligne-texte">
            <p className="vt-fort">{s.titre}</p>
            <p className="vt-meta">
              {CIBLES[s.cible] ?? s.cible}, signalé le {formatDateIntl(s.creeLe, { day: "numeric", month: "long", year: "numeric" })}
            </p>
          </div>
          <div className="vt-ligne-suite">
            <Bouton petit disabled={enCours} onClick={() => onClasser(s)}>Classer</Bouton>
            <Bouton petit niveau="tertiaire" disabled={enCours} onClick={() => onAvertir(s)}>Avertir</Bouton>
          </div>
        </div>
      ))}
      <PiedPagination {...pagination} onPage={setPage} libelle="signalements" />
    </Carte>
  );
}

function Avis({ avis, chargement, erreur, recharger, enCours, onConserver, onDecider }: ReturnType<typeof useAvisAModerer> & {
  enCours: boolean;
  onConserver: (a: AvisAModerer) => void;
  onDecider: (type: "masquer" | "supprimer", a: AvisAModerer) => void;
}) {
  const { tranche, setPage, ...pagination } = usePagination(avis, 10);
  const vide = avis.length === 0;
  return (
    <Carte titre="Avis à modérer" corps={false} action={!vide && <Statut ton="attente">{avis.length} à traiter</Statut>}>
      {chargement ? <LignesEnAttente /> : erreur && vide ? (
        <EtatErreur titre="Les avis n’ont pas pu être lus" reessayer={recharger} />
      ) : vide ? (
        <EtatVide icone={CircleCheck} titre="Tous les avis sont modérés">Un avis signalé s’affichera ici.</EtatVide>
      ) : tranche.map((a) => (
        <article key={a.id} className="vt-ligne vt-file">
          <Star />
          <div className="vt-ligne-texte">
            <p className="vt-fort">{a.note} sur 5, {a.medecin}</p>
            <p>{a.extrait}</p>
            <p><Statut ton="attente" icone={a.etiquette === "Signalé" ? Flag : TriangleAlert}>{a.etiquette}</Statut></p>
          </div>
          <div className="vt-ligne-suite">
            <Bouton petit icone={Check} disabled={enCours} onClick={() => onConserver(a)}>Conserver</Bouton>
            <Bouton petit icone={EyeOff} disabled={enCours} onClick={() => onDecider("masquer", a)}>Masquer</Bouton>
            <Menu
              libelle={`Actions sur l’avis concernant ${a.medecin}`}
              entrees={[{ libelle: "Supprimer", icone: Trash2, danger: true, desactive: enCours, action: () => onDecider("supprimer", a) }]}
              declencheur={(props) => (
                <BoutonIcone petit libelle={`Autres actions pour l’avis concernant ${a.medecin}`} icone={Ellipsis} {...props} />
              )}
            />
          </div>
        </article>
      ))}
      <PiedPagination {...pagination} onPage={setPage} libelle="avis" />
    </Carte>
  );
}
