-- Retour en arrière de la migration 0117 (une lettre par appareil).
-- N'efface que les lettres attribuées : les tickets déjà donnés restent.
begin;
drop function if exists salle_lettre_appareil(uuid, uuid);
drop table if exists salle_appareils;
commit;
