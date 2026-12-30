import SignalAbsent from "@/components/medecin/SignalAbsent";
import { Adresse, Attente, Avatar, Carte } from "@/components/vitalis/base";
import { calculerAge, formatDateCourte } from "@/lib/dates";
import type { DossierPatient } from "@/lib/pro";
import { formatTelephone } from "@/lib/rdv-utils";
import { detailAbsences, estSignale } from "@/lib/suivi-absence";
import type { SignalAbsence } from "@/lib/suivi-absence-donnees";

/**
 * Identité du patient. Le signal d'absence est juste sous le nom : il informe
 * et mène au suivi, il ne restreint aucune action.
 */
export default function CarteIdentite({ dossier, signal, signalPerdu }: {
  dossier: DossierPatient | null;
  /** `undefined` quand le patient n'a aucune absence : aucun signal affiché. */
  signal?: SignalAbsence;
  /** Les absences n'ont pas pu être lues : ne pas laisser croire qu'il n'y en a pas. */
  signalPerdu?: boolean;
}) {
  if (!dossier) {
    return <Carte><div className="vt-pile"><Attente hauteur={40} /><Attente hauteur={120} /></div></Carte>;
  }

  const nom = `${dossier.prenom} ${dossier.nom}`.trim();
  const lignes: [string, React.ReactNode][] = [
    ["Téléphone", dossier.telephone ? formatTelephone(dossier.telephone) : "—"],
    [
      "Naissance",
      dossier.dateNaissance
        ? `${formatDateCourte(dossier.dateNaissance)} · ${calculerAge(dossier.dateNaissance)} ans`
        : "—",
    ],
    ["Sexe", dossier.genre === "M" ? "Masculin" : dossier.genre === "F" ? "Féminin" : "—"],
    ["Ville", dossier.ville || "—"],
    ["E-mail", dossier.email ? <Adresse>{dossier.email}</Adresse> : "—"],
  ];

  return (
    <Carte>
      <div className="vt-pile">
        <div className="vt-identite-patient">
          <Avatar nom={nom} />
          <div className="vt-coupe">
            <h2>{nom}</h2>
            <p className="vt-meta">
              {dossier.type === "proche"
                ? `${dossier.lien} de ${dossier.titulaire}`
                : dossier.type === "sans_compte" ? "Fiche cabinet (sans compte)" : "Compte patient"}
            </p>
          </div>
        </div>
        {signal && estSignale(signal.niveau) && (
          <div className="vt-pile-serree">
            <div><SignalAbsent signal={signal} cle={dossier.cle} nom={nom} /></div>
            <p className="vt-meta">
              {detailAbsences(signal)}
              {signal.derniereAbsence ? ` · dernière le ${formatDateCourte(signal.derniereAbsence)}` : ""}
            </p>
          </div>
        )}
        {signalPerdu && <p className="vt-meta">Absences aux rendez-vous : non lues.</p>}
        <dl className="vt-recap">
          {lignes.map(([libelle, valeur]) => <div key={libelle}><dt>{libelle}</dt><dd className="vt-num">{valeur}</dd></div>)}
        </dl>
      </div>
    </Carte>
  );
}
