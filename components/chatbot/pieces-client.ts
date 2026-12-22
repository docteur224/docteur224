import { reconnaitre, TAILLE_MAX_PIECE, type PieceJointe } from "@/lib/chatbot/pieces";

/** Une pièce choisie, pas encore envoyée. `url` est locale, à libérer. */
export interface PieceLocale extends PieceJointe {
  fichier: Blob;
  url: string;
}

const COTE_MAX = 1600;

/** Photo de téléphone → JPEG léger. Efface au passage la position GPS. */
async function alleger(fichier: File): Promise<Blob | null> {
  try {
    const image = await createImageBitmap(fichier, { imageOrientation: "from-image" });
    const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
    const toile = document.createElement("canvas");
    toile.width = Math.round(image.width * echelle);
    toile.height = Math.round(image.height * echelle);
    const dessin = toile.getContext("2d");
    if (!dessin) return null;
    dessin.fillStyle = "#fff"; // un PNG transparent deviendrait noir
    dessin.fillRect(0, 0, toile.width, toile.height);
    dessin.drawImage(image, 0, 0, toile.width, toile.height);
    image.close();
    return await new Promise((r) => toile.toBlob(r, "image/jpeg", 0.82));
  } catch {
    return null;
  }
}

export async function preparerFichier(fichier: File): Promise<PieceLocale | { erreur: string }> {
  const type = reconnaitre(new Uint8Array(await fichier.slice(0, 16).arrayBuffer()));
  if (!type || type.genre === "vocal") {
    return { erreur: "Format non accepté. Envoyez une photo (JPG, PNG, WebP) ou un PDF." };
  }
  let contenu: Blob = fichier;
  let nom = fichier.name;
  if (type.genre === "image") {
    const leger = await alleger(fichier);
    if (!leger) return { erreur: "Cette image est illisible. Essayez-en une autre." };
    contenu = leger;
    nom = nom.replace(/\.\w+$/, "") + ".jpg";
  }
  if (contenu.size > TAILLE_MAX_PIECE) return { erreur: "Fichier trop lourd (4 Mo au plus)." };
  return { genre: type.genre, nom, duree: null, fichier: contenu, url: URL.createObjectURL(contenu) };
}
