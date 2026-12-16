import { Metadata } from "next"
import { notFound } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { BookOpen, MapPin, Star, Library, BookMarked, UserCheck } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { ShareProfileButton } from "@/components/profile/share-profile-button"

interface PublicProfileProps {
    params: Promise<{
        username: string
    }>
}

export async function generateMetadata({ params }: PublicProfileProps): Promise<Metadata> {
    const { username } = await params
    const supabase = await createClient()

    const { data: profile } = await supabase
        .from("profiles")
        .select("username, full_name, bio, profile_picture")
        .eq("username", username)
        .maybeSingle()

    if (!profile) {
        return {
            title: "Reader Not Found | MyBookshelf",
            description: "The requested bookshelf could not be found.",
        }
    }

    const displayName = profile.full_name || profile.username
    const title = `${displayName}'s Bookshelf | MyBookshelf`
    const description = profile.bio || `Explore ${displayName}'s reading journey, favorite books, and bookshelf on MyBookshelf.`

    return {
        title,
        description,
        openGraph: {
            title,
            description,
            type: "profile",
            username: profile.username,
            images: profile.profile_picture ? [{ url: profile.profile_picture }] : [],
        },
        twitter: {
            card: "summary_large_image",
            title,
            description,
            images: profile.profile_picture ? [profile.profile_picture] : [],
        },
    }
}

