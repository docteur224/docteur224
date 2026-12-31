/*
 * ElevenLabs, côté SERVEUR seulement : la clé n'atteint jamais le navigateur.
 * Il ne sert qu'à fabriquer les sons. Pendant les appels, rien n'en dépend.
 */
const ADRESSE = process.env.ELEVENLABS_URL || "https://api.elevenlabs.io";
/** Ce modèle accepte qu'on impose la langue : sans cela, « Ticket six » peut partir en anglais. */
const MODELE = "eleven_flash_v2_5";

export const cleElevenLabs = () => !!process.env.ELEVENLABS_API_KEY;

export interface ModeleVoix { id: string; nom: string; detail: string }
type Reponse<T> = { valeur: T } | { erreur: string };

async function demander(chemin: string, corps?: unknown): Promise<Reponse<Response>> {
  const rep = await fetch(`${ADRESSE}${chemin}`, {
    method: corps ? "POST" : "GET",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!, ...(corps ? { "Content-Type": "application/json" } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  }).catch(() => null);
  if (!rep) return { erreur: "ElevenLabs ne répond pas. Réessayez dans un instant." };
  if (rep.ok) return { valeur: rep };
  const detail = (await rep.json().catch(() => null))?.detail;
  const code = `${detail?.status ?? ""} ${detail?.code ?? ""}`;
  if (code.includes("quota_exceeded")) return { erreur: "Le crédit ElevenLabs est épuisé. Les sons déjà créés sont gardés." };
  if (code.includes("missing_permissions")) return { erreur: "La clé ElevenLabs n’a pas les autorisations nécessaires : synthèse vocale, lecture des voix, lecture du compte." };
  if (rep.status === 401) return { erreur: "ElevenLabs refuse la clé. Vérifiez ELEVENLABS_API_KEY." };
  if (rep.status === 402) return { erreur: "Cette voix demande un abonnement ElevenLabs payant. Choisissez-en une autre." };
  if (rep.status === 429) return { erreur: "ElevenLabs reçoit trop de demandes. Reprenez dans une minute." };
  return { erreur: "ElevenLabs a refusé la demande. Essayez une autre voix." };
}

/** Compte gratuit : pas d'usage commercial. Une formule illisible est tenue pour gratuite. */
export async function compteGratuit(): Promise<Reponse<boolean>> {
  const r = await demander("/v1/user/subscription");
  if ("erreur" in r) return r;
  const formule = (await r.valeur.json().catch(() => null))?.tier;
  return { valeur: typeof formule !== "string" || formule === "free" };
}

export async function listerModeles(): Promise<Reponse<ModeleVoix[]>> {
  const r = await demander("/v2/voices?page_size=100");
  if ("erreur" in r) return r;
  const lu = await r.valeur.json().catch(() => null);
  const voix = (lu?.voices ?? []) as { voice_id: string; name: string; labels?: Record<string, string> }[];
  return {
    valeur: voix.map((v) => ({
      id: v.voice_id, nom: v.name,
      detail: [{ female: "femme", male: "homme" }[v.labels?.gender ?? ""], v.labels?.language].filter(Boolean).join(", "),
    })),
  };
}

export const estModele = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9]{8,60}$/.test(v);

export async function dire(modele: string, texte: string): Promise<Reponse<Uint8Array<ArrayBuffer>>> {
  const r = await demander(`/v1/text-to-speech/${modele}?output_format=mp3_44100_64`, {
    text: texte, model_id: MODELE, language_code: "fr",
    // Très stable : tous ces sons courts doivent garder le même ton.
    voice_settings: { stability: 0.8, similarity_boost: 0.8 },
  });
  return "erreur" in r ? r : { valeur: new Uint8Array(await r.valeur.arrayBuffer()) };
}
