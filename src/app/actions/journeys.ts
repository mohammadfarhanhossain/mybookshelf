"use server"

import { createClient, getUser } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { books, readingJourneys, readingThoughts, readingSessions } from "@/lib/db/schema"
import { and, desc, eq, inArray } from "drizzle-orm"

// Types
export type VisibilityLevel = 'public' | 'connections' | 'private'
export type JourneyStatus = 'active' | 'completed' | 'abandoned' | 'archived'

export interface ReadingJourney {
    id: string
    book_id: string
    user_id: string
    status: JourneyStatus
    visibility: VisibilityLevel
    started_at: string
    finished_at: string | null
    rating: number | null
    review: string | null
    session_name: string | null
    abandon_reason: string | null
    is_hidden_by_owner: boolean
    created_at: string
    updated_at: string
    // Joined data
    book?: {
        title: string
        author: string
        cover_image: string | null
    }
    user?: {
        username: string
        full_name: string | null
        profile_picture: string | null
    }
    sessions_count?: number
    thoughts_count?: number
}

// Create a new reading journey (reading season)
async function createNewJourneyLegacy(
    bookId: string,
    visibility: VisibilityLevel = 'public',
    sessionName?: string
): Promise<{ success: boolean; journeyId?: string; error?: string; activeJourneyId?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        // Generate default session name if not provided
        let finalSessionName = sessionName
        if (!finalSessionName) {
            const { count } = await supabase
                .from("reading_journeys")
                .select("*", { count: "exact", head: true })
                .eq("book_id", bookId)
                .eq("user_id", user.id)

            finalSessionName = count === 0 ? "First Read" : `Re-read #${(count || 0) + 1}`
        }

        // Create new journey
        const { data: journey, error } = await supabase
            .from("reading_journeys")
            .insert({
                book_id: bookId,
                user_id: user.id,
                status: "active",
                visibility: visibility,
                session_name: finalSessionName,
            })
            .select()
            .single()

        if (error) throw new Error(error.message)

        // Post activity to feed (if visibility allows)
        if (visibility !== 'private') {
            try {
                await supabase.from('activities').insert({
                    user_id: user.id,
                    activity_type: 'book_started',
                    book_id: bookId,
                    is_public: visibility === 'public',
                    metadata: {
                        journey_id: journey.id,
                        session_name: finalSessionName
                    }
                })
            } catch (activityError) {
                // Don't fail the journey creation if activity posting fails
                console.error("Failed to create activity:", activityError)
            }
        }

        // Update book reading status
        await supabase
            .from("books")
            .update({
                reading_status: "currently_reading",
                reading_started_at: new Date().toISOString()
            })
            .eq("id", bookId)
            .eq("user_id", user.id)

        revalidatePath(`/dashboard/books/${bookId}`)
        revalidatePath("/dashboard")

        return { success: true, journeyId: journey.id }
    } catch (error) {
        console.error("Error creating journey:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to create journey" }
    }
}

// Get active journey for a book
async function getActiveJourneyLegacy(bookId: string): Promise<ReadingJourney | null> {
    try {
        const user = await getUser()
        if (!user) return null

        const supabase = await createClient()

        const { data, error } = await supabase
            .from("reading_journeys")
            .select(`
                *,
                book:books(title, author, cover_image),
                sessions_count:reading_sessions(count),
                thoughts_count:reading_thoughts(count)
            `)
            .eq("book_id", bookId)
            .eq("user_id", user.id)
            .eq("status", "active")
            .order("started_at", { ascending: false })
            .limit(1)
            .single()

        if (error) {
            console.error("Error fetching active journey:", error)
            return null
        }

        return data
    } catch (error) {
        console.error("Error in getActiveJourney:", error)
        return null
    }
}

