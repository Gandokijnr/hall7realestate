CREATE TABLE public.property_allocation_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES public.property_transactions(id),
  version integer NOT NULL CHECK (version > 0),
  plot text NOT NULL,
  street text NOT NULL,
  file_path text NOT NULL,
  recorded_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(transaction_id,version)
);
ALTER TABLE public.property_allocation_maps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.property_allocation_maps FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.property_allocation_maps TO service_role;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('allocation-maps','allocation-maps',false,3145728,ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;
CREATE POLICY "Allocation maps require signed links" ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
USING (bucket_id <> 'allocation-maps') WITH CHECK (bucket_id <> 'allocation-maps');

CREATE FUNCTION public.erp_record_allocation_map(target uuid, plot_label text, street_label text, attachment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sale public.property_transactions;
  revision integer;
  record_id uuid;
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'admin_officer' THEN
    RAISE EXCEPTION 'Allocation map management forbidden' USING ERRCODE='42501';
  END IF;
  SELECT * INTO sale FROM public.property_transactions WHERE id=target FOR UPDATE;
  IF sale.id IS NULL OR public.erp_can_read_sale(sale.advisor_id,sale.customer_id,sale.stage) IS NOT TRUE THEN
    RAISE EXCEPTION 'Allocation map management forbidden' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT FROM public.client_files WHERE transaction_id=target) THEN
    RAISE EXCEPTION 'Open the client file before recording an allocation map';
  END IF;
  IF coalesce(length(btrim(plot_label)),0) NOT BETWEEN 1 AND 150
    OR coalesce(length(btrim(street_label)),0) NOT BETWEEN 1 AND 120
    OR attachment IS NULL OR split_part(attachment,'/',1) <> target::text
    OR split_part(attachment,'/',2) <> auth.uid()::text
    OR NOT EXISTS (SELECT FROM storage.objects WHERE bucket_id='allocation-maps' AND name=attachment) THEN
    RAISE EXCEPTION 'Enter the assigned plot and street and attach the allocation map PDF' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(max(version),0)+1 INTO revision FROM public.property_allocation_maps WHERE transaction_id=target;
  INSERT INTO public.property_allocation_maps(transaction_id,version,plot,street,file_path,recorded_by)
  VALUES (target,revision,btrim(plot_label),btrim(street_label),attachment,auth.uid()) RETURNING id INTO record_id;
  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role,new_value)
  VALUES ('allocation_map_recorded','property_transaction',target,auth.uid(),'admin_officer',
    jsonb_build_object('map',record_id,'version',revision,'plot',btrim(plot_label),'street',btrim(street_label)));
  RETURN jsonb_build_object('recordId',record_id);
END;
$$;
REVOKE ALL ON FUNCTION public.erp_record_allocation_map(uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_record_allocation_map(uuid,text,text,text) TO authenticated;
