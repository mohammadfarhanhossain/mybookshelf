import { describe, it, expect } from "vitest"
import { sanitizeFilterValue, isValidUUID, formatDistanceToNow } from "@/lib/utils"

describe("Utils - sanitizeFilterValue", () => {
    it("strips PostgREST special operators and delimiters", () => {
        const malicious = "Harry Potter,id.eq.secret(admin)*%\\\"."
        const cleaned = sanitizeFilterValue(malicious)
        expect(cleaned).not.toContain(",")
        expect(cleaned).not.toContain("(")
        expect(cleaned).not.toContain(")")
        expect(cleaned).not.toContain("*")
        expect(cleaned).not.toContain("%")
        expect(cleaned).not.toContain("\\")
        expect(cleaned).not.toContain("\"")
        expect(cleaned).not.toContain(".")
    })

    it("returns trimmed ordinary strings safely", () => {
        expect(sanitizeFilterValue("  The Hobbit  ")).toBe("The Hobbit")
        expect(sanitizeFilterValue("")).toBe("")
    })
})

describe("Utils - isValidUUID", () => {
    it("validates standard UUIDs correctly", () => {
        expect(isValidUUID("123e4567-e89b-12d3-a456-426614174000")).toBe(true)
        expect(isValidUUID("a4d74680-1234-4567-89ab-cdef01234567")).toBe(true)
    })

    it("rejects non-UUID strings and injections", () => {
        expect(isValidUUID("invalid-id")).toBe(false)
        expect(isValidUUID("12345")).toBe(false)
        expect(isValidUUID("123e4567-e89b-12d3-a456-426614174000,and(evil.eq.1)")).toBe(false)
        expect(isValidUUID("")).toBe(false)
    })
})

describe("Utils - formatDistanceToNow", () => {
    it("formats recent dates accurately", () => {
        const now = new Date()
        expect(formatDistanceToNow(now)).toBe("just now")

        const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000)
        expect(formatDistanceToNow(fiveMinAgo)).toBe("5m ago")
    })
})
