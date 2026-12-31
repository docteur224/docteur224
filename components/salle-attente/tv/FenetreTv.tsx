"use client";

import { useState } from "react";
import { Bouton, Message } from "@/components/vitalis/base";
import { Liste } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import type { Journee } from "@/lib/salle-attente/regles";
import { T } from "@/lib/salle-attente/textes";
import { medecinsSurTv } from "@/lib/salle-attente/tv/etat";
import { arreterTv, ouvrirTv, type EtatLien, type Ouverture } from "@/lib/salle-attente/tv/lien";

const D = T.tv.fenetre;

/** Brancher la TV, l'ouvrir, l'arrêter. */
export default function FenetreTv({ journee, tv, onFermer }: { journee: Journee; tv: EtatLien; onFermer: () => void }) {
  const verrou = useVerrou();
  const salles = journee.salles.filter((x) => medecinsSurTv(journee, x.id).length > 0);
  const [salle, setSalle] = useState(tv.salle ?? salles[0]?.id ?? "");
  const [echec, setEchec] = useState<Exclude<Ouverture, "placee" | "a_glisser"> | null>(null);
  const [enCours, setEnCours] = useState(false);
  const enMarche = tv.etat === "active";
  const montres = medecinsSurTv(journee, salle);
  const exclus = journee.medecins.filter((m) => m.salle_id === salle && !montres.includes(m));

  const ouvrir = () => verrou(async () => {
    setEnCours(true);
    const r = await ouvrirTv(salle);
    setEnCours(false);
    if (r === "un_seul_ecran" || r === "bloquee") return setEchec(r);
    notifier(r === "placee" ? D.placee : D.aGlisser);
    onFermer();
  });

  return (
    <Fenetre
      titre={T.tv.afficher} sousTitre={enMarche ? D.enMarche : D.sousTitre} onFermer={onFermer} bloquee={enCours} onEnvoyer={enMarche ? undefined : ouvrir}
      pied={
        <>
          <BoutonFermer disabled={enCours}>{enMarche ? "Fermer" : "Annuler"}</BoutonFermer>
          {enMarche
            ? <Bouton className="vt-texte-danger" onClick={() => { arreterTv(); notifier(D.arretee); onFermer(); }}>{D.arreter}</Bouton>
            : <Bouton type="submit" niveau="principal" enCours={enCours}>{T.tv.afficher}</Bouton>}
        </>
      }
    >
      <div className="vt-pile">
        {!enMarche && salles.length > 1 && (
          <Liste libelle="Salle à montrer" value={salle} onChange={(e) => setSalle(e.target.value)}>
            {salles.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
          </Liste>
        )}
        {!enMarche && (
          <ol className="vt-salle-etapes">{D.etapes.map((e) => <li key={e}>{e}</li>)}</ol>
        )}
        <p className="vt-meta">{D.montre(montres.map((m) => m.nom))}</p>
        {exclus.length > 0 && <p className="vt-meta">{D.exclus(exclus.map((m) => m.nom))}</p>}
        {echec
          ? <Message ton="danger" annonce>{D[echec]}</Message>
          : <Message ton="attente">{D.dupliquer}</Message>}
      </div>
    </Fenetre>
  );
}
