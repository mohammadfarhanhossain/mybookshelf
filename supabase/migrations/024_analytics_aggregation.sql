-- =====================================================
-- Migration 024: SQL Aggregation Functions for Analytics (P1-4)
-- =====================================================

-- 1. Function to sum total pages read directly in Postgres
CREATE OR REPLACE FUNCTION public.get_total_pages_read(user_uuid UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT COALESCE(SUM(pages_read), 0)::BIGINT
    FROM public.reading_sessions
    WHERE user_id = user_uuid;
$$;

-- 2. Function to get distinct genres directly in Postgres
CREATE OR REPLACE FUNCTION public.get_distinct_genres(user_uuid UUID)
RETURNS TABLE (genre TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
    SELECT DISTINCT UNNEST(b.genre) AS genre
    FROM public.books b
    WHERE b.user_id = user_uuid
      AND b.genre IS NOT NULL
    ORDER BY genre;
$$;

-- 3. Comprehensive analytics aggregation RPC
CREATE OR REPLACE FUNCTION public.get_reading_analytics(user_uuid UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
    result JSONB;
    total_pages BIGINT;
    total_books BIGINT;
    genres JSONB;
BEGIN
    -- Total pages read
    SELECT COALESCE(SUM(pages_read), 0) INTO total_pages
    FROM public.reading_sessions
    WHERE user_id = user_uuid;

    -- Total completed books
    SELECT COUNT(*) INTO total_books
    FROM public.books
    WHERE user_id = user_uuid AND reading_status = 'completed';

    -- Top 5 genres
    SELECT COALESCE(
        jsonb_agg(jsonb_build_object('name', g.name, 'value', g.cnt)),
        '[]'::jsonb
    ) INTO genres
    FROM (
        SELECT UNNEST(genre) AS name, COUNT(*) AS cnt
        FROM public.books
        WHERE user_id = user_uuid AND reading_status = 'completed' AND genre IS NOT NULL
        GROUP BY name
        ORDER BY cnt DESC
        LIMIT 5
    ) g;

    result := jsonb_build_object(
        'totalBooksRead', total_books,
        'totalPagesRead', total_pages,
        'genreData', genres
    );

    RETURN result;
END;
$$;
