"use client";

import AgendaGoogle from "@/components/patient/AgendaGoogle";
import { lisible } from "@/components/patient/communs";
import PatientShell from "@/components/patient/PatientShell";
import { Attente, BoutonLien, Carte, EnTetePage, EtatErreur } from "@/components/vitalis/base";
import { Interrupteur } from "@/components/vitalis/champs";
import { notifier } from "@/components/vitalis/notifications";
import { useParametresPatient, type ParametresPatient } from "@/lib/patient";

const REGLAGES: { cle: keyof ParametresPatient; titre: string; aide: string }[] = [
  { cle: "rappelsSms", titre: "Rappels par SMS", aide: "Recevoir un SMS avant chaque rendez-vous" },
  { cle: "rappelsEmail", titre: "Rappels par e-mail", aide: "Recevoir un e-mail de confirmation" },
  { cle: "offres", titre: "Offres et nouveautés", aide: "Informations sur de nouveaux médecins" },
];

/** Ce qui touche au compte lui-même (mot de passe, données, fermeture) est dans « Mon compte ». */
const VERS_LE_COMPTE = [
  {
    titre: "Sécurité, données et fermeture", aide: "Mot de passe ou code PIN, export de vos données, suspension et fermeture du compte",
    href: "/patient/mon-compte", action: "Ouvrir Mon compte",
  },
  {
    titre: "Couleurs de mon espace", aide: "Choisir d’autres couleurs ou revenir à celles d’origine",
    href: "/patient/mon-compte#couleurs", action: "Choisir mes couleurs",
  },
];

export default function Parametres() {
  const { parametres, erreur, recharger, basculer } = useParametresPatient();

  async function regler(cle: keyof ParametresPatient, titre: string, valeur: boolean) {
    const res = await basculer(cle, valeur);
    if (res.erreur) notifier(`Le réglage n’est pas enregistré. ${lisible(res.erreur)}`, "erreur");
    else notifier(`${titre} : ${valeur ? "activé" : "désactivé"}.`);
  }

  return (
    <PatientShell>
      <EnTetePage titre="Paramètres" description="Rappels, agenda et langue" />
      <Carte titre="Notifications" corps={!erreur || !!parametres}>
        {erreur && !parametres ? <EtatErreur titre="Vos réglages n’ont pas pu être chargés" reessayer={recharger} />
          : REGLAGES.map(({ cle, titre, aide }) => (
            <div key={cle} className="vt-reglage">
              <div>
                <p className="vt-fort">{titre}</p>
                <p className="vt-meta">{aide}</p>
              </div>
              {parametres ? <Interrupteur libelle={titre} actif={parametres[cle]} onChange={(v) => void regler(cle, titre, v)} />
                : <Attente largeur={44} hauteur={24} />}
            </div>
          ))}
      </Carte>
      <AgendaGoogle />
      <Carte titre="Langue"><p>L’interface est en français.</p></Carte>
      <Carte titre="Mon compte">
        {VERS_LE_COMPTE.map((l) => (
          <div key={l.href} className="vt-reglage">
            <div>
              <p className="vt-fort">{l.titre}</p>
              <p className="vt-meta">{l.aide}</p>
            </div>
            <BoutonLien href={l.href}>{l.action}</BoutonLien>
          </div>
        ))}
      </Carte>
    </PatientShell>
  );
}
