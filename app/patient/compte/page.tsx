"use client";

import Link from "next/link";
import { MENU_PATIENT } from "@/components/patient/menu-patient";
import PatientShell from "@/components/patient/PatientShell";
import { Attente, Avatar, Carte, EnTetePage } from "@/components/vitalis/base";
import { useDeconnexion } from "@/components/vitalis/coquille";
import { ChevronRight, LogOut } from "@/components/vitalis/icones";
import { useProfilConnecte } from "@/lib/patient";

const PRECISIONS: Record<string, string> = {
  "/patient": "Aperçu de vos rendez-vous",
  "/resultats": "Trouver un médecin et réserver",
  "/mes-rendez-vous": "À venir et passés",
  "/patient/documents": "Ordonnances et comptes rendus",
  "/patient/proches": "Enfants, conjoint… sans compte",
  "/patient/favoris": "Vos médecins mis de côté",
  "/patient/avis": "Relire ou corriger vos notes",
  "/patient/messages": "Écrire à un médecin",
  "/patient/notifications": "Vos notifications récentes",
  "/patient/profil": "Informations personnelles",
  "/patient/mon-compte": "Mot de passe, couleurs, données",
  "/patient/parametres": "Rappels, agenda et langue",
};

/** Le menu de l'espace en pleine page. */
export default function ComptePatient() {
  const { profil } = useProfilConnecte();
  const deconnecter = useDeconnexion();
  const nom = `${profil?.prenom ?? ""} ${profil?.nom ?? ""}`.trim();
  return (
    <PatientShell>
      <EnTetePage titre="Mon espace" />
      <Carte>
        {!profil ? <Attente hauteur={48} /> : (
          <div className="vt-identite">
            <Avatar nom={nom} />
            <div className="vt-ligne-texte">
              <p className="vt-fort">{nom}</p>
              <p className="vt-meta">
                {[profil.genre === "M" ? "Patient" : profil.genre === "F" ? "Patiente" : "", profil.telephone].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
        )}
      </Carte>
      <Carte corps={false}>
        <nav aria-label="Pages de mon espace" className="vt-hub">
          {MENU_PATIENT.map(({ href, label, icone: Pictogramme }) => (
            <Link key={href} href={href} className="vt-ligne vt-ligne-lien">
              <Pictogramme />
              <span className="vt-ligne-texte">
                <span className="vt-fort vt-bloc">{label}</span>
                <span className="vt-meta vt-bloc">{PRECISIONS[href]}</span>
              </span>
              <ChevronRight taille={20} />
            </Link>
          ))}
          <button type="button" className="vt-ligne vt-ligne-lien" onClick={() => void deconnecter()}>
            <LogOut />
            <span className="vt-ligne-texte vt-fort">Déconnexion</span>
          </button>
        </nav>
      </Carte>
    </PatientShell>
  );
}
