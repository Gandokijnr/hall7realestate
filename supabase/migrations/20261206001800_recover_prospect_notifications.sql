CREATE INDEX IF NOT EXISTS notifications_prospect_registration_recipient
ON public.notifications(user_id,entity_id)
WHERE entity='property_transaction' AND title='New prospect registered';

CREATE OR REPLACE FUNCTION public.erp_workspace_notifications() RETURNS TABLE(
  id uuid,title text,body text,link text,is_read boolean,created_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  actor_role text := public.erp_role();
BEGIN
  IF actor_role IS NULL THEN RETURN; END IF;

  -- A prospect may predate the recipient's role or the IA's HOD assignment.
  IF actor_role IN ('hod','director','admin_officer') THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('erp-prospect-notifications:' || actor,0));
    INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
    SELECT actor,'New prospect registered',t.reference_number,'/transactions/' || t.id,'property_transaction',t.id
    FROM public.property_transactions t
    WHERE t.stage <> 'completed'
      AND (actor_role <> 'hod' OR public.erp_supervises(t.advisor_id))
      AND NOT EXISTS (
        SELECT 1 FROM public.notifications old
        WHERE old.user_id=actor AND old.entity_id=t.id AND old.entity='property_transaction'
          AND old.title='New prospect registered'
      )
    ORDER BY t.created_at,t.id;
  END IF;

  RETURN QUERY
  SELECT n.id,n.title,n.body,n.link,n.is_read,n.created_at
  FROM public.notifications n WHERE n.user_id=actor
    AND (n.entity IS DISTINCT FROM 'internal_memo' OR actor_role <> 'customer')
  ORDER BY n.created_at DESC,n.id DESC LIMIT 8;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_workspace_notifications() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_workspace_notifications() TO authenticated;
