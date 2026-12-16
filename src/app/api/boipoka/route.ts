import { NextRequest, NextResponse } from "next/server"
import { asc, eq, ilike, or } from "drizzle-orm"
import { db, catalogBooks } from "@/lib/db"

/**
 * Book catalogue API backed by MyBookShelf's own Neon database.
 *
 * Formerly a proxy to the external BoiPoka AI server; now the master
 * catalogue lives in the `catalog_books` table (snapshot imported from
 * the BoiPoka catalogue DB via scripts/import-catalog.ts), so search,
 * compare, recommendations and chat work without a second server.
 * Response shapes are unchanged from the proxied BoiPoka endpoints.
 * Covers: most catalogue rows have no image_url (the source catalogue
 * only carries ~200 resolved covers), so `action=cover&id=...` resolves
 * the store product page's og:image on demand, caches it on the row,
 * and redirects to the image (SVG placeholder when unresolved).
 */

function escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

function clampLimit(raw: string | null, fallback: number): number {
    const parsed = Number.parseInt(raw ?? "", 10)
    if (Number.isNaN(parsed)) return fallback
    return Math.min(20, Math.max(1, parsed))
}

type CatalogRow = typeof catalogBooks.$inferSelect

function toSuggestion(row: CatalogRow) {
    return {
        id: row.id,
        title: row.title,
        book_name: row.title,
        author: row.author ?? undefined,
        author_name: row.author ?? undefined,
        publisher: row.publisher ?? undefined,
        publisher_name: row.publisher ?? undefined,
        subject: row.subject ?? undefined,
        genre: row.subject ?? undefined,
        price: row.price ?? undefined,
        store: row.store ?? undefined,
        url: row.url ?? undefined,
        image: row.imageUrl ?? undefined,
        image_url: row.imageUrl ?? undefined,
    }
}

async function searchCatalog(term: string, limit: number): Promise<CatalogRow[]> {
    const pattern = `%${escapeLike(term)}%`
    return db
        .select()
        .from(catalogBooks)
        .where(
            or(
                ilike(catalogBooks.title, pattern),
                ilike(catalogBooks.author, pattern),
                ilike(catalogBooks.subject, pattern),
            ),
        )
        .orderBy(asc(catalogBooks.title))
        .limit(limit)
}

const COVER_PLACEHOLDER_SVG =
    `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="256" viewBox="0 0 192 256">` +
    `<rect width="192" height="256" fill="#1f2937"/>` +
    `<text x="50%" y="54%" font-size="64" text-anchor="middle">📖</text></svg>`

function placeholderResponse(): NextResponse {
    return new NextResponse(COVER_PLACEHOLDER_SVG, {
        status: 200,
        headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
    })
}

