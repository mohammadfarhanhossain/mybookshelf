import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { users, profiles, notifications } from "@/lib/db/schema"
import { hashPassword, createSession } from "@/lib/auth/session"
import { eq } from "drizzle-orm"

export async function POST(req: Request) {
    try {
        const { name, email, password } = await req.json()

        if (!name || !email || !password) {
            return NextResponse.json(
                { message: "Missing required fields" },
                { status: 400 }
            )
        }

        // 1. Check if user already exists in Neon
        const existingUsers = await db
            .select()
            .from(users)
            .where(eq(users.email, email.toLowerCase().trim()))
            .limit(1)

        if (existingUsers.length > 0) {
            return NextResponse.json(
                { message: "User already exists with this email" },
                { status: 409 }
            )
        }

        // 2. Hash password
        const passwordHash = await hashPassword(password)

        // 3. Insert user into Neon
        const [newUser] = await db
            .insert(users)
            .values({
                email: email.toLowerCase().trim(),
                passwordHash,
                name,
            })
            .returning({ id: users.id })

        // 4. Create Profile in Neon
        const cleanPrefix = email.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "").slice(0, 18) || "reader"
        const uniqueUsername = `${cleanPrefix}_${newUser.id.slice(0, 6)}`

        await db.insert(profiles).values({
            id: newUser.id,
            email: email.toLowerCase().trim(),
            username: uniqueUsername,
            fullName: name,
        })

        // 5. Create Welcome Notification
        try {
            await db.insert(notifications).values({
                userId: newUser.id,
                type: 'info',
                title: 'Welcome to My Bookshelf!',
                message: 'Start tracking your reading journey and add your favorite books.',
            })
        } catch {
            // Non-critical
        }

        // 6. Automatically log in user with Neon session
        await createSession(newUser.id, {
            email: email.toLowerCase().trim(),
            name,
        })

        return NextResponse.json(
            { message: "User created successfully", user: { id: newUser.id, email } },
            { status: 201 }
        )
    } catch (err: any) {
        console.error("Registration error:", err)
        const isDbConnError = err?.message?.includes("authentication failed") || 
                              err?.message?.includes("fetch failed") || 
                              err?.message?.includes("ENOTFOUND")

        const message = isDbConnError
            ? "Neon Database Connection Error: Please set your valid DATABASE_URL in .env.local"
            : (err?.message || "Registration failed. Please try again.")

        return NextResponse.json(
            { message },
            { status: 500 }
        )
    }
}
