-- Affiner l’orange Place Local vers une teinte légèrement plus claire.
update public.pl_site_appearance set accent='#ff6b10' where id=1 and lower(accent)='#fe5e00';
