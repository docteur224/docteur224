-- Docteur 224 — Chatbot : pièces jointes et messages vocaux
--
-- Un message du visiteur peut porter UN fichier (image, PDF ou vocal). Il est
-- destiné à l'équipe : l'IA ne le reçoit jamais.
--
-- Bucket privé SANS policy, comme les tables `chatbot_*` : le dépôt et la
-- lecture passent par des routes serveur qui vérifient à qui est le fil.
--
-- Effacer une ligne n'efface pas le fichier. Un trigger inscrit donc chaque
-- fichier orphelin dans `chatbot_fichiers_a_effacer`, quelle que soit la cause
-- (purge d'un mois, fermeture du compte), et la vidange par-minute les retire
-- du stockage.
--
-- Additive et rejouable sans casse.

alter table chatbot_messages
  add column if not exists piece_path text,
  add column if not exists piece_genre text,
  add column if not exists piece_type text,
  add column if not exists piece_nom text,
  add column if not exists piece_duree smallint; -- secondes, vocal seulement

alter table chatbot_messages drop constraint if exists chatbot_messages_piece;
alter table chatbot_messages add constraint chatbot_messages_piece check (
  (piece_path is null and piece_genre is null)
  or (piece_path is not null and piece_type is not null and char_length(piece_nom) <= 120
      and piece_genre in ('image', 'document', 'vocal'))
);
-- Sert les plafonds de dépôt sur 24 heures.
create index if not exists chatbot_messages_pieces
  on chatbot_messages (cree_le desc) where piece_path is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chatbot', 'chatbot', false, 4194304,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/ogg'])
on conflict (id) do nothing;

create table if not exists chatbot_fichiers_a_effacer (
  chemin text primary key,
  cree_le timestamptz not null default now()
);
alter table chatbot_fichiers_a_effacer enable row level security;

create or replace function chatbot_piece_orpheline() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into chatbot_fichiers_a_effacer (chemin) values (old.piece_path) on conflict do nothing;
  return old;
end;
$$;
revoke execute on function chatbot_piece_orpheline() from public, anon, authenticated;
drop trigger if exists chatbot_messages_piece_orpheline on chatbot_messages;
create trigger chatbot_messages_piece_orpheline after delete on chatbot_messages
  for each row when (old.piece_path is not null) execute function chatbot_piece_orpheline();
