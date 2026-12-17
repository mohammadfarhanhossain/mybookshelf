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
    const book = {
        ...bookRow,
        user_id: bookRow.userId,
        cover_image: bookRow.coverImage,
        reading_status: bookRow.readingStatus,
        ownership_status: bookRow.ownershipStatus,
        current_page: bookRow.currentPage,
        reading_started_at: bookRow.readingStartedAt,
        reading_finished_at: bookRow.readingFinishedAt,
        publication_year: bookRow.publicationYear,
        created_at: bookRow.createdAt,
        updated_at: bookRow.updatedAt,
        is_favorite: bookRow.isFavorite,
        purchase_date: bookRow.purchaseDate,
        purchase_price: bookRow.purchasePrice,
        purchase_location: bookRow.purchaseLocation,
        purchase_currency: bookRow.purchaseCurrency,
        purchase_link: bookRow.purchaseLink,
        borrowed_owner_name: bookRow.borrowedOwnerName,
        borrowed_due_date: bookRow.borrowedDueDate,
        borrowed_borrow_date: bookRow.borrowedBorrowDate,
        borrowed_return_date: bookRow.borrowedReturnDate,
        language: bookRow.language,
    }

    // Fetch reading thoughts (during-reading notes) - all for the book
    const thoughtRows = await db.select().from(readingThoughts).where(and(eq(readingThoughts.bookId, id), eq(readingThoughts.userId, user.id))).orderBy(asc(readingThoughts.pageNumber))
    const thoughts = thoughtRows.map((t) => ({
        ...t,
        book_id: t.bookId,
        user_id: t.userId,
        journey_id: t.journeyId,
        page_number: t.pageNumber,
        note_type: t.noteType,
        is_starred: t.isStarred,
        is_spoiler: t.isSpoiler,
        content: t.thought,
        created_at: t.createdAt,
    }))

    // Fetch final review from book_reviews
    const [finalReviewRow] = await db.select().from(bookReviews).where(and(eq(bookReviews.bookId, id), eq(bookReviews.userId, user.id))).limit(1)
    const finalReview = finalReviewRow
        ? {
              ...finalReviewRow,
              book_id: finalReviewRow.bookId,
              user_id: finalReviewRow.userId,
              review_text: finalReviewRow.reviewText,
              contains_spoilers: finalReviewRow.containsSpoilers,
              created_at: finalReviewRow.createdAt,
          }
        : null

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
