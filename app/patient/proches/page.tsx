"use client";

import { useState } from "react";
import { lisible } from "@/components/patient/communs";
import PatientShell from "@/components/patient/PatientShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Avatar, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination,
} from "@/components/vitalis/base";
import { Champ, Liste } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Pencil, Plus, Trash2, Users } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { calculerAge, formatDateCourte } from "@/lib/dates";
import { ajouterProche, LIENS_PROCHE, modifierProche, supprimerProche, useProches, type Proche } from "@/lib/patient";

/** Mes proches : le patient réserve pour eux, sans qu'ils aient de compte. */
export default function MesProches() {
  const { proches, recharger, chargement, erreur } = useProches();
  const p = usePagination(proches, 10);
  const [fiche, setFiche] = useState<Proche | "nouveau" | null>(null);
  const [aSupprimer, setASupprimer] = useState<Proche | null>(null);

  return (
    <PatientShell>
      <EnTetePage titre="Mes proches" description="Réservez pour vos enfants ou vos proches, sans compte séparé">
        <Bouton niveau="principal" icone={Plus} onClick={() => setFiche("nouveau")}>Ajouter un proche</Bouton>
      </EnTetePage>
      <Message>
        Un proche n’a pas besoin de compte : vous prenez et gérez ses rendez-vous. Lors d’une réservation, choisissez
        simplement « Pour qui ».
      </Message>

      {erreur && proches.length > 0 && (
        <Message ton="attente" action={<Bouton onClick={recharger}>Réessayer</Bouton>}>La liste n’a pas pu être mise à jour.</Message>
      )}
      <Carte titre="Proches enregistrés" corps={false}>
        {chargement ? (
          [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={52} /></div>)
        ) : erreur && proches.length === 0 ? (
          <EtatErreur titre="Vos proches n’ont pas pu être chargés" reessayer={recharger} />
        ) : proches.length === 0 ? (
          <EtatVide icone={Users} titre="Aucun proche enregistré">Ajoutez un enfant, un conjoint ou un parent pour réserver à sa place.</EtatVide>
        ) : (
          <ul className="vt-lignes">
            {p.tranche.map((x) => {
              const nom = `${x.prenom} ${x.nom}`;
              const age = calculerAge(x.dateNaissance);
              return (
                <li key={x.id} className="vt-ligne">
                  <Avatar nom={nom} />
                  <div className="vt-ligne-texte">
                    <p className="vt-fort">{nom}</p>
                    <p className="vt-meta">
                      {[
                        x.lien,
                        x.dateNaissance && `${age} an${age > 1 ? "s" : ""}`,
                        x.dateNaissance && `${x.genre === "Femme" ? "née" : "né"} le ${formatDateCourte(x.dateNaissance)}`,
                      ].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="vt-ligne-suite">
                    <Bouton icone={Pencil} aria-label={`Modifier ${nom}`} onClick={() => setFiche(x)}>Modifier</Bouton>
                    <Bouton icone={Trash2} className="vt-texte-danger" aria-label={`Supprimer ${nom}`} onClick={() => setASupprimer(x)}>
                      Supprimer
                    </Bouton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <PiedPagination {...p} onPage={p.setPage} libelle="proches" />
      </Carte>

      {fiche && <FicheProche proche={fiche === "nouveau" ? null : fiche} onFermer={() => setFiche(null)} apres={recharger} />}
      {aSupprimer && (
        <Confirmation
          destructif titre={`Supprimer ${aSupprimer.prenom} ${aSupprimer.nom} ?`} action="Supprimer ce proche"
          onFermer={() => setASupprimer(null)}
          onConfirmer={async () => {
            const res = await supprimerProche(aSupprimer.id);
            if (res.erreur) return lisible(res.erreur);
            notifier(`${aSupprimer.prenom} ${aSupprimer.nom} a été retiré de vos proches.`);
            recharger();
          }}
        >
          Vous ne pourrez plus réserver pour cette personne. Un proche qui a déjà des rendez-vous ne peut pas être supprimé.
        </Confirmation>
      )}
    </PatientShell>
  );
}

/** En cas d'échec, la fenêtre reste ouverte avec la saisie. */
function FicheProche({ proche, onFermer, apres }: { proche: Proche | null; onFermer: () => void; apres: () => void }) {
  const depart = {
    nom: proche?.nom ?? "", prenom: proche?.prenom ?? "", lien: proche?.lien ?? LIENS_PROCHE[0],
    dateNaissance: proche?.dateNaissance ?? "", genre: proche?.genre ?? "Femme",
  };
  const verrou = useVerrou();
  const [champs, setChamps] = useState(depart);
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const poser = (cle: keyof typeof depart) => (e: { target: { value: string } }) => setChamps((c) => ({ ...c, [cle]: e.target.value }));
  const manque = (cle: keyof typeof depart, message: string) => (tente && !champs[cle].trim() ? message : null);

  async function enregistrer() {
    if (!champs.nom.trim() || !champs.prenom.trim() || !champs.dateNaissance) return setTente(true);
    setEnCours(true);
    setErreur("");
    const res = await (proche ? modifierProche(proche.id, champs) : ajouterProche(champs)).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    notifier(`${champs.prenom} ${champs.nom} a été ${proche ? "mis à jour" : "ajouté à vos proches"}.`);
    apres();
    onFermer();
  }

  return (
    <Fenetre
      titre={proche ? `Modifier ${proche.prenom} ${proche.nom}` : "Ajouter un proche"} onFermer={onFermer} bloquee={enCours}
      modifiee={JSON.stringify(champs) !== JSON.stringify(depart)} onEnvoyer={() => verrou(enregistrer)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton niveau="principal" type="submit" enCours={enCours}>Enregistrer</Bouton>
        </>
      }
    >
      <div className="vt-grille">
        <Champ libelle="Prénom" required value={champs.prenom} onChange={poser("prenom")} erreur={manque("prenom", "Indiquez le prénom.")} />
        <Champ libelle="Nom" required value={champs.nom} onChange={poser("nom")} erreur={manque("nom", "Indiquez le nom.")} />
        <Liste libelle="Lien avec vous" required value={champs.lien} onChange={poser("lien")}>
          {[...new Set([...LIENS_PROCHE, depart.lien])].map((l) => <option key={l}>{l}</option>)}
        </Liste>
        <Champ
          type="date" libelle="Date de naissance" required value={champs.dateNaissance} onChange={poser("dateNaissance")}
          erreur={manque("dateNaissance", "Indiquez la date de naissance.")}
        />
        <Liste libelle="Genre" value={champs.genre} onChange={poser("genre")}>
          <option>Femme</option>
          <option>Homme</option>
        </Liste>
      </div>
      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
    </Fenetre>
  );
}
