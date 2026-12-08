ALTER TABLE public.property_transactions ADD COLUMN repeat_of_transaction_id uuid
  REFERENCES public.property_transactions(id) ON DELETE SET NULL;

-- Reuse the existing registration, role checks, pricing, audit and notifications.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.erp_register_prospect(jsonb)'::regprocedure);
  old_link constant text := 'IF enquiry.customer_id IS NOT NULL THEN';
  new_link constant text := $sql$IF payload->>'existingTransactionId' IS NOT NULL THEN
    IF enquiry.id IS NOT NULL THEN
      RAISE EXCEPTION 'A repeat purchase cannot convert a separate enquiry';
    END IF;
    SELECT t.customer_id INTO customer
    FROM public.property_transactions t JOIN public.customers c ON c.id=t.customer_id
    WHERE t.id=(payload->>'existingTransactionId')::uuid AND t.advisor_id=actor
      AND lower(c.email)=normalized_email;
    IF customer IS NULL THEN
      RAISE EXCEPTION 'Existing client is outside the advisor portfolio' USING ERRCODE='42501';
    END IF;
  ELSIF enquiry.customer_id IS NOT NULL THEN$sql$;
  old_insert constant text := $sql$INSERT INTO public.property_transactions(reference_number, prospect_id, customer_id, advisor_id, project_id, standard_price, proposed_amount)
  VALUES (reference, prospect, customer, actor, project.id, price, proposal) RETURNING id INTO sale;$sql$;
  new_insert constant text := $sql$INSERT INTO public.property_transactions(reference_number, prospect_id, customer_id, advisor_id, project_id, standard_price, proposed_amount, repeat_of_transaction_id)
  VALUES (reference, prospect, customer, actor, project.id, price, proposal, (payload->>'existingTransactionId')::uuid) RETURNING id INTO sale;$sql$;
BEGIN
  IF strpos(definition,old_link)=0 OR strpos(definition,old_insert)=0 THEN
    RAISE EXCEPTION 'Expected prospect registration definition was not found';
  END IF;
  EXECUTE replace(replace(definition,old_link,new_link),old_insert,new_insert);
END;
$migration$;

CREATE FUNCTION public.erp_prefill_repeat_application() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE previous public.application_forms;
BEGIN
  SELECT a.* INTO previous
  FROM public.property_transactions t
  JOIN public.property_transactions prior ON prior.customer_id=t.customer_id AND prior.advisor_id=t.advisor_id AND prior.id<>t.id
  JOIN public.application_forms a ON a.transaction_id=prior.id
  WHERE t.id=NEW.transaction_id AND t.repeat_of_transaction_id IS NOT NULL
    AND a.status IN ('submitted','resubmitted','reviewed')
  ORDER BY a.updated_at DESC, prior.created_at DESC, prior.id DESC LIMIT 1;
  IF FOUND THEN
    NEW.address := coalesce(nullif(previous.address,''),NEW.address);
    NEW.id_type := previous.id_type;
    NEW.id_number := previous.id_number;
    NEW.next_of_kin_name := previous.next_of_kin_name;
    NEW.next_of_kin_phone := previous.next_of_kin_phone;
    NEW.next_of_kin_relationship := previous.next_of_kin_relationship;
    NEW.kyc_details := previous.kyc_details;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.erp_prefill_repeat_application() FROM PUBLIC;
CREATE TRIGGER erp_prefill_repeat_application
BEFORE INSERT ON public.application_forms
FOR EACH ROW WHEN (NEW.status='draft') EXECUTE FUNCTION public.erp_prefill_repeat_application();
