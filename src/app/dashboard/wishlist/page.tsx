import { getUser } from "@/lib/supabase/server"
import { db } from "@/lib/db"
import { books as neonBooks } from "@/lib/db/schema"
import { and, desc, eq } from "drizzle-orm"
import { BookCard } from "@/components/books/book-card"
import { SearchX } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"

export default async function WishlistPage() {
    const user = await getUser()
    if (!user) return null

    const books = await db.select().from(neonBooks).where(and(eq(neonBooks.userId, user.id), eq(neonBooks.ownershipStatus, "wishlist"))).orderBy(desc(neonBooks.createdAt))
    const wishlistBooks = books.map((b) => ({ ...b, _id: b.id, user_id: b.userId, cover_image: b.coverImage, ownership_status: b.ownershipStatus, reading_status: b.readingStatus, lending_status: b.lendingStatus, created_at: b.createdAt, updated_at: b.updatedAt }))

    return (
        <div className="flex flex-col gap-6">
            <h1 className="text-3xl font-bold tracking-tight">My Wishlist</h1>

            {wishlistBooks.length === 0 ? (
                <div className="flex flex-col items-center justify-center min-h-[400px] border border-dashed rounded-lg bg-muted/10 text-center p-8 gap-6">
                    <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center">
                        <SearchX className="h-10 w-10 text-primary" />
                    </div>
                    <div className="space-y-2 max-w-sm">
                        <h3 className="text-xl font-semibold">Your wishlist is empty</h3>
                        <p className="text-muted-foreground">
                            Keep track of books you want to read. Search for any book and click &quot;Add to Wishlist&quot;.
                        </p>
                    </div>
                    <Button asChild>
                        <Link href="/dashboard/discover">
                            Browse Books
                        </Link>
                    </Button>
                </div>
            ) : (
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {wishlistBooks.map((book: any) => (
                        <BookCard key={book.id} book={{ ...book, _id: book.id }} />
                    ))}
                </div>
            )
            }
        </div >
    )
}
