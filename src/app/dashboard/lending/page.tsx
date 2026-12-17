import Link from "next/link"
import Image from "next/image"
import { format } from "date-fns"
import {
    ArrowRight,
    BookOpen,
    Calendar,
    Inbox,
    Library,
    Send,
    User,
} from "lucide-react"
import {
    getBorrowableBooks,
    getLendings,
    getMyBorrowRequests,
} from "@/app/actions/borrow"
import { ContactButtons } from "@/components/contact/contact-buttons"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { borrowStatusLabel, borrowStatusVariant, formatDays } from "@/lib/lending"
import { ReturnLendingButton } from "./return-lending-button"
import type { BorrowRequestRow } from "@/app/actions/borrow"

export const dynamic = "force-dynamic"

interface LendingPageProps {
    searchParams: Promise<{ tab?: string }>
}

function safeFormat(date: Date | string | null | undefined, pattern = "PP"): string {
    if (!date) return "-"
    const d = new Date(date)
    if (Number.isNaN(d.getTime())) return "-"
    return format(d, pattern)
}

function RequestCard({ request }: { request: BorrowRequestRow }) {
    const counterpart = request.counterpart
    const name = counterpart?.full_name || counterpart?.username || "Reader"
    const href = `/dashboard/lending/requests/${request.id}`

    return (
        <Card>
            <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
                <Link href={href} className="shrink-0">
                    {request.book?.cover_image ? (
                        <div className="relative h-28 w-[76px] overflow-hidden rounded shadow">
                            <Image src={request.book.cover_image} alt={request.book.title} fill className="object-cover" />
                        </div>
                    ) : (
                        <div className="flex h-28 w-[76px] items-center justify-center rounded bg-muted">
                            <BookOpen className="h-7 w-7 text-muted-foreground" />
                        </div>
                    )}
                </Link>

                <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                            <Link href={href} className="font-semibold leading-snug hover:underline">
                                {request.book?.title || "Book"}
                            </Link>
                            <p className="text-sm text-muted-foreground">{request.book?.author}</p>
                        </div>
                        <Badge variant={borrowStatusVariant(request.status)}>
                            {borrowStatusLabel(request.status)}
                        </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                        <span className="flex items-center gap-2">
                            <Avatar className="h-5 w-5">
                                <AvatarImage src={counterpart?.profile_picture || undefined} alt={name} />
                                <AvatarFallback>
                                    <User className="h-3 w-3" />
                                </AvatarFallback>
                            </Avatar>
                            {request.role === "owner" ? `From ${name}` : `To ${name}`}
                        </span>
                        <span className="flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5" />
                            {formatDays(request.counterDuration || request.proposedDuration)}
                        </span>
                        <span>Requested {safeFormat(request.createdAt)}</span>
                    </div>

                    {request.borrowerMessage && (
                        <p className="line-clamp-2 rounded-md bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                            {request.borrowerMessage}
                        </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button size="sm" asChild>
                            <Link href={href}>
                                View request
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                        </Button>
                        {request.role === "owner" && counterpart?.id && (
                            <ContactButtons
                                userId={counterpart.id}
                                name={name}
                                whatsappNumber={counterpart.whatsapp_number}
                                facebookUrl={counterpart.facebook_url}
                                bookTitle={request.book?.title}
                                size="sm"
                            />
                        )}
                    </div>
                </div>
            </CardContent>
        </Card>
    )
}

function EmptyState({ icon, title, hint }: { icon: React.ReactNode; title: string; hint: string }) {
    return (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-12 text-center">
            <div className="mb-3 text-muted-foreground">{icon}</div>
            <p className="font-medium">{title}</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">{hint}</p>
        </div>
    )
}

export default async function LendingPage({ searchParams }: LendingPageProps) {
    const { tab } = await searchParams
    const [incoming, outgoing, active, history, lendings, borrowable] = await Promise.all([
        getMyBorrowRequests("incoming"),
        getMyBorrowRequests("outgoing"),
        getMyBorrowRequests("active"),
        getMyBorrowRequests("history"),
        getLendings(),
        getBorrowableBooks(24),
    ])

    const activeLendings = lendings.filter((l) => l.status === "active")
    const defaultTab = tab || "incoming"

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-2xl font-bold tracking-tight">Lending &amp; Borrowing</h2>
                <p className="text-muted-foreground">
                    Manage borrow requests, track books you have lent out, and find books to borrow from other readers.
                </p>
            </div>

            <Tabs defaultValue={defaultTab} className="space-y-6">
                <TabsList className="flex h-auto flex-wrap justify-start gap-1">
                    <TabsTrigger value="incoming" className="gap-1.5">
                        <Inbox className="h-4 w-4" />
                        Incoming
                        <Badge variant="secondary" className="ml-1 h-5 min-w-5 rounded-full px-1.5 text-xs">
                            {incoming.length}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="outgoing" className="gap-1.5">
                        <Send className="h-4 w-4" />
                        My Requests
                        <Badge variant="secondary" className="ml-1 h-5 min-w-5 rounded-full px-1.5 text-xs">
                            {outgoing.length}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="active" className="gap-1.5">
                        <BookOpen className="h-4 w-4" />
                        Active
                        <Badge variant="secondary" className="ml-1 h-5 min-w-5 rounded-full px-1.5 text-xs">
                            {active.length}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="lent" className="gap-1.5">
                        <Library className="h-4 w-4" />
                        Lent Out
                        <Badge variant="secondary" className="ml-1 h-5 min-w-5 rounded-full px-1.5 text-xs">
                            {activeLendings.length}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="browse" className="gap-1.5">
                        Browse Books
                    </TabsTrigger>
                    <TabsTrigger value="history" className="gap-1.5">
                        History
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="incoming" className="space-y-3">
                    {incoming.length ? (
                        incoming.map((r) => <RequestCard key={r.id} request={r} />)
                    ) : (
                        <EmptyState
                            icon={<Inbox className="h-10 w-10" />}
                            title="No incoming borrow requests"
                            hint="When another reader asks to borrow one of your books, it will appear here for you to accept, decline or counter."
                        />
                    )}
                </TabsContent>

                <TabsContent value="outgoing" className="space-y-3">
                    {outgoing.length ? (
                        outgoing.map((r) => <RequestCard key={r.id} request={r} />)
                    ) : (
                        <EmptyState
                            icon={<Send className="h-10 w-10" />}
                            title="You have not requested any books yet"
                            hint="Open the Browse Books tab or visit another reader's profile, pick an available book and send a borrow request."
                        />
                    )}
                </TabsContent>

                <TabsContent value="active" className="space-y-3">
                    {active.length ? (
                        active.map((r) => <RequestCard key={r.id} request={r} />)
                    ) : (
                        <EmptyState
                            icon={<BookOpen className="h-10 w-10" />}
                            title="No active loans"
                            hint="Accepted requests become active once the owner confirms pickup. Active loans and pending returns show up here."
                        />
                    )}
                </TabsContent>

                <TabsContent value="lent" className="space-y-3">
                    {activeLendings.length ? (
                        activeLendings.map((l) => (
                            <Card key={l.id}>
                                <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                                    <Link href={`/dashboard/books/${l.bookId}`} className="shrink-0">
                                        {l.bookCover ? (
                                            <div className="relative h-24 w-16 overflow-hidden rounded shadow">
                                                <Image src={l.bookCover} alt={l.bookTitle || "Book"} fill className="object-cover" />
                                            </div>
                                        ) : (
                                            <div className="flex h-24 w-16 items-center justify-center rounded bg-muted">
                                                <BookOpen className="h-6 w-6 text-muted-foreground" />
                                            </div>
                                        )}
                                    </Link>
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <Link href={`/dashboard/books/${l.bookId}`} className="font-semibold hover:underline">
                                            {l.bookTitle || "Book"}
                                        </Link>
                                        <p className="text-sm text-muted-foreground">{l.bookAuthor}</p>
                                        <p className="text-sm">
                                            Lent to <span className="font-medium">{l.borrowerName}</span>
                                            {l.borrowerEmail ? ` (${l.borrowerEmail})` : ""}
                                            {" · "}since {safeFormat(l.lentAt)}
                                            {l.dueDate ? ` · due ${safeFormat(l.dueDate)}` : ""}
                                        </p>
                                        {l.notes && <p className="text-sm text-muted-foreground">{l.notes}</p>}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Badge variant="default">Lent out</Badge>
                                        <ReturnLendingButton bookId={l.bookId} />
                                    </div>
                                </CardContent>
                            </Card>
                        ))
                    ) : (
                        <EmptyState
                            icon={<Library className="h-10 w-10" />}
                            title="No books lent out right now"
                            hint="Use 'Lend Book' from any book's More Actions menu to record a loan to a friend, or accept a borrow request."
                        />
                    )}
                </TabsContent>

                <TabsContent value="browse" className="space-y-4">
                    {borrowable.length ? (
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {borrowable.map((b) => (
                                <Link key={b.id} href={`/dashboard/books/${b.id}`}>
                                    <Card className="group h-full overflow-hidden transition-shadow hover:shadow-md">
                                        <div className="relative aspect-[2/3] bg-muted">
                                            {b.coverImage ? (
                                                <Image
                                                    src={b.coverImage}
                                                    alt={b.title}
                                                    fill
                                                    className="object-cover transition-transform group-hover:scale-105"
                                                />
                                            ) : (
                                                <div className="flex h-full items-center justify-center">
                                                    <BookOpen className="h-9 w-9 text-muted-foreground/50" />
                                                </div>
                                            )}
                                            <Badge className="absolute right-2 top-2">Available</Badge>
                                        </div>
                                        <CardContent className="space-y-1 p-3">
                                            <h3 className="line-clamp-1 font-medium group-hover:text-primary">{b.title}</h3>
                                            <p className="line-clamp-1 text-sm text-muted-foreground">{b.author}</p>
                                            <p className="line-clamp-1 text-xs text-muted-foreground">
                                                Owned by {b.ownerName || b.ownerUsername || "Reader"}
                                                {b.ownerLocation ? ` · ${b.ownerLocation}` : ""}
                                            </p>
                                        </CardContent>
                                    </Card>
                                </Link>
                            ))}
                        </div>
                    ) : (
                        <EmptyState
                            icon={<BookOpen className="h-10 w-10" />}
                            title="No books available to borrow yet"
                            hint="Books that other readers own and mark as available for lending will appear here."
                        />
                    )}
                </TabsContent>

                <TabsContent value="history" className="space-y-3">
                    {history.length ? (
                        history.map((r) => <RequestCard key={r.id} request={r} />)
                    ) : (
                        <EmptyState
                            icon={<Calendar className="h-10 w-10" />}
                            title="No past requests"
                            hint="Completed, declined and cancelled borrow requests are kept here for your records."
                        />
                    )}
                </TabsContent>
            </Tabs>
        </div>
    )
}
