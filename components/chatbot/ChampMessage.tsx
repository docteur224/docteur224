"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icone from "@/components/site/Icone";
import { DUREE_MAX_VOCAL, formaterDuree } from "@/lib/chatbot/pieces";
import { preparerFichier, type PieceLocale } from "./pieces-client";
import { LecteurVocal } from "./PieceMessage";
import { useEnregistreur } from "./use-enregistreur";

const MAX = 2000;
const EMOJIS = [
  ..."😀😊🙂😉😍🥰😘😂🤣😅😇🤗🤔😐😕😟😢😭😱😡😴🤒🤕🤧😷🤢👍👎👌👏🙏🤝💪👋✋👶👩👨👵👴🤰💗💙💚🎉⭐✅❌❓❗⏰📅📍📞💊🩺💉🏥",
];

/** La saisie : texte, émojis, fichier et message vocal. */
export default function ChampMessage({
  visible,
  enCours,
  onEnvoyer,
}: {
  visible: boolean;
  enCours: boolean;
  /** Rend false si rien n'est parti : la saisie est alors rendue. */
  onEnvoyer: (texte: string, piece: PieceLocale | null) => Promise<boolean>;
}) {
  const [saisie, setSaisie] = useState("");
  const [piece, setPiece] = useState<PieceLocale | null>(null);
  const [emojis, setEmojis] = useState(false);
  const [prepare, setPrepare] = useState(false);
  const [alerte, setAlerte] = useState<string | null>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const boutonEmojis = useRef<HTMLButtonElement>(null);
  const choix = useRef<HTMLInputElement>(null);
  const { etat, secondes, demarrer, terminer } = useEnregistreur(setPiece, setAlerte);

  // Pas sur écran tactile : le clavier masquerait la moitié de l'accueil.
  useEffect(() => {
    if (visible && window.matchMedia("(hover: hover) and (pointer: fine)").matches) champ.current?.focus();
  }, [visible]);

  // Panneau refermé : le micro s'arrête, l'enregistrement reste à envoyer.
  useEffect(() => {
    if (!visible) terminer(true);
  }, [visible, terminer]);

  // Sur `window`, donc avant l'écoute du panneau : Échap ne ferme que la grille.
  useEffect(() => {
    if (!emojis) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setEmojis(false);
      boutonEmojis.current?.focus();
    };
    window.addEventListener("keydown", surTouche, true);
    return () => window.removeEventListener("keydown", surTouche, true);
  }, [emojis]);

  const retirer = useCallback(() => {
    if (piece) URL.revokeObjectURL(piece.url);
    setPiece(null);
  }, [piece]);

  const vide = !saisie.trim() && !piece;
  const envoyer = async () => {
    if (vide || enCours || prepare || etat !== "repos") return;
    const [texte, jointe] = [saisie, piece];
    setSaisie("");
    setPiece(null);
    setEmojis(false);
    setAlerte(null);
    if (!(await onEnvoyer(texte, jointe))) {
      setSaisie((s) => s || texte);
      setPiece((p) => p ?? jointe);
    }
  };

  const joindre = async (fichier: File | undefined) => {
    if (!fichier) return;
    setAlerte(null);
    setPrepare(true);
    const p = await preparerFichier(fichier);
    setPrepare(false);
    if ("erreur" in p) return setAlerte(p.erreur);
    retirer();
    setPiece(p);
  };

  const inserer = (emoji: string) => {
    const c = champ.current;
    const [debut, fin] = c ? [c.selectionStart, c.selectionEnd] : [saisie.length, saisie.length];
    if (saisie.length - (fin - debut) + emoji.length > MAX) return;
    setSaisie(saisie.slice(0, debut) + emoji + saisie.slice(fin));
    // Le curseur se replace une fois la nouvelle valeur affichée.
    requestAnimationFrame(() => c?.setSelectionRange(debut + emoji.length, debut + emoji.length));
  };

  return (
    <form
      className="chat-champ"
      onSubmit={(e) => {
        e.preventDefault();
        champ.current?.focus();
        void envoyer();
      }}
    >
      {emojis && (
        <div className="chat-emojis ui-dropdown-in" role="group" aria-label="Émojis">
          {EMOJIS.map((e) => (
            <button key={e} type="button" onClick={() => inserer(e)}>
              {e}
            </button>
          ))}
        </div>
      )}
      {alerte && (
        <p className="chat-erreur" role="alert">
          {alerte}
        </p>
      )}
      {(piece || prepare) && (
        <div className="chat-apercu">
          {!piece ? (
            <span>Préparation du fichier…</span>
          ) : piece.genre === "vocal" ? (
            <LecteurVocal key={piece.url} url={piece.url} duree={piece.duree} />
          ) : (
            <>
              {piece.genre === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- aperçu local
                <img src={piece.url} alt="" />
              ) : (
                <Icone nom="document" taille={22} />
              )}
              <span>{piece.nom}</span>
            </>
          )}
          {piece && (
            <button type="button" onClick={retirer} aria-label={`Retirer : ${piece.nom}`}>
              <Icone nom="croix" taille={18} />
            </button>
          )}
          <small>Transmis à un conseiller, pas à l’IA.</small>
        </div>
      )}
      <textarea
        ref={champ}
        rows={1}
        value={saisie}
        maxLength={MAX}
        placeholder="Entrez votre message…"
        aria-label="Votre message"
        onChange={(e) => setSaisie(e.target.value)}
        onKeyDown={(e) => {
          // `isComposing` : Entrée valide un mot dans certains claviers.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void envoyer();
          }
        }}
      />
      {etat === "repos" ? (
        <div className="chat-outils">
          <button
            ref={boutonEmojis}
            type="button"
            aria-label="Insérer un émoji"
            aria-expanded={emojis}
            onClick={() => setEmojis((v) => !v)}
          >
            <Icone nom="sourire" taille={22} />
          </button>
          <button
            type="button"
            aria-label="Joindre une photo ou un PDF"
            disabled={prepare || enCours}
            onClick={() => choix.current?.click()}
          >
            <Icone nom="trombone" taille={22} />
          </button>
          <input
            ref={choix}
            type="file"
            hidden
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => {
              void joindre(e.target.files?.[0]);
              e.target.value = ""; // pouvoir rechoisir le même fichier
            }}
          />
          <button
            type="button"
            aria-label="Enregistrer un message vocal"
            disabled={prepare || enCours}
            onClick={() => {
              setEmojis(false);
              setAlerte(null);
              retirer();
              void demarrer();
            }}
          >
            <Icone nom="onde" taille={22} />
          </button>
          <button type="submit" className="chat-envoi" disabled={vide || enCours || prepare} aria-label="Envoyer">
            <Icone nom="envoyer" taille={22} />
          </button>
        </div>
      ) : (
        <div className="chat-outils">
          <button type="button" aria-label="Abandonner l’enregistrement" onClick={() => terminer(false)}>
            <Icone nom="corbeille" taille={22} />
          </button>
          <span className="chat-chrono">
            {etat === "demande" ? (
              "Autorisez le micro…"
            ) : (
              <>
                <i aria-hidden />
                <span className="sr-only">Enregistrement en cours</span>
                {formaterDuree(secondes)} / {formaterDuree(DUREE_MAX_VOCAL)}
              </>
            )}
          </span>
          {etat === "enregistre" && (
            <button type="button" className="chat-envoi" aria-label="Terminer l’enregistrement" onClick={() => terminer(true)}>
              <Icone nom="arret" taille={22} />
            </button>
          )}
        </div>
      )}
    </form>
  );
}
