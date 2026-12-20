import { NextRequest, NextResponse } from "next/server"
import { and, asc, desc, eq, gte, ilike, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm"
import { db, catalogBooks } from "@/lib/db"
import { generateLlmText } from "@/lib/ai"

/**
 * Shared master-catalogue API for MyBookShelf, backed by the `catalog_books`
 * table synced from BoiPoka AI's labelled `catalog_fts.sqlite3`
 * (scripts/import-catalog.ts).
 *
 * - Packages/bundles, non-book merchandise and corrupt prices are excluded
 *   from every search, comparison, recommendation and answer.
 * - Every row carries labels: category, price bucket, author, publisher,
 *   series metadata and cross-store price spread.
 * - `action=suggest`  title/author/publisher/category search (+ filters)
 * - `action=compare`  cross-store price comparison per book
 * - `action=recommend` label-aware recommendations from q/topic/previous
 *                      queries + filters (category, price range/bucket,
 *                      author, publisher, series)
 * - `action=cover`    redirect to the cached/resolved cover image
 * - POST `{ message, previous?, filters? }` grounded catalogue Q&A (RAG):
 *   retrieves matching labelled rows and answers with local Ollama first,
 *   falling back to a deterministic catalogue answer when Ollama is off.
 *
 * Filters (query params or JSON body `filters`):
 *   category / categories, priceBucket / priceBuckets, isSeries, author /
 *   writer, publisher, minPrice, maxPrice, previous (list or JSON array).
 */

const MAX_PRICE = 100000
const DISCREPANCY_FLAG_PCT = 25

const PRICE_BUCKET_LABEL: Record<string, string> = {
    budget: "বাজেট ≤২০০৳",
    economy: "ইকোনমি ২০১–৫০০৳",
    standard: "স্ট্যান্ডার্ড ৫০১–১০০০৳",
    premium: "প্রিমিয়াম ১০০১–২০০০৳",
    luxury: "লাক্সারি ২০০০৳+",
    unknown: "দাম অজানা",
}

type CatalogRow = typeof catalogBooks.$inferSelect

type CatalogFilters = {
    categories: string[]
    priceBuckets: string[]
    isSeries?: boolean
    author?: string
    publisher?: string
    minPrice?: number
    maxPrice?: number
}

type PartialFilters = {
    categories?: string[]
    priceBuckets?: string[]
    isSeries?: boolean
    author?: string
    publisher?: string
    minPrice?: number
    maxPrice?: number
}

function emptyFilters(): CatalogFilters {
    return { categories: [], priceBuckets: [] }
}

function mergeFilters(base: CatalogFilters, patch: PartialFilters): CatalogFilters {
    const merged: CatalogFilters = { ...base }
    if (patch.categories?.length) {
        merged.categories = [...new Set([...base.categories, ...patch.categories])]
    }
    if (patch.priceBuckets?.length) {
        merged.priceBuckets = [...new Set([...base.priceBuckets, ...patch.priceBuckets])]
    }
    if (patch.isSeries !== undefined) merged.isSeries = patch.isSeries
    if (patch.author) merged.author = patch.author
    if (patch.publisher) merged.publisher = patch.publisher
    const min = patch.minPrice ?? base.minPrice
    const max = patch.maxPrice ?? base.maxPrice
    if (min != null && Number.isFinite(min) && min >= 1) merged.minPrice = Math.min(MAX_PRICE, Math.trunc(min))
    if (max != null && Number.isFinite(max) && max >= 1) merged.maxPrice = Math.min(MAX_PRICE, Math.trunc(max))
    if (merged.minPrice != null && merged.maxPrice != null && merged.minPrice > merged.maxPrice) {
        const swap = merged.minPrice
        merged.minPrice = merged.maxPrice
        merged.maxPrice = swap
    }
    return merged
}

function hasFilters(filters: CatalogFilters): boolean {
    return (
        filters.categories.length > 0 ||
        filters.priceBuckets.length > 0 ||
        filters.isSeries !== undefined ||
        Boolean(filters.author) ||
        Boolean(filters.publisher) ||
        filters.minPrice != null ||
        filters.maxPrice != null
    )
}

function publicFilters(filters: CatalogFilters) {
    return {
        categories: filters.categories,
        priceBuckets: filters.priceBuckets,
        isSeries: filters.isSeries ?? null,
        author: filters.author ?? null,
        publisher: filters.publisher ?? null,
        minPrice: filters.minPrice ?? null,
        maxPrice: filters.maxPrice ?? null,
    }
}

function escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

function clampLimit(raw: string | null, fallback: number): number {
    const parsed = Number.parseInt(raw ?? "", 10)
    if (Number.isNaN(parsed)) return fallback
    return Math.min(50, Math.max(1, parsed))
}

/* ------------------------------------------------------------------ */
/* Parameter parsing                                                    */
/* ------------------------------------------------------------------ */

function splitList(raw: string): string[] {
    const trimmed = raw.trim()
    if (!trimmed) return []
    if (trimmed.startsWith("[")) {
        try {
            const parsed = JSON.parse(trimmed) as unknown
            if (Array.isArray(parsed)) {
                return parsed.map((v) => String(v).trim()).filter(Boolean)
            }
        } catch {
            // Not valid JSON; fall through to delimiter splitting.
        }
    }
    return trimmed
        .split(/[,|;]+/)
        .map((v) => v.trim())
        .filter(Boolean)
}

function parseListParam(sp: URLSearchParams, names: string[]): string[] {
    const out: string[] = []
    for (const name of names) {
        for (const raw of sp.getAll(name)) {
            for (const item of splitList(raw)) {
                if (!out.includes(item)) out.push(item)
            }
        }
    }
    return out
}

function toList(value: unknown): string[] {
    if (value == null) return []
    const out: string[] = []
    const push = (v: unknown) => {
        if (v == null) return
        if (Array.isArray(v)) {
            for (const item of v) push(item)
            return
        }
        for (const item of splitList(String(v))) {
            if (!out.includes(item)) out.push(item)
        }
    }
    push(value)
    return out
}

function parseNumber(value: unknown): number | undefined {
    if (value == null || value === "") return undefined
    const num = typeof value === "number" ? value : Number.parseFloat(normalizeDigits(String(value)).replace(/[^\d.]/g, ""))
    if (!Number.isFinite(num) || num <= 0) return undefined
    return Math.min(MAX_PRICE, Math.trunc(num))
}

function parseBoolean(value: unknown): boolean | undefined {
    if (value == null || value === "") return undefined
    if (typeof value === "boolean") return value
    const text = String(value).trim().toLowerCase()
    if (["true", "1", "yes", "on"].includes(text)) return true
    if (["false", "0", "no", "off"].includes(text)) return false
    return undefined
}

function parseFiltersFromParams(sp: URLSearchParams): CatalogFilters {
    const patch: PartialFilters = {
        categories: parseListParam(sp, ["category", "categories", "cat"]),
        priceBuckets: parseListParam(sp, ["priceBucket", "price_buckets", "price_bucket", "bucket", "priceBuckets"]),
        isSeries: parseBoolean(sp.get("isSeries") ?? sp.get("is_series") ?? sp.get("seriesOnly")),
        author: (sp.get("author") || sp.get("writer") || "").trim() || undefined,
        publisher: (sp.get("publisher") || sp.get("press") || "").trim() || undefined,
        minPrice: parseNumber(sp.get("minPrice") ?? sp.get("min_price") ?? sp.get("min")),
        maxPrice: parseNumber(sp.get("maxPrice") ?? sp.get("max_price") ?? sp.get("max")),
    }
    return mergeFilters(emptyFilters(), patch)
}

function parseFiltersFromObject(obj: Record<string, unknown>): CatalogFilters {
    const patch: PartialFilters = {
        categories: toList(obj.categories ?? obj.category ?? obj.cat),
        priceBuckets: toList(obj.priceBuckets ?? obj.priceBucket ?? obj.price_buckets ?? obj.price_bucket ?? obj.bucket),
        isSeries: parseBoolean(obj.isSeries ?? obj.is_series),
        author: typeof obj.author === "string" && obj.author.trim() ? obj.author.trim() : typeof obj.writer === "string" && obj.writer.trim() ? obj.writer.trim() : undefined,
        publisher: typeof obj.publisher === "string" && obj.publisher.trim() ? obj.publisher.trim() : undefined,
        minPrice: parseNumber(obj.minPrice ?? obj.min_price ?? obj.min),
        maxPrice: parseNumber(obj.maxPrice ?? obj.max_price ?? obj.max),
    }
    return mergeFilters(emptyFilters(), patch)
}

/* ------------------------------------------------------------------ */
/* SQL helpers                                                          */
/* ------------------------------------------------------------------ */

/** Rows that are real, individually sellable books at sane prices. */
function validConditions(): SQL[] {
    return [
        eq(catalogBooks.isPackage, false),
        eq(catalogBooks.isNonBook, false),
        gte(catalogBooks.price, 1),
        lte(catalogBooks.price, MAX_PRICE),
        ne(catalogBooks.priceFlag, "suspect_corrupt"),
    ]
}

function filterConditions(filters: CatalogFilters): SQL[] {
    const conds: SQL[] = []
    if (filters.categories.length) conds.push(inArray(catalogBooks.category, filters.categories))
    if (filters.priceBuckets.length) conds.push(inArray(catalogBooks.priceBucket, filters.priceBuckets))
    if (filters.isSeries !== undefined) conds.push(eq(catalogBooks.isSeries, filters.isSeries))
    if (filters.author) conds.push(ilike(catalogBooks.author, `%${escapeLike(filters.author)}%`))
    if (filters.publisher) conds.push(ilike(catalogBooks.publisher, `%${escapeLike(filters.publisher)}%`))
    if (filters.minPrice != null) conds.push(gte(catalogBooks.price, filters.minPrice))
    if (filters.maxPrice != null) conds.push(lte(catalogBooks.price, filters.maxPrice))
    return conds
}

function termClause(term: string): SQL | undefined {
    const pattern = `%${escapeLike(term)}%`
    return or(
        ilike(catalogBooks.title, pattern),
        ilike(catalogBooks.author, pattern),
        ilike(catalogBooks.publisher, pattern),
        ilike(catalogBooks.subject, pattern),
        ilike(catalogBooks.category, pattern),
    )
}

/**
 * Relevance expression so title-prefix matches always win over high-offer
 * filler rows (e.g. query "হিমু" must surface হিমু titles before anything
 * else that merely has many store offers).
 */
function relevanceExpr(tokens: string[]): SQL {
    const parts = tokens
        .filter(Boolean)
        .slice(0, 10)
        .map((token) => {
            const escaped = escapeLike(token)
            const contains = `%${escaped}%`
            const prefix = `${escaped}%`
            return sql`(CASE WHEN ${catalogBooks.title} ILIKE ${prefix} THEN 4 WHEN ${catalogBooks.title} ILIKE ${contains} THEN 3 WHEN ${catalogBooks.author} ILIKE ${contains} THEN 2 WHEN ${catalogBooks.publisher} ILIKE ${contains} THEN 1 ELSE 0 END)`
        })
    if (!parts.length) return sql`0`
    return sql`(${sql.join(parts, sql` + `)})`
}

async function searchCatalog(term: string, limit: number, filters: CatalogFilters): Promise<CatalogRow[]> {
    const conds = [...validConditions(), ...filterConditions(filters)]
    const trimmed = term.trim()
    if (trimmed) {
        const clause = termClause(trimmed)
        if (clause) conds.push(clause)
    }
    const where = and(...conds)
    if (trimmed) {
        return db
            .select()
            .from(catalogBooks)
            .where(where)
            .orderBy(desc(relevanceExpr([trimmed])), desc(catalogBooks.offerCount), asc(catalogBooks.title))
            .limit(limit)
    }
    return db
        .select()
        .from(catalogBooks)
        .where(where)
        .orderBy(desc(catalogBooks.offerCount), asc(catalogBooks.title))
        .limit(limit)
}

async function searchByTerms(terms: string[], limit: number, filters: CatalogFilters): Promise<CatalogRow[]> {
    const conds = [...validConditions(), ...filterConditions(filters)]
    const clauses = terms.map(termClause).filter((c): c is SQL => Boolean(c))
    if (clauses.length) {
        const combined = or(...clauses)
        if (combined) conds.push(combined)
    }
    return db
        .select()
        .from(catalogBooks)
        .where(and(...conds))
        .orderBy(desc(relevanceExpr(terms)), desc(catalogBooks.offerCount), asc(catalogBooks.title))
        .limit(limit)
}

async function topCatalogue(limit: number, filters: CatalogFilters): Promise<CatalogRow[]> {
    const conds = [...validConditions(), ...filterConditions(filters)]
    return db
        .select()
        .from(catalogBooks)
        .where(and(...conds))
        .orderBy(desc(catalogBooks.offerCount), asc(catalogBooks.title))
        .limit(limit)
}

async function flaggedSpreadBooks(limit: number, filters: CatalogFilters): Promise<CatalogRow[]> {
    const conds = [
        ...validConditions(),
        ...filterConditions(filters),
        gte(catalogBooks.offerCount, 2),
        // Plausible multi-store spread only: extremes (>300%) are almost always
        // mismatched editions/bundles rather than comparable offers.
        sql`${catalogBooks.priceDiscrepancyPct} >= ${DISCREPANCY_FLAG_PCT}`,
        sql`${catalogBooks.priceDiscrepancyPct} <= 300`,
    ]
    return db
        .select()
        .from(catalogBooks)
        .where(and(...conds))
        .orderBy(desc(catalogBooks.priceDiscrepancyPct), desc(catalogBooks.offerCount))
        .limit(limit)
}

/* ------------------------------------------------------------------ */
/* Offers, labels, suggestions                                          */
/* ------------------------------------------------------------------ */

type NormalizedOffer = {
    store: string
    price: number | null
    regularPrice: number | null
    url: string | null
    priceFlag: string
    outlier: boolean
}

function normalizeOffers(row: CatalogRow): NormalizedOffer[] {
    const raw = Array.isArray(row.offers) ? row.offers : []
    const out: NormalizedOffer[] = []
    const seen = new Set<string>()
    for (const offer of raw) {
        if (!offer || offer.price == null) continue
        const store = (offer.store || "Unknown store").trim()
        const key = store.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        const priceFlag = (offer.priceFlag || "ok").trim().toLowerCase()
        out.push({
            store,
            price: offer.price,
            regularPrice: offer.regularPrice ?? null,
            url: offer.url ?? null,
            priceFlag,
            outlier: priceFlag.startsWith("outlier"),
        })
    }
    // Non-outlier offers first (cheapest first), then flagged outliers.
    out.sort((a, b) => Number(a.outlier) - Number(b.outlier) || (a.price ?? Infinity) - (b.price ?? Infinity))
    return out
}

type OfferSummary = {
    allOffers: NormalizedOffer[]
    cleanOffers: NormalizedOffer[]
    storeCount: number
    offerCount: number
    lowestPrice: number | null
    highestPrice: number | null
    discrepancyPct: number | null
}

function summarizeOffers(row: CatalogRow): OfferSummary {
    const allOffers = normalizeOffers(row)
    const cleanOffers = allOffers.filter((o) => !o.outlier && o.price != null)
    const effective = cleanOffers.length ? cleanOffers : allOffers
    const prices = effective.map((o) => o.price).filter((p): p is number => p != null)
    const lowestPrice = prices.length ? Math.min(...prices) : (row.price ?? null)
    const highestPrice = prices.length ? Math.max(...prices) : (row.price ?? null)
    const discrepancyPct = row.priceDiscrepancyPct ?? null
    const stores = new Set(effective.map((o) => o.store.toLowerCase()))
    return {
        allOffers,
        cleanOffers,
        storeCount: stores.size,
        offerCount: effective.length || row.offerCount || 0,
        lowestPrice,
        highestPrice,
        discrepancyPct,
    }
}

/** Single source of truth for the displayed price (clean offers first). */
function effectivePrice(row: CatalogRow): number | null {
    return summarizeOffers(row).lowestPrice ?? row.price ?? null
}

function toSuggestion(row: CatalogRow, extras: { includeOffers?: boolean; reason?: string } = {}) {
    const summary = summarizeOffers(row)
    const primary = summary.cleanOffers[0] ?? summary.allOffers[0]
    const price = summary.lowestPrice ?? row.price ?? undefined
    const discrepancy = summary.discrepancyPct
    const suggestion: Record<string, unknown> = {
        id: row.id,
        title: row.title,
        book_name: row.title,
        author: row.author ?? undefined,
        author_name: row.author ?? undefined,
        publisher: row.publisher ?? undefined,
        publisher_name: row.publisher ?? undefined,
        subject: row.subject ?? undefined,
        subject_name: row.subject ?? undefined,
        genre: row.category ?? row.subject ?? undefined,
        category: row.category ?? undefined,
        price,
        price_min: price,
        price_max: summary.highestPrice ?? price,
        price_bucket: row.priceBucket ?? undefined,
        price_bucket_label: row.priceBucket ? (PRICE_BUCKET_LABEL[row.priceBucket] ?? row.priceBucket) : undefined,
        price_flag: row.priceFlag ?? "ok",
        store: primary?.store ?? row.store ?? undefined,
        url: primary?.url ?? row.url ?? undefined,
        image: row.imageUrl ?? undefined,
        image_url: row.imageUrl ?? undefined,
        is_series: Boolean(row.isSeries),
        isSeries: Boolean(row.isSeries),
        series_name: row.seriesName ?? undefined,
        seriesName: row.seriesName ?? undefined,
        volume_no: row.volumeNo ?? undefined,
        volumeNo: row.volumeNo ?? undefined,
        offer_count: summary.offerCount,
        offerCount: summary.offerCount,
        store_count: summary.storeCount,
        price_discrepancy_pct: discrepancy,
        priceDiscrepancyPct: discrepancy,
        high_discrepancy: discrepancy != null && discrepancy >= DISCREPANCY_FLAG_PCT,
        is_package: false,
        is_non_book: false,
    }
    if (extras.reason) suggestion.reason = extras.reason
    if (extras.includeOffers) {
        suggestion.offers = summary.allOffers.map((o) => ({
            store: o.store,
            price: o.price,
            regular_price: o.regularPrice ?? undefined,
            url: o.url ?? undefined,
            price_flag: o.priceFlag,
            outlier: o.outlier,
        }))
    }
    return suggestion
}

function toCompareEntry(row: CatalogRow) {
    const summary = summarizeOffers(row)
    const price = summary.lowestPrice ?? row.price ?? undefined
    const discrepancy = summary.discrepancyPct
    return {
        id: row.id,
        title: row.title,
        author: row.author ?? undefined,
        publisher: row.publisher ?? undefined,
        subject: row.subject ?? undefined,
        category: row.category ?? undefined,
        price,
        price_min: price,
        price_max: summary.highestPrice ?? price,
        price_bucket: row.priceBucket ?? undefined,
        price_discrepancy_pct: discrepancy,
        high_discrepancy: discrepancy != null && discrepancy >= DISCREPANCY_FLAG_PCT,
        offer_count: summary.offerCount,
        store_count: summary.storeCount,
        is_series: Boolean(row.isSeries),
        series_name: row.seriesName ?? undefined,
        volume_no: row.volumeNo ?? undefined,
        store: summary.cleanOffers[0]?.store ?? row.store ?? undefined,
        url: summary.cleanOffers[0]?.url ?? row.url ?? undefined,
        image: row.imageUrl ?? undefined,
        image_url: row.imageUrl ?? undefined,
        offers: summary.allOffers.map((o) => ({
            store: o.store,
            price: o.price,
            regular_price: o.regularPrice ?? undefined,
            url: o.url ?? undefined,
            price_flag: o.priceFlag,
            outlier: o.outlier,
        })),
    }
}

function labelSummary(row: CatalogRow, notes: string[] = []): string {
    const parts: string[] = [...notes]
    if (row.category) parts.push(`ক্যাটাগরি: ${row.category}`)
    else if (row.subject) parts.push(`বিষয়: ${row.subject}`)
    if (row.author) parts.push(`লেখক: ${row.author}`)
    if (row.publisher) parts.push(`প্রকাশক: ${row.publisher}`)
    const price = effectivePrice(row)
    if (price != null) {
        const bucket = row.priceBucket ? PRICE_BUCKET_LABEL[row.priceBucket] : null
        parts.push(`৳${price}${bucket ? ` (${bucket})` : ""}`)
    }
    if (row.isSeries) {
        parts.push(`সিরিজ: ${row.seriesName || row.title}${row.volumeNo ? ` • খণ্ড ${row.volumeNo}` : ""}`)
    }
    if ((row.offerCount ?? 0) > 1) {
        const spread =
            row.priceDiscrepancyPct != null && row.priceDiscrepancyPct >= DISCREPANCY_FLAG_PCT
                ? ` • স্টোরভেদে দামে ব্যবধান ${Math.round(row.priceDiscrepancyPct)}%`
                : ""
        parts.push(`${row.offerCount}টি স্টোরে পাওয়া যায়${spread}`)
    }
    if (row.priceFlag === "low") parts.push("দাম অস্বাভাবিক কম — যাচাই করে নিন")
    return parts.join(" • ")
}

/* ------------------------------------------------------------------ */
/* Query understanding + ranking (labels, previous queries, price)     */
/* ------------------------------------------------------------------ */

const BENGALI_DIGITS: Record<string, string> = {
    "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4",
    "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9",
}

function normalizeDigits(text: string): string {
    return text.replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch)
}

