"use client"

import { useState } from "react"
import { Share2, Check, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"

interface ShareProfileButtonProps {
    username: string
    title?: string
}

export function ShareProfileButton({ username, title }: ShareProfileButtonProps) {
    const [copied, setCopied] = useState(false)

    const handleShare = async () => {
        const url = `${window.location.origin}/p/${encodeURIComponent(username)}`
        
        // Use Web Share API if supported on mobile
        if (navigator.share) {
            try {
                await navigator.share({
                    title: title || `${username}'s Bookshelf`,
                    text: `Check out ${username}'s bookshelf and reading list on MyBookshelf!`,
                    url,
                })
                return
            } catch (err) {
                // User cancelled or unsupported, fallback to clipboard
            }
        }

        try {
            await navigator.clipboard.writeText(url)
            setCopied(true)
            toast.success("Profile link copied to clipboard!")
            setTimeout(() => setCopied(false), 2500)
        } catch {
            toast.error("Could not copy link to clipboard.")
        }
    }

    return (
        <Button
            variant="outline"
            size="sm"
            onClick={handleShare}
            className="gap-1.5 h-9"
        >
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Share2 className="h-4 w-4" />}
            <span>{copied ? "Link Copied" : "Share Shelf"}</span>
        </Button>
    )
}
