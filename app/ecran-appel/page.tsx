import type { Metadata } from "next";
import EcranAppel from "@/components/salle-attente/tv/EcranAppel";
import type { Sons } from "@/lib/salle-attente/tv/annonces";
import { sonsPresents } from "@/lib/salle-attente/tv/sons-serveur";
import { sonsDeLaPlateforme } from "@/lib/salle-attente/tv/voix-serveur";

export const metadata: Metadata = { title: "Écran d’appel", robots: { index: false, follow: false } };
/* Refaite dès qu'une voix change (app/api/admin/voix) ; l'heure n'est qu'un filet. */
export const revalidate = 3600;

/** L'écran de la TV, vide : tout vient de la page de l'accueil. Il ne porte que la liste des sons. */
export default async function PageEcranAppel() {
  return <EcranAppel sons={await sons()} />;
}

/** Base muette : la compilation continue sans elle ; en ligne, la page précédente reste servie. */
async function sons(): Promise<Sons> {
  const livres = sonsPresents();
  try {
    return await sonsDeLaPlateforme(livres);
  } catch (e) {
    if (process.env.NEXT_PHASE === "phase-production-build") return livres;
    throw e;
  }
}
