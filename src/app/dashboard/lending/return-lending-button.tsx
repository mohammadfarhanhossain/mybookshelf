"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { returnBook } from "@/app/actions/lending"

export function ReturnLendingButton({ bookId }: { bookId: string }) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()

    return (
        <Button
            size="sm"
            variant="outline"
            disabled={isPending}
            onClick={() =>
                startTransition(async () => {
                    try {
                        await returnBook(bookId)
                        toast.success("Book marked as returned")
                        router.refresh()
                    } catch (error: any) {
                        toast.error(error?.message || "Failed to mark as returned")
                    }
                })
            }
        >
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Mark returned
        </Button>
    )
}
