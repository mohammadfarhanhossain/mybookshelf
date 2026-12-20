/**
 * Sync the shared BoiPoka master catalogue into MyBookShelf's Neon
 * `catalog_books` table.
 *
 * Usage (from mybookshelf repo root):  pnpm exec tsx scripts/import-catalog.ts
 * Source: ../boipoka ai/catalog_fts.sqlite3 (labelled `books` table +
 * aggregated store offers from `master_store_catalog`) and covers from
 * ../boipoka ai/book_images.sqlite3.
 *
 * Behaviour:
 *  - Ensures the shared-catalogue columns/indexes exist (idempotent DDL).
 *  - Excludes packages/bundles, non-book merchandise and corrupt prices.
 *  - Stores every valid store offer (non-outlier first) in `offers` with
 *    min/max price and cross-store discrepancy percentage.
 *  - Upserts by stable `norm_key` (norm_name::title) so re-running refreshes
 *    the catalogue in place without truncating; new books appear and existing
 *    rows keep their UUIDs.
 */
import { config } from "dotenv"
import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"

config({ path: ".env.local" })

const CATALOG_DB =
    process.env.BOIPOKA_CATALOG_DB ||
    resolve(process.cwd(), "..", "boipoka ai", "catalog_fts.sqlite3")
const IMAGES_DB = process.env.BOIPOKA_IMAGES_DB || resolve(dirname(CATALOG_DB), "book_images.sqlite3")

type Offer = {
    store: string
    price: number | null
    regularPrice: number | null
    url: string | null
    priceFlag: string
}

type CatalogRecord = {
    normKey: string
    title: string
    author: string | null
    publisher: string | null
    subject: string | null
    price: number | null
    imageUrl: string | null
    store: string | null
    url: string | null
    category: string | null
    priceBucket: string | null
    authorNorm: string | null
    publisherNorm: string | null
    isSeries: boolean
    seriesName: string | null
    volumeNo: number | null
    isPackage: boolean
    isNonBook: boolean
    priceFlag: string
    offers: Offer[]
    offerCount: number
    priceMin: number | null
    priceMax: number | null
    priceDiscrepancyPct: number | null
}

function clean(value: unknown): string | null {
    const text = typeof value === "string" ? value.trim() : ""
    return text.length > 0 ? text : null
}

function validPrice(value: unknown): number | null {
    if (value == null) return null
    const num = typeof value === "number" ? value : Number.parseFloat(String(value))
    if (!Number.isFinite(num)) return null
    const price = Math.trunc(num)
    return price >= 1 && price <= 100000 ? price : null
}

