"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AnnulerRdv, CarteRdv } from "@/components/patient/communs";
import DeplacerRdv from "@/components/patient/DeplacerRdv";
import PatientShell from "@/components/patient/PatientShell";
import EmptyState from "@/components/site/EmptyState";
import PullToRefresh from "@/components/site/PullToRefresh";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination,
} from "@/components/vitalis/base";
import { Onglets } from "@/components/vitalis/champs";
import { Calendar, Search } from "@/components/vitalis/icones";
import { maintenantConakry } from "@/lib/dates";
import { useMesRendezVous, type RendezVousPatient } from "@/lib/patient";
import { estRdvAVenir, patientPeutGerer } from "@/lib/statuts-rdv";

/*
 * Mes rendez-vous, à venir et passés. La RLS ne rend au patient que les siens
 * et ceux de ses proches. À venir : encore attendu, et l'heure n'est pas passée
 * (`estRdvAVenir`, la même frontière que les verrous de la base).
 */
export default function MesRendezVous() {
  // `useSearchParams` impose une frontière Suspense en rendu statique.
  return (
    <Suspense fallback={null}>
      <Contenu />
    </Suspense>
  );
}

const quand = (r: RendezVousPatient) => `${r.date} ${r.heure}`;

function Contenu() {
  const parametres = useSearchParams();
  const { rdvs, recharger, chargement, erreur } = useMesRendezVous();
  const [onglet, setOnglet] = useState<"avenir" | "passes">(parametres.get("onglet") === "passes" ? "passes" : "avenir");
  const [aAnnuler, setAAnnuler] = useState<RendezVousPatient | null>(null);
  const [aDeplacer, setADeplacer] = useState<RendezVousPatient | null>(null);
  // Carte en cours de retrait (annulation confirmée) : fondu avant rechargement.
  const [sortant, setSortant] = useState<string | null>(null);

  const maintenant = maintenantConakry();
  const aVenir = rdvs.filter((r) => estRdvAVenir(r, maintenant)).sort((a, b) => quand(a).localeCompare(quand(b)));
  const passes = rdvs.filter((r) => !estRdvAVenir(r, maintenant)).sort((a, b) => quand(b).localeCompare(quand(a)));
  const p = usePagination(onglet === "avenir" ? aVenir : passes, 10);
  const connus = !chargement && !(erreur && rdvs.length === 0);

  /** À moins d'une heure, le détail explique et donne le numéro du cabinet. */
  const actions = (r: RendezVousPatient) => {
    const detail = `/mes-rendez-vous/${r.id}`;
    const gerable = patientPeutGerer(r, maintenantConakry());
    return gerable ? (
      <>
        <Bouton onClick={() => setADeplacer(r)}>Modifier</Bouton>
        <Bouton className="vt-texte-danger" onClick={() => setAAnnuler(r)}>Annuler</Bouton>
      </>
    ) : (
      <>
        <BoutonLien href={detail}>Modifier</BoutonLien>
        <BoutonLien className="vt-texte-danger" href={detail}>Annuler</BoutonLien>
      </>
    );
  };

  // Tirer pour actualiser : on relit la liste et on laisse le cœur battre un
  // court instant (recharger() ne rend pas de promesse : c'est un bump de
  // version qui déclenche la relecture).
  const rafraichir = async () => {
    recharger();
    await new Promise((r) => setTimeout(r, 650));
  };

  return (
    <PatientShell>
      <PullToRefresh onRefresh={rafraichir}>
      <EnTetePage titre="Mes rendez-vous" description="Vos rendez-vous et ceux de vos proches, à venir et passés.">
        <BoutonLien niveau="principal" icone={Search} href="/resultats">Prendre rendez-vous</BoutonLien>
      </EnTetePage>

      {erreur && connus && (
        <Message ton="attente" action={<Bouton onClick={recharger}>Réessayer</Bouton>}>
          La liste n’a pas pu être mise à jour : elle date de quelques instants.
        </Message>
      )}

      <Carte corps={false}>
        <Onglets
          libelle="Rendez-vous" idPanneau="panneau-rdv" valeur={onglet}
          onChange={(cle) => {
            setOnglet(cle);
            p.setPage(0);
          }}
          onglets={[
            { cle: "avenir", libelle: "À venir", nombre: connus ? aVenir.length : undefined },
            { cle: "passes", libelle: "Passés", nombre: connus ? passes.length : undefined },
          ]}
        />
        <div id="panneau-rdv" role="tabpanel" aria-label={onglet === "avenir" ? "Rendez-vous à venir" : "Rendez-vous passés"}>
          {chargement ? (
            [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={88} /></div>)
          ) : !connus ? (
            <EtatErreur titre="Vos rendez-vous n’ont pas pu être chargés" reessayer={recharger} />
          ) : p.total === 0 ? (
            onglet === "avenir" ? (
              <EmptyState
                title="Aucun rendez-vous"
                text="Vos prochains rendez-vous apparaîtront ici."
                action={
                  <BoutonLien niveau="principal" icone={Search} href="/resultats">
                    Trouver un médecin
                  </BoutonLien>
                }
              />
            ) : (
              <EtatVide icone={Calendar} titre="Aucun rendez-vous passé">
                Réservez un rendez-vous depuis la recherche : il apparaîtra ici. La réservation est gratuite, la consultation
                se règle sur place.
              </EtatVide>
            )
          ) : (
            <div className="vt-rdvs vt-rdvs-haut">
              <ul>
                {p.tranche.map((r) => (
                  <CarteRdv
                    key={r.id}
                    rdv={r}
                    actions={onglet === "avenir" ? actions(r) : undefined}
                    compteARebours={onglet === "avenir"}
                    sortante={sortant === r.id}
                    onFin={() => {
                      setSortant(null);
                      recharger();
                    }}
                  />
                ))}
              </ul>
            </div>
          )}
          {connus && <PiedPagination {...p} onPage={p.setPage} libelle="rendez-vous" />}
        </div>
      </Carte>
      </PullToRefresh>

      {aDeplacer && <DeplacerRdv rdv={aDeplacer} onFermer={() => setADeplacer(null)} apres={recharger} />}
      {aAnnuler && (
        <AnnulerRdv
          rdv={aAnnuler}
          onFermer={() => setAAnnuler(null)}
          apres={() => {
            // Annulation déjà enregistrée côté serveur : on retire la carte en
            // douceur (fondu), puis on recharge. Sans animation si l'utilisateur
            // a demandé à les réduire.
            const id = aAnnuler.id;
            setAAnnuler(null);
            const reduit =
              typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
            if (reduit) recharger();
            else setSortant(id);
          }}
        />
      )}
    </PatientShell>
  );
}
