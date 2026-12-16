import { db } from "@/lib/db"
import { books, profiles, libraryRequests } from "@/lib/db/schema"
import { getUser } from "@/lib/supabase/server"
import { desc, eq, ilike, or, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

async function requestBook(formData: FormData) {
    "use server"
    const user = await getUser()
    const title = String(formData.get("title") || "").trim()
    const author = String(formData.get("author") || "").trim()
    const bookId = String(formData.get("bookId") || "")
    if (!user || !title || !author) return
    const owners = bookId ? await db.select({ ownerId: books.userId }).from(books).where(eq(books.id, bookId)) : []
    const recipients = owners.filter((o) => o.ownerId !== user.id)
    if (recipients.length) {
        await db.insert(libraryRequests).values(recipients.map((o) => ({ requesterId: user.id, ownerId: o.ownerId, bookId: bookId || undefined, title, author })))
    } else {
        await db.insert(libraryRequests).values({ requesterId: user.id, bookId: bookId || undefined, title, author })
    }
    revalidatePath("/dashboard/elibrary")
}

export default async function ELibraryPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
    const user = await getUser()
    const { q = "" } = await searchParams
    const query = q.trim()
    const rows = await db.select({
        id: books.id, title: books.title, author: books.author, publisher: books.publisher,
        coverImage: books.coverImage, ownerCount: sql<number>`count(distinct ${books.userId})`,
    }).from(books).leftJoin(profiles, eq(books.userId, profiles.id))
        .where(query ? or(ilike(books.title, `%${query}%`), ilike(books.author, `%${query}%`)) : undefined)
        .groupBy(books.id).orderBy(desc(books.createdAt)).limit(60)

    return <div className="space-y-6">
        <div><h1 className="text-3xl font-bold tracking-tight">eLibrary</h1><p className="text-muted-foreground">সব user-এর public library থেকে একটি merged catalogue।</p></div>
        <form className="flex gap-2" method="get"><Input name="q" defaultValue={query} placeholder="বই বা লেখক খুঁজুন..." /><Button type="submit">Search</Button></form>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((book) => <div key={book.id} className="rounded-xl border bg-card p-4 flex gap-3">
                {book.coverImage ? <img src={book.coverImage} alt="" className="h-28 w-20 rounded object-cover" /> : <div className="h-28 w-20 rounded bg-muted flex items-center justify-center">📖</div>}
                <div className="min-w-0 flex-1"><h2 className="font-semibold line-clamp-2">{book.title}</h2><p className="text-sm text-muted-foreground line-clamp-1">{book.author}</p><p className="text-xs text-muted-foreground mt-1">{book.ownerCount} জনের library-তে</p>
                    <form action={requestBook} className="mt-3"><input type="hidden" name="bookId" value={book.id} /><input type="hidden" name="title" value={book.title} /><input type="hidden" name="author" value={book.author} /><Button size="sm" type="submit" disabled={!user}>Request book</Button></form>
                </div>
            </div>)}
        </div>
        {!rows.length && <p className="text-muted-foreground">এই search-এ কোনো বই পাওয়া যায়নি।</p>}
    </div>
}
