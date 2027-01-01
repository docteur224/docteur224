"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Attente, Bouton, BoutonIcone, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { ArrowLeft, FileText, MessageSquare, Send, Upload, X } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import {
  envoyerMessagePatient, marquerLus, urlPieceJointe, useConversation, type Message as MessageRecu,
} from "@/lib/conversations";
import { formatDateIntl } from "@/lib/dates";
import s from "./FilConversation.module.css";

/*
 * Fil d'une conversation patient ↔ cabinet, vu de l'un ou de l'autre.
 *
 *  - ce qui s'affiche est aussitôt marqué lu ;
 *  - tout message qui n'est pas du patient vient du cabinet (médecin ou
 *    assistant) ; à droite, ceux de la partie qui regarde ;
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

export default function FilConversation({
  cote, patientId, medecinId, interlocuteur, sousTitre, vide, procheId, prochesNoms = {}, objet, avantSaisie, traduire,
  integre, onFermer, onActivite, onBrouillon,
}: {
  /** La partie qui regarde. */
  cote: "cabinet" | "patient";
  patientId: string;
  medecinId: string;
  interlocuteur: string;
  sousTitre: ReactNode;
  /** Sous « Aucun message ». */
  vide?: string;
  /** Proche dont parle le prochain message. */
  procheId?: string | null;
  /** Pour nommer le proche dont parle un message. */
  prochesNoms?: Record<string, string>;
  /** Objet porté par le premier message, et lui seul. */
  objet?: string | null;
  avantSaisie?: ReactNode;
  /** Rend lisible une erreur brute. */
  traduire: (erreur: string) => string;
  /** Posé dans une page plus longue : pas de liste où revenir, et ni focus ni défilement à l'ouverture. */
  integre?: boolean;
  /** Retour à la liste, sur téléphone. */
  onFermer?: () => void;
  /** Après un envoi ou une lecture : la liste recompte ses non-lus. */
  onActivite: () => void;
  /** Un message ou un fichier attend d'être envoyé. */
  onBrouillon?: (enAttente: boolean) => void;
}) {
  const [revision, setRevision] = useState(0);
  const lecture = useConversation(patientId, medecinId, revision);
  // Une relève manquée n'efface pas ce qui était déjà lu à l'écran.
  const [messages, setMessages] = useState<MessageRecu[] | null>(null);
  if (!lecture.chargement && !lecture.erreur && messages !== lecture.messages) setMessages(lecture.messages);

  // Animation d'arrivée : on retient les messages déjà vus. Ceux du premier
  // chargement (l'historique) ne s'animent pas ; seuls les suivants — mes
  // envois et les messages reçus — montent en se posant. La classe est posée
  // le temps de l'animation, puis retirée.
  const vus = useRef<Set<string> | null>(null);
  const [idsFrais, setIdsFrais] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!messages) return;
    if (vus.current === null) {
      vus.current = new Set(messages.map((m) => m.id)); // historique : pas d'animation
      return;
    }
    const nouveaux = messages.map((m) => m.id).filter((id) => !vus.current!.has(id));
    if (!nouveaux.length) return;
    nouveaux.forEach((id) => vus.current!.add(id));
    setIdsFrais(new Set(nouveaux));
    const t = setTimeout(() => setIdsFrais(new Set()), 600);
    return () => clearTimeout(t);
  }, [messages]);

  const verrou = useVerrou();
  const [texte, setTexte] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const enAttente = !!texte.trim() || !!fichier;
  useEffect(() => {
    onBrouillon?.(enAttente);
    return () => onBrouillon?.(false);
  }, [enAttente, onBrouillon]);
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

  const deMoi = (m: MessageRecu) => (m.expediteurId === patientId) === (cote === "patient");
  const nonLus = (messages ?? []).filter((m) => !m.lu && !deMoi(m)).length;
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
    if (integre || window.innerWidth >= 1024) return;
    panneau.current?.focus({ preventScroll: true });
    panneau.current?.scrollIntoView({ block: "start" });
  }, [integre]);

  const retirerFichier = () => {
    setFichier(null);
    if (choixFichier.current) choixFichier.current.value = "";
  };

  async function envoyer() {
    if (!texte.trim() && !fichier) return;
    setEnCours(true);
    setErreur(null);
    const res = await envoyerMessagePatient({
      patientId, medecinId, contenu: texte, fichier, procheId, objet: nombre === 0 ? objet : undefined,
    }).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(traduire(res.erreur));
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

  const dernierEnvoi = messages?.findLast(deMoi)?.id;
  return (
    <section ref={panneau} tabIndex={-1} aria-label={`Conversation avec ${interlocuteur}`} className={`vt-carte vt-fil-ouvert${integre ? " vt-fil-integre" : ""}`}>
      <header>
        <div className="vt-rangee">
          {!integre && <span className="vt-fils-retour"><BoutonIcone libelle="Retour à la liste" icone={ArrowLeft} onClick={onFermer} /></span>}
          <h2>{interlocuteur}</h2>
        </div>
        {sousTitre}
      </header>

      <div ref={zone} role="log" aria-label="Messages" tabIndex={0} className="vt-fil-messages">
        {messages === null ? (
          lecture.erreur ? (
            <EtatErreur titre="La conversation n’a pas pu être chargée" reessayer={() => setRevision((r) => r + 1)} />
          ) : (
            <Attente hauteur={120} />
          )
        ) : messages.length === 0 ? (
          <EtatVide icone={MessageSquare} titre="Aucun message pour l’instant">{vide}</EtatVide>
        ) : (
          messages.map((m, i) => {
            const jour = jourDe(m.creeLe);
            const { piecePath } = m;
            return (
              <Fragment key={m.id}>
                {(i === 0 || jourDe(messages[i - 1].creeLe) !== jour) && <p className="vt-meta vt-fil-jour">{libelleJour(jour)}</p>}
                <div className={`vt-bulle${idsFrais.has(m.id) ? ` ${s.frais}` : ""}`} data-role={deMoi(m) ? "humain" : "visiteur"}>
                  <small>
                    {m.expediteurId !== patientId ? "Cabinet" : cote === "patient" ? "Vous" : interlocuteur} · {heureDe(m.creeLe)}
                    {m.procheId && prochesNoms[m.procheId] && ` · À propos de ${prochesNoms[m.procheId]}`}
                  </small>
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
        {avantSaisie}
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
            className="vt-saisie" rows={2} value={texte} maxLength={4000} aria-label={`Message à ${interlocuteur}`} placeholder="Votre message…"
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
