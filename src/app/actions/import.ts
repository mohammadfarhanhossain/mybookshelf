"use server"

import { getUser } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { books } from "@/lib/db/schema"

export interface ImportResult {
    success: boolean
    importedCount: number
    skippedCount: number
    error?: string
    details?: string[]
}

/**
 * Robust RFC-4180 compliant CSV parser that supports multiline fields and escaped quotes.
 */
function parseCsv(text: string): string[][] {
    const rows: string[][] = []
    let currentRow: string[] = []
    let currentCell = ""
    let insideQuote = false

    // Normalize Windows CRLF to LF
    const cleanText = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")

    for (let i = 0; i < cleanText.length; i++) {
        const char = cleanText[i]
        const nextChar = cleanText[i + 1]

        if (char === '"') {
            if (insideQuote && nextChar === '"') {
                currentCell += '"'
                i++ // skip next quote
            } else {
                insideQuote = !insideQuote
            }
        } else if (char === ',' && !insideQuote) {
            currentRow.push(currentCell.trim())
            currentCell = ""
        } else if (char === '\n' && !insideQuote) {
            currentRow.push(currentCell.trim())
            if (currentRow.some(c => c.length > 0)) {
                rows.push(currentRow)
            }
            currentRow = []
            currentCell = ""
        } else {
            currentCell += char
        }
    }

    if (currentCell.length > 0 || currentRow.length > 0) {
        currentRow.push(currentCell.trim())
        if (currentRow.some(c => c.length > 0)) {
            rows.push(currentRow)
        }
    }

    return rows
}

function cleanIsbn(val?: string | null): string | null {
    if (!val) return null
    // Goodreads exports ISBNs like `="0141439513"` or `=""`
    const cleaned = val.replace(/^[="]+|["]+$/g, '').trim()
    return cleaned.length >= 9 ? cleaned : null
}

function parseYear(val?: string): number | null {
    if (!val) return null
    const match = val.match(/\b(19\d\d|20\d\d)\b/)
    return match ? parseInt(match[0], 10) : null
}

function parsePages(val?: string): number | null {
    if (!val) return null
    const num = parseInt(val.replace(/[^\d]/g, ''), 10)
    return isNaN(num) || num <= 0 ? null : num
}

function parseRating(val?: string): number | null {
    if (!val) return null
    const num = parseFloat(val)
    if (isNaN(num) || num <= 0) return null
    return Math.min(5, Math.max(1, Math.round(num)))
}

/**
 * P4-1: Imports a CSV library exported from Goodreads or StoryGraph.
 */