// Get all journeys for a book (with privacy filtering)
async function getAllJourneysLegacy(
    bookId: string,
    userId?: string
): Promise<ReadingJourney[]> {
    try {
        // Create client first and use it for both auth and queries
        const supabase = await createClient()
        
        // Get authenticated user
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) {
            console.error("getAllJourneys: No authenticated user", authError?.message)
            return []
        }

        // Query journeys - RLS will filter based on auth.uid()
        let query = supabase
            .from("reading_journeys")
            .select(`
                *,
                book:books(title, author, cover_image),
                sessions_count:reading_sessions(count),
                thoughts_count:reading_thoughts(count)
            `)
            .eq("book_id", bookId)
            .order("started_at", { ascending: false })

        // Filter by specific user if provided
        if (userId) {
            query = query.eq("user_id", userId)
        }

        const { data, error } = await query

        if (error) {
            console.error("Error fetching journeys:", error.message, error.details, error.hint)
            return []
        }
        
        console.log(`getAllJourneys: Found ${data?.length || 0} journeys for book ${bookId}`)

        return data || []
    } catch (error) {
        console.error("Error in getAllJourneys:", error)
        return []
    }
}

export async function createNewJourney(bookId: string, visibility: VisibilityLevel = 'public', sessionName?: string): Promise<{ success: boolean; journeyId?: string; error?: string; activeJourneyId?: string }> {
    try { const user = await getUser(); if (!user) throw new Error('Not authenticated'); const existing = await db.select({ id: readingJourneys.id }).from(readingJourneys).where(and(eq(readingJourneys.bookId, bookId), eq(readingJourneys.userId, user.id))); const name = sessionName || (existing.length ? `Re-read #${existing.length + 1}` : 'First Read'); const [j] = await db.insert(readingJourneys).values({ bookId, userId: user.id, status: 'active', visibility, sessionName: name }).returning({ id: readingJourneys.id }); await db.update(books).set({ readingStatus: 'currently_reading', updatedAt: new Date() }).where(and(eq(books.id, bookId), eq(books.userId, user.id))); revalidatePath(`/dashboard/books/${bookId}`); return { success: true, journeyId: j.id } } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to create journey' } }
}
const journeyShape = (j: any): ReadingJourney => ({ id: j.id, book_id: j.bookId, user_id: j.userId, status: j.status, visibility: j.visibility, started_at: j.startedAt, finished_at: j.finishedAt, rating: j.rating, review: j.review, session_name: j.sessionName, abandon_reason: j.abandonReason, is_hidden_by_owner: j.isHiddenByOwner, created_at: j.createdAt, updated_at: j.updatedAt })
export async function getActiveJourney(bookId: string): Promise<ReadingJourney | null> { const user = await getUser(); if (!user) return null; const [j] = await db.select().from(readingJourneys).where(and(eq(readingJourneys.bookId, bookId), eq(readingJourneys.userId, user.id), eq(readingJourneys.status, 'active'))).orderBy(desc(readingJourneys.startedAt)).limit(1); return j ? journeyShape(j) : null }
export async function getAllJourneys(bookId: string, userId?: string): Promise<ReadingJourney[]> { const user = await getUser(); if (!user) return []; const owner = userId || user.id; const rows = await db.select().from(readingJourneys).where(and(eq(readingJourneys.bookId, bookId), eq(readingJourneys.userId, owner))).orderBy(desc(readingJourneys.startedAt)); return rows.map(journeyShape) }
export async function completeJourney(journeyId:string,rating?:number,review?:string):Promise<{success:boolean;error?:string}>{try{const u=await getUser();if(!u)throw new Error('Not authenticated');const [j]=await db.select().from(readingJourneys).where(and(eq(readingJourneys.id,journeyId),eq(readingJourneys.userId,u.id))).limit(1);if(!j)throw new Error('Journey not found');await db.update(readingJourneys).set({status:'completed',finishedAt:new Date(),rating:rating||null,review:review||null,updatedAt:new Date()}).where(eq(readingJourneys.id,journeyId));await db.update(books).set({readingStatus:'completed',updatedAt:new Date()}).where(and(eq(books.id,j.bookId),eq(books.userId,u.id)));revalidatePath(`/dashboard/books/${j.bookId}`);revalidatePath('/dashboard');return{success:true}}catch(e){return{success:false,error:e instanceof Error?e.message:'Failed to complete journey'}}}
export async function archiveJourney(journeyId:string):Promise<{success:boolean;error?:string}>{const u=await getUser();if(!u)return{success:false,error:'Not authenticated'};const [j]=await db.select().from(readingJourneys).where(and(eq(readingJourneys.id,journeyId),eq(readingJourneys.userId,u.id))).limit(1);if(!j)return{success:false,error:'Journey not found'};await db.update(readingJourneys).set({status:'archived',updatedAt:new Date()}).where(eq(readingJourneys.id,journeyId));return{success:true}}