function extractOgImage(html: string): string | null {
    const patterns = [
        /<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i,
        /<meta[^>]+name=["']twitter:image["'][^>]*content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']twitter:image["']/i,
    ]
    for (const pattern of patterns) {
        const match = html.match(pattern)
        if (match?.[1]) return match[1].replace(/&amp;/g, "&")
    }
    return null
}

async function resolveCover(row: CatalogRow): Promise<NextResponse> {
    if (row.imageUrl) {
        return NextResponse.redirect(row.imageUrl, 302)
    }
    if (row.url && row.url.startsWith("https://")) {
        try {
            const res = await fetch(row.url, {
                headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" },
                signal: AbortSignal.timeout(8000),
            })
            if (res.ok) {
                const html = await res.text()
                const imageUrl = extractOgImage(html)
                if (imageUrl) {
                    await db.update(catalogBooks).set({ imageUrl }).where(eq(catalogBooks.id, row.id))
                    return NextResponse.redirect(imageUrl, 302)
                }
            }
        } catch {
            // Fall through to placeholder; the next request may succeed.
        }
    }
    return placeholderResponse()
}

export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url)
    const action = searchParams.get("action") || "recommend"
    const q = searchParams.get("q") || ""
    const book = searchParams.get("book") || q
    const topic = searchParams.get("topic") || ""

    try {
        if (action === "cover") {
            const id = searchParams.get("id") || ""
            const [row] = await db.select().from(catalogBooks).where(eq(catalogBooks.id, id)).limit(1)
            if (!row) return placeholderResponse()
            return await resolveCover(row)
        }

        if (action === "suggest") {
            const limit = clampLimit(searchParams.get("limit"), 8)
            const term = q.trim()
            const rows = term ? await searchCatalog(term, limit) : []
            const suggestions = rows.map(toSuggestion)
            return NextResponse.json({ query: q, suggestions, total: suggestions.length })
        }

        if (action === "compare") {
            const limit = clampLimit(searchParams.get("limit"), 20)
            const term = (book || q).trim()
            const rows = term ? await searchCatalog(term, limit) : []
            const byBook = new Map<string, { title: string; author: string | null; offers: ReturnType<typeof toSuggestion>[]; lowestPrice: number | null }>()
            for (const row of rows) {
                const key = `${row.title}|${row.author ?? ""}`
                const existing = byBook.get(key)
                const offer = toSuggestion(row)
                if (existing) {
                    existing.offers.push(offer)
                    if (row.price != null && (existing.lowestPrice == null || row.price < existing.lowestPrice)) {
                        existing.lowestPrice = row.price
                    }
                } else {
                    byBook.set(key, {
                        title: row.title,
                        author: row.author,
                        offers: [offer],
                        lowestPrice: row.price ?? null,
                    })
                }
            }
            return NextResponse.json({ query: q, results: [...byBook.values()] })
        }

        // Default: recommendations (used as shelf fallback when Claude is unavailable)
        const limit = clampLimit(searchParams.get("limit"), 6)
        const term = (book || topic).trim()
        const rows = term
            ? await searchCatalog(term, limit)
            : await db.select().from(catalogBooks).orderBy(asc(catalogBooks.title)).limit(limit)
        const recommendations = rows.map((row) => ({
            id: row.id,
            title: row.title,
            author: row.author ?? undefined,
            subject: row.subject ?? undefined,
            genre: row.subject ?? undefined,
            price: row.price ?? undefined,
            publisher: row.publisher ?? undefined,
            store: row.store ?? undefined,
            image: row.imageUrl ?? undefined,
            image_url: row.imageUrl ?? undefined,
            reason: `${row.subject || "বাংলা বই"}${row.price != null ? ` • ৳${row.price}` : ""}`,
        }))
        return NextResponse.json({ recommendations })
    } catch (error) {
        return NextResponse.json(
            { status: "error", error: "Catalogue search failed", details: error instanceof Error ? error.message : "Unknown error" },
            { status: 500 },
        )
    }
}

export async function POST(request: NextRequest) {
    try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
        const message = String(body.message ?? body.query ?? body.text ?? body.input ?? "").trim()
        if (!message) {
            return NextResponse.json({ error: "message is required" }, { status: 400 })
        }

        const terms = message.split(/\s+/).filter((w) => w.length > 2).slice(0, 5)
        const rows = terms.length > 0
            ? await searchCatalog(terms[0], 5)
            : await db.select().from(catalogBooks).orderBy(asc(catalogBooks.title)).limit(5)

        const sources = rows.map((row) => ({
            title: row.title,
            author: row.author ?? undefined,
            publisher: row.publisher ?? undefined,
            price: row.price ?? undefined,
        }))
        const answer = rows.length > 0
            ? `আপনার প্রশ্নের সাথে মিল থাকা ক্যাটালগের বই:\n${sources
                  .map((s) => `- ${s.title} — ${s.author || "Unknown author"}${s.price != null ? ` • ৳${s.price}` : ""}${s.publisher ? ` (${s.publisher})` : ""}`)
                  .join("\n")}`
            : "দুঃখিত, ক্যাটালগে এই বিষয়ে কোনো বই পাইনি। অন্য লেখক বা বিষয় দিয়ে চেষ্টা করুন।"

        return NextResponse.json({ answer, sources })
    } catch (error) {
        return NextResponse.json(
            { status: "error", error: "Catalogue chat failed", details: error instanceof Error ? error.message : "Unknown error" },
            { status: 500 },
        )
    }
}
