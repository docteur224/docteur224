-- Retour en arrière de la migration 0120 (voix des annonces).
-- Les TV reprennent le carillon seul, et les fichiers de `public/sons` s'il y en a.
-- Le bucket « voix-annonces » se vide et se supprime depuis Supabase (Storage).
begin;
drop function if exists voix_poser_son(uuid, text, text, boolean);
drop function if exists voix_retirer(uuid, text);
drop function if exists voix_publier(uuid, boolean);
drop function if exists voix_regler_langue(text, boolean);
drop table if exists voix_langues;
drop table if exists voix_sons;
drop table if exists voix_annonces;
commit;
