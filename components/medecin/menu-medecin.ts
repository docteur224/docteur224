import type { EntreeMenu } from "@/components/vitalis/coquille";
import {
  Armchair, Calendar, CircleUser, Clock, KeyRound, LayoutDashboard, Mail, MessageSquare, ScrollText, Star, TrendingUp, UserCog, Users, UserX, Wallet,
} from "@/components/vitalis/icones";

/** Au menu si la salle est ouverte, ou si le médecin peut l'ouvrir lui-même (MedecinShell). */
export const SALLE_MEDECIN = "/espace-medecin/salle-attente";

/**
 * Les pages de l'espace médecin, dans l'ordre et les cinq sections d'avant la
 * refonte. `medecinSeul` : masquée aux assistant(e)s, et fermée par
 * `reserveAuMedecin` sur la page elle-même.
 */
export const MENU_MEDECIN: (EntreeMenu & { medecinSeul?: boolean })[] = [
  { href: "/espace-medecin", icone: LayoutDashboard, label: "Tableau de bord", section: "Au quotidien" },
  { href: "/espace-medecin/agenda", icone: Calendar, label: "Mon agenda", section: "Au quotidien" },
  { href: SALLE_MEDECIN, icone: Armchair, label: "Salle d’attente", section: "Au quotidien", medecinSeul: true },
  { href: "/espace-medecin/patients", icone: Users, label: "Mes patients", section: "Au quotidien", sousPages: true },
  { href: "/espace-medecin/suivi-absence", icone: UserX, label: "Suivi d’absence", section: "Au quotidien" },
  { href: "/espace-medecin/messages", icone: MessageSquare, label: "Messages", section: "Échanges" },
  { href: "/espace-medecin/correspondance", icone: Mail, label: "Correspondance", section: "Échanges" },
  { href: "/espace-medecin/disponibilites", icone: Clock, label: "Mes disponibilités", section: "Mon cabinet" },
  { href: "/espace-medecin/avis", icone: Star, label: "Avis et notes", section: "Mon cabinet" },
  { href: "/espace-medecin/statistiques", icone: TrendingUp, label: "Statistiques", section: "Mon cabinet" },
  { href: "/espace-medecin/equipe", icone: UserCog, label: "Mes assistant(e)s", section: "Mon cabinet", medecinSeul: true },
  { href: "/espace-medecin/abonnement", icone: Wallet, label: "Mon abonnement", section: "Facturation", medecinSeul: true },
  { href: "/espace-medecin/paiements", icone: ScrollText, label: "Mes paiements", section: "Facturation", medecinSeul: true },
  { href: "/espace-medecin/profil", icone: CircleUser, label: "Mon profil", section: "Compte" },
  { href: "/espace-medecin/mon-compte", icone: KeyRound, label: "Mon compte", section: "Compte" },
];
