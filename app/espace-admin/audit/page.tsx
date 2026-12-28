"use client";

import AdminShell from "@/components/admin/AdminShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Bouton, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne, LignesAttente, Message, PiedPagination, Tableau,
} from "@/components/vitalis/base";
import { ScrollText } from "@/components/vitalis/icones";
import { useJournalAudit } from "@/lib/admin";

/*
 * Journal d'audit : la trace des décisions prises dans la console, la plus
 * récente d'abord. Lecture seule, aucune action n'est proposée ici.
 */

const COLONNES = [{ titre: "Date" }, { titre: "Acteur" }, { titre: "Action" }, { titre: "Cible" }];

export default function AuditAdmin() {
  const { journal, total, chargement, erreur, recharger } = useJournalAudit();
  const { tranche, setPage, ...pagination } = usePagination(journal, 20);
  const illisible = erreur && journal.length === 0;

  return (
    <AdminShell permission="audit">
      <EnTetePage titre="Journal d’audit" description="Traçabilité des actions sensibles" />

      <Message>
        Le journal est en lecture seule et conservé pour la traçabilité. Aucune action ne peut être supprimée.
      </Message>
      {total > journal.length && (
        <Message>
          Seules les {journal.length.toLocaleString("fr-FR")} actions les plus récentes sont affichées,
          sur {total.toLocaleString("fr-FR")} enregistrées.
        </Message>
      )}
      {erreur && !illisible && (
        <Message ton="danger" annonce action={<Bouton petit onClick={recharger}>Réessayer</Bouton>}>
          Le journal n’a pas pu être actualisé. Il montre la dernière lecture réussie.
        </Message>
      )}

      <Carte corps={false}>
        {illisible ? (
          <EtatErreur titre="Le journal n’a pas pu être lu" reessayer={recharger} />
        ) : !chargement && journal.length === 0 ? (
          <EtatVide icone={ScrollText} titre="Aucune action enregistrée">
            Les décisions prises dans la console apparaîtront ici.
          </EtatVide>
        ) : (
          <Tableau legende="Actions récentes" colonnes={COLONNES}>
            {chargement ? <LignesAttente colonnes={COLONNES.length} /> : tranche.map((entree) => (
              <Ligne key={entree.id}>
                <Cellule titre="Date"><span className="vt-attenue">{entree.date}</span></Cellule>
                <Cellule titre="Acteur">{entree.acteur}</Cellule>
                <Cellule genre="principale"><b>{entree.action}</b></Cellule>
                <Cellule genre="longue">{entree.cible || "—"}</Cellule>
              </Ligne>
            ))}
          </Tableau>
        )}
        {!illisible && !chargement && <PiedPagination {...pagination} onPage={setPage} libelle="actions" />}
      </Carte>
    </AdminShell>
  );
}
