"use client";

import { Bouton, Message } from "@/components/vitalis/base";
import { T } from "@/lib/salle-attente/textes";
import { arreterTv, type EtatLien } from "@/lib/salle-attente/tv/lien";

/** La TV montre-t-elle vraiment les appels ? Débranchée ou dupliquée, elle ne compte pas. */
export const tvEnMarche = (tv: EtatLien): boolean => tv.etat === "active" && tv.presence?.etendu !== false;

/** Ce qui demande un geste à l'accueil. Sans TV choisie, ou quand tout va bien : rien. */
export default function BandeauTv({ tv, ouvrir }: { tv: EtatLien; ouvrir: () => void }) {
  if (!tv.salle || tv.etat === "attente") return null;
  const arreter = <Bouton petit onClick={arreterTv}>{T.tv.sansTv}</Bouton>;
  if (tv.etat === "perdue") {
    return (
      <Message
        ton="danger" annonce titre={T.tv.perdue.titre}
        action={<div className="vt-rangee"><Bouton petit onClick={ouvrir}>{T.tv.rouvrir}</Bouton>{arreter}</div>}
      >
        {T.tv.perdue.texte}
      </Message>
    );
  }
  if (tv.presence?.etendu === false) {
    return <Message ton="danger" annonce titre={T.tv.debranchee.titre} action={arreter}>{T.tv.debranchee.texte}</Message>;
  }
  if (tv.presence?.son === "a_demarrer") return <Message ton="attente" annonce>{T.tv.aDemarrer}</Message>;
  return null;
}
