"use server"

import { getUser } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { getActiveJourney, createNewJourney } from "@/app/actions/journeys"
import { db } from "@/lib/db"
import { books, readingSessions, readingJourneys, posts } from "@/lib/db/schema"
import { and, desc, eq } from "drizzle-orm"

export interface ReadingSession {
    id: string
    book_id: string
    user_id: string
    session_date: string
    start_page: number | null
    end_page: number | null
    pages_read: number
    duration_minutes: number | null
    notes: string | null
    mood: string | null
    session_rating: number | null
    created_at: string
}

export interface AddSessionData {
    session_date?: Date
    start_page?: number
    end_page?: number
    pages_read: number
    time_spent_minutes?: number
    notes?: string
    mood?: string
    session_rating?: number
}

// Add a reading session
export async function addReadingSession(bookId: string, data: AddSessionData, journeyId?: string) {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const [book] = await db
            .select()
            .from(books)
            .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
            .limit(1)
        if (!book) throw new Error("Book not found")

        // If reading hasn't started yet, start it
        if (!book.readingStartedAt) {
            await db
                .update(books)
                .set({ readingStatus: "currently_reading", readingStartedAt: new Date(), updatedAt: new Date() })
                .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
        }

        // Use provided journeyId or fall back to getting/creating active journey
        let activeJourneyId = journeyId
        if (!activeJourneyId) {
            let activeJourney = await getActiveJourney(bookId)
            if (!activeJourney) {
                const result = await createNewJourney(bookId, "public")
                if (result.success) activeJourney = await getActiveJourney(bookId)
            }
            if (!activeJourney) throw new Error("Failed to create or get active journey")
            activeJourneyId = activeJourney.id
        }

        const [session] = await db
            .insert(readingSessions)
            .values({
                bookId,
                userId: user.id,
                journeyId: activeJourneyId,
                sessionDate: data.session_date ?? new Date(),
                startPage: data.start_page ?? null,
                endPage: data.end_page ?? null,
                pagesRead: data.pages_read,
                durationMinutes: data.time_spent_minutes ?? 0,
                notes: data.notes ?? null,
            })
            .returning()

        // Create feed post (optimistic - don't fail session if this fails)
        try {
            await db.insert(posts).values({
                userId: user.id,
                bookId,
                content: data.notes || `Read ${data.pages_read} pages of ${book.title}`,
                visibility: "public",
            })
        } catch (postError) {
            console.error("Failed to create feed post for reading session:", postError)
        }

        // Update book's current page
        const newCurrentPage = data.end_page || (book.currentPage || 0) + data.pages_read
        const isFinished = !!book.pages && newCurrentPage >= book.pages

        await db
            .update(books)
            .set({
                currentPage: newCurrentPage,
                readingStatus: isFinished ? "completed" : "currently_reading",
                readingFinishedAt: isFinished ? new Date() : null,
                updatedAt: new Date(),
            })
            .where(and(eq(books.id, bookId), eq(books.userId, user.id)))

        revalidatePath(`/dashboard/books/${bookId}`)
        revalidatePath("/dashboard")
        revalidatePath("/dashboard/feed")

        return { success: true, sessionId: session.id }
    } catch (e) {
        console.error("Error in addReadingSession:", e)
        throw e
    }
}

const sessionShape = (s: any): ReadingSession => ({
    id: s.id,
    book_id: s.bookId,
    user_id: s.userId,
    session_date: s.sessionDate,
    start_page: s.startPage,
    end_page: s.endPage,
    pages_read: s.pagesRead,
    duration_minutes: s.durationMinutes,
    notes: s.notes,
    mood: null,
    session_rating: null,
    created_at: s.createdAt,
})

export async function getReadingSessions(bookId: string): Promise<ReadingSession[]> {
    const user = await getUser()
    if (!user) return []
    const rows = await db
        .select()
        .from(readingSessions)
        .where(and(eq(readingSessions.bookId, bookId), eq(readingSessions.userId, user.id)))
        .orderBy(desc(readingSessions.sessionDate))
    return rows.map(sessionShape)
}

export async function getReadingStats(bookId: string) {
    const sessions = await getReadingSessions(bookId)
    if (!sessions.length) {
        return {
            totalSessions: 0,
            totalPagesRead: 0,
            totalTimeSpent: 0,
            averagePagesPerSession: 0,
            averageTimePerSession: 0,
            longestSession: 0,
            readingDays: 0,
        }
    }
    const totalPagesRead = sessions.reduce((sum, s) => sum + (s.pages_read || 0), 0)
    const totalTimeSpent = sessions.reduce((sum, s) => sum + (s.duration_minutes || 0), 0)
    const timed = sessions.filter((s) => s.duration_minutes)
    return {
        totalSessions: sessions.length,
        totalPagesRead,
        totalTimeSpent,
        averagePagesPerSession: Math.round(totalPagesRead / sessions.length),
        averageTimePerSession: timed.length ? Math.round(totalTimeSpent / timed.length) : 0,
        longestSession: Math.max(...sessions.map((s) => s.pages_read || 0)),
        readingDays: new Set(sessions.map((s) => String(s.session_date))).size,
    }
}

