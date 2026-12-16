"use server"

import { createClient, getUser } from "@/lib/supabase/server"
import { isValidUUID, sanitizeFilterValue } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { books, profiles, bookReviews } from "@/lib/db/schema"
import { and, asc, desc, eq, gte, ilike, ne, or } from "drizzle-orm"

// =====================================================
// GLOBAL BOOK DISCOVERY
// =====================================================

async function discoverBooksLegacy(filters: {
    query?: string
    genre?: string
    availableOnly?: boolean
    nearbyOnly?: boolean
    maxDistance?: number // km
    minRating?: number
    sortBy?: 'relevance' | 'distance' | 'rating' | 'newest'
    page?: number
}) {
    const user = await getUser()
    const supabase = await createClient()
    
    const limit = 20
    const page = filters.page || 1
    const offset = (page - 1) * limit

    let query = supabase
        .from('books')
        .select(`
            id,
            title,
            author,
            isbn,
            cover_image,
            genre,
            rating,
            is_available_for_lending,
            lending_status,
            lending_condition,
            user_id,
            created_at,
            owner:user_id (
                id,
                username,
                full_name,
                profile_picture,
                city,
                country,
                latitude,
                longitude,
                lending_reputation,
                total_books_lent
            )
        `, { count: 'exact' })

    // Apply filters
    if (filters.query) {
        const sanitized = sanitizeFilterValue(filters.query)
        if (sanitized) {
            query = query.or(`title.ilike.%${sanitized}%,author.ilike.%${sanitized}%,isbn.eq.${sanitized}`)
        }
    }

    if (filters.genre) {
        query = query.contains('genre', [filters.genre])
    }

    if (filters.availableOnly) {
        query = query.eq('is_available_for_lending', true).eq('lending_status', 'available')
    }

    if (filters.minRating) {
        query = query.gte('rating', filters.minRating)
    }

    // Exclude user's own books
    if (user) {
        query = query.neq('user_id', user.id)
    }

    // Apply sorting
    if (filters.sortBy === 'rating') {
        query = query.order('rating', { ascending: false, nullsFirst: false })
    } else if (filters.sortBy === 'newest') {
        query = query.order('created_at', { ascending: false })
    } else {
        query = query.order('title', { ascending: true })
    }

    // Apply pagination
    query = query.range(offset, offset + limit - 1)

    const { data: books, count, error } = await query

    if (error) {
        console.error("Discover books error:", error)
        return { books: [], total: 0 }
    }

    let resultBooks = (books || []) as any[]

    // If nearby filter is requested, calculate distance and filter
    if (filters.nearbyOnly && user) {
        const { data: userProfile } = await supabase
            .from('profiles')
            .select('latitude, longitude')
            .eq('id', user.id)
            .single()

        if (userProfile?.latitude && userProfile?.longitude) {
            const maxDist = filters.maxDistance || 50 // default 50km
            resultBooks = (books || [])
                .map(book => {
                    const owner = book.owner as any
                    if (!owner?.latitude || !owner?.longitude) return null

                    const distance = calculateDistance(
                        userProfile.latitude,
                        userProfile.longitude,
                        owner.latitude,
                        owner.longitude
                    )

                    if (distance > maxDist) return null
                    return { ...book, distance: Math.round(distance * 10) / 10 }
                })
                .filter((b): b is NonNullable<typeof b> => b !== null)
                .sort((a, b) => (a.distance || 0) - (b.distance || 0))
        }
    }

    return { books: resultBooks, total: count || resultBooks.length }
}

