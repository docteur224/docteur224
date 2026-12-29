"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import AssistantShell from "@/components/assistant/AssistantShell";
import FilPatient from "@/components/assistant/FilPatient";
import { Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide } from "@/components/vitalis/base";
import { ArrowLeft, Inbox, Lock, MessageSquare } from "@/components/vitalis/icones";
import { useConversationsMedecin } from "@/lib/conversations";
import { formatDateIntl } from "@/lib/dates";
import { labelObjet } from "@/lib/messagerie-objets";
import { useContextePro } from "@/lib/pro";

/*
 * Conversations du médecin avec ses patients. L'assistant(e) répond au nom du
 * cabinet, sous la permission « Messagerie patients » : sans elle, la base ne
 * rend aucune conversation.
 */
const FUSEAU = "Africa/Conakry";
const jourDe = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
const quand = (iso: string) => {
  const d = new Date(iso);
  return jourDe(d) === jourDe(new Date())
    ? d.toLocaleTimeString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" })
    : formatDateIntl(d, { timeZone: FUSEAU, day: "numeric", month: "short" });
};

export default function MessagesAssistant() {
  const { permissions, role } = useContextePro();
  return (
    <AssistantShell>
      <EnTetePage titre="Messages" description="Conversations de votre médecin avec ses patients" />
      {role === null ? (
        <Carte><Attente hauteur={240} /></Carte>
      ) : permissions.messagerie ? (
        <Suspense fallback={<Carte><Attente hauteur={240} /></Carte>}><Messagerie /></Suspense>
      ) : (
        <Carte corps={false}>
          <EtatVide icone={Lock} titre="Permission non accordée">
            Le médecin ne vous a pas accordé la permission « Messagerie patients ». Les conversations ne sont pas accessibles.
          </EtatVide>
        </Carte>
      )}
    </AssistantShell>
  );
}

function Messagerie() {
  const parametres = useSearchParams();
  const { medecinId } = useContextePro();
  const [revision, setRevision] = useState(0);
  const { conversations, chargement, erreur } = useConversationsMedecin(revision);
  const [choisi, setChoisi] = useState<string | null>(() => parametres.get("patient"));
  const courant = conversations.find((c) => c.patientId === choisi);
  const relire = () => setRevision((r) => r + 1);

  function ouvrir(id: string | null) {
    const avant = choisi;
    setChoisi(id);
    window.history.replaceState(null, "", `/espace-assistant/messages${id ? `?patient=${id}` : ""}`);
    // Retour à la liste sur téléphone : le focus revient à la ligne quittée.
    if (!id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-fil="${avant}"]`)?.focus());
  }

  return (
    <div className={`vt-fils${choisi ? " vt-fils-ouvert" : ""}`}>
      <div className="vt-pile vt-fils-liste">
        <Carte corps={false}>
          {chargement ? (
            [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={60} /></div>)
          ) : erreur ? (
            <EtatErreur titre="Les conversations n’ont pas pu être chargées" reessayer={relire} />
          ) : conversations.length === 0 ? (
            <EtatVide icone={Inbox} titre="Aucune conversation">
              Quand un patient écrira au médecin, la conversation apparaîtra ici.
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
    </div>
  );
}
