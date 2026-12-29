"use client";

import { useState } from "react";
import { Etoiles } from "@/components/patient/Avis";
import { lisible } from "@/components/patient/communs";
import PatientShell from "@/components/patient/PatientShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Avatar, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination,
} from "@/components/vitalis/base";
import { Heart, Search } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { retirerFavori, useMesFavoris, type MedecinFavori } from "@/lib/favoris";
import { formatGNF } from "@/lib/format";

/** Les médecins mis de côté, pour reprendre rendez-vous sans repasser par la recherche. */
export default function MesFavoris() {
  const { favoris, chargement, erreur, recharger } = useMesFavoris();
  const p = usePagination(favoris, 10);
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState<string | null>(null);

  const retirer = (m: MedecinFavori) => verrou(async () => {
    setEnCours(m.id);
    const res = await retirerFavori(m.id).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(null);
    if (res.erreur) return notifier(`Le favori n’est pas retiré. ${lisible(res.erreur)}`, "erreur");
    notifier(`${m.civilite} ${m.nom} ne fait plus partie de vos favoris.`);
    recharger();
  });

  return (
    <PatientShell>
      <EnTetePage titre="Mes favoris" description="Les médecins que vous avez mis de côté, pour reprendre rendez-vous plus vite">
        <BoutonLien icone={Search} href="/resultats">Trouver un médecin</BoutonLien>
      </EnTetePage>
      {erreur && favoris.length > 0 && (
        <Message ton="attente" action={<Bouton onClick={recharger}>Réessayer</Bouton>}>La liste n’a pas pu être mise à jour.</Message>
      )}
      <Carte corps={false}>
        {chargement ? (
          [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={88} /></div>)
        ) : erreur && favoris.length === 0 ? (
          <EtatErreur titre="Vos favoris n’ont pas pu être chargés" reessayer={recharger} />
        ) : favoris.length === 0 ? (
          <EtatVide icone={Heart} titre="Aucun favori pour l’instant">
            Sur la fiche d’un médecin, touchez « Favori » : il apparaîtra ici et vous n’aurez plus à le chercher.
          </EtatVide>
        ) : (
          <ul className="vt-pieces">
            {p.tranche.map((m) => (
              <li key={m.id}>
                <div className="vt-identite">
                  <Avatar nom={m.nom} photo={m.photo} />
                  <div className="vt-piece-texte">
                    <p className="vt-fort">{m.civilite} {m.nom}</p>
                    <p className="vt-meta">{[m.specialite, m.etablissement, m.ville].filter(Boolean).join(" · ")}</p>
                    {(m.nbAvis > 0 || m.tarif) && (
                      <div className="vt-rangee">
                        {m.nbAvis > 0 && <span className="vt-avec-icone vt-meta"><Etoiles note={m.note ?? 0} />{m.nbAvis} avis</span>}
                        {m.tarif ? <span className="vt-fort vt-num">{formatGNF(m.tarif)}</span> : null}
                      </div>
                    )}
                  </div>
                </div>
                <div className="vt-rangee">
                  <BoutonLien href={`/medecin/${m.id}`} aria-label={`Prendre rendez-vous avec ${m.civilite} ${m.nom}`}>
                    Prendre rendez-vous
                  </BoutonLien>
                  <Bouton
                    className="vt-texte-danger" enCours={enCours === m.id} onClick={() => retirer(m)}
                    aria-label={`Retirer ${m.civilite} ${m.nom} de mes favoris`}
                  >
                    Retirer
                  </Bouton>
                </div>
              </li>
            ))}
          </ul>
        )}
        <PiedPagination {...p} onPage={p.setPage} libelle="favoris" />
      </Carte>
    </PatientShell>
  );
}