// Get a specific journey by ID
async function getJourneyByIdLegacy(journeyId: string): Promise<ReadingJourney | null> {
    try {
        const supabase = await createClient()

        const { data, error } = await supabase
            .from("reading_journeys")
            .select(`
                *,
                book:books(title, author, cover_image),
                sessions_count:reading_sessions(count),
                thoughts_count:reading_thoughts(count)
            `)
            .eq("id", journeyId)
            .single()

        if (error) {
            console.error("Error fetching journey:", error)
            return null
        }

        return data
    } catch (error) {
        console.error("Error in getJourneyById:", error)
        return null
    }
}

// Complete a journey
async function completeJourneyLegacy(
    journeyId: string,
    rating?: number,
    review?: string
): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        // Get the journey first to check visibility
        const { data: existingJourney } = await supabase
            .from("reading_journeys")
            .select("book_id, visibility, session_name")
            .eq("id", journeyId)
            .eq("user_id", user.id)
            .single()

        if (!existingJourney) throw new Error("Journey not found")

        const { error } = await supabase
            .from("reading_journeys")
            .update({
                status: "completed",
                finished_at: new Date().toISOString(),
                rating: rating || null,
                review: review || null,
            })
            .eq("id", journeyId)
            .eq("user_id", user.id)

        if (error) throw new Error(error.message)

        // Post activity to feed (if visibility allows)
        if (existingJourney.visibility !== 'private') {
            try {
                await supabase.from('activities').insert({
                    user_id: user.id,
                    activity_type: 'book_finished',
                    book_id: existingJourney.book_id,
                    is_public: existingJourney.visibility === 'public',
                    metadata: {
                        journey_id: journeyId,
                        session_name: existingJourney.session_name,
                        rating: rating || null
                    }
                })
            } catch (activityError) {
                console.error("Failed to create activity:", activityError)
            }
        }

        // Update book reading status
        await supabase
            .from("books")
            .update({
                reading_status: "completed",
                reading_finished_at: new Date().toISOString()
            })
            .eq("id", existingJourney.book_id)
            .eq("user_id", user.id)

        revalidatePath(`/dashboard/books/${existingJourney.book_id}`)
        revalidatePath("/dashboard")

        return { success: true }
    } catch (error) {
        console.error("Error completing journey:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to complete journey" }
    }
}

