"use client";

import { useState, type ReactNode } from "react";
import { Bouton, Message } from "@/components/vitalis/base";
import { Liste, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";

const LIBRE = "Autre motif (à préciser)";

/**
 * Décision qui exige un motif : rejet d'un dossier, refus d'un versement,
 * remboursement, résiliation… Le motif part tel quel au professionnel et au
 * journal d'audit. La fenêtre reste ouverte si l'opération échoue.
 */
export default function FenetreMotif({
  titre, children, motifs, exemple, action, destructif, champs, bloque, onConfirmer, onFermer,
}: {
  /** Nomme l'élément : « Refuser le versement de Dr Barry ? » */
  titre: string;
  /** Ce qui va se passer. */
  children: ReactNode;
  /** Motifs courants. « Autre motif » s'ajoute de lui-même, avec sa saisie. */
  motifs: readonly string[];
  /** Exemple de motif libre, donné si la saisie est vide. */
  exemple: string;
  action: string;
  destructif?: boolean;
  /** Saisies propres à la décision, avant le motif ; `tente` : un envoi vient d'être refusé. */
  champs?: (tente: boolean) => ReactNode;
  /** Vrai tant que ces saisies ne sont pas valables. */
  bloque?: boolean;
  /** Rend le message d'échec, ou rien si c'est fait. */
  onConfirmer: (motif: string) => Promise<string | undefined>;
  onFermer: () => void;
}) {
  const [choix, setChoix] = useState("");
  const [libre, setLibre] = useState("");
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [echec, setEchec] = useState<string | undefined>();
  const retenu = choix === LIBRE ? libre.trim() : choix;

  async function confirmer() {
    if (enCours) return;
    if (!retenu || bloque) return setTente(true);
    setEnCours(true);
    setEchec(undefined);
    const erreur = await onConfirmer(retenu);
    setEnCours(false);
    if (erreur) setEchec(erreur);
    else onFermer();
  }

  return (
    <Fenetre
      titre={titre} bloquee={enCours} onFermer={onFermer} onEnvoyer={confirmer}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton niveau={destructif ? "destructif" : "principal"} type="submit" enCours={enCours}>{action}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>{children}</p>
        {champs?.(tente)}
        <Liste
          libelle="Motif" required value={choix} erreur={tente && !choix ? "Choisissez un motif dans la liste." : null}
          onChange={(e) => setChoix(e.target.value)}
        >
          <option value="">Sélectionner un motif…</option>
          {[...motifs, LIBRE].map((m) => <option key={m}>{m}</option>)}
        </Liste>
        {choix === LIBRE && (
          <ZoneTexte
            libelle="Précisez le motif" required rows={3} value={libre} onChange={(e) => setLibre(e.target.value)}
            erreur={tente && !libre.trim() ? `Expliquez ce qui pose problème. Exemple : ${exemple}` : null}
          />
        )}
        {echec && <Message ton="danger" annonce>{echec}</Message>}
      </div>
    </Fenetre>
  );
}
