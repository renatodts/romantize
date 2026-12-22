-- The owner's photos take the place of the placeholders. A place the team already changed in the
-- panel points at another photo, so it keeps that one.
UPDATE photos
SET path = replace(path, '/assets/placeholders/', '/assets/banners/'),
  width = CASE WHEN path LIKE '%-wide.jpg' THEN 2400 ELSE width END,
  height = CASE
    WHEN path LIKE '%/home-%-wide.jpg' THEN 1350
    WHEN path LIKE '%/colecao-%-wide.jpg' THEN 1000
    ELSE height
  END
WHERE path LIKE '/assets/placeholders/home-%' OR path LIKE '/assets/placeholders/colecao-%';
