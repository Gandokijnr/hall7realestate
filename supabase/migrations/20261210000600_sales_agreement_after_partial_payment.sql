-- Agreement preparation requires any verified payment, not a fully paid balance.
DO $$
DECLARE
  definition text := pg_get_functiondef('erp_private.erp_sales_action(uuid,text,jsonb)'::regprocedure);
  payment_verify_gate constant text := $sql$ELSIF verified=sale.final_price OR (SELECT value FROM public.system_settings WHERE key='agreement_payment_policy')='"initial"'::jsonb THEN$sql$;
  client_file_gate constant text := $sql$(sale.payment_status='full'$sql$;
BEGIN
  IF strpos(definition, payment_verify_gate) = 0 OR strpos(definition, client_file_gate) = 0 THEN
    RAISE EXCEPTION 'Expected agreement payment gates were not found. Apply the preceding sales migrations first.';
  END IF;
  EXECUTE replace(
    replace(definition, payment_verify_gate, 'ELSIF verified > 0 THEN'),
    client_file_gate,
    $sql$(sale.payment_status IN ('partial','full')$sql$
  );
END;
$$;
