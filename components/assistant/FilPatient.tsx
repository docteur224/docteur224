"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import { Attente, Bouton, BoutonIcone, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { ArrowLeft, FileText, MessageSquare, Send, Upload, X } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  envoyerMessagePatient, marquerLus, urlPieceJointe, useConversation, type Message as MessageRecu,
} from "@/lib/conversations";
import { formatDateIntl } from "@/lib/dates";

/*
 * Fil d'une conversation, côté cabinet. Jumeau de components/site/FilMessages,
 * qui sert encore au médecin et au patient : mêmes lectures, mêmes envois.
 *
 *  - ce qui s'affiche est aussitôt marqué lu ;
 *  - tout message qui n'est pas du patient vient du cabinet, donc à droite ;
 *  - Entrée envoie au clavier physique, va à la ligne sur écran tactile ;
 *  - la pièce jointe s'ouvre par un lien temporaire demandé au clic.
 */
const FUSEAU = "Africa/Conakry";
const jourDe = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: FUSEAU });
const heureDe = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" });

function libelleJour(jour: string): string {
  const maintenant = Date.now();
  if (jour === jourDe(new Date(maintenant).toISOString())) return "Aujourd’hui";
  if (jour === jourDe(new Date(maintenant - 86400000).toISOString())) return "Hier";
  return formatDateIntl(`${jour}T12:00:00Z`, { timeZone: FUSEAU, day: "numeric", month: "long", year: "numeric" });
}

