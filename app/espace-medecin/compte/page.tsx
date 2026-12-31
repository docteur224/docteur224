"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import InvitationsRecues from "@/components/medecin/InvitationsRecues";
import MedecinShell from "@/components/medecin/MedecinShell";
import { Attente, Avatar, Bouton, Carte, EnTetePage } from "@/components/vitalis/base";
import {
  CalendarX, ChevronRight, CircleUser, Clock, FileText, KeyRound, LogOut, Star, TrendingUp, Users, Wallet, type Icone,
} from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { seDeconnecter } from "@/lib/auth";
import { useContextePro } from "@/lib/pro";

/*
 * L'onglet « Profil » du téléphone : le compte et la pratique. Les invitations
 * restent en tête, d'anciennes notifications mènent ici (migration 0013).
 */
type Entree = { href: string; icone: Icone; titre: string; detail: string; medecinSeul?: boolean };

const SECTIONS: { titre: string; entrees: Entree[] }[] = [
  {
    titre: "Ma pratique",
    entrees: [
      { href: "profil", icone: CircleUser, titre: "Mon profil", detail: "Infos affichées aux patients" },
      { href: "disponibilites", icone: Clock, titre: "Mes disponibilités", detail: "Horaires et congés" },
      { href: "avis", icone: Star, titre: "Avis et notes", detail: "Retours des patients et réponses" },
      { href: "statistiques", icone: TrendingUp, titre: "Statistiques", detail: "Performances et avis" },
      { href: "suivi-absence", icone: CalendarX, titre: "Suivi d’absence", detail: "Rendez-vous non honorés et rappels" },
      { href: "equipe", icone: Users, titre: "Mes assistant(e)s", detail: "Comptes et permissions de l’équipe", medecinSeul: true },
    ],
  },
  {
    titre: "Abonnement et paiements",
    entrees: [
      { href: "abonnement", icone: Wallet, titre: "Mon abonnement", detail: "Formule Standard ou Premium", medecinSeul: true },
      { href: "paiements", icone: FileText, titre: "Mes paiements", detail: "Règlements et reçus", medecinSeul: true },
    ],
  },
  {
    titre: "Sécurité",
    entrees: [{ href: "mon-compte", icone: KeyRound, titre: "Sécurité et connexion", detail: "Mot de passe, couleurs, suspension" }],
  },
];

export default function CompteMedecin() {
  const router = useRouter();
  const { medecin, role, chargement } = useContextePro();
  const [sortie, setSortie] = useState(false);
  // Même règle que le menu : une page réservée au médecin n'est pas proposée à l'assistant(e).
  const sections = SECTIONS
    .map((s) => ({ ...s, entrees: s.entrees.filter((e) => !e.medecinSeul || chargement || role === "medecin") }))
    .filter((s) => s.entrees.length > 0);

  return (
    <MedecinShell>
      <EnTetePage titre="Mon compte" description="Votre compte et votre pratique" />
      <InvitationsRecues rattachement="s’il existe" />
      <Carte>
        {!medecin ? <Attente hauteur={48} /> : (
          <div className="vt-identite">
            <Avatar nom={`${medecin.prenom} ${medecin.nom}`} photo={medecin.photoUrl} />
            <div className="vt-ligne-texte">
              <p className="vt-fort">{medecin.civilite} {medecin.prenom} {medecin.nom}</p>
              <p className="vt-meta">{medecin.specialite}</p>
            </div>
          </div>
        )}
      </Carte>
      {sections.map((s) => (
        <Carte key={s.titre} titre={s.titre} corps={false}>
          {s.entrees.map((e) => (
            <Link key={e.href} href={`/espace-medecin/${e.href}`} className="vt-ligne vt-ligne-lien">
              <e.icone />
              <span className="vt-ligne-texte">
                <span className="vt-fort">{e.titre}</span>
                <span className="vt-meta vt-ligne-seconde">{e.detail}</span>
              </span>
              <ChevronRight taille={16} />
            </Link>
          ))}
        </Carte>
      ))}
      <div>
        <Bouton
          icone={LogOut} enCours={sortie}
          onClick={async () => {
            setSortie(true);
            const refus = await seDeconnecter();
            setSortie(false);
            if (refus) return notifier(refus, "erreur");
            router.push("/");
          }}
        >
          Se déconnecter
        </Bouton>
      </div>
    </MedecinShell>
  );
}
