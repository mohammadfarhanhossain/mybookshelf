/**
 * Helpers for optional lender/borrower contact details on profiles.
 * Kept dependency-free so both client forms and server actions can use them.
 */

export function normalizeWhatsAppNumber(raw: string | null | undefined): string | null {
    if (!raw) return null
    let value = raw.trim()
    if (!value) return null
    // Strip formatting characters people commonly type.
    value = value.replace(/[\s\-().]/g, "")
    if (!/^\+?\d{10,15}$/.test(value)) return null

    // Normalize common Bangladeshi formats to E.164 (+8801XXXXXXXXX).
    if (/^01\d{9}$/.test(value)) return `+880${value.slice(1)}`
    if (/^8801\d{9}$/.test(value)) return `+${value}`
    if (/^\+8801\d{9}$/.test(value)) return value
    return value.startsWith("+") ? value : `+${value}`
}

export function isValidWhatsAppNumber(raw: string | null | undefined): boolean {
    if (!raw || !raw.trim()) return true
    return normalizeWhatsAppNumber(raw) !== null
}

/** Returns a display-friendly number (keeps the +country prefix). */
export function formatWhatsAppNumber(raw: string | null | undefined): string {
    return normalizeWhatsAppNumber(raw) ?? (raw ?? "").trim()
}

export function normalizeFacebookUrl(raw: string | null | undefined): string | null {
    if (!raw) return null
    let value = raw.trim()
    if (!value) return null
    if (!/^https?:\/\//i.test(value)) value = `https://${value}`
    try {
        const url = new URL(value)
        const host = url.hostname.toLowerCase().replace(/^(www|m|web)\./, "")
        if (!["facebook.com", "fb.com", "fb.me"].includes(host)) return null
        if (url.protocol !== "https:" && url.protocol !== "http:") return null
        return url.toString().replace(/\/$/, "")
    } catch {
        return null
    }
}

export function isValidFacebookUrl(raw: string | null | undefined): boolean {
    if (!raw || !raw.trim()) return true
    return normalizeFacebookUrl(raw) !== null
}

export function whatsAppHref(raw: string | null | undefined, message?: string): string | null {
    const normalized = normalizeWhatsAppNumber(raw)
    if (!normalized) return null
    const digits = normalized.replace(/\D/g, "")
    const text = message ? `?text=${encodeURIComponent(message)}` : ""
    return `https://wa.me/${digits}${text}`
}

export function facebookHref(raw: string | null | undefined): string | null {
    return normalizeFacebookUrl(raw)
}
