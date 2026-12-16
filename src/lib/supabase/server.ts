import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { cache } from 'react'
import { getSessionUser, getSessionUserWithProfile } from '@/lib/auth/session'

export async function createClient() {
    const cookieStore = await cookies()

    return createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
        {
            cookies: {
                getAll() {
                    return cookieStore.getAll()
                },
                setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
                    try {
                        cookiesToSet.forEach(({ name, value, options }) =>
                            cookieStore.set(name, value, options)
                        )
                    } catch {
                        // The `setAll` method was called from a Server Component.
                    }
                },
            },
        }
    )
}

// Cached helper to get the current user (Neon session first)
export const getUser = cache(async () => {
    // 1. Check Neon native session
    const neonUser = await getSessionUser()
    if (neonUser) {
        return {
            id: neonUser.id,
            email: neonUser.email,
            user_metadata: {
                name: neonUser.name,
                avatar_url: neonUser.avatarUrl,
            },
        }
    }

    // 2. Fallback to Supabase if configured
    try {
        if (process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')) {
            const supabase = await createClient()
            const { data: { user }, error } = await supabase.auth.getUser()
            if (!error && user) return user
        }
    } catch {
        // Supabase not available
    }

    return null
})

// Cached helper to get user with profile (Neon session first)
export const getUserWithProfile = cache(async () => {
    // 1. Check Neon native session
    const neonUserWithProfile = await getSessionUserWithProfile()
    if (neonUserWithProfile) {
        return {
            id: neonUserWithProfile.id,
            email: neonUserWithProfile.email,
            user_metadata: {
                name: neonUserWithProfile.name,
                avatar_url: neonUserWithProfile.avatarUrl,
            },
            profile: neonUserWithProfile.profile,
        }
    }

    // 2. Fallback to Supabase if configured
    try {
        const user = await getUser()
        if (!user) return null

        if (process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')) {
            const supabase = await createClient()
            const { data: profile } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', user.id)
                .single()

            return { ...user, profile }
        }
    } catch {
        // Fallback
    }

    return null
})
