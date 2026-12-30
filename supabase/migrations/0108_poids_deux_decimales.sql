-- 0108 : le poids se garde à deux décimales, et rien ne s'arrondit en silence
--
-- `poids_kg` valait numeric(5, 1) : un nourrisson de 3,25 kg était enregistré à
-- 3,3 kg, sans que rien ne le dise. Les doses se calculent au poids : l'écart
-- compte. La glycémie garde ses deux décimales, l'usage des laboratoires.
--
-- Une valeur plus précise que la colonne est désormais REFUSÉE, avec une phrase
-- claire, au lieu d'être arrondie. Les bornes ne changent pas.
--
-- Les poids déjà enregistrés gardent leur valeur : la décimale perdue ne se
-- retrouve pas. Migration rejouable.

alter table constantes alter column poids_kg type numeric(5, 2);

create or replace function ajouter_constantes(
  p_patient_id uuid default null,
  p_proche_id uuid default null,
  p_sans_compte_id uuid default null,
  p_rendez_vous_id uuid default null,
  p_mesure_le timestamptz default null,
  p_poids_kg numeric default null,
  p_tension_sys integer default null,
  p_tension_dia integer default null,
  p_glycemie_gl numeric default null,
  p_glycemie_contexte text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_quand timestamptz := coalesce(p_mesure_le, now());
  v_id uuid;
begin
  perform verifier_ecriture_clinique(p_patient_id, p_proche_id, p_sans_compte_id, p_rendez_vous_id);
  -- Cinq minutes de marge pour une horloge de téléphone en avance ; au-delà,
  -- une mesure « de demain » est une erreur de date.
  if v_quand > now() + interval '5 minutes' then
    raise exception 'La date de mesure est dans le futur.';
  end if;
  if (p_tension_sys is null) <> (p_tension_dia is null) then
    raise exception 'Une tension se note avec ses deux chiffres : systolique et diastolique.';
  end if;
  if p_glycemie_gl is not null and p_glycemie_contexte is null then
    raise exception 'Précisez si la glycémie a été mesurée à jeun, après un repas ou au hasard.';
  end if;
  if p_glycemie_contexte is not null and p_glycemie_contexte not in ('a_jeun', 'apres_repas', 'au_hasard') then
    raise exception 'Contexte de glycémie inconnu : %', p_glycemie_contexte;
  end if;
  -- La colonne arrondirait sans le dire.
  if p_poids_kg <> round(p_poids_kg, 2) then
    raise exception 'Le poids se note avec deux décimales au plus, par exemple 3,25.';
  end if;
  if p_glycemie_gl <> round(p_glycemie_gl, 2) then
    raise exception 'La glycémie se note avec deux décimales au plus, par exemple 1,05.';
  end if;

  insert into constantes (
    medecin_id, patient_id, proche_id, patient_sans_compte_id, rendez_vous_id, mesure_le,
    poids_kg, tension_sys, tension_dia, glycemie_gl, glycemie_contexte, saisi_par
  ) values (
    auth.uid(), p_patient_id, p_proche_id, p_sans_compte_id, p_rendez_vous_id, v_quand,
    p_poids_kg, p_tension_sys, p_tension_dia, p_glycemie_gl,
    case when p_glycemie_gl is null then null else p_glycemie_contexte::contexte_glycemie end,
    auth.uid()
  ) returning id into v_id;

  perform ecrire_audit('A saisi des constantes', 'constantes', v_id, null);
  return v_id;
end;
$$;

revoke execute on function ajouter_constantes(uuid, uuid, uuid, uuid, timestamptz, numeric, integer, integer, numeric, text) from public, anon;
grant execute on function ajouter_constantes(uuid, uuid, uuid, uuid, timestamptz, numeric, integer, integer, numeric, text) to authenticated;
