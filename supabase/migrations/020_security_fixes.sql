-- =====================================================
-- Migration 020: Security Fixes (P0-1 to P0-4, P0-6)
-- =====================================================

-- P0-1: Review privacy does nothing
-- The policy "Anyone can view book reviews" ON book_reviews was never dropped,
-- making all reviews public regardless of the privacy policies added in migration 017.
DROP POLICY IF EXISTS "Anyone can view book reviews" ON public.book_reviews;

-- P0-2: journey_stats_view exposes private data to signed-out users
-- Ensure security_invoker is enabled and revoke anon access
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = 'journey_stats_view'
    ) THEN
        ALTER VIEW public.journey_stats_view SET (security_invoker = true);
        REVOKE ALL ON public.journey_stats_view FROM anon;
    END IF;
END $$;

-- P0-3: Restrict notification creation
-- Signed-in users should only insert notifications where related_user_id = auth.uid() or user_id = auth.uid()
DROP POLICY IF EXISTS "Service role can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can insert notifications" ON public.notifications;

CREATE POLICY "Users can insert notifications" ON public.notifications
    FOR INSERT WITH CHECK (
        related_user_id = (SELECT auth.uid()) 
        OR user_id = (SELECT auth.uid())
    );

-- P0-4: Secure conversations and participants
-- Ensure conversations has created_by column
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid();

DROP POLICY IF EXISTS "Users can create conversations" ON public.conversations;
CREATE POLICY "Users can create conversations" ON public.conversations
    FOR INSERT WITH CHECK (
        (SELECT auth.uid()) IS NOT NULL
        AND (created_by IS NULL OR created_by = (SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "Users can insert participants" ON public.conversation_participants;
CREATE POLICY "Users can insert participants" ON public.conversation_participants
    FOR INSERT WITH CHECK (
        user_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.conversations c
            WHERE c.id = conversation_participants.conversation_id
            AND (c.created_by = (SELECT auth.uid()) OR EXISTS (
                SELECT 1 FROM public.conversation_participants cp
                WHERE cp.conversation_id = conversation_participants.conversation_id
                AND cp.user_id = (SELECT auth.uid())
            ))
        )
    );

-- P0-6: Profiles and Books visibility for search, discover, and social features
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view profiles" ON public.profiles;
CREATE POLICY "Users can view profiles" ON public.profiles
    FOR SELECT USING (
        (SELECT auth.uid()) IS NOT NULL
    );

DROP POLICY IF EXISTS "Users can view own books" ON public.books;
DROP POLICY IF EXISTS "Users can view books" ON public.books;
CREATE POLICY "Users can view books" ON public.books
    FOR SELECT USING (
        user_id = (SELECT auth.uid())
        OR ownership_status = 'owned'
    );
