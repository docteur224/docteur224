import { lireSon } from "@/lib/salle-attente/tv/voix-serveur";

/*
 * Un son d'annonce. L'adresse porte l'empreinte du contenu : elle ne change
 * jamais de sens et se garde sans limite, sur le réseau comme sur la TV
 * (service worker, cache « d224-sons »).
 */
export async function GET(_: Request, { params }: { params: Promise<{ fichier: string }> }) {
  const empreinte = (await params).fichier.match(/^([0-9a-f]{40})\.mp3$/)?.[1];
  const octets = empreinte ? await lireSon(empreinte) : null;
  if (!octets) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(octets, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable" },
  });
}
