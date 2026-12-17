import Link from "next/link"
import Image from "next/image"
import { notFound } from "next/navigation"
import { format } from "date-fns"
import {
    ArrowLeft,
    BookOpen,
    Calendar,
    Clock,
    Handshake,
    MapPin,
    MessageSquare,
    User,
} from "lucide-react"
import { getBorrowRequestDetails } from "@/app/actions/borrow"
import { ContactButtons } from "@/components/contact/contact-buttons"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import {
    borrowStatusLabel,
    borrowStatusVariant,
    EXCHANGE_METHOD_LABELS,
    formatDays,
    URGENCY_LABELS,
} from "@/lib/lending"
import { RequestActions } from "./request-actions"

interface PageProps {
    params: Promise<{ id: string }>
}

function safeFormat(date: Date | string | null | undefined, pattern = "PP"): string | null {
    if (!date) return null
    const d = new Date(date)
    if (Number.isNaN(d.getTime())) return null
    return format(d, pattern)
}

export default async function BorrowRequestDetailPage({ params }: PageProps) {
    const { id } = await params
    const request = await getBorrowRequestDetails(id)
    if (!request) notFound()

    const { book, owner, borrower, counterpart, role } = request
    const isOwner = role === "owner"
    const counterpartName = counterpart?.full_name || counterpart?.username || "Reader"
    const effectiveDuration =
        request.status === "counter_offered" && request.counterDuration
            ? request.counterDuration
            : request.proposedDuration

    return (
        <div className="mx-auto w-full max-w-4xl space-y-6">
            <div>
                <Button variant="ghost" size="sm" asChild className="-ml-2">
                    <Link href="/dashboard/lending">
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Back to Lending
                    </Link>
                </Button>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">Borrow request</h1>
                    <p className="text-muted-foreground">
                        {isOwner
                            ? `Requested by ${counterpartName} for your book`
                            : `You asked ${counterpartName} to borrow this book`}
                    </p>
                </div>
                <Badge variant={borrowStatusVariant(request.status)} className="text-sm">
                    {borrowStatusLabel(request.status)}
                </Badge>
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Book</CardTitle>
                        </CardHeader>
                        <CardContent>
                            {book ? (
                                <Link
                                    href={`/dashboard/books/${book.id}`}
                                    className="flex gap-4 rounded-lg p-2 -m-2 transition-colors hover:bg-muted/50"
                                >
                                    {book.cover_image ? (
                                        <div className="relative h-28 w-[76px] shrink-0 overflow-hidden rounded shadow">
                                            <Image src={book.cover_image} alt={book.title} fill className="object-cover" />
                                        </div>
                                    ) : (
                                        <div className="flex h-28 w-[76px] shrink-0 items-center justify-center rounded bg-muted">
                                            <BookOpen className="h-7 w-7 text-muted-foreground" />
                                        </div>
                                    )}
                                    <div className="min-w-0 space-y-1">
                                        <p className="font-semibold leading-snug">{book.title}</p>
                                        <p className="text-sm text-muted-foreground">{book.author}</p>
                                        <Badge variant="outline" className="mt-1 capitalize">
                                            {book.lending_status?.replace(/_/g, " ") || "available"}
                                        </Badge>
                                    </div>
                                </Link>
                            ) : (
                                <p className="text-sm text-muted-foreground">The book record is no longer available.</p>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Request details</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                            <div className="flex items-start justify-between gap-4">
                                <span className="flex items-center gap-2 text-muted-foreground">
                                    <Clock className="h-4 w-4" />
                                    Requested duration
                                </span>
                                <span className="font-medium">{formatDays(request.proposedDuration)}</span>
                            </div>
                            {request.status === "counter_offered" && (
                                <div className="flex items-start justify-between gap-4">
                                    <span className="flex items-center gap-2 text-muted-foreground">
                                        <Handshake className="h-4 w-4" />
                                        Counter offered duration
                                    </span>
                                    <span className="font-medium">{formatDays(request.counterDuration)}</span>
                                </div>
                            )}
                            <div className="flex items-start justify-between gap-4">
                                <span className="flex items-center gap-2 text-muted-foreground">
                                    <Handshake className="h-4 w-4" />
                                    Exchange method
                                </span>
                                <span className="font-medium">
                                    {EXCHANGE_METHOD_LABELS[request.exchangeMethod] || request.exchangeMethod}
                                </span>
                            </div>
                            {request.meetupLocation && (
                                <div className="flex items-start justify-between gap-4">
                                    <span className="flex items-center gap-2 text-muted-foreground">
                                        <MapPin className="h-4 w-4" />
                                        Meetup location
                                    </span>
                                    <span className="font-medium">{request.meetupLocation}</span>
                                </div>
                            )}
                            <div className="flex items-start justify-between gap-4">
                                <span className="flex items-center gap-2 text-muted-foreground">
                                    <Calendar className="h-4 w-4" />
                                    Urgency
                                </span>
                                <span className="font-medium">
                                    {URGENCY_LABELS[request.urgency] || request.urgency}
                                </span>
                            </div>
                            {request.dueDate && (
                                <div className="flex items-start justify-between gap-4">
                                    <span className="flex items-center gap-2 text-muted-foreground">
                                        <Calendar className="h-4 w-4" />
                                        Due date
                                    </span>
                                    <span className="font-medium">{safeFormat(request.dueDate)}</span>
                                </div>
                            )}
                            <div className="flex items-start justify-between gap-4">
                                <span className="flex items-center gap-2 text-muted-foreground">
                                    <Calendar className="h-4 w-4" />
                                    Requested on
                                </span>
                                <span className="font-medium">{safeFormat(request.createdAt, "PPp")}</span>
                            </div>
                            {request.borrowerMessage && (
                                <>
                                    <Separator />
                                    <div className="space-y-1">
                                        <p className="flex items-center gap-2 text-muted-foreground">
                                            <MessageSquare className="h-4 w-4" />
                                            Message from {borrower?.full_name || borrower?.username || "borrower"}
                                        </p>
                                        <p className="rounded-md bg-muted/40 p-3 leading-relaxed">
                                            {request.borrowerMessage}
                                        </p>
                                    </div>
                                </>
                            )}
                            {request.counterMessage && (
                                <>
                                    <Separator />
                                    <div className="space-y-1">
                                        <p className="flex items-center gap-2 text-muted-foreground">
                                            <MessageSquare className="h-4 w-4" />
                                            Counter offer message
                                        </p>
                                        <p className="rounded-md bg-muted/40 p-3 leading-relaxed">
                                            {request.counterMessage}
                                        </p>
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Actions</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <RequestActions
                                requestId={request.id}
                                role={role}
                                status={request.status}
                                proposedDuration={request.proposedDuration}
                                counterDuration={request.counterDuration}
                            />
                            {request.status === "pending" && role === "borrower" && (
                                <p className="text-sm text-muted-foreground">
                                    Waiting for {counterpartName} to respond. You can message them if it is urgent.
                                </p>
                            )}
                            {request.status === "accepted" && role === "borrower" && (
                                <p className="text-sm text-muted-foreground">
                                    Accepted! Contact {counterpartName} to arrange the handover. The owner will confirm
                                    pickup once you have the book.
                                </p>
                            )}
                            {request.status === "active" && role === "owner" && (
                                <p className="text-sm text-muted-foreground">
                                    The book is currently with {counterpartName}. You will be notified when they start
                                    the return.
                                </p>
                            )}
                            {request.status === "return_pending" && role === "borrower" && (
                                <p className="text-sm text-muted-foreground">
                                    Waiting for {counterpartName} to confirm they received the book back.
                                </p>
                            )}
                            {["completed", "disputed", "declined", "cancelled"].includes(request.status) && (
                                <p className="text-sm text-muted-foreground">
                                    This request is closed ({borrowStatusLabel(request.status).toLowerCase()}).
                                </p>
                            )}
                        </CardContent>
                    </Card>
                </div>

                <div className="space-y-6">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">
                                {isOwner ? "Borrower" : "Owner"}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center gap-3">
                                <Avatar className="h-11 w-11">
                                    <AvatarImage src={counterpart?.profile_picture || undefined} alt={counterpartName} />
                                    <AvatarFallback>
                                        <User className="h-5 w-5" />
                                    </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                    <Link
                                        href={`/dashboard/users/${counterpart?.id}`}
                                        className="block truncate font-medium hover:underline"
                                    >
                                        {counterpartName}
                                    </Link>
                                    {counterpart?.username && (
                                        <p className="truncate text-xs text-muted-foreground">@{counterpart.username}</p>
                                    )}
                                </div>
                            </div>
                            {counterpart?.id && (
                                <>
                                    <Separator />
                                    <div className="space-y-2">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                            Contact {counterpartName}
                                        </p>
                                        <ContactButtons
                                            userId={counterpart.id}
                                            name={counterpartName}
                                            whatsappNumber={counterpart.whatsapp_number}
                                            facebookUrl={counterpart.facebook_url}
                                            bookTitle={book?.title}
                                            showLabels
                                        />
                                        {!counterpart.whatsapp_number && !counterpart.facebook_url && (
                                            <p className="text-xs text-muted-foreground">
                                                They have not shared WhatsApp/Facebook yet — in-app messaging always works.
                                            </p>
                                        )}
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">People</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                            <div>
                                <p className="text-xs text-muted-foreground">Owner</p>
                                <p className="font-medium">{owner?.full_name || owner?.username || "-"}</p>
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground">Borrower</p>
                                <p className="font-medium">{borrower?.full_name || borrower?.username || "-"}</p>
                            </div>
                            <Separator />
                            <p className="text-xs text-muted-foreground">
                                Requested duration: {formatDays(effectiveDuration)}
                            </p>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    )
}
