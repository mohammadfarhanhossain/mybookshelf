import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { books, posts } from "@/lib/db/schema"
import { getUser } from "@/lib/supabase/server"

export async function GET(_: Request, { params }: { params: Promise<{ userId: string }> }) {
    const viewer = await getUser()
    if (!viewer) return NextResponse.json({ activities: [] }, { status: 401 })
    const { userId } = await params
    const rows = await db.select({ id: posts.id, content: posts.content, created_at: posts.createdAt, visibility: posts.visibility, book: { id: books.id, title: books.title, author: books.author, cover_image: books.coverImage } }).from(posts).leftJoin(books, eq(books.id, posts.bookId)).where(eq(posts.userId, userId)).orderBy(desc(posts.createdAt)).limit(20)
    const activities = rows.filter(row => viewer.id === userId || row.visibility === "public" || row.visibility === "connections").map(row => ({ id: row.id, activity_type: "post", created_at: row.created_at, metadata: { content: row.content }, book: row.book?.id ? row.book : undefined }))
    return NextResponse.json({ activities })
}