export default async function PublicProfilePage({ params }: PublicProfileProps) {
    const { username } = await params
    const supabase = await createClient()

    // 1. Fetch public profile
    const { data: profile } = await supabase
        .from("profiles")
        .select(`
            id, username, full_name, profile_picture, bio, location,
            favorite_genre, yearly_goal, current_year_count, profile_visibility
        `)
        .eq("username", username)
        .maybeSingle()

    if (!profile || profile.profile_visibility === "private") {
        notFound()
    }

    // 2. Fetch public books
    const { data: books } = await supabase
        .from("books")
        .select(`
            id, title, author, rating, genre, cover_image,
            reading_status, publication_year, review, pages
        `)
        .eq("user_id", profile.id)
        .order("rating", { ascending: false, nullsFirst: false })
        .limit(100)

    const allBooks = books || []
    const currentlyReading = allBooks.filter(b => b.reading_status === "currently_reading")
    const readBooks = allBooks.filter(b => b.reading_status === "read")
    const wantToRead = allBooks.filter(b => b.reading_status === "want_to_read")

    const displayName = profile.full_name || profile.username
    const initials = displayName
        .split(" ")
        .map((n: string) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)

    return (
        <div className="min-h-screen bg-background">
            {/* Top Navigation */}
            <header className="border-b bg-card/60 backdrop-blur sticky top-0 z-30">
                <div className="container mx-auto px-4 h-14 flex items-center justify-between">
                    <Link href="/" className="flex items-center gap-2 font-serif font-bold text-lg text-primary">
                        <BookOpen className="h-5 w-5" />
                        <span>MyBookshelf</span>
                    </Link>
                    <div className="flex items-center gap-2">
                        <Button variant="ghost" size="sm" asChild>
                            <Link href="/login">Sign In</Link>
                        </Button>
                        <Button size="sm" asChild>
                            <Link href="/register">Join Free</Link>
                        </Button>
                    </div>
                </div>
            </header>

            <main className="container mx-auto px-4 py-8 max-w-5xl space-y-8">
                {/* Profile Hero Card */}
                <div className="p-6 md:p-8 rounded-2xl bg-card border shadow-sm relative overflow-hidden">
                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                        <div className="flex items-start md:items-center gap-4">
                            <Avatar className="h-20 w-20 md:h-24 md:w-24 border-2 border-primary/20 shadow">
                                <AvatarImage src={profile.profile_picture || undefined} alt={displayName} />
                                <AvatarFallback className="text-xl bg-primary/10 text-primary">
                                    {initials}
                                </AvatarFallback>
                            </Avatar>
                            <div className="space-y-1.5">
                                <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">
                                    {displayName}
                                </h1>
                                <p className="text-sm text-muted-foreground font-mono">@{profile.username}</p>
                                {profile.bio && (
                                    <p className="text-sm text-muted-foreground max-w-lg pt-1 leading-relaxed">
                                        {profile.bio}
                                    </p>
                                )}
                                <div className="flex flex-wrap items-center gap-3 pt-2 text-xs text-muted-foreground">
                                    {profile.location && (
                                        <span className="flex items-center gap-1">
                                            <MapPin className="h-3.5 w-3.5 text-primary" />
                                            {profile.location}
                                        </span>
                                    )}
                                    {profile.favorite_genre && (
                                        <Badge variant="secondary" className="text-xs">
                                            Favorite: {profile.favorite_genre}
                                        </Badge>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
                            <ShareProfileButton username={profile.username} title={`${displayName}'s Bookshelf`} />
                            <Button size="sm" asChild className="gap-1.5">
                                <Link href="/register">
                                    <UserCheck className="h-4 w-4" />
                                    <span>Follow on MyBookshelf</span>
                                </Link>
                            </Button>
                        </div>
                    </div>

                    {/* Quick Stats Bar */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-8 pt-6 border-t">
                        <div className="p-3 bg-muted/40 rounded-lg text-center">
                            <div className="text-2xl font-bold text-foreground">{allBooks.length}</div>
                            <div className="text-xs text-muted-foreground">Total Books</div>
                        </div>
                        <div className="p-3 bg-muted/40 rounded-lg text-center">
                            <div className="text-2xl font-bold text-primary">{readBooks.length}</div>
                            <div className="text-xs text-muted-foreground">Books Read</div>
                        </div>
                        <div className="p-3 bg-muted/40 rounded-lg text-center">
                            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                                {currentlyReading.length}
                            </div>
                            <div className="text-xs text-muted-foreground">Currently Reading</div>
                        </div>
                        <div className="p-3 bg-muted/40 rounded-lg text-center">
                            <div className="text-2xl font-bold text-purple-600 dark:text-purple-400">
                                {wantToRead.length}
                            </div>
                            <div className="text-xs text-muted-foreground">Want to Read</div>
                        </div>
                    </div>
                </div>

                {/* Currently Reading Highlight */}
                {currentlyReading.length > 0 && (
                    <section className="space-y-4">
                        <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
                            <BookMarked className="h-5 w-5 text-emerald-500" />
                            Currently Reading
                        </h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                            {currentlyReading.map(book => (
                                <PublicBookCard key={book.id} book={book} />
                            ))}
                        </div>
                    </section>
                )}

                {/* All Shelf Books */}
                <section className="space-y-4">
                    <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
                        <Library className="h-5 w-5 text-primary" />
                        Bookshelf ({allBooks.length})
                    </h2>
                    {allBooks.length === 0 ? (
                        <div className="text-center py-12 bg-muted/20 rounded-xl border border-dashed">
                            <p className="text-sm text-muted-foreground">This reader hasn&apos;t added any public books yet.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                            {allBooks.map(book => (
                                <PublicBookCard key={book.id} book={book} />
                            ))}
                        </div>
                    )}
                </section>
            </main>
        </div>
    )
}

function PublicBookCard({ book }: { book: any }) {
    return (
        <Card className="overflow-hidden hover:shadow-md transition-shadow group flex flex-col justify-between">
            <div className="relative aspect-[2/3] w-full bg-muted flex items-center justify-center overflow-hidden">
                {book.cover_image ? (
                    <Image
                        src={book.cover_image}
                        alt={book.title}
                        fill
                        sizes="(max-width: 768px) 50vw, (max-width: 1200px) 25vw, 20vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                ) : (
                    <BookOpen className="h-10 w-10 text-muted-foreground/40" />
                )}
                {book.rating && (
                    <div className="absolute top-2 right-2 bg-black/75 backdrop-blur text-white px-1.5 py-0.5 rounded text-xs flex items-center gap-1 font-semibold">
                        <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                        <span>{book.rating}</span>
                    </div>
                )}
            </div>
            <CardContent className="p-3 space-y-1">
                <h3 className="font-semibold text-xs sm:text-sm line-clamp-1 leading-tight" title={book.title}>
                    {book.title}
                </h3>
                <p className="text-xs text-muted-foreground line-clamp-1">{book.author}</p>
                {book.genre && (
                    <Badge variant="outline" className="text-[10px] font-normal px-1.5 py-0">
                        {book.genre}
                    </Badge>
                )}
            </CardContent>
        </Card>
    )
}
