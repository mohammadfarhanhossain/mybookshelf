import { BookForm } from "@/components/books/book-form"
import { Separator } from "@/components/ui/separator"
import { getUser } from "@/lib/supabase/server"
import { db } from "@/lib/db"
import { books } from "@/lib/db/schema"
import { and, eq } from "drizzle-orm"
import { notFound, redirect } from "next/navigation"

export default async function EditBookPage({ params }: { params: { id: string } }) {
    const user = await getUser()
    
    if (!user) {
        redirect("/login")
    }
    
    const { id } = await params

    const [bookRow] = await db.select().from(books).where(and(eq(books.id, id), eq(books.userId, user.id))).limit(1)
    if (!bookRow) notFound()
    const book = { ...bookRow, user_id: bookRow.userId, cover_image: bookRow.coverImage, reading_status: bookRow.readingStatus, ownership_status: bookRow.ownershipStatus }

    // Transform dates for the form
    const formData = {
        ...book,
        borrowed_info: (book as any).borrowed_info ? {
            ...(book as any).borrowed_info,
            borrow_date: (book as any).borrowed_info.borrow_date ? new Date((book as any).borrowed_info.borrow_date) : undefined,
            due_date: (book as any).borrowed_info.due_date ? new Date((book as any).borrowed_info.due_date) : undefined,
        } : undefined,
        purchase_info: (book as any).purchase_info ? {
            ...(book as any).purchase_info,
            date: (book as any).purchase_info.date ? new Date((book as any).purchase_info.date) : undefined,
        } : undefined,
    }

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-lg font-medium">Edit Book</h3>
                <p className="text-sm text-muted-foreground">
                    Update book details.
                </p>
            </div>
            <Separator />
            <div className="max-w-2xl">
                <BookForm initialData={formData} bookId={id} />
            </div>
        </div>
    )
}