const CATEGORY_HINTS: Array<[RegExp, string]> = [
    [/(ইসলামি|ইসলামিক|islamic)/i, "ইসলামি বই"],
    [/(ইংরেজি|english)/i, "ইংরেজি বই"],
    [/(শিশু|ছোটদের|\bkids?\b|children)/i, "শিশুতোষ"],
    [/(রহস্য|থ্রিলার|গোয়েন্দা|thriller|mystery)/i, "রহস্য ও থ্রিলার"],
    [/(বিজ্ঞান|science)/i, "বিজ্ঞান ও প্রযুক্তি"],
    [/(ইতিহাস|history)/i, "ইতিহাস ও ঐতিহ্য"],
    [/(কবিতা|ছড়া|poetry|poems?)/i, "কবিতা ও ছড়া"],
    [/(জীবনী|biography|memoir|মেমোয়ার)/i, "জীবনী ও স্মৃতিচারণ"],
    [/(আত্মউন্নয়ন|মোটিভেশন|self[- ]?help|motivation)/i, "আত্মউন্নয়ন"],
    [/(একাডেমিক|ভর্তি|পরীক্ষা|\bhsc\b|\bssc\b|admission|academic)/i, "একাডেমিক ও ভর্তি"],
    [/(উপন্যাস|novel)/i, "উপন্যাস"],
    [/(গল্প|\bstories\b|\bstory\b)/i, "গল্প"],
    [/(প্রবন্ধ|essay)/i, "প্রবন্ধ"],
    [/(সাহিত্য|literature)/i, "সাধারণ সাহিত্য"],
]

