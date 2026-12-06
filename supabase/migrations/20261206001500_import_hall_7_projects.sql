-- Import the supplied Hall 7 catalogue. Prices of zero are placeholders.
-- Projects with unset prices start as upcoming and are excluded from the public catalogue.
ALTER TABLE public.property_projects
  ADD COLUMN IF NOT EXISTS parent_project_id uuid REFERENCES public.property_projects(id)
    CHECK (parent_project_id IS DISTINCT FROM id);

CREATE INDEX IF NOT EXISTS property_projects_parent_idx
  ON public.property_projects(parent_project_id) WHERE parent_project_id IS NOT NULL;

DO $import_catalogue$
DECLARE
  bridge_parent uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('hall-7-project-catalogue',0));

  WITH catalogue (slug,name,location,category,property_types,status,description) AS (
    VALUES
      ('the-cape','The Cape','Apo Saraji','Unspecified',ARRAY[]::text[],'upcoming',NULL::text),
      ('frontline-retail-center','Frontline Retail Center','Jabi','Commercial',ARRAY[]::text[],'upcoming',NULL),
      ('grey-residence','Grey Residence','Mbora District','Unspecified',ARRAY[]::text[],'upcoming',NULL),
      ('bridge-apartment-and-town-houses','Bridge Apartment and Town houses','Multiple locations','Residential',ARRAY[]::text[],'upcoming',
        'Parent development for Bridge Garnet in Galadimawa and Bridge Peridot in Mbora.'),
      ('bridge-garnet','Bridge Garnet','Galadimawa','Residential',ARRAY['House','Land'],'upcoming',NULL),
      ('bridge-peridot','Bridge Peridot','Mbora','Residential',ARRAY['House'],'upcoming',NULL),
      ('the-pinion','The Pinion','Gaduwa','Unspecified',ARRAY[]::text[],'upcoming',NULL),
      ('trente','Trente','Guzape','Unspecified',ARRAY[]::text[],'upcoming',NULL),
      ('brookshore-residence','Brookshore Residence','Karsana South','Unspecified',ARRAY[]::text[],'upcoming',NULL),
      ('vostra-park','Vostra Park','Airport Road','Unspecified',ARRAY[]::text[],'closed',NULL),
      ('imperial-vista','Imperial Vista','Life Camp','Unspecified',ARRAY[]::text[],'upcoming',NULL),
      ('yona','Yona','Unspecified','Unspecified',ARRAY[]::text[],'upcoming',NULL)
  )
  INSERT INTO public.property_projects(id,name,location,category,property_types,status,description,standard_price)
  SELECT md5('hall-7/catalogue/' || entry.slug)::uuid,entry.name,entry.location,entry.category,entry.property_types,
    entry.status,entry.description,0
  FROM catalogue entry
  WHERE NOT EXISTS (
    SELECT 1 FROM public.property_projects existing
    WHERE lower(btrim(existing.name)) IN (lower(entry.name),lower(entry.name || ' at ' || entry.location))
  )
  ON CONFLICT (id) DO NOTHING;

  bridge_parent := (
    SELECT id FROM public.property_projects
    WHERE id=md5('hall-7/catalogue/bridge-apartment-and-town-houses')::uuid
      OR lower(btrim(name))='bridge apartment and town houses'
    ORDER BY (id=md5('hall-7/catalogue/bridge-apartment-and-town-houses')::uuid) DESC,created_at,id
    LIMIT 1
  );

  UPDATE public.property_projects
  SET parent_project_id=bridge_parent,updated_at=now()
  WHERE parent_project_id IS NULL AND (
    id IN (md5('hall-7/catalogue/bridge-garnet')::uuid,md5('hall-7/catalogue/bridge-peridot')::uuid)
    OR lower(btrim(name)) IN ('bridge garnet','bridge garnet at galadimawa','bridge peridot','bridge peridot at mbora')
  );

  UPDATE public.property_projects SET status='closed',updated_at=now()
  WHERE status <> 'closed' AND (
    id=md5('hall-7/catalogue/vostra-park')::uuid
    OR lower(btrim(name)) IN ('vostra park','vostra park at airport road')
  );
END;
$import_catalogue$;
