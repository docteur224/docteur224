import { Inter } from "next/font/google";
import CharteLocale from "@/components/site/CharteLocale";
import SuivreCharte from "@/components/site/SuivreCharte";
import "@/components/vitalis/vitalis.css";

/* Livrée avec le projet. Fichier variable : un seul téléchargement pour les
   quatre graisses employées. */
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

/** À poser dans le `layout.tsx` d'un espace VITALIS, et là seulement. */
export default function CadreVitalis({ confort, children }: {
  /** Textes et boutons plus grands au doigt : l'espace patient. */
  confort?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      {/* Couleurs choisies par le titulaire du compte : posées avant le
          premier affichage depuis l'avance locale, puis remises d'accord
          avec la base. Sans choix enregistré, la charte VITALIS vaut. */}
      <CharteLocale />
      <SuivreCharte />
      <IdentiteVitalis confort={confort}>{children}</IdentiteVitalis>
    </>
  );
}

/**
 * La classe seule, pour une page convertie dans un espace qui ne l'est pas
 * encore en entier : son layout pose déjà la charte.
 */
export function IdentiteVitalis({ confort, children }: { confort?: boolean; children: React.ReactNode }) {
  return (
    // `vt` porte l'identité VITALIS et l'isole du reste du site ; `vt-pont`
    // lui transmet les couleurs personnalisées (voir vitalis.css).
    <div className="vt-pont">
      <div className={`vt${confort ? " vt-confort" : ""} ${inter.variable}`}>{children}</div>
    </div>
  );
}
