import { cookies } from 'next/headers'
import bcrypt from 'bcryptjs'
import { SignJWT, jwtVerify } from 'jose'
import { db } from '@/lib/db'
import { users, sessions, profiles } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'

const SESSION_COOKIE_NAME = 'mybookshelf_session'
const JWT_SECRET = new TextEncoder().encode(
    process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'mybookshelf-neon-super-secret-key-32-chars-minimum'
)

export async function hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 10)
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash)
}

export interface SessionMetadata {
    email?: string
    name?: string | null
    avatarUrl?: string | null
}

export async function createSession(userId: string, metadata?: SessionMetadata): Promise<string> {
    const token = crypto.randomUUID()
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days

    // Persist session to Neon if database is reachable
    try {
        await db.insert(sessions).values({
            userId,
            token,
            expiresAt,
        })
    } catch (err) {
        console.warn('Could not persist session to Neon database (will rely on signed JWT):', err)
    }

    // Sign JWT token with embedded user metadata
    const jwt = await new SignJWT({
        userId,
        token,
        email: metadata?.email,
        name: metadata?.name,
        avatarUrl: metadata?.avatarUrl,
    })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime('30d')
        .sign(JWT_SECRET)

    // Set cookie
    const cookieStore = await cookies()
    cookieStore.set(SESSION_COOKIE_NAME, jwt, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        expires: expiresAt,
    })

    return jwt
}

export async function getSessionUser() {
    try {
        const cookieStore = await cookies()
        const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value

        if (!sessionCookie) return null

        const { payload } = await jwtVerify(sessionCookie, JWT_SECRET)
        const userId = payload.userId as string

        if (!userId) return null

        // Try to fetch user from Neon database
        try {
            const userRows = await db
                .select()
                .from(users)
                .where(eq(users.id, userId))
                .limit(1)

            if (userRows.length > 0) {
                const user = userRows[0]
                return {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    avatarUrl: user.avatarUrl,
                }
            }
        } catch {
            // Database might be uninitialized in local dev
        }

        // Fallback to payload metadata if database is not connected
        if (payload.email) {
            return {
                id: userId,
                email: payload.email as string,
                name: (payload.name as string) || 'Demo Reader',
                avatarUrl: (payload.avatarUrl as string) || null,
            }
        }

        return {
            id: userId,
            email: 'user@mybookshelf.dev',
            name: 'Reader',
            avatarUrl: null,
        }
    } catch {
        return null
    }
}

export async function getSessionUserWithProfile() {
    const user = await getSessionUser()
    if (!user) return null

    try {
        const profileRows = await db
            .select()
            .from(profiles)
            .where(eq(profiles.id, user.id))
            .limit(1)

        if (profileRows.length > 0) {
            return {
                ...user,
                profile: profileRows[0],
            }
        }
    } catch {
        // Fallback when database is uninitialized
    }

    // Default fallback profile
    return {
        ...user,
        profile: {
            id: user.id,
            email: user.email,
            username: user.email.split('@')[0],
            fullName: user.name || 'Reader',
            profilePicture: user.avatarUrl || null,
            yearlyGoal: 12,
            currentYearCount: 0,
        },
    }
}

export async function destroySession(): Promise<void> {
    try {
        const cookieStore = await cookies()
        const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value

        if (sessionCookie) {
            try {
                const { payload } = await jwtVerify(sessionCookie, JWT_SECRET)
                const token = payload.token as string
                if (token) {
                    await db.delete(sessions).where(eq(sessions.token, token))
                }
            } catch {
                // Token verification failed, proceed with clearing cookie
            }
        }

        cookieStore.set(SESSION_COOKIE_NAME, '', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            expires: new Date(0),
        })
    } catch (err) {
        console.error('Failed to destroy session:', err)
    }
}
