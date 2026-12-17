"use server"

import { getUser } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { createNotification } from "./notifications"
import { isValidUUID, sanitizeFilterValue } from "@/lib/utils"
import { db } from "@/lib/db"
import {
    books as neonBooks,
    bookAddRequests,
    collectionBooks,
    collections,
    profiles,
} from "@/lib/db/schema"
import { and, desc, eq, ilike, inArray } from "drizzle-orm"

const orNull = (value: any) => (value === undefined || value === null || value === "" ? null : value)

const bookShape = (b: any) => ({
    id: b.id,
    user_id: b.userId,
    title: b.title,
    author: b.author,
    isbn: b.isbn,
    publisher: b.publisher,
    publication_year: b.publicationYear,
    pages: b.pages,
    language: b.language,
    genre: b.genre,
    cover_image: b.coverImage,
    description: b.description,
    format: b.format,
    condition: b.condition,
    purchase_date: b.purchaseDate,
    purchase_price: b.purchasePrice,
    purchase_location: b.purchaseLocation,
    purchase_currency: b.purchaseCurrency,
    purchase_link: b.purchaseLink,
    borrowed_owner_name: b.borrowedOwnerName,
    borrowed_owner_user_id: b.borrowedOwnerUserId,
    borrowed_borrow_date: b.borrowedBorrowDate,
    borrowed_due_date: b.borrowedDueDate,
    borrowed_return_date: b.borrowedReturnDate,
    ownership_status: b.ownershipStatus,
    reading_status: b.readingStatus,
    lending_status: b.lendingStatus,
    rating: b.rating,
    review: b.review,
    tags: b.tags,
    notes: b.notes,
    current_page: b.currentPage,
    reading_started_at: b.readingStartedAt,
    reading_finished_at: b.readingFinishedAt,
    is_favorite: b.isFavorite,
    created_at: b.createdAt,
    updated_at: b.updatedAt,
})

export async function addBook(data: any) {
    try {
        const user = await getUser()
        if (!user) {
            return { success: false, error: "Unauthorized - please log in" }
        }

        const ownerUserId = data.borrowed_info?.owner_user_id
        const purchase = data.purchase_info || {}
        const borrowed = data.borrowed_info || {}

        const [newBook] = await db
            .insert(neonBooks)
            .values({
                userId: user.id,
                title: data.title,
                author: data.author,
                isbn: orNull(data.isbn),
                publisher: orNull(data.publisher),
                publicationYear: orNull(data.publication_year),
                pages: orNull(data.pages),
                language: orNull(data.language),
                genre: Array.isArray(data.genre) ? data.genre.join(", ") : orNull(data.genre),
                coverImage: orNull(data.cover_image),
                description: orNull(data.description),
                format: data.format || "paperback",
                condition: data.condition || "good",
                ownershipStatus: data.ownership_status || "owned",
                readingStatus: data.reading_status || "to_read",
                lendingStatus: data.lending_status || "available",
                rating: orNull(data.rating),
                review: orNull(data.review),
                tags: Array.isArray(data.tags) && data.tags.length > 0 ? data.tags : null,
                purchaseDate: orNull(purchase.date),
                purchasePrice: orNull(purchase.price) != null ? String(purchase.price) : null,
                purchaseLocation: orNull(purchase.location),
                purchaseCurrency: orNull(purchase.currency),
                purchaseLink: orNull(purchase.link),
                borrowedOwnerName: orNull(borrowed.owner_name),
                borrowedOwnerUserId: ownerUserId && isValidUUID(ownerUserId) ? ownerUserId : null,
                borrowedBorrowDate: orNull(borrowed.borrow_date),
                borrowedDueDate: orNull(borrowed.due_date),
                borrowedReturnDate: orNull(borrowed.return_date),
            })
            .returning({ id: neonBooks.id })

        if (!newBook) {
            return { success: false, error: "Book was not created - no data returned" }
        }

        // Handle borrowed book with linked owner user
        if (
            data.ownership_status === "borrowed_from_others" &&
            ownerUserId &&
            isValidUUID(ownerUserId)
        ) {
            const safeTitle = sanitizeFilterValue(data.title)
            const safeAuthor = sanitizeFilterValue(data.author || "")
            const ownerBooks = await db
                .select({ id: neonBooks.id })
                .from(neonBooks)
                .where(
                    and(
                        eq(neonBooks.userId, ownerUserId),
                        ilike(neonBooks.title, safeTitle),
                        ilike(neonBooks.author, safeAuthor),
                    ),
                )
                .limit(1)

            if (ownerBooks.length === 0) {
                const [newRequest] = await db
                    .insert(bookAddRequests)
                    .values({
                        requesterId: user.id,
                        ownerId: ownerUserId,
                        bookTitle: data.title,
                        bookAuthor: orNull(data.author),
                        bookIsbn: orNull(data.isbn),
                        bookCoverImage: orNull(data.cover_image),
                        bookPublisher: orNull(data.publisher),
                        bookFormat: orNull(data.format),
                        requesterBookId: newBook.id,
                        status: "pending",
                    })
                    .returning({ id: bookAddRequests.id })

                const [requesterProfile] = await db
                    .select({ username: profiles.username, fullName: profiles.fullName })
                    .from(profiles)
                    .where(eq(profiles.id, user.id))
                    .limit(1)

                const requesterName = requesterProfile?.fullName || requesterProfile?.username || "Someone"

                await createNotification(
                    ownerUserId,
                    "info",
                    `${requesterName} borrowed "${data.title}" from you and is requesting you to add it to your shelf.`,
                    "/dashboard/books",
                    {
                        relatedUserId: user.id,
                        relatedBookRequestId: newRequest.id,
                        category: "book_add_request",
                    },
                )
            }
        }

        revalidatePath("/dashboard")
        revalidatePath("/dashboard/books")

        return { success: true, bookId: newBook.id }
    } catch (error) {
        console.error("Failed to add book:", error)
        const message = error instanceof Error ? error.message : "Unknown error occurred"
        return { success: false, error: message }
    }
}

