"use client";

import { useState, type CSSProperties, type PointerEvent } from "react";
import { lisible } from "@/components/patient/communs";
import s from "@/components/patient/Avis.module.css";
import { Bouton, Message } from "@/components/vitalis/base";
import { ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Star } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { deposerAvis, modifierMonAvis } from "@/lib/avis";

const LIBELLES = ["Très décevant", "Décevant", "Correct", "Bien", "Excellent"];

export function Etoiles({ note }: { note: number }) {
  return (
    <span className="vt-etoiles">
      {LIBELLES.map((_, i) => <Star key={i} taille={18} className={i < Math.round(note) ? "vt-pleine" : undefined} />)}
      <span className="vt-cache">Note : {note.toLocaleString("fr-FR")} sur 5</span>
    </span>
  );
}

/** Des boutons radio : flèches du clavier et lecteur d'écran fonctionnent d'eux-mêmes. */
function SaisieNote({ note, onChange, erreur }: { note: number; onChange: (n: number) => void; erreur: boolean }) {
  // On retient la note précédente : chaque NOUVELLE étoile s'allume après les
  // autres (--i = sa distance depuis l'ancienne note).
  const [avant, setAvant] = useState({ note, depuis: note });
  if (avant.note !== note) setAvant({ note, depuis: avant.note });

  // Le doigt (ou la souris pressée) peut glisser d'une étoile à l'autre.
  function glisser(e: PointerEvent<HTMLDivElement>) {
    if (e.type === "pointermove" && !e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    const n = Math.min(5, Math.max(1, Math.ceil(((e.clientX - r.left) / r.width) * 5)));
    if (n !== note) onChange(n);
  }

  return (
    <fieldset className="vt-champ">
      <legend className="vt-legende">Votre note</legend>
      <div
        className="vt-saisie-note"
        style={{ touchAction: "pan-y" }}
        onPointerDown={(e) => {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* capteur indisponible : le glissé marche quand même */
          }
          glisser(e);
        }}
        onPointerMove={glisser}
      >
        {LIBELLES.map((libelle, i) => (
          <label
            key={libelle}
            className={`${s.etoile}${i < note ? ` vt-pleine ${s.on}` : ""}`}
            style={{ "--i": Math.max(0, i + 1 - avant.depuis - 1) } as CSSProperties}
          >
            <input type="radio" name="note" className="vt-cache" checked={note === i + 1} onChange={() => onChange(i + 1)} />
            <Star taille={32} />
            <span className="vt-cache">{i + 1} étoile{i > 0 ? "s" : ""} : {libelle}</span>
          </label>
        ))}
      </div>
      <p className={`${erreur ? "vt-champ-erreur" : "vt-champ-aide"} ${s.mot}`} aria-live="polite">
        <span key={note ? LIBELLES[note - 1] : "vide"}>
          {note ? LIBELLES[note - 1] : erreur ? "Choisissez une note entre 1 et 5 étoiles." : "Touchez une étoile"}
        </span>
      </p>
    </fieldset>
  );
}

/**
 * Donner ou corriger un avis. En cas d'échec, la fenêtre reste ouverte avec la
 * saisie ; la base n'accepte que les consultations honorées du titulaire.
 */
export function FenetreAvis({ consultation, avis, onFermer, apres }: {
  consultation: { rendezVousId: string; medecinId: string; medecinNom: string };
  /** L'avis à corriger ; absent pour un premier dépôt. */
  avis?: { id: string; note: number; commentaire: string } | null;
  onFermer: () => void;
  apres: () => void;
}) {
  const verrou = useVerrou();
  const [note, setNote] = useState(avis?.note ?? 0);
  const [commentaire, setCommentaire] = useState(avis?.commentaire ?? "");
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  async function envoyer() {
    if (note < 1) return setTente(true);
    setEnCours(true);
    setErreur("");
    const res = await (avis ? modifierMonAvis(avis.id, { note, commentaire }) : deposerAvis({
      rendezVousId: consultation.rendezVousId, medecinId: consultation.medecinId, note, commentaire,
    })).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    notifier(avis ? "Avis modifié." : "Avis publié. Merci !");
    apres();
    onFermer();
  }

  return (
    <Fenetre
      titre={avis ? "Modifier mon avis" : "Donner mon avis"} sousTitre={`Consultation avec ${consultation.medecinNom}`}
      onFermer={onFermer} bloquee={enCours} onEnvoyer={() => verrou(envoyer)}
      modifiee={note !== (avis?.note ?? 0) || commentaire !== (avis?.commentaire ?? "")}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton niveau="principal" type="submit" enCours={enCours}>
            {enCours ? "Envoi…" : avis ? "Enregistrer" : "Publier mon avis"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <SaisieNote note={note} onChange={setNote} erreur={tente && note < 1} />
        <ZoneTexte
          libelle="Votre commentaire (facultatif)" rows={4} maxLength={1000} value={commentaire}
          placeholder="Accueil, ponctualité, écoute, explications…" onChange={(e) => setCommentaire(e.target.value)}
        />
        <p className="vt-meta">
          Votre retour aide {consultation.medecinNom} à améliorer son service et guide les autres patients. Il sera publié
          avec votre prénom et l’initiale de votre nom.
        </p>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
