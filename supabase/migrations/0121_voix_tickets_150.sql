-- Docteur 224 — Voix des annonces : tickets 1 à 150 (99 jusqu'ici)
--
-- La numérotation des tickets n'avait pas de plafond : seule la voix s'arrêtait
-- à 99. Cette migration élargit le nom de son accepté, sans toucher aux sons
-- déjà rangés. Rejouable. À appliquer AVANT de créer des sons au-delà de 99.

alter table voix_sons drop constraint if exists voix_sons_son_check;
alter table voix_sons add constraint voix_sons_son_check
  check (son ~ '^(ticket-(0[1-9]|[1-9][0-9]|1[0-4][0-9]|150)|cabinet-(0[1-9]|1[0-9]|20))$');