function isUsableImage(url: string | null | undefined): url is string {
    if (!url) return false
    const u = url.trim()
    if (!/^https?:\/\//i.test(u)) return false
    const low = u.toLowerCase()
    if (low.includes("placeholder") || low.includes("no-image") || low.includes("noimage")) return false
    return true
}

function normKeyOf(normName: string, title: string): string {
    return `${normName.trim().toLowerCase()}::${title.trim()}`
}

/**
 * Mirrors cover_resolver.normalize_key() in the BoiPoka project so cached
 * covers (keyed by simple title normalization, not phonetic norm_name) match
 * the right books.
 */
function normalizeCoverKey(value: string): string {
    if (!value) return ""
    let v = value.toLowerCase().trim()
    v = v.replace(/ী/g, "ি").replace(/ূ/g, "ু").replace(/ণ/g, "ন").replace(/শ/g, "স").replace(/ষ/g, "স")
    v = v.replace(/[^\p{L}\p{N}_\s\u0980-\u09FF]/gu, " ")
    return v.split(/\s+/).filter(Boolean).join(" ")
}

async function loadCovers(): Promise<Map<string, string>> {
    const covers = new Map<string, string>()
    if (!existsSync(IMAGES_DB)) return covers
    const { DatabaseSync } = await import("node:sqlite")
    const imagesDb = new DatabaseSync(IMAGES_DB, { readOnly: true })
    try {
        const rows = imagesDb.prepare("SELECT title_norm, image_url, status FROM book_covers").all() as unknown as {
            title_norm: string
            image_url: string | null
            status: string | null
        }[]
        for (const row of rows) {
            if (!row.title_norm || row.status === "invalid" || row.status === "none") continue
            if (row.image_url === "__none__" || !isUsableImage(row.image_url)) continue
            covers.set(normalizeCoverKey(row.title_norm), row.image_url.trim())
        }
    } finally {
        imagesDb.close()
    }
    return covers
}

async function loadRecords(): Promise<CatalogRecord[]> {
    if (!existsSync(CATALOG_DB)) {
        throw new Error(`BoiPoka catalogue SQLite not found at ${CATALOG_DB}`)
    }
    const { DatabaseSync } = await import("node:sqlite")
    const db = new DatabaseSync(CATALOG_DB, { readOnly: true })
    const covers = await loadCovers()

    try {
        // Offers grouped by norm_name -> best per store
        type OfferRow = {
            norm_name: string
            store: string
            url: string | null
            price: number | null
            regular_price: number | null
            price_flag: string | null
        }
        const offerRows = db
            .prepare(
                `SELECT norm_name, store, url, price, regular_price, price_flag
                 FROM master_store_catalog
                 WHERE norm_name IS NOT NULL AND norm_name != ''
                   AND price > 0 AND price <= 100000
                   AND COALESCE(is_package, 0) = 0 AND COALESCE(is_non_book, 0) = 0`,
            )
            .all() as unknown as OfferRow[]

        const offersByNorm = new Map<string, Map<string, Offer>>()
        for (const row of offerRows) {
            const key = row.norm_name.trim().toLowerCase()
            const price = validPrice(row.price)
            if (!key || price == null) continue
            const store = clean(row.store) || "Unknown store"
            const flag = (row.price_flag || "ok").trim().toLowerCase()
            let storeMap = offersByNorm.get(key)
            if (!storeMap) {
                storeMap = new Map()
                offersByNorm.set(key, storeMap)
            }
            const existing = storeMap.get(store)
            const candidate: Offer = {
                store,
                price,
                regularPrice: validPrice(row.regular_price),
                url: clean(row.url),
                priceFlag: flag,
            }
            // Prefer non-outlier offers, then lower price, then a URL.
            const better =
                !existing ||
                (existing.priceFlag.startsWith("outlier") && !flag.startsWith("outlier")) ||
                (existing.priceFlag.startsWith("outlier") === flag.startsWith("outlier") &&
                    (price < (existing.price ?? Infinity) ||
                        (price === existing.price && candidate.url && !existing.url)))
            if (better) storeMap.set(store, candidate)
        }

        type BookRow = {
            book_name: string
            author_name: string | null
            publisher_name: string | null
            subject_name: string | null
            price: number | null
            image_url: string | null
            norm_name: string | null
            category: string | null
            price_bucket: string | null
            is_series: number | null
            series_name: string | null
            volume_no: number | null
            is_package: number | null
            is_non_book: number | null
            author_norm: string | null
            publisher_norm: string | null
            price_flag: string | null
        }
        const books = db
            .prepare(
                `SELECT book_name, author_name, publisher_name, subject_name, price, image_url,
                        norm_name, category, price_bucket, is_series, series_name, volume_no,
                        is_package, is_non_book, author_norm, publisher_norm, price_flag
                 FROM books
                 WHERE COALESCE(is_package, 0) = 0 AND COALESCE(is_non_book, 0) = 0
                   AND price > 0 AND price <= 100000`,
            )
            .all() as unknown as BookRow[]

        const byKey = new Map<string, CatalogRecord>()
        for (const book of books) {
            const title = clean(book.book_name)
            const price = validPrice(book.price)
            if (!title || price == null) continue
            const normName = (clean(book.norm_name) || title).trim().toLowerCase()
            const normKey = normKeyOf(normName, title)
            const rawOffers = offersByNorm.get(normName)
            const offers = rawOffers
                ? [...rawOffers.values()].sort((a, b) => {
                      const ao = a.priceFlag.startsWith("outlier") ? 1 : 0
                      const bo = b.priceFlag.startsWith("outlier") ? 1 : 0
                      if (ao !== bo) return ao - bo
                      return (a.price ?? 0) - (b.price ?? 0)
                  })
                : []
            const cleanOffers = offers.filter((o) => !o.priceFlag.startsWith("outlier") && o.price != null)
            const effectiveOffers = cleanOffers.length ? cleanOffers : offers
            const allPrices = effectiveOffers.map((o) => o.price).filter((p): p is number => p != null)
            const priceMin = allPrices.length ? Math.min(...allPrices) : price
            const priceMax = allPrices.length ? Math.max(...allPrices) : price
            const spreadPrices = allPrices
            const discrepancy =
                spreadPrices.length >= 2 && Math.min(...spreadPrices) > 0
                    ? Number((((Math.max(...spreadPrices) - Math.min(...spreadPrices)) / Math.min(...spreadPrices)) * 100).toFixed(2))
                    : null
            const primary = cleanOffers[0] || offers[0]
            const imageUrl =
                (isUsableImage(book.image_url) ? book.image_url.trim() : null) ??
                covers.get(normalizeCoverKey(title)) ??
                null
            const record: CatalogRecord = {
                normKey,
                title,
                author: clean(book.author_name),
                publisher: clean(book.publisher_name),
                subject: clean(book.subject_name),
                price: priceMin ?? price,
                imageUrl,
                store: primary?.store ?? null,
                url: primary?.url ?? null,
                category: clean(book.category),
                priceBucket: clean(book.price_bucket),
                authorNorm: clean(book.author_norm),
                publisherNorm: clean(book.publisher_norm),
                isSeries: Boolean(book.is_series),
                seriesName: clean(book.series_name),
                volumeNo: book.volume_no ?? null,
                isPackage: false,
                isNonBook: false,
                priceFlag: clean(book.price_flag) || "ok",
                offers,
                offerCount: offers.length,
                priceMin,
                priceMax,
                priceDiscrepancyPct: discrepancy,
            }
            const existing = byKey.get(normKey)
            // Keep the richer record when duplicate rows share norm_name + title.
            if (
                !existing ||
                (record.offers.length > existing.offers.length) ||
                (record.offers.length === existing.offers.length &&
                    (record.imageUrl ? 1 : 0) > (existing.imageUrl ? 1 : 0))
            ) {
                byKey.set(normKey, record)
            }
        }
        return [...byKey.values()]
    } finally {
        db.close()
    }
}

async function ensureSchema(db: Awaited<ReturnType<typeof createDb>>["db"], sql: typeof import("drizzle-orm").sql) {
    const ddl = [
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS norm_key text`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS category text`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS price_bucket text`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS author_norm text`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS publisher_norm text`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS is_series boolean DEFAULT false NOT NULL`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS series_name text`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS volume_no integer`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS is_package boolean DEFAULT false NOT NULL`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS is_non_book boolean DEFAULT false NOT NULL`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS price_flag text DEFAULT 'ok' NOT NULL`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS offers jsonb DEFAULT '[]'::jsonb NOT NULL`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS offer_count integer DEFAULT 0 NOT NULL`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS price_min integer`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS price_max integer`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS price_discrepancy_pct real`,
        `ALTER TABLE catalog_books ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now() NOT NULL`,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_books_norm_key ON catalog_books (norm_key)`,
        `CREATE INDEX IF NOT EXISTS idx_catalog_books_category ON catalog_books (category)`,
        `CREATE INDEX IF NOT EXISTS idx_catalog_books_price_bucket ON catalog_books (price_bucket)`,
        `CREATE INDEX IF NOT EXISTS idx_catalog_books_price_min ON catalog_books (price_min)`,
        `CREATE INDEX IF NOT EXISTS idx_catalog_books_series ON catalog_books (is_series)`,
        `CREATE EXTENSION IF NOT EXISTS pg_trgm`,
        `CREATE INDEX IF NOT EXISTS idx_catalog_title_trgm ON catalog_books USING gin (title gin_trgm_ops)`,
        `CREATE INDEX IF NOT EXISTS idx_catalog_author_trgm ON catalog_books USING gin (author gin_trgm_ops)`,
        // Legacy snapshot rows (imported without norm_key) are replaced by the sync below.
        `DELETE FROM catalog_books WHERE norm_key IS NULL`,
        // Never keep packages/non-books even if an older sync wrote them.
        `DELETE FROM catalog_books WHERE is_package = true OR is_non_book = true OR price <= 0 OR price > 100000`,
    ]
    for (const statement of ddl) {
        await db.execute(sql.raw(statement))
    }
}

async function createDb() {
    const [{ neon }, { drizzle }, schema] = await Promise.all([
        import("@neondatabase/serverless"),
        import("drizzle-orm/neon-http"),
        import("../src/lib/db/schema"),
    ])
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
        throw new Error("DATABASE_URL is not set (expected in .env.local)")
    }
    const sqlClient = neon(connectionString)
    const db = drizzle(sqlClient, { schema })
    return { db, schema }
}

async function main() {
    const { sql } = await import("drizzle-orm")
    const { db, schema } = await createDb()

    const started = Date.now()
    console.log(`Reading labelled catalogue from ${CATALOG_DB}`)
    const records = await loadRecords()
    const withOffers = records.filter((r) => r.offerCount > 0).length
    const withImages = records.filter((r) => r.imageUrl).length
    console.log(
        `Prepared ${records.length} books (with offers: ${withOffers}, with covers: ${withImages}) in ${((Date.now() - started) / 1000).toFixed(1)}s`,
    )

    console.log("Ensuring shared-catalogue schema...")
    await ensureSchema(db, sql)

    const BATCH = 400
    let processed = 0
    for (let i = 0; i < records.length; i += BATCH) {
        const batch = records.slice(i, i + BATCH).map((r) => ({ ...r, updatedAt: new Date() }))
        await db
            .insert(schema.catalogBooks)
            .values(batch)
            .onConflictDoUpdate({
                target: schema.catalogBooks.normKey,
                set: {
                    title: sql`excluded.title`,
                    author: sql`excluded.author`,
                    publisher: sql`excluded.publisher`,
                    subject: sql`excluded.subject`,
                    price: sql`excluded.price`,
                    imageUrl: sql`COALESCE(catalog_books.image_url, excluded.image_url)`,
                    store: sql`excluded.store`,
                    url: sql`excluded.url`,
                    category: sql`excluded.category`,
                    priceBucket: sql`excluded.price_bucket`,
                    authorNorm: sql`excluded.author_norm`,
                    publisherNorm: sql`excluded.publisher_norm`,
                    isSeries: sql`excluded.is_series`,
                    seriesName: sql`excluded.series_name`,
                    volumeNo: sql`excluded.volume_no`,
                    isPackage: sql`excluded.is_package`,
                    isNonBook: sql`excluded.is_non_book`,
                    priceFlag: sql`excluded.price_flag`,
                    offers: sql`excluded.offers`,
                    offerCount: sql`excluded.offer_count`,
                    priceMin: sql`excluded.price_min`,
                    priceMax: sql`excluded.price_max`,
                    priceDiscrepancyPct: sql`excluded.price_discrepancy_pct`,
                    updatedAt: sql`excluded.updated_at`,
                },
            })
        processed += batch.length
        if (processed % 8000 < BATCH) {
            console.log(`  synced ${processed}/${records.length}...`)
        }
    }

    const totalRows = await db.execute(sql`SELECT count(*)::int AS count FROM catalog_books`)
    console.log(
        `Done in ${((Date.now() - started) / 1000).toFixed(1)}s. catalog_books rows: ${JSON.stringify(totalRows.rows?.[0] ?? totalRows)}`,
    )
}

main().catch((error) => {
    console.error(error)
    process.exit(1)
})
