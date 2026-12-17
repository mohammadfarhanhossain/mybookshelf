import { notFound } from "next/navigation"
import { getUser } from "@/lib/supabase/server"
import { BookPageClient } from "@/components/books/book-page-client"
import { PublicBookView } from "@/components/books/public-book-view"
import { db } from "@/lib/db"
import { books, borrowRequests, profiles, readingThoughts, bookReviews } from "@/lib/db/schema"
import { and, asc, eq, or } from "drizzle-orm"
import { isValidUUID } from "@/lib/utils"

interface BookPageProps {
    params: { id: string }
    searchParams: { journey?: string; tab?: string }
}

export default async function BookPage({ params, searchParams }: BookPageProps) {
    const user = await getUser()
    if (!user) return notFound()

    // Await the params and searchParams objects before accessing properties
    const { id } = await params
    if (!isValidUUID(id)) notFound()
    const { journey: journeyId, tab: defaultTab } = await searchParams

    const [bookRow] = await db.select().from(books).where(eq(books.id, id)).limit(1)
    if (!bookRow) notFound()

    // Another reader's book: read-only public view with borrow + contact actions.
    if (bookRow.userId !== user.id) {
        const [owner] = await db
            .select({
                id: profiles.id,
                username: profiles.username,
                fullName: profiles.fullName,
                profilePicture: profiles.profilePicture,
                bio: profiles.bio,
                location: profiles.location,
                whatsappNumber: profiles.whatsappNumber,
                facebookUrl: profiles.facebookUrl,
            })
            .from(profiles)
            .where(eq(profiles.id, bookRow.userId))
            .limit(1)
        if (!owner) notFound()

        const [existingRequest] = await db
            .select({ id: borrowRequests.id, status: borrowRequests.status })
            .from(borrowRequests)
            .where(
                and(
                    eq(borrowRequests.bookId, id),
                    eq(borrowRequests.borrowerId, user.id),
                    or(
                        eq(borrowRequests.status, "pending"),
                        eq(borrowRequests.status, "counter_offered"),
                        eq(borrowRequests.status, "accepted"),
                        eq(borrowRequests.status, "active"),
                        eq(borrowRequests.status, "return_pending"),
                    ),
                ),
            )
            .limit(1)

        return (
            <PublicBookView
                book={{
                    id: bookRow.id,
                    title: bookRow.title,
                    author: bookRow.author,
                    coverImage: bookRow.coverImage,
                    publisher: bookRow.publisher,
                    publicationYear: bookRow.publicationYear,
                    pages: bookRow.pages,
                    genre: bookRow.genre,
                    language: bookRow.language,
                    format: bookRow.format,
                    condition: bookRow.condition,
                    description: bookRow.description,
                    ownershipStatus: bookRow.ownershipStatus,
                    lendingStatus: bookRow.lendingStatus,
                }}
                owner={owner}
                existingRequest={existingRequest ?? null}
            />
        )
    }

    // Fetch book with related data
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
