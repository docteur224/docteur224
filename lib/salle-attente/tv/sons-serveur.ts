import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Sons } from "@/lib/salle-attente/tv/annonces";
import { LANGUES } from "@/lib/salle-attente/tv/etat";

/**
 * Les enregistrements présents dans `public/sons`, relevés à la compilation. La
 * TV ne demande ainsi jamais un fichier absent. La version change avec le
 * contenu : un son refait remplace l'ancien gardé sur l'appareil.
 */
export function sonsPresents(): Sons {
  const sons: Sons = {};
  for (const langue of LANGUES) {
    const dossier = path.join(process.cwd(), "public", "sons", langue);
    if (!existsSync(dossier)) continue;
    for (const fichier of readdirSync(dossier)) {
      if (!/^(ticket|cabinet)-\d{2,3}\.mp3$/.test(fichier)) continue;
      const octets = readFileSync(path.join(dossier, fichier));
      sons[`${langue}/${fichier.slice(0, -4)}`] = createHash("sha1").update(octets).digest("hex").slice(0, 8);
    }
  }
  return sons;
}
