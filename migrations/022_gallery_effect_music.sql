-- Gallery posts can carry an animated filter and a built-in soundtrack.
-- Both are short ids (see GALLERY_EFFECTS / GALLERY_TRACKS in
-- functions/api/gallery/[[path]].js); NULL means none.
-- The API works without these columns and starts using them once they exist.
--
--   npx wrangler d1 execute emwiki-accounts --remote --file=migrations/022_gallery_effect_music.sql

ALTER TABLE gallery_items ADD COLUMN effect TEXT;
ALTER TABLE gallery_items ADD COLUMN music TEXT;
