import type { Metadata } from "next";
import { Inter } from "next/font/google";
import CharteLocale from "@/components/site/CharteLocale";
import SuivreCharte from "@/components/site/SuivreCharte";
import "@/components/vitalis/vitalis.css";

/* Police de la console, livrée avec le projet. Fichier variable : un seul
   téléchargement pour les quatre graisses employées. */
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Espace administrateur | Docteur 224",
};

export default function LayoutAdmin({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Couleurs choisies par le titulaire du compte : posées avant le
          premier affichage depuis l'avance locale, puis remises d'accord
          avec la base. Sans choix enregistré, la charte VITALIS vaut. */}
      <CharteLocale />
      <SuivreCharte />
      {/* `vt` porte l'identité VITALIS et l'isole du reste du site ; `vt-pont`
          lui transmet les couleurs personnalisées (voir vitalis.css). */}
      <div className="vt-pont">
        <div className={`vt ${inter.variable}`}>{children}</div>
      </div>
    </>
  );
}
