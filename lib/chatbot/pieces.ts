/*
 * Pièces jointes et vocaux : ce qui est accepté. Partagé entre le widget et
 * le serveur, sans dépendance.
 */

export type GenrePiece = "image" | "document" | "vocal";

export interface PieceJointe {
  genre: GenrePiece;
  nom: string;
  /** Secondes, vocal seulement. */
  duree: number | null;
}

/** Vercel refuse les corps de plus de 4,5 Mo : rester nettement en dessous. */
export const TAILLE_MAX_PIECE = 4 * 1024 * 1024;
export const DUREE_MAX_VOCAL = 120;

/** `null` si le fichier n'est pas d'un type accepté. */
export function reconnaitre(octets: Uint8Array): { genre: GenrePiece; mime: string; extension: string } | null {
  const texte = (debut: number, fin: number) => String.fromCharCode(...octets.subarray(debut, fin));
  const commence = (...o: number[]) => o.every((v, i) => octets[i] === v);
  // Le type annoncé par le navigateur se falsifie ; la signature décide.
  if (commence(0xff, 0xd8, 0xff)) return { genre: "image", mime: "image/jpeg", extension: "jpg" };
  if (commence(0x89, 0x50, 0x4e, 0x47)) return { genre: "image", mime: "image/png", extension: "png" };
  if (texte(0, 4) === "RIFF" && texte(8, 12) === "WEBP") return { genre: "image", mime: "image/webp", extension: "webp" };
  if (texte(0, 5) === "%PDF-") return { genre: "document", mime: "application/pdf", extension: "pdf" };
  if (commence(0x1a, 0x45, 0xdf, 0xa3)) return { genre: "vocal", mime: "audio/webm", extension: "webm" };
  if (texte(0, 4) === "OggS") return { genre: "vocal", mime: "audio/ogg", extension: "ogg" };
  // « ftyp » ouvre aussi les photos HEIC et AVIF, que l'on n'accepte pas.
  if (texte(4, 8) === "ftyp" && !/^(hei|hev|mif|msf|avi)/.test(texte(8, 12))) {
    return { genre: "vocal", mime: "audio/mp4", extension: "m4a" };
  }
  return null;
}

/** Nom affichable : ni chemin, ni caractère de contrôle ou d'inversion du sens. */
export function nettoyerNom(nom: string, secours: string): string {
  const propre = nom
    .split(/[\\/]/)
    .pop()!
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim();
  if (propre.length <= 120) return propre || secours;
  const extension = propre.match(/\.\w{1,5}$/)?.[0] ?? "";
  return propre.slice(0, 119 - extension.length) + "…" + extension;
}

export const formaterDuree = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Ce qui remplace un fichier là où seul du texte passe (aperçu, historique de l'IA). */
export function decrirePiece(p: PieceJointe): string {
  if (p.genre === "vocal") return p.duree ? `Message vocal (${formaterDuree(p.duree)})` : "Message vocal";
  return p.genre === "image" ? "Image" : p.nom;
}

/** Tranche demandée par un lecteur audio : iPhone refuse de lire sans elle. */
export function lireTranche(entete: string | null, taille: number): { debut: number; fin: number } | "invalide" | null {
  const m = entete?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  const debut = m[1] ? Number(m[1]) : Math.max(taille - Number(m[2]), 0);
  const fin = m[1] && m[2] ? Math.min(Number(m[2]), taille - 1) : taille - 1;
  return debut > fin || debut >= taille ? "invalide" : { debut, fin };
}
