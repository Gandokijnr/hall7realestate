-- Amend the payment submission branch while retaining the existing sales action and permissions.
DO $$
DECLARE
  definition text := pg_get_functiondef('erp_private.erp_sales_action(uuid,text,jsonb)'::regprocedure);
  old_requirement constant text := $sql$OR path IS NULL OR nullif(btrim(payload->>'reference'),'') IS NULL OR length(payload->>'reference') > 120 THEN$sql$;
  old_insert constant text := $sql$INSERT INTO public.payments(transaction_id,submitted_by,payment_type,amount,bank_transfer_reference,evidence_path)
      VALUES (sale.id,actor,payload->>'paymentType',amount,btrim(payload->>'reference'),path)$sql$;
  new_insert constant text := $sql$INSERT INTO public.payments(transaction_id,submitted_by,payment_type,amount,evidence_path)
      VALUES (sale.id,actor,payload->>'paymentType',amount,path)$sql$;
BEGIN
  IF strpos(definition, old_requirement) = 0 OR strpos(definition, old_insert) = 0 THEN
    RAISE EXCEPTION 'Expected payment submission branch was not found. Apply the preceding sales migrations first.';
  END IF;
  EXECUTE replace(replace(definition, old_requirement, 'OR path IS NULL THEN'), old_insert, new_insert);
END;
$$;
