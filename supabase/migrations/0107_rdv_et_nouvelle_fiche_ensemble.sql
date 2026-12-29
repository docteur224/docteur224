-- 0107 : la nouvelle fiche et son rendez-vous naissent ensemble, ou pas du tout
--
-- Le cabinet créait la fiche patient, puis le rendez-vous, en deux envois : un
-- créneau pris entre-temps laissait une fiche sans rendez-vous. Ici, tout tient
-- dans une seule transaction. Même principe que `creer_rdv_centre_appel` (0046).
--
-- SECURITY INVOKER, volontairement : les policies et les gardes d'insertion de
-- `patients_sans_compte` et de `rendez_vous` s'appliquent telles quelles. La
-- fonction n'accorde aucun droit de plus.
--
-- L'identifiant est tiré d'avance : le relire après l'insertion exigerait la
-- permission « Voir l'agenda », que « Créer un rendez-vous » ne suppose pas.

create or replace function creer_rdv_nouvelle_fiche(
  p_medecin_id uuid,
  p_date date,
  p_heure time,
  p_motif text,
  p_source text,
  p_nom text,
  p_prenom text,
  p_telephone text
) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_fiche uuid := gen_random_uuid();
  v_role role_utilisateur;
begin
  select role into v_role from utilisateurs where id = auth.uid();
  if v_role is null or v_role not in ('medecin', 'assistant', 'admin') then
    raise exception 'Réservé au cabinet.' using errcode = '42501';
  end if;

  if coalesce(btrim(p_nom), '') = '' or coalesce(btrim(p_prenom), '') = '' then
    raise exception 'Renseignez le nom et le prénom du patient.';
  end if;

  insert into patients_sans_compte (id, medecin_id, nom, prenom, telephone)
  values (v_fiche, p_medecin_id, btrim(p_nom), btrim(p_prenom), p_telephone);

  insert into rendez_vous (
    medecin_id, date, heure, reserve_par, reserve_par_role,
    patient_sans_compte_id, motif, statut, source
  ) values (
    p_medecin_id, p_date, p_heure, auth.uid(), v_role,
    v_fiche, nullif(btrim(coalesce(p_motif, '')), ''), 'confirme', p_source::source_rdv
  );
end;
$$;

revoke execute on function creer_rdv_nouvelle_fiche(uuid, date, time, text, text, text, text, text) from public, anon;
grant execute on function creer_rdv_nouvelle_fiche(uuid, date, time, text, text, text, text, text) to authenticated;
