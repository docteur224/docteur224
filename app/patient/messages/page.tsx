"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import FilConversation from "@/components/messages/FilConversation";
import { lisible, OptionsProches } from "@/components/patient/communs";
import PatientShell from "@/components/patient/PatientShell";
import {
  Attente, Avatar, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message,
} from "@/components/vitalis/base";
import { Liste, Recherche } from "@/components/vitalis/champs";
import { ArrowLeft, Inbox, MessageSquare, Plus, Search } from "@/components/vitalis/icones";
import { useConversationsPatient } from "@/lib/conversations";
import { formatDateIntl } from "@/lib/dates";
import { useMesMedecins, useTousMedecins } from "@/lib/documents";
import { labelObjet, OBJETS, type ObjetConversation } from "@/lib/messagerie-objets";
import { useProches, useProfilConnecte } from "@/lib/patient";

/*
 * Les conversations du patient avec ses médecins. Il peut écrire à tout médecin
 * validé de l'annuaire (migration 0076) ; ceux qu'il a consultés viennent en
 * tête. `?medecin=<id>` ouvre un fil : c'est le lien des notifications.
 */
const FUSEAU = "Africa/Conakry";
const jourDe = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
const quand = (iso: string) => {
  const d = new Date(iso);
  return jourDe(d) === jourDe(new Date())
    ? d.toLocaleTimeString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" })
    : formatDateIntl(d, { timeZone: FUSEAU, day: "numeric", month: "short" });
};
const sansNomDeCivilite = (nom: string) => nom.replace(/^(Dr|Pr) /, "");

export default function MesMessages() {
  return (
    <PatientShell>
      <EnTetePage titre="Messages" description="Vos échanges avec les médecins de Docteur 224" />
      <Suspense fallback={<Carte><Attente hauteur={240} /></Carte>}><Messagerie /></Suspense>
    </PatientShell>
  );
}

function ChoixObjet({ objet, onChange }: { objet: ObjetConversation | ""; onChange: (objet: ObjetConversation | "") => void }) {
  return (
    <Liste libelle="Objet de votre message" value={objet} onChange={(e) => onChange(e.target.value as ObjetConversation | "")}>
      <option value="">Choisir un objet…</option>
      {OBJETS.map((o) => <option key={o.slug} value={o.slug}>{o.label}</option>)}
    </Liste>
  );
}

