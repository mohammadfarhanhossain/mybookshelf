import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { db } from '@/lib/db'
import { aiInsights, aiUsage } from '@/lib/db/schema'
import { and, eq, gte, sql } from 'drizzle-orm'
import { ollamaChat } from '@/lib/ollama'

export interface LlmResult {
    ok: boolean
    text: string
    provider: 'ollama' | 'anthropic' | 'none'
    error?: string
}

/**
 * Local-first LLM text generation: tries configured local Ollama and then
 * optional Anthropic Claude. Never throws; callers use deterministic
 * catalogue fallbacks when `ok` is false.
 */
export async function generateLlmText(
    systemPrompt: string,
    userPrompt: string,
    maxTokens = 900,
    temperature = 0.4,
): Promise<LlmResult> {
    const ollama = await ollamaChat(
        [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
        ],
        { maxTokens, temperature, timeoutMs: 10000 },
    )
    if (ollama.ok && ollama.text) {
        return { ok: true, text: ollama.text, provider: 'ollama' }
    }

    if (process.env.ANTHROPIC_API_KEY) {
        try {
            const client = getAnthropicClient()
            const response = await client.messages.create({
                model: 'claude-3-5-haiku-20241022',
                max_tokens: maxTokens,
                system: systemPrompt,
                messages: [{ role: 'user', content: userPrompt }],
            })
            const block = response.content.find((b) => b.type === 'text')
            const text = block && block.type === 'text' ? block.text.trim() : ''
            if (text) return { ok: true, text, provider: 'anthropic' }
        } catch (error) {
            return {
                ok: false,
                text: '',
                provider: 'none',
                error: error instanceof Error ? error.message : 'LLM call failed',
            }
        }
    }

    return { ok: false, text: '', provider: 'none', error: ollama.error || 'No LLM provider available' }
}

let anthropicClientInstance: Anthropic | null = null

export function getAnthropicClient(): Anthropic {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) {
        throw new Error('ANTHROPIC_API_KEY environment variable is not configured.')
    }
    if (!anthropicClientInstance) {
        anthropicClientInstance = new Anthropic({
            apiKey,
        })
    }
    return anthropicClientInstance
}

/**
 * Checks if user is within their daily AI usage rate limit.
 * Limits are measured per calendar day in UTC.
 */
export async function checkAiRateLimit(
    userId: string,
    feature: string,
    dailyLimit = 15
): Promise<{ allowed: boolean; remaining: number; count: number }> {
    const startOfDay = new Date()
    startOfDay.setUTCHours(0, 0, 0, 0)

    try {
        const rows = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(aiUsage)
            .where(
                and(
                    eq(aiUsage.userId, userId),
                    eq(aiUsage.feature, feature),
                    gte(aiUsage.createdAt, startOfDay)
                )
            )

        const currentCount = rows[0]?.count ?? 0
        const remaining = Math.max(0, dailyLimit - currentCount)
        return {
            allowed: currentCount < dailyLimit,
            remaining,
            count: currentCount,
        }
    } catch (error) {
        console.error('Error checking AI rate limit:', error)
        return { allowed: true, remaining: 1, count: 0 }
    }
}

/**
 * Fetches cached AI insight for an entity if available.
 */
export async function getCachedInsight<T = unknown>(
    ownerId: string,
    kind: string,
    refId: string
): Promise<T | null> {
    try {
        const rows = await db
            .select({ content: aiInsights.content })
            .from(aiInsights)
            .where(
                and(
                    eq(aiInsights.ownerId, ownerId),
                    eq(aiInsights.kind, kind),
                    eq(aiInsights.refId, refId)
                )
            )
            .limit(1)

        if (!rows.length) {
            return null
        }

        return rows[0].content as T
    } catch (error) {
        console.error('Error fetching cached AI insight:', error)
        return null
    }
}

/**
 * Saves generated AI insight and logs usage.
 */
export async function saveInsightAndUsage(
    ownerId: string,
    kind: string,
    refId: string,
    content: unknown,
    feature: string
): Promise<void> {
    try {
        await db
            .insert(aiInsights)
            .values({
                ownerId,
                kind,
                refId,
                content: content as any,
                createdAt: new Date(),
            })
            .onConflictDoUpdate({
                target: [aiInsights.ownerId, aiInsights.kind, aiInsights.refId],
                set: {
                    content: content as any,
                    createdAt: new Date(),
                },
            })
    } catch (insightError) {
        console.error('Error saving AI insight cache:', insightError)
    }

    try {
        await db.insert(aiUsage).values({
            userId: ownerId,
            feature,
            createdAt: new Date(),
        })
    } catch (usageError) {
        console.error('Error saving AI usage event:', usageError)
    }
}
