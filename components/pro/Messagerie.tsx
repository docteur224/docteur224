"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import FilPatient from "@/components/assistant/FilPatient";
import { Attente, Bouton, Carte, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import GardeSaisie from "@/components/vitalis/garde";
import { ArrowLeft, Inbox, Lock, MessageSquare } from "@/components/vitalis/icones";
import { useConversationsMedecin, type ConversationMedecin } from "@/lib/conversations";
import { formatDateIntl } from "@/lib/dates";
import { labelObjet } from "@/lib/messagerie-objets";
import { useContextePro } from "@/lib/pro";

/*
 * Conversations du cabinet avec ses patients, pour les espaces médecin et
 * assistant. L'assistant(e) répond au nom du cabinet, sous la permission
 * « Messagerie patients » : sans elle, la base ne rend aucune conversation.
 */
const FUSEAU = "Africa/Conakry";
const jourDe = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
const quand = (iso: string) => {
  const d = new Date(iso);
  return jourDe(d) === jourDe(new Date())
    ? d.toLocaleTimeString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" })
    : formatDateIntl(d, { timeZone: FUSEAU, day: "numeric", month: "short" });
};

interface Acces { medecinId: string | null; messagerie: boolean }

export default function Messagerie({ chemin, vide }: {
  /** Adresse de la page, à laquelle s'ajoute `?patient=`. */
  chemin: string;
  /** Sous « Aucune conversation ». */
  vide: string;
}) {
  const { medecinId, permissions, role } = useContextePro();
  // Au retour sur l'onglet, le compte se relit et le contexte se vide un
  // instant : sans cette copie, le fil se démonterait avec le message en cours.
  const [acces, setAcces] = useState<Acces | null>(null);
  if (role !== null && (acces?.medecinId !== medecinId || acces.messagerie !== permissions.messagerie)) {
    setAcces({ medecinId, messagerie: permissions.messagerie });
  }
  const attente = <Carte><Attente hauteur={240} /></Carte>;
  if (!acces) return attente;
  if (!acces.messagerie) {
    return (
      <Carte corps={false}>
        <EtatVide icone={Lock} titre="Permission non accordée">
          Le médecin ne vous a pas accordé la permission « Messagerie patients ». Les conversations ne sont pas accessibles.
        </EtatVide>
      </Carte>
    );
  }
  return <Suspense fallback={attente}><Fils medecinId={acces.medecinId} chemin={chemin} vide={vide} /></Suspense>;
}

function Fils({ medecinId, chemin, vide }: { medecinId: string | null; chemin: string; vide: string }) {
  const parametres = useSearchParams();
  const [revision, setRevision] = useState(0);
  const lecture = useConversationsMedecin(revision);
  // Une relecture manquée garde la liste connue, et le fil ouvert avec elle.
  const [connues, setConnues] = useState<ConversationMedecin[] | null>(null);
  if (!lecture.chargement && !lecture.erreur && connues !== lecture.conversations) setConnues(lecture.conversations);
  const conversations = connues ?? [];
  const chargement = lecture.chargement && !connues;
  const erreur = lecture.erreur && !connues;
  const [choisi, setChoisi] = useState<string | null>(() => parametres.get("patient"));
  const [brouillon, setBrouillon] = useState(false);
  /** Conversation demandée alors qu'un message n'est pas parti. */
  const [demande, setDemande] = useState<{ id: string | null } | null>(null);
  const courant = conversations.find((c) => c.patientId === choisi);
  const relire = () => setRevision((r) => r + 1);

  function aller(id: string | null) {
    const avant = choisi;
    setChoisi(id);
    window.history.replaceState(null, "", `${chemin}${id ? `?patient=${id}` : ""}`);
    // Retour à la liste sur téléphone : le focus revient à la ligne quittée.
    if (!id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-fil="${avant}"]`)?.focus());
  }
  const ouvrir = (id: string | null) => {
    if (id === choisi) return;
    if (brouillon) setDemande({ id });
    else aller(id);
  };

  return (
    <div className={`vt-fils${choisi ? " vt-fils-ouvert" : ""}`}>
      <GardeSaisie active={brouillon} titre="Quitter sans envoyer ce message ?" action="Abandonner le message">
        Votre message n’est pas parti : il sera perdu si vous quittez cette page.
      </GardeSaisie>
      <div className="vt-pile vt-fils-liste">
        {lecture.erreur && connues && (
          <Message ton="attente" action={<Bouton onClick={relire}>Réessayer</Bouton>}>La liste n’a pas pu être mise à jour.</Message>
        )}
        <Carte corps={false}>
          {chargement ? (
            [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={60} /></div>)
          ) : erreur ? (
            <EtatErreur titre="Les conversations n’ont pas pu être chargées" reessayer={relire} />
          ) : conversations.length === 0 ? (
            <EtatVide icone={Inbox} titre="Aucune conversation">
              {vide}
            </EtatVide>
          ) : (
            <ul aria-label="Conversations">
              {conversations.map((c) => (
                <li key={c.patientId}>
                  <button
                    type="button" data-fil={c.patientId} aria-current={c.patientId === choisi ? "true" : undefined}
                    className={`vt-ligne vt-ligne-lien${c.patientId === choisi ? " vt-ligne-choisie" : ""}`} onClick={() => ouvrir(c.patientId)}
                  >
                    <span className="vt-ligne-texte vt-fil-resume">
                      <span>
                        <b>{c.patient}</b>
                        {c.nonLus > 0 && (
                          <>
                            <span className="vt-cache">, {c.nonLus} non lu{c.nonLus > 1 ? "s" : ""},</span>
                            <span className="vt-compteur" aria-hidden="true">{c.nonLus}</span>
                          </>
                        )}
                      </span>
                      <span className={`vt-une-ligne${c.nonLus ? " vt-fort" : ""}`}>{c.dernierDeMoi ? "Cabinet : " : ""}{c.dernierMessage}</span>
                      <span className="vt-meta">
                        <span className="vt-une-ligne">{labelObjet(c.objet)}</span>
                        <span>{quand(c.dernierLe)}</span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Carte>
      </div>

      {courant && medecinId ? (
        <FilPatient
          key={courant.patientId} patientId={courant.patientId} medecinId={medecinId} patient={courant.patient}
          objet={labelObjet(courant.objet)} onFermer={() => ouvrir(null)} onActivite={relire}
          onBrouillon={setBrouillon}
        />
      ) : choisi ? (
        <Carte corps={false}>
          {chargement ? <div className="vt-ligne"><Attente hauteur={240} /></div>
            : erreur ? <EtatErreur titre="La conversation n’a pas pu être chargée" reessayer={relire} />
            : (
              <EtatVide
                icone={MessageSquare} titre="Conversation introuvable"
                action={<Bouton icone={ArrowLeft} onClick={() => ouvrir(null)}>Revenir à la liste</Bouton>}
              />
            )}
        </Carte>
      ) : (
        <div className="vt-fils-vide">
          <Carte corps={false}>
            <EtatVide icone={MessageSquare} titre="Aucune conversation ouverte">
              Choisissez une conversation pour la lire et y répondre.
            </EtatVide>
          </Carte>
        </div>
      )}

      {demande && (
        <Confirmation
          destructif titre="Changer de conversation sans envoyer ?" action="Abandonner le message" annuler="Continuer à écrire"
          onFermer={() => setDemande(null)} onConfirmer={() => aller(demande.id)}
        >
          Votre message à {courant?.patient ?? "ce patient"} n’est pas parti : il sera perdu.
        </Confirmation>
      )}
    </div>
  );
}
