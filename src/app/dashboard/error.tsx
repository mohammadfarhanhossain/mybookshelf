"use client"

import { useEffect } from "react"
import { captureException } from "@/lib/monitoring"
import { Button } from "@/components/ui/button"
import { AlertCircle, RotateCcw } from "lucide-react"

export default function DashboardError({
    error,
    reset,
}: {
    error: Error & { digest?: string }
    reset: () => void
}) {
    useEffect(() => {
        captureException(error, { action: "dashboard_error_boundary" })
    }, [error])

    return (
        <div className="min-h-[400px] flex items-center justify-center p-6">
            <div className="max-w-md w-full p-6 rounded-2xl border bg-card text-center space-y-4 shadow-sm">
                <div className="w-12 h-12 bg-destructive/10 text-destructive rounded-full flex items-center justify-center mx-auto">
                    <AlertCircle className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                    <h3 className="text-lg font-bold">Failed to load dashboard data</h3>
                    <p className="text-sm text-muted-foreground">
                        {error.message || "An unexpected error occurred while loading this section."}
                    </p>
                </div>
                <div className="flex justify-center pt-2">
                    <Button onClick={() => reset()} variant="outline" className="gap-1.5">
                        <RotateCcw className="h-4 w-4" />
                        Reload Section
                    </Button>
                </div>
            </div>
        </div>
    )
}
