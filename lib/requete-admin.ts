/** Appelle une route de la console. Rend les données, ou un message à afficher. */
export async function requeteAdmin<T = unknown>(
  adresse: string,
  methode: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
  corps?: unknown
): Promise<{ donnees?: T; erreur?: string; statut?: number }> {
  const rep = await fetch(adresse, {
    method: methode,
    cache: "no-store",
    ...(corps instanceof FormData
      ? { body: corps }
      : corps !== undefined
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }
        : {}),
  }).catch(() => null);
  if (!rep) return { erreur: "Connexion impossible. Vérifiez votre réseau." };
  if (rep.ok && rep.headers.get("content-type")?.startsWith("audio/")) return { donnees: (await rep.blob()) as T };
  const d = await rep.json().catch(() => null);
  return rep.ok ? { donnees: d as T } : { erreur: d?.erreur ?? "L’opération a échoué. Réessayez.", statut: rep.status };
}