const BUCKET_HINTS: Array<[RegExp, string]> = [
    [/(\bbudget\b|\bcheap\b|সস্তা|কম দাম|কমদামি|বাজেট)/i, "budget"],
    [/(\beconomy\b|ইকোনমি)/i, "economy"],
    [/(\bstandard\b|স্ট্যান্ডার্ড)/i, "standard"],
    [/(\bpremium\b|প্রিমিয়াম|দামি)/i, "premium"],
    [/(\bluxury\b|লাক্সারি|বিলাসী|বিলাসবহুল)/i, "luxury"],
]

const STOPWORDS = new Set([
    // Bengali function words + request words
    "বই", "বইয়ের", "বইটি", "বইটা", "বইগুলো", "বইগুলি", "কোন", "কোনো", "কি", "কী", "কেমন", "ভালো", "ভাল",
    "আমাকে", "আমার", "জন্য", "একটি", "একটা", "কিছু", "দাও", "দাওয়া", "করুন", "করো", "চাই", "চায়", "পেতে",
    "খুঁজে", "দেখাও", "বলো", "জানতে", "চাচ্ছি", "এবং", "অথবা", "সাথে", "মিল", "মতো", "ধরনের", "জাতীয়", "এর",
    "এই", "ওই", "সেই", "যে", "যা", "আর", "বা", "তে", "কে", "রা", "দের", "এক", "হলো", "হবে", "আছে", "নেই",
    // Price / bucket words consumed by intent parsing
    "টাকা", "টাকার", "taka", "takas", "tk", "bdt", "৳", "দাম", "দামি", "মূল্য", "দামের", "বাজেট", "সস্তা", "কমদামি",
    "cheap", "budget", "economy", "standard", "premium", "luxury", "প্রিমিয়াম", "লাক্সারি", "বিলাসী", "বিলাসবহুল", "ইকোনমি", "স্ট্যান্ডার্ড",
    // Category / series keywords consumed by intent parsing
    "islamic", "islam", "english", "science", "history", "poetry", "poem", "poems", "novel", "novels", "story", "stories",
    "essay", "essays", "literature", "biography", "memoir", "motivation", "admission", "academic", "hsc", "ssc", "kids", "children",
    "thriller", "mystery", "series", "book", "books", "self", "help",
    "ইসলামি", "ইসলামিক", "ইংরেজি", "বিজ্ঞান", "ইতিহাস", "কবিতা", "ছড়া", "উপন্যাস", "গল্প", "প্রবন্ধ", "সাহিত্য", "জীবনী",
    "মোটিভেশন", "ভর্তি", "পরীক্ষা", "একাডেমিক", "শিশু", "ছোটদের", "রহস্য", "থ্রিলার", "গোয়েন্দা", "সিরিজ", "আত্মউন্নয়ন",
    "সিরিজের", "সিরিজটি", "সিরিজটা", "সিরিজগুলো", "সিরিজগুলি",
    // Bengali request/filler words
    "সুপারিশ", "সাজেশন", "সাজেস্ট", "বাছাই", "বেছে", "দেবে", "দিবে", "দিও", "পছন্দ", "সেরা", "একটু", "নাও", "নিন", "চলো",
    "বলুন", "জানাও", "দেখান", "খোঁজ", "খুঁজছি", "বইগুলো", "বইগুলি", "বইতে", "কাজে", "লাগবে", "মনে", "হয়", "হয়েছে", "পেলাম",
    // English function words
    "recommend", "recommendation", "recommendations", "suggest", "suggestion", "suggestions", "best", "good", "some", "give",
    "show", "find", "need", "want", "please", "about", "with", "which", "what", "under", "below", "within", "over", "above",
    "more", "than", "between", "price", "the", "and", "for", "from", "that", "this", "have", "has", "are", "was", "were",
    "any", "can", "you", "your", "me", "my", "of", "in", "on", "to", "is", "it", "or", "by", "at", "an", "a", "less", "inside",
    // Bengali price-limit words consumed by intent parsing
    "মধ্যে", "নিচে", "ভিতরে", "বেশি", "উপরে", "ওপরে",
])

