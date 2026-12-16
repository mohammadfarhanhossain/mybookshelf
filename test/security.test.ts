import { describe, it, expect } from "vitest"
import { sanitizeFilterValue, isValidUUID } from "@/lib/utils"

describe("P0-5 Security - Filter Injection Prevention", () => {
    it("neutralizes SQL and PostgREST filter breakouts", () => {
        const payload1 = "a,user_id.eq.x"
        expect(sanitizeFilterValue(payload1)).toBe("auser_ideqx")

        const payload2 = "test)or(1=1"
        expect(sanitizeFilterValue(payload2)).toBe("testor1=1")
    })

    it("ensures foreign key parameters are strict UUIDs", () => {
        const maliciousId = "550e8400-e29b-41d4-a716-446655440000; DROP TABLE books;--"
        expect(isValidUUID(maliciousId)).toBe(false)
    })
})
