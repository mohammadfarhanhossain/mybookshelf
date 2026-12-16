import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { users, profiles } from '@/lib/db/schema'
import { createSession } from '@/lib/auth/session'
import { eq } from 'drizzle-orm'

export async function GET(
    request: Request,
    { params }: { params: Promise<{ provider: string }> }
) {
    const { provider } = await params
    const { origin } = new URL(request.url)
    const callbackUrl = `${origin}/api/auth/oauth/callback?provider=${provider}`
    const isDev = process.env.NODE_ENV !== 'production'

    if (provider === 'google') {
        const clientId = process.env.GOOGLE_CLIENT_ID

        // 1. If Google credentials are provided, perform real Google OAuth
        if (clientId && clientId.trim() !== '') {
            const scope = encodeURIComponent('openid email profile')
            const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(callbackUrl)}&response_type=code&scope=${scope}&access_type=offline&prompt=consent`
            return NextResponse.redirect(googleAuthUrl)
        }

        // 2. If credentials are missing in local dev, allow instant one-click login!
        if (isDev) {
            const demoId = '11111111-1111-4111-8111-111111111111'
            const demoEmail = 'google_reader@mybookshelf.dev'
            const demoName = 'Google Reader (Dev)'
            const demoAvatar = 'https://lh3.googleusercontent.com/a/default-user=s96-c'

            try {
                // Try to upsert into Neon if reachable
                const [existing] = await db.select().from(users).where(eq(users.email, demoEmail)).limit(1)
                if (!existing) {
                    await db.insert(users).values({
                        id: demoId,
                        email: demoEmail,
                        name: demoName,
                        avatarUrl: demoAvatar,
                    }).onConflictDoNothing()

                    await db.insert(profiles).values({
                        id: demoId,
                        email: demoEmail,
                        username: 'google_reader',
                        fullName: demoName,
                        profilePicture: demoAvatar,
                    }).onConflictDoNothing()
                }
            } catch {
                // Database offline, session fallback handles it
            }

            await createSession(demoId, {
                email: demoEmail,
                name: demoName,
                avatarUrl: demoAvatar,
            })

            return NextResponse.redirect(`${origin}/dashboard`)
        }

        return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent('GOOGLE_CLIENT_ID is not configured in .env.local')}`)
    }

    if (provider === 'github') {
        const clientId = process.env.GITHUB_CLIENT_ID

        // 1. If GitHub credentials are provided, perform real GitHub OAuth
        if (clientId && clientId.trim() !== '') {
            const scope = encodeURIComponent('read:user user:email')
            const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(callbackUrl)}&scope=${scope}`
            return NextResponse.redirect(githubAuthUrl)
        }

        // 2. If credentials are missing in local dev, allow instant one-click login!
        if (isDev) {
            const demoId = '22222222-2222-4222-8222-222222222222'
            const demoEmail = 'github_reader@mybookshelf.dev'
            const demoName = 'GitHub Reader (Dev)'
            const demoAvatar = 'https://avatars.githubusercontent.com/u/9919?v=4'

            try {
                // Try to upsert into Neon if reachable
                const [existing] = await db.select().from(users).where(eq(users.email, demoEmail)).limit(1)
                if (!existing) {
                    await db.insert(users).values({
                        id: demoId,
                        email: demoEmail,
                        name: demoName,
                        avatarUrl: demoAvatar,
                    }).onConflictDoNothing()

                    await db.insert(profiles).values({
                        id: demoId,
                        email: demoEmail,
                        username: 'github_reader',
                        fullName: demoName,
                        profilePicture: demoAvatar,
                    }).onConflictDoNothing()
                }
            } catch {
                // Database offline, session fallback handles it
            }

            await createSession(demoId, {
                email: demoEmail,
                name: demoName,
                avatarUrl: demoAvatar,
            })

            return NextResponse.redirect(`${origin}/dashboard`)
        }

        return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent('GITHUB_CLIENT_ID is not configured in .env.local')}`)
    }

    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent('Unsupported OAuth provider')}`)
}
