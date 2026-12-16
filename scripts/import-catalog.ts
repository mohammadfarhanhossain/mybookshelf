/**
 * Import the BoiPoka master book catalogue into `catalog_books`.
 *
 * Usage (from repo root):  pnpm exec tsx scripts/import-catalog.ts
 * Sources (first found wins):
 *   1. BoiPoka SQLite catalogue ($BOIPOKA_CATALOG_DB or
 *      ../boipoka ai/catalog_fts.sqlite3) — books table enriched with the
 *      lowest-price store offer (store/url) from master_store_catalog and
 *      covers from the sibling book_images.sqlite3 when present.
 *   2. Master CSV ($BOIPOKA_CATALOG_CSV or
 *      ../boipoka ai/master_combined_catalog.csv).
 * Env: DATABASE_URL from .env.local (see drizzle.config.ts).
 *
 * Snapshot semantics: the table is truncated and re-imported, so re-running
 * refreshes the catalogue. Afterwards trigram indexes are (re)created for
 * ILIKE search.
 */
import { config } from "dotenv"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"

config({ path: ".env.local" })

const CATALOG_DB =
    process.env.BOIPOKA_CATALOG_DB ||
    resolve(process.cwd(), "..", "boipoka ai", "catalog_fts.sqlite3")
const IMAGES_DB = join(dirname(CATALOG_DB), "book_images.sqlite3")
const CSV_PATH =
    process.env.BOIPOKA_CATALOG_CSV ||
    resolve(process.cwd(), "..", "boipoka ai", "master_combined_catalog.csv")

type CatalogRecord = {
    title: string
    author: string | null
    publisher: string | null
    subject: string | null
    price: number | null
    imageUrl: string | null
    store: string | null
    url: string | null
}

/** Minimal RFC4180 CSV parser (handles quoted fields and CRLF). */
function parseCsv(text: string): Record<string, string>[] {
    const rows: string[][] = []
    let field = ""
    let row: string[] = []
    let inQuotes = false

    const pushField = () => {
        row.push(field)
        field = ""
    }
    const pushRow = () => {
        pushField()
        rows.push(row)
        row = []
    }

    for (let i = 0; i < text.length; i++) {
        const ch = text[i]
        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"'
                    i++
                } else {
                    inQuotes = false
                }
            } else {
                field += ch
            }
        } else if (ch === '"') {
            inQuotes = true
        } else if (ch === ",") {
            pushField()
        } else if (ch === "\n") {
            pushRow()
        } else if (ch !== "\r") {
            field += ch
        }
    }
    if (field.length > 0 || row.length > 0) pushRow()

    const [header, ...dataRows] = rows
    return dataRows
        .filter((r) => r.length === header.length)
        .map((r) => Object.fromEntries(header.map((key, idx) => [key.trim(), r[idx] ?? ""])))
}

function parsePrice(raw: string | number | null | undefined): number | null {
    if (raw == null) return null
    if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : null
    const digits = raw.replace(/[^0-9]/g, "")
    if (!digits) return null
    const value = Number.parseInt(digits, 10)
    return Number.isNaN(value) ? null : value
}

function clean(value: unknown): string | null {
    const text = typeof value === "string" ? value.trim() : ""
    return text.length > 0 ? text : null
}

