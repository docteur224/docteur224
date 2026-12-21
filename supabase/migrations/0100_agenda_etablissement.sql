-- ============================================================
-- Docteur 224 — Agenda de l'établissement (vue semaine)
--
-- Le tableau de bord établissement gagne un calendrier hebdomadaire de
-- tous ses médecins. Comme pour `statistiques_etablissement` (0054), le
-- gestionnaire n'a AUCUNE policy de lecture sur `rendez_vous` — et c'est
-- volontaire : un rendez-vous appartient au médecin et à son patient.
--
-- Cette fonction traverse la frontière une seule fois, sous contrôle
-- (SECURITY DEFINER borné au gestionnaire de l'établissement), et ne rend
-- que la CHARGE : identifiant du rendez-vous, jour, heure, statut et
-- médecin — JAMAIS un nom de patient, ni le motif. Le cloisonnement reste
-- entier, exactement comme la carte « Prochains rendez-vous ».
--
-- Les rendez-vous annulés sont écartés : le calendrier montre l'occupation
-- réelle, pas des cases libérées.
-- ============================================================

create or replace function rendez_vous_etablissement_semaine(
  p_etablissement_id uuid,
  p_du date,
  p_au date
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_ok boolean;
  v_medecins uuid[];
  v_resultat jsonb;
begin
  -- Garde : seul le gestionnaire de CET établissement (ou un admin) lit
  -- son agenda. Même contrôle que statistiques_etablissement.
  select exists (
    select 1 from etablissements e
    where e.id = p_etablissement_id
      and (e.gestionnaire_id = auth.uid() or est_admin())
  ) into v_ok;
  if not v_ok then
    raise exception 'Agenda réservé au gestionnaire de l''établissement.';
  end if;

  -- Bornes de sécurité sur la fenêtre : un intervalle ouvert ou démesuré
  -- ne doit pas balayer tout l'historique de la plateforme.
  if p_du is null or p_au is null or p_au < p_du or (p_au - p_du) > 45 then
    raise exception 'Fenêtre de dates invalide.';
  end if;

  select coalesce(array_agg(m.id), '{}') into v_medecins
  from medecins m where m.etablissement_id = p_etablissement_id;

  -- L'alias "medecinId" est entre guillemets : le client lit du camelCase.
  select coalesce(jsonb_agg(to_jsonb(p) order by p.date, p.heure), '[]'::jsonb)
  into v_resultat
  from (
    select rdv.id, rdv.date, rdv.heure, rdv.statut, rdv.medecin_id as "medecinId"
    from rendez_vous rdv
    where rdv.medecin_id = any (v_medecins)
      and rdv.date >= p_du
      and rdv.date <= p_au
      and rdv.statut <> 'annule'
    order by rdv.date, rdv.heure
  ) p;

  return v_resultat;
end;
$$;

grant execute on function rendez_vous_etablissement_semaine(uuid, date, date) to authenticated;