export async function discoverBooks(filters: { query?: string; genre?: string; availableOnly?: boolean; nearbyOnly?: boolean; maxDistance?: number; minRating?: number; sortBy?: 'relevance' | 'distance' | 'rating' | 'newest'; page?: number }) {
    const user = await getUser(); const limit = 20; const page = filters.page || 1; const conditions: any[] = []
    if (user) conditions.push(ne(books.userId, user.id))
    if (filters.query) { const raw = sanitizeFilterValue(filters.query); conditions.push(or(ilike(books.title, `%${raw}%`), ilike(books.author, `%${raw}%`), eq(books.isbn, raw))) }
    if (filters.genre) conditions.push(ilike(books.genre, `%${sanitizeFilterValue(filters.genre)}%`))
    if (filters.availableOnly) conditions.push(eq(books.lendingStatus, 'available'))
    if (filters.minRating) conditions.push(eq(books.rating, filters.minRating))
    const rows = await db.select({ id: books.id, title: books.title, author: books.author, isbn: books.isbn, cover_image: books.coverImage, genre: books.genre, rating: books.rating, lending_status: books.lendingStatus, user_id: books.userId, created_at: books.createdAt, owner: { id: profiles.id, username: profiles.username, full_name: profiles.fullName, profile_picture: profiles.profilePicture, location: profiles.location } }).from(books).leftJoin(profiles, eq(profiles.id, books.userId)).where(conditions.length ? and(...conditions) : undefined).orderBy(filters.sortBy === 'rating' ? desc(books.rating) : filters.sortBy === 'newest' ? desc(books.createdAt) : asc(books.title)).limit(limit).offset((page - 1) * limit)
    return { books: rows.map(r => ({ ...r, is_available_for_lending: r.lending_status === 'available' })), total: rows.length }
}

// Haversine formula to calculate distance between two coordinates in km
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371 // Earth's radius in km
    const dLat = toRad(lat2 - lat1)
    const dLon = toRad(lon2 - lon1)
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return R * c
}

function toRad(deg: number): number {
    return deg * (Math.PI / 180)
}

// =====================================================
// BOOK COMMUNITY STATS
// =====================================================

async function getBookCommunityStatsLegacy(bookIdentifier: {
    id?: string
    isbn?: string
    title?: string
}) {
    const emptyStats = {
        totalOwners: 0,
        totalRead: 0,
        totalReading: 0,
        totalWishlist: 0,
        availableForLending: 0,
        averageRating: null,
        owners: [],
        readers: []
    }

    if (bookIdentifier.id && !isValidUUID(bookIdentifier.id)) {
        return emptyStats
    }

    const supabase = await createClient()

    let query = supabase
        .from('books')
        .select(`
            id,
            user_id,
            reading_status,
            ownership_status,
            is_available_for_lending,
            lending_status,
            lending_condition,
            rating,
            owner:user_id (
                id,
                username,
                full_name,
                profile_picture,
                city,
                country,
                lending_reputation,
                total_books_lent
            )
        `)

    if (bookIdentifier.id) {
        // Get book details first
        const { data: book } = await supabase
            .from('books')
            .select('isbn, title, author')
            .eq('id', bookIdentifier.id)
            .single()
        
        if (book?.isbn) {
            query = query.eq('isbn', book.isbn)
        } else if (book?.title) {
            const cleanTitle = sanitizeFilterValue(book.title)
            const cleanAuthor = sanitizeFilterValue(book.author || '')
            query = query.ilike('title', `%${cleanTitle}%`).ilike('author', `%${cleanAuthor}%`)
        }
    } else if (bookIdentifier.isbn) {
        const cleanIsbn = sanitizeFilterValue(bookIdentifier.isbn)
        query = query.eq('isbn', cleanIsbn)
    } else if (bookIdentifier.title) {
        const cleanTitle = sanitizeFilterValue(bookIdentifier.title)
        query = query.ilike('title', `%${cleanTitle}%`)
    }

    const { data: books } = await query

    if (!books || books.length === 0) {
        return emptyStats
    }

    const owners = books.map(b => ({
        ...(b.owner as any),
        bookId: b.id,
        condition: b.lending_condition,
        isAvailable: b.is_available_for_lending && b.lending_status === 'available'
    }))

    const uniqueOwners = Array.from(new Map(owners.map((o: any) => [o?.id, o])).values()).filter(Boolean)

    return {
        totalOwners: uniqueOwners.length,
        totalRead: books.filter(b => b.reading_status === 'completed').length,
        totalReading: books.filter(b => b.reading_status === 'currently_reading').length,
        totalWishlist: 0,
        availableForLending: books.filter(b => b.is_available_for_lending && b.lending_status === 'available').length,
        averageRating: books.filter(b => b.rating).reduce((acc, b) => acc + (b.rating || 0), 0) / (books.filter(b => b.rating).length || 1) || null,
        owners: uniqueOwners.filter((o: any) => o.isAvailable),
        readers: uniqueOwners.filter((o: any) => !o.isAvailable)
    }
}