async function loadFromSqlite(): Promise<CatalogRecord[]> {
    const { DatabaseSync } = await import("node:sqlite")
    const db = new DatabaseSync(CATALOG_DB, { readOnly: true })

    type BookRow = {
        book_name: string
        author_name: string | null
        publisher_name: string | null
        subject_name: string | null
        price: number | null
        image_url: string | null
        norm_name: string | null
    }
    type OfferRow = { norm_name: string; store: string | null; url: string | null; price: number | null }

    const books = db.prepare(
        "SELECT book_name, author_name, publisher_name, subject_name, price, image_url, norm_name FROM books",
    ).all() as unknown as BookRow[]

    // Lowest-price offer (with URL) per normalized title. Keys are
    // lowercased: books.norm_name preserves case ("The Great Gatsby")
    // while master_store_catalog.norm_name is lowercase ("the great gatsby").
    const normKey = (value: string) => value.trim().toLowerCase()
    const bestOffer = new Map<string, OfferRow>()
    const offers = db.prepare(
        "SELECT norm_name, store, url, price FROM master_store_catalog WHERE norm_name != ''",
    ).all() as unknown as OfferRow[]
    for (const offer of offers) {
        const key = normKey(offer.norm_name)
        const current = bestOffer.get(key)
        const offerPrice = parsePrice(offer.price)
        const currentPrice = current ? parsePrice(current.price) : null
        const better =
            !current ||
            (offer.url && !current.url) ||
            (offerPrice != null && (currentPrice == null || offerPrice < currentPrice))
        if (better) bestOffer.set(key, offer)
    }

    const covers = new Map<string, string>()
    if (existsSync(IMAGES_DB)) {
        const imagesDb = new DatabaseSync(IMAGES_DB, { readOnly: true })
        const coverRows = imagesDb
            .prepare("SELECT title_norm, image_url FROM book_covers WHERE image_url != ''")
            .all() as unknown as { title_norm: string; image_url: string }[]
        for (const cover of coverRows) {
            if (cover.title_norm && cover.image_url) {
                covers.set(normKey(cover.title_norm), cover.image_url)
            }
        }
        imagesDb.close()
    }

    const records: CatalogRecord[] = []
    for (const book of books) {
        const title = clean(book.book_name)
        if (!title) continue
        const norm = normKey(clean(book.norm_name) ?? title)
        const offer = bestOffer.get(norm)
        records.push({
            title,
            author: clean(book.author_name),
            publisher: clean(book.publisher_name),
            subject: clean(book.subject_name),
            price: parsePrice(book.price) ?? parsePrice(offer?.price),
            imageUrl: clean(book.image_url) ?? covers.get(norm) ?? null,
            store: clean(offer?.store),
            url: clean(offer?.url),
        })
    }
    db.close()
    return records
}

async function loadFromCsv(): Promise<CatalogRecord[]> {
    const text = await readFile(CSV_PATH, "utf8")
    return parseCsv(text)
        .map((r) => ({
            title: (r.book_name || "").trim(),
            author: clean(r.author_name),
            publisher: clean(r.publisher_name),
            subject: clean(r.subject_name),
            price: parsePrice(r.price),
            imageUrl: clean(r.image_url),
            store: null,
            url: null,
        }))
        .filter((r) => r.title.length > 0)
}

async function main() {
    const [{ neon }, { drizzle }, { sql }, schema] = await Promise.all([
        import("@neondatabase/serverless"),
        import("drizzle-orm/neon-http"),
        import("drizzle-orm"),
        import("../src/lib/db/schema"),
    ])

    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
        throw new Error("DATABASE_URL is not set (expected in .env.local)")
    }

    let records: CatalogRecord[]
    if (existsSync(CATALOG_DB)) {
        console.log(`Reading catalogue from SQLite: ${CATALOG_DB}`)
        records = await loadFromSqlite()
    } else {
        console.log(`SQLite catalogue not found, reading CSV: ${CSV_PATH}`)
        records = await loadFromCsv()
    }
    console.log(`Parsed ${records.length} catalogue rows`)

    const sqlClient = neon(connectionString)
    const db = drizzle(sqlClient, { schema })

    console.log("Truncating catalog_books...")
    await db.execute(sql`TRUNCATE TABLE catalog_books`)

    const BATCH = 500
    let inserted = 0
    for (let i = 0; i < records.length; i += BATCH) {
        const batch = records.slice(i, i + BATCH)
        if (batch.length === 0) continue
        await db.insert(schema.catalogBooks).values(batch)
        inserted += batch.length
        if (inserted % 20000 < BATCH) {
            console.log(`  inserted ${inserted}...`)
        }
    }

    console.log("Creating trigram search indexes...")
    await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`)
    await db.execute(
        sql`CREATE INDEX IF NOT EXISTS idx_catalog_title_trgm ON catalog_books USING gin (title gin_trgm_ops)`,
    )
    await db.execute(
        sql`CREATE INDEX IF NOT EXISTS idx_catalog_author_trgm ON catalog_books USING gin (author gin_trgm_ops)`,
    )

    console.log(`Done. catalog_books rows: ${inserted}`)
}

main().catch((error) => {
    console.error(error)
    process.exit(1)
})