export async function updateBook(id: string, data: any) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")
    const update: any = { updatedAt: new Date() }
    const map: Record<string, string> = {
        title: "title",
        author: "author",
        isbn: "isbn",
        publisher: "publisher",
        publication_year: "publicationYear",
        pages: "pages",
        language: "language",
        genre: "genre",
        cover_image: "coverImage",
        description: "description",
        format: "format",
        condition: "condition",
        ownership_status: "ownershipStatus",
        reading_status: "readingStatus",
        lending_status: "lendingStatus",
        rating: "rating",
        review: "review",
        tags: "tags",
    }
    for (const [from, to] of Object.entries(map)) {
        if (data[from] !== undefined) {
            update[to] = from === "genre" && Array.isArray(data[from]) ? data[from].join(", ") : data[from]
        }
    }
    if (data.purchase_info) {
        const p = data.purchase_info
        if (p.date !== undefined) update.purchaseDate = orNull(p.date)
        if (p.price !== undefined) update.purchasePrice = orNull(p.price) != null ? String(p.price) : null
        if (p.location !== undefined) update.purchaseLocation = orNull(p.location)
        if (p.currency !== undefined) update.purchaseCurrency = orNull(p.currency)
        if (p.link !== undefined) update.purchaseLink = orNull(p.link)
    }
    if (data.borrowed_info) {
        const b = data.borrowed_info
        if (b.owner_name !== undefined) update.borrowedOwnerName = orNull(b.owner_name)
        if (b.owner_user_id !== undefined) {
            update.borrowedOwnerUserId = b.owner_user_id && isValidUUID(b.owner_user_id) ? b.owner_user_id : null
        }
        if (b.borrow_date !== undefined) update.borrowedBorrowDate = orNull(b.borrow_date)
        if (b.due_date !== undefined) update.borrowedDueDate = orNull(b.due_date)
        if (b.return_date !== undefined) update.borrowedReturnDate = orNull(b.return_date)
    }
    const rows = await db
        .update(neonBooks)
        .set(update)
        .where(and(eq(neonBooks.id, id), eq(neonBooks.userId, user.id)))
        .returning({ id: neonBooks.id })
    if (!rows.length) throw new Error("Book not found")
    revalidatePath("/dashboard")
    revalidatePath("/dashboard/books")
    revalidatePath(`/dashboard/books/${id}`)
    return { success: true }
}

