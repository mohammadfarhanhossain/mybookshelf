-- Migration 027: Resilient handle_new_user trigger for OAuth (Google & GitHub)
-- Handles GitHub private emails, username sanitization, collision resistance, and graceful fallback.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    clean_email TEXT;
    base_username TEXT;
    final_username TEXT;
    user_full_name TEXT;
    avatar TEXT;
BEGIN
    -- 1. Extract email safely (GitHub users may have private email or email in metadata)
    clean_email := COALESCE(
        NEW.email,
        NEW.raw_user_meta_data->>'email',
        NEW.id::TEXT || '@auth.local'
    );

    -- 2. Extract full name / display name
    user_full_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        NEW.raw_user_meta_data->>'user_name',
        SPLIT_PART(clean_email, '@', 1)
    );

    -- 3. Extract avatar
    avatar := COALESCE(
        NEW.raw_user_meta_data->>'avatar_url',
        NEW.raw_user_meta_data->>'picture',
        NULL
    );

    -- 4. Generate a collision-free safe username
    base_username := REGEXP_REPLACE(
        COALESCE(
            NEW.raw_user_meta_data->>'username',
            NEW.raw_user_meta_data->>'user_name',
            SPLIT_PART(clean_email, '@', 1),
            'reader'
        ),
        '[^a-zA-Z0-9_]', '', 'g'
    );
    IF base_username = '' THEN
        base_username := 'reader';
    END IF;

    -- Append unique suffix from user ID to ensure uniqueness
    final_username := SUBSTRING(base_username FROM 1 FOR 18) || '_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', '') FROM 1 FOR 6);

    -- 5. Safe insert with conflict resolution
    INSERT INTO public.profiles (
        id,
        email,
        username,
        full_name,
        profile_picture,
        created_at,
        updated_at
    )
    VALUES (
        NEW.id,
        clean_email,
        final_username,
        user_full_name,
        avatar,
        NOW(),
        NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(profiles.full_name, ''), EXCLUDED.full_name),
        profile_picture = COALESCE(profiles.profile_picture, EXCLUDED.profile_picture),
        updated_at = NOW();

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- Prevent trigger failure from aborting the auth transaction
    RAISE WARNING 'handle_new_user failed for user %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