export async function importBooksFromCsv(
    csvContent: string,
    sourceFormat: 'goodreads' | 'storygraph' | 'auto' = 'auto'
): Promise<ImportResult> {
    try {
        const user = await getUser()
        if (!user) {
            return { success: false, importedCount: 0, skippedCount: 0, error: "Must be signed in to import books." }
        }

        if (!csvContent || csvContent.trim().length === 0) {
            return { success: false, importedCount: 0, skippedCount: 0, error: "CSV file is empty." }
        }

        const rows = parseCsv(csvContent)
        if (rows.length < 2) {
            return { success: false, importedCount: 0, skippedCount: 0, error: "CSV has no data rows." }
        }

        const header = rows[0].map(h => h.toLowerCase().trim())

        // Auto-detect format if not explicitly chosen
        let format = sourceFormat
        if (format === 'auto') {
            if (header.includes('exclusive shelf') || header.includes('book id')) {
                format = 'goodreads'
            } else if (header.includes('read status') || header.includes('authors')) {
                format = 'storygraph'
            } else {
                format = 'goodreads'
            }
        }

        const titleIdx = header.findIndex(h => h === 'title')
        const authorIdx = header.findIndex(h => h === 'author' || h === 'authors' || h === 'primary author')
        const isbn13Idx = header.findIndex(h => h === 'isbn13' || h === 'isbn/uid')
        const isbnIdx = header.findIndex(h => h === 'isbn')
        const ratingIdx = header.findIndex(h => h === 'my rating' || h === 'rating' || h === 'star rating')
        const pagesIdx = header.findIndex(h => h === 'number of pages' || h === 'pages')
        const publisherIdx = header.findIndex(h => h === 'publisher')
        const pubYearIdx = header.findIndex(h => h === 'year published' || h === 'original publication year' || h === 'publication year')
        const shelfIdx = header.findIndex(h => h === 'exclusive shelf' || h === 'read status' || h === 'shelf' || h === 'shelves')
        const reviewIdx = header.findIndex(h => h === 'my review' || h === 'review')
        const tagsIdx = header.findIndex(h => h === 'bookshelves' || h === 'tags')

        if (titleIdx === -1) {
            return {
                success: false,
                importedCount: 0,
                skippedCount: 0,
                error: "CSV does not contain a 'Title' column.",
            }
        }

        const booksToInsert: any[] = []
        let skipped = 0

        for (let i = 1; i < rows.length; i++) {
            const row = rows[i]
            const title = row[titleIdx]?.trim()
            if (!title) {
                skipped++
                continue
            }

            const author = authorIdx !== -1 && row[authorIdx]?.trim() ? row[authorIdx].trim() : "Unknown Author"
            const rawIsbn = (isbn13Idx !== -1 && row[isbn13Idx]) || (isbnIdx !== -1 && row[isbnIdx]) || null
            const isbn = cleanIsbn(rawIsbn)
            const pages = pagesIdx !== -1 ? parsePages(row[pagesIdx]) : null
            const publication_year = pubYearIdx !== -1 ? parseYear(row[pubYearIdx]) : null
            const publisher = publisherIdx !== -1 && row[publisherIdx]?.trim() ? row[publisherIdx].trim() : null
            const rating = ratingIdx !== -1 ? parseRating(row[ratingIdx]) : null
            const review = reviewIdx !== -1 && row[reviewIdx]?.trim() ? row[reviewIdx].trim() : null

            // Map reading status and ownership
            let reading_status: 'want_to_read' | 'currently_reading' | 'read' = 'read'
            let ownership_status: 'owned' | 'wishlist' = 'owned'

            if (shelfIdx !== -1 && row[shelfIdx]) {
                const s = row[shelfIdx].toLowerCase().trim()
                if (s.includes('currently-reading') || s.includes('reading') || s.includes('current')) {
                    reading_status = 'currently_reading'
                } else if (s.includes('to-read') || s.includes('wishlist') || s.includes('want')) {
                    reading_status = 'want_to_read'
                    ownership_status = 'wishlist'
                } else {
                    reading_status = 'read'
                }
            }

            // Extract tags
            let tags: string[] = []
            if (tagsIdx !== -1 && row[tagsIdx]) {
                tags = row[tagsIdx]
                    .split(/[,;]/)
                    .map(t => t.trim())
                    .filter(t => t.length > 0 && t !== 'read' && t !== 'to-read' && t !== 'currently-reading')
                    .slice(0, 5)
            }

            booksToInsert.push({
                userId: user.id,
                title,
                author,
                isbn,
                pages,
                publisher,
                publicationYear: publication_year,
                rating,
                review,
                readingStatus: reading_status,
                ownershipStatus: ownership_status,
                condition: 'good',
                format: 'paperback',
                tags: tags.length > 0 ? tags : null,
                createdAt: new Date(),
                updatedAt: new Date(),
            })
        }

        if (booksToInsert.length === 0) {
            return {
                success: false,
                importedCount: 0,
                skippedCount: skipped,
                error: "No valid book entries could be extracted from this CSV.",
            }
        }

        // Batch insert in chunks of 50 to avoid payload size and transaction limits
        const CHUNK_SIZE = 50
        let totalImported = 0
        const details: string[] = []

        for (let i = 0; i < booksToInsert.length; i += CHUNK_SIZE) {
            const chunk = booksToInsert.slice(i, i + CHUNK_SIZE)
            try { await db.insert(books).values(chunk); totalImported += chunk.length }
            catch (error) { console.error(`Error inserting batch ${i / CHUNK_SIZE}:`, error); details.push(`Batch ${i / CHUNK_SIZE + 1} failed`) }
        }

        revalidatePath('/dashboard/books')
        revalidatePath('/dashboard')

        return {
            success: totalImported > 0,
            importedCount: totalImported,
            skippedCount: skipped,
            details: details.length > 0 ? details : undefined,
        }
    } catch (err: any) {
        console.error("importBooksFromCsv error:", err)
        return {
            success: false,
            importedCount: 0,
            skippedCount: 0,
            error: err.message || "Failed to process CSV file.",
        }
    }
}
