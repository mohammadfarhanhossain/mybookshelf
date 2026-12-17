"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
    acceptCounterOffer,
    cancelBorrowRequest,
    confirmPickup,
    confirmReturn,
    initiateReturn,
    respondToBorrowRequest,
} from "@/app/actions/borrow"

interface RequestActionsProps {
    requestId: string
    role: "owner" | "borrower"
    status: string
    proposedDuration: number
    counterDuration?: number | null
}

export function RequestActions({
    requestId,
    role,
    status,
    proposedDuration,
    counterDuration,
}: RequestActionsProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const [showCounter, setShowCounter] = useState(false)
    const [counterDays, setCounterDays] = useState(String(counterDuration || proposedDuration || 14))
    const [counterMessage, setCounterMessage] = useState("")

    const run = (fn: () => Promise<unknown>, successMessage: string) => {
        startTransition(async () => {
            try {
                await fn()
                toast.success(successMessage)
                setShowCounter(false)
                router.refresh()
            } catch (error: any) {
                toast.error(error?.message || "Action failed")
            }
        })
    }

    const buttons: React.ReactNode[] = []

    if (role === "owner" && status === "pending") {
        buttons.push(
            <Button
                key="accept"
                disabled={isPending}
                onClick={() => run(() => respondToBorrowRequest(requestId, "accept"), "Request accepted — arrange pickup with the borrower.")}
            >
                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Accept request
            </Button>,
            <Button
                key="counter"
                variant="outline"
                disabled={isPending}
                onClick={() => setShowCounter((v) => !v)}
            >
                Counter offer
            </Button>,
            <Button
                key="decline"
                variant="destructive"
                disabled={isPending}
                onClick={() => run(() => respondToBorrowRequest(requestId, "decline"), "Request declined.")}
            >
                Decline
            </Button>,
        )
    }

    if (role === "owner" && status === "accepted") {
        buttons.push(
            <Button
                key="pickup"
                disabled={isPending}
                onClick={() => run(() => confirmPickup(requestId), "Pickup confirmed — the book is now marked as lent out.")}
            >
                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirm pickup / handover
            </Button>,
        )
    }

    if (role === "owner" && status === "return_pending") {
        buttons.push(
            <Button
                key="returned"
                disabled={isPending}
                onClick={() => run(() => confirmReturn(requestId, true), "Return confirmed. The book is available again.")}
            >
                Confirm book returned
            </Button>,
            <Button
                key="issue"
                variant="destructive"
                disabled={isPending}
                onClick={() => run(() => confirmReturn(requestId, false), "Return issue reported.")}
            >
                Report an issue
            </Button>,
        )
    }

    if (role === "borrower" && status === "counter_offered") {
        buttons.push(
            <Button
                key="accept-counter"
                disabled={isPending}
                onClick={() => run(() => acceptCounterOffer(requestId), "Counter offer accepted.")}
            >
                Accept counter offer ({counterDuration || proposedDuration} days)
            </Button>,
            <Button
                key="cancel"
                variant="outline"
                disabled={isPending}
                onClick={() => run(() => cancelBorrowRequest(requestId), "Request cancelled.")}
            >
                Cancel request
            </Button>,
        )
    }

    if (role === "borrower" && (status === "pending" || status === "accepted")) {
        buttons.push(
            <Button
                key="cancel"
                variant="outline"
                disabled={isPending}
                onClick={() => run(() => cancelBorrowRequest(requestId), "Request cancelled.")}
            >
                Cancel request
            </Button>,
        )
    }

    if (role === "borrower" && status === "active") {
        buttons.push(
            <Button
                key="return"
                disabled={isPending}
                onClick={() => run(() => initiateReturn(requestId), "Return started — the owner has been notified.")}
            >
                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                I&apos;m returning this book
            </Button>,
        )
    }

    if (!buttons.length && !showCounter) return null

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">{buttons}</div>

            {showCounter && role === "owner" && status === "pending" && (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
                    <div className="space-y-2">
                        <Label htmlFor="counter-days">Your proposed duration (days)</Label>
                        <Input
                            id="counter-days"
                            type="number"
                            min={1}
                            max={180}
                            value={counterDays}
                            onChange={(e) => setCounterDays(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="counter-message">Message (optional)</Label>
                        <Textarea
                            id="counter-message"
                            rows={3}
                            value={counterMessage}
                            onChange={(e) => setCounterMessage(e.target.value)}
                            placeholder="e.g. I can lend it for 10 days instead — does that work for you?"
                        />
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            size="sm"
                            disabled={isPending}
                            onClick={() =>
                                run(
                                    () =>
                                        respondToBorrowRequest(requestId, "counter", {
                                            counterDuration: Number(counterDays),
                                            counterMessage,
                                        }),
                                    "Counter offer sent.",
                                )
                            }
                        >
                            Send counter offer
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setShowCounter(false)} disabled={isPending}>
                            Cancel
                        </Button>
                    </div>
                </div>
            )}
        </div>
    )
}
