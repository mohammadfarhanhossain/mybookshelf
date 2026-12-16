-- =====================================================
-- Migration 021: Missing Indexes and Performance (P1-1, P1-5)
-- =====================================================

-- P1-5: Enable pg_trgm for fast text search on profiles
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- P1-1: Add missing indexes
-- Wishlists & wishlist items
CREATE INDEX IF NOT EXISTS idx_wishlists_user_id ON public.wishlists(user_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_items_wishlist_id ON public.wishlist_items(wishlist_id);

-- Reading sessions, thoughts, journeys
CREATE INDEX IF NOT EXISTS idx_reading_sessions_book_user ON public.reading_sessions(book_id, user_id);
CREATE INDEX IF NOT EXISTS idx_reading_thoughts_book_user ON public.reading_thoughts(book_id, user_id);
CREATE INDEX IF NOT EXISTS idx_reading_journeys_book_user_status ON public.reading_journeys(book_id, user_id, status);

-- Notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications(user_id, created_at DESC);

-- Foreign key indexes
CREATE INDEX IF NOT EXISTS idx_activities_book_id ON public.activities(book_id);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON public.messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_post_comments_user_id ON public.post_comments(user_id);
CREATE INDEX IF NOT EXISTS idx_posts_book_id ON public.posts(book_id);
CREATE INDEX IF NOT EXISTS idx_user_badges_badge_id ON public.user_badges(badge_id);
CREATE INDEX IF NOT EXISTS idx_user_challenges_challenge_id ON public.user_challenges(challenge_id);
CREATE INDEX IF NOT EXISTS idx_blocked_users_blocked_id ON public.blocked_users(blocked_id);
CREATE INDEX IF NOT EXISTS idx_book_clubs_created_by ON public.book_clubs(created_by);
CREATE INDEX IF NOT EXISTS idx_book_clubs_current_book_id ON public.book_clubs(current_book_id);
CREATE INDEX IF NOT EXISTS idx_review_votes_user_id ON public.review_votes(user_id);
CREATE INDEX IF NOT EXISTS idx_transaction_reviews_reviewer_id ON public.transaction_reviews(reviewer_id);

-- P1-5: Trigram indexes for people search on username & full_name
CREATE INDEX IF NOT EXISTS idx_profiles_username_trgm ON public.profiles USING GIN (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profiles_full_name_trgm ON public.profiles USING GIN (full_name gin_trgm_ops);

-- P1-1: Drop redundant and low-value indexes
DROP INDEX IF EXISTS public.idx_follows_follower;
DROP INDEX IF EXISTS public.idx_reading_journeys_status;
DROP INDEX IF EXISTS public.idx_reading_journeys_visibility;
DROP INDEX IF EXISTS public.idx_posts_type;
DROP INDEX IF EXISTS public.idx_notifications_category;
DROP INDEX IF EXISTS public.idx_reading_thoughts_note_type;
