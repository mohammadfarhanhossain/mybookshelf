"use server"

import { getUser } from "@/lib/supabase/server"
import { isValidUUID } from "@/lib/utils"
import { db } from "@/lib/db"
import { books, bookReviews, follows, friendships, profiles } from "@/lib/db/schema"
import { and, desc, eq, inArray, or } from "drizzle-orm"

export type ProfileBookFilter = "all" | "available" | "reading" | "completed"

export async function getProfileBooks(userId: string, filter: ProfileBookFilter = "all") {
    if (!isValidUUID(userId)) return []
    try {
        const conditions: any[] = [eq(books.userId, userId)]
        if (filter === "available") {
            conditions.push(eq(books.lendingStatus, "available"), eq(books.ownershipStatus, "owned"))
        } else if (filter === "reading") conditions.push(eq(books.readingStatus, "currently_reading"))
        else if (filter === "completed") conditions.push(eq(books.readingStatus, "completed"))

        const rows = await db
            .select({
                id: books.id,
                title: books.title,
                author: books.author,
                coverImage: books.coverImage,
                rating: books.rating,
                readingStatus: books.readingStatus,
                lendingStatus: books.lendingStatus,
                ownershipStatus: books.ownershipStatus,
                condition: books.condition,
            })
            .from(books)
            .where(and(...conditions))
            .orderBy(desc(books.createdAt))
            .limit(20)

        return rows.map((b) => ({
            id: b.id,
            title: b.title,
            author: b.author,
            cover_image: b.coverImage ?? undefined,
            rating: b.rating ?? undefined,
            reading_status: b.readingStatus,
            is_available_for_lending: b.ownershipStatus === "owned" && b.lendingStatus === "available",
            lending_condition: b.condition ?? undefined,
        }))
    } catch (error) {
        console.error("Failed to load profile books:", error)
        return []
    }
}

export async function getProfileReviews(userId: string) {
    if (!isValidUUID(userId)) return []
    try {
        const rows = await db
            .select({
                id: bookReviews.id,
                rating: bookReviews.rating,
                reviewText: bookReviews.reviewText,
                createdAt: bookReviews.createdAt,
                bookId: books.id,
                title: books.title,
                author: books.author,
                coverImage: books.coverImage,
            })
            .from(bookReviews)
            .innerJoin(books, eq(books.id, bookReviews.bookId))
            .where(eq(bookReviews.userId, userId))
            .orderBy(desc(bookReviews.createdAt))
            .limit(20)

        return rows.map((r) => ({
            id: r.id,
            rating: r.rating,
            review_text: r.reviewText ?? undefined,
            created_at: r.createdAt.toISOString(),
            helpful_count: 0,
            book: {
                id: r.bookId,
                title: r.title,
                author: r.author,
                cover_image: r.coverImage ?? undefined,
            },
        }))
    } catch (error) {
        console.error("Failed to load profile reviews:", error)
        return []
    }
}

async function getPeople(ids: string[]) {
    const unique = [...new Set(ids)].filter(Boolean)
    if (unique.length === 0) return []
    try {
        const rows = await db
            .select({
                id: profiles.id,
                username: profiles.username,
                fullName: profiles.fullName,
                profilePicture: profiles.profilePicture,
                location: profiles.location,
            })
            .from(profiles)
            .where(inArray(profiles.id, unique))
        return rows.map((p) => ({
            id: p.id,
            username: p.username,
            full_name: p.fullName,
            profile_picture: p.profilePicture ?? undefined,
            city: p.location ?? undefined,
        }))
    } catch (error) {
        console.error("Failed to load profile people:", error)
        return []
    }
}

async function getFriendRows(userId: string) {
    return db
        .select({
            id: friendships.id,
            requesterId: friendships.requesterId,
            addresseeId: friendships.addresseeId,
        })
        .from(friendships)
        .where(
            and(
                eq(friendships.status, "accepted"),
                or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
            ),
        )
}

export async function getProfileConnections(userId: string) {
    const empty = {
        isOwnProfile: false,
        friends: [] as Awaited<ReturnType<typeof getPeople>>,
        followers: [] as Awaited<ReturnType<typeof getPeople>>,
        following: [] as Awaited<ReturnType<typeof getPeople>>,
        mutuals: [] as Awaited<ReturnType<typeof getPeople>>,
        pendingRequests: [] as Array<{
            id: string
            created_at: string
            requester: Awaited<ReturnType<typeof getPeople>>[number] | null
        }>,
    }
    if (!isValidUUID(userId)) return empty
    try {
        const viewer = await getUser()
        const isOwnProfile = viewer?.id === userId

        const [friendRows, followerRows, followingRows] = await Promise.all([
            getFriendRows(userId),
            db.select({ id: follows.followerId }).from(follows).where(eq(follows.followingId, userId)),
            db.select({ id: follows.followingId }).from(follows).where(eq(follows.followerId, userId)),
        ])

        const friendIds = friendRows.map((f) => (f.requesterId === userId ? f.addresseeId : f.requesterId))
        const [friends, followers, following] = await Promise.all([
            getPeople(friendIds),
            getPeople(followerRows.map((f) => f.id)),
            getPeople(followingRows.map((f) => f.id)),
        ])

        let pendingRequests: typeof empty.pendingRequests = []
        let mutuals: typeof empty.mutuals = []

        if (isOwnProfile) {
            const rows = await db
                .select({
                    id: friendships.id,
                    createdAt: friendships.createdAt,
                    requesterId: friendships.requesterId,
                })
                .from(friendships)
                .where(and(eq(friendships.addresseeId, userId), eq(friendships.status, "pending")))
                .orderBy(desc(friendships.createdAt))
            const requesters = await getPeople(rows.map((r) => r.requesterId))
            const byId = new Map(requesters.map((p) => [p.id, p]))
            pendingRequests = rows.map((r) => ({
                id: r.id,
                created_at: r.createdAt.toISOString(),
                requester: byId.get(r.requesterId) ?? null,
            }))
        } else if (viewer) {
            const viewerFriendRows = await getFriendRows(viewer.id)
            const viewerFriendIds = new Set(
                viewerFriendRows.map((f) => (f.requesterId === viewer.id ? f.addresseeId : f.requesterId)),
            )
            const mutualIds = friendIds.filter((id) => viewerFriendIds.has(id))
            mutuals = await getPeople(mutualIds)
        }

        return { isOwnProfile, friends, followers, following, mutuals, pendingRequests }
    } catch (error) {
        console.error("Failed to load profile connections:", error)
        return empty
    }
}
