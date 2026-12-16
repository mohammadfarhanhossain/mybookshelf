import { notFound } from "next/navigation"
import { getUser } from "@/lib/supabase/server"
import { BookPageClient } from "@/components/books/book-page-client"
import { db } from "@/lib/db"
import { books, readingThoughts, bookReviews } from "@/lib/db/schema"
import { and, asc, eq } from "drizzle-orm"

interface BookPageProps {
    params: { id: string }
    searchParams: { journey?: string; tab?: string }
}

export default async function BookPage({ params, searchParams }: BookPageProps) {
    const user = await getUser()
    if (!user) return notFound()

    // Await the params and searchParams objects before accessing properties
    const { id } = await params
    const { journey: journeyId, tab: defaultTab } = await searchParams

    // Fetch book with related data
    const [bookRow] = await db.select().from(books).where(and(eq(books.id, id), eq(books.userId, user.id))).limit(1)
    if (!bookRow) notFound()
    const book = { ...bookRow, user_id: bookRow.userId, cover_image: bookRow.coverImage, reading_status: bookRow.readingStatus, ownership_status: bookRow.ownershipStatus, current_page: bookRow.currentPage, reading_started_at: bookRow.readingStartedAt, reading_finished_at: bookRow.readingFinishedAt }

    // Fetch reading thoughts (during-reading notes) - all for the book
    const thoughts = await db.select().from(readingThoughts).where(and(eq(readingThoughts.bookId, id), eq(readingThoughts.userId, user.id))).orderBy(asc(readingThoughts.pageNumber))

    // Fetch final review from book_reviews
    const [finalReview] = await db.select().from(bookReviews).where(and(eq(bookReviews.bookId, id), eq(bookReviews.userId, user.id))).limit(1)

    return (
        <BookPageClient
            book={book}
            userId={user.id}
            thoughts={thoughts || []}
            finalReview={finalReview}
            initialJourneyId={journeyId}
            defaultTab={defaultTab}
        />
    )
}
