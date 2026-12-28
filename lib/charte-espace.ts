"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { CHARTE_DEFAUT, construireCharte, normaliserHex } from "@/lib/charte-couleurs";
import { ecrireCharteDuCompte } from "@/lib/charte-compte";
import { analyser, instantane, instantaneServeur, sAbonner, type Charte } from "@/lib/charte-stockage";
import { accentPlusSombre, controlerCharte, verdictGlobal } from "@/lib/lisibilite";

/*
 * « Couleurs de mon espace » : l'état du réglage, sans son habillage. Les
 * espaces connectés et la console d'administration l'affichent chacun à leur
 * façon ; ce qui s'enregistre, et quand, n'est écrit qu'ici.
 */

const memes = (a: Charte, b: Charte) =>
  normaliserHex(a.principale) === normaliserHex(b.principale) && normaliserHex(a.accent) === normaliserHex(b.accent);

/** `origine` : les couleurs de l'espace quand le compte n'en a pas choisi. */
export function useCharteEspace(origine: Charte = CHARTE_DEFAUT, { nettes = false } = {}) {
  // La charte enregistrée fait foi ; l'essai en cours se pose par-dessus.
  // Lue par useSyncExternalStore plutôt que recopiée dans un état au montage :
  // le stockage est extérieur à React, et cette voie-là reste juste au rendu
  // serveur comme après coup, sans rendu intermédiaire à la mauvaise couleur.
  const brut = useSyncExternalStore(sAbonner, instantane, instantaneServeur);
  const enregistree = useMemo(() => analyser(brut) ?? origine, [brut, origine]);

  const [essai, setEssai] = useState<Charte | null>(null);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const charte = essai ?? enregistree;

  const lecture = useMemo(() => {
    const controles = controlerCharte(charte.principale, charte.accent, { nettes });
    return {
      palette: construireCharte(charte.principale, charte.accent) as Record<string, string>,
      controles,
      verdict: verdictGlobal(controles),
      accentSombre: accentPlusSombre(charte.principale, charte.accent),
    };
  }, [charte, nettes]);

  const valide = normaliserHex(charte.principale) !== null && normaliserHex(charte.accent) !== null;
  const modifie = !memes(charte, enregistree);

  // La base d'abord, l'avance locale ensuite : c'est l'écriture distante qui
  // décide, et un échec ne doit pas laisser l'écran affirmer le contraire.
  async function appliquer(voulue: Charte | null, succes: string) {
    setEnCours(true);
    setMessage(null);
    // Le rejet est rattrapé ici et pas seulement l'échec annoncé : réseau
    // coupé ou session expirée lèvent une exception, et sans ce filet le
    // bouton resterait indéfiniment sur « Enregistrement… ».
    const ok = await ecrireCharteDuCompte(voulue).catch(() => false);
    setEnCours(false);
    if (!ok) {
      setMessage({ texte: "Enregistrement impossible. Vérifiez votre connexion.", erreur: true });
      return;
    }
    setEssai(null); // l'essai devient la charte du compte
    setMessage({ texte: succes, erreur: false });
  }

  return {
    charte, enCours, message, ...lecture,
    problemes: lecture.controles.filter((c) => c.verdict !== "lisible"),
    choisir: (partie: Partial<Charte>) => {
      setEssai((p) => ({ ...(p ?? enregistree), ...partie }));
      setMessage(null);
    },
    enregistrer: () => appliquer(memes(charte, origine) ? null : charte, "Couleurs enregistrées."),
    retablir: () => appliquer(null, "Couleurs d’origine rétablies."),
    // Une charte illisible ne s'enregistre pas : l'avertissement seul
    // laisserait des comptes bloqués sur une interface inutilisable, sans
    // pouvoir retrouver le bouton qui l'en sortirait.
    peutEnregistrer: valide && lecture.verdict !== "illisible" && modifie && !enCours,
    peutRetablir: !enCours && !(memes(charte, origine) && memes(enregistree, origine)),
  };
}
