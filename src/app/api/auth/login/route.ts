import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { verifyPassword, createSession } from "@/lib/auth/session"
import { eq } from "drizzle-orm"

export async function POST(req: Request) {
    try {
        const { email, password } = await req.json()

        if (!email || !password) {
            return NextResponse.json(
                { message: "Email and password are required" },
                { status: 400 }
            )
        }

        // Find user in Neon
        const userRows = await db
            .select()
            .from(users)
            .where(eq(users.email, email.toLowerCase().trim()))
            .limit(1)

        if (userRows.length === 0) {
            return NextResponse.json(
                { message: "Invalid email or password" },
                { status: 401 }
            )
        }

        const user = userRows[0]

        if (!user.passwordHash) {
            return NextResponse.json(
                { message: "This account was registered with Google or GitHub. Please sign in using that provider." },
                { status: 400 }
            )
        }

        const isValid = await verifyPassword(password, user.passwordHash)
        if (!isValid) {
            return NextResponse.json(
                { message: "Invalid email or password" },
                { status: 401 }
            )
        }

        // Create session in Neon and set cookie
        await createSession(user.id, {
            email: user.email,
            name: user.name,
            avatarUrl: user.avatarUrl,
        })

        return NextResponse.json(
            { message: "Logged in successfully", user: { id: user.id, email: user.email } },
            { status: 200 }
        )
    } catch (err: any) {
        console.error("Login error:", err)
        const isDbConnError = err?.message?.includes("authentication failed") || 
                              err?.message?.includes("fetch failed") || 
                              err?.message?.includes("ENOTFOUND")

        const message = isDbConnError
            ? "Neon Database Connection Error: Please set your valid DATABASE_URL in .env.local"
            : (err?.message || "Failed to log in. Please try again.")

        return NextResponse.json(
            { message },
            { status: 500 }
        )
    }
}