// Archive a journey
async function archiveJourneyLegacy(journeyId: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        // First get journey details to check its current status
        const { data: currentJourney } = await supabase
            .from("reading_journeys")
            .select("book_id, status")
            .eq("id", journeyId)
            .eq("user_id", user.id)
            .single()

        if (!currentJourney) {
            return { success: false, error: "Journey not found" }
        }

        // Archive journey - can archive active, completed, or abandoned journeys
        const { error } = await supabase
            .from("reading_journeys")
            .update({ status: "archived" })
            .eq("id", journeyId)
            .eq("user_id", user.id)
            .in("status", ["active", "completed", "abandoned"])

        if (error) throw new Error(error.message)

        // If we archived an active journey, we may need to update the book's reading status
        // Check if there are any other active journeys for this book
        if (currentJourney.status === "active") {
            const { data: otherActiveJourneys } = await supabase
                .from("reading_journeys")
                .select("id")
                .eq("book_id", currentJourney.book_id)
                .eq("user_id", user.id)
                .eq("status", "active")
                .limit(1)

            // If no other active journeys, update book status
            if (!otherActiveJourneys || otherActiveJourneys.length === 0) {
                await supabase
                    .from("books")
                    .update({ reading_status: "to_read" })
                    .eq("id", currentJourney.book_id)
                    .eq("user_id", user.id)
            }
        }

        revalidatePath(`/dashboard/books/${currentJourney.book_id}`)
        revalidatePath("/dashboard")

        return { success: true }
    } catch (error) {
        console.error("Error archiving journey:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to archive journey" }
    }
}

// Reopen a journey (from archived/completed to active)
async function reopenJourneyLegacy(journeyId: string): Promise<{ success: boolean; error?: string; activeJourneyId?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        // First, check if there's already an active journey for this book
        const { data: journey } = await supabase
            .from("reading_journeys")
            .select("book_id")
            .eq("id", journeyId)
            .eq("user_id", user.id)
            .single()

        if (!journey) throw new Error("Journey not found")

        const { error } = await supabase
            .from("reading_journeys")
            .update({
                status: "active",
                finished_at: null // Clear finished date when reopening
            })
            .eq("id", journeyId)
            .eq("user_id", user.id)

        if (error) throw new Error(error.message)

        revalidatePath(`/dashboard/books/${journey.book_id}`)
        revalidatePath("/dashboard")

        return { success: true }
    } catch (error) {
        console.error("Error reopening journey:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to reopen journey" }
    }
}

// Delete a journey (creator only)
async function deleteJourneyLegacy(journeyId: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        // Get journey details for revalidation
        const { data: journey } = await supabase
            .from("reading_journeys")
            .select("book_id")
            .eq("id", journeyId)
            .eq("user_id", user.id)
            .single()

        const { error } = await supabase
            .from("reading_journeys")
            .delete()
            .eq("id", journeyId)
            .eq("user_id", user.id)

        if (error) throw new Error(error.message)

        if (journey) {
            revalidatePath(`/dashboard/books/${journey.book_id}`)
            revalidatePath("/dashboard")
        }

        return { success: true }
    } catch (error) {
        console.error("Error deleting journey:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to delete journey" }
    }
}

// Hide journey from owner (book owner only)
export async function hideJourneyFromOwner(
    journeyId: string,
    hide: boolean = true
): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const [journey] = await db
            .select({ bookId: readingJourneys.bookId, userId: readingJourneys.userId })
            .from(readingJourneys)
            .where(eq(readingJourneys.id, journeyId))
            .limit(1)

        if (!journey) throw new Error("Journey not found")

        const [book] = await db
            .select({ userId: books.userId })
            .from(books)
            .where(and(eq(books.id, journey.bookId), eq(books.userId, user.id)))
            .limit(1)

        if (!book) throw new Error("Only the book owner can hide journeys")

        // Don't allow hiding own journey this way
        if (journey.userId === user.id) {
            return { success: false, error: "Use delete or update visibility to manage your own journeys" }
        }

        await db
            .update(readingJourneys)
            .set({ isHiddenByOwner: hide, updatedAt: new Date() })
            .where(eq(readingJourneys.id, journeyId))

        revalidatePath(`/dashboard/books/${journey.bookId}`)
        revalidatePath("/dashboard")

        return { success: true }
    } catch (error) {
        console.error("Error hiding journey:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to hide journey" }
    }
}

