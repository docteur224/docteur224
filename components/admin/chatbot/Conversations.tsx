"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import PieceMessage from "@/components/chatbot/PieceMessage";
import TexteRiche from "@/components/chatbot/TexteRiche";
import { Attente, Bouton, BoutonIcone, Carte, EtatErreur, EtatVide, Message, Statut, type Ton } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import {
  ArrowLeft, Bot, Check, Clock, Headphones, Inbox, MessageSquare, Search, Send, TriangleAlert, type Icone,
} from "@/components/vitalis/icones";
import type { PieceJointe } from "@/lib/chatbot/pieces";
import { formatDateIntl } from "@/lib/dates";
import { appeler } from "./communs";

/*
 * La file et le fil ouvert, tenus à jour par relève (le projet n'emploie pas
 * Supabase Realtime, et ces tables n'ont volontairement aucune policy).
 */
const RELEVE_MS = 5000;

interface Fil {
  id: string;
  statut: "ia" | "attente_humain" | "humain" | "resolue";
  motif: string | null;
  urgence: boolean;
  visiteur: string;
  role: string | null;
  agent: string | null;
  page: string | null;
  nonLus: number;
  creeLe: string;
  dernierLe: string;
  apercu: string;
  apercuDe: string | null;
}
interface MessageFil {
  rang: number;
  role: "visiteur" | "ia" | "humain" | "systeme";
  type: string;
  contenu: string;
  outils: string[];
  piece: PieceJointe | null;
  cree_le: string;
}
interface FileAttente {
  conversations: Fil[];
  total: number;
  parPage: number;
  attente: number;
}

const FILTRES = [
  { cle: "attente", libelle: "Attente humain" },
  { cle: "ia", libelle: "IA" },
  { cle: "resolues", libelle: "Résolues" },
  { cle: "toutes", libelle: "Toutes" },
] as const;
const STATUTS: Record<Fil["statut"], { texte: string; ton: Ton; icone: Icone }> = {
  ia: { texte: "IA", ton: "info", icone: Bot },
  attente_humain: { texte: "En attente", ton: "attente", icone: Clock },
  humain: { texte: "Prise en charge", ton: "succes", icone: Headphones },
  resolue: { texte: "Résolue", ton: "neutre", icone: Check },
};
const AUTEURS = { visiteur: "Visiteur", ia: "Assistant IA", humain: "Conseiller", systeme: "Message automatique" };
export const NOMS_OUTILS: Record<string, string> = {
  rechercher_professionnel: "Recherche d’un professionnel",
  voir_disponibilites: "Disponibilités",
  infos_cabinet: "Informations du cabinet",
  lien_prise_rdv: "Lien de réservation",
  demander_un_humain: "Passage à l’équipe",
};

