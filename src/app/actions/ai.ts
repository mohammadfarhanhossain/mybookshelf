"use server"

import { getUser } from "@/lib/supabase/server"
import { checkAiRateLimit, getCachedInsight, saveInsightAndUsage, getAnthropicClient } from "@/lib/ai"
import { isValidUUID } from "@/lib/utils"
import { db } from "@/lib/db"
import { books, readingJourneys, readingSessions, readingThoughts } from "@/lib/db/schema"
import { and, desc, eq, or, gte } from "drizzle-orm"

export interface JourneyInsight {
    summary: string
    themes: string[]
    quotes: string[]
    takeaways: string[]
    readingPaceAnalysis?: string
}

export interface AiBookRecommendation {
    title: string
    author: string
    genre?: string
    reason: string
}

export interface ShelfRecommendationsData {
    recommendations: AiBookRecommendation[]
    basedOn: string[]
}

export interface AiActionResult<T> {
    success: boolean
    data?: T
    error?: string
    fromCache?: boolean
    rateLimitRemaining?: number
}

/**
 * P3-2: Generates or fetches cached AI Reading Insights for a journey.
 */
export async function getJourneyInsights(
    journeyId: string,
    forceRefresh = false
): Promise<AiActionResult<JourneyInsight>> {
    try {
        const user = await getUser()
        if (!user) {
            return { success: false, error: "You must be signed in to view AI insights." }
        }

        if (!isValidUUID(journeyId)) {
            return { success: false, error: "Invalid journey ID format." }
        }

        // 1. Check cache first unless force refresh requested
        if (!forceRefresh) {
            const cached = await getCachedInsight<JourneyInsight>(
                user.id,
                "journey_summary",
                journeyId
            )
            if (cached) {
                return { success: true, data: cached, fromCache: true }
            }
        }

        // 2. Check daily rate limit (limit 15 per day)
        const rateCheck = await checkAiRateLimit(user.id, "journey_insights", 15)
        if (!rateCheck.allowed) {
            return {
                success: false,
                error: "You have reached your daily limit of 15 AI insights. Please try again tomorrow!",
                rateLimitRemaining: 0,
            }
        }

        // 3. Fetch journey data: book details, sessions, thoughts
        const [journey] = await db.select().from(readingJourneys).where(and(eq(readingJourneys.id, journeyId), eq(readingJourneys.userId, user.id))).limit(1)
        if (!journey) {
            return { success: false, error: "Reading journey not found." }
        }
        const [book] = await db.select({ title: books.title, author: books.author, genre: books.genre }).from(books).where(eq(books.id, journey.bookId)).limit(1)

        // Fetch reading sessions
        const sessions = await db.select({ start_page: readingSessions.startPage, end_page: readingSessions.endPage, pages_read: readingSessions.pagesRead, duration_minutes: readingSessions.durationMinutes, notes: readingSessions.notes, created_at: readingSessions.createdAt }).from(readingSessions).where(eq(readingSessions.journeyId, journeyId)).orderBy(readingSessions.createdAt).limit(100)

        // Fetch reading thoughts
        const thoughts = await db.select({ thought: readingThoughts.thought, page_number: readingThoughts.pageNumber, note_type: readingThoughts.noteType, is_starred: readingThoughts.isStarred, created_at: readingThoughts.createdAt }).from(readingThoughts).where(eq(readingThoughts.journeyId, journeyId)).orderBy(readingThoughts.createdAt).limit(100)
        const bookTitle = book?.title || "Unknown Book"
        const bookAuthor = book?.author || "Unknown Author"

        // Build prompt context
        const notesCount = (thoughts?.length || 0) + (sessions?.filter(s => s.notes)?.length || 0)
        if (notesCount === 0 && !journey.review) {
            return {
                success: false,
                error: "Log at least one reading session note, thought, or review on this journey to generate AI insights.",
            }
        }

        const thoughtsSummary = (thoughts || [])
            .map(t => `[Page ${t.page_number || 'N/A'}${t.is_starred ? ' *STARRED*' : ''}] (${t.note_type || 'thought'}): ${t.thought}`)
            .join("\n")

        const sessionsSummary = (sessions || [])
            .filter(s => s.notes || s.pages_read)
            .map(s => `[Session]: Read ${s.pages_read || 0} pages in ${s.duration_minutes || 0} mins.${s.notes ? ` Notes: ${s.notes}` : ''}`)
            .join("\n")

        const prompt = `Book: "${bookTitle}" by ${bookAuthor}
Status: ${journey.status} (Rating: ${journey.rating || "Unrated"}/5)
User Review: ${journey.review || "None yet"}

Reading Sessions:
${sessionsSummary || "None logged"}

Reading Thoughts & Highlights:
${thoughtsSummary || "None logged"}

Please analyze these notes and synthesize thoughtful reading insights.`

        const systemPrompt = `You are a thoughtful literary analyst and personal reading companion.
Analyze the user's reading journey, sessions, and personal notes.
You must respond with ONLY a valid JSON object matching this schema:
{
  "summary": "Concise 2-3 sentence overview of their reading experience and perspective.",
  "themes": ["Key theme 1", "Key theme 2", "Key theme 3"],
  "quotes": ["Memorable quote, passage, or highlighted point from their notes"],
  "takeaways": ["Takeaway 1", "Takeaway 2", "Takeaway 3"],
  "readingPaceAnalysis": "1-2 sentences commenting on reading habit, consistency, or pacing."
}
Do not include any explanation or markdown formatting outside the JSON.`

        // Call Anthropic API
        let anthropic
        try {
            anthropic = getAnthropicClient()
        } catch (clientErr: any) {
            return {
                success: false,
                error: clientErr.message || "Anthropic AI is not configured on this server.",
            }
        }

        const response = await anthropic.messages.create({
            model: "claude-3-5-sonnet-20241022",
            max_tokens: 1024,
            system: systemPrompt,
            messages: [
                {
                    role: "user",
                    content: prompt,
                },
            ],
        })

        const textBlock = response.content.find(block => block.type === "text")
        if (!textBlock || !textBlock.text) {
            return { success: false, error: "Did not receive a response from AI." }
        }

        let cleanedText = textBlock.text.trim()
        if (cleanedText.startsWith("```json")) {
            cleanedText = cleanedText.replace(/^```json/, "").replace(/```$/, "").trim()
        } else if (cleanedText.startsWith("```")) {
            cleanedText = cleanedText.replace(/^```/, "").replace(/```$/, "").trim()
        }

        const parsed: JourneyInsight = JSON.parse(cleanedText)

        // 4. Save to cache and log usage
        await saveInsightAndUsage(user.id, "journey_summary", journeyId, parsed, "journey_insights")

        return {
            success: true,
            data: parsed,
            fromCache: false,
            rateLimitRemaining: rateCheck.remaining - 1,
        }
    } catch (err: any) {
        console.error("getJourneyInsights error:", err)
        return {
            success: false,
            error: err.message || "Failed to generate reading insights.",
        }
    }
}

