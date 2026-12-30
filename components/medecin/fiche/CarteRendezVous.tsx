"use client";

import { useMemo, useState } from "react";
import { lisible, StatutRdv } from "@/components/assistant/communs";
import { Attente, Bouton, Carte, EtatErreur, EtatVide, PiedPagination } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Calendar, CalendarCheck, Check, Pencil, UserCheck, UserX, type Icone } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { formatDateCourte } from "@/lib/dates";
import { confirmerRdvMedecin, marquerAbsentRdv, qualifierRdv, type RdvDossier } from "@/lib/pro";
import { estCorrigeable, estMarquablePresent, rdvPasse, statutAffiche } from "@/lib/statuts-rdv";

const PAR_PAGE = 5;

type Cible = "present" | "honore" | "absent" | "confirme";
const FAIT: Record<Cible, string> = {
  present: "Patient marqué présent.",
  honore: "Rendez-vous marqué comme honoré.",
  absent: "Patient marqué comme non honoré.",
  confirme: "Rendez-vous confirmé.",
};

/**
 * Rendez-vous du patient avec ce praticien.
 *
 * Un rendez-vous PASSÉ ne reste pas « en attente » : il attend d'être
 * qualifié — honoré ou non — et le geste tient en un appui, là où on lit la
 * ligne. L'état « à qualifier » se déduit, il n'est jamais écrit (voir
 * lib/statuts-rdv.ts).
 */
export default function CarteRendezVous({ rdvs: lus, chargement, erreur, recharger }: {
  rdvs: RdvDossier[];
  chargement: boolean;
  /** Lecture échouée : la liste est vide faute de réponse. */
  erreur: boolean;
  recharger: () => void;
}) {
  const [vue, setVue] = useState<"a_venir" | "historique">("historique");
  const [pageChoisie, setPage] = useState(0);
  /* Mises à jour optimistes : la ligne change d'état avant la réponse du
     serveur, et revient en arrière si l'écriture échoue. Sur une connexion
     lente, attendre l'aller-retour donnait l'impression d'un clic perdu. */
  const [statutsLocaux, setStatutsLocaux] = useState<Record<string, string>>({});
  const [enCours, setEnCours] = useState<string | null>(null);
  const verrou = useVerrou();

  const rdvs = useMemo(() => lus.map((r) => ({ ...r, statut: statutsLocaux[r.id] ?? r.statut })), [lus, statutsLocaux]);
  // Le plus proche en tête pour ce qui vient, le plus récent en tête pour ce
  // qui est passé : dans les deux cas, ce qu'on cherche est en haut.
  const aVenir = useMemo(() => rdvs.filter((r) => !rdvPasse(r.date, r.heure)).reverse(), [rdvs]);
  const historique = useMemo(() => rdvs.filter((r) => rdvPasse(r.date, r.heure)), [rdvs]);

  const pages = Math.max(1, Math.ceil(historique.length / PAR_PAGE));
  const page = Math.min(pageChoisie, pages - 1);
  const visibles = vue === "a_venir" ? aVenir : historique.slice(page * PAR_PAGE, (page + 1) * PAR_PAGE);
  // Une liste pas encore lue, ou non lue, n'est pas une liste vide : pas de « 0 ».
  const su = !chargement && !erreur;

  async function agir(rdv: RdvDossier, cible: Cible, correction?: boolean) {
    const precedent = statutsLocaux[rdv.id];
    setEnCours(rdv.id);
    setStatutsLocaux((s) => ({ ...s, [rdv.id]: cible }));
    // « Absent » et « confirmé » passent par le serveur (ils préviennent le
    // patient) ; « présent » et « honoré » par la base directement.
    const envoi: Promise<{ erreur?: string; previenu?: boolean }> =
      cible === "confirme" ? confirmerRdvMedecin(rdv.id)
        : cible === "absent" ? marquerAbsentRdv(rdv.id, { correction })
          : qualifierRdv(rdv.id, cible, correction);
    const res = await envoi.catch((e: Error) => ({ erreur: e.message || "L’opération n’a pas abouti.", previenu: undefined }));
    setEnCours(null);
    if (res.erreur) {
      // La ligne retrouve son état : l'écran n'affirme pas un changement refusé.
      setStatutsLocaux((s) => {
        const copie = { ...s };
        if (precedent === undefined) delete copie[rdv.id];
        else copie[rdv.id] = precedent;
        return copie;
      });
      return notifier(lisible(res.erreur), "erreur");
    }
    const previent = cible === "confirme" || cible === "absent";
    notifier(
      previent && !res.previenu ? `${FAIT[cible]} Le patient n’a pas pu être prévenu par message.`
        : cible === "confirme" ? "Rendez-vous confirmé. Le patient est prévenu." : FAIT[cible]
    );
  }

  return (
    <Carte titre={su ? `Rendez-vous (${rdvs.length})` : "Rendez-vous"} corps={false}>
      {erreur ? (
        <EtatErreur titre="Les rendez-vous n’ont pas pu être lus" reessayer={recharger} />
      ) : (
        <>
          <div className="vt-carte-corps vt-sous-tete">
            <Segments
              libelle="Rendez-vous à afficher" valeur={vue} onChange={setVue}
              options={[
                { cle: "a_venir", libelle: "À venir", nombre: su ? aVenir.length : undefined },
                { cle: "historique", libelle: "Historique", nombre: su ? historique.length : undefined },
              ]}
            />
          </div>
          {chargement ? (
            <div className="vt-carte-corps"><Attente hauteur={160} /></div>
          ) : visibles.length === 0 ? (
            <EtatVide icone={Calendar} titre={vue === "a_venir" ? "Aucun rendez-vous à venir avec vous" : "Aucun rendez-vous passé avec vous"} />
          ) : (
            <ul className="vt-pieces vt-pieces-trait">
              {visibles.map((r) => (
                <LigneRdv
                  key={r.id} rdv={r} occupe={enCours === r.id} fige={enCours !== null}
                  agir={(cible, correction) => void verrou(() => agir(r, cible, correction))}
                />
              ))}
            </ul>
          )}
          {vue === "historique" && (
            <PiedPagination
              libelle="rendez-vous" page={page} pages={pages} total={historique.length} onPage={setPage}
              premier={page * PAR_PAGE + 1} dernier={Math.min(historique.length, (page + 1) * PAR_PAGE)}
            />
          )}
        </>
      )}
    </Carte>
  );
}

