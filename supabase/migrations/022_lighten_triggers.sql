-- =====================================================
-- Migration 022: Lighten Heavy Triggers (P1-6)
-- =====================================================

-- 1. Incremental update_profile_stats
CREATE OR REPLACE FUNCTION public.update_profile_stats()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.reading_status = 'completed' THEN
            UPDATE public.profiles
            SET total_books_read = COALESCE(total_books_read, 0) + 1
            WHERE id = NEW.user_id;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        IF (OLD.reading_status IS DISTINCT FROM 'completed') AND NEW.reading_status = 'completed' THEN
            UPDATE public.profiles
            SET total_books_read = COALESCE(total_books_read, 0) + 1
            WHERE id = NEW.user_id;
        ELSIF OLD.reading_status = 'completed' AND (NEW.reading_status IS DISTINCT FROM 'completed') THEN
            UPDATE public.profiles
            SET total_books_read = GREATEST(0, COALESCE(total_books_read, 1) - 1)
            WHERE id = NEW.user_id;
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.reading_status = 'completed' THEN
            UPDATE public.profiles
            SET total_books_read = GREATEST(0, COALESCE(total_books_read, 1) - 1)
            WHERE id = OLD.user_id;
        END IF;
    END IF;
    
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_book_status_change ON public.books;
CREATE TRIGGER on_book_status_change
    AFTER INSERT OR UPDATE OF reading_status OR DELETE ON public.books
    FOR EACH ROW
    EXECUTE FUNCTION public.update_profile_stats();

-- 2. Optimize create_book_activity trigger
CREATE OR REPLACE FUNCTION public.create_book_activity()
RETURNS TRIGGER AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.user_id) THEN
        IF TG_OP = 'INSERT' THEN
            INSERT INTO public.activities (user_id, activity_type, book_id, is_public)
            VALUES (NEW.user_id, 'book_added', NEW.id, true);
        ELSIF TG_OP = 'UPDATE' THEN
            IF (OLD.reading_status IS DISTINCT FROM 'completed') AND NEW.reading_status = 'completed' THEN
                INSERT INTO public.activities (user_id, activity_type, book_id, is_public)
                VALUES (NEW.user_id, 'book_finished', NEW.id, true);
            ELSIF (OLD.reading_status IS DISTINCT FROM 'currently_reading') AND NEW.reading_status = 'currently_reading' THEN
                INSERT INTO public.activities (user_id, activity_type, book_id, is_public)
                VALUES (NEW.user_id, 'book_started', NEW.id, true);
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_book_change ON public.books;
CREATE TRIGGER on_book_change_insert
    AFTER INSERT ON public.books
    FOR EACH ROW
    EXECUTE FUNCTION public.create_book_activity();

CREATE TRIGGER on_book_change_status
    AFTER UPDATE OF reading_status ON public.books
    FOR EACH ROW
    WHEN (OLD.reading_status IS DISTINCT FROM NEW.reading_status)
    EXECUTE FUNCTION public.create_book_activity();

-- 3. Incremental update_reputation_after_review
CREATE OR REPLACE FUNCTION public.update_reputation_after_review()
RETURNS TRIGGER AS $$
DECLARE
    cur_count INTEGER;
    cur_avg NUMERIC;
    new_avg NUMERIC;
BEGIN
    IF NEW.reviewer_role = 'borrower' THEN
        SELECT total_books_lent, COALESCE(lending_reputation, 0)
        INTO cur_count, cur_avg
        FROM public.profiles
        WHERE id = NEW.reviewee_id;

        cur_count := COALESCE(cur_count, 0);
        new_avg := ((cur_avg * cur_count) + NEW.overall_rating) / (cur_count + 1);

        UPDATE public.profiles
        SET lending_reputation = ROUND(new_avg, 2),
            total_books_lent = cur_count + 1,
            reputation_score = COALESCE(reputation_score, 0) + 10 + (NEW.overall_rating * 5)
        WHERE id = NEW.reviewee_id;
    ELSE
        SELECT total_books_borrowed, COALESCE(borrowing_reputation, 0)
        INTO cur_count, cur_avg
        FROM public.profiles
        WHERE id = NEW.reviewee_id;

        cur_count := COALESCE(cur_count, 0);
        new_avg := ((cur_avg * cur_count) + NEW.overall_rating) / (cur_count + 1);

        UPDATE public.profiles
        SET borrowing_reputation = ROUND(new_avg, 2),
            total_books_borrowed = cur_count + 1,
            reputation_score = COALESCE(reputation_score, 0) + 5 + (NEW.overall_rating * 5)
        WHERE id = NEW.reviewee_id;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
