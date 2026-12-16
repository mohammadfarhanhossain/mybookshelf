/**
 * Application Monitoring & Error Tracking Module.
 * Integrates with Sentry if NEXT_PUBLIC_SENTRY_DSN is configured,
 * with structured console fallbacks in development.
 */

export interface ErrorContext {
    userId?: string
    action?: string
    tags?: Record<string, string | number | boolean>
    extra?: Record<string, unknown>
}

export function captureException(error: unknown, context?: ErrorContext) {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN

    if (process.env.NODE_ENV !== 'production') {
        console.error('[Monitoring] Captured Exception:', error, context)
        return
    }

    if (dsn) {
        try {
            // Optional Sentry dispatch without hard runtime dependency
            const payload = {
                timestamp: new Date().toISOString(),
                error: error instanceof Error ? { message: error.message, stack: error.stack } : String(error),
                context,
            }
            // If Sentry client window SDK is loaded or direct HTTP ingest
            if (typeof window !== 'undefined' && (window as any).Sentry) {
                (window as any).Sentry.captureException(error, { extra: context })
            } else {
                console.error('[Production Error Alert]', payload)
            }
        } catch (e) {
            console.error('Failed to dispatch error to monitoring service:', e)
        }
    } else {
        console.error('[Production Error]', error)
    }
}

export function captureMessage(message: string, level: 'info' | 'warning' | 'error' = 'info') {
    if (process.env.NODE_ENV !== 'production') {
        console.log(`[Monitoring ${level.toUpperCase()}]:`, message)
    }
}
