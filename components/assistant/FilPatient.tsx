import { lisible } from "@/components/assistant/communs";
import FilConversation from "@/components/messages/FilConversation";

/** Le fil d'un patient, vu du cabinet. */
export default function FilPatient({ patient, objet, ...reste }: {
  patientId: string;
  medecinId: string;
  patient: string;
  objet: string | null;
  /** Retour à la liste, sur téléphone. */
  onFermer: () => void;
  /** Après un envoi ou une lecture : la liste recompte ses non-lus. */
  onActivite: () => void;
}) {
  return (
    <FilConversation
      {...reste} cote="cabinet" interlocuteur={patient} traduire={lisible}
      sousTitre={<p className="vt-meta">{objet && `${objet}. `}Vous répondez au nom du médecin.</p>}
    />
  );
}
