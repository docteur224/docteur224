"use client";

import { useEffect, useState } from "react";
import AssistantShell from "@/components/assistant/AssistantShell";
import { BoutonPermis } from "@/components/assistant/communs";
import {
  Attente, Avatar, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination,
} from "@/components/vitalis/base";
import { Recherche } from "@/components/vitalis/champs";
import { CalendarPlus, Users } from "@/components/vitalis/icones";
import { formatDateCourte } from "@/lib/dates";
import { PAR_PAGE, useContextePro, useRecherchePatients, type PatientListe } from "@/lib/pro";
import { formatTelephone } from "@/lib/rdv-utils";

/*
 * Coordonnées des patients du cabinet, pour organiser les rendez-vous. Le
 * dossier médical n'est pas accessible : aucun lien n'y mène. Recherche et
 * pagination se font en base (`patients_du_medecin`).
 */
const visite = (p: PatientListe) =>
  p.derniereVisite ? `Dernier rendez-vous : ${formatDateCourte(p.derniereVisite)}`
    : p.prochaineVisite ? `Rendez-vous à venir : ${formatDateCourte(p.prochaineVisite)}`
    : "Aucun rendez-vous";

export default function PatientsAssistant() {
  const { permissions, role } = useContextePro();
  const [saisie, setSaisie] = useState("");
  const [recherche, setRecherche] = useState("");
  const [page, setPage] = useState(0);
  const { patients, total, chargement, erreur, recharger } = useRecherchePatients(recherche, page);

  // Frappe temporisée : une requête par lettre saturerait la base.
  useEffect(() => {
    const minuteur = setTimeout(() => {
      setRecherche(saisie.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(minuteur);
  }, [saisie]);

  return (
    <AssistantShell>
      <EnTetePage titre="Patients" description="Coordonnées pour organiser et rappeler les rendez-vous" />
      <Message>
        Vous accédez uniquement aux coordonnées (nom, téléphone) nécessaires à la prise de rendez-vous. Le dossier médical n’est pas
        accessible.
      </Message>

      <Carte
        titre="Liste des patients" corps={false}
        description={<span aria-live="polite">{chargement || erreur ? "" : `${total.toLocaleString("fr-FR")} patient${total > 1 ? "s" : ""}`}</span>}
        action={<Recherche libelle="Nom, téléphone ou naissance" valeur={saisie} onChange={setSaisie} />}
      >
        {chargement ? (
          [0, 1, 2, 3].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={40} /></div>)
        ) : erreur ? (
          <EtatErreur titre="Les patients n’ont pas pu être chargés" reessayer={recharger} />
        ) : patients.length === 0 ? (
          <EtatVide icone={Users} titre={recherche ? `Aucun patient ne correspond à « ${recherche} »` : "Aucun patient pour l’instant"}>
            {recherche ? "Vérifiez l’orthographe, ou cherchez par numéro." : "Ils apparaîtront ici dès le premier rendez-vous."}
          </EtatVide>
        ) : (
          <div>
            {patients.map((p) => {
              const nom = `${p.prenom} ${p.nom}`.trim();
              return (
                <div key={p.cle} className="vt-ligne">
                  <Avatar nom={nom} />
                  <div className="vt-ligne-texte">
                    <p className="vt-fort vt-coupable">{nom}</p>
                    <p className="vt-meta vt-num">{p.telephone ? formatTelephone(p.telephone) : "Aucun numéro"}</p>
                    <p className="vt-meta">{visite(p)}</p>
                  </div>
                  <div className="vt-ligne-suite">
                    {role !== null && (permissions.creerRdv ? (
                      <BoutonLien
                        icone={CalendarPlus} aria-label={`Prendre rendez-vous pour ${nom}`}
                        href={`/espace-assistant/nouveau-rdv?patient=${encodeURIComponent(p.cle)}`}
                      >
                        RDV
                      </BoutonLien>
                    ) : (
                      <BoutonPermis permission="creerRdv" aria-label={`Prendre rendez-vous pour ${nom}`}>RDV</BoutonPermis>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <PiedPagination
          page={page} pages={Math.ceil(total / PAR_PAGE)} total={total} premier={page * PAR_PAGE + 1}
          dernier={Math.min(total, (page + 1) * PAR_PAGE)} onPage={setPage} libelle="patients"
        />
      </Carte>
    </AssistantShell>
  );
}
