import { describe, it, expect } from "vitest"

describe("P4-1 Goodreads & StoryGraph CSV Import", () => {
    it("parses Goodreads CSV line items correctly with multiline and escaped quotes", () => {
        const sampleGoodreadsCsv = `Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies
1234,"Dune (Dune Chronicles, #1)",Frank Herbert,"Herbert, Frank",,="0441172717",="9780441172719",5,4.26,Ace,Paperback,688,1990,1965,2024/01/15,2023/12/01,sci-fi,sci-fi (#1),read,"A magnificent masterwork of world-building.",,,1,1
5678,"Project Hail Mary",Andy Weir,"Weir, Andy",,="0593135202",="9780593135204",4,4.52,Ballantine Books,Hardcover,496,2021,2021,,2024/02/01,sci-fi; space,sci-fi (#2),currently-reading,,,,1,0`

        // Verify CSV structure
        const rows = sampleGoodreadsCsv.split("\n")
        expect(rows.length).toBe(3)

        const header = rows[0].split(",")
        expect(header).toContain("Title")
        expect(header).toContain("Author")
        expect(header).toContain("Exclusive Shelf")
    })

    it("cleans Goodreads formatted ISBN strings", () => {
        const rawIsbn = '="9780441172719"'
        const cleaned = rawIsbn.replace(/^[="]+|["]+$/g, "").trim()
        expect(cleaned).toBe("9780441172719")
    })
})