/**
 * Les actions ne paraissent que là où elles ont un sens. Un statut de présence
 * déjà posé se reprend par « Corriger » : lui seul autorise un retour en arrière.
 */
function LigneRdv({ rdv, occupe, fige, agir }: {
  rdv: RdvDossier;
  occupe: boolean;
  /** Un geste est en cours sur la carte : les autres attendent. */
  fige: boolean;
  agir: (cible: Cible, correction?: boolean) => void;
}) {
  const [corrige, setCorrige] = useState(false);
  const etat = statutAffiche(rdv);
  const passe = rdvPasse(rdv.date, rdv.heure);
  const corrigeable = estCorrigeable(rdv);
  const geste = (libelle: string, icone: Icone, cible: Cible) => (
    <Bouton icone={icone} disabled={fige} onClick={() => agir(cible)}>{libelle}</Bouton>
  );
  const correction = (libelle: string, cible: Cible) => (
    <Bouton disabled={fige} onClick={() => { setCorrige(false); agir(cible, true); }}>{libelle}</Bouton>
  );

  return (
    <li aria-busy={occupe || undefined}>
      <div className="vt-rangee vt-entre">
        <b className="vt-fort vt-num">{formatDateCourte(rdv.date)} · {rdv.heure}</b>
        <StatutRdv rdv={rdv} />
      </div>
      {rdv.motif && <p className="vt-meta vt-coupe">{rdv.motif}</p>}
      {(etat === "en_attente" && !passe) || estMarquablePresent(rdv) || etat === "a_qualifier" || etat === "present" || corrigeable ? (
        <div className="vt-rangee" role="group" aria-label={`Actions, rendez-vous du ${formatDateCourte(rdv.date)} à ${rdv.heure}`}>
          {etat === "en_attente" && !passe && geste("Confirmer", Check, "confirme")}
          {estMarquablePresent(rdv) && geste("Patient présent", UserCheck, "present")}
          {etat === "a_qualifier" && geste("Honoré", CalendarCheck, "honore")}
          {etat === "a_qualifier" && passe && geste("Non honoré", UserX, "absent")}
          {etat === "present" && geste("Marquer comme honoré", CalendarCheck, "honore")}
          {corrigeable && (
            <Bouton icone={Pencil} disabled={fige} aria-expanded={corrige} onClick={() => setCorrige((v) => !v)}>Corriger</Bouton>
          )}
        </div>
      ) : null}
      {corrige && corrigeable && (
        <div className="vt-rangee" role="group" aria-label="Corriger en">
          <span className="vt-meta">Corriger en :</span>
          {rdv.statut !== "present" && correction("Présent", "present")}
          {rdv.statut !== "honore" && passe && correction("Honoré", "honore")}
          {rdv.statut !== "absent" && passe && correction("Non honoré", "absent")}
        </div>
      )}
    </li>
  );
}
