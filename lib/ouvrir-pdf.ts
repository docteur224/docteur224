const BLOQUE = "Le navigateur a bloqué l’ouverture du document. Autorisez les fenêtres de ce site, puis réessayez.";
const RESEAU = "Connexion impossible. Vérifiez votre réseau, puis réessayez.";

/**
 * Ouvre dans un onglet un document dont l'adresse n'existe qu'une fois demandée.
 *
 * L'onglet s'ouvre AVANT l'attente réseau : ouvert après, le navigateur le
 * prendrait pour une fenêtre surgissante. Et sans l'option `noopener`, qui rend
 * `null` et empêche de le reprendre : l'onglet resterait vide.
 */
export async function ouvrirDocument(
  demander: () => Promise<{ url?: string; erreur?: string }>, echec: string
): Promise<{ erreur?: string }> {
  const onglet = window.open("", "_blank");
  if (onglet) onglet.opener = null;
  const { url, erreur } = await demander().catch(() => ({ url: undefined, erreur: RESEAU }));
  if (!url) {
    onglet?.close();
    return { erreur: erreur ?? echec };
  }
  if (onglet) onglet.location.href = url;
  else if (!window.open(url, "_blank")) return { erreur: BLOQUE };
  return {};
}

/** Un PDF composé par le serveur, tenu en mémoire le temps que l'onglet le lise. */
export function urlTemporaire(pdf: Blob): string {
  const url = URL.createObjectURL(pdf);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return url;
}

/** Ouvre dans un onglet un PDF composé par le serveur. */
export function ouvrirPdf(demander: () => Promise<Response>, echec: string): Promise<{ erreur?: string }> {
  return ouvrirDocument(async () => {
    const reponse = await demander();
    if (reponse.ok) return { url: urlTemporaire(await reponse.blob()) };
    const corps = await reponse.json().catch(() => ({}));
    return { erreur: corps.erreur };
  }, echec);
}
