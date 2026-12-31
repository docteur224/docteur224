import type { EntreeMenu } from "@/components/vitalis/coquille";
import {
  Armchair, CircleUser, Hospital, LayoutDashboard, Settings, Stethoscope, TrendingUp, Wallet,
} from "@/components/vitalis/icones";

/** Menu conforme à la spec C.6 : mêmes pages, même ordre, mêmes sections qu'avant la refonte. */
export const MENU_ETABLISSEMENT: EntreeMenu[] = [
  // Pilotage : la charge de l'établissement, ce qu'on regarde au jour le jour.
  { href: "/espace-etablissement", icone: LayoutDashboard, label: "Tableau de bord", section: "Pilotage" },
  { href: "/espace-etablissement/medecins", icone: Stethoscope, label: "Médecins", section: "Pilotage" },
  { href: "/espace-etablissement/statistiques", icone: TrendingUp, label: "Statistiques", section: "Pilotage" },
  // Gestion : la fiche de l'établissement et son abonnement.
  { href: "/espace-etablissement/informations", icone: Hospital, label: "Informations", section: "Gestion" },
  { href: "/espace-etablissement/salle-attente", icone: Armchair, label: "Salle d’attente", section: "Gestion" },
  { href: "/espace-etablissement/abonnement", icone: Wallet, label: "Abonnement", section: "Gestion" },
  { href: "/espace-etablissement/compte", icone: Settings, label: "Compte et paramètres", section: "Compte" },
  { href: "/espace-etablissement/mon-compte", icone: CircleUser, label: "Mon compte", section: "Compte" },
];