export async function deleteBook(id: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")
    const rows = await db
        .delete(neonBooks)
        .where(and(eq(neonBooks.id, id), eq(neonBooks.userId, user.id)))
        .returning({ id: neonBooks.id })
    if (!rows.length) throw new Error("Book not found")
    revalidatePath("/dashboard")
    revalidatePath("/dashboard/books")
    return { success: true }
}

export async function getBook(id: string) {
    try {
        const user = await getUser()
        if (!user || !isValidUUID(id)) return null
        const [book] = await db
            .select()
            .from(neonBooks)
            .where(and(eq(neonBooks.id, id), eq(neonBooks.userId, user.id)))
            .limit(1)
        return book ? bookShape(book) : null
    } catch (error) {
        console.error("Failed to get book:", error)
        return null
    }
}

export async function getUserBooks(options?: { page?: number; limit?: number }) {
    try {
        const user = await getUser()
        if (!user) return []
        const page = Math.max(1, options?.page || 1)
        const limit = Math.min(100, Math.max(1, options?.limit || 50))
        const rows = await db
            .select()
            .from(neonBooks)
            .where(eq(neonBooks.userId, user.id))
            .orderBy(desc(neonBooks.createdAt))
            .limit(limit)
            .offset((page - 1) * limit)
        return rows.map(bookShape)
    } catch (error) {
        console.error("Failed to get books:", error)
        return []
    }
}

export async function bulkDeleteBooks(ids: string[]) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")
    const valid = ids.filter(isValidUUID)
    if (valid.length === 0) return { success: true, deleted: 0 }
    const deleted = await db
        .delete(neonBooks)
        .where(and(inArray(neonBooks.id, valid), eq(neonBooks.userId, user.id)))
        .returning({ id: neonBooks.id })
    revalidatePath("/dashboard")
    revalidatePath("/dashboard/books")
    return { success: true, deleted: deleted.length }
}

export async function bulkUpdateStatus(ids: string[], readingStatus: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")
    const valid = ids.filter(isValidUUID)
    if (valid.length === 0) return { success: true, updated: 0 }
    const updated = await db
        .update(neonBooks)
        .set({ readingStatus, updatedAt: new Date() })
        .where(and(inArray(neonBooks.id, valid), eq(neonBooks.userId, user.id)))
        .returning({ id: neonBooks.id })
    revalidatePath("/dashboard")
    revalidatePath("/dashboard/books")
    return { success: true, updated: updated.length }
}

export async function bulkAddToCollection(bookIds: string[], collectionId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")
    const validBooks = bookIds.filter(isValidUUID)
    if (validBooks.length === 0 || !isValidUUID(collectionId)) {
        return { success: true, added: 0 }
    }
    const [collection] = await db
        .select({ id: collections.id })
        .from(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.userId, user.id)))
        .limit(1)
    if (!collection) throw new Error("Collection not found")

    // Only the user's own books can be added
    const owned = await db
        .select({ id: neonBooks.id })
        .from(neonBooks)
        .where(and(inArray(neonBooks.id, validBooks), eq(neonBooks.userId, user.id)))
    const entries = owned.map((b) => ({ collectionId, bookId: b.id }))
    if (entries.length > 0) {
        await db.insert(collectionBooks).values(entries).onConflictDoNothing()
    }

    revalidatePath("/dashboard")
    revalidatePath("/dashboard/books")
    revalidatePath("/dashboard/collections")
    return { success: true, added: entries.length }
}

// =====================================================
// BOOK ADD REQUESTS
// =====================================================

