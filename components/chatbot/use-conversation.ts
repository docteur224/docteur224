"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { creerLecteurSSE } from "@/lib/chatbot/sse";
import type { PieceLocale } from "./pieces-client";
import type { MessageChat, StatutConversation } from "./types";

/*
 * Le fil côté navigateur : envoi, lecture du flux, relève des réponses.
 *
 * La base fait foi. Pendant un échange on affiche des messages locaux (rang
 * négatif) ; dès qu'il se termine, ils sont remplacés par ceux de la base.
 */

/** Rappel, d'un chargement à l'autre, qu'un humain doit répondre. */
export const CLE_ATTENTE = "docteur224.chat.attente";
const CLE_VU = "docteur224.chat.vu";

const RELEVE_OUVERT_MS = 5_000;
/** Fil tenu par l'IA : un conseiller peut y entrer de lui-même. */
const RELEVE_IA_MS = 15_000;
const RELEVE_FERME_MS = 30_000;
const PANNE = "Connexion impossible. Vérifiez votre réseau, puis réessayez.";

const lireLocal = (cle: string) => {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
};
const ecrireLocal = (cle: string, valeur: string | null) => {
  try {
    if (valeur === null) localStorage.removeItem(cle);
    else localStorage.setItem(cle, valeur);
  } catch {
    // Navigation privée : on perd seulement la pastille.
  }
};

const enAttente = (s: StatutConversation | null) => s === "attente_humain" || s === "humain";

