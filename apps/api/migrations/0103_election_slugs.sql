-- Readable names for elections in public links. Existing elections get one from their title.

ALTER TABLE elections ADD COLUMN slug TEXT;

WITH RECURSIVE letters (id, title, position, slug) AS (
  SELECT id, lower(title), 1, '' FROM elections
  UNION ALL
  SELECT id, title, position + 1,
         slug || CASE
           WHEN substr(title, position, 1) BETWEEN 'a' AND 'z' OR substr(title, position, 1) BETWEEN '0' AND '9'
             THEN substr(title, position, 1)
           WHEN slug = '' OR slug LIKE '%-' THEN ''
           ELSE '-'
         END
    FROM letters
   WHERE position <= length(title)
),
slugs (id, slug) AS (
  SELECT id, COALESCE(NULLIF(rtrim(substr(slug, 1, 60), '-'), ''), 'election')
    FROM letters
   WHERE position = length(title) + 1
),
numbered (id, slug, place) AS (
  SELECT id, slug, row_number() OVER (PARTITION BY slug ORDER BY id) FROM slugs
)
UPDATE elections
   SET slug = (SELECT CASE WHEN n.place = 1 THEN n.slug ELSE n.slug || '-' || substr(n.id, length(n.id) - 5) END
                 FROM numbered n
                WHERE n.id = elections.id);

CREATE UNIQUE INDEX elections_slug ON elections (slug);
