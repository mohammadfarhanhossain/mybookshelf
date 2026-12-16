import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
    const { searchParams, origin } = new URL(request.url)
    const code = searchParams.get('code')
    const error = searchParams.get('error')
    const errorDescription = searchParams.get('error_description')
    const next = searchParams.get('next') ?? '/dashboard'

    // If OAuth provider returned an error directly in URL
    if (error || errorDescription) {
        console.error('OAuth callback error from provider:', error, errorDescription)
        const message = encodeURIComponent(errorDescription || error || 'OAuth authentication failed')
        return NextResponse.redirect(`${origin}/login?error=${message}`)
    }

    if (code) {
        const supabase = await createClient()
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)

        if (!exchangeError) {
            // Ensure user profile exists (in case trigger was skipped or failed)
            try {
                const { data: { user } } = await supabase.auth.getUser()
                if (user) {
                    const { data: existingProfile } = await supabase
                        .from('profiles')
                        .select('id')
                        .eq('id', user.id)
                        .maybeSingle()

                    if (!existingProfile) {
                        const rawUsername = user.user_metadata?.user_name || 
                                            user.user_metadata?.preferred_username || 
                                            (user.email ? user.email.split('@')[0] : 'reader')
                        const cleanUsername = rawUsername.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 18) || 'reader'
                        const uniqueUsername = `${cleanUsername}_${user.id.replace(/-/g, '').slice(0, 6)}`

                        await supabase.from('profiles').upsert({
                            id: user.id,
                            email: user.email || `${user.id}@oauth.local`,
                            username: uniqueUsername,
                            full_name: user.user_metadata?.full_name || user.user_metadata?.name || cleanUsername,
                            profile_picture: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'id' })
                    }
                }
            } catch (profileErr) {
                console.error('Error ensuring profile in OAuth callback:', profileErr)
            }

            const forwardedHost = request.headers.get('x-forwarded-host')
            const isLocalEnv = process.env.NODE_ENV === 'development'
            const redirectPath = next.startsWith('/') ? next : '/dashboard'

            if (isLocalEnv) {
                return NextResponse.redirect(`${origin}${redirectPath}`)
            } else if (forwardedHost) {
                return NextResponse.redirect(`https://${forwardedHost}${redirectPath}`)
            } else {
                return NextResponse.redirect(`${origin}${redirectPath}`)
            }
        } else {
            console.error('Exchange code error:', exchangeError)
            const message = encodeURIComponent(exchangeError.message || 'Failed to exchange authorization code')
            return NextResponse.redirect(`${origin}/login?error=${message}`)
        }
    }

    // No code or error provided
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent('No authorization code received')}`)
}
