import type { SupabaseClient } from "@supabase/supabase-js";
import { DUREE_MAX_VOCAL, lireTranche, nettoyerNom, reconnaitre, TAILLE_MAX_PIECE, type GenrePiece, type PieceJointe } from "./pieces";

/*
 * Dépôt et lecture des fichiers du chatbot. SERVEUR UNIQUEMENT : le bucket
 * n'a aucune policy, l'appelant doit avoir vérifié l'accès au fil.
 */

const BUCKET = "chatbot";
/** Plafonds sur 24 heures : sans eux, un robot remplirait le stockage. */
const MAX_PAR_VISITEUR = 15;
const MAX_PAR_JOUR = 300;

export const CHAMPS_PIECE = "piece_genre, piece_nom, piece_duree";
export interface ColonnesPiece {
  piece_genre: GenrePiece | null;
  piece_nom: string | null;
  piece_duree: number | null;
}
export const versPiece = (l: ColonnesPiece): PieceJointe | null =>
  l.piece_genre ? { genre: l.piece_genre, nom: l.piece_nom ?? "Fichier", duree: l.piece_duree } : null;

export interface FichierRecu extends PieceJointe {
  octets: Uint8Array;
  mime: string;
  extension: string;
}

export async function controlerFichier(fichier: File, duree: unknown): Promise<FichierRecu | { erreur: string }> {
  if (fichier.size > TAILLE_MAX_PIECE) return { erreur: "Fichier trop lourd (4 Mo au plus)." };
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const type = reconnaitre(octets);
  if (!type) return { erreur: "Format non accepté. Envoyez une photo (JPG, PNG, WebP) ou un PDF." };
  const secondes = Math.round(Number(duree));
  return {
    ...type,
    octets,
    nom: type.genre === "vocal" ? "Message vocal" : nettoyerNom(fichier.name, `fichier.${type.extension}`),
    duree: type.genre === "vocal" && secondes > 0 ? Math.min(secondes, DUREE_MAX_VOCAL) : null,
  };
}

export async function plafondPieces(admin: SupabaseClient, visiteurHash: string): Promise<"ok" | "atteint" | "panne"> {
  const depuis = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [jour, visiteur] = await Promise.all([
    admin
      .from("chatbot_messages")
      .select("id", { count: "exact", head: true })
      .not("piece_path", "is", null)
      .gte("cree_le", depuis),
    admin
      .from("chatbot_messages")
      .select("id, chatbot_conversations!inner(visiteur_hash)", { count: "exact", head: true })
      .not("piece_path", "is", null)
      .gte("cree_le", depuis)
      .eq("chatbot_conversations.visiteur_hash", visiteurHash),
  ]);
  if (jour.error || visiteur.error) return "panne";
  return (jour.count ?? 0) >= MAX_PAR_JOUR || (visiteur.count ?? 0) >= MAX_PAR_VISITEUR ? "atteint" : "ok";
}

/** Rend les colonnes à écrire avec le message, ou null si le dépôt échoue. */
export async function deposer(admin: SupabaseClient, conversationId: string, f: FichierRecu) {
  // Le nom d'origine peut en dire long : il n'entre pas dans le chemin.
  const chemin = `${conversationId}/${crypto.randomUUID()}.${f.extension}`;
  const { error } = await admin.storage.from(BUCKET).upload(chemin, f.octets, { contentType: f.mime });
  if (error) return null;
  return { piece_path: chemin, piece_genre: f.genre, piece_type: f.mime, piece_nom: f.nom, piece_duree: f.duree };
}

export const retirer = (admin: SupabaseClient, chemins: string[]) => admin.storage.from(BUCKET).remove(chemins);

/** Une pièce, désignée par le rang de son message. */
export async function trouverPiece(admin: SupabaseClient, requete: Request) {
  const rang = Number(new URL(requete.url).searchParams.get("rang"));
  if (!Number.isSafeInteger(rang) || rang <= 0) return null;
  const { data } = await admin
    .from("chatbot_messages")
    .select("conversation_id, piece_path, piece_type, piece_nom")
    .eq("rang", rang)
    .not("piece_path", "is", null)
    .maybeSingle();
  return data as { conversation_id: string; piece_path: string; piece_type: string; piece_nom: string } | null;
}

/**
 * Sert le fichier lui-même plutôt qu'une adresse signée : une telle adresse
 * s'ouvre par quiconque la reçoit, celle-ci redemande le droit à chaque fois.
 */
export async function servirPiece(
  admin: SupabaseClient,
  piece: { piece_path: string; piece_type: string; piece_nom: string },
  requete: Request
): Promise<Response> {
  const { data } = await admin.storage.from(BUCKET).download(piece.piece_path);
  if (!data) return new Response(null, { status: 404 });
  const octets = new Uint8Array(await data.arrayBuffer());
  const disposition = piece.piece_type === "application/pdf" ? "attachment" : "inline";
  const entetes: Record<string, string> = {
    "Content-Type": piece.piece_type,
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(piece.piece_nom).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
    "Cache-Control": "private, no-store",
    "Accept-Ranges": "bytes",
  };
  const tranche = lireTranche(requete.headers.get("range"), octets.length);
  if (tranche === "invalide") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${octets.length}` } });
  }
  if (!tranche) return new Response(octets, { headers: entetes });
  return new Response(octets.slice(tranche.debut, tranche.fin + 1), {
    status: 206,
    headers: { ...entetes, "Content-Range": `bytes ${tranche.debut}-${tranche.fin}/${octets.length}` },
  });
}
