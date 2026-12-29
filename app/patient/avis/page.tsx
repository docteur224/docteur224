"use client";

import Link from "next/link";
import { AvisDepose } from "@/components/patient/MonAvis";
import PatientShell from "@/components/patient/PatientShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination,
} from "@/components/vitalis/base";
import { Star } from "@/components/vitalis/icones";
import { useMesAvis } from "@/lib/avis";
import { formatDateCourte } from "@/lib/dates";

/** Relire, corriger ou retirer ses avis. Les notes des médecins se recalculent en base. */
export default function MesAvis() {
  const { avis, chargement, erreur, recharger } = useMesAvis();
  const p = usePagination(avis, 10);

  return (
    <PatientShell>
      <EnTetePage titre="Mes avis" description="Les avis que vous avez laissés : corrigez-les ou retirez-les à tout moment" />
      {erreur && avis.length > 0 && (
        <Message ton="attente" action={<Bouton onClick={recharger}>Réessayer</Bouton>}>La liste n’a pas pu être mise à jour.</Message>
      )}
      <Carte corps={false}>
        {chargement ? (
          [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={120} /></div>)
        ) : erreur && avis.length === 0 ? (
          <EtatErreur titre="Vos avis n’ont pas pu être chargés" reessayer={recharger} />
        ) : avis.length === 0 ? (
          <EtatVide
            icone={Star} titre="Vous n’avez pas encore donné d’avis"
            action={<BoutonLien niveau="principal" href="/mes-rendez-vous?onglet=passes">Voir mes rendez-vous passés</BoutonLien>}
          >
            Un avis se donne après une consultation honorée, depuis le détail du rendez-vous.
          </EtatVide>
        ) : (
          <ul className="vt-pieces">
            {p.tranche.map((a) => (
              <li key={a.id}>
                <div>
                  <h2 className="vt-fort"><Link href={`/medecin/${a.medecinId}`} className="vt-lien">{a.medecinNom}</Link></h2>
                  <p className="vt-meta">
                    {[a.specialite, a.dateConsultation && `consultation du ${formatDateCourte(a.dateConsultation)}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <AvisDepose avis={a} medecinId={a.medecinId} medecinNom={a.medecinNom} apres={recharger} />
              </li>
            ))}
          </ul>
        )}
        <PiedPagination {...p} onPage={p.setPage} libelle="avis" />
      </Carte>
    </PatientShell>
  );
}
