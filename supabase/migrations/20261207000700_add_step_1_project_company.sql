ALTER TABLE public.property_projects
  ADD COLUMN IF NOT EXISTS company_code text NOT NULL DEFAULT 'hall_7'
    CHECK (company_code IN ('hall_7', 'step_1'));

WITH existing AS (
  SELECT id FROM public.property_projects
  WHERE lower(btrim(name)) IN ('district 57 estate', 'district 57 estate at karsana east')
    AND lower(btrim(location)) = 'karsana east'
  ORDER BY created_at, id
  LIMIT 1
), assigned AS (
  UPDATE public.property_projects p
  SET company_code='step_1', property_types=ARRAY['Shops','Lands','Church']
  FROM existing e WHERE p.id=e.id
  RETURNING p.id
)
INSERT INTO public.property_projects (id,name,location,category,property_types,status,standard_price,company_code)
SELECT md5('step-1/catalogue/district-57-estate')::uuid,'District 57 Estate','Karsana East','Mixed use',
  ARRAY['Shops','Lands','Church'],'upcoming',0,'step_1'
WHERE NOT EXISTS (SELECT 1 FROM assigned)
ON CONFLICT (id) DO NOTHING;
