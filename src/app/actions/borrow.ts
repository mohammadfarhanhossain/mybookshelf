"use server"
import { revalidatePath } from "next/cache"
import { and, desc, eq, inArray, ne, or } from "drizzle-orm"
import { db } from "@/lib/db"
import { books, borrowRequests, lendings, profiles, transactionReviews } from "@/lib/db/schema"
import { getUser } from "@/lib/supabase/server"
import { createNotification } from "@/app/actions/notifications"

const book = async (id: string) => {
    const [b] = await db
        .select({
            id: books.id,
            title: books.title,
            author: books.author,
            cover_image: books.coverImage,
            lending_status: books.lendingStatus,
            ownership_status: books.ownershipStatus,
            userId: books.userId,
        })
        .from(books)
        .where(eq(books.id, id))
        .limit(1)
    return b
}

const profileBrief = async (id: string) => {
    const [p] = await db
        .select({
            id: profiles.id,
            username: profiles.username,
            full_name: profiles.fullName,
            profile_picture: profiles.profilePicture,
            whatsapp_number: profiles.whatsappNumber,
            facebook_url: profiles.facebookUrl,
        })
        .from(profiles)
        .where(eq(profiles.id, id))
        .limit(1)
    return p ?? null
}

function revalidateBorrowPaths(bookId?: string, requestId?: string) {
    revalidatePath("/dashboard/lending")
    if (requestId) revalidatePath(`/dashboard/lending/requests/${requestId}`)
    if (bookId) revalidatePath(`/dashboard/books/${bookId}`)
}

export async function createBorrowRequest(d: {
    bookId: string
    ownerId: string
    proposedDuration: number
    exchangeMethod: "meetup" | "mail" | "drop_off"
    meetupLocation?: string
    message?: string
    urgency?: "casual" | "soon" | "urgent"
}) {
    const u = await getUser()
    if (!u) throw new Error("Unauthorized")
    if (u.id === d.ownerId) throw new Error("Cannot borrow your own book")
    const b = await book(d.bookId)
    if (!b || b.userId !== d.ownerId) throw new Error("Book not found")
    if (b.ownership_status !== "owned") throw new Error("This book is not available for lending")
    if (b.lending_status && b.lending_status !== "available") throw new Error("Book is not available for lending")
    if (!Number.isFinite(d.proposedDuration) || d.proposedDuration < 1 || d.proposedDuration > 180) {
        throw new Error("Choose a borrow duration between 1 and 180 days")
    }

    const old = await db
        .select({ id: borrowRequests.id })
        .from(borrowRequests)
        .where(
            and(
                eq(borrowRequests.bookId, d.bookId),
                eq(borrowRequests.borrowerId, u.id),
                or(
                    eq(borrowRequests.status, "pending"),
                    eq(borrowRequests.status, "counter_offered"),
                    eq(borrowRequests.status, "accepted"),
                    eq(borrowRequests.status, "active"),
                ),
            ),
        )
        .limit(1)
    if (old.length) throw new Error("You already have a pending request for this book")

    const [r] = await db
        .insert(borrowRequests)
        .values({
            bookId: d.bookId,
            ownerId: d.ownerId,
            borrowerId: u.id,
            proposedDuration: d.proposedDuration,
            exchangeMethod: d.exchangeMethod,
            meetupLocation: d.meetupLocation || null,
            borrowerMessage: d.message || null,
            urgency: d.urgency || "casual",
        })
        .returning({ id: borrowRequests.id })

    await createNotification(
        d.ownerId,
        "info",
        `New borrow request for "${b.title}"`,
        `/dashboard/lending/requests/${r.id}`,
        { category: "borrow_request", relatedUserId: u.id },
    )
    revalidateBorrowPaths(d.bookId, r.id)
    return { success: true, requestId: r.id }
}

