"use client";

import Link from "next/link";
import { useState } from "react";
import { FicheAbsente } from "@/components/etablissement/communs";
import EtablissementShell from "@/components/etablissement/EtablissementShell";
import { Adresse, Attente, Bouton, Carte, EnTetePage, Message } from "@/components/vitalis/base";
import { Interrupteur } from "@/components/vitalis/champs";
import { ChevronRight, Hospital, LockKeyhole, Wallet } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  enregistrerParametresEtablissement, useEtablissementConnecte, useRappelsSmsPatients, type EtablissementConnecte,
} from "@/lib/etablissement";
import { formaterTelephoneGN, INDICATIF_GN } from "@/lib/telephone";

/*
 * Compte et paramètres : le gestionnaire, puis les réglages de l'établissement.
 *
 * Chaque réglage est lu quelque part :
 *   · affichagePublic : listes publiques (lib/donnees) ;
 *   · notifEmail : `email_autorise` (migration 0105) ;
 *   · rappels SMS : `preferences_rappels`, comme chez le médecin.
 */

const LIENS = [
  { href: "/espace-etablissement/informations", icone: Hospital, titre: "Informations", detail: "Fiche publique, photos" },
  { href: "/espace-etablissement/abonnement", icone: Wallet, titre: "Abonnement", detail: "Palier de l’établissement" },
  {
    href: "/espace-etablissement/mon-compte", icone: LockKeyhole, titre: "Sécurité et connexion",
    detail: "Mot de passe, couleurs, suspension et fermeture du compte",
  },
];

export default function CompteEtablissement() {
  const { etablissement, chargement, erreur, recharger } = useEtablissementConnecte();
  if (!chargement && !etablissement) return <FicheAbsente erreur={erreur} recharger={recharger} />;
  const g = etablissement?.gestionnaire;

  return (
    <EtablissementShell>
      <EnTetePage titre="Compte et paramètres" description="Le compte du gestionnaire et les préférences de l’établissement" />

      <div className="vt-duo">
        <Carte titre="Gestionnaire">
          {!g ? <Attente hauteur={140} /> : (
            <dl className="vt-recap">
              <div><dt>Nom complet</dt><dd>{g.nom || "—"}</dd></div>
              <div><dt>Rôle</dt><dd>{g.role}</dd></div>
              <div><dt>E-mail</dt><dd>{g.email ? <Adresse>{g.email}</Adresse> : "—"}</dd></div>
              <div><dt>Téléphone</dt><dd>{g.telephone ? `${INDICATIF_GN} ${formaterTelephoneGN(g.telephone)}` : "Non renseigné"}</dd></div>
            </dl>
          )}
        </Carte>
        <Carte titre="Gérer" corps={false}>
          <nav aria-label="Gérer le compte">
            {LIENS.map((l) => (
              <Link key={l.href} href={l.href} className="vt-ligne vt-ligne-lien">
                <l.icone />
                <span className="vt-ligne-texte">
                  <span className="vt-fort">{l.titre}</span>
                  <span className="vt-meta vt-ligne-seconde">{l.detail}</span>
                </span>
                <ChevronRight taille={16} />
              </Link>
            ))}
          </nav>
        </Carte>
      </div>

      {etablissement ? <Parametres etab={etablissement} /> : (
        <Carte titre="Paramètres de l’établissement"><Attente hauteur={180} /></Carte>
      )}
    </EtablissementShell>
  );
}

const REGLAGES = [
  {
    cle: "affichagePublic", titre: "Fiche visible dans la recherche",
    detail: "Les patients trouvent l’établissement sur l’accueil et dans la recherche. Vos médecins gardent leur propre fiche, et un lien direct vers la vôtre continue de fonctionner.",
  },
  {
    cle: "notifEmail", titre: "Notifications par e-mail",
    detail: "Réponses des médecins à vos invitations. Les messages liés au compte et à l’abonnement partent toujours.",
  },
] as const;

function Parametres({ etab }: { etab: EtablissementConnecte }) {
  /* Ce qui vient d'être écrit fait foi : deux gestes rapprochés ne s'effacent
     pas l'un l'autre. */
  const [ecrits, setEcrits] = useState(etab.parametres);
  const [enCours, setEnCours] = useState<string | null>(null);
  const sms = useRappelsSmsPatients();

  async function basculer(cle: string, titre: string, actif: boolean, ecrire: () => Promise<{ erreur?: string }>) {
    if (enCours) return;
    setEnCours(cle);
    const res = await ecrire();
    setEnCours(null);
    if (res.erreur) notifier(`« ${titre} » n’a pas été enregistré. ${res.erreur}`, "erreur");
    else notifier(`« ${titre} » : ${actif ? "activé" : "désactivé"}.`);
  }

  return (
    <Carte
      titre="Paramètres de l’établissement"
      description="Enregistrés sur le compte de l’établissement : vous les retrouvez sur tous vos appareils."
    >
      {REGLAGES.map(({ cle, titre, detail }) => (
        <div key={cle} className="vt-reglage">
          <div>
            <p className="vt-fort">{titre}</p>
            <p className="vt-meta">{detail}</p>
          </div>
          <Interrupteur
            libelle={titre} actif={ecrits[cle] ?? true}
            onChange={(actif) => void basculer(cle, titre, actif, async () => {
              const suivants = { ...ecrits, [cle]: actif };
              const res = await enregistrerParametresEtablissement(etab.id, suivants);
              if (!res.erreur) setEcrits(suivants);
              return res;
            })}
          />
        </div>
      ))}
      <div className="vt-reglage">
        <div>
          <p className="vt-fort">Rappels SMS aux patients</p>
          <p className="vt-meta">
            Autorise le SMS avant un rendez-vous, pour les patients de vos médecins qui l’acceptent et ne sont pas joints
            par WhatsApp. Chaque SMS est décompté de votre quota mensuel.
          </p>
        </div>
        {sms.erreur ? <Bouton petit onClick={sms.recharger}>Réessayer</Bouton> : (
          <Interrupteur
            libelle="Rappels SMS aux patients" actif={sms.actif} disabled={sms.chargement}
            onChange={(actif) => void basculer("sms", "Rappels SMS aux patients", actif, () => sms.changer(actif))}
          />
        )}
      </div>
      {sms.erreur && <Message ton="danger" annonce>Le réglage des rappels SMS n’a pas pu être lu.</Message>}
    </Carte>
  );
}
