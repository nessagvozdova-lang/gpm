INSERT INTO "Category" ("id", "slug", "name", "image", "nameRu", "nameRo", "nameEn")
VALUES (
  'gpm-hand-luggage',
  'hand-luggage',
  'Hand luggage',
  '/images/luggage-gpm.jpg',
  'Ручная кладь',
  'Bagaj de mână',
  'Hand luggage'
)
ON CONFLICT ("slug") DO NOTHING;
