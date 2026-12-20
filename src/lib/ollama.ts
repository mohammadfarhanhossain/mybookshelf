import "server-only"

/**
 * Local Ollama chat helper (free, runs on the owner's machine by default).
 * Gracefully fails when Ollama is not running so callers can fall back to
 * deterministic catalogue answers — no paid API is required.
 */

export interface OllamaMessage {
    role: "system" | "user" | "assistant"
    content: string
}

export interface OllamaConfig {
    enabled: boolean
    baseUrl: string
    model: string
}

export function getOllamaConfig(): OllamaConfig {
    const baseUrl = (process.env.OLLAMA_URL || "http://localhost:11434").replace(/\/+$/, "")
    const model = process.env.OLLAMA_MODEL || "qwen2.5:3b"
    // Enabled by default; set ENABLE_LOCAL_OLLAMA=false to skip Ollama entirely.
    const enabled = (process.env.ENABLE_LOCAL_OLLAMA || "true").toLowerCase() !== "false"
    return { enabled, baseUrl, model }
}

export async function ollamaChat(
    messages: OllamaMessage[],
    options: { temperature?: number; maxTokens?: number; timeoutMs?: number; model?: string } = {},
): Promise<{ ok: boolean; text?: string; error?: string }> {
    const cfg = getOllamaConfig()
    if (!cfg.enabled) return { ok: false, error: "Ollama disabled" }
    const timeoutMs = options.timeoutMs ?? 9000
    try {
        const res = await fetch(`${cfg.baseUrl}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model: options.model || cfg.model,
                messages,
                stream: false,
                options: {
                    temperature: options.temperature ?? 0.4,
                    num_predict: options.maxTokens ?? 512,
                },
            }),
            signal: AbortSignal.timeout(timeoutMs),
            cache: "no-store",
        })
        if (!res.ok) return { ok: false, error: `Ollama HTTP ${res.status}` }
        const data = (await res.json()) as { message?: { content?: string } }
        const text = (data?.message?.content || "").trim()
        if (!text) return { ok: false, error: "Empty Ollama response" }
        return { ok: true, text }
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Ollama unavailable" }
    }
}

/** Extracts a JSON object from an LLM reply that may be fenced or wrapped in prose. */
export function extractJsonObject<T = unknown>(text: string): T | null {
    if (!text) return null
    let cleaned = text.trim()
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim()
    try {
        return JSON.parse(cleaned) as T
    } catch {
        const start = cleaned.indexOf("{")
        const end = cleaned.lastIndexOf("}")
        if (start >= 0 && end > start) {
            try {
                return JSON.parse(cleaned.slice(start, end + 1)) as T
            } catch {
                return null
            }
        }
        return null
    }
}
