import { describe, it, expect } from "vitest"

describe("P3 AI Features - Response Processing & Parsing", () => {
    it("safely extracts JSON from markdown-fenced Claude output", () => {
        const rawJsonOutput = `\`\`\`json
{
  "summary": "An insightful exploration of speculative biology and deep time.",
  "themes": ["Evolution", "Longevity", "Hubris"],
  "quotes": ["To see the world in a grain of sand."],
  "takeaways": ["Patience in nature."],
  "readingPaceAnalysis": "Consistent reading speed."
}
\`\`\``

        let cleaned = rawJsonOutput.trim()
        if (cleaned.startsWith("```json")) {
            cleaned = cleaned.replace(/^```json/, "").replace(/```$/, "").trim()
        }

        const parsed = JSON.parse(cleaned)
        expect(parsed.themes).toHaveLength(3)
        expect(parsed.quotes[0]).toBe("To see the world in a grain of sand.")
        expect(parsed.summary).toContain("speculative biology")
    })

    it("handles plain JSON without code fences", () => {
        const plainJson = JSON.stringify({
            basedOn: ["Dune"],
            recommendations: [
                {
                    title: "Foundation",
                    author: "Isaac Asimov",
                    genre: "Sci-Fi",
                    reason: "Expansive galactic scale and sociopolitical themes."
                }
            ]
        })

        const parsed = JSON.parse(plainJson)
        expect(parsed.basedOn).toEqual(["Dune"])
        expect(parsed.recommendations[0].title).toBe("Foundation")
    })
})
