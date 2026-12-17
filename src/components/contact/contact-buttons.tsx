"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { ExternalLink, Facebook, Loader2, MessageCircle, MessageSquare } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { getOrCreateConversation } from "@/app/actions/messaging"
import { facebookHref, formatWhatsAppNumber, whatsAppHref } from "@/lib/contact"
import { cn } from "@/lib/utils"

interface ContactButtonsProps {
    userId: string
    name?: string | null
    whatsappNumber?: string | null
    facebookUrl?: string | null
    bookTitle?: string
    /** Show text labels next to icons (default true). */
    showLabels?: boolean
    size?: "sm" | "default" | "icon"
    className?: string
}

/**
 * Contact a reader about lending/borrowing a book: in-app message,
 * WhatsApp chat or Facebook profile. Only renders the channels that exist.
 */
export function ContactButtons({
    userId,
    name,
    whatsappNumber,
    facebookUrl,
    bookTitle,
    showLabels = true,
    size = "sm",
    className,
}: ContactButtonsProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()

    const waLink = whatsAppHref(
        whatsappNumber,
        bookTitle
            ? `হ্যালো${name ? ` ${name}` : ""}! MyBookShelf-এ "${bookTitle}" বইটি নিয়ে যোগাযোগ করছি।`
            : undefined,
    )
    const fbLink = facebookHref(facebookUrl)
    const waDisplay = formatWhatsAppNumber(whatsappNumber)

    const handleMessage = () => {
        startTransition(async () => {
            try {
                const { conversationId } = await getOrCreateConversation(userId)
                router.push(`/dashboard/messages/${conversationId}`)
            } catch (error: any) {
                toast.error(error?.message || "Could not open chat")
            }
        })
    }

    return (
        <div className={cn("flex flex-wrap items-center gap-2", className)}>
            {waLink && (
                <Button asChild variant="outline" size={size} title={waDisplay ? `WhatsApp: ${waDisplay}` : "WhatsApp"}>
                    <a href={waLink} target="_blank" rel="noopener noreferrer">
                        <MessageCircle className="h-4 w-4" />
                        {showLabels && <span className="ml-2">WhatsApp</span>}
                    </a>
                </Button>
            )}
            {fbLink && (
                <Button asChild variant="outline" size={size} title="Facebook profile">
                    <a href={fbLink} target="_blank" rel="noopener noreferrer">
                        <Facebook className="h-4 w-4" />
                        {showLabels && <span className="ml-2">Facebook</span>}
                        {size === "icon" && <ExternalLink className="sr-only" />}
                    </a>
                </Button>
            )}
            <Button
                variant="outline"
                size={size}
                onClick={handleMessage}
                disabled={isPending}
                title="Send an in-app message"
            >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquare className="h-4 w-4" />}
                {showLabels && <span className="ml-2">Message</span>}
            </Button>
        </div>
    )
}
