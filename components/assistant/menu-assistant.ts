import type { EntreeMenu } from "@/components/vitalis/coquille";
import {
  Armchair, Calendar, CircleUser, Clock, LayoutDashboard, MessageSquare, ShieldCheck, Users, UserX,
} from "@/components/vitalis/icones";

/** Au menu seulement quand une salle est ouverte pour l'un de ses médecins (AssistantShell). */
export const SALLE_ASSISTANT = "/espace-assistant/salle-attente";

/**
 * Les pages de l'espace assistant(e), dans l'ordre et les sections d'avant la
 * refonte. Aucune n'est masquée selon les permissions : chaque page dit
 * elle-même ce que le médecin n'a pas accordé.
 */
export const MENU_ASSISTANT: EntreeMenu[] = [
  { href: "/espace-assistant", icone: LayoutDashboard, label: "Tableau de bord", section: "Au quotidien" },
  { href: "/espace-assistant/rendez-vous", icone: Calendar, label: "Rendez-vous", section: "Au quotidien" },
  { href: SALLE_ASSISTANT, icone: Armchair, label: "Salle d’attente", section: "Au quotidien" },
  { href: "/espace-assistant/creneaux", icone: Clock, label: "Créneaux & dispos", section: "Au quotidien" },
  { href: "/espace-assistant/patients", icone: Users, label: "Patients", section: "Au quotidien" },
  { href: "/espace-assistant/suivi-absence", icone: UserX, label: "Suivi d’absence", section: "Au quotidien" },
  { href: "/espace-assistant/messages", icone: MessageSquare, label: "Messages", section: "Échanges" },
  { href: "/espace-assistant/compte", icone: ShieldCheck, label: "Mes permissions", section: "Compte" },
  { href: "/espace-assistant/mon-compte", icone: CircleUser, label: "Mon compte", section: "Compte" },
];
