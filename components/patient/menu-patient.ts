import type { EntreeMenu } from "@/components/vitalis/coquille";
import {
  Bell, Calendar, CircleUser, FileText, Heart, IdCard, LayoutDashboard, MessageSquare, Settings, Star, Stethoscope, Users,
} from "@/components/vitalis/icones";

/** Les douze entrées de l'espace patient, dans l'ordre et les sections d'avant la refonte. */
export const MENU_PATIENT: EntreeMenu[] = [
  { href: "/patient", icone: LayoutDashboard, label: "Tableau de bord", section: "Au quotidien" },
  { href: "/resultats", icone: Stethoscope, label: "Prendre rendez-vous", section: "Au quotidien" },
  { href: "/mes-rendez-vous", icone: Calendar, label: "Mes rendez-vous", section: "Au quotidien", sousPages: true },
  { href: "/patient/documents", icone: FileText, label: "Mes documents", section: "Mon suivi" },
  { href: "/patient/proches", icone: Users, label: "Mes proches", section: "Mon suivi" },
  { href: "/patient/favoris", icone: Heart, label: "Mes favoris", section: "Mon suivi" },
  { href: "/patient/avis", icone: Star, label: "Mes avis", section: "Mon suivi" },
  { href: "/patient/messages", icone: MessageSquare, label: "Messages", section: "Échanges" },
  { href: "/patient/notifications", icone: Bell, label: "Notifications", section: "Échanges" },
  { href: "/patient/profil", icone: IdCard, label: "Mon profil", section: "Compte" },
  { href: "/patient/mon-compte", icone: CircleUser, label: "Mon compte", section: "Compte" },
  { href: "/patient/parametres", icone: Settings, label: "Paramètres", section: "Compte" },
];
