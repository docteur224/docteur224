"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import MedecinShell from "@/components/medecin/MedecinShell";
import {
  Avatar, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne, LignesAttente, PiedPagination, Tableau,
} from "@/components/vitalis/base";
import { Recherche } from "@/components/vitalis/champs";
import { Users } from "@/components/vitalis/icones";
import { calculerAge, formatDateCourte } from "@/lib/dates";
import { PAR_PAGE, useRecherchePatients, type PatientListe } from "@/lib/pro";
import { formatTelephone } from "@/lib/rdv-utils";

/*
 * Patients suivis, cherchables et paginés en base (`patients_du_medecin`).
 * Chaque ligne ouvre le dossier.
 */
const TYPES: Record<PatientListe["type"], string> = { compte: "", proche: "Proche", sans_compte: "Sans compte" };

/** « Sans compte · 36 ans · 14/03/1990 » */
function identite(p: PatientListe): string {
  const ans = p.dateNaissance ? calculerAge(p.dateNaissance) : 0;
  return [TYPES[p.type], ...(p.dateNaissance ? [`${ans} an${ans > 1 ? "s" : ""}`, formatDateCourte(p.dateNaissance)] : [])]
    .filter(Boolean).join(" · ");
}

export default function PatientsMedecin() {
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
    <MedecinShell refondu>
      <EnTetePage titre="Mes patients" description="Ouvrez un patient pour consulter son historique et les documents échangés" />
      <Carte
        titre="Patients suivis" corps={false}
        description={<span aria-live="polite">{chargement || erreur ? "" : `${total.toLocaleString("fr-FR")} patient${total > 1 ? "s" : ""}`}</span>}
        action={<Recherche libelle="Nom, téléphone ou naissance" valeur={saisie} onChange={setSaisie} />}
      >
        {erreur ? (
          <EtatErreur titre="Les patients n’ont pas pu être chargés" reessayer={recharger} />
        ) : !chargement && patients.length === 0 ? (
          <EtatVide icone={Users} titre={recherche ? `Aucun patient ne correspond à « ${recherche} »` : "Aucun patient pour l’instant"}>
            {recherche
              ? "La recherche accepte un nom, un prénom, un numéro de téléphone ou une date de naissance."
              : "Ils apparaîtront ici dès le premier rendez-vous."}
          </EtatVide>
        ) : (
          <Tableau
            legende="Patients suivis"
            colonnes={[{ titre: "Patient" }, { titre: "Téléphone" }, { titre: "Dernière visite" }, { titre: "Rendez-vous", droite: true }]}
          >
            {chargement ? <LignesAttente colonnes={4} /> : patients.map((p) => {
              const nom = `${p.prenom} ${p.nom}`.trim() || "Patient";
              return (
                <Ligne key={p.cle}>
                  <Cellule genre="principale">
                    <span className="vt-identite">
                      <Avatar nom={nom} />
                      <span>
                        <Link href={`/espace-medecin/patients/${encodeURIComponent(p.cle)}`} className="vt-lien-ligne">{nom}</Link>
                        <span className="vt-meta vt-bloc">{identite(p)}</span>
                      </span>
                    </span>
                  </Cellule>
                  <Cellule titre="Téléphone"><span className="vt-num">{p.telephone ? formatTelephone(p.telephone) : "—"}</span></Cellule>
                  <Cellule titre="Dernière visite">
                    {p.derniereVisite ? formatDateCourte(p.derniereVisite) : "—"}
                    {p.prochaineVisite && <span className="vt-meta vt-bloc">À venir : {formatDateCourte(p.prochaineVisite)}</span>}
                  </Cellule>
                  <Cellule genre="coin"><span aria-hidden="true">{p.nbRdv} RDV</span><span className="vt-cache">{p.nbRdv} rendez-vous</span></Cellule>
                </Ligne>
              );
            })}
          </Tableau>
        )}
        <PiedPagination
          page={page} pages={Math.ceil(total / PAR_PAGE)} total={total} premier={page * PAR_PAGE + 1}
          dernier={Math.min(total, (page + 1) * PAR_PAGE)} onPage={setPage} libelle="patients"
        />
      </Carte>
    </MedecinShell>
  );
}
