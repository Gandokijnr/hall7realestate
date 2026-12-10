BEGIN;

ALTER TABLE public.memo_message_attachments
  DROP CONSTRAINT memo_message_attachments_storage_path_key;
CREATE INDEX memo_message_attachments_path ON public.memo_message_attachments(storage_path);

DROP FUNCTION public.erp_send_memo(uuid,uuid,text,text,text[]);

CREATE OR REPLACE FUNCTION public.erp_send_memo(
  to_users uuid[], thread uuid, title text, message text, attachments text[]
) RETURNS uuid[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  target uuid;
  conversation public.memo_threads;
  clean_body text := regexp_replace(message,'^[[:space:]]+|[[:space:]]+$','','g');
  clean_title text := regexp_replace(title,'^[[:space:]]+|[[:space:]]+$','','g');
  sent_at timestamptz;
  sent_message uuid;
  new_thread uuid;
  attachment_path text;
  targets uuid[];
  sent_threads uuid[] := ARRAY[]::uuid[];
BEGIN
  IF NOT public.erp_memo_staff() THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE='42501';
  END IF;
  IF to_users IS NULL OR cardinality(to_users) > 100
    OR (thread IS NULL AND cardinality(to_users) = 0)
    OR (thread IS NOT NULL AND cardinality(to_users) <> 0) THEN
    RAISE EXCEPTION 'Invalid memo recipients' USING ERRCODE='22023';
  END IF;
  IF cardinality(to_users) <> (SELECT count(DISTINCT recipient.id) FROM unnest(to_users) AS recipient(id))
    OR EXISTS (SELECT FROM unnest(to_users) AS recipient(id) WHERE recipient.id IS NULL) THEN
    RAISE EXCEPTION 'Invalid memo recipients' USING ERRCODE='22023';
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

  IF thread IS NOT NULL THEN
    conversation := (SELECT t FROM public.memo_threads t WHERE t.id=thread
      AND actor IN (t.created_by,t.recipient_id) FOR UPDATE);
    IF conversation.id IS NULL THEN
      RAISE EXCEPTION 'Conversation not available' USING ERRCODE='42501';
    END IF;
    targets := ARRAY[CASE WHEN conversation.created_by=actor THEN conversation.recipient_id ELSE conversation.created_by END];
  ELSE
    IF clean_title IS NULL OR char_length(clean_title) NOT BETWEEN 1 AND 150 THEN
      RAISE EXCEPTION 'Invalid memo subject' USING ERRCODE='22023';
    END IF;
    targets := to_users;
  END IF;

  FOREACH target IN ARRAY targets LOOP
    IF target IS NULL OR target=actor OR NOT EXISTS (
      SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=target
        AND p.status='active' AND p.system_role <> 'customer' AND u.email_confirmed_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Recipient is unavailable' USING ERRCODE='22023';
    END IF;
  END LOOP;

  FOREACH target IN ARRAY targets LOOP
    sent_at := clock_timestamp();
    IF thread IS NULL THEN
      INSERT INTO public.memo_threads(created_by,recipient_id,subject,updated_at)
      VALUES (actor,target,clean_title,sent_at) RETURNING id INTO new_thread;
    ELSE
      new_thread := thread;
      UPDATE public.memo_threads SET updated_at=sent_at WHERE id=thread;
    END IF;
    INSERT INTO public.memo_messages(thread_id,sender_id,body,created_at)
    VALUES (new_thread,actor,coalesce(clean_body,''),sent_at) RETURNING id INTO sent_message;
    INSERT INTO public.memo_message_attachments(message_id,storage_path,media_type)
    SELECT sent_message,uploaded.path,CASE WHEN uploaded.path LIKE '%.webp' THEN 'image' ELSE 'video' END
    FROM unnest(attachments) AS uploaded(path);
    INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id,created_at)
    VALUES (target,'New internal memo','A colleague sent you a memo.',
      '/dashboard/memos?thread=' || new_thread,'internal_memo',new_thread,sent_at);
    sent_threads := array_append(sent_threads,new_thread);
  END LOOP;
  RETURN sent_threads;
END;
$$;

REVOKE ALL ON FUNCTION public.erp_send_memo(uuid[],uuid,text,text,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_send_memo(uuid[],uuid,text,text,text[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
