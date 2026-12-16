"use client"

import { useEffect, useState } from "react"
import { Search, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

type Suggestion = {
    id?: string
    title?: string
    book_name?: string
    author?: string
    author_name?: string
    isbn?: string
    publisher?: string
    publisher_name?: string
    price?: number
    store?: string
    url?: string
    image?: string
    image_url?: string
    cover_image?: string
    genre?: string
    subject?: string
}

export function BoipokaBookPicker({ onSelect }: { onSelect: (book: Suggestion) => void }) {
    const [query, setQuery] = useState("")
    const [items, setItems] = useState<Suggestion[]>([])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState("")

    useEffect(() => {
        const value = query.trim()
        if (!value) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- clearing stale results when the query is emptied
            setItems([])
            return
        }
        const timer = window.setTimeout(async () => {
            setLoading(true)
            setError("")
            try {
                const res = await fetch(`/api/boipoka?action=suggest&q=${encodeURIComponent(value)}&limit=8`)
                const data = await res.json()
                if (!res.ok) throw new Error(data.error || "Catalogue search failed")
                setItems(data.suggestions || [])
            } catch (err) {
                setError(err instanceof Error ? err.message : "Catalogue search failed")
                setItems([])
            } finally {
                setLoading(false)
            }
        }, 350)
        return () => window.clearTimeout(timer)
    }, [query])

    return (
        <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
                <div>
                    <p className="font-medium">Select from BoiPoka catalogue</p>
                    <p className="text-xs text-muted-foreground">Search the unique book catalogue first, or fill the form manually below.</p>
                </div>
                {query && <Button type="button" variant="ghost" size="icon" onClick={() => setQuery("")} aria-label="Clear search"><X className="h-4 w-4" /></Button>}
            </div>
            <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title or author..." />
            </div>
            {loading && <p className="text-xs text-muted-foreground">Searching catalogue…</p>}
            {error && <p className="text-xs text-destructive">{error}</p>}
            {items.length > 0 && (
                <div className="space-y-2">
                    {items.map((item, index) => {
                        const title = item.title || item.book_name || "Untitled book"
                        const image =
                            item.image ||
                            item.image_url ||
                            item.cover_image ||
                            (item.id ? `/api/boipoka?action=cover&id=${item.id}` : undefined)
                        const meta = [
                            item.author || item.author_name,
                            item.publisher || item.publisher_name,
                            item.price ? `৳${item.price}` : null,
                            item.store,
                        ]
                            .filter(Boolean)
                            .join(" • ")
                        return (
                            <button key={`${title}-${index}`} type="button" onClick={() => { onSelect(item); setQuery(title); setItems([]) }} className="flex w-full items-center gap-3 rounded-md border bg-background p-2 text-left hover:bg-accent">
                                {image ? <img src={image} alt="" className="h-12 w-9 rounded object-cover" /> : <div className="flex h-12 w-9 items-center justify-center rounded bg-muted text-xs">📖</div>}
                                <span className="min-w-0"><span className="block truncate text-sm font-medium">{title}</span><span className="block truncate text-xs text-muted-foreground">{meta || "Unknown author"}</span></span>
                            </button>
                        )
                    })}
                </div>
            )}
            {!loading && query.trim() && !items.length && !error && <p className="text-xs text-muted-foreground">No catalogue match. You can add the book manually below.</p>}
        </div>
    )
}
