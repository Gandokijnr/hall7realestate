CREATE FUNCTION public.erp_require_client_offer_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.status, NEW.transaction_id, NEW.acceptance_method, NEW.signer_name,
        NEW.signed_offer_path, NEW.customer_acknowledged_at)
      IS NOT DISTINCT FROM
       (OLD.status, OLD.transaction_id, OLD.acceptance_method, OLD.signer_name,
        OLD.signed_offer_path, OLD.customer_acknowledged_at) THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.acceptance_method IS DISTINCT FROM 'customer_portal'
    OR NEW.signed_offer_path IS NOT NULL
    OR nullif(btrim(NEW.signer_name), '') IS NULL
    OR NEW.customer_acknowledged_at IS NULL
    OR public.erp_role() IS DISTINCT FROM 'customer'
    OR NOT EXISTS (
      SELECT 1 FROM public.property_transactions AS sale
      JOIN public.customers AS customer ON customer.id = sale.customer_id
      WHERE sale.id = NEW.transaction_id AND customer.profile_id = auth.uid()
    ) THEN
    RAISE EXCEPTION 'Only the client can sign their offer letter' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.erp_require_client_offer_signature() FROM PUBLIC;

CREATE TRIGGER require_client_offer_signature
BEFORE INSERT OR UPDATE ON public.offer_letters
FOR EACH ROW WHEN (NEW.status = 'customer_accepted')
EXECUTE FUNCTION public.erp_require_client_offer_signature();