const heure = (iso: string) => formatDateIntl(iso, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const StatutFil = ({ c }: { c: Fil }) => <Statut ton={STATUTS[c.statut].ton} icone={STATUTS[c.statut].icone}>{STATUTS[c.statut].texte}</Statut>;

export default function Conversations({ choisie, onChoisir, onAttente }: {
  choisie: string | null;
  onChoisir: (id: string | null) => void;
  onAttente: (n: number) => void;
}) {
  const [filtre, setFiltre] = useState<(typeof FILTRES)[number]["cle"]>("attente");
  const [page, setPage] = useState(0);
  const [file, setFile] = useState<{ cle: string; donnees: FileAttente } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const liste = useRef<HTMLDivElement>(null);
  const cle = `conversations?filtre=${filtre}&page=${page}`;

  const relever = useCallback(async () => {
    const r = await appeler<FileAttente>(cle);
    setErreur(r.erreur ?? null);
    if (r.donnees) {
      setFile({ cle, donnees: r.donnees });
      onAttente(r.donnees.attente);
    }
  }, [cle, onAttente]);

  useEffect(() => {
    void (async () => {
      await relever();
    })();
    const minuteur = setInterval(() => {
      if (!document.hidden) void relever();
    }, RELEVE_MS);
    return () => clearInterval(minuteur);
  }, [relever]);

  const fermer = () => {
    const quittee = choisie;
    onChoisir(null);
    // Sur téléphone la liste réapparaît : le focus revient à la ligne quittée.
    requestAnimationFrame(() => liste.current?.querySelector<HTMLElement>(`[data-fil="${quittee}"]`)?.focus());
  };

  const donnees = file?.cle === cle ? file.donnees : null;
  const pages = donnees ? Math.max(1, Math.ceil(donnees.total / donnees.parPage)) : 1;

  return (
    <div className={`vt-fils${choisie ? " vt-fils-ouvert" : ""}`}>
      <div ref={liste} className="vt-pile vt-fils-liste">
        <div>
          <Segments
            libelle="Filtrer les conversations" options={FILTRES} valeur={filtre}
            onChange={(f) => {
              setFiltre(f);
              setPage(0);
            }}
          />
        </div>
        {erreur && donnees && <Message ton="attente" annonce>La liste n’a pas pu être actualisée. {erreur}</Message>}
        <Carte corps={false}>
          {!donnees ? (
            erreur ? (
              <EtatErreur titre={erreur} reessayer={() => void relever()} />
            ) : (
              [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={60} /></div>)
            )
          ) : donnees.conversations.length === 0 ? (
            <EtatVide icone={Inbox} titre={filtre === "attente" ? "Personne n’attend de réponse" : "Aucune conversation ici"} />
          ) : (
            <ul>
              {donnees.conversations.map((c) => (
                <li key={c.id}>
                  <button
                    type="button" data-fil={c.id} aria-current={c.id === choisie ? "true" : undefined} onClick={() => onChoisir(c.id)}
                    className={`vt-ligne vt-ligne-lien${c.id === choisie ? " vt-ligne-choisie" : ""}`}
                  >
                    <span className="vt-ligne-texte vt-fil-resume">
                      <span>
                        <b>{c.visiteur}</b>
                        {c.nonLus > 0 && c.statut !== "ia" && (
                          <><span className="vt-cache">, {c.nonLus} non lu{c.nonLus > 1 ? "s" : ""},</span><span className="vt-compteur" aria-hidden="true">{c.nonLus}</span></>
                        )}
                        <StatutFil c={c} />
                      </span>
                      <span className="vt-une-ligne">
                        {c.apercuDe && c.apercuDe !== "visiteur" ? `${AUTEURS[c.apercuDe as keyof typeof AUTEURS] ?? c.apercuDe} : ` : ""}
                        {c.apercu}
                      </span>
                      <span className="vt-meta">
                        <span className={c.urgence && c.statut !== "resolue" ? "vt-avec-icone vt-texte-danger" : "vt-une-ligne"}>
                          {c.urgence && c.statut !== "resolue" && <TriangleAlert taille={14} trait={2} />}
                          {c.motif ?? ""}
                        </span>
                        <span>{heure(c.dernierLe)}</span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Carte>
        {pages > 1 && (
          <nav className="vt-rangee vt-entre" aria-label="Pages de conversations">
            <Bouton petit disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Plus récentes</Bouton>
            <span className="vt-meta">{page + 1} sur {pages}</span>
            <Bouton petit disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Plus anciennes</Bouton>
          </nav>
        )}
      </div>

      {choisie ? (
        <FilOuvert key={choisie} id={choisie} onFermer={fermer} onChange={relever} />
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

function FilOuvert({ id, onFermer, onChange }: { id: string; onFermer: () => void; onChange: () => Promise<void> }) {
  const [fil, setFil] = useState<Fil | null>(null);
  const [messages, setMessages] = useState<MessageFil[]>([]);
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [saisie, setSaisie] = useState("");
  const [occupe, setOccupe] = useState<string | null>(null);
  const zone = useRef<HTMLDivElement>(null);
  const panneau = useRef<HTMLElement>(null);
  const dernier = useRef(0);
  const charge = fil !== null;

  const relever = useCallback(async () => {
    const r = await appeler<{ conversation: Fil; messages: MessageFil[] }>(`conversations?id=${id}&apres=${dernier.current}`);
    setErreurLecture(r.erreur ?? null);
    if (!r.donnees) return;
    const { conversation, messages: recus } = r.donnees;
    // Affichés, donc lus : le visiteur n'attend plus qu'on ouvre son fil.
    if (conversation.nonLus > 0) {
      void appeler("conversations", "POST", { id, action: "lire" });
    }
    setFil(conversation);
    // Deux relèves peuvent se croiser : le rang écarte les doublons.
    setMessages((m) => {
      const max = m.length ? m[m.length - 1].rang : 0;
      const nouveaux = recus.filter((x) => x.rang > max);
      return nouveaux.length ? [...m, ...nouveaux] : m;
    });
    if (recus.length) dernier.current = Math.max(dernier.current, recus[recus.length - 1].rang);
  }, [id]);

  useEffect(() => {
    void (async () => {
      await relever();
    })();
    const minuteur = setInterval(() => {
      if (!document.hidden) void relever();
    }, RELEVE_MS);
    return () => clearInterval(minuteur);
  }, [relever]);

  useEffect(() => {
    if (zone.current) zone.current.scrollTop = zone.current.scrollHeight;
  }, [messages, charge]);

  // Sur téléphone, le fil remplace la liste : le focus l'y suit.
  useEffect(() => {
    if (!charge || window.innerWidth >= 1024) return;
    panneau.current?.focus({ preventScroll: true });
    panneau.current?.scrollIntoView({ block: "start" });
  }, [charge]);

  const agir = async (action: string, message?: string) => {
    setOccupe(action);
    setErreur(null);
    const r = await appeler("conversations", "POST", { id, action, message });
    setOccupe(null);
    if (r.erreur) return setErreur(r.erreur);
    if (message) setSaisie("");
    await Promise.all([relever(), onChange()]);
  };

  if (!fil) {
    return (
      <Carte corps={!erreurLecture}>
        {erreurLecture ? (
          <EtatVide icone={TriangleAlert} titre={erreurLecture} action={<Bouton icone={ArrowLeft} onClick={onFermer}>Revenir à la liste</Bouton>} />
        ) : (
          <Attente hauteur={360} />
        )}
      </Carte>
    );
  }
  const aMoi = fil.statut === "humain" && fil.agent === "vous";
  const alerte = erreur ?? erreurLecture;
  return (
    <section ref={panneau} tabIndex={-1} aria-label={`Conversation avec ${fil.visiteur}`} className="vt-carte vt-fil-ouvert">
      <header>
        <div className="vt-rangee">
          <span className="vt-fils-retour"><BoutonIcone libelle="Retour à la liste" icone={ArrowLeft} onClick={onFermer} /></span>
          <h2>{fil.visiteur}</h2>
          <StatutFil c={fil} />
        </div>
        <p className="vt-meta vt-coupable">
          Ouverte le {heure(fil.creeLe)}
          {fil.page && <>{" "}depuis <Link href={fil.page} target="_blank" className="vt-lien">{fil.page}</Link></>}
          {fil.motif && ` · Motif : ${fil.motif}`}
          {fil.agent && ` · Suivie par ${fil.agent}`}
        </p>
        <div className="vt-rangee">
          {!aMoi && (
            <Bouton petit niveau="principal" icone={Headphones} enCours={occupe === "prendre"} disabled={!!occupe && occupe !== "prendre"} onClick={() => void agir("prendre")}>
              Prendre la main
            </Bouton>
          )}
          {(fil.statut === "humain" || fil.statut === "attente_humain") && (
            <Bouton petit icone={Bot} enCours={occupe === "rendre_ia"} disabled={!!occupe && occupe !== "rendre_ia"} onClick={() => void agir("rendre_ia")}>
              Rendre à l’IA
            </Bouton>
          )}
          {fil.statut !== "resolue" && (
            <Bouton petit icone={Check} enCours={occupe === "resoudre"} disabled={!!occupe && occupe !== "resoudre"} onClick={() => void agir("resoudre")}>
              Marquer résolue
            </Bouton>
          )}
        </div>
      </header>

      <div ref={zone} role="log" aria-label="Messages" tabIndex={0} className="vt-fil-messages">
        {messages.map((m) => {
          const equipe = m.role !== "visiteur";
          return (
            <div key={m.rang} className="chat-riche vt-bulle" data-role={m.role}>
              <small>{AUTEURS[m.role]} · {heure(m.cree_le)}</small>
              {m.piece && <PieceMessage piece={m.piece} url={`/api/admin/chatbot/fichier?rang=${m.rang}`} />}
              {equipe ? <TexteRiche texte={m.contenu} onLien={() => {}} /> : m.contenu && <p className="vt-texte-libre">{m.contenu}</p>}
              {m.outils.length > 0 && (
                <small className="vt-avec-icone"><Search taille={14} trait={2} />{m.outils.map((o) => NOMS_OUTILS[o] ?? o).join(", ")}</small>
              )}
            </div>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (saisie.trim() && !occupe) void agir("repondre", saisie.trim());
        }}
      >
        {alerte && <Message ton="danger" annonce>{alerte}</Message>}
        <div>
          <textarea
            className="vt-saisie" rows={2} value={saisie} maxLength={2000} aria-label="Votre réponse"
            placeholder={aMoi ? "Votre réponse…" : "Répondre prend la main : l’IA se tait."}
            onChange={(e) => setSaisie(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <Bouton type="submit" niveau="principal" icone={Send} enCours={occupe === "repondre"} disabled={!saisie.trim() || (!!occupe && occupe !== "repondre")}>
            Envoyer
          </Bouton>
        </div>
      </form>
    </section>
  );
}
