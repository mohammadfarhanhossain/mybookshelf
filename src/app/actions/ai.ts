"use server"

import { getUser } from "@/lib/supabase/server"
import { checkAiRateLimit, getCachedInsight, saveInsightAndUsage, generateLlmText } from "@/lib/ai"
import { extractJsonObject } from "@/lib/ollama"
import { isValidUUID } from "@/lib/utils"
import { db } from "@/lib/db"
import { books, catalogBooks, readingJourneys, readingSessions, readingThoughts } from "@/lib/db/schema"
import { and, desc, eq, gte, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm"

const SEARCH_STOPWORDS = new Set([
    "বই", "বইয়ের", "বইটি", "বইটা", "কোন", "কোনো", "কি", "কী", "কেমন", "ভালো", "ভাল", "আমাকে", "আমার", "জন্য",
    "একটি", "একটা", "কিছু", "দাও", "করো", "করুন", "চাই", "খুঁজে", "দেখাও", "বলো", "জন্য", "থেকে", "সাথে", "মতো",
    "এর", "এই", "ওই", "সেই", "যে", "যা", "আর", "বা", "তে", "কে", "রা", "দের", "টাকা", "টাকার", "দাম", "বইয়ের",
    "recommend", "recommendation", "suggest", "best", "good", "book", "books", "some", "give", "show", "find",
    "please", "about", "with", "which", "what", "under", "below", "within", "over", "above", "price", "the", "and",
    "for", "from", "that", "this", "are", "was", "were", "any", "can", "you", "your", "me", "my", "of", "in", "on",
    "to", "is", "it", "or", "by", "at", "an", "a", "taka", "tk",
])

function searchTokens(text: string): string[] {
    const words = text.toLowerCase().split(/[^\p{L}\p{N}\p{M}]+/u).filter((w) => w.length >= 2)
    const out: string[] = []
    for (const word of words) {
        if (SEARCH_STOPWORDS.has(word) || /^\d+$/.test(word)) continue
        if (!out.includes(word)) out.push(word)
        for (const suffix of ["য়ের", "ের", "এর", "দের", "রা", "টি", "টা", "তে", "কে", "র"]) {
            if (word.length > suffix.length + 1 && word.endsWith(suffix)) {
                const stem = word.slice(0, -suffix.length)
                if (stem.length >= 2 && !SEARCH_STOPWORDS.has(stem) && !out.includes(stem)) out.push(stem)
            }
        }
    }
    return out
}

function escapeLikeText(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

function queryCacheSignature(queries: string[]): string {
    if (!queries.length) return ""
    const joined = queries.map((q) => q.trim().toLowerCase()).join("|")
    let hash = 0
    for (let i = 0; i < joined.length; i++) hash = (hash * 31 + joined.charCodeAt(i)) | 0
    return Math.abs(hash).toString(36).slice(0, 8)
}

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
    publisher?: string
    price?: number
    priceBucket?: string
    store?: string
    image?: string
    catalogId?: string
    isSeries?: boolean
    seriesName?: string
    seriesVolume?: number | null
}

export interface ShelfRecommendationsData {
    recommendations: AiBookRecommendation[]
    basedOn: string[]
    llmProvider?: string
    filtersUsed?: {
        categories: string[]
        authors: string[]
        priceBuckets: string[]
        previousQueries: string[]
    }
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

        // Call local Ollama first, then optional Anthropic Claude
        const llm = await generateLlmText(systemPrompt, prompt, 1024, 0.4)
        if (!llm.ok) {
            return { success: false, error: llm.error || "AI is not configured on this server." }
        }

        const parsed = extractJsonObject<JourneyInsight>(llm.text)
        if (!parsed || !parsed.summary) {
            return { success: false, error: "Did not receive valid insights from AI." }
        }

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
    forceRefresh = false,
    previousQueries: string[] = []
): Promise<AiActionResult<ShelfRecommendationsData>> {
    try {
        const user = await getUser()
        if (!user) {
            return { success: false, error: "You must be signed in to view recommendations." }
        }

        // Keep the reader's recent catalogue searches (deduped, trimmed) as an
        // extra interest signal alongside their shelf.
        const recentQueries = [...new Set(previousQueries.map((q) => q.trim()).filter((q) => q.length >= 2))].slice(0, 8)
        const querySignature = queryCacheSignature(recentQueries)
        const cacheKey = querySignature ? `shelf:${querySignature}` : "shelf"

        // 1. Check cache first unless force refresh requested
        if (!forceRefresh) {
            const cached = await getCachedInsight<ShelfRecommendationsData>(
                user.id,
                "shelf_recommendations",
                cacheKey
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

        // 3. Fetch user's finished or 4+ star rated books (taste signals)
        const userBooks = await db
            .select({
                title: books.title,
                author: books.author,
                genre: books.genre,
                rating: books.rating,
                readingStatus: books.readingStatus,
            })
            .from(books)
            .where(and(eq(books.userId, user.id), or(eq(books.readingStatus, 'completed'), gte(books.rating, 4))))
            .orderBy(desc(books.rating))
            .limit(30)

        if (!userBooks || userBooks.length === 0) {
            return {
                success: false,
                error: "Add and rate at least one book (or mark as read) on your shelf to unlock personalized AI recommendations!",
            }
        }

        const shelfTitles = new Set(userBooks.map((b) => b.title.trim().toLowerCase()))
        const preferredCategories = [...new Set(userBooks.map((b) => (b.genre || '').trim()).filter(Boolean))].slice(0, 8)
        const preferredAuthors = [...new Set(userBooks.map((b) => (b.author || '').trim()).filter(Boolean))].slice(0, 8)
        const previousTokens = [...new Set(recentQueries.flatMap(searchTokens))].slice(0, 8)

        // 4. Retrieve grounded candidates from the shared master catalogue
        //    (category/author affinity + previous search terms, labelled,
        //    packages & non-books excluded).
        const validCatalogue = and(
            eq(catalogBooks.isPackage, false),
            eq(catalogBooks.isNonBook, false),
            gte(catalogBooks.price, 1),
            sql`${catalogBooks.price} <= 100000`,
            sql`${catalogBooks.priceFlag} <> 'suspect_corrupt'`,
        )
        const affinity: SQL[] = []
        if (preferredCategories.length) {
            const clause = inArray(catalogBooks.category, preferredCategories)
            if (clause) affinity.push(clause)
            const subjectClause = inArray(catalogBooks.subject, preferredCategories)
            if (subjectClause) affinity.push(subjectClause)
        }
        if (preferredAuthors.length) {
            const clause = inArray(catalogBooks.author, preferredAuthors)
            if (clause) affinity.push(clause)
        }
        for (const token of previousTokens) {
            const pattern = `%${escapeLikeText(token)}%`
            const clause = or(
                ilike(catalogBooks.title, pattern),
                ilike(catalogBooks.author, pattern),
                ilike(catalogBooks.publisher, pattern),
                ilike(catalogBooks.category, pattern),
                ilike(catalogBooks.subject, pattern),
            )
            if (clause) affinity.push(clause)
        }

        let candidates = affinity.length
            ? await db
                  .select()
                  .from(catalogBooks)
                  .where(and(validCatalogue, or(...affinity)))
                  .orderBy(desc(catalogBooks.offerCount), desc(catalogBooks.updatedAt))
                  .limit(120)
            : []
        if (candidates.length < 12) {
            const popular = await db
                .select()
                .from(catalogBooks)
                .where(validCatalogue)
                .orderBy(desc(catalogBooks.offerCount), desc(catalogBooks.updatedAt))
                .limit(60)
            const seen = new Set(candidates.map((c) => c.normKey))
            for (const row of popular) {
                if (!seen.has(row.normKey)) {
                    candidates.push(row)
                    seen.add(row.normKey)
                }
            }
        }

        // Rank candidates by label affinity (shelf category/author + previous
        // searches) so the LLM and the deterministic fallback see the best 24.
        const candidateScore = (c: (typeof candidates)[number]) => {
            const title = (c.title || '').toLowerCase()
            const author = (c.author || '').toLowerCase()
            const publisher = (c.publisher || '').toLowerCase()
            const category = (c.category || '').toLowerCase()
            const subject = (c.subject || '').toLowerCase()
            let score = 0
            if (preferredAuthors.some((a) => author === a.toLowerCase())) score += 4
            if (preferredCategories.some((g) => category === g.toLowerCase() || subject === g.toLowerCase())) score += 3
            for (const token of previousTokens) {
                if (title.includes(token)) score += 2.5
                else if (author.includes(token)) score += 2
                else if (category.includes(token) || subject.includes(token) || publisher.includes(token)) score += 1.5
            }
            score += Math.min(c.offerCount ?? 0, 6) * 0.35
            if ((c.priceDiscrepancyPct ?? 0) >= 25) score -= 0.3
            if (c.priceFlag === 'low') score -= 0.5
            return score
        }
        candidates = candidates
            .filter((c) => !shelfTitles.has(c.title.trim().toLowerCase()))
            .map((c) => ({ c, score: candidateScore(c) }))
            .sort((a, b) => b.score - a.score || (b.c.offerCount ?? 0) - (a.c.offerCount ?? 0))
            .slice(0, 24)
            .map((entry) => entry.c)

        if (candidates.length === 0) {
            return { success: false, error: "Master catalogue is empty. Run the catalogue sync first." }
        }

        const priceBucketOf = (c: (typeof candidates)[number]) => c.priceBucket || 'unknown'
        const seriesOf = (c: (typeof candidates)[number]) =>
            c.isSeries ? ` | series: ${c.seriesName || c.title}${c.volumeNo ? ` vol ${c.volumeNo}` : ''}` : ''
        const offerStoresOf = (c: (typeof candidates)[number]) => {
            const stores = (c.offers || []).filter((o) => o.price != null && !(o.priceFlag || '').startsWith('outlier'))
            if (!stores.length) return ''
            const best = stores.reduce((a, b) => ((a.price ?? Infinity) <= (b.price ?? Infinity) ? a : b))
            return ` | best: ৳${best.price} @ ${best.store}${stores.length > 1 ? ` (${stores.length} stores)` : ''}`
        }

        const catalogueContext = candidates
            .map(
                (c, i) =>
                    `[${i + 1}] ${c.title} — ${c.author || 'Unknown author'} | publisher: ${c.publisher || 'N/A'} | category: ${c.category || c.subject || 'N/A'} | price: ৳${c.price ?? 'N/A'} (${priceBucketOf(c)})${seriesOf(c)}${offerStoresOf(c)}`,
            )
            .join('\n')
        const booksList = userBooks
            .map((b) => `- "${b.title}" by ${b.author}${b.genre ? ` (${b.genre})` : ''}${b.rating ? ` - Rated: ${b.rating}/5` : ''}`)
            .join('\n')

        const systemPrompt = `You are a Bengali book curator for MyBookShelf. You may ONLY recommend books from the provided CATALOGUE CANDIDATES (the shared master catalogue).
Use the reader's shelf (category, author, ratings) AND the reader's RECENT SEARCHES (current interests) together with the candidate labels (category, price bucket/range, publisher, author, series) to choose 5 distinct books.
Never recommend a book that is already on the reader's shelf. Keep the reasons short, warm and in Bengali (or the user's language).
Respond with ONLY a valid JSON object:
{
  "basedOn": ["Shelf title 1", "Shelf title 2"],
  "recommendations": [
    { "catalogId": 1, "title": "exact candidate title", "reason": "1-2 sentence reason using category/price/author or recent searches" }
  ]
}`

        const userPrompt = `READER SHELF (loved books):
${booksList}

RECENT SEARCHES (reader's previous catalogue searches):
${recentQueries.length ? recentQueries.map((q) => `- ${q}`).join('\n') : '(none)'}

CATALOGUE CANDIDATES (choose only from these; keep the catalogId):
${catalogueContext}

Pick 5 books for this reader.`

        let llmProvider = 'catalogue-fallback'
        let recommendations: AiBookRecommendation[] = []
        let basedOn = userBooks.slice(0, 3).map((b) => b.title)

        // 5. Local Ollama first (Anthropic fallback inside generateLlmText)
        const llm = await generateLlmText(systemPrompt, userPrompt, 900, 0.5)
        if (llm.ok) {
            llmProvider = llm.provider
            const parsed = extractJsonObject<{ basedOn?: string[]; recommendations?: Array<{ catalogId?: number; title?: string; reason?: string }> }>(llm.text)
            if (parsed?.recommendations?.length) {
                for (const rec of parsed.recommendations) {
                    let match = typeof rec.catalogId === 'number' ? candidates[rec.catalogId - 1] : undefined
                    if (!match && rec.title) {
                        const wanted = rec.title.trim().toLowerCase()
                        match = candidates.find((c) => c.title.trim().toLowerCase() === wanted)
                    }
                    if (!match) continue
                    if (recommendations.some((r) => r.title === match!.title)) continue
                    recommendations.push({
                        title: match.title,
                        author: match.author || 'Unknown author',
                        genre: match.category || match.subject || undefined,
                        reason: rec.reason || `${match.category || 'বাংলা বই'} • ৳${match.price ?? 'N/A'}`,
                        publisher: match.publisher || undefined,
                        price: match.price ?? undefined,
                        priceBucket: match.priceBucket || undefined,
                        store: match.store || undefined,
                        image: match.imageUrl || undefined,
                        catalogId: match.id,
                        isSeries: match.isSeries,
                        seriesName: match.seriesName || undefined,
                        seriesVolume: match.volumeNo,
                    })
                }
                if (parsed.basedOn?.length) basedOn = parsed.basedOn.slice(0, 4)
            }
        }

        // 6. Deterministic grounded fallback (works even when Ollama is off)
        if (recommendations.length < 5) {
            const chosen = new Set(recommendations.map((r) => r.title))
            for (const c of candidates) {
                if (recommendations.length >= 5) break
                if (chosen.has(c.title)) continue
                const bits = [c.category || c.subject || 'বাংলা বই']
                if (c.price != null) bits.push(`৳${c.price}`)
                if (c.publisher) bits.push(c.publisher)
                if (c.isSeries && c.seriesName) bits.push(`${c.seriesName} সিরিজ${c.volumeNo ? ` (খণ্ড ${c.volumeNo})` : ''}`)
                const matchedCategory = preferredCategories.some((g) => g.toLowerCase() === (c.category || '').toLowerCase() || g.toLowerCase() === (c.subject || '').toLowerCase())
                const matchedAuthor = preferredAuthors.some((a) => a.toLowerCase() === (c.author || '').toLowerCase())
                const matchedQuery = previousTokens.find(
                    (t) =>
                        c.title.toLowerCase().includes(t) ||
                        (c.author || '').toLowerCase().includes(t) ||
                        (c.category || '').toLowerCase().includes(t) ||
                        (c.subject || '').toLowerCase().includes(t) ||
                        (c.publisher || '').toLowerCase().includes(t),
                )
                const queryNote = matchedQuery ? `আপনার সাম্প্রতিক খোঁজার সাথে মেলে। ` : ''
                const reason = matchedQuery
                    ? `${queryNote}${bits.join(' • ')}`
                    : matchedAuthor
                      ? `${c.author}-এর আরেকটি বই, আপনার শেলফের পছন্দের সাথে মিলে যায়। ${bits.join(' • ')}`
                      : matchedCategory
                        ? `আপনার পড়া ${c.category} ঘরানার বইয়ের সাথে মানানসই। ${bits.join(' • ')}`
                        : `ক্যাটালগের জনপ্রিয় বই। ${bits.join(' • ')}`
                recommendations.push({
                    title: c.title,
                    author: c.author || 'Unknown author',
                    genre: c.category || c.subject || undefined,
                    reason,
                    publisher: c.publisher || undefined,
                    price: c.price ?? undefined,
                    priceBucket: c.priceBucket || undefined,
                    store: c.store || undefined,
                    image: c.imageUrl || undefined,
                    catalogId: c.id,
                    isSeries: c.isSeries,
                    seriesName: c.seriesName || undefined,
                    seriesVolume: c.volumeNo,
                })
                chosen.add(c.title)
            }
        }

        const resultData: ShelfRecommendationsData = {
            recommendations: recommendations.slice(0, 5),
            basedOn,
            llmProvider,
            filtersUsed: {
                categories: preferredCategories,
                authors: preferredAuthors,
                priceBuckets: [...new Set(candidates.map(priceBucketOf).filter((b) => b && b !== 'unknown'))].slice(0, 5),
                previousQueries: recentQueries,
            },
        }

        // 7. Save to cache and log usage
        await saveInsightAndUsage(user.id, "shelf_recommendations", cacheKey, resultData, "shelf_recommendations")

        return {
            success: true,
            data: resultData,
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