export async function respondToBorrowRequest(
    id: string,
    action: "accept" | "decline" | "counter",
    d?: { counterDuration?: number; counterMessage?: string; pickupDate?: string },
) {
    const u = await getUser()
    if (!u) throw new Error("Unauthorized")
    const [r] = await db
        .select()
        .from(borrowRequests)
        .where(and(eq(borrowRequests.id, id), eq(borrowRequests.ownerId, u.id)))
        .limit(1)
    if (!r) throw new Error("Request not found")
    if (r.status !== "pending") throw new Error("This request has already been answered")

    const b = await book(r.bookId)
    if (action === "accept") {
        const due = new Date()
        due.setDate(due.getDate() + r.proposedDuration)
        await db
            .update(borrowRequests)
            .set({ status: "accepted", dueDate: due, respondedAt: new Date() })
            .where(eq(borrowRequests.id, id))
        await db.update(books).set({ lendingStatus: "reserved", updatedAt: new Date() }).where(eq(books.id, r.bookId))
        await createNotification(
            r.borrowerId,
            "success",
            `Your borrow request for "${b?.title ?? "a book"}" was accepted`,
            `/dashboard/lending/requests/${id}`,
            { category: "borrow_accepted", relatedUserId: u.id },
        )
    } else if (action === "decline") {
        await db.update(borrowRequests).set({ status: "declined", respondedAt: new Date() }).where(eq(borrowRequests.id, id))
        await createNotification(
            r.borrowerId,
            "warning",
            `Your borrow request for "${b?.title ?? "a book"}" was declined`,
            `/dashboard/lending/requests/${id}`,
            { category: "borrow_declined", relatedUserId: u.id },
        )
    } else {
        const counterDuration = d?.counterDuration && d.counterDuration > 0 ? Math.min(180, Math.round(d.counterDuration)) : r.proposedDuration
        await db
            .update(borrowRequests)
            .set({
                status: "counter_offered",
                counterDuration,
                counterMessage: d?.counterMessage?.trim() || null,
                respondedAt: new Date(),
            })
            .where(eq(borrowRequests.id, id))
        await createNotification(
            r.borrowerId,
            "info",
            `A counter offer (${counterDuration} days) was sent for "${b?.title ?? "a book"}"`,
            `/dashboard/lending/requests/${id}`,
            { category: "borrow_counter", relatedUserId: u.id },
        )
    }
    revalidateBorrowPaths(r.bookId, id)
    return { success: true }
}

export async function acceptCounterOffer(id: string) {
    const u = await getUser()
    if (!u) throw new Error("Unauthorized")
    const [r] = await db
        .select()
        .from(borrowRequests)
        .where(
            and(
                eq(borrowRequests.id, id),
                eq(borrowRequests.borrowerId, u.id),
                eq(borrowRequests.status, "counter_offered"),
            ),
        )
        .limit(1)
    if (!r) throw new Error("Request not found")
    const due = new Date()
    due.setDate(due.getDate() + (r.counterDuration || r.proposedDuration))
    await db.update(borrowRequests).set({ status: "accepted", dueDate: due }).where(eq(borrowRequests.id, id))
    await db.update(books).set({ lendingStatus: "reserved", updatedAt: new Date() }).where(eq(books.id, r.bookId))
    const b = await book(r.bookId)
    await createNotification(
        r.ownerId,
        "success",
        `The borrower accepted your counter offer for "${b?.title ?? "a book"}"`,
        `/dashboard/lending/requests/${id}`,
        { category: "borrow_accepted", relatedUserId: u.id },
    )
    revalidateBorrowPaths(r.bookId, id)
    return { success: true }
}

export async function confirmPickup(id: string, _photos?: string[]) {
    const u = await getUser()
    if (!u) throw new Error("Unauthorized")
    const [r] = await db
        .select()
        .from(borrowRequests)
        .where(and(eq(borrowRequests.id, id), eq(borrowRequests.ownerId, u.id), eq(borrowRequests.status, "accepted")))
        .limit(1)
    if (!r) throw new Error("Request not found")
    await db.update(borrowRequests).set({ status: "active" }).where(eq(borrowRequests.id, id))
    await db.update(books).set({ lendingStatus: "lent_out", updatedAt: new Date() }).where(eq(books.id, r.bookId))
    const b = await book(r.bookId)
    await createNotification(
        r.borrowerId,
        "info",
        `Pickup confirmed for "${b?.title ?? "a book"}" — enjoy reading!`,
        `/dashboard/lending/requests/${id}`,
        { category: "borrow_pickup", relatedUserId: u.id },
    )
    revalidateBorrowPaths(r.bookId, id)
    return { success: true }
}

