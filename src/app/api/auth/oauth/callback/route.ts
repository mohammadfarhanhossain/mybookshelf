import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { users, profiles, oauthAccounts } from '@/lib/db/schema'
import { createSession } from '@/lib/auth/session'
import { eq, and } from 'drizzle-orm'

export async function GET(request: Request) {
    const { searchParams, origin } = new URL(request.url)
    const provider = searchParams.get('provider')
    const code = searchParams.get('code')
    const error = searchParams.get('error')

    if (error) {
        return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error)}`)
    }

    if (!code || !provider) {
        return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent('Missing authorization code or provider')}`)
    }

    const callbackUrl = `${origin}/api/auth/oauth/callback?provider=${provider}`

    try {
        let email: string = ''
        let name: string = ''
        let avatarUrl: string | null = null
        let providerAccountId: string = ''

        if (provider === 'google') {
            const clientId = process.env.GOOGLE_CLIENT_ID!
            const clientSecret = process.env.GOOGLE_CLIENT_SECRET!

            // 1. Exchange code for tokens
            const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    code,
                    client_id: clientId,
                    client_secret: clientSecret,
                    redirect_uri: callbackUrl,
                    grant_type: 'authorization_code',
                }),
            })

            const tokenData = await tokenRes.json()
            if (!tokenRes.ok || !tokenData.access_token) {
                throw new Error(tokenData.error_description || 'Failed to exchange Google token')
            }

            // 2. Fetch Google profile
            const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${tokenData.access_token}` },
            })
            const googleUser = await userRes.json()

            providerAccountId = googleUser.sub
            email = googleUser.email
            name = googleUser.name || googleUser.given_name || 'Google Reader'
            avatarUrl = googleUser.picture || null
        } else if (provider === 'github') {
            const clientId = process.env.GITHUB_CLIENT_ID!
            const clientSecret = process.env.GITHUB_CLIENT_SECRET!

            // 1. Exchange code for tokens
            const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
                body: JSON.stringify({
                    client_id: clientId,
                    client_secret: clientSecret,
                    code,
                }),
            })

            const tokenData = await tokenRes.json()
            if (!tokenRes.ok || !tokenData.access_token) {
                throw new Error(tokenData.error_description || 'Failed to exchange GitHub token')
            }

            // 2. Fetch GitHub profile
            const userRes = await fetch('https://api.github.com/user', {
                headers: {
                    Authorization: `Bearer ${tokenData.access_token}`,
                    'User-Agent': 'myBookshelf-App',
                },
            })
            const githubUser = await userRes.json()

            providerAccountId = String(githubUser.id)
            name = githubUser.name || githubUser.login || 'GitHub Reader'
            avatarUrl = githubUser.avatar_url || null

            // GitHub might have private email, fetch emails endpoint
            if (githubUser.email) {
                email = githubUser.email
            } else {
                const emailsRes = await fetch('https://api.github.com/user/emails', {
                    headers: {
                        Authorization: `Bearer ${tokenData.access_token}`,
                        'User-Agent': 'myBookshelf-App',
                    },
                })
                const emails = await emailsRes.json()
                const primaryEmail = Array.isArray(emails)
                    ? emails.find((e: any) => e.primary && e.verified)?.email || emails[0]?.email
                    : null
                email = primaryEmail || `${githubUser.id}@github.local`
            }
        }

        if (!email) {
            throw new Error('Could not retrieve email from OAuth provider')
        }

        // 3. Find or Create User in Neon
        const existingUsers = await db
            .select()
            .from(users)
            .where(eq(users.email, email))
            .limit(1)

        let userId: string

        if (existingUsers.length > 0) {
            userId = existingUsers[0].id
            // Update name / avatar if needed
            await db
                .update(users)
                .set({
                    name: existingUsers[0].name || name,
                    avatarUrl: existingUsers[0].avatarUrl || avatarUrl,
                    updatedAt: new Date(),
                })
                .where(eq(users.id, userId))
        } else {
            const newUsers = await db
                .insert(users)
                .values({
                    email,
                    name,
                    avatarUrl,
                })
                .returning({ id: users.id })

            userId = newUsers[0].id
        }

        // 4. Ensure Profile exists in Neon
        const cleanPrefix = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 18) || 'reader'
        const uniqueUsername = `${cleanPrefix}_${userId.slice(0, 6)}`

        const existingProfile = await db
            .select()
            .from(profiles)
            .where(eq(profiles.id, userId))
            .limit(1)

        if (existingProfile.length === 0) {
            await db.insert(profiles).values({
                id: userId,
                email,
                username: uniqueUsername,
                fullName: name,
                profilePicture: avatarUrl,
            })
        }

        // 5. Record OAuth Account
        try {
            await db.insert(oauthAccounts).values({
                userId,
                provider,
                providerAccountId,
            })
        } catch {
            // Already linked
        }

        // 6. Create Session in Neon & set cookie
        await createSession(userId)

        return NextResponse.redirect(`${origin}/dashboard`)
    } catch (err: any) {
        console.error('OAuth Callback Error:', err)
        const msg = encodeURIComponent(err?.message || 'OAuth authentication failed')
        return NextResponse.redirect(`${origin}/login?error=${msg}`)
    }
}
