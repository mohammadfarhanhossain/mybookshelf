"use client"

import { useState, useEffect } from "react"
import { Sparkles, RefreshCw, Quote, Lightbulb, Compass, Clock, CheckCircle2, AlertCircle } from "lucide-react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getJourneyInsights, type JourneyInsight } from "@/app/actions/ai"
import { toast } from "sonner"

interface JourneyAiInsightsDialogProps {
    journeyId: string
    bookTitle?: string
    open: boolean
    onOpenChange: (open: boolean) => void
}

export function JourneyAiInsightsDialog({
    journeyId,
    bookTitle,
    open,
    onOpenChange,
}: JourneyAiInsightsDialogProps) {
    const [loading, setLoading] = useState(false)
    const [insight, setInsight] = useState<JourneyInsight | null>(null)
    const [fromCache, setFromCache] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const fetchInsights = async (forceRefresh = false) => {
        setLoading(true)
        setError(null)
        try {
            const result = await getJourneyInsights(journeyId, forceRefresh)
            if (result.success && result.data) {
                setInsight(result.data)
                setFromCache(!!result.fromCache)
                if (forceRefresh) {
                    toast.success("AI insights regenerated!")
                }
            } else {
                setError(result.error || "Failed to generate reading insights.")
            }
        } catch (err: any) {
            setError(err.message || "An unexpected error occurred.")
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (open && !insight && !loading && !error) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-when-opened flips loading synchronously by design
            fetchInsights(false)
        }
    }, [open, journeyId])

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <div className="flex items-center justify-between pr-4">
                        <div className="flex items-center gap-2">
                            <div className="p-2 bg-primary/10 rounded-full text-primary">
                                <Sparkles className="h-5 w-5" />
                            </div>
                            <DialogTitle className="text-xl">
                                AI Reading Insights
                            </DialogTitle>
                        </div>
                        {fromCache && (
                            <Badge variant="secondary" className="text-xs">
                                ⚡ Cached
                            </Badge>
                        )}
                    </div>
                    <DialogDescription>
                        {bookTitle ? `AI synthesis of your reading notes and thoughts for "${bookTitle}"` : "Synthesizing your reading journey themes, quotes, and takeaways."}
                    </DialogDescription>
                </DialogHeader>

                {loading ? (
                    <div className="py-12 flex flex-col items-center justify-center space-y-3">
                        <RefreshCw className="h-8 w-8 animate-spin text-primary" />
                        <p className="text-sm text-muted-foreground animate-pulse">
                            Claude is analyzing your journey notes and reflections...
                        </p>
                    </div>
                ) : error ? (
                    <div className="py-6 flex flex-col items-center text-center space-y-4">
                        <div className="p-3 bg-destructive/10 text-destructive rounded-full">
                            <AlertCircle className="h-6 w-6" />
                        </div>
                        <div className="space-y-1">
                            <h4 className="font-semibold text-sm">Could not generate insights</h4>
                            <p className="text-sm text-muted-foreground max-w-md">{error}</p>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => fetchInsights(true)}>
                            Try Again
                        </Button>
                    </div>
                ) : insight ? (
                    <div className="space-y-6 py-2">
                        {/* Summary */}
                        <div className="bg-muted/40 p-4 rounded-lg border border-border/60">
                            <h4 className="text-sm font-semibold flex items-center gap-2 text-foreground mb-2">
                                <Compass className="h-4 w-4 text-primary" />
                                Journey Summary
                            </h4>
                            <p className="text-sm text-muted-foreground leading-relaxed">
                                {insight.summary}
                            </p>
                        </div>

                        {/* Themes */}
                        {insight.themes && insight.themes.length > 0 && (
                            <div>
                                <h4 className="text-sm font-semibold flex items-center gap-2 text-foreground mb-2">
                                    <Lightbulb className="h-4 w-4 text-amber-500" />
                                    Key Themes
                                </h4>
                                <div className="flex flex-wrap gap-2">
                                    {insight.themes.map((theme, i) => (
                                        <Badge key={i} variant="outline" className="px-3 py-1 text-xs bg-background">
                                            {theme}
                                        </Badge>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Memorable Quotes / Passages */}
                        {insight.quotes && insight.quotes.length > 0 && (
                            <div>
                                <h4 className="text-sm font-semibold flex items-center gap-2 text-foreground mb-2">
                                    <Quote className="h-4 w-4 text-blue-500" />
                                    Highlighted Thoughts & Quotes
                                </h4>
                                <div className="space-y-2">
                                    {insight.quotes.map((quote, i) => (
                                        <blockquote
                                            key={i}
                                            className="border-l-2 border-primary/50 pl-3 py-1 italic text-xs text-muted-foreground bg-muted/20 rounded-r"
                                        >
                                            &ldquo;{quote}&rdquo;
                                        </blockquote>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Takeaways */}
                        {insight.takeaways && insight.takeaways.length > 0 && (
                            <div>
                                <h4 className="text-sm font-semibold flex items-center gap-2 text-foreground mb-2">
                                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                    Personal Takeaways
                                </h4>
                                <ul className="space-y-2">
                                    {insight.takeaways.map((takeaway, i) => (
                                        <li key={i} className="text-xs text-muted-foreground flex items-start gap-2">
                                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 mt-1.5 flex-shrink-0" />
                                            <span>{takeaway}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* Reading Pace Analysis */}
                        {insight.readingPaceAnalysis && (
                            <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/30 p-3 rounded border">
                                <Clock className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
                                <span>{insight.readingPaceAnalysis}</span>
                            </div>
                        )}

                        {/* Regenerate Action */}
                        <div className="pt-2 flex items-center justify-between border-t border-border/50 text-xs text-muted-foreground">
                            <span>Powered by Claude 3.5 Sonnet</span>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs flex items-center gap-1"
                                onClick={() => fetchInsights(true)}
                                disabled={loading}
                            >
                                <RefreshCw className="h-3 w-3" />
                                Regenerate
                            </Button>
                        </div>
                    </div>
                ) : null}
            </DialogContent>
        </Dialog>
    )
}
