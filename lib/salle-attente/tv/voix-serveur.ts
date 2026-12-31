import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clientServiceRole } from "@/lib/gardes-serveur";
import type { Sons } from "./annonces";
import { adresseSon, estMp3, TAILLE_MAX_SON } from "./voix";

/* Voix des annonces (migration 0120), côté serveur. L'appelant a vérifié le droit d'écrire. */

const BUCKET = "voix-annonces";
const chemin = (empreinte: string) => `${empreinte}.mp3`;
/** La migration n'est pas encore appliquée : table absente. */
const absente = (code?: string) => code === "PGRST205" || code === "42P01";

/** Complète les sons livrés avec le site par les voix publiées, puis ôte les langues désactivées. */
export async function sonsDeLaPlateforme(livres: Sons): Promise<Sons> {
  const admin = clientServiceRole();
  const [publiees, eteintes] = await Promise.all([
    admin.from("voix_annonces").select("langue, voix_sons(son, empreinte)").eq("publiee", true),
    admin.from("voix_langues").select("langue").eq("active", false),
  ]);
  const erreur = publiees.error ?? eteintes.error;
  if (erreur) {
    if (absente(erreur.code)) return livres;
    throw new Error(`Voix des annonces illisibles : ${erreur.message}`);
  }
  const voix = publiees.data as { langue: string; voix_sons: { son: string; empreinte: string }[] }[];
  const sons: Sons = { ...livres };
  for (const v of voix) for (const s of v.voix_sons) sons[`${v.langue}/${s.son}`] = adresseSon(s.empreinte);
  const muettes = new Set(eteintes.data!.map((x) => x.langue as string));
  return Object.fromEntries(Object.entries(sons).filter(([cle]) => !muettes.has(cle.split("/")[0])));
}

export async function lireSon(empreinte: string): Promise<ArrayBuffer | null> {
  const { data } = await clientServiceRole().storage.from(BUCKET).download(chemin(empreinte));
  return data ? data.arrayBuffer() : null;
}

export async function rangerSon(
  admin: SupabaseClient, voix: string, son: string, octets: Uint8Array, essai: boolean
): Promise<{ empreinte: string } | { erreur: string }> {
  if (octets.length > TAILLE_MAX_SON) return { erreur: "Fichier trop lourd (512 Ko au plus)." };
  if (!estMp3(octets)) return { erreur: "Ce fichier n’est pas un MP3." };
  const empreinte = createHash("sha1").update(octets).digest("hex");
  const depot = await admin.storage.from(BUCKET).upload(chemin(empreinte), octets, { contentType: "audio/mpeg", upsert: true });
  if (depot.error) return { erreur: "Le son n’a pas pu être enregistré. Réessayez." };
  const { data, error } = await admin.rpc("voix_poser_son", { p_voix: voix, p_son: son, p_empreinte: empreinte, p_essai: essai });
  if (error) return { erreur: motif(error) };
  if (data) await effacer(admin, [data as string]);
  return { empreinte };
}

/** Un fichier resté là ne gêne rien : un échec ici n'annule pas le geste. */
export const effacer = (admin: SupabaseClient, empreintes: string[]) =>
  empreintes.length ? admin.storage.from(BUCKET).remove(empreintes.map(chemin)) : null;

/** Les refus voulus par la base sont écrits pour l'écran ; une panne ne l'est pas. */
export const motif = (e: { code?: string; message: string }) =>
  e.code === "23514" || e.code === "P0002" ? e.message : "L’enregistrement a échoué. Réessayez.";