function stemVariants(word: string): string[] {
    const out: string[] = []
    const suffixes = ["য়ের", "ের", "এর", "দের", "রা", "টি", "টা", "তে", "কে", "র"]
    for (const suffix of suffixes) {
        if (word.length > suffix.length + 1 && word.endsWith(suffix)) {
            const stem = word.slice(0, -suffix.length)
            if (stem.length >= 2 && !out.includes(stem)) out.push(stem)
        }
    }
    return out
}

function tokenize(text: string): string[] {
    if (!text) return []
    const normalized = normalizeDigits(text).toLowerCase()
    // \p{M} keeps Bengali vowel signs (ি ু ে ো া) attached to their word.
    const words = normalized.split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean)
    const tokens: string[] = []
    for (const word of words) {
        if (word.length < 2 || STOPWORDS.has(word) || /^\d+$/.test(word)) continue
        for (const candidate of [word, ...stemVariants(word)]) {
            if (candidate.length < 2 || STOPWORDS.has(candidate)) continue
            if (!tokens.includes(candidate)) tokens.push(candidate)
        }
    }
    return tokens.slice(0, 16)
}

type QueryIntent = {
    tokens: string[]
    filters: PartialFilters
}

/** Lightweight intent parsing: price limits, category, bucket, series. */
function extractIntent(message: string): QueryIntent {
    const normalized = normalizeDigits(message)
    const filters: PartialFilters = {}

    // Price limits: "৫০০ টাকার মধ্যে", "under 500", "over 300 taka"
    const maxMatch =
        normalized.match(/(\d{2,6})\s*(?:টাকা|taka|tk|৳)\s*(?:র|ের)?\s*(?:মধ্যে|নিচে|কম|ভিতরে)/i) ||
        normalized.match(/\b(?:under|below|less than|within)\s*(?:৳|tk|taka)?\s*(\d{2,6})/i)
    const minMatch =
        normalized.match(/(\d{2,6})\s*(?:টাকা|taka|tk|৳)\s*(?:র|ের)?\s*(?:বেশি|উপরে|ওপরে)/i) ||
        normalized.match(/\b(?:over|above|more than)\s*(?:৳|tk|taka)?\s*(\d{2,6})/i)
    if (maxMatch) {
        const value = Number.parseInt(maxMatch[1] ?? "", 10)
        if (Number.isFinite(value) && value >= 1) filters.maxPrice = Math.min(MAX_PRICE, value)
    }
    if (minMatch) {
        const value = Number.parseInt(minMatch[1] ?? "", 10)
        if (Number.isFinite(value) && value >= 1) filters.minPrice = Math.min(MAX_PRICE, value)
    }

    const categories = CATEGORY_HINTS.filter(([pattern]) => pattern.test(message)).map(([, category]) => category)
    if (categories.length) filters.categories = [...new Set(categories)]

    const buckets = BUCKET_HINTS.filter(([pattern]) => pattern.test(message)).map(([, bucket]) => bucket)
    if (buckets.length) filters.priceBuckets = [...new Set(buckets)]

    if (/(সিরিজ|\bseries\b)/i.test(message) && !/(সিরিজ\s*নয়|not\s+a?\s*series)/i.test(message)) {
        filters.isSeries = true
    }

    return { tokens: tokenize(message), filters }
}

