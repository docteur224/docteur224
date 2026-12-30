"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import TabBarMobile from "@/components/mobile/TabBarMobile";
import { useContextePro } from "@/lib/pro";
import { useProfilConnecte } from "@/lib/patient";
import CompteSuspendu from "@/components/compte/CompteSuspendu";
import CompteSuspenduVitalis from "@/components/compte/CompteSuspenduVitalis";
import { MENU_MEDECIN } from "@/components/medecin/menu-medecin";
import { BoutonLien, Carte, EtatVide } from "@/components/vitalis/base";
import { IdentiteVitalis } from "@/components/vitalis/cadre";
import { Coquille } from "@/components/vitalis/coquille";
import { ArrowLeft, CircleUser, KeyRound, Lock } from "@/components/vitalis/icones";
import { useParcoursInscription } from "@/lib/inscription-pro";
import BarreLaterale from "@/components/site/BarreLaterale";
import TopNav from "@/components/site/TopNav";

/**
 * Coquille de l'espace médecin — reproduit la structure .dash / .side / .snav
 * de la maquette web. Menu conforme à la spec C.4 : Tableau de bord · Mon
 * agenda · Mes patients · Suivi d'absence · Mes disponibilités · Avis et
 * notes · Statistiques · Mes assistant(e)s · Mon abonnement · Mon profil ·
 * Déconnexion.
 *
 * L'espace est partagé avec les assistant(e)s, qui y travaillent sous les
 * permissions accordées par leur médecin. Trois écrans ne leur reviennent
 * pas pour autant : l'équipe (on ne se donne pas de droits à soi-même) et
 * tout ce qui touche à l'argent (spec C.4.4). Le menu les masque, et
 * `reserveAuMedecin` ferme la page — un lien masqué reste tapable dans la
 * barre d'adresse. La RLS reste la vraie barrière : elle ne rend rien à un
 * assistant sur `abonnements` ni sur `paiements_abonnement`.
 */
/*
 * Menu rangé en cinq groupes, du plus quotidien au plus administratif. Les
 * intitulés de section (champ `section`) sont rendus par BarreLaterale ; ils
 * remplacent la liste plate de 14 liens par des blocs que l'œil retrouve sans
 * tout relire. L'ordre des liens d'un même groupe suit la fréquence d'usage.
 * Chez l'assistant(e), le filtre `medecinSeul` retire l'équipe et toute la
 * facturation : le groupe « Facturation » se vide alors et son titre disparaît.
 */
const LIENS = [
  // Au quotidien — le socle de la journée.
  { href: "/espace-medecin", icone: "📊", label: "Tableau de bord", section: "Au quotidien" },
  { href: "/espace-medecin/agenda", icone: "📅", label: "Mon agenda", section: "Au quotidien" },
  { href: "/espace-medecin/patients", icone: "👥", label: "Mes patients", section: "Au quotidien" },
  // Ouvert aux assistant(e)s : c'est l'accueil qui décroche le téléphone, et
  // un signal que le secrétariat ne voit pas arrive toujours trop tard.
  { href: "/espace-medecin/suivi-absence", icone: "📉", label: "Suivi d’absence", section: "Au quotidien" },
  // Échanges — Messages d'abord : c'est lui qui porte la pastille de non-lus.
  { href: "/espace-medecin/messages", icone: "💬", label: "Messages", section: "Échanges" },
  { href: "/espace-medecin/correspondance", icone: "📨", label: "Correspondance", section: "Échanges" },
  // Mon cabinet — le pilotage, consulté par semaine plutôt que par heure.
  { href: "/espace-medecin/disponibilites", icone: "🕐", label: "Mes disponibilités", section: "Mon cabinet" },
  { href: "/espace-medecin/avis", icone: "⭐", label: "Avis et notes", section: "Mon cabinet" },
  { href: "/espace-medecin/statistiques", icone: "📈", label: "Statistiques", section: "Mon cabinet" },
  { href: "/espace-medecin/equipe", icone: "🧑‍💼", label: "Mes assistant(e)s", section: "Mon cabinet", medecinSeul: true },
  // Facturation — réservée au médecin ; invisible pour l'assistant(e).
  { href: "/espace-medecin/abonnement", icone: "💳", label: "Mon abonnement", section: "Facturation", medecinSeul: true },
  { href: "/espace-medecin/paiements", icone: "🧾", label: "Mes paiements", section: "Facturation", medecinSeul: true },
  // Compte.
  { href: "/espace-medecin/profil", icone: "👤", label: "Mon profil", section: "Compte" },
  { href: "/espace-medecin/mon-compte", icone: "🔐", label: "Mon compte", section: "Compte" },
];

