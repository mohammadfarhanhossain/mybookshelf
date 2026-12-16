"use client"

import { useState, useEffect } from "react"
import { Sparkles, RefreshCw, BookOpen, AlertCircle, BookmarkPlus } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { getAiShelfRecommendations, type ShelfRecommendationsData } from "@/app/actions/ai"
import { toast } from "sonner"
import Link from "next/link"

export function AiShelfRecommendationsSection() {
    const [loading, setLoading] = useState(false)
    const [data, setData] = useState<ShelfRecommendationsData | null>(null)
    const [fromCache, setFromCache] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [remaining, setRemaining] = useState<number | undefined>(undefined)

    const fetchRecommendations = async (forceRefresh = false) => {
        setLoading(true)
        setError(null)
        try {
            const result = await getAiShelfRecommendations(forceRefresh)
            if (result.success && result.data) {
                setData(result.data)
                setFromCache(!!result.fromCache)
                setRemaining(result.rateLimitRemaining)
                if (forceRefresh) {
                    toast.success("AI recommendations refreshed!")
                }
            } else {
                // Fallback to local BoiPoka AI Knowledge Graph when Claude/DB is not configured
                const bpRes = await fetch("/api/boipoka?action=recommend&limit=6")
                const bpJson = await bpRes.json()
                if (bpRes.ok && Array.isArray(bpJson?.recommendations) && bpJson.recommendations.length > 0) {
                    setData({
                        recommendations: bpJson.recommendations.map((r: any) => ({
                            title: r.title,
                            author: r.author || "জনপ্রিয় লেখক",
                            reason: r.reason || `${r.store || "বুকশপ"} • ৳${r.price || ""}`,
                            genre: r.subject || "বাংলা বই",
                        })),
                    } as ShelfRecommendationsData)
                    setFromCache(false)
                    setError(null)
                } else {
                    setError(result.error || "Could not generate recommendations.")
                }
            }
        } catch (err: any) {
            setError(err.message || "Failed to load recommendations.")
        } finally {
            setLoading(false)
        }
    }

    // Auto-fetch on mount (will load from cache instantly if available)
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount flips loading synchronously by design
        fetchRecommendations(false)
    }, [])

    return (
        <Card className="border-primary/20 bg-gradient-to-br from-card to-primary/[0.03]">
            <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-primary/10 rounded-lg text-primary">
                            <Sparkles className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <CardTitle className="text-xl">AI Shelf Recommendations</CardTitle>
                                {fromCache && (
                                    <Badge variant="secondary" className="text-xs">
                                        ⚡ Cached
                                    </Badge>
                                )}
                            </div>
                            <CardDescription>
                                Tailored book picks curated by Claude based on your rated & completed books
                            </CardDescription>
                        </div>
                    </div>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => fetchRecommendations(true)}
                        disabled={loading}
                        className="self-start sm:self-auto gap-1.5"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                        {loading ? "Curating..." : "Refresh Picks"}
                    </Button>
                </div>
            </CardHeader>
            <CardContent>
                {loading ? (
                    <div className="py-8 flex flex-col items-center justify-center space-y-2 text-center">
                        <RefreshCw className="h-6 w-6 animate-spin text-primary" />
                        <p className="text-sm text-muted-foreground animate-pulse">
                            Claude is analyzing your bookshelf and crafting tailored recommendations...
                        </p>
                    </div>
                ) : error ? (
                    <div className="py-4 px-3 bg-muted/40 rounded-lg border flex items-start gap-3">
                        <AlertCircle className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                        <div className="space-y-1">
                            <p className="text-sm font-medium">{error}</p>
                            <p className="text-xs text-muted-foreground">
                                Rate books on your shelf with 4+ stars or mark them as read to give the AI more context.
                            </p>
                        </div>
                    </div>
                ) : data?.recommendations && data.recommendations.length > 0 ? (
                    <div className="space-y-4">
                        {data.basedOn && data.basedOn.length > 0 && (
                            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5 pb-1">
                                <span>Inspired by:</span>
                                {data.basedOn.map((title, i) => (
                                    <Badge key={i} variant="outline" className="text-xs font-normal">
                                        {title}
                                    </Badge>
                                ))}
                            </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                            {data.recommendations.map((book, idx) => (
                                <div
                                    key={idx}
                                    className="p-3.5 rounded-lg border bg-card/60 hover:bg-card hover:shadow-sm transition flex flex-col justify-between space-y-2"
                                >
                                    <div>
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="font-semibold text-sm line-clamp-1">{book.title}</div>
                                            {book.genre && (
                                                <Badge variant="secondary" className="text-[10px] uppercase tracking-wider shrink-0">
                                                    {book.genre}
                                                </Badge>
                                            )}
                                        </div>
                                        <div className="text-xs text-muted-foreground font-medium mb-1.5">
                                            by {book.author}
                                        </div>
                                        <p className="text-xs text-muted-foreground leading-relaxed">
                                            {book.reason}
                                        </p>
                                    </div>
                                    <div className="pt-2 border-t border-border/40 flex justify-end">
                                        <Button
                                            asChild
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 text-xs gap-1 text-primary hover:text-primary"
                                        >
                                            <Link href={`/dashboard/search?q=${encodeURIComponent(book.title)}`}>
                                                <BookOpen className="h-3 w-3" />
                                                Find in Library
                                            </Link>
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {remaining !== undefined && (
                            <p className="text-[11px] text-muted-foreground text-right pt-1">
                                {remaining} recommendation refreshes remaining today
                            </p>
                        )}
                    </div>
                ) : null}
            </CardContent>
        </Card>
    )
}
