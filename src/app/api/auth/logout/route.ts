import { NextResponse } from "next/server"
import { destroySession } from "@/lib/auth/session"

export async function POST(req: Request) {
    await destroySession()
    const { origin } = new URL(req.url)
    return NextResponse.redirect(`${origin}/login`)
}
