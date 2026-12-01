-- 0004_chat_direct_messages.sql
-- Adds nullable recipient_id to chat_messages for 1-1 direct messages alongside BQT group chat.

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS recipient_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_chat_messages_recipient_created
  ON public.chat_messages (recipient_id, created_at DESC);

DROP POLICY IF EXISTS chat_messages_select_staff ON public.chat_messages;
CREATE POLICY chat_messages_select_staff
  ON public.chat_messages
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_staff()
    AND (
      recipient_id IS NULL
      OR sender_id = (SELECT auth.uid())
      OR recipient_id = (SELECT auth.uid())
    )
  );
