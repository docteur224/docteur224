import type { Metadata } from "next";
import EcranAppel from "@/components/salle-attente/tv/EcranAppel";
import { sonsPresents } from "@/lib/salle-attente/tv/sons-serveur";

export const metadata: Metadata = { title: "Écran d’appel", robots: { index: false, follow: false } };

/** L'écran de la TV. Préparé à la compilation et vide : tout vient de la page de l'accueil. */
export default function PageEcranAppel() {
  return <EcranAppel sons={sonsPresents()} />;
}