function scoreCandidate(row: CatalogRow, tokens: string[], filters: CatalogFilters): number {
    const title = (row.title || "").toLowerCase()
    const author = (row.author || "").toLowerCase()
    const publisher = (row.publisher || "").toLowerCase()
    const category = (row.category || "").toLowerCase()
    const subject = (row.subject || "").toLowerCase()
    const series = (row.seriesName || "").toLowerCase()
    const haystack = `${title} ${author} ${publisher} ${category} ${subject} ${series}`

    let score = 0
    let matched = 0
    for (const token of tokens) {
        if (!token) continue
        if (title.includes(token)) {
            score += 4
            // Prefix matches ("হিমু ...") are stronger than mere substrings
            // ("...মুলহিমুল..." or "আলাইহিমুস").
            if (title.startsWith(token)) score += 2.5
            matched += 1
        } else if (author.includes(token)) {
            score += 3
            matched += 1
        } else if (category.includes(token) || subject.includes(token)) {
            score += 2
            matched += 1
        } else if (publisher.includes(token) || series.includes(token)) {
            score += 1.5
            matched += 1
        } else if (haystack.includes(token)) {
            score += 1
        }
    }
    if (matched > 0) score += Math.min(matched, 4) * 1.5

    if (filters.categories.length) {
        const hit = filters.categories.some((cat) => {
            const needle = cat.toLowerCase()
            return category === needle || subject === needle || category.includes(needle) || subject.includes(needle)
        })
        if (hit) score += 6
    }
    if (filters.author && author.includes(filters.author.toLowerCase())) score += 7
    if (filters.publisher && publisher.includes(filters.publisher.toLowerCase())) score += 6
    if (filters.priceBuckets.length && row.priceBucket && filters.priceBuckets.includes(row.priceBucket)) score += 5
    if (filters.isSeries === true) score += row.isSeries ? 4 : 0
    if (filters.isSeries === false && row.isSeries) score -= 6
    if (filters.minPrice != null || filters.maxPrice != null) score += 1
    score += Math.min(row.offerCount ?? 0, 6) * 0.35
    if ((row.priceFlag || "ok") === "low") score -= 0.5
    if ((row.priceDiscrepancyPct ?? 0) >= DISCREPANCY_FLAG_PCT) score -= 0.5
    return score
}

