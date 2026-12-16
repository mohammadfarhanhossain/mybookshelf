"use client"

import { useEffect } from "react"
import { captureException } from "@/lib/monitoring"
import { Button } from "@/components/ui/button"
import { AlertTriangle, RefreshCw } from "lucide-react"

export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string }
    reset: () => void
}) {
    useEffect(() => {
        captureException(error, { action: "global_error_boundary" })
    }, [error])

    return (
        <html lang="en">
            <body className="min-h-screen flex items-center justify-center bg-background p-4 text-foreground font-sans">
                <div className="max-w-md w-full p-6 rounded-2xl border bg-card text-center space-y-4 shadow-sm">
                    <div className="w-12 h-12 bg-destructive/10 text-destructive rounded-full flex items-center justify-center mx-auto">
                        <AlertTriangle className="h-6 w-6" />
                    </div>
                    <div className="space-y-1">
                        <h2 className="text-xl font-bold tracking-tight">Something went wrong</h2>
                        <p className="text-sm text-muted-foreground">
                            An unexpected error occurred. The incident has been logged.
                        </p>
                    </div>
                    {error?.digest && (
                        <p className="text-[11px] font-mono text-muted-foreground/60">
                            Error ID: {error.digest}
                        </p>
                    )}
                    <Button onClick={() => reset()} className="gap-2 w-full">
                        <RefreshCw className="h-4 w-4" />
                        Try again
                    </Button>
                </div>
            </body>
        </html>
    )
}
