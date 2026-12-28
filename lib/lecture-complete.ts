/*
 * Lecture d'une table entière.
 *
 * L'API plafonne chaque réponse à 1 000 lignes, sans erreur ni avertissement :
 * une liste plus longue arrive tronquée. On lit donc page par page.
 *
 * La requête doit finir par un tri sur une clé unique (`.order("id")`) : sans
 * lui, une ligne peut sauter ou se répéter d'une page à l'autre.
 */

export const PAGE_LECTURE = 1000;

export async function lireTout<T>(
  page: (de: number, a: number) => PromiseLike<{ data: unknown; error: unknown }>
): Promise<T[]> {
  const lignes: T[] = [];
  for (;;) {
    const { data, error } = await page(lignes.length, lignes.length + PAGE_LECTURE - 1);
    if (error) throw error;
    const lot = (data ?? []) as T[];
    lignes.push(...lot);
    if (lot.length < PAGE_LECTURE) return lignes;
  }
}