function rankCandidates(rows: CatalogRow[], tokens: string[], filters: CatalogFilters): CatalogRow[] {
    return [...rows]
        .map((row) => ({ row, score: scoreCandidate(row, tokens, filters) }))
        .sort(
            (a, b) =>
                b.score - a.score ||
                (b.row.offerCount ?? 0) - (a.row.offerCount ?? 0) ||
                a.row.title.localeCompare(b.row.title),
        )
        .map((entry) => entry.row)
}

function buildReason(row: CatalogRow, tokens: string[], filters: CatalogFilters): string {
    const notes: string[] = []
    const title = (row.title || "").toLowerCase()
    const author = (row.author || "").toLowerCase()
    const publisher = (row.publisher || "").toLowerCase()
    const category = (row.category || "").toLowerCase()
    const subject = (row.subject || "").toLowerCase()

    if (tokens.some((t) => title.includes(t))) notes.push("আপনার খোঁজার সাথে নাম মিলেছে")
    else if (tokens.some((t) => author.includes(t))) notes.push("লেখকের নাম মিলেছে")
    else if (tokens.some((t) => category.includes(t) || subject.includes(t))) notes.push("বিষয়ের সাথে মিলেছে")
    else if (tokens.some((t) => publisher.includes(t))) notes.push("প্রকাশকের নাম মিলেছে")

    if (filters.categories.length) {
        const hit = filters.categories.some((c) => category.includes(c.toLowerCase()) || subject.includes(c.toLowerCase()))
        if (hit) notes.push("আপনার পছন্দের ক্যাটাগরি")
    }
    if (filters.author && author.includes(filters.author.toLowerCase())) notes.push("আপনার পছন্দের লেখক")
    if (filters.publisher && publisher.includes(filters.publisher.toLowerCase())) notes.push("আপনার পছন্দের প্রকাশক")
    if (filters.priceBuckets.length && row.priceBucket && filters.priceBuckets.includes(row.priceBucket)) {
        notes.push("আপনার দামের সীমার মধ্যে")
    } else if (filters.minPrice != null || filters.maxPrice != null) {
        notes.push("আপনার দামের সীমার মধ্যে")
    }
    if (filters.isSeries === true && row.isSeries) notes.push("সিরিজের বই")
    return labelSummary(row, notes)
}

/* ------------------------------------------------------------------ */
/* Cover resolution                                                     */
/* ------------------------------------------------------------------ */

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

