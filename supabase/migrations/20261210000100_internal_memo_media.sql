BEGIN;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES (
  'internal-memo-media','internal-memo-media',false,20971520,
  ARRAY['image/webp','video/mp4','video/webm','video/quicktime']
)
ON CONFLICT (id) DO UPDATE SET
  public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;

CREATE TABLE public.memo_message_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.memo_messages(id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  media_type text NOT NULL CHECK (media_type IN ('image','video'))
);
CREATE INDEX memo_message_attachments_message ON public.memo_message_attachments(message_id);

ALTER TABLE public.memo_message_attachments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.memo_message_attachments FROM anon,authenticated;
GRANT SELECT ON public.memo_message_attachments TO authenticated;
CREATE POLICY "Staff may read attachments in their memo threads" ON public.memo_message_attachments
FOR SELECT TO authenticated
USING (EXISTS (
  SELECT FROM public.memo_messages m JOIN public.memo_threads t ON t.id=m.thread_id
  WHERE m.id=message_id AND public.erp_memo_staff() AND auth.uid() IN (t.created_by,t.recipient_id)
));

ALTER TABLE public.memo_messages DROP CONSTRAINT memo_messages_body_check;
ALTER TABLE public.memo_messages ADD CONSTRAINT memo_messages_body_check CHECK (char_length(body) BETWEEN 0 AND 8000);

DROP FUNCTION public.erp_send_memo(uuid,uuid,text,text);

CREATE OR REPLACE FUNCTION public.erp_send_memo(
  to_user uuid, thread uuid, title text, message text, attachments text[]
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  target uuid := to_user;
  conversation public.memo_threads;
  clean_body text := regexp_replace(message,'^[[:space:]]+|[[:space:]]+$','','g');
  clean_title text := regexp_replace(title,'^[[:space:]]+|[[:space:]]+$','','g');
  sent_at timestamptz;
  sent_message uuid;
  attachment_path text;
BEGIN
  IF NOT public.erp_memo_staff() THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE='42501';
  END IF;
  IF attachments IS NULL OR cardinality(attachments) > 5
    OR clean_body IS NULL OR char_length(clean_body) > 8000
    OR (char_length(clean_body) = 0 AND cardinality(attachments) = 0) THEN
    RAISE EXCEPTION 'Invalid memo content' USING ERRCODE='22023';
  END IF;
  IF cardinality(attachments) <> (SELECT count(DISTINCT uploaded.path) FROM unnest(attachments) AS uploaded(path))
    OR EXISTS (SELECT FROM unnest(attachments) AS uploaded(path) WHERE uploaded.path IS NULL) THEN
    RAISE EXCEPTION 'Invalid memo attachments' USING ERRCODE='22023';
  END IF;
  FOREACH attachment_path IN ARRAY attachments LOOP
    IF attachment_path !~ ('^'||actor::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|mp4|webm|mov)$')
      OR NOT EXISTS (
        SELECT FROM storage.objects o
        WHERE o.bucket_id='internal-memo-media' AND o.name=attachment_path
      ) THEN
      RAISE EXCEPTION 'Invalid memo attachment' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF char_length(clean_body) = 0 THEN
    clean_body := '';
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
  VALUES (thread,actor,clean_body,sent_at) RETURNING id INTO sent_message;
  INSERT INTO public.memo_message_attachments(message_id,storage_path,media_type)
  SELECT sent_message,uploaded.path,CASE WHEN uploaded.path LIKE '%.webp' THEN 'image' ELSE 'video' END
  FROM unnest(attachments) AS uploaded(path);
  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id,created_at)
  VALUES (target,'New internal memo','A colleague sent you a memo.','/dashboard/memos?thread=' || thread,'internal_memo',thread,sent_at);
  RETURN thread;
END;
$$;

REVOKE ALL ON FUNCTION public.erp_send_memo(uuid,uuid,text,text,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_send_memo(uuid,uuid,text,text,text[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
