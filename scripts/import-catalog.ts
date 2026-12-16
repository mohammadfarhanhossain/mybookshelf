/**
 * Import the BoiPoka master book catalogue CSV into `catalog_books`.
 *
 * Usage (from repo root):  pnpm exec tsx scripts/import-catalog.ts
 * CSV path: $BOIPOKA_CATALOG_CSV or ../boipoka ai/master_combined_catalog.csv
 * Env: DATABASE_URL from .env.local (see drizzle.config.ts).
 *
 * Snapshot semantics: the table is truncated and re-imported, so re-running
 * refreshes the catalogue. Afterwards trigram indexes are (re)created for
 * ILIKE search.
 */
import { config } from "dotenv"
import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"

config({ path: ".env.local" })

const CSV_PATH =
    process.env.BOIPOKA_CATALOG_CSV ||
    resolve(process.cwd(), "..", "boipoka ai", "master_combined_catalog.csv")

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

function parsePrice(raw: string | undefined): number | null {
    if (!raw) return null
    const digits = raw.replace(/[^0-9]/g, "")
    if (!digits) return null
    const value = Number.parseInt(digits, 10)
    return Number.isNaN(value) ? null : value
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

    console.log(`Reading catalogue CSV: ${CSV_PATH}`)
    const text = await readFile(CSV_PATH, "utf8")
    const records = parseCsv(text)
    console.log(`Parsed ${records.length} catalogue rows`)

    const sqlClient = neon(connectionString)
    const db = drizzle(sqlClient, { schema })

    console.log("Truncating catalog_books...")
    await db.execute(sql`TRUNCATE TABLE catalog_books`)

    const BATCH = 500
    let inserted = 0
    for (let i = 0; i < records.length; i += BATCH) {
        const batch = records
            .slice(i, i + BATCH)
            .map((r) => ({
                title: (r.book_name || "").trim(),
                author: (r.author_name || "").trim() || null,
                publisher: (r.publisher_name || "").trim() || null,
                subject: (r.subject_name || "").trim() || null,
                price: parsePrice(r.price),
                imageUrl: (r.image_url || "").trim() || null,
            }))
            .filter((r) => r.title.length > 0)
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
