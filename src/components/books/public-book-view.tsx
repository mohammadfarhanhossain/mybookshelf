import Image from "next/image"
import Link from "next/link"
import {
    BookOpen,
    Building2,
    Calendar,
    Hash,
    Layers,
    MapPin,
    Tag,
    User,
} from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { ContactButtons } from "@/components/contact/contact-buttons"
import { BorrowBookButton } from "@/components/borrow/borrow-book-button"

interface OwnerProfile {
    id: string
    username: string | null
    fullName: string | null
    profilePicture: string | null
    bio: string | null
    location: string | null
    whatsappNumber: string | null
    facebookUrl: string | null
}

interface PublicBookViewProps {
    book: {
        id: string
        title: string
        author: string
        coverImage: string | null
        publisher: string | null
        publicationYear: number | null
        pages: number | null
        genre: string | null
        language: string | null
        format: string | null
        condition: string | null
        description: string | null
        ownershipStatus: string
        lendingStatus: string | null
    }
    owner: OwnerProfile
    existingRequest?: {
        id: string
        status: string
    } | null
}

const lendingLabels: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
    available: { label: "Available to borrow", variant: "default" },
    reserved: { label: "Reserved", variant: "secondary" },
    lent_out: { label: "Currently lent out", variant: "outline" },
    unavailable: { label: "Not available", variant: "outline" },
}

const requestStatusLabels: Record<string, string> = {
    pending: "Pending approval",
    counter_offered: "Owner sent a counter offer",
    accepted: "Accepted — arrange pickup",
    active: "Borrowed",
    return_pending: "Return in progress",
}

export function PublicBookView({ book, owner, existingRequest }: PublicBookViewProps) {
    const ownerName = owner.fullName || owner.username || "A reader"
    const canBorrow =
        book.ownershipStatus === "owned" &&
        (book.lendingStatus ?? "available") === "available" &&
        !existingRequest
    const lendingInfo = lendingLabels[book.lendingStatus ?? "available"] ?? lendingLabels.available

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
            <div className="flex flex-col gap-6 p-1 md:flex-row">
                <div className="shrink-0">
                    {book.coverImage ? (
                        <div className="relative h-[270px] w-[180px] overflow-hidden rounded-lg shadow-lg">
                            <Image src={book.coverImage} alt={book.title} fill className="object-cover" />
                        </div>
                    ) : (
                        <div className="flex h-[270px] w-[180px] items-center justify-center rounded-lg bg-muted shadow-lg">
                            <BookOpen className="h-16 w-16 text-muted-foreground" />
                        </div>
                    )}
                </div>

                <div className="min-w-0 flex-1 space-y-4">
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">{book.title}</h1>
                        <p className="mt-1 text-xl text-muted-foreground">{book.author}</p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <Badge variant={lendingInfo.variant}>{lendingInfo.label}</Badge>
                        {book.genre && (
                            <Badge variant="outline" className="gap-1">
                                <Tag className="h-3 w-3" />
                                {book.genre}
                            </Badge>
                        )}
                        {book.format && (
                            <Badge variant="outline" className="capitalize">
                                {book.format}
                            </Badge>
                        )}
                        {book.condition && (
                            <Badge variant="secondary" className="capitalize">
                                Condition: {book.condition.replace(/_/g, " ")}
                            </Badge>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                        {book.publisher && (
                            <span className="flex items-center gap-1">
                                <Building2 className="h-4 w-4" />
                                {book.publisher}
                            </span>
                        )}
                        {book.publicationYear && (
                            <span className="flex items-center gap-1">
                                <Calendar className="h-4 w-4" />
                                {book.publicationYear}
                            </span>
                        )}
                        {book.pages && (
                            <span className="flex items-center gap-1">
                                <Layers className="h-4 w-4" />
                                {book.pages} pages
                            </span>
                        )}
                        {book.language && (
                            <span className="flex items-center gap-1">
                                <Hash className="h-4 w-4" />
                                {book.language}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <Separator />

            <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <BookOpen className="h-5 w-5" />
                                Synopsis
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                                {book.description || "No description added yet."}
                            </p>
                        </CardContent>
                    </Card>
                </div>

                <div className="space-y-6">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Borrow from {ownerName}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center gap-3">
                                <Avatar className="h-10 w-10">
                                    <AvatarImage src={owner.profilePicture || undefined} alt={ownerName} />
                                    <AvatarFallback>
                                        <User className="h-5 w-5" />
                                    </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                    <Link
                                        href={`/dashboard/users/${owner.id}`}
                                        className="block truncate font-medium hover:underline"
                                    >
                                        {ownerName}
                                    </Link>
                                    {owner.username && (
                                        <p className="truncate text-xs text-muted-foreground">@{owner.username}</p>
                                    )}
                                    {owner.location && (
                                        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                            <MapPin className="h-3 w-3" />
                                            {owner.location}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {book.ownershipStatus !== "owned" ? (
                                <p className="text-sm text-muted-foreground">
                                    This book is not owned by the reader, so it cannot be borrowed.
                                </p>
                            ) : existingRequest ? (
                                <div className="space-y-2">
                                    <p className="text-sm text-muted-foreground">
                                        Your borrow request is{" "}
                                        <span className="font-medium text-foreground">
                                            {requestStatusLabels[existingRequest.status] ?? existingRequest.status}
                                        </span>
                                        .
                                    </p>
                                    <Button asChild className="w-full">
                                        <Link href={`/dashboard/lending/requests/${existingRequest.id}`}>
                                            View request
                                        </Link>
                                    </Button>
                                </div>
                            ) : canBorrow ? (
                                <BorrowBookButton bookId={book.id} ownerId={owner.id} isAvailable />
                            ) : (
                                <p className="text-sm text-muted-foreground">
                                    {lendingInfo.label}. You can still message the owner to ask about availability.
                                </p>
                            )}

                            <div className="space-y-2 border-t pt-3">
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                    Contact the owner
                                </p>
                                <ContactButtons
                                    userId={owner.id}
                                    name={ownerName}
                                    whatsappNumber={owner.whatsappNumber}
                                    facebookUrl={owner.facebookUrl}
                                    bookTitle={book.title}
                                    size="sm"
                                />
                            </div>
                        </CardContent>
                    </Card>

                    {owner.bio && (
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm text-muted-foreground">About the owner</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <p className="text-sm text-muted-foreground">{owner.bio}</p>
                            </CardContent>
                        </Card>
                    )}
                </div>
            </div>
        </div>
    )
}
