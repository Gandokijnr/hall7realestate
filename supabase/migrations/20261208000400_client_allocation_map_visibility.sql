CREATE FUNCTION public.erp_client_allocation_map_transactions(transaction_ids uuid[]) RETURNS TABLE(transaction_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.id
  FROM public.property_transactions t
  JOIN public.customers c ON c.id=t.customer_id
  WHERE public.erp_role()='customer' AND c.profile_id=auth.uid()
    AND t.id=ANY(transaction_ids)
    AND EXISTS (SELECT FROM public.property_allocation_maps m WHERE m.transaction_id=t.id);
$$;
REVOKE ALL ON FUNCTION public.erp_client_allocation_map_transactions(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_client_allocation_map_transactions(uuid[]) TO authenticated;

CREATE FUNCTION public.erp_notify_client_allocation_map() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
  SELECT p.id,
    CASE WHEN NEW.version=1 THEN 'Your allocation map is ready' ELSE 'Your allocation map was updated' END,
    t.reference_number,'/transactions/'||t.id||'#client-project-map','property_transaction',t.id
  FROM public.property_transactions t
  JOIN public.customers c ON c.id=t.customer_id
  JOIN public.profiles p ON p.id=c.profile_id
  WHERE t.id=NEW.transaction_id AND p.status='active' AND p.system_role='customer';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_notify_client_allocation_map() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER erp_notify_client_allocation_map AFTER INSERT ON public.property_allocation_maps
FOR EACH ROW EXECUTE FUNCTION public.erp_notify_client_allocation_map();
