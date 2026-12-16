-- =====================================================
-- Migration 023: Optimize RLS with Stable Helper Functions (P1-7)
-- =====================================================

-- 1. Helper functions: STABLE SECURITY DEFINER
CREATE OR REPLACE FUNCTION public.is_follower(follower UUID, following UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.follows
        WHERE follower_id = follower AND following_id = following
    );
$$;

CREATE OR REPLACE FUNCTION public.are_friends(user_a UUID, user_b UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.friendships
        WHERE status = 'accepted'
        AND ((requester_id = user_a AND addressee_id = user_b)
          OR (requester_id = user_b AND addressee_id = user_a))
    );
$$;

CREATE OR REPLACE FUNCTION public.are_connected(user_a UUID, user_b UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT (
        user_a = user_b
        OR public.are_friends(user_a, user_b)
        OR public.is_follower(user_a, user_b)
        OR public.is_follower(user_b, user_a)
    );
$$;

-- 2. Optimize reading journeys connection policy
DROP POLICY IF EXISTS "Connected users can view connection journeys" ON public.reading_journeys;
CREATE POLICY "Connected users can view connection journeys" ON public.reading_journeys
    FOR SELECT USING (
        visibility = 'connections'
        AND is_hidden_by_owner = false
        AND public.are_connected((SELECT auth.uid()), user_id)
    );

-- 3. Optimize book reviews policies (017)
DROP POLICY IF EXISTS "Connected users can view connection reviews" ON public.book_reviews;
CREATE POLICY "Connected users can view connection reviews" ON public.book_reviews
    FOR SELECT USING (
        public.are_connected((SELECT auth.uid()), user_id)
    );

-- 4. Optimize posts policies (008)
DROP POLICY IF EXISTS "Connections can view connection posts" ON public.posts;
CREATE POLICY "Connections can view connection posts" ON public.posts
    FOR SELECT USING (
        visibility = 'connections'
        AND public.are_connected((SELECT auth.uid()), user_id)
    );

-- 5. Optimize comment likes policies (011)
DROP POLICY IF EXISTS "View comment likes" ON public.post_comment_likes;
CREATE POLICY "View comment likes" ON public.post_comment_likes
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.post_comments pc
            JOIN public.posts p ON pc.post_id = p.id
            WHERE pc.id = post_comment_likes.comment_id AND (
                p.visibility = 'public'
                OR p.user_id = (SELECT auth.uid())
                OR (p.visibility = 'connections' AND public.are_friends((SELECT auth.uid()), p.user_id))
            )
        )
    );
