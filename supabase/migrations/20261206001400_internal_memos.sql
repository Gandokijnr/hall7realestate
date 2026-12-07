BEGIN;

CREATE TABLE IF NOT EXISTS public.memo_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 150),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (created_by <> recipient_id)
);
CREATE INDEX IF NOT EXISTS memo_threads_created_by ON public.memo_threads(created_by, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS memo_threads_recipient ON public.memo_threads(recipient_id, updated_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS public.memo_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.memo_threads(id),
  sender_id uuid NOT NULL REFERENCES public.profiles(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 8000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS memo_messages_thread ON public.memo_messages(thread_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS memo_notifications_unread ON public.notifications(user_id, entity_id)
WHERE entity = 'internal_memo' AND NOT is_read;

CREATE OR REPLACE FUNCTION public.erp_memo_staff() RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(public.erp_role() <> 'customer',false);
$$;
REVOKE ALL ON FUNCTION public.erp_memo_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_memo_staff() TO authenticated;

ALTER TABLE public.memo_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memo_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.memo_threads, public.memo_messages FROM anon, authenticated;
GRANT SELECT ON public.memo_threads, public.memo_messages TO authenticated;
DROP POLICY IF EXISTS "Staff may read their memo threads" ON public.memo_threads;
CREATE POLICY "Staff may read their memo threads" ON public.memo_threads FOR SELECT TO authenticated
USING (public.erp_memo_staff() AND auth.uid() IN (created_by,recipient_id));
DROP POLICY IF EXISTS "Staff may read messages in their memo threads" ON public.memo_messages;
CREATE POLICY "Staff may read messages in their memo threads" ON public.memo_messages FOR SELECT TO authenticated
USING (EXISTS (SELECT FROM public.memo_threads t WHERE t.id=thread_id));
DROP POLICY IF EXISTS "Memo notifications are internal" ON public.notifications;
CREATE POLICY "Memo notifications are internal" ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
USING (entity IS DISTINCT FROM 'internal_memo' OR public.erp_memo_staff())
WITH CHECK (entity IS DISTINCT FROM 'internal_memo' OR public.erp_memo_staff());

CREATE OR REPLACE FUNCTION public.erp_memo_directory() RETURNS TABLE(id uuid, name text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id,concat_ws(' ',nullif(p.first_name,''),nullif(p.last_name,'')),p.system_role
  FROM public.profiles p JOIN auth.users u ON u.id=p.id
  WHERE public.erp_memo_staff() AND p.id <> auth.uid() AND p.status='active'
    AND p.system_role <> 'customer' AND u.email_confirmed_at IS NOT NULL
  ORDER BY p.system_role,p.first_name,p.last_name,p.id;
$$;

CREATE OR REPLACE FUNCTION public.erp_memo_inbox(page_number integer) RETURNS TABLE(
  id uuid, subject text, updated_at timestamptz, colleague text, colleague_role text, unread bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.id,t.subject,t.updated_at,concat_ws(' ',nullif(p.first_name,''),nullif(p.last_name,'')),p.system_role,
    (SELECT count(*) FROM public.notifications n
     WHERE n.user_id=auth.uid() AND n.entity='internal_memo' AND n.entity_id=t.id AND NOT n.is_read)
  FROM public.memo_threads t
  JOIN public.profiles p ON p.id=CASE WHEN t.created_by=auth.uid() THEN t.recipient_id ELSE t.created_by END
  WHERE public.erp_memo_staff() AND auth.uid() IN (t.created_by,t.recipient_id)
    AND page_number BETWEEN 1 AND 10000
  ORDER BY t.updated_at DESC,t.id DESC LIMIT 21 OFFSET (least(greatest(page_number,1),10000)-1)*20;
$$;

CREATE OR REPLACE FUNCTION public.erp_memo_thread(thread uuid) RETURNS TABLE(
  id uuid, subject text, colleague text, colleague_role text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.id,t.subject,concat_ws(' ',nullif(p.first_name,''),nullif(p.last_name,'')),p.system_role
  FROM public.memo_threads t
  JOIN public.profiles p ON p.id=CASE WHEN t.created_by=auth.uid() THEN t.recipient_id ELSE t.created_by END
  WHERE t.id=thread AND public.erp_memo_staff() AND auth.uid() IN (t.created_by,t.recipient_id);
$$;

CREATE OR REPLACE FUNCTION public.erp_send_memo(to_user uuid, thread uuid, title text, message text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  target uuid := to_user;
  conversation public.memo_threads;
  clean_body text := regexp_replace(message,'^[[:space:]]+|[[:space:]]+$','','g');
  clean_title text := regexp_replace(title,'^[[:space:]]+|[[:space:]]+$','','g');
  sent_at timestamptz;
BEGIN
  IF NOT public.erp_memo_staff() THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE='42501';
  END IF;
  IF clean_body IS NULL OR char_length(clean_body) NOT BETWEEN 1 AND 8000 THEN
    RAISE EXCEPTION 'Invalid memo text' USING ERRCODE='22023';
  END IF;
  IF thread IS NOT NULL THEN
    conversation := (SELECT t FROM public.memo_threads t WHERE t.id=thread
      AND actor IN (t.created_by,t.recipient_id) FOR UPDATE);
    IF conversation.id IS NULL THEN
      RAISE EXCEPTION 'Conversation not available' USING ERRCODE='42501';
    END IF;
    target := CASE WHEN conversation.created_by=actor THEN conversation.recipient_id ELSE conversation.created_by END;
  ELSIF clean_title IS NULL OR char_length(clean_title) NOT BETWEEN 1 AND 150 THEN
    RAISE EXCEPTION 'Invalid memo subject' USING ERRCODE='22023';
  END IF;
  IF target IS NULL OR target=actor OR NOT EXISTS (
    SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=target
      AND p.status='active' AND p.system_role <> 'customer' AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Recipient is unavailable' USING ERRCODE='22023';
  END IF;
  sent_at := clock_timestamp();
  IF thread IS NULL THEN
    INSERT INTO public.memo_threads(created_by,recipient_id,subject,updated_at)
    VALUES (actor,target,clean_title,sent_at) RETURNING id INTO thread;
  ELSE
    UPDATE public.memo_threads SET updated_at=sent_at WHERE id=thread;
  END IF;
  INSERT INTO public.memo_messages(thread_id,sender_id,body,created_at)
  VALUES (thread,actor,clean_body,sent_at);
  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id,created_at)
  VALUES (target,'New internal memo','A colleague sent you a memo.','/dashboard/memos?thread=' || thread,'internal_memo',thread,sent_at);
  RETURN thread;
END;
$$;

REVOKE ALL ON FUNCTION public.erp_memo_directory(), public.erp_memo_inbox(integer), public.erp_memo_thread(uuid),
  public.erp_send_memo(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_memo_directory(), public.erp_memo_inbox(integer), public.erp_memo_thread(uuid),
  public.erp_send_memo(uuid,uuid,text,text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