export default function MedecinShell({
  children,
  reserveAuMedecin = false,
  refondu = false,
}: {
  children: React.ReactNode;
  /** Page interdite aux assistant(e)s (dossier d’un patient, équipe, abonnement, paiements). */
  reserveAuMedecin?: boolean;
  /** Page passée à VITALIS. Provisoire : à retirer avec la dernière page. */
  refondu?: boolean;
}) {
  const router = useRouter();
  const chemin = usePathname();
  const { medecin, chargement, role } = useContextePro();
  const { profil } = useProfilConnecte();

  // Garde d'accès : l'espace médecin exige un compte medecin ou assistant.
  // Sans ça, un patient (ou une session expirée) restait bloqué sur « Chargement… ».
  useEffect(() => {
    if (!chargement && role !== "medecin" && role !== "assistant") {
      router.replace("/connexion");
    }
  }, [chargement, role, router]);

  // Parcours d'inscription inachevé → retour à l'étape courante du wizard.
  const parcours = useParcoursInscription();
  const enParcours = parcours.role === "medecin" && parcours.etape !== null;
  useEffect(() => {
    if (!parcours.chargement && enParcours) {
      router.replace(`/inscription/professionnel/etapes/${parcours.etape}`);
    }
  }, [parcours.chargement, enParcours, parcours.etape, router]);
  /*
   * Tant que la redirection n'a pas eu lieu, ne pas monter les écrans.
   * La garde ci-dessus demandait bien la redirection, mais les pages
   * partaient quand même : un patient ou un établissement voyait l'agenda
   * et la patientèle d'un cabinet se dessiner le temps d'une navigation —
   * vides, la RLS ne rendant rien, mais affichés. Même règle que
   * PatientShell et AdminShell.
   */
  if (!chargement && role !== "medecin" && role !== "assistant") {
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-[13.5px] text-muted">
        Redirection…
      </div>
    );
  }

  // Tant que le rôle n'est pas lu, on montre le menu complet plutôt qu'un
  // menu qui s'amputerait sous les yeux du médecin.
  const liens = LIENS.filter((lien) => !lien.medecinSeul || chargement || role === "medecin");
  const refuse = reserveAuMedecin && !chargement && role !== "medecin";

  if (refondu) {
    const nom = medecin ? `${medecin.civilite} ${medecin.prenom.charAt(0)}. ${medecin.nom}` : "";
    return (
      <IdentiteVitalis>
        <Coquille
          liens={MENU_MEDECIN.filter((lien) => !lien.medecinSeul || chargement || role === "medecin")}
          espace={{
            role: "medecin",
            accueil: "/espace-medecin",
            nomMenu: "Menu de l’espace médecin",
            menu: MENU_MEDECIN,
            pageHorsMenu: chemin === "/espace-medecin/compte" ? "Mon compte" : "Nouveau rendez-vous",
            compte: {
              libelle: "Mon compte",
              titre: nom || "Médecin",
              sousTitre: medecin?.specialite ?? "",
              nomAvatar: medecin ? `${medecin.prenom} ${medecin.nom}` : "",
              photo: medecin?.photoUrl,
              entrees: [
                { libelle: "Mon profil", icone: CircleUser, href: "/espace-medecin/profil" },
                { libelle: "Mon compte", icone: KeyRound, href: "/espace-medecin/mon-compte" },
              ],
            },
          }}
        >
          {enParcours ? (
            <p className="vt-meta">Redirection…</p>
          ) : profil?.statut === "suspendu" ? (
            <CompteSuspenduVitalis
              parAdmin={profil.suspenduParAdmin}
              consequence={
                role === "assistant"
                  ? "Vous n’avez plus accès à l’agenda du cabinet."
                  : "Votre fiche ne paraît plus dans la recherche et vous ne recevez plus de nouveaux rendez-vous."
              }
            />
          ) : refuse ? (
            <Carte corps={false}>
              <EtatVide
                icone={Lock} titre="Réservé au médecin"
                action={<BoutonLien icone={ArrowLeft} href="/espace-medecin">Retour au tableau de bord</BoutonLien>}
              >
                Cette page est réservée au médecin : dossiers médicaux, composition de l’équipe, abonnement et paiements ne
                sont pas accessibles aux assistant(e)s.
              </EtatVide>
            </Carte>
          ) : (
            children
          )}
        </Coquille>
      </IdentiteVitalis>
    );
  }

  const medecinConnecte = medecin ?? {
    gradient: "var(--avatar-bleu)",
    initiales: "…",
    civilite: "Dr",
    prenom: "",
    nom: "",
    specialite: "",
  };

  return (
    <>
      <TopNav connecte />
      <div className="cadre-espace grid min-h-screen content-start bg-bg lg:content-stretch">
      <BarreLaterale
        avatar={medecinConnecte.initiales}
        photo={medecin?.photoUrl}
        fondAvatar={medecinConnecte.gradient}
        nom={`${medecinConnecte.civilite} ${medecinConnecte.prenom.charAt(0)}. ${medecinConnecte.nom}`}
        sousTitre={medecinConnecte.specialite}
        liens={liens}
      />
      <main className="ui-contenu-page with-tabbar min-w-0 overflow-x-clip md:px-[30px] md:py-[26px]">
        {enParcours ? (
          <p className="py-16 text-center text-[13px] text-muted">Redirection…</p>
        ) : profil?.statut === "suspendu" ? (
          // Compte mis en pause par son titulaire : l'espace se referme sur
          // l'écran de réactivation. Laisser l'interface ouverte donnerait
          // des boutons que la base refuse (migration 0045).
          <CompteSuspendu role={profil.role} parAdmin={profil.suspenduParAdmin} />
        ) : refuse ? (
          <EcranReserve />
        ) : (
          children
        )}
      </main>
      <TabBarMobile role="medecin" />
      </div>
    </>
  );
}

/**
 * On dit ce qui manque plutôt que de rediriger : un écran qui se dérobe
 * sans explication passe pour une panne.
 */
function EcranReserve() {
  return (
    <div className="grid place-items-center px-4 py-16 text-center">
      <div className="max-w-[420px]">
        <span aria-hidden className="text-[34px]">
          🔒
        </span>
        <h2 className="mt-3 text-[17px] font-extrabold">Réservé au médecin</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          Cette page est réservée au médecin : dossiers médicaux, composition de l’équipe, abonnement et
          paiements ne sont pas accessibles aux assistant(e)s.
        </p>
        <Link
          href="/espace-medecin"
          className="mt-4 inline-block rounded-[11px] bg-teal px-[18px] py-2.5 text-[13px] font-bold text-white"
        >
          Retour au tableau de bord
        </Link>
      </div>
    </div>
  );
}