export async function getBookCommunityStats(bookIdentifier: { id?: string; isbn?: string; title?: string }) {
    const empty = { totalOwners: 0, totalRead: 0, totalReading: 0, totalWishlist: 0, availableForLending: 0, averageRating: null, owners: [], readers: [] }
    let target: any = null
    if (bookIdentifier.id) { if (!isValidUUID(bookIdentifier.id)) return empty; [target] = await db.select().from(books).where(eq(books.id, bookIdentifier.id)).limit(1) }
    const conditions: any[] = []
    if (target?.isbn || bookIdentifier.isbn) conditions.push(eq(books.isbn, target?.isbn || bookIdentifier.isbn!))
    else if (target?.title || bookIdentifier.title) conditions.push(ilike(books.title, `%${sanitizeFilterValue(target?.title || bookIdentifier.title!)}%`))
    if (!conditions.length) return empty
    const rows = await db.select({ id: books.id, userId: books.userId, readingStatus: books.readingStatus, ownershipStatus: books.ownershipStatus, lendingStatus: books.lendingStatus, rating: books.rating, title: books.title, author: books.author, coverImage: books.coverImage, username: profiles.username, fullName: profiles.fullName, profilePicture: profiles.profilePicture }).from(books).leftJoin(profiles, eq(profiles.id, books.userId)).where(and(...conditions))
    if (!rows.length) return empty
    const owners = rows.map(r => ({ id: r.userId, username: r.username, full_name: r.fullName, profile_picture: r.profilePicture, bookId: r.id, title: r.title, author: r.author, cover_image: r.coverImage, isAvailable: r.lendingStatus === 'available' }))
    const unique = Array.from(new Map(owners.map(o => [o.id, o])).values())
    const rated = rows.filter(r => r.rating != null)
    return { totalOwners: unique.length, totalRead: rows.filter(r => r.readingStatus === 'completed').length, totalReading: rows.filter(r => r.readingStatus === 'currently_reading').length, totalWishlist: rows.filter(r => r.ownershipStatus === 'wishlist').length, availableForLending: rows.filter(r => r.lendingStatus === 'available').length, averageRating: rated.length ? rated.reduce((n, r) => n + (r.rating || 0), 0) / rated.length : null, owners: unique.filter(o => o.isAvailable), readers: unique.filter(o => !o.isAvailable) }
}

// =====================================================
// BOOK REVIEWS (Community)
// =====================================================

async function writeBookReviewLegacy(data: {
    bookId: string
    rating: number
    reviewText?: string
    containsSpoilers?: boolean
    tags?: string[]
}) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(data.bookId)) throw new Error("Invalid book ID")

    const supabase = await createClient()

    const { error } = await supabase
        .from('book_reviews')
        .upsert({
            book_id: data.bookId,
            user_id: user.id,
            rating: data.rating,
            review_text: data.reviewText,
            contains_spoilers: data.containsSpoilers || false,
            tags: data.tags || []
        }, {
            onConflict: 'book_id,user_id'
        })

    if (error) throw new Error("Failed to save review")

    // Create activity
    await supabase.from('activities').insert({
        user_id: user.id,
        activity_type: 'review_written',
        book_id: data.bookId
    })

    revalidatePath('/dashboard/books')
    return { success: true }
}

async function getBookReviewsLegacy(bookId: string, page = 1) {
    if (!isValidUUID(bookId)) return { reviews: [], total: 0 }

    const supabase = await createClient()
    const limit = 10
    const offset = (page - 1) * limit

    const { data, count } = await supabase
        .from('book_reviews')
        .select(`
            *,
            user:user_id (id, username, full_name, profile_picture)
        `, { count: 'exact' })
        .eq('book_id', bookId)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)

    return { reviews: data || [], total: count || 0 }
}

export async function writeBookReview(data: { bookId: string; rating: number; reviewText?: string; containsSpoilers?: boolean; tags?: string[] }) {
    const user = await getUser(); if (!user) throw new Error('Unauthorized'); if (!isValidUUID(data.bookId)) throw new Error('Invalid book ID')
    await db.insert(bookReviews).values({ bookId: data.bookId, userId: user.id, rating: data.rating, reviewText: data.reviewText, containsSpoilers: data.containsSpoilers || false }).onConflictDoUpdate({ target: [bookReviews.bookId, bookReviews.userId], set: { rating: data.rating, reviewText: data.reviewText, containsSpoilers: data.containsSpoilers || false, updatedAt: new Date() } })
    revalidatePath('/dashboard/books'); return { success: true }
}