export async function initiateReturn(id: string, _photos?: string[], _notes?: string) {
    const u = await getUser()
    if (!u) throw new Error("Unauthorized")
    const [r] = await db
        .select()
        .from(borrowRequests)
        .where(and(eq(borrowRequests.id, id), eq(borrowRequests.borrowerId, u.id), eq(borrowRequests.status, "active")))
        .limit(1)
    if (!r) throw new Error("Request not found")
    await db.update(borrowRequests).set({ status: "return_pending" }).where(eq(borrowRequests.id, id))
    const b = await book(r.bookId)
    await createNotification(
        r.ownerId,
        "info",
        `Borrower is ready to return "${b?.title ?? "your book"}"`,
        `/dashboard/lending/requests/${id}`,
        { category: "borrow_return", relatedUserId: u.id },
    )
    revalidateBorrowPaths(r.bookId, id)
    return { success: true }
}

export async function confirmReturn(id: string, ok: boolean) {
    const u = await getUser()
    if (!u) throw new Error("Unauthorized")
    const [r] = await db
        .select()
        .from(borrowRequests)
        .where(and(eq(borrowRequests.id, id), eq(borrowRequests.ownerId, u.id), eq(borrowRequests.status, "return_pending")))
        .limit(1)
    if (!r) throw new Error("Request not found")
    await db
        .update(borrowRequests)
        .set({ status: ok ? "completed" : "disputed", respondedAt: new Date() })
        .where(eq(borrowRequests.id, id))
    await db.update(books).set({ lendingStatus: "available", updatedAt: new Date() }).where(eq(books.id, r.bookId))
    const b = await book(r.bookId)
    await createNotification(
        r.borrowerId,
        ok ? "success" : "warning",
        ok
            ? `Return confirmed for "${b?.title ?? "the book"}" — thanks!`
            : `A return issue was reported for "${b?.title ?? "the book"}"`,
        `/dashboard/lending/requests/${id}`,
        { category: "borrow_return", relatedUserId: u.id },
    )
    revalidateBorrowPaths(r.bookId, id)
    return { success: true }
}

export async function cancelBorrowRequest(id: string) {
    const u = await getUser()
    if (!u) throw new Error("Unauthorized")
    const [r] = await db
        .select()
        .from(borrowRequests)
        .where(and(eq(borrowRequests.id, id), eq(borrowRequests.borrowerId, u.id)))
        .limit(1)
    if (!r) throw new Error("Request not found")
    if (!["pending", "counter_offered", "accepted"].includes(r.status)) {
        throw new Error("This request can no longer be cancelled")
    }
    await db.update(borrowRequests).set({ status: "cancelled" }).where(eq(borrowRequests.id, id))
    if (r.status === "accepted") {
        await db.update(books).set({ lendingStatus: "available", updatedAt: new Date() }).where(eq(books.id, r.bookId))
    }
    const b = await book(r.bookId)
    await createNotification(
        r.ownerId,
        "info",
        `A borrow request for "${b?.title ?? "your book"}" was cancelled`,
        `/dashboard/lending/requests/${id}`,
        { category: "borrow_cancelled", relatedUserId: u.id },
    )
    revalidateBorrowPaths(r.bookId, id)
    return { success: true }
}

async function enrichRequest(r: typeof borrowRequests.$inferSelect, viewerId: string) {
    const [b, owner, borrower] = await Promise.all([book(r.bookId), profileBrief(r.ownerId), profileBrief(r.borrowerId)])
    return {
        ...r,
        book: b ?? null,
        owner,
        borrower,
        counterpart: r.ownerId === viewerId ? borrower : owner,
        role: (r.ownerId === viewerId ? "owner" : "borrower") as "owner" | "borrower",
    }
}

export type BorrowRequestRow = Awaited<ReturnType<typeof getMyBorrowRequests>>[number]

