-- 0109 : les horaires de la semaine se remplacent d'un bloc, ou pas du tout
--
-- L'écran supprimait les anciens horaires, puis envoyait les nouveaux : une
-- coupure entre les deux laissait le médecin sans aucun créneau réservable.
-- Ici, tout tient dans une seule transaction. Même principe que la 0107.
--
-- SECURITY INVOKER, volontairement : la policy `mod_horaires_types` s'applique
-- telle quelle. La fonction n'accorde aucun droit de plus, et n'écrit que les
-- horaires du compte connecté. Migration rejouable.

create or replace function enregistrer_horaires_hebdo(p_plages jsonb) returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Session expirée.' using errcode = '42501';
  end if;
  if p_plages is null or jsonb_typeof(p_plages) <> 'array' then
    raise exception 'Horaires illisibles.';
  end if;

  -- Deux envois simultanés s'ajouteraient l'un à l'autre : ils passent à tour de rôle.
  perform pg_advisory_xact_lock(hashtext('horaires_types'), hashtext(auth.uid()::text));

  delete from horaires_types where medecin_id = auth.uid();
  insert into horaires_types (medecin_id, jour_semaine, heure_debut, heure_fin)
  select auth.uid(), p.jour, p.debut, p.fin
    from jsonb_to_recordset(p_plages) as p(jour smallint, debut time, fin time);
end;
$$;

revoke execute on function enregistrer_horaires_hebdo(jsonb) from public, anon;
grant execute on function enregistrer_horaires_hebdo(jsonb) to authenticated;