export async function getBookReviews(bookId: string, page = 1) {
    if (!isValidUUID(bookId)) return { reviews: [], total: 0 }
    const limit = 10; const rows = await db.select({ id: bookReviews.id, book_id: bookReviews.bookId, user_id: bookReviews.userId, rating: bookReviews.rating, review_text: bookReviews.reviewText, contains_spoilers: bookReviews.containsSpoilers, created_at: bookReviews.createdAt, username: profiles.username, full_name: profiles.fullName, profile_picture: profiles.profilePicture }).from(bookReviews).leftJoin(profiles, eq(profiles.id, bookReviews.userId)).where(eq(bookReviews.bookId, bookId)).orderBy(desc(bookReviews.createdAt)).limit(limit).offset((page - 1) * limit)
    return { reviews: rows.map(r => ({ ...r, user: { id: r.user_id, username: r.username, full_name: r.full_name, profile_picture: r.profile_picture } })), total: rows.length }
}

export async function voteReview(reviewId: string, isHelpful: boolean) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(reviewId)) throw new Error("Invalid review ID")

    const supabase = await createClient()

    const { error } = await supabase
        .from('review_votes')
        .upsert({
            review_id: reviewId,
            user_id: user.id,
            is_helpful: isHelpful
        }, {
            onConflict: 'review_id,user_id'
        })

    if (error) throw new Error("Failed to vote")

    // Update helpful count
    const { count } = await supabase
        .from('review_votes')
        .select('*', { count: 'exact', head: true })
        .eq('review_id', reviewId)
        .eq('is_helpful', true)

    await supabase
        .from('book_reviews')
        .update({ helpful_count: count || 0 })
        .eq('id', reviewId)

    revalidatePath('/dashboard/books')
    return { success: true }
}

// =====================================================
// TRENDING & RECOMMENDATIONS
// =====================================================

async function getTrendingBooksLegacy(limit = 10) {
    const supabase = await createClient()

    // Get books with most activity in last 30 days
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

    const { data: activities } = await supabase
        .from('activities')
        .select('book_id')
        .in('activity_type', ['book_added', 'book_finished', 'review_written'])
        .gte('created_at', thirtyDaysAgo.toISOString())
        .not('book_id', 'is', null)

    if (!activities) return []

    // Count occurrences
    const bookCounts = activities.reduce((acc: Record<string, number>, a) => {
        if (a.book_id) {
            acc[a.book_id] = (acc[a.book_id] || 0) + 1
        }
        return acc
    }, {})

    // Get top book IDs
    const topBookIds = Object.entries(bookCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([id]) => id)

    if (topBookIds.length === 0) return []

    // Fetch book details
    const { data: books } = await supabase
        .from('books')
        .select('id, title, author, cover_image, rating, genre')
        .in('id', topBookIds)

    return books || []
}

async function getRecommendedBooksLegacy(limit = 10) {
    const user = await getUser()
    if (!user) return []

    const supabase = await createClient()

    // Get user's favorite genres
    const { data: userBooks } = await supabase
        .from('books')
        .select('genre, rating')
        .eq('user_id', user.id)
        .eq('reading_status', 'completed')
        .order('rating', { ascending: false })
        .limit(20)

    if (!userBooks || userBooks.length === 0) {
        return getTrendingBooks(limit)
    }

    // Extract genres from highly rated books
    const topGenres: string[] = []
    userBooks.forEach(book => {
        if (book.genre && book.rating && book.rating >= 4) {
            book.genre.forEach((g: string) => {
                if (!topGenres.includes(g)) topGenres.push(g)
            })
        }
    })

    if (topGenres.length === 0) {
        return getTrendingBooks(limit)
    }

    // Find books in those genres that user doesn't own
    const { data: recommendations } = await supabase
        .from('books')
        .select('id, title, author, cover_image, rating, genre, user_id')
        .neq('user_id', user.id)
        .gte('rating', 4)
        .overlaps('genre', topGenres)
        .order('rating', { ascending: false })
        .limit(limit)

    return recommendations || []
}

