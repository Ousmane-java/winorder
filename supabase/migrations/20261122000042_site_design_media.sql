-- Design des sites : la vidéo de couverture d'un snack (courte boucle MP4/WebM) est envoyée dans le même stockage
-- que les photos. On autorise ces deux formats et on relève la limite à 10 Mo (les images restent limitées à 3 Mo par l'application).
-- La colonne tenants.theme_template existe déjà (migration 24) : « moderne » est le gabarit par défaut côté application,
-- et l'ancienne valeur « default » est lue comme « moderne » (src/lib/design/templates.ts).
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'],
    file_size_limit = 10485760
where id = 'tenant-assets';
