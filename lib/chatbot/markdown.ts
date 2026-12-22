/*
 * Le sous-ensemble de Markdown que l'assistant emploie : gras, liens, listes.
 *
 * Rend une STRUCTURE, jamais du HTML : c'est React qui échappe. Un lien n'est
 * actif que s'il reste sur le site ; un modèle qu'on aurait trompé ne peut
 * donc pas envoyer un visiteur ailleurs, l'adresse s'affiche en texte.
 */

export type Fragment =
  | { type: "texte"; texte: string }
  | { type: "gras"; texte: string }
  | { type: "lien"; texte: string; href: string };

export type Bloc =
  | { type: "paragraphe"; lignes: Fragment[][] }
  | { type: "liste"; ordonnee: boolean; elements: Fragment[][] };

/** Chemin interne, hors API. « //site » et « /\site » sortiraient du domaine. */
export function lienInterne(href: string): boolean {
  return /^\/(?![/\\])[^\s\\]*$/.test(href) && !/^\/api(\/|$)/.test(href);
}

export function lireFragments(texte: string): Fragment[] {
  const fragments: Fragment[] = [];
  const motif = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^()\s]+)\)/g;
  let position = 0;
  for (const m of texte.matchAll(motif)) {
    if (m.index > position) fragments.push({ type: "texte", texte: texte.slice(position, m.index) });
    if (m[1] !== undefined) {
      // Un lien peut être en gras : « **[Dr X](/medecin/…)** ».
      const dedans = lireFragments(m[1]);
      if (dedans.some((f) => f.type === "lien")) fragments.push(...dedans);
      else fragments.push({ type: "gras", texte: m[1] });
    } else if (lienInterne(m[3])) fragments.push({ type: "lien", texte: m[2], href: m[3] });
    else fragments.push({ type: "texte", texte: `${m[2]} (${m[3]})` });
    position = m.index + m[0].length;
  }
  if (position < texte.length) fragments.push({ type: "texte", texte: texte.slice(position) });
  return fragments;
}

export function lireBlocs(texte: string): Bloc[] {
  const blocs: Bloc[] = [];
  let ouvert = false; // le dernier bloc accepte-t-il encore des lignes ?
  for (const brute of texte.split(/\r?\n/)) {
    const ligne = brute.trim();
    if (!ligne) {
      ouvert = false;
      continue;
    }
    const puce = ligne.match(/^(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    const dernier = blocs[blocs.length - 1];
    if (puce) {
      const ordonnee = puce[1] !== undefined;
      // Une ligne vide entre deux puces ne coupe pas la liste.
      if (dernier?.type === "liste" && dernier.ordonnee === ordonnee) {
        dernier.elements.push(lireFragments(puce[2]));
      } else blocs.push({ type: "liste", ordonnee, elements: [lireFragments(puce[2])] });
      ouvert = true;
      continue;
    }
    const fragments = lireFragments(ligne.replace(/^#{1,6}\s+/, ""));
    if (ouvert && dernier?.type === "paragraphe") dernier.lignes.push(fragments);
    else if (ouvert && dernier?.type === "liste") {
      // Suite indentée d'une puce.
      dernier.elements[dernier.elements.length - 1].push({ type: "texte", texte: " " }, ...fragments);
    } else blocs.push({ type: "paragraphe", lignes: [fragments] });
    ouvert = true;
  }
  return blocs;
}

/**
 * En cours d'écriture, retire un lien ou un gras pas encore refermé : sans
 * cela, « [Voir la fiche](/medecin/47a2… » clignote à l'écran.
 */
export function sansFinIncomplete(texte: string): string {
  const net = texte.replace(/\[[^\]\n]*$|\[[^\]\n]*\]\([^)\n]*$|\[[^\]\n]*\]$/, "");
  return (net.match(/\*\*/g)?.length ?? 0) % 2 ? net.replace(/\*\*(?!.*\*\*)/, "") : net;
}
