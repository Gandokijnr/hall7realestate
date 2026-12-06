ALTER TABLE public.prospects
  ADD CONSTRAINT prospects_id_advisor_key UNIQUE (id, advisor_id);

ALTER TABLE public.property_transactions
  ADD CONSTRAINT property_transactions_prospect_owner_fkey
    FOREIGN KEY (prospect_id, advisor_id) REFERENCES public.prospects (id, advisor_id);

CREATE FUNCTION public.erp_keep_registered_advisor() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'The registering advisor cannot be changed' USING ERRCODE = '23514';
END;
$$;
REVOKE ALL ON FUNCTION public.erp_keep_registered_advisor() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER erp_keep_prospect_advisor
BEFORE UPDATE OF advisor_id ON public.prospects
FOR EACH ROW WHEN (OLD.advisor_id IS DISTINCT FROM NEW.advisor_id)
EXECUTE FUNCTION public.erp_keep_registered_advisor();

CREATE TRIGGER erp_keep_transaction_advisor
BEFORE UPDATE OF advisor_id ON public.property_transactions
FOR EACH ROW WHEN (OLD.advisor_id IS DISTINCT FROM NEW.advisor_id)
EXECUTE FUNCTION public.erp_keep_registered_advisor();
