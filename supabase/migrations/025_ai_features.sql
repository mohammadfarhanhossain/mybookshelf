-- =====================================================
-- Migration 025: In-App AI Features Schema (P3-1)
-- =====================================================

-- Table for tracking user AI usage to enforce daily rate limits
CREATE TABLE IF NOT EXISTS public.ai_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    feature TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_created ON public.ai_usage(user_id, created_at DESC);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own AI usage" ON public.ai_usage;
CREATE POLICY "Users can view own AI usage" ON public.ai_usage
    FOR SELECT USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can insert own AI usage" ON public.ai_usage;
CREATE POLICY "Users can insert own AI usage" ON public.ai_usage
    FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));

-- Table for caching generated AI insights
CREATE TABLE IF NOT EXISTS public.ai_insights (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, -- e.g. 'journey_summary', 'shelf_recommendations'
    ref_id TEXT NOT NULL, -- e.g. journey_id or 'shelf'
    content JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(owner_id, kind, ref_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_insights_lookup ON public.ai_insights(owner_id, kind, ref_id);

ALTER TABLE public.ai_insights ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own AI insights" ON public.ai_insights;
CREATE POLICY "Users can view own AI insights" ON public.ai_insights
    FOR SELECT USING (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can insert own AI insights" ON public.ai_insights;
CREATE POLICY "Users can insert own AI insights" ON public.ai_insights
    FOR INSERT WITH CHECK (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can update own AI insights" ON public.ai_insights;
CREATE POLICY "Users can update own AI insights" ON public.ai_insights
    FOR UPDATE USING (owner_id = (SELECT auth.uid()));