export default function FilPatient({ patientId, medecinId, patient, objet, onFermer, onActivite }: {
  patientId: string;
  medecinId: string;
  patient: string;
  objet: string | null;
  /** Retour à la liste, sur téléphone. */
  onFermer: () => void;
  /** Après un envoi ou une lecture : la liste recompte ses non-lus. */
  onActivite: () => void;
}) {
  const [revision, setRevision] = useState(0);
  const lecture = useConversation(patientId, medecinId, revision);
  // Une relève manquée n'efface pas ce qui était déjà lu à l'écran.
  const [messages, setMessages] = useState<MessageRecu[] | null>(null);
  if (!lecture.chargement && !lecture.erreur && messages !== lecture.messages) setMessages(lecture.messages);

  const verrou = useVerrou();
  const [texte, setTexte] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const zone = useRef<HTMLDivElement>(null);
  const panneau = useRef<HTMLElement>(null);
  const choixFichier = useRef<HTMLInputElement>(null);
  // Hors des dépendances : la page le recrée à chaque rendu.
  const signaler = useRef(onActivite);
  useEffect(() => {
    signaler.current = onActivite;
  });

  // Ouvrir le fil, c'est aussi lire la notification qui l'annonçait.
  useEffect(() => {
    void marquerLus(patientId, medecinId);
  }, [patientId, medecinId]);

  const duCabinet = (m: MessageRecu) => m.expediteurId !== patientId;
  const nonLus = (messages ?? []).filter((m) => !m.lu && !duCabinet(m)).length;
  useEffect(() => {
    if (!nonLus) return;
    let actif = true;
    void marquerLus(patientId, medecinId).then(() => {
      if (!actif) return;
      setRevision((r) => r + 1);
      signaler.current();
    });
    return () => {
      actif = false;
    };
  }, [nonLus, patientId, medecinId]);

  const nombre = messages?.length ?? 0;
  useEffect(() => {
    if (zone.current) zone.current.scrollTop = zone.current.scrollHeight;
  }, [nombre]);

  // Sur téléphone, le fil remplace la liste : le focus l'y suit.
  useEffect(() => {
    if (window.innerWidth >= 1024) return;
    panneau.current?.focus({ preventScroll: true });
    panneau.current?.scrollIntoView({ block: "start" });
  }, []);

  const retirerFichier = () => {
    setFichier(null);
    if (choixFichier.current) choixFichier.current.value = "";
  };

  async function envoyer() {
    if (!texte.trim() && !fichier) return;
    setEnCours(true);
    setErreur(null);
    const res = await envoyerMessagePatient({ patientId, medecinId, contenu: texte, fichier })
      .catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    setTexte("");
    retirerFichier();
    setRevision((r) => r + 1);
    onActivite();
  }

  async function ouvrirPiece(chemin: string) {
    // L'onglet s'ouvre dans le geste du clic, sinon le navigateur le bloque ;
    // `opener` est coupé à la main, « noopener » priverait de l'onglet.
    const onglet = window.open("", "_blank");
    if (onglet) onglet.opener = null;
    const res = await urlPieceJointe(chemin).catch((): { url?: string; erreur?: string } => ({}));
    if (!res.url) {
      onglet?.close();
      return notifier("La pièce jointe n’a pas pu être ouverte.", "erreur");
    }
    if (onglet) onglet.location.href = res.url;
    else window.open(res.url, "_blank", "noopener");
  }

  const dernierEnvoi = messages?.findLast(duCabinet)?.id;
  return (
    <section ref={panneau} tabIndex={-1} aria-label={`Conversation avec ${patient}`} className="vt-carte vt-fil-ouvert">
      <header>
        <div className="vt-rangee">
          <span className="vt-fils-retour"><BoutonIcone libelle="Retour à la liste" icone={ArrowLeft} onClick={onFermer} /></span>
          <h2>{patient}</h2>
        </div>
        <p className="vt-meta">{objet && `${objet}. `}Vous répondez au nom du médecin.</p>
      </header>

      <div ref={zone} role="log" aria-label="Messages" tabIndex={0} className="vt-fil-messages">
        {messages === null ? (
          lecture.erreur ? (
            <EtatErreur titre="La conversation n’a pas pu être chargée" reessayer={() => setRevision((r) => r + 1)} />
          ) : (
            <Attente hauteur={120} />
          )
        ) : messages.length === 0 ? (
          <EtatVide icone={MessageSquare} titre="Aucun message pour l’instant" />
        ) : (
          messages.map((m, i) => {
            const jour = jourDe(m.creeLe);
            const { piecePath } = m;
            return (
              <Fragment key={m.id}>
                {(i === 0 || jourDe(messages[i - 1].creeLe) !== jour) && <p className="vt-meta vt-fil-jour">{libelleJour(jour)}</p>}
                <div className="vt-bulle" data-role={duCabinet(m) ? "humain" : "visiteur"}>
                  <small>{duCabinet(m) ? "Cabinet" : patient} · {heureDe(m.creeLe)}</small>
                  {m.contenu && <p className="vt-texte-libre">{m.contenu}</p>}
                  {piecePath && (
                    <Bouton petit icone={FileText} className="vt-piece" onClick={() => ouvrirPiece(piecePath)}>
                      <span className="vt-une-ligne">{m.pieceNom ?? "Pièce jointe"}</span>
                    </Bouton>
                  )}
                  {m.id === dernierEnvoi && <small>{m.lu ? `Lu à ${heureDe(m.luLe ?? m.creeLe)}` : "Envoyé"}</small>}
                </div>
              </Fragment>
            );
          })
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verrou(envoyer);
        }}
      >
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        {messages !== null && lecture.erreur && <Message ton="attente" compact>La conversation n’a pas pu être actualisée.</Message>}
        {fichier && (
          <div className="vt-rangee">
            <span className="vt-avec-icone vt-coupable"><FileText taille={16} />{fichier.name}</span>
            <BoutonIcone petit libelle="Retirer la pièce jointe" icone={X} disabled={enCours} onClick={retirerFichier} />
          </div>
        )}
        <div className="vt-fil-saisie">
          <input
            ref={choixFichier} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" hidden
            onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
          />
          <BoutonIcone
            libelle="Joindre un fichier : PDF ou image, 8 Mo au plus" icone={Upload} disabled={enCours}
            onClick={() => choixFichier.current?.click()}
          />
          <textarea
            className="vt-saisie" rows={2} value={texte} maxLength={4000} aria-label={`Message à ${patient}`} placeholder="Votre message…"
            onChange={(e) => setTexte(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia("(pointer: coarse)").matches) return;
              e.preventDefault();
              void verrou(envoyer);
            }}
          />
          <Bouton type="submit" niveau="principal" icone={Send} enCours={enCours} disabled={!texte.trim() && !fichier}>Envoyer</Bouton>
        </div>
      </form>
    </section>
  );
}
