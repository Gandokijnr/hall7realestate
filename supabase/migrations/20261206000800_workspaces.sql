CREATE INDEX erp_enquiry_requester ON public.customer_enquiries(requester_id);
CREATE INDEX erp_inspection_requester ON public.inspection_bookings(requester_id);
CREATE POLICY "Customer reads own submitted enquiries" ON public.customer_enquiries FOR SELECT TO authenticated
USING (public.erp_role() = 'customer' AND requester_id = auth.uid());
CREATE POLICY "Customer reads own submitted inspections" ON public.inspection_bookings FOR SELECT TO authenticated
USING (public.erp_role() = 'customer' AND requester_id = auth.uid());

CREATE TABLE public.application_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.application_forms(id),
  submitted_by uuid NOT NULL REFERENCES public.profiles(id),
  snapshot jsonb NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.application_submissions ENABLE ROW LEVEL SECURITY;
CREATE INDEX erp_application_submission_history ON public.application_submissions(application_id,submitted_at);
CREATE FUNCTION public.erp_preserve_application() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status IN ('submitted','resubmitted') AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.application_submissions(application_id,submitted_by,snapshot)
    VALUES (NEW.id,NEW.submitted_by,to_jsonb(NEW));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_preserve_application() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER erp_preserve_application AFTER UPDATE ON public.application_forms
FOR EACH ROW EXECUTE FUNCTION public.erp_preserve_application();

CREATE TABLE public.payment_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL UNIQUE REFERENCES public.property_transactions(id),
  offer_id uuid NOT NULL REFERENCES public.offer_letters(id),
  arrangement text,
  agreed_price numeric(16,2) NOT NULL CHECK (agreed_price >= 0),
  accepted_at timestamptz NOT NULL
);
ALTER TABLE public.payment_plans ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.erp_record_payment_plan() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status='customer_accepted' AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.payment_plans(transaction_id,offer_id,arrangement,agreed_price,accepted_at)
    VALUES (NEW.transaction_id,NEW.id,NEW.payment_arrangement,NEW.agreed_price,NEW.customer_acknowledged_at);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_record_payment_plan() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER erp_record_payment_plan AFTER UPDATE ON public.offer_letters
FOR EACH ROW EXECUTE FUNCTION public.erp_record_payment_plan();

CREATE FUNCTION public.erp_workspace_counts() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(jsonb_object_agg(stage,count),'{}'::jsonb) FROM (
    SELECT stage,count(*) FROM public.property_transactions GROUP BY stage
  ) visible;
$$;
REVOKE ALL ON FUNCTION public.erp_workspace_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_workspace_counts() TO authenticated;
