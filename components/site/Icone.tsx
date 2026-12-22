/**
 * Icônes au trait, dessinées en ligne.
 *
 * Le reste de l'application pose des emoji (☰, 📊, 💊). C'est lisible, mais
 * ça rend mal dans une fiche médicale : le glyphe change d'un système à
 * l'autre, il ne prend pas la couleur du texte, et une ordonnance annoncée
 * par 💊 fait jouet. Ici les icônes suivent `currentColor` et l'épaisseur du
 * trait reste la même partout.
 *
 * Aucune dépendance ajoutée : les tracés sont repris du vocabulaire
 * habituel (style Lucide, licence ISC), redessinés sur la grille 24×24.
 *
 * Décoratives par défaut (`aria-hidden`) : le sens est toujours porté par le
 * texte à côté, ou par l'`aria-label` du bouton qui les contient.
 */

const TRACES = {
  "chevron-gauche": "M15 18l-6-6 6-6",
  "chevron-droite": "M9 6l6 6-6 6",
  telephone:
    "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z",
  plus: "M12 5v14M5 12h14",
  croix: "M6 6l12 12M18 6L6 18",
  coche: "M20 6L9 17l-5-5",
  pouls: "M22 12h-4l-3 9L9 3l-3 9H2",
  gelule: "M10.5 20.5 3.5 13.5a4.95 4.95 0 0 1 7-7l7 7a4.95 4.95 0 0 1-7 7zM8.5 8.5l7 7",
  document: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6",
  crayon: "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z",
  interdit: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M5.6 5.6l12.8 12.8",
  alerte: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01",
  imprimante: "M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z",
  telecharger: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  partager: "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13",
  calendrier: "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18",
  horloge: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2",
  historique: "M3 3v18h18M7 14l3-4 3 3 4-6",
  message: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  envoyer: "M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z",
  loupe: "M11 3a8 8 0 1 0 0 16a8 8 0 0 0 0-16zM21 21l-4.35-4.35",
  utilisateur: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8a4 4 0 1 0 0-8",
  points: "M5 12h.01M12 12h.01M19 12h.01",
  maison: "M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9.5zM9 21v-7h6v7",
  graphique: "M3 3v18h18M8 17v-5M13 17V8M18 17v-9",
  groupe:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  hopital: "M4 21V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v15M3 21h18M9 21v-4h6v4M12 7v4M10 9h4",
  camera: "M23 7l-7 5 7 5V7zM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
  presse_papiers:
    "M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h4",
  "points-verticaux": "M12 5h.01M12 12h.01M12 19h.01",
  livre: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5M9 2v8l2.5-2L14 10V2",
  agrandir: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7",
  sourire: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M8 14s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01",
  trombone: "M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.9-2.8l8.5-8.5",
  onde: "M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4",
  corbeille: "M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6",
  lecture: "M7 4l13 8-13 8z",
  pause: "M8 5v14M16 5v14",
  arret: "M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
  reduire: "M20 10h-6V4M4 14h6v6M14 10l7-7M3 21l7-7",
} as const;

export type NomIcone = keyof typeof TRACES;

export default function Icone({
  nom,
  taille = 16,
  epaisseur = 2,
  className,
}: {
  nom: NomIcone;
  taille?: number;
  epaisseur?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      focusable="false"
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={epaisseur}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d={TRACES[nom]} />
    </svg>
  );
}