export async function getMyBorrowRequests(type: "incoming" | "outgoing" | "active" | "history") {
    const u = await getUser()
    if (!u) return []
    const where =
        type === "incoming"
            ? and(eq(borrowRequests.ownerId, u.id), or(eq(borrowRequests.status, "pending"), eq(borrowRequests.status, "counter_offered")))
            : type === "outgoing"
              ? and(
                    eq(borrowRequests.borrowerId, u.id),
                    or(
                        eq(borrowRequests.status, "pending"),
                        eq(borrowRequests.status, "counter_offered"),
                        eq(borrowRequests.status, "accepted"),
                    ),
                )
              : type === "active"
                ? and(
                      or(eq(borrowRequests.ownerId, u.id), eq(borrowRequests.borrowerId, u.id)),
                      or(eq(borrowRequests.status, "active"), eq(borrowRequests.status, "return_pending")),
                  )
                : and(
                      or(eq(borrowRequests.ownerId, u.id), eq(borrowRequests.borrowerId, u.id)),
                      inArray(borrowRequests.status, ["completed", "disputed", "declined", "cancelled"]),
                  )
    const rows = await db.select().from(borrowRequests).where(where).orderBy(desc(borrowRequests.createdAt)).limit(50)
    return Promise.all(rows.map((r) => enrichRequest(r, u.id)))
}

export async function getBorrowRequestDetails(id: string) {
    const u = await getUser()
    if (!u) return null
    const [r] = await db
        .select()
        .from(borrowRequests)
        .where(and(eq(borrowRequests.id, id), or(eq(borrowRequests.ownerId, u.id), eq(borrowRequests.borrowerId, u.id))))
        .limit(1)
    if (!r) return null
    return enrichRequest(r, u.id)
}

/** Manual "lend to someone" records created from a book's Lend Book modal. */
export async function getLendings() {
    const u = await getUser()
    if (!u) return []
    const rows = await db
        .select({
            id: lendings.id,
            bookId: lendings.bookId,
            borrowerName: lendings.borrowerName,
            borrowerEmail: lendings.borrowerEmail,
            dueDate: lendings.dueDate,
            notes: lendings.notes,
            status: lendings.status,
            lentAt: lendings.lentAt,
            returnDate: lendings.returnDate,
            bookTitle: books.title,
            bookAuthor: books.author,
            bookCover: books.coverImage,
        })
        .from(lendings)
        .leftJoin(books, eq(books.id, lendings.bookId))
        .where(eq(lendings.ownerId, u.id))
        .orderBy(desc(lendings.lentAt))
        .limit(50)
    return rows
}

/** Books other readers have marked as available to lend. */
export async function getBorrowableBooks(limit = 24) {
    const u = await getUser()
    if (!u) return []
    const rows = await db
        .select({
            id: books.id,
            title: books.title,
            author: books.author,
            coverImage: books.coverImage,
            genre: books.genre,
            ownerId: books.userId,
            ownerName: profiles.fullName,
            ownerUsername: profiles.username,
            ownerLocation: profiles.location,
        })
        .from(books)
        .innerJoin(profiles, eq(profiles.id, books.userId))
        .where(
            and(
                ne(books.userId, u.id),
                eq(books.ownershipStatus, "owned"),
                eq(books.lendingStatus, "available"),
            ),
        )
        .orderBy(desc(books.createdAt))
        .limit(limit)
    return rows
}

export async function submitTransactionReview(d: {
    requestId: string
    revieweeId: string
    role: "owner" | "borrower"
    overallRating: number
    communicationRating?: number
    timelinessRating?: number
    bookConditionRating?: number
    reviewText?: string
}) {
    const u = await getUser()
    if (!u) throw new Error("Unauthorized")
    const [r] = await db
        .select()
        .from(borrowRequests)
        .where(
            and(
                eq(borrowRequests.id, d.requestId),
                eq(borrowRequests.status, "completed"),
                or(eq(borrowRequests.ownerId, u.id), eq(borrowRequests.borrowerId, u.id)),
            ),
        )
        .limit(1)
    if (!r) throw new Error("Request not found or not completed")
    await db.insert(transactionReviews).values({
        borrowRequestId: d.requestId,
        reviewerId: u.id,
        revieweeId: d.revieweeId,
        reviewerRole: d.role,
        overallRating: d.overallRating,
        reviewText: d.reviewText,
    })
    return { success: true }
}

export async function getUserTransactionReviews(userId: string) {
    return db
        .select()
        .from(transactionReviews)
        .where(eq(transactionReviews.revieweeId, userId))
        .orderBy(desc(transactionReviews.createdAt))
        .limit(20)
}