// Update journey visibility
async function updateJourneyVisibilityLegacy(
    journeyId: string,
    visibility: VisibilityLevel
): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        const { data: journey, error } = await supabase
            .from("reading_journeys")
            .update({ visibility })
            .eq("id", journeyId)
            .eq("user_id", user.id)
            .select("book_id")
            .single()

        if (error) throw new Error(error.message)

        if (journey) {
            revalidatePath(`/dashboard/books/${journey.book_id}`)
            revalidatePath("/dashboard")
        }

        return { success: true }
    } catch (error) {
        console.error("Error updating journey visibility:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to update visibility" }
    }
}

export async function getJourneyById(journeyId: string): Promise<ReadingJourney | null> {
    const user = await getUser()
    if (!user) return null
    const [journey] = await db.select().from(readingJourneys).where(and(eq(readingJourneys.id, journeyId), eq(readingJourneys.userId, user.id))).limit(1)
    return journey ? journeyShape(journey) : null
}

export async function reopenJourney(journeyId: string): Promise<{ success: boolean; error?: string; activeJourneyId?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error('Not authenticated')
        const [journey] = await db.select().from(readingJourneys).where(and(eq(readingJourneys.id, journeyId), eq(readingJourneys.userId, user.id))).limit(1)
        if (!journey) throw new Error('Journey not found')
        await db.update(readingJourneys).set({ status: 'active', finishedAt: null, abandonReason: null, updatedAt: new Date() }).where(eq(readingJourneys.id, journeyId))
        await db.update(books).set({ readingStatus: 'currently_reading', updatedAt: new Date() }).where(and(eq(books.id, journey.bookId), eq(books.userId, user.id)))
        revalidatePath(`/dashboard/books/${journey.bookId}`); revalidatePath('/dashboard')
        return { success: true, activeJourneyId: journeyId }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to reopen journey' } }
}

export async function deleteJourney(journeyId: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser(); if (!user) throw new Error('Not authenticated')
        const [journey] = await db.select({ bookId: readingJourneys.bookId }).from(readingJourneys).where(and(eq(readingJourneys.id, journeyId), eq(readingJourneys.userId, user.id))).limit(1)
        if (!journey) throw new Error('Journey not found')
        await db.delete(readingJourneys).where(and(eq(readingJourneys.id, journeyId), eq(readingJourneys.userId, user.id)))
        revalidatePath(`/dashboard/books/${journey.bookId}`); revalidatePath('/dashboard')
        return { success: true }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to delete journey' } }
}

export async function updateJourneyVisibility(journeyId: string, visibility: VisibilityLevel): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser(); if (!user) throw new Error('Not authenticated')
        const [journey] = await db.select({ bookId: readingJourneys.bookId }).from(readingJourneys).where(and(eq(readingJourneys.id, journeyId), eq(readingJourneys.userId, user.id))).limit(1)
        if (!journey) throw new Error('Journey not found')
        await db.update(readingJourneys).set({ visibility, updatedAt: new Date() }).where(eq(readingJourneys.id, journeyId))
        revalidatePath(`/dashboard/books/${journey.bookId}`); revalidatePath('/dashboard')
        return { success: true }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to update visibility' } }
}

export async function updateJourneyName(journeyId: string, name: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser(); if (!user) throw new Error('Not authenticated')
        const [journey] = await db.select({ bookId: readingJourneys.bookId }).from(readingJourneys).where(and(eq(readingJourneys.id, journeyId), eq(readingJourneys.userId, user.id))).limit(1)
        if (!journey) throw new Error('Journey not found')
        await db.update(readingJourneys).set({ sessionName: name.trim() || null, updatedAt: new Date() }).where(eq(readingJourneys.id, journeyId))
        revalidatePath(`/dashboard/books/${journey.bookId}`); revalidatePath('/dashboard')
        return { success: true }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to update name' } }
}