function Messagerie() {
  const { profil } = useProfilConnecte();
  const [revision, setRevision] = useState(0);
  const { conversations, chargement, erreur } = useConversationsPatient(revision);
  const consultes = useMesMedecins();
  const annuaire = useTousMedecins();
  const { proches } = useProches();
  // L'adresse fait foi : une notification ouverte depuis cette page y mène aussi.
  const choisi = useSearchParams().get("medecin");
  const [nouvelle, setNouvelle] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [pour, setPour] = useState("");
  const [objet, setObjet] = useState<ObjetConversation | "">("");
  const relire = () => setRevision((r) => r + 1);

  const conversation = conversations.find((c) => c.medecinId === choisi);
  const medecin = [...consultes.medecins, ...annuaire.medecins].find((m) => m.id === choisi);
  const courant = conversation ? { nom: conversation.medecin, specialite: conversation.specialite } : medecin;
  const enCours = chargement || consultes.chargement || annuaire.chargement;

  // Les médecins consultés d'abord, puis l'annuaire par ordre alphabétique ; ceux
  // qui ont déjà un fil sont dans la liste des conversations.
  const avecFil = new Set(conversations.map((c) => c.medecinId));
  const dejaVus = new Set(consultes.medecins.map((m) => m.id));
  const joignables = [
    ...consultes.medecins,
    ...annuaire.medecins.filter((m) => !dejaVus.has(m.id)).sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
  ].filter((m) => !avecFil.has(m.id));
  const q = recherche.trim().toLowerCase();
  const trouves = joignables.filter((m) => !q || m.nom.toLowerCase().includes(q) || (m.specialite ?? "").toLowerCase().includes(q));

  function ouvrir(id: string | null) {
    const avant = choisi;
    setNouvelle(false);
    setPour("");
    // L'objet ne sert qu'à ouvrir une conversation.
    if (!id || avecFil.has(id)) setObjet("");
    window.history.replaceState(null, "", `/patient/messages${id ? `?medecin=${id}` : ""}`);
    // Retour à la liste sur téléphone : le focus revient à la ligne quittée.
    if (!id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-fil="${avant}"]`)?.focus());
  }

  return (
    <div className={`vt-fils${choisi || nouvelle ? " vt-fils-ouvert" : ""}`}>
      <div className="vt-pile vt-fils-liste">
        {(enCours || joignables.length > 0 || annuaire.erreur) && (
          <Bouton
            niveau="principal" icone={Plus}
            onClick={() => {
              ouvrir(null);
              setRecherche("");
              setNouvelle(true);
            }}
          >
            Nouvelle conversation
          </Bouton>
        )}
        <Carte corps={false}>
          {chargement ? (
            [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={60} /></div>)
          ) : erreur ? (
            <EtatErreur titre="Vos conversations n’ont pas pu être chargées" reessayer={relire} />
          ) : conversations.length === 0 ? (
            <EtatVide icone={Inbox} titre="Aucune conversation">
              Écrivez à un médecin avec « Nouvelle conversation » : vos échanges apparaîtront ici.
            </EtatVide>
          ) : (
            <ul aria-label="Conversations">
              {conversations.map((c) => (
                <li key={c.medecinId}>
                  <button
                    type="button" data-fil={c.medecinId} aria-current={c.medecinId === choisi ? "true" : undefined}
                    className={`vt-ligne vt-ligne-lien${c.medecinId === choisi ? " vt-ligne-choisie" : ""}`}
                    onClick={() => ouvrir(c.medecinId)}
                  >
                    <span className="vt-ligne-texte vt-fil-resume">
                      <span>
                        <b>{c.medecin}</b>
                        {c.nonLus > 0 && (
                          <>
                            <span className="vt-cache">, {c.nonLus} non lu{c.nonLus > 1 ? "s" : ""},</span>
                            <span className="vt-compteur" aria-hidden="true">{c.nonLus}</span>
                          </>
                        )}
                      </span>
                      <span className={`vt-une-ligne${c.nonLus ? " vt-fort" : ""}`}>{c.dernierDeMoi ? "Vous : " : ""}{c.dernierMessage}</span>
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

      {nouvelle ? (
        <Carte
          titre="Nouvelle conversation"
          action={<Bouton icone={ArrowLeft} onClick={() => ouvrir(null)}>Revenir à la liste</Bouton>}
        >
          <div className="vt-pile vt-nouvelle">
            <ChoixObjet objet={objet} onChange={setObjet} />
            <Recherche libelle="Nom ou spécialité" valeur={recherche} onChange={setRecherche} />
            {annuaire.erreur && (
              <Message ton="attente" action={<Bouton onClick={annuaire.recharger}>Réessayer</Bouton>}>
                L’annuaire des médecins n’a pas pu être chargé.
              </Message>
            )}
            {trouves.length > 0 ? (
              <ul className="vt-suggestions vt-suggestions-hautes" aria-label="Médecins">
                {trouves.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="vt-ligne vt-ligne-lien" onClick={() => ouvrir(m.id)}>
                      <Avatar nom={sansNomDeCivilite(m.nom)} />
                      <span className="vt-ligne-texte">
                        <span className="vt-fort vt-bloc">{m.nom}</span>
                        <span className="vt-meta vt-bloc">{m.specialite}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : enCours ? <Attente hauteur={160} />
              : !annuaire.erreur && <EtatVide icone={Search} titre="Aucun médecin trouvé">Essayez un autre nom ou une autre spécialité.</EtatVide>}
          </div>
        </Carte>
      ) : choisi && courant && profil ? (
        <FilConversation
          key={choisi} cote="patient" patientId={profil.id} medecinId={choisi} interlocuteur={courant.nom} traduire={lisible}
          procheId={pour || null} prochesNoms={Object.fromEntries(proches.map((x) => [x.id, `${x.prenom} ${x.nom}`]))}
          objet={objet || undefined}
          vide={`Écrivez à ${courant.nom} ci-dessous. Une notification préviendra le cabinet.`}
          sousTitre={
            <p className="vt-meta">
              {[courant.specialite, labelObjet(objet || conversation?.objet)].filter(Boolean).join(" · ")}
              <span className="vt-bloc">En cas d’urgence, appelez le 442 (SAMU) : les messages ne sont pas lus en continu.</span>
            </p>
          }
          avantSaisie={(proches.length > 0 || (!chargement && !erreur && !conversation)) && (
            <div className="vt-fil-reglages">
              {!chargement && !erreur && !conversation && <ChoixObjet objet={objet} onChange={setObjet} />}
              {proches.length > 0 && (
                <Liste libelle="À propos de" value={pour} onChange={(e) => setPour(e.target.value)}>
                  <OptionsProches proches={proches} />
                </Liste>
              )}
            </div>
          )}
          onFermer={() => ouvrir(null)}
          onActivite={() => {
            relire();
            // Porté par le premier message, l'objet ne repart pas avec les suivants.
            setObjet("");
          }}
        />
      ) : choisi ? (
        <Carte corps={false}>
          {enCours || !profil ? <div className="vt-ligne"><Attente hauteur={240} /></div>
            : erreur || annuaire.erreur || consultes.erreur ? (
              <EtatErreur
                titre="La conversation n’a pas pu être chargée"
                reessayer={() => {
                  relire();
                  consultes.recharger();
                  annuaire.recharger();
                }}
              />
            ) : (
              <EtatVide
                icone={MessageSquare} titre="Conversation introuvable"
                action={<Bouton icone={ArrowLeft} onClick={() => ouvrir(null)}>Revenir à la liste</Bouton>}
              >
                Choisissez un médecin dans la liste.
              </EtatVide>
            )}
        </Carte>
      ) : (
        <div className="vt-fils-vide">
          <Carte corps={false}>
            <EtatVide icone={MessageSquare} titre="Aucune conversation ouverte">
              Choisissez une conversation, ou un médecin à qui écrire.
            </EtatVide>
          </Carte>
        </div>
      )}
    </div>
  );
}
