import {
  BadgeCheck, Bot, CalendarPlus, CircleUser, Headphones, HeartPulse, Hospital,
  LayoutDashboard, Megaphone, MessageSquare, Microscope, Newspaper, Pill, RefreshCw,
  ScrollText, Settings, ShieldAlert, TrendingUp, UserCog, Users, Wallet, type Icone,
} from "@/components/vitalis/icones";

/*
 * Menu de la console : une seule liste, lue par la barre latérale, le tiroir
 * du téléphone et le fil d'Ariane.
 *
 * L'ordre, les noms et les sections sont ceux d'avant la refonte. Une section
 * dont tous les liens sont fermés à l'administrateur disparaît d'elle-même.
 */

export interface EntreeMenuAdmin {
  href: string;
  icone: Icone;
  label: string;
  section: string;
}

export const MENU_ADMIN: EntreeMenuAdmin[] = [
  // Ouvert à tout administrateur : répondre au téléphone est le travail de
  // l'équipe entière, pas une section cloisonnée.
  { href: "/espace-admin", icone: LayoutDashboard, label: "Tableau de bord", section: "Général" },
  { href: "/espace-admin/nouveau-rdv", icone: CalendarPlus, label: "Prise de RDV", section: "Général" },
  { href: "/espace-admin/validations", icone: BadgeCheck, label: "Validations", section: "Supervision" },
  { href: "/espace-admin/moderation", icone: ShieldAlert, label: "Modération", section: "Supervision" },
  { href: "/espace-admin/utilisateurs", icone: Users, label: "Utilisateurs", section: "Supervision" },
  { href: "/espace-admin/etablissements", icone: Hospital, label: "Établissements", section: "Supervision" },
  { href: "/espace-admin/pilotage", icone: TrendingUp, label: "Pilotage et croissance", section: "Croissance" },
  { href: "/espace-admin/conseiller", icone: Headphones, label: "Demandes conseiller", section: "Croissance" },
  { href: "/espace-admin/annonces", icone: Megaphone, label: "Annonces", section: "Croissance" },
  { href: "/espace-admin/finances", icone: Wallet, label: "Finances", section: "Finances" },
  { href: "/espace-admin/abonnements", icone: RefreshCw, label: "Abonnements", section: "Finances" },
  { href: "/espace-admin/messagerie", icone: MessageSquare, label: "Messagerie", section: "Plateforme" },
  { href: "/espace-admin/chatbot", icone: Bot, label: "Chatbot", section: "Plateforme" },
  { href: "/espace-admin/parametres", icone: Settings, label: "Paramètres", section: "Plateforme" },
  { href: "/espace-admin/conseils-sante", icone: HeartPulse, label: "Conseils santé", section: "Plateforme" },
  { href: "/espace-admin/blog", icone: Newspaper, label: "Blog", section: "Plateforme" },
  { href: "/espace-admin/medicaments", icone: Pill, label: "Médicaments", section: "Plateforme" },
  // « et imagerie » n'est pas décoratif : l'écran couvre les deux domaines.
  { href: "/espace-admin/actes", icone: Microscope, label: "Analyses et imagerie", section: "Plateforme" },
  { href: "/espace-admin/equipe", icone: UserCog, label: "Équipe admin", section: "Console admin" },
  { href: "/espace-admin/audit", icone: ScrollText, label: "Journal d'audit", section: "Console admin" },
  { href: "/espace-admin/mon-compte", icone: CircleUser, label: "Mon compte", section: "Console admin" },
];

/** Liens du site public, tous repris de l'ancien bandeau de la console. */
export const LIENS_SITE = [
  { href: "/", label: "Accueil" },
  { href: "/a-propos", label: "À propos" },
  { href: "/conseils-sante", label: "Conseils santé" },
  { href: "/blog", label: "Blog" },
  { href: "/urgences", label: "Urgences" },
  { href: "/inscription/professionnel", label: "Vous êtes médecin ?" },
];