export async function abandonJourney(journeyId: string, reason?: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser(); if (!user) throw new Error('Not authenticated')
        const [journey] = await db.select().from(readingJourneys).where(and(eq(readingJourneys.id, journeyId), eq(readingJourneys.userId, user.id), eq(readingJourneys.status, 'active'))).limit(1)
        if (!journey) throw new Error('Active journey not found')
        await db.update(readingJourneys).set({ status: 'abandoned', finishedAt: new Date(), abandonReason: reason || null, updatedAt: new Date() }).where(eq(readingJourneys.id, journeyId))
        revalidatePath(`/dashboard/books/${journey.bookId}`); revalidatePath('/dashboard')
        return { success: true }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to abandon journey' } }
}

// Get journey statistics
export async function getJourneyStats(journeyId: string) {
    try {
        const sessions = await db
            .select()
            .from(readingSessions)
            .where(eq(readingSessions.journeyId, journeyId))

        const thoughts = await db
            .select({ id: readingThoughts.id })
            .from(readingThoughts)
            .where(eq(readingThoughts.journeyId, journeyId))

        const totalPagesRead = sessions.reduce((sum, s) => sum + (s.pagesRead || 0), 0)
        const totalTimeSpent = sessions.reduce((sum, s) => sum + (s.durationMinutes || 0), 0)
        const sessionsWithTime = sessions.filter((s) => s.durationMinutes)

        return {
            totalSessions: sessions.length,
            totalPagesRead,
            totalTimeSpent,
            totalThoughts: thoughts.length,
            averagePagesPerSession: sessions.length ? Math.round(totalPagesRead / sessions.length) : 0,
            averageTimePerSession: sessionsWithTime.length
                ? Math.round(totalTimeSpent / sessionsWithTime.length)
                : 0,
        }
    } catch (error) {
        console.error("Error getting journey stats:", error)
        return null
    }
}

const thoughtShape = (t: any) => ({
    id: t.id,
    book_id: t.bookId,
    user_id: t.userId,
    journey_id: t.journeyId,
    page_number: t.pageNumber,
    thought: t.thought,
    content: t.thought,
    note_type: t.noteType,
    is_starred: t.isStarred,
    is_spoiler: t.isSpoiler,
    created_at: t.createdAt,
})

const journeySessionShape = (s: any) => ({
    id: s.id,
    book_id: s.bookId,
    user_id: s.userId,
    journey_id: s.journeyId,
    start_page: s.startPage,
    end_page: s.endPage,
    pages_read: s.pagesRead,
    duration_minutes: s.durationMinutes,
    notes: s.notes,
    session_date: s.sessionDate,
    created_at: s.createdAt,
})

// Thoughts attached to one journey (quick notes + detailed thoughts)
export async function getJourneyThoughts(journeyId: string) {
    try {
        const user = await getUser()
        if (!user) return []
        const [journey] = await db
            .select({ userId: readingJourneys.userId, visibility: readingJourneys.visibility })
            .from(readingJourneys)
            .where(eq(readingJourneys.id, journeyId))
            .limit(1)
        if (!journey) return []
        if (journey.userId !== user.id && journey.visibility === "private") return []

        const rows = await db
            .select()
            .from(readingThoughts)
            .where(eq(readingThoughts.journeyId, journeyId))
            .orderBy(desc(readingThoughts.createdAt))
        return rows.map(thoughtShape)
    } catch (error) {
        console.error("Error getting journey thoughts:", error)
        return []
    }
}

// Reading sessions attached to one journey
export async function getJourneySessions(journeyId: string) {
    try {
        const user = await getUser()
        if (!user) return []
        const [journey] = await db
            .select({ userId: readingJourneys.userId, visibility: readingJourneys.visibility })
            .from(readingJourneys)
            .where(eq(readingJourneys.id, journeyId))
            .limit(1)
        if (!journey) return []
        if (journey.userId !== user.id && journey.visibility === "private") return []

        const rows = await db
            .select()
            .from(readingSessions)
            .where(eq(readingSessions.journeyId, journeyId))
            .orderBy(desc(readingSessions.sessionDate))
        return rows.map(journeySessionShape)
    } catch (error) {
        console.error("Error getting journey sessions:", error)
        return []
    }
}

