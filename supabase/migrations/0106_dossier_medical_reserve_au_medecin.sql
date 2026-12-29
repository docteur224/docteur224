-- 0106 : le dossier médical est réservé au médecin
--
-- L'écran « Mes permissions » le dit à l'assistant(e) : les dossiers médicaux
-- ne lui sont jamais accessibles, quelles que soient les cases cochées. Deux
-- policies de lecture disaient l'inverse, sans même exiger une permission :
--   - sel_docs (0015) : ordonnances et documents remis par le médecin ;
--   - sel_infos_medicales (0063) : groupe sanguin, allergies, antécédents,
--     traitements en cours.
-- On retire l'assistant(e) des deux. Les autres conditions sont recopiées
-- telles quelles ; aucune donnée n'est modifiée. Rejouable.

begin;

drop policy if exists sel_docs on documents_patient;
create policy sel_docs on documents_patient for select
  using (
    patient_id = auth.uid()
    or proche_du_patient(proche_id)
    or medecin_id = auth.uid()
    or exists (
      select 1 from partages_document p
      where p.document_id = documents_patient.id and p.medecin_id = auth.uid()
    )
  );

drop policy if exists sel_infos_medicales on infos_medicales;
create policy sel_infos_medicales on infos_medicales for select
  using (
    patient_id = auth.uid()
    or proche_du_patient(proche_id)
    or medecin_suit_beneficiaire(auth.uid(), patient_id, proche_id, patient_sans_compte_id)
    or est_admin()
  );

commit;
