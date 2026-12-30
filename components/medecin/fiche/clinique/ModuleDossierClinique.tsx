"use client";

import { useCallback, useMemo, useState } from "react";
import { notifier } from "@/components/vitalis/notifications";
import { formatDateCourte } from "@/lib/dates";
import { beneficiaireDeCle, useConstantes, useNotes, type NoteConsultation } from "@/lib/dossier-clinique";
import { rdvPasse } from "@/lib/statuts-rdv";
import type { ContexteFiche } from "../contexte";
import { AttenteModule } from "../modules";
import DetailNote from "./DetailNote";
import EditeurNote from "./EditeurNote";
import SaisieConstantes from "./SaisieConstantes";
import SectionChronologie from "./SectionChronologie";
import SectionConstantes from "./SectionConstantes";
import SectionConsultations from "./SectionConsultations";
import SectionNotes from "./SectionNotes";

/*
 * Module « Dossier clinique » de la fiche patient (onglet par défaut).
 *
 * Quatre sections, dans l'ordre où on les consulte en début de consultation :
 * les constantes (où en est-il ?), les notes (qu'avait-on conclu ?),
 * l'historique des consultations, puis la chronologie complète. Chacune dit
 * quand elle n'a pas pu être lue : jamais une panne sous l'air d'une liste vide.
 *
 * Notes et constantes sont privées au médecin auteur : la base l'impose
 * (RLS, migration 0064), ce module n'a aucun filtre à poser.
 */
export default function ModuleDossierClinique({ ctx }: { ctx: ContexteFiche }) {
  const { cle, dossier, chargementRdvs, erreurRdvs, nomComplet, annoncer } = ctx;
  const beneficiaire = useMemo(() => beneficiaireDeCle(cle), [cle]);

  const [revNotes, setRevNotes] = useState(0);
  const [revConstantes, setRevConstantes] = useState(0);
  const { notes, chargement: chargementNotes, erreur: erreurNotes } = useNotes(beneficiaire, revNotes);
  const { mesures, chargement: chargementConstantes, erreur: erreurConstantes } = useConstantes(beneficiaire, revConstantes);
  const relireNotes = () => setRevNotes((r) => r + 1);
  const relireConstantes = () => setRevConstantes((r) => r + 1);

  const [editeur, setEditeur] = useState<{ note?: NoteConsultation; rdv?: string | null } | null>(null);
  const [detail, setDetail] = useState<NoteConsultation | null>(null);
  const [saisie, setSaisie] = useState(false);

  /* Consultations : rendez-vous passés qui ont eu (ou ont pu avoir) lieu.
     Un rendez-vous annulé ou manqué n'est pas une consultation. Les
     rendez-vous du dossier arrivent du plus récent au plus ancien. */
  const consultations = useMemo(
    () => (dossier?.rdvs ?? []).filter((r) => rdvPasse(r.date, r.heure) && r.statut !== "annule" && r.statut !== "absent"),
    [dossier?.rdvs]
  );

  /** `null` pour une note libre, et pour elle seule. */
  const libelleConsultation = useCallback(
    (rdvId: string | null) => {
      if (!rdvId) return null;
      const r = (dossier?.rdvs ?? []).find((x) => x.id === rdvId);
      if (r) return `Consultation du ${formatDateCourte(r.date)} à ${r.heure}`;
      return chargementRdvs ? "Rendez-vous rattaché, lecture en cours"
        : erreurRdvs ? "Rendez-vous rattaché, non lu" : "Rendez-vous rattaché, introuvable";
    },
    [dossier?.rdvs, chargementRdvs, erreurRdvs]
  );

  if (!dossier) return <AttenteModule />;

  return (
    <div className="vt-pile">
      {editeur && (
        <EditeurNote
          beneficiaire={beneficiaire} nomPatient={nomComplet} note={editeur.note} rdvInitial={editeur.rdv}
          consultations={consultations} rattachement={libelleConsultation}
          onFermer={() => setEditeur(null)}
          onEnregistre={(m) => {
            setEditeur(null);
            relireNotes();
            annoncer(m);
          }}
        />
      )}
      {detail && (
        <DetailNote
          note={detail} consultation={libelleConsultation(detail.rendezVousId)} onFermer={() => setDetail(null)}
          onModifier={() => {
            setDetail(null);
            setEditeur({ note: detail });
          }}
        />
      )}
      {saisie && (
        <SaisieConstantes
          beneficiaire={beneficiaire} nomPatient={nomComplet} consultations={consultations} onFermer={() => setSaisie(false)}
          onEnregistre={(m) => {
            setSaisie(false);
            relireConstantes();
            annoncer(m);
          }}
        />
      )}

      <SectionConstantes
        mesures={mesures} chargement={chargementConstantes} erreur={!!erreurConstantes} recharger={relireConstantes}
        onSaisir={() => setSaisie(true)}
        onChange={(m) => {
          relireConstantes();
          annoncer(m);
        }}
      />
      <SectionNotes
        notes={notes} chargement={chargementNotes} erreur={!!erreurNotes} recharger={relireNotes} consultation={libelleConsultation}
        onNouvelle={() => setEditeur({})} onOuvrir={setDetail} onModifier={(note) => setEditeur({ note })}
      />
      <SectionConsultations
        consultations={consultations} notes={notes} chargement={chargementRdvs || chargementNotes}
        erreur={erreurRdvs} recharger={ctx.rechargerRdvs} notesNonLues={!!erreurNotes}
        onOuvrir={setDetail} onRediger={(rdv) => setEditeur({ rdv })}
      />
      <SectionChronologie
        beneficiaire={beneficiaire} revision={revNotes + revConstantes + ctx.revision("documents")}
        onOuvrirNote={(id) => {
          const n = notes.find((x) => x.id === id);
          if (n) setDetail(n);
          else notifier("Cette note n’a pas pu être lue. Rechargez les notes, puis réessayez.", "erreur");
        }}
      />
    </div>
  );
}