// Highest end page reached per journey, used for timeline progress bars
export async function getJourneyMaxPages(journeyIds: string[]): Promise<Record<string, number>> {
    const ids = journeyIds.filter(Boolean)
    if (ids.length === 0) return {}
    const rows = await db
        .select({ journeyId: readingSessions.journeyId, endPage: readingSessions.endPage })
        .from(readingSessions)
        .where(inArray(readingSessions.journeyId, ids))
    const maxPages: Record<string, number> = {}
    for (const r of rows) {
        if (r.journeyId && (r.endPage || 0) > (maxPages[r.journeyId] || 0)) {
            maxPages[r.journeyId] = r.endPage || 0
        }
    }
    return maxPages
}

// Update journey session name
async function updateJourneyNameLegacy(
    journeyId: string,
    name: string
): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        const { data: journey, error } = await supabase
            .from("reading_journeys")
            .update({ session_name: name })
            .eq("id", journeyId)
            .eq("user_id", user.id)
            .select("book_id")
            .single()

        if (error) throw new Error(error.message)

        if (journey) {
            revalidatePath(`/dashboard/books/${journey.book_id}`)
            revalidatePath("/dashboard")
        }

        return { success: true }
    } catch (error) {
        console.error("Error updating journey name:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to update name" }
    }
}

// Abandon a journey with optional reason
async function abandonJourneyLegacy(
    journeyId: string,
    reason?: string
): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        const { data: journey, error } = await supabase
            .from("reading_journeys")
            .update({
                status: "abandoned",
                finished_at: new Date().toISOString(),
                abandon_reason: reason || null,
            })
            .eq("id", journeyId)
            .eq("user_id", user.id)
            .eq("status", "active")
            .select("book_id")
            .single()

        if (error) throw new Error(error.message)

        if (journey) {
            revalidatePath(`/dashboard/books/${journey.book_id}`)
            revalidatePath("/dashboard")
        }

        return { success: true }
    } catch (error) {
        console.error("Error abandoning journey:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to abandon journey" }
    }
}

// Quick Notes Actions

interface AddQuickNoteParams {
    journeyId: string
    bookId: string
    content: string
    pageNumber?: number | null
}

// Add a quick note (stored as reading_thought with note_type = 'quick_note')
async function addQuickNoteLegacy(params: AddQuickNoteParams): Promise<{ success: boolean; noteId?: string; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        // Validate content length
        if (params.content.length > 280) {
            return { success: false, error: "Quick notes must be 280 characters or less" }
        }

        const { data: note, error } = await supabase
            .from("reading_thoughts")
            .insert({
                journey_id: params.journeyId,
                book_id: params.bookId,
                user_id: user.id,
                content: params.content,
                page_number: params.pageNumber || null,
                note_type: 'quick_note',
                is_starred: false,
            })
            .select()
            .single()

        if (error) throw new Error(error.message)

        revalidatePath(`/dashboard/books/${params.bookId}`)

        return { success: true, noteId: note.id }
    } catch (error) {
        console.error("Error adding quick note:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to add note" }
    }
}

// Delete a quick note
async function deleteQuickNoteLegacy(noteId: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        const { data: note, error } = await supabase
            .from("reading_thoughts")
            .delete()
            .eq("id", noteId)
            .eq("user_id", user.id)
            .select("book_id")
            .single()

        if (error) throw new Error(error.message)

        if (note) {
            revalidatePath(`/dashboard/books/${note.book_id}`)
        }

        return { success: true }
    } catch (error) {
        console.error("Error deleting quick note:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to delete note" }
    }
}

// Toggle starred status on a note
async function toggleNoteStarredLegacy(noteId: string, isStarred: boolean): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        const { data: note, error } = await supabase
            .from("reading_thoughts")
            .update({ is_starred: isStarred })
            .eq("id", noteId)
            .eq("user_id", user.id)
            .select("book_id")
            .single()

        if (error) throw new Error(error.message)

        if (note) {
            revalidatePath(`/dashboard/books/${note.book_id}`)
        }

        return { success: true }
    } catch (error) {
        console.error("Error toggling note starred:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to update note" }
    }
}