export async function getBookAddRequests() {
    try {
        const user = await getUser()
        if (!user) return []
        const rows = await db
            .select({
                request: bookAddRequests,
                requesterId: profiles.id,
                username: profiles.username,
                fullName: profiles.fullName,
                profilePicture: profiles.profilePicture,
            })
            .from(bookAddRequests)
            .leftJoin(profiles, eq(profiles.id, bookAddRequests.requesterId))
            .where(and(eq(bookAddRequests.ownerId, user.id), eq(bookAddRequests.status, "pending")))
            .orderBy(desc(bookAddRequests.createdAt))

        return rows.map((r) => ({
            id: r.request.id,
            requester_id: r.request.requesterId,
            owner_id: r.request.ownerId,
            book_title: r.request.bookTitle,
            book_author: r.request.bookAuthor,
            book_isbn: r.request.bookIsbn,
            book_cover_image: r.request.bookCoverImage,
            book_publisher: r.request.bookPublisher,
            book_format: r.request.bookFormat,
            requester_book_id: r.request.requesterBookId,
            owner_book_id: r.request.ownerBookId,
            status: r.request.status,
            created_at: r.request.createdAt,
            requester: {
                id: r.requesterId,
                username: r.username,
                full_name: r.fullName,
                profile_picture: r.profilePicture,
            },
        }))
    } catch (error) {
        console.error("Failed to get book add requests:", error)
        return []
    }
}

export async function respondToBookAddRequest(
    requestId: string,
    response: "approved" | "declined",
) {
    try {
        const user = await getUser()
        if (!user) throw new Error("Unauthorized")
        if (!isValidUUID(requestId)) throw new Error("Request not found")

        const [request] = await db
            .select()
            .from(bookAddRequests)
            .where(and(eq(bookAddRequests.id, requestId), eq(bookAddRequests.ownerId, user.id)))
            .limit(1)

        if (!request) throw new Error("Request not found")
        if (request.status !== "pending") throw new Error("Request already processed")

        const [ownerProfile] = await db
            .select({ username: profiles.username, fullName: profiles.fullName })
            .from(profiles)
            .where(eq(profiles.id, user.id))
            .limit(1)
        const ownerName = ownerProfile?.fullName || ownerProfile?.username || "The owner"

        if (response === "approved") {
            const [newBook] = await db
                .insert(neonBooks)
                .values({
                    userId: user.id,
                    title: request.bookTitle,
                    author: request.bookAuthor || "Unknown",
                    isbn: request.bookIsbn,
                    coverImage: request.bookCoverImage,
                    publisher: request.bookPublisher,
                    format: request.bookFormat || "paperback",
                    ownershipStatus: "owned",
                    lendingStatus: "lent_out",
                    readingStatus: "completed",
                })
                .returning({ id: neonBooks.id })

            await db
                .update(bookAddRequests)
                .set({ status: "approved", ownerBookId: newBook.id, updatedAt: new Date() })
                .where(eq(bookAddRequests.id, requestId))

            await createNotification(
                request.requesterId,
                "success",
                `${ownerName} approved your request to add "${request.bookTitle}" to their shelf!`,
                "/dashboard/books",
                { relatedUserId: user.id, category: "book_add_approved" },
            )
        } else {
            await db
                .update(bookAddRequests)
                .set({ status: "declined", updatedAt: new Date() })
                .where(eq(bookAddRequests.id, requestId))

            await createNotification(
                request.requesterId,
                "info",
                `${ownerName} declined the request to add "${request.bookTitle}" to their shelf.`,
                undefined,
                { relatedUserId: user.id, category: "book_add_declined" },
            )
        }

        revalidatePath("/dashboard")
        revalidatePath("/dashboard/books")
        return { success: true }
    } catch (error) {
        console.error("Failed to respond to book add request:", error)
        const message = error instanceof Error ? error.message : "Failed to process request"
        throw new Error(message)
    }
}

export async function toggleFavorite(bookId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")
    if (!isValidUUID(bookId)) throw new Error("Book not found")
    const [book] = await db
        .select({ isFavorite: neonBooks.isFavorite })
        .from(neonBooks)
        .where(and(eq(neonBooks.id, bookId), eq(neonBooks.userId, user.id)))
        .limit(1)
    if (!book) throw new Error("Book not found")
    const newStatus = !book.isFavorite
    await db
        .update(neonBooks)
        .set({ isFavorite: newStatus, updatedAt: new Date() })
        .where(and(eq(neonBooks.id, bookId), eq(neonBooks.userId, user.id)))
    revalidatePath("/dashboard")
    revalidatePath("/dashboard/books")
    revalidatePath(`/dashboard/books/${bookId}`)
    return { success: true, isFavorite: newStatus }
}
