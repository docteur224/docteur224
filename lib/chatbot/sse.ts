export interface EvenementSSE {
  nom: string;
  donnees: Record<string, unknown>;
}

/**
 * Découpe un flux SSE. Les paquets réseau ne respectent pas les limites des
 * évènements : le reste incomplet est gardé pour l'appel suivant.
 */
export function creerLecteurSSE(): (paquet: string) => EvenementSSE[] {
  let reste = "";
  return (paquet) => {
    reste += paquet;
    const blocs = reste.split("\n\n");
    reste = blocs.pop() ?? "";
    return blocs.flatMap((bloc) => {
      const lignes = bloc.split("\n");
      const nom = lignes.find((l) => l.startsWith("event: "))?.slice(7);
      const brut = lignes.find((l) => l.startsWith("data: "))?.slice(6);
      if (!nom) return [];
      try {
        return [{ nom, donnees: brut ? JSON.parse(brut) : {} }];
      } catch {
        return [];
      }
    });
  };
}
