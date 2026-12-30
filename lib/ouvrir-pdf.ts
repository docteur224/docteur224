/**
 * Ouvre dans un onglet un PDF composé par le serveur.
 *
 * L'onglet s'ouvre AVANT l'attente réseau : ouvert après, le navigateur le
 * prendrait pour une fenêtre surgissante. Et sans l'option `noopener`, qui rend
 * `null` et empêche de le reprendre : l'onglet resterait vide.
 */
export async function ouvrirPdf(demander: () => Promise<Response>, echec: string): Promise<{ erreur?: string }> {
  const onglet = window.open("", "_blank");
  if (onglet) onglet.opener = null;
  try {
    const reponse = await demander();
    if (!reponse.ok) {
      onglet?.close();
      const corps = await reponse.json().catch(() => ({}));
      return { erreur: corps.erreur ?? echec };
    }
    const url = URL.createObjectURL(await reponse.blob());
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (onglet) onglet.location.href = url;
    else if (!window.open(url, "_blank")) {
      return { erreur: "Le navigateur a bloqué l’ouverture du document. Autorisez les fenêtres de ce site, puis réessayez." };
    }
    return {};
  } catch {
    onglet?.close();
    return { erreur: "Connexion impossible. Vérifiez votre réseau, puis réessayez." };
  }
}