/**
 * P3-3: Generates or fetches cached personalized book recommendations from user's shelf.
 */
export async function getAiShelfRecommendations(
    forceRefresh = false
): Promise<AiActionResult<ShelfRecommendationsData>> {
    try {
        const user = await getUser()
        if (!user) {
            return { success: false, error: "You must be signed in to view recommendations." }
        }

        // 1. Check cache first unless force refresh requested
        if (!forceRefresh) {
            const cached = await getCachedInsight<ShelfRecommendationsData>(
                user.id,
                "shelf_recommendations",
                "shelf"
            )
            if (cached) {
                return { success: true, data: cached, fromCache: true }
            }
        }

        // 2. Check daily rate limit
        const rateCheck = await checkAiRateLimit(user.id, "shelf_recommendations", 10)
        if (!rateCheck.allowed) {
            return {
                success: false,
                error: "You've reached your daily AI recommendation limit. Please check back tomorrow!",
                rateLimitRemaining: 0,
            }
        }

        // 3. Fetch user's finished or 4+ star rated books
        const userBooks = await db.select({ title: books.title, author: books.author, genre: books.genre, rating: books.rating, readingStatus: books.readingStatus }).from(books).where(and(eq(books.userId, user.id), or(eq(books.readingStatus, 'completed'), gte(books.rating, 4)))).orderBy(desc(books.rating)).limit(30)

        if (!userBooks || userBooks.length === 0) {
            return {
                success: false,
                error: "Add and rate at least one book (or mark as read) on your shelf to unlock personalized AI recommendations!",
            }
        }

        const booksList = userBooks
            .map(b => `- "${b.title}" by ${b.author}${b.genre ? ` (${b.genre})` : ""}${b.rating ? ` - Rated: ${b.rating}/5` : ""}`)
            .join("\n")

        const systemPrompt = `You are an expert literary curator and book recommender.
Given a list of books from a reader's shelf, recommend 5 distinct books they will genuinely love.
Do not recommend books that are already on their shelf list.
You must respond with ONLY a valid JSON object matching this schema:
{
  "basedOn": ["Title 1", "Title 2"],
  "recommendations": [
    {
      "title": "Book Title",
      "author": "Author Name",
      "genre": "Genre",
      "reason": "Personalized 1-2 sentence reason connecting this to their reading tastes."
    }
  ]
}
Do not include any explanation or markdown formatting outside the JSON.`

        let anthropic
        try {
            anthropic = getAnthropicClient()
        } catch (clientErr: any) {
            return {
                success: false,
                error: clientErr.message || "Anthropic AI is not configured on this server.",
            }
        }

        const response = await anthropic.messages.create({
            model: "claude-3-5-haiku-20241022",
            max_tokens: 1024,
            system: systemPrompt,
            messages: [
                {
                    role: "user",
                    content: `Here are the books I've read and loved from my shelf:\n\n${booksList}\n\nPlease recommend 5 new books I will enjoy.`,
                },
            ],
        })

        const textBlock = response.content.find(block => block.type === "text")
        if (!textBlock || !textBlock.text) {
            return { success: false, error: "Did not receive a response from AI." }
        }

        let cleanedText = textBlock.text.trim()
        if (cleanedText.startsWith("```json")) {
            cleanedText = cleanedText.replace(/^```json/, "").replace(/```$/, "").trim()
        } else if (cleanedText.startsWith("```")) {
            cleanedText = cleanedText.replace(/^```/, "").replace(/```$/, "").trim()
        }

        const parsed: ShelfRecommendationsData = JSON.parse(cleanedText)

        // 4. Save to cache and log usage
        await saveInsightAndUsage(user.id, "shelf_recommendations", "shelf", parsed, "shelf_recommendations")

        return {
            success: true,
            data: parsed,
            fromCache: false,
            rateLimitRemaining: rateCheck.remaining - 1,
        }
    } catch (err: any) {
        console.error("getAiShelfRecommendations error:", err)
        return {
            success: false,
            error: err.message || "Failed to generate book recommendations.",
        }
    }
}
