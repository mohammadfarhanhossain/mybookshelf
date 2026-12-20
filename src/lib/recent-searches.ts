const STORAGE_KEY = "mybookshelf:recent-searches"
const MAX_ITEMS = 8

/**
 * Client-side rolling list of the reader's recent catalogue searches.
 * Used as an extra interest signal for AI shelf recommendations; never
 * contains anything sensitive. Safe to call on the server (returns []).
 */
export function getRecentSearches(): string[] {
    if (typeof window === "undefined") return []
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (!raw) return []
        const parsed: unknown = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        return parsed.filter((v): v is string => typeof v === "string" && v.trim().length >= 2).slice(0, MAX_ITEMS)
    } catch {
        return []
    }
}

export function recordRecentSearch(query: string): void {
    if (typeof window === "undefined") return
    const trimmed = query.trim()
    if (trimmed.length < 2) return
    try {
        const existing = getRecentSearches().filter((q) => q.toLowerCase() !== trimmed.toLowerCase())
        const next = [trimmed, ...existing].slice(0, MAX_ITEMS)
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
        // Storage may be unavailable (private mode / quota); search still works.
    }
}