export async function getTrendingBooks(limit = 10) {
    const rows = await db.select({ id: books.id, title: books.title, author: books.author, cover_image: books.coverImage, rating: books.rating, genre: books.genre }).from(books).orderBy(desc(books.updatedAt)).limit(limit)
    return rows
}

export async function getRecommendedBooks(limit = 10) {
    const user = await getUser(); if (!user) return []
    const liked = await db.select({ genre: books.genre }).from(books).where(and(eq(books.userId, user.id), eq(books.readingStatus, 'completed'), gte(books.rating, 4))).limit(20)
    const genres = liked.map(x => x.genre).filter(Boolean) as string[]
    const conditions: any[] = [ne(books.userId, user.id), gte(books.rating, 4)]
    if (genres.length) conditions.push(or(...genres.map(g => ilike(books.genre, `%${g}%`))))
    return db.select({ id: books.id, title: books.title, author: books.author, cover_image: books.coverImage, rating: books.rating, genre: books.genre, user_id: books.userId }).from(books).where(and(...conditions)).orderBy(desc(books.rating)).limit(limit)
}

// =====================================================
// NEARBY BOOKS
// =====================================================

async function getNearbyBooksLegacy(maxDistance = 25, limit = 20) {
    const user = await getUser()
    if (!user) return []

    const supabase = await createClient()

    // Get user's location
    const { data: profile } = await supabase
        .from('profiles')
        .select('latitude, longitude')
        .eq('id', user.id)
        .single()

    if (!profile?.latitude || !profile?.longitude) {
        return []
    }

    // Get all available books with owner locations
    const { data: books } = await supabase
        .from('books')
        .select(`
            id,
            title,
            author,
            cover_image,
            genre,
            lending_condition,
            owner:user_id (
                id,
                username,
                full_name,
                profile_picture,
                city,
                latitude,
                longitude,
                lending_reputation
            )
        `)
        .eq('is_available_for_lending', true)
        .eq('lending_status', 'available')
        .neq('user_id', user.id)

    if (!books) return []

    // Calculate distances and filter
    const nearbyBooks = books
        .map(book => {
            const owner = book.owner as any
            if (!owner?.latitude || !owner?.longitude) return null
            
            const distance = calculateDistance(
                profile.latitude,
                profile.longitude,
                owner.latitude,
                owner.longitude
            )
            
            if (distance > maxDistance) return null
            
            return { ...book, distance: Math.round(distance * 10) / 10 }
        })
        .filter((b): b is NonNullable<typeof b> => b !== null)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit)

    return nearbyBooks
}

export async function getNearbyBooks(maxDistance = 25, limit = 20) {
    const user = await getUser(); if (!user) return []
    const [me] = await db.select({ latitude: profiles.latitude, longitude: profiles.longitude }).from(profiles).where(eq(profiles.id, user.id)).limit(1)
    if (me?.latitude == null || me?.longitude == null) return []
    const rows = await db.select({ id: books.id, title: books.title, author: books.author, cover_image: books.coverImage, genre: books.genre, lending_status: books.lendingStatus, owner_id: profiles.id, username: profiles.username, full_name: profiles.fullName, profile_picture: profiles.profilePicture, latitude: profiles.latitude, longitude: profiles.longitude }).from(books).innerJoin(profiles, eq(profiles.id, books.userId)).where(and(ne(books.userId, user.id), eq(books.lendingStatus, 'available')))
    return rows.map(r => { if (r.latitude == null || r.longitude == null) return null; const distance = calculateDistance(Number(me.latitude), Number(me.longitude), Number(r.latitude), Number(r.longitude)); return distance <= maxDistance ? { id: r.id, title: r.title, author: r.author, cover_image: r.cover_image, genre: r.genre, lending_status: r.lending_status, owner: { id: r.owner_id, username: r.username, full_name: r.full_name, profile_picture: r.profile_picture }, distance: Math.round(distance * 10) / 10 } : null }).filter((x): x is NonNullable<typeof x> => x !== null).sort((a, b) => a.distance - b.distance).slice(0, limit)
}