export async function deleteReadingSession(sessionId: string) {
    const user = await getUser()
    if (!user) throw new Error("Not authenticated")
    const [session] = await db
        .select({ bookId: readingSessions.bookId })
        .from(readingSessions)
        .where(and(eq(readingSessions.id, sessionId), eq(readingSessions.userId, user.id)))
        .limit(1)
    if (!session) throw new Error("Session not found")
    await db
        .delete(readingSessions)
        .where(and(eq(readingSessions.id, sessionId), eq(readingSessions.userId, user.id)))
    revalidatePath(`/dashboard/books/${session.bookId}`)
    return { success: true }
}

export async function startReading(
    bookId: string,
    totalPages?: number,
    visibility: "public" | "connections" | "private" = "public",
) {
    const user = await getUser()
    if (!user) throw new Error("Not authenticated")
    const [book] = await db
        .select({ id: books.id })
        .from(books)
        .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
        .limit(1)
    if (!book) throw new Error("Book not found")
    await db
        .update(books)
        .set({
            readingStatus: "currently_reading",
            currentPage: 0,
            readingStartedAt: new Date(),
            ...(totalPages ? { pages: totalPages } : {}),
            updatedAt: new Date(),
        })
        .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
    await createNewJourney(bookId, visibility)
    revalidatePath(`/dashboard/books/${bookId}`)
    revalidatePath("/dashboard")
    return { success: true }
}

export async function updateProgress(bookId: string, currentPage: number) {
    const user = await getUser()
    if (!user) throw new Error("Not authenticated")
    const [book] = await db
        .select({ pages: books.pages })
        .from(books)
        .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
        .limit(1)
    if (!book) throw new Error("Book not found")
    const finished = !!book.pages && currentPage >= book.pages
    await db
        .update(books)
        .set({
            currentPage,
            readingStatus: finished ? "completed" : "currently_reading",
            readingFinishedAt: finished ? new Date() : null,
            updatedAt: new Date(),
        })
        .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
    revalidatePath(`/dashboard/books/${bookId}`)
    revalidatePath("/dashboard")
    return { success: true }
}

export async function updateTotalPages(bookId: string, totalPages: number) {
    const user = await getUser()
    if (!user) throw new Error("Not authenticated")
    if (!Number.isInteger(totalPages) || totalPages < 1) {
        throw new Error("Total pages must be a positive number")
    }
    const result = await db
        .update(books)
        .set({ pages: totalPages, updatedAt: new Date() })
        .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
        .returning({ id: books.id })
    if (!result.length) throw new Error("Book not found")
    revalidatePath(`/dashboard/books/${bookId}`)
    return { success: true }
}

export async function finishReading(
    bookId: string,
    rating?: number,
    review?: string,
    visibility: "public" | "connections" | "private" = "public",
) {
    const user = await getUser()
    if (!user) throw new Error("Not authenticated")
    const [book] = await db
        .select({ pages: books.pages })
        .from(books)
        .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
        .limit(1)
    if (!book) throw new Error("Book not found")
    const [journey] = await db
        .select({ id: readingJourneys.id })
        .from(readingJourneys)
        .where(
            and(
                eq(readingJourneys.bookId, bookId),
                eq(readingJourneys.userId, user.id),
                eq(readingJourneys.status, "active"),
            ),
        )
        .orderBy(desc(readingJourneys.startedAt))
        .limit(1)
    if (journey) {
        await db
            .update(readingJourneys)
            .set({
                status: "completed",
                finishedAt: new Date(),
                rating: rating ?? null,
                review: review ?? null,
                visibility,
                updatedAt: new Date(),
            })
            .where(eq(readingJourneys.id, journey.id))
    }
    await db
        .update(books)
        .set({
            readingStatus: "completed",
            currentPage: book.pages ?? undefined,
            readingFinishedAt: new Date(),
            ...(rating !== undefined ? { rating } : {}),
            ...(review !== undefined ? { review } : {}),
            updatedAt: new Date(),
        })
        .where(and(eq(books.id, bookId), eq(books.userId, user.id)))
    revalidatePath(`/dashboard/books/${bookId}`)
    revalidatePath("/dashboard")
    return { success: true }
}
