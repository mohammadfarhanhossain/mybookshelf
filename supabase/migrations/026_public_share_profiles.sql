-- =====================================================
-- Migration 026: Public Share Profiles & Shelf (P4-2)
-- =====================================================

-- Allow public viewing of profiles with public visibility
DROP POLICY IF EXISTS "Users can view profiles" ON public.profiles;
CREATE POLICY "Users can view profiles" ON public.profiles
    FOR SELECT USING (
        (SELECT auth.uid()) IS NOT NULL
        OR profile_visibility = 'public'
        OR profile_visibility IS NULL
    );

-- Allow public viewing of books belonging to public profiles
DROP POLICY IF EXISTS "Users can view books" ON public.books;
CREATE POLICY "Users can view books" ON public.books
    FOR SELECT USING (
        user_id = (SELECT auth.uid())
        OR ownership_status = 'owned'
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = books.user_id
            AND (p.profile_visibility = 'public' OR p.profile_visibility IS NULL)
        )
    );