// Convert a quick note to a detailed thought
async function convertNoteToThoughtLegacy(noteId: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser()
        if (!user) throw new Error("Not authenticated")

        const supabase = await createClient()

        const { data: note, error } = await supabase
            .from("reading_thoughts")
            .update({
                note_type: 'detailed_thought',
                is_starred: false // Reset starred when converting
            })
            .eq("id", noteId)
            .eq("user_id", user.id)
            .eq("note_type", "quick_note")
            .select("book_id")
            .single()

        if (error) throw new Error(error.message)

        if (note) {
            revalidatePath(`/dashboard/books/${note.book_id}`)
        }

        return { success: true }
    } catch (error) {
        console.error("Error converting note to thought:", error)
        return { success: false, error: error instanceof Error ? error.message : "Failed to convert note" }
    }
}

export async function addQuickNote(params: AddQuickNoteParams): Promise<{ success: boolean; noteId?: string; error?: string }> {
    try {
        const user = await getUser(); if (!user) throw new Error('Not authenticated')
        if (!params.content.trim() || params.content.length > 280) return { success: false, error: 'Quick notes must be 1–280 characters' }
        const [note] = await db.insert(readingThoughts).values({ journeyId: params.journeyId, bookId: params.bookId, userId: user.id, thought: params.content.trim(), pageNumber: params.pageNumber ?? null, noteType: 'quick_note', isStarred: false }).returning({ id: readingThoughts.id })
        revalidatePath(`/dashboard/books/${params.bookId}`)
        return { success: true, noteId: note.id }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to add note' } }
}

export async function deleteQuickNote(noteId: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser(); if (!user) throw new Error('Not authenticated')
        const [note] = await db.select({ bookId: readingThoughts.bookId }).from(readingThoughts).where(and(eq(readingThoughts.id, noteId), eq(readingThoughts.userId, user.id))).limit(1)
        if (!note) throw new Error('Note not found')
        await db.delete(readingThoughts).where(and(eq(readingThoughts.id, noteId), eq(readingThoughts.userId, user.id)))
        revalidatePath(`/dashboard/books/${note.bookId}`); return { success: true }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to delete note' } }
}

export async function toggleNoteStarred(noteId: string, isStarred: boolean): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser(); if (!user) throw new Error('Not authenticated')
        const [note] = await db.select({ bookId: readingThoughts.bookId }).from(readingThoughts).where(and(eq(readingThoughts.id, noteId), eq(readingThoughts.userId, user.id))).limit(1)
        if (!note) throw new Error('Note not found')
        await db.update(readingThoughts).set({ isStarred }).where(and(eq(readingThoughts.id, noteId), eq(readingThoughts.userId, user.id)))
        revalidatePath(`/dashboard/books/${note.bookId}`); return { success: true }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to update note' } }
}

export async function convertNoteToThought(noteId: string): Promise<{ success: boolean; error?: string }> {
    try {
        const user = await getUser(); if (!user) throw new Error('Not authenticated')
        const [note] = await db.select({ bookId: readingThoughts.bookId }).from(readingThoughts).where(and(eq(readingThoughts.id, noteId), eq(readingThoughts.userId, user.id), eq(readingThoughts.noteType, 'quick_note'))).limit(1)
        if (!note) throw new Error('Quick note not found')
        await db.update(readingThoughts).set({ noteType: 'detailed_thought', isStarred: false }).where(and(eq(readingThoughts.id, noteId), eq(readingThoughts.userId, user.id)))
        revalidatePath(`/dashboard/books/${note.bookId}`); return { success: true }
    } catch (e) { return { success: false, error: e instanceof Error ? e.message : 'Failed to convert note' } }
}