export function useConversation(regarde: boolean) {
  const [id, setId] = useState<string | null>(null);
  const [statut, setStatut] = useState<StatutConversation | null>(null);
  const [messages, setMessages] = useState<MessageChat[]>([]);
  const [brouillon, setBrouillon] = useState("");
  const [recherche, setRecherche] = useState(false);
  const [enCours, setEnCours] = useState(false);
  /** Un fichier est en route : c'est long sur un réseau lent, on le dit. */
  const [televerse, setTeleverse] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [vu, setVu] = useState(() => Number(lireLocal(CLE_VU)) || 0);

  const rangLocal = useRef(-1);
  const occupe = useRef(false);
  // Change à chaque « nouvelle conversation » : une réponse tardive de
  // l'ancien fil ne doit pas atterrir dans le nouveau.
  const generation = useRef(0);

  const relever = useCallback(async (fil: string | null, apres: number): Promise<boolean> => {
    const g = generation.current;
    const q = new URLSearchParams();
    if (fil) q.set("conversation", fil);
    if (apres > 0) q.set("apres", String(apres));
    try {
      const rep = await fetch(`/api/chat/historique?${q}`, { cache: "no-store" });
      if (!rep.ok) return false;
      const d = (await rep.json()) as {
        conversation: { id: string; statut: StatutConversation } | null;
        messages: MessageChat[];
      };
      if (g !== generation.current) return false;
      if (!d.conversation) {
        // Purgé au bout d'un mois, ou compte déconnecté : on repart à neuf.
        if (fil) {
          setId(null);
          setStatut(null);
          setMessages([]);
          ecrireLocal(CLE_ATTENTE, null);
        }
        return false;
      }
      setId(d.conversation.id);
      setStatut(d.conversation.statut);
      ecrireLocal(CLE_ATTENTE, enAttente(d.conversation.statut) ? "1" : null);
      setMessages((avant) => {
        const connus = avant.filter((m) => m.rang > 0);
        const rangs = new Set(connus.map((m) => m.rang));
        const nouveaux = d.messages.filter((m) => !rangs.has(m.rang));
        // Relève sans nouveauté : même tableau, donc pas de nouveau rendu.
        if (!nouveaux.length && connus.length === avant.length) return avant;
        return [...connus, ...nouveaux];
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  // Reprise du dernier fil, une fois.
  useEffect(() => {
    void (async () => {
      await relever(null, 0);
    })();
  }, [relever]);

  const dernierRang = messages.reduce((r, m) => Math.max(r, m.rang), 0);

  // Un humain doit répondre : on relève, moins souvent panneau fermé, et pas
  // du tout onglet caché (forfaits de données).
  const attendHumain = enAttente(statut);
  useEffect(() => {
    if (!id || (!attendHumain && !regarde)) return;
    const minuteur = setInterval(
      () => {
        if (!document.hidden && !occupe.current) void relever(id, dernierRang);
      },
      !attendHumain ? RELEVE_IA_MS : regarde ? RELEVE_OUVERT_MS : RELEVE_FERME_MS
    );
    return () => clearInterval(minuteur);
  }, [id, attendHumain, regarde, dernierRang, relever]);

  /** Rend false si rien n'est parti : l'appelant garde sa saisie. */
  const envoyer = useCallback(
    async (texte: string, piece: PieceLocale | null = null): Promise<boolean> => {
      const message = texte.trim();
      if ((!message && !piece) || occupe.current) return false;
      occupe.current = true;
      const g = generation.current;
      const actuel = () => g === generation.current;
      const local = (m: Omit<MessageChat, "rang">) => {
        const rang = rangLocal.current--;
        if (actuel()) setMessages((l) => [...l, { ...m, rang }]);
        return rang;
      };

      setErreur(null);
      setEnCours(true);
      setTeleverse(!!piece);
      const rangEnvoi = local({
        role: "visiteur",
        type: "texte",
        contenu: message,
        piece: piece && { genre: piece.genre, nom: piece.nom, duree: piece.duree, url: piece.url },
      });
      let fil = id;
      let ecrit = "";
      let recu = false;
      const poserReponse = () => {
        if (ecrit.trim()) local({ role: "ia", type: "texte", contenu: ecrit.trim() });
        ecrit = "";
        if (actuel()) setBrouillon("");
      };

      try {
        const champs: Record<string, string> = {
          message,
          ...(id ? { conversationId: id } : {}),
          page: window.location.pathname,
        };
        let corps: string | FormData = JSON.stringify(champs);
        if (piece) {
          corps = new FormData();
          for (const [cle, valeur] of Object.entries(champs)) corps.append(cle, valeur);
          if (piece.duree) corps.append("duree", String(piece.duree));
          corps.append("fichier", piece.fichier, piece.nom);
        }
        const rep = await fetch("/api/chat", {
          method: "POST",
          // Formulaire : le navigateur pose lui-même l'en-tête et son séparateur.
          ...(piece ? {} : { headers: { "Content-Type": "application/json" } }),
          body: corps,
        });
        if (actuel()) setTeleverse(false);
        if (!rep.ok || !rep.body) {
          const d = (await rep.json().catch(() => null)) as { erreur?: string } | null;
          if (actuel()) {
            setMessages((l) => l.filter((m) => m.rang !== rangEnvoi));
            setErreur(d?.erreur ?? PANNE);
            // Fil disparu (purge, déconnexion) : le prochain envoi en ouvre un.
            if (rep.status === 404) setId(null);
          }
          return false;
        }
        recu = true;
        const lire = creerLecteurSSE();
        const lecteur = rep.body.getReader();
        const decodeur = new TextDecoder();
        for (;;) {
          const { done, value } = await lecteur.read();
          if (done) break;
          for (const { nom, donnees } of lire(decodeur.decode(value, { stream: true }))) {
            if (nom === "conversation") {
              fil = String(donnees.id);
              if (actuel()) setId(fil);
            } else if (nom === "texte") {
              ecrit += String(donnees.delta);
              if (actuel()) {
                setRecherche(false);
                setBrouillon(ecrit);
              }
            } else if (nom === "outil") {
              if (actuel()) setRecherche(donnees.nom !== "demander_un_humain");
            } else if (nom === "message") {
              poserReponse();
              local({
                role: "systeme",
                type: donnees.type as MessageChat["type"],
                contenu: String(donnees.contenu),
              });
            } else if (nom === "erreur" && actuel()) setErreur(String(donnees.message));
          }
        }
        return true;
      } catch {
        if (actuel()) {
          setErreur(PANNE);
          if (!recu) setMessages((l) => l.filter((m) => m.rang !== rangEnvoi));
        }
        return recu;
      } finally {
        poserReponse();
        if (actuel()) {
          const releve = recu && fil && (await relever(fil, dernierRang));
          // La copie de la base a remplacé la locale.
          if (releve && piece) URL.revokeObjectURL(piece.url);
          setTeleverse(false);
          setRecherche(false);
          setEnCours(false);
          occupe.current = false;
        }
      }
    },
    [id, dernierRang, relever]
  );

  const recommencer = useCallback(() => {
    generation.current++;
    occupe.current = false;
    setId(null);
    setStatut(null);
    setMessages([]);
    setBrouillon("");
    setErreur(null);
    setEnCours(false);
    setTeleverse(false);
    setRecherche(false);
    ecrireLocal(CLE_ATTENTE, null);
  }, []);

  /** À appeler quand le fil est sous les yeux du visiteur. */
  const marquerVu = useCallback(() => {
    setVu(dernierRang);
    ecrireLocal(CLE_VU, String(dernierRang));
  }, [dernierRang]);

  const nonLus = messages.filter((m) => m.role === "humain" && m.rang > vu).length;

  return {
    statut, messages, brouillon, recherche, enCours, televerse, erreur, nonLus, dernierRang,
    envoyer, recommencer, marquerVu,
  };
}

export type EtatConversation = ReturnType<typeof useConversation>;
