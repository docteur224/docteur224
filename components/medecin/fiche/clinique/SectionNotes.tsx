import { Attente, Bouton, Carte, EtatErreur, EtatVide, Statut } from "@/components/vitalis/base";
import { Pencil, Plus, ScrollText } from "@/components/vitalis/icones";
import { derniere, type NoteConsultation } from "@/lib/dossier-clinique";
import { dateHeure } from "./commun";

/** Notes de consultation, la plus récemment modifiée en tête. */
export default function SectionNotes({ notes, chargement, erreur, recharger, consultation, onNouvelle, onOuvrir, onModifier }: {
  notes: NoteConsultation[];
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
  /** Libellé de la consultation rattachée ; `null` pour une note libre. */
  consultation: (rdvId: string | null) => string | null;
  onNouvelle: () => void;
  onOuvrir: (note: NoteConsultation) => void;
  onModifier: (note: NoteConsultation) => void;
}) {
  return (
    <Carte
      titre={chargement || erreur ? "Notes de consultation" : `Notes de consultation (${notes.length})`}
      description="Privées : ni le patient, ni votre assistant(e), ni un confrère ne les voient."
      action={<Bouton niveau="principal" icone={Plus} onClick={onNouvelle}>Nouvelle note</Bouton>}
      corps={false}
    >
      {chargement ? (
        <div className="vt-carte-corps vt-pile"><Attente hauteur={64} /><Attente hauteur={64} /></div>
      ) : erreur ? (
        <EtatErreur titre="Les notes n’ont pas pu être lues" reessayer={recharger} />
      ) : notes.length === 0 ? (
        <EtatVide icone={ScrollText} titre="Aucune note pour l’instant">
          Motif, examen, diagnostic, conduite à tenir : la trace de chaque consultation, versionnée.
        </EtatVide>
      ) : (
        <ul className="vt-pieces vt-pieces-trait vt-pieces-cote">
          {notes.map((n) => {
            const v = derniere(n);
            return (
              <li key={n.id}>
                <div className="vt-piece-texte">
                  <div className="vt-rangee">
                    <b className="vt-fort vt-coupe">{v.motif || "Note de consultation"}</b>
                    {n.versionCourante > 1 && <Statut ton="info" icone={Pencil}>Modifiée · v{n.versionCourante}</Statut>}
                  </div>
                  {v.diagnostic && <p className="vt-texte-libre">{v.diagnostic}</p>}
                  <p className="vt-meta">
                    {consultation(n.rendezVousId) ?? "Note libre"} · {n.versionCourante > 1 ? "modifiée" : "rédigée"} le {dateHeure(n.majLe)}
                  </p>
                </div>
                <div className="vt-rangee">
                  <Bouton onClick={() => onOuvrir(n)}>Ouvrir</Bouton>
                  <Bouton icone={Pencil} onClick={() => onModifier(n)}>Modifier</Bouton>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Carte>
  );
}