function isUsableImageUrl(url: string | null | undefined): url is string {
    if (!url) return false
    const trimmed = url.trim()
    if (!/^https?:\/\//i.test(trimmed)) return false
    const low = trimmed.toLowerCase()
    return !(low.includes("placeholder") || low.includes("no-image") || low.includes("noimage"))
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
    if (isUsableImageUrl(row.imageUrl)) {
        return NextResponse.redirect(row.imageUrl, 302)
    }
    if (row.url && row.url.startsWith("https://")) {
        try {
            const res = await fetch(row.url, {
                headers: {
                    "User-Agent":
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
                },
                signal: AbortSignal.timeout(8000),
            })
            if (res.ok) {
                const html = await res.text()
                const imageUrl = extractOgImage(html)
                if (isUsableImageUrl(imageUrl)) {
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

/* ------------------------------------------------------------------ */
/* GET                                                                  */
/* ------------------------------------------------------------------ */

export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url)
    const action = searchParams.get("action") || "recommend"
    const q = searchParams.get("q") || ""
    const book = searchParams.get("book") || q
    const topic = searchParams.get("topic") || ""
    const filters = parseFiltersFromParams(searchParams)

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
            const rows = term || hasFilters(filters) ? await searchCatalog(term, limit, filters) : []
            const suggestions = rows.map((row) => toSuggestion(row))
            return NextResponse.json({
                query: q,
                filters: publicFilters(filters),
                suggestions,
                total: suggestions.length,
            })
        }

        if (action === "compare") {
            const limit = clampLimit(searchParams.get("limit"), 20)
            const term = (book || q).trim()
            const rows = term ? await searchCatalog(term, limit, filters) : await flaggedSpreadBooks(limit, filters)
            // Collapse duplicate titles (same title + author) into a single
            // book entry that keeps the richest offer list.
            const byBook = new Map<string, CatalogRow>()
            for (const row of rows) {
                const key = `${row.title.trim().toLowerCase()}|${(row.author || "").trim().toLowerCase()}`
                const existing = byBook.get(key)
                if (!existing) {
                    byBook.set(key, row)
                    continue
                }
                const existingOffers = normalizeOffers(existing).length
                const candidateOffers = normalizeOffers(row).length
                const existingImages = existing.imageUrl ? 1 : 0
                const candidateImages = row.imageUrl ? 1 : 0
                if (candidateOffers > existingOffers || (candidateOffers === existingOffers && candidateImages > existingImages)) {
                    byBook.set(key, row)
                }
            }
            const results = [...byBook.values()].map((row) => toCompareEntry(row))
            return NextResponse.json({
                query: term,
                flaggedOnly: !term,
                thresholdPct: DISCREPANCY_FLAG_PCT,
                filters: publicFilters(filters),
                results,
            })
        }

        // Default: `recommend` — label-aware catalogue recommendations.
        const limit = clampLimit(searchParams.get("limit"), 6)
        const previousQueries = parseListParam(searchParams, [
            "previous",
            "prev",
            "previousQueries",
            "previous_queries",
            "history",
        ])
        const excludeTitles = new Set(
            parseListParam(searchParams, ["exclude", "excludeTitles"]).map((t) => t.trim().toLowerCase()),
        )
        const rawTerm = (q || book || topic).trim()
        const effectiveTerm = rawTerm || previousQueries[0] || ""
        // Natural-language queries ("ইসলামি বই ৩০০ টাকার মধ্যে") also contribute
        // filters (category / price range / bucket / series) on this endpoint.
        const intent = effectiveTerm ? extractIntent(effectiveTerm) : { tokens: [], filters: {} }
        const effectiveFilters = mergeFilters(filters, intent.filters)

        const currentTokens = effectiveTerm ? intent.tokens : []
        const previousTokens = previousQueries
            .flatMap((pq) => tokenize(pq))
            .filter((t) => !currentTokens.includes(t))
        const tokens = [...currentTokens, ...previousTokens].slice(0, 16)

        let rows = tokens.length
            ? await searchByTerms(tokens, 120, effectiveFilters)
            : await topCatalogue(80, effectiveFilters)
        if (!rows.length) rows = await topCatalogue(80, hasFilters(effectiveFilters) ? effectiveFilters : emptyFilters())
        if (excludeTitles.size) {
            const filtered = rows.filter((r) => !excludeTitles.has(r.title.trim().toLowerCase()))
            if (filtered.length) rows = filtered
        }

        const rankedAll = rankCandidates(rows, tokens, effectiveFilters)
        if (rankedAll.length < limit && tokens.length && hasFilters(effectiveFilters)) {
            // Narrow term+filter intersections can be tiny; top up with the
            // best labelled matches for the filters alone.
            const fallbackRows = await topCatalogue(40, effectiveFilters)
            const seenTitles = new Set(rankedAll.map((r) => r.title.trim().toLowerCase()))
            for (const row of fallbackRows) {
                const key = row.title.trim().toLowerCase()
                if (seenTitles.has(key)) continue
                seenTitles.add(key)
                rankedAll.push(row)
                if (rankedAll.length >= limit) break
            }
        }
        const ranked = rankedAll.slice(0, limit)
        const recommendations = ranked.map((row) => toSuggestion(row, { reason: buildReason(row, tokens, effectiveFilters) }))

        return NextResponse.json({
            query: effectiveTerm,
            filters: publicFilters(effectiveFilters),
            previousQueries,
            recommendations,
            total: recommendations.length,
            llmProvider: "catalogue",
        })
    } catch (error) {
        return NextResponse.json(
            {
                status: "error",
                error: "Catalogue search failed",
                details: error instanceof Error ? error.message : "Unknown error",
            },
            { status: 500 },
        )
    }
}

/* ------------------------------------------------------------------ */
/* POST — grounded catalogue Q&A (RAG, Ollama first)                    */
/* ------------------------------------------------------------------ */

function buildContextLine(row: CatalogRow, index: number): string {
    const bucket = row.priceBucket ? (PRICE_BUCKET_LABEL[row.priceBucket] ?? row.priceBucket) : null
    const price = effectivePrice(row)
    const bits = [
        `[${index + 1}] ${row.title} — ${row.author || "লেখক অজানা"}`,
        `প্রকাশক: ${row.publisher || "N/A"}`,
        `ক্যাটাগরি: ${row.category || row.subject || "N/A"}`,
        `দাম: ${price != null ? `৳${price}${bucket ? ` (${bucket})` : ""}` : "N/A"}`,
    ]
    if (row.isSeries) {
        bits.push(`সিরিজ: ${row.seriesName || row.title}${row.volumeNo ? ` খণ্ড ${row.volumeNo}` : ""}`)
    }
    if ((row.offerCount ?? 0) > 1) {
        bits.push(
            `${row.offerCount}টি স্টোরে পাওয়া যায়, দামের ব্যবধান ${
                row.priceDiscrepancyPct != null ? `${Math.round(row.priceDiscrepancyPct)}%` : "N/A"
            }`,
        )
    }
    if (row.priceFlag === "low") bits.push("সতর্কতা: দাম অস্বাভাবিক কম")
    return bits.join(" | ")
}

function deterministicAnswer(rows: CatalogRow[], tokens: string[], filters: CatalogFilters): string {
    const lines = rows.slice(0, 5).map((row, index) => {
        const bits = [`${index + 1}. ${row.title} — ${row.author || "লেখক অজানা"}`]
        const price = effectivePrice(row)
        if (price != null) bits.push(`৳${price}`)
        if (row.publisher) bits.push(row.publisher)
        if (row.category) bits.push(row.category)
        if (row.isSeries) bits.push(`সিরিজ: ${row.seriesName || row.title}${row.volumeNo ? ` (খণ্ড ${row.volumeNo})` : ""}`)
        if ((row.offerCount ?? 0) > 1) bits.push(`${row.offerCount}টি স্টোরে পাওয়া যায়`)
        return bits.join(" • ")
    })
    const intro =
        tokens.length || hasFilters(filters)
            ? "ক্যাটালগ অনুযায়ী আপনার প্রশ্নের সাথে মিল থাকা বই:"
            : "ক্যাটালগ থেকে জনপ্রিয় কিছু বই:"
    return `${intro}\n${lines.join("\n")}\n\nদাম ও স্টকের তথ্য যেকোনো সময় বদলাতে পারে; কেনার আগে স্টোরের পাতা মিলিয়ে নিন।`
}

export async function POST(request: NextRequest) {
    try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
        const message = String(body.message ?? body.query ?? body.text ?? body.input ?? body.q ?? "").trim()
        if (!message) {
            return NextResponse.json({ error: "message is required" }, { status: 400 })
        }

        const previousQueries = toList(body.previous ?? body.previousQueries ?? body.history)
        const explicitFilters = parseFiltersFromObject(
            body.filters && typeof body.filters === "object"
                ? (body.filters as Record<string, unknown>)
                : body,
        )
        const intent = extractIntent(message)
        const filters = mergeFilters(explicitFilters, intent.filters)

        const messageTokens = intent.tokens
        const previousTokens = previousQueries
            .flatMap((pq) => tokenize(pq))
            .filter((t) => !messageTokens.includes(t))
        const tokens = [...messageTokens, ...previousTokens].slice(0, 16)

        let rows: CatalogRow[] = []
        if (tokens.length) rows = await searchByTerms(tokens, 80, filters)
        if (!rows.length) rows = await topCatalogue(24, hasFilters(filters) ? filters : emptyFilters())
        if (!rows.length) rows = await topCatalogue(24, emptyFilters())

        const ranked = rankCandidates(rows, tokens, filters)
        const top = ranked.slice(0, 6)

        if (!top.length) {
            return NextResponse.json({
                answer:
                    "দুঃখিত, ক্যাটালগে আপনার প্রশ্নের সাথে মেলে এমন কোনো বই পাওয়া যায়নি। অন্য লেখক, বিষয় বা ক্যাটাগরি দিয়ে খুঁজে দেখুন।",
                sources: [],
                llmProvider: "none",
                filters: publicFilters(filters),
                matched: 0,
            })
        }

        const promptCandidates = ranked.slice(0, 8)
        const context = promptCandidates.map((row, i) => buildContextLine(row, i)).join("\n")
        const systemPrompt = `You are BoiPoka AI, a Bengali book assistant for the shared BoiPoka AI / MyBookShelf master catalogue.
Rules:
- Answer ONLY from the numbered CATALOGUE CONTEXT books. Never invent books, authors, prices, publishers, offers or series.
- Cite the books you mention like [1], [2].
- Reply in the same language as the user's question (Bengali if the question is in Bengali; English if in English).
- Include useful labels: category, author, publisher, price in taka, series/volume and whether multiple stores offer it with a price gap.
- Packages, bundles, non-book merchandise and corrupt prices are already excluded from the context.
- If the context does not contain a good match, say clearly that no matching book was found in the catalogue instead of guessing.`

        const userPrompt = `CATALOGUE CONTEXT (${promptCandidates.length} labelled catalogue books):\n${context}\n\nUSER QUESTION:\n${message}`

        const llm = await generateLlmText(systemPrompt, userPrompt, 700, 0.3)
        let answer: string
        let llmProvider: string
        if (llm.ok && llm.text) {
            answer = llm.text
            llmProvider = llm.provider
        } else {
            answer = deterministicAnswer(top, tokens, filters)
            llmProvider = "catalogue-fallback"
        }

        const sources = top.map((row) => toSuggestion(row, { reason: buildReason(row, tokens, filters) }))

        return NextResponse.json({
            answer,
            sources,
            llmProvider,
            filters: publicFilters(filters),
            matched: sources.length,
        })
    } catch (error) {
        return NextResponse.json(
            {
                status: "error",
                error: "Catalogue chat failed",
                details: error instanceof Error ? error.message : "Unknown error",
            },
            { status: 500 },
        )
    }
}
