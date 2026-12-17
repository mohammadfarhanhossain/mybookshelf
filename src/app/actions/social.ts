"use server"

import { createClient, getUser } from "@/lib/supabase/server"
import { isValidUUID, sanitizeFilterValue } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { createNotification, createNotificationsBulk } from "./notifications"
import { db } from "@/lib/db"
import { profiles, friendships, follows, books } from "@/lib/db/schema"
import { and, count, desc, eq, ilike, ne, or } from "drizzle-orm"

// =====================================================
// FRIEND SYSTEM
// =====================================================

async function sendFriendRequestLegacy(addresseeId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(addresseeId)) throw new Error("Invalid addressee ID")

    const supabase = await createClient()

    // Check if request already exists
    const { data: existing } = await supabase
        .from('friendships')
        .select('id, status')
        .or(`and(requester_id.eq.${user.id},addressee_id.eq.${addresseeId}),and(requester_id.eq.${addresseeId},addressee_id.eq.${user.id})`)
        .single()

    if (existing) {
        if (existing.status === 'accepted') throw new Error("Already friends")
        if (existing.status === 'pending') throw new Error("Request already pending")
        if (existing.status === 'blocked') throw new Error("Cannot send request")
    }

    const { error } = await supabase
        .from('friendships')
        .insert({
            requester_id: user.id,
            addressee_id: addresseeId,
            status: 'pending'
        })

    if (error) throw new Error("Failed to send friend request")

    // Create notification for addressee
    await createNotification(
        addresseeId,
        'info',
        'You have a new friend request!',
        '/dashboard/connections?tab=requests',
        {
            relatedUserId: user.id,
            category: 'friend_request'
        }
    )

    revalidatePath('/dashboard/connections')
    return { success: true }
}

async function respondToFriendRequestLegacy(requestId: string, accept: boolean) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(requestId)) throw new Error("Invalid request ID")

    const supabase = await createClient()

    const { data: request } = await supabase
        .from('friendships')
        .select('*')
        .eq('id', requestId)
        .eq('addressee_id', user.id)
        .single()

    if (!request) throw new Error("Request not found")

    const { error } = await supabase
        .from('friendships')
        .update({
            status: accept ? 'accepted' : 'declined',
            updated_at: new Date().toISOString()
        })
        .eq('id', requestId)

    if (error) throw new Error("Failed to respond to request")

    if (accept) {
        // Notify requester
        await createNotification(
            request.requester_id,
            'success',
            'Your friend request was accepted!',
            `/dashboard/users/${user.id}`,
            {
                relatedUserId: user.id,
                relatedFriendshipId: requestId,
                category: 'friend_accepted'
            }
        )

        // Create activity
        await supabase.from('activities').insert({
            user_id: user.id,
            activity_type: 'friend_added',
            related_user_id: request.requester_id
        })
    }

    revalidatePath('/dashboard/connections')
    return { success: true }
}

async function removeFriendLegacy(friendshipId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(friendshipId)) throw new Error("Invalid friendship ID")

    const supabase = await createClient()

    const { error } = await supabase
        .from('friendships')
        .delete()
        .eq('id', friendshipId)

    if (error) throw new Error("Failed to remove friend")

    revalidatePath('/dashboard/connections')
    return { success: true }
}

async function getFriendsLegacy(userId?: string) {
    const user = await getUser()
    const targetUserId = userId || user?.id
    if (!targetUserId || !isValidUUID(targetUserId)) return { friends: [] }

    const supabase = await createClient()

    const { data: friendships } = await supabase
        .from('friendships')
        .select(`
            id,
            status,
            requester:requester_id (id, username, full_name, profile_picture, city, country),
            addressee:addressee_id (id, username, full_name, profile_picture, city, country)
        `)
        .eq('status', 'accepted')
        .or(`requester_id.eq.${targetUserId},addressee_id.eq.${targetUserId}`)

    if (!friendships) return { friends: [] }

    // Map to get friend (the other person)
    const friends = friendships.map(f => {
        const friend = (f.requester as any).id === targetUserId ? f.addressee : f.requester
        return { ...friend, friendshipId: f.id }
    })

    return { friends }
}

export async function getPendingFriendRequests() {
    const user = await getUser()
    if (!user) return { incoming: [], outgoing: [] }

    const supabase = await createClient()

    const { data: incoming } = await supabase
        .from('friendships')
        .select(`
            id,
            created_at,
            requester:requester_id (id, username, full_name, profile_picture)
        `)
        .eq('addressee_id', user.id)
        .eq('status', 'pending')

    const { data: outgoing } = await supabase
        .from('friendships')
        .select(`
            id,
            created_at,
            addressee:addressee_id (id, username, full_name, profile_picture)
        `)
        .eq('requester_id', user.id)
        .eq('status', 'pending')

    return { incoming: incoming || [], outgoing: outgoing || [] }
}

// =====================================================
// FOLLOW SYSTEM
// =====================================================

async function followUserLegacy(userId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(userId)) throw new Error("Invalid user ID")

    const supabase = await createClient()

    const { error } = await supabase
        .from('follows')
        .insert({
            follower_id: user.id,
            following_id: userId
        })

    if (error) {
        if (error.code === '23505') throw new Error("Already following")
        throw new Error("Failed to follow user")
    }

    // Notify user
    await createNotification(
        userId,
        'info',
        'You have a new follower!',
        `/dashboard/users/${user.id}`,
        {
            relatedUserId: user.id,
            category: 'new_follower'
        }
    )

    revalidatePath('/dashboard/profile')
    return { success: true }
}

async function unfollowUserLegacy(userId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(userId)) throw new Error("Invalid user ID")

    const supabase = await createClient()

    const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', user.id)
        .eq('following_id', userId)

    if (error) throw new Error("Failed to unfollow user")

    revalidatePath('/dashboard/profile')
    return { success: true }
}

async function getFollowersLegacy(userId: string) {
    if (!isValidUUID(userId)) return { followers: [] }

    const supabase = await createClient()

    const { data } = await supabase
        .from('follows')
        .select(`
            id,
            created_at,
            follower:follower_id (id, username, full_name, profile_picture)
        `)
        .eq('following_id', userId)

    const followers = data?.map(f => f.follower) || []
    return { followers }
}

async function getFollowingLegacy(userId: string) {
    if (!isValidUUID(userId)) return { following: [] }

    const supabase = await createClient()

    const { data } = await supabase
        .from('follows')
        .select(`
            id,
            created_at,
            following:following_id (id, username, full_name, profile_picture)
        `)
        .eq('follower_id', userId)

    const following = data?.map(f => f.following) || []
    return { following }
}

export async function sendFriendRequest(addresseeId: string) {
    const user = await getUser(); if (!user) throw new Error('Unauthorized')
    if (!isValidUUID(addresseeId) || addresseeId === user.id) throw new Error('Invalid addressee ID')
    const [existing] = await db.select().from(friendships).where(or(and(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, addresseeId)), and(eq(friendships.requesterId, addresseeId), eq(friendships.addresseeId, user.id)))).limit(1)
    if (existing?.status === 'accepted') throw new Error('Already friends')
    if (existing?.status === 'pending') throw new Error('Request already pending')
    if (existing) await db.delete(friendships).where(eq(friendships.id, existing.id))
    const [row] = await db.insert(friendships).values({ requesterId: user.id, addresseeId, status: 'pending' }).returning({ id: friendships.id })
    await createNotification(addresseeId, 'info', 'You have a new friend request!', '/dashboard/connections?tab=requests', { relatedUserId: user.id, category: 'friend_request' })
    revalidatePath('/dashboard/connections'); return { success: true, requestId: row.id }
}

export async function respondToFriendRequest(requestId: string, accept: boolean) {
    const user = await getUser(); if (!user) throw new Error('Unauthorized')
    const [request] = await db.select().from(friendships).where(and(eq(friendships.id, requestId), eq(friendships.addresseeId, user.id), eq(friendships.status, 'pending'))).limit(1)
    if (!request) throw new Error('Request not found')
    await db.update(friendships).set({ status: accept ? 'accepted' : 'declined', updatedAt: new Date() }).where(eq(friendships.id, requestId))
    if (accept) { await db.insert(follows).values({ followerId: user.id, followingId: request.requesterId }).onConflictDoNothing(); await db.insert(follows).values({ followerId: request.requesterId, followingId: user.id }).onConflictDoNothing(); await createNotification(request.requesterId, 'success', 'Your friend request was accepted!', `/dashboard/users/${user.id}`) }
    revalidatePath('/dashboard/connections'); return { success: true }
}

export async function removeFriend(friendshipId: string) {
    const user = await getUser(); if (!user) throw new Error('Unauthorized')
    const [row] = await db.select().from(friendships).where(and(eq(friendships.id, friendshipId), or(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, user.id)))).limit(1)
    if (!row) throw new Error('Friendship not found')
    await db.delete(friendships).where(eq(friendships.id, friendshipId)); await db.delete(follows).where(or(and(eq(follows.followerId, row.requesterId), eq(follows.followingId, row.addresseeId)), and(eq(follows.followerId, row.addresseeId), eq(follows.followingId, row.requesterId))))
    revalidatePath('/dashboard/connections'); return { success: true }
}

export async function followUser(userId: string) {
    const user = await getUser(); if (!user) throw new Error('Unauthorized'); if (!isValidUUID(userId) || user.id === userId) throw new Error('Invalid user ID')
    await db.insert(follows).values({ followerId: user.id, followingId: userId }).onConflictDoNothing(); await createNotification(userId, 'info', 'You have a new follower!', `/dashboard/users/${user.id}`, { relatedUserId: user.id, category: 'new_follower' }); revalidatePath('/dashboard/profile'); return { success: true }
}

export async function unfollowUser(userId: string) {
    const user = await getUser(); if (!user) throw new Error('Unauthorized')
    await db.delete(follows).where(and(eq(follows.followerId, user.id), eq(follows.followingId, userId))); revalidatePath('/dashboard/profile'); return { success: true }
}

export async function getFriends(userId?: string) {
    const user = await getUser(); const target = userId || user?.id
    if (!target || !isValidUUID(target)) return { friends: [] }
    const rows = await db.select({ id: friendships.id, requesterId: friendships.requesterId, addresseeId: friendships.addresseeId }).from(friendships).where(and(eq(friendships.status, 'accepted'), or(eq(friendships.requesterId, target), eq(friendships.addresseeId, target))))
    const ids = rows.map(r => r.requesterId === target ? r.addresseeId : r.requesterId)
    if (!ids.length) return { friends: [] }
    const people = await db.select({ id: profiles.id, username: profiles.username, full_name: profiles.fullName, profile_picture: profiles.profilePicture }).from(profiles).where(or(...ids.map(id => eq(profiles.id, id))))
    return { friends: people.map(p => ({ ...p, friendshipId: rows.find(r => r.requesterId === p.id || r.addresseeId === p.id)?.id })) }
}

export async function getFollowers(userId: string) {
    if (!isValidUUID(userId)) return { followers: [] }
    const rows = await db.select({ id: follows.followerId }).from(follows).where(eq(follows.followingId, userId))
    if (!rows.length) return { followers: [] }
    const people = await db.select({ id: profiles.id, username: profiles.username, full_name: profiles.fullName, profile_picture: profiles.profilePicture }).from(profiles).where(or(...rows.map(r => eq(profiles.id, r.id))))
    return { followers: people }
}

export async function getFollowing(userId: string) {
    if (!isValidUUID(userId)) return { following: [] }
    const rows = await db.select({ id: follows.followingId }).from(follows).where(eq(follows.followerId, userId))
    if (!rows.length) return { following: [] }
    const people = await db.select({ id: profiles.id, username: profiles.username, full_name: profiles.fullName, profile_picture: profiles.profilePicture }).from(profiles).where(or(...rows.map(r => eq(profiles.id, r.id))))
    return { following: people }
}

// =====================================================
// BLOCK SYSTEM
// =====================================================

export async function blockUser(userId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(userId)) throw new Error("Invalid user ID")

    const supabase = await createClient()

    // Remove any existing friendship
    await supabase
        .from('friendships')
        .delete()
        .or(`and(requester_id.eq.${user.id},addressee_id.eq.${userId}),and(requester_id.eq.${userId},addressee_id.eq.${user.id})`)

    // Remove follows
    await supabase.from('follows').delete().eq('follower_id', user.id).eq('following_id', userId)
    await supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', user.id)

    // Add to blocked
    const { error } = await supabase
        .from('blocked_users')
        .insert({
            blocker_id: user.id,
            blocked_id: userId
        })

    if (error && error.code !== '23505') throw new Error("Failed to block user")

    revalidatePath('/dashboard')
    return { success: true }
}

export async function unblockUser(userId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(userId)) throw new Error("Invalid user ID")

    const supabase = await createClient()

    const { error } = await supabase
        .from('blocked_users')
        .delete()
        .eq('blocker_id', user.id)
        .eq('blocked_id', userId)

    if (error) throw new Error("Failed to unblock user")

    revalidatePath('/dashboard')
    return { success: true }
}

// =====================================================
// USER DISCOVERY
// =====================================================

export async function searchUsers(query: string, filters?: {
    nearby?: boolean
    hasBook?: string
    maxDistance?: number
}) {
    const user = await getUser()
    const sanitizedQuery = sanitizeFilterValue(query)
    if (!sanitizedQuery) return []
    const pattern = `%${sanitizedQuery}%`

    const conditions: any[] = [
        eq(profiles.profileVisibility, "public"),
        or(ilike(profiles.username, pattern), ilike(profiles.fullName, pattern)),
    ]
    if (user) conditions.push(ne(profiles.id, user.id))

    const rows = await db
        .select({
            id: profiles.id,
            username: profiles.username,
            full_name: profiles.fullName,
            profile_picture: profiles.profilePicture,
            bio: profiles.bio,
            location: profiles.location,
        })
        .from(profiles)
        .where(and(...conditions))
        .limit(20)

    if (filters?.hasBook) {
        const bookQuery = sanitizeFilterValue(filters.hasBook)
        if (bookQuery) {
            const bookPattern = `%${bookQuery}%`
            const owners = await db
                .select({ userId: books.userId })
                .from(books)
                .where(
                    and(
                        eq(books.lendingStatus, "available"),
                        or(ilike(books.title, bookPattern), ilike(books.isbn, bookPattern)),
                    ),
                )
            const ownerIds = new Set(owners.map((b) => b.userId))
            return rows.filter((u) => ownerIds.has(u.id))
        }
    }

    return rows.map((u) => ({
        ...u,
        city: null,
        country: null,
        latitude: null,
        longitude: null,
        reputation_score: null,
        total_books_lent: 0,
        lending_reputation: null,
    }))
}

export async function getUserProfile(userId: string) {
    if (!isValidUUID(userId)) return null

    const currentUser = await getUser()
    const isOwnProfile = currentUser?.id === userId

    let profile: any = null

    // 1. Check Neon database first
    try {
        const [neonProfile] = await db
            .select()
            .from(profiles)
            .where(eq(profiles.id, userId))
            .limit(1)

        if (neonProfile) {
            profile = {
                id: neonProfile.id,
                email: neonProfile.email,
                username: neonProfile.username,
                full_name: neonProfile.fullName,
                profile_picture: neonProfile.profilePicture,
                bio: neonProfile.bio,
                location: neonProfile.location,
                favorite_genre: neonProfile.favoriteGenre,
                whatsapp_number: neonProfile.whatsappNumber,
                facebook_url: neonProfile.facebookUrl,
                yearly_goal: neonProfile.yearlyGoal,
                current_year_count: neonProfile.currentYearCount,
                profile_visibility: neonProfile.profileVisibility || 'public',
                show_reading_activity: neonProfile.showReadingActivity,
                created_at: neonProfile.createdAt,
                updated_at: neonProfile.updatedAt,
            }
        }
    } catch {
        // Neon query fallback
    }

    // 2. Check Supabase fallback if configured
    if (!profile) {
        try {
            const supabase = await createClient()
            const { data } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', userId)
                .single()
            if (data) profile = data
        } catch {
            // Ignore
        }
    }

    // 3. Fallback for viewing own profile so user NEVER gets 404
    if (!profile && isOwnProfile && currentUser) {
        const rawName = currentUser.user_metadata?.name || currentUser.email?.split('@')[0] || 'Reader'
        const rawUsername = currentUser.email?.split('@')[0]?.replace(/[^a-zA-Z0-9_]/g, '') || 'reader'

        profile = {
            id: currentUser.id,
            email: currentUser.email || '',
            username: rawUsername,
            full_name: rawName,
            profile_picture: currentUser.user_metadata?.avatar_url || null,
            bio: 'Avid reader and book collector.',
            location: '',
            favorite_genre: 'Fiction',
            yearly_goal: 12,
            current_year_count: 0,
            profile_visibility: 'public',
            show_reading_activity: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        }

        // Persist to Neon
        try {
            await db.insert(profiles).values({
                id: currentUser.id,
                email: profile.email,
                username: `${rawUsername}_${currentUser.id.slice(0, 6)}`,
                fullName: rawName,
                profilePicture: profile.profile_picture,
            }).onConflictDoNothing()
        } catch {
            // non-critical
        }
    }

    if (!profile) return null

    // Check privacy
    if (!isOwnProfile && profile.profile_visibility === 'private') {
        return { id: profile.id, username: profile.username, profile_picture: profile.profile_picture, isPrivate: true }
    }

    // Check relationship stats gracefully
    let isFriend = false
    let isFollowing = false
    let friendshipStatus = null
    let followersCount = 0
    let followingCount = 0
    let badges: any[] = []
    let recentBooks: any[] = []

    try {
        if (currentUser && !isOwnProfile) {
            const [friendship] = await db
                .select({ id: friendships.id, status: friendships.status, requesterId: friendships.requesterId })
                .from(friendships)
                .where(
                    or(
                        and(eq(friendships.requesterId, currentUser.id), eq(friendships.addresseeId, userId)),
                        and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, currentUser.id)),
                    ),
                )
                .limit(1)

            if (friendship) {
                isFriend = friendship.status === 'accepted'
                friendshipStatus = {
                    id: friendship.id,
                    status: friendship.status,
                    isRequester: friendship.requesterId === currentUser.id
                }
            }

            const [follow] = await db
                .select({ id: follows.id })
                .from(follows)
                .where(and(eq(follows.followerId, currentUser.id), eq(follows.followingId, userId)))
                .limit(1)
            isFollowing = !!follow
        }

        const [[fCount], [folCount], rData] = await Promise.all([
            db.select({ value: count() }).from(follows).where(eq(follows.followingId, userId)),
            db.select({ value: count() }).from(follows).where(eq(follows.followerId, userId)),
            db
                .select({
                    id: books.id,
                    title: books.title,
                    author: books.author,
                    cover_image: books.coverImage,
                    reading_status: books.readingStatus,
                })
                .from(books)
                .where(eq(books.userId, userId))
                .orderBy(desc(books.updatedAt))
                .limit(6),
        ])

        followersCount = Number(fCount?.value || 0)
        followingCount = Number(folCount?.value || 0)
        badges = []
        recentBooks = rData
    } catch (e) {
        console.error("Failed to load profile relationship stats:", e)
    }

    if (!isOwnProfile && profile.profile_visibility === 'friends' && !isFriend) {
        return { id: profile.id, username: profile.username, profile_picture: profile.profile_picture, isFriendsOnly: true }
    }

    return {
        ...profile,
        followersCount,
        followingCount,
        badges,
        recentBooks,
        isOwnProfile,
        isFollowing: isFriend || isFollowing,
        isFriend,
        friendshipStatus
    }
}

// =====================================================
// ACTIVITY FEED
// =====================================================

export async function getActivityFeed(type: 'personal' | 'friends' | 'community' = 'community', page = 1) {
    const user = await getUser()
    const supabase = await createClient()
    const limit = 20
    const offset = (page - 1) * limit

    let query = supabase
        .from('activities')
        .select(`
            id,
            activity_type,
            created_at,
            metadata,
            user:user_id (id, username, full_name, profile_picture),
            book:book_id (id, title, author, cover_image),
            collection:collection_id (id, name),
            badge:badge_id (id, name, icon),
            related_user:related_user_id (id, username, full_name, profile_picture),
            likes:activity_likes(count),
            comments:activity_comments(count)
        `)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)

    if (type === 'personal' && user) {
        query = query.eq('user_id', user.id)
    } else if (type === 'friends' && user) {
        // Get friend IDs
        const { friends } = await getFriends()
        const friendIds = friends.map((f: any) => f.id)
        if (friendIds.length === 0) return []
        query = query.in('user_id', friendIds).eq('is_public', true)
    } else {
        query = query.eq('is_public', true)
    }

    const { data } = await query
    return data || []
}

export async function likeActivity(activityId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(activityId)) throw new Error("Invalid activity ID")

    const supabase = await createClient()

    const { error } = await supabase
        .from('activity_likes')
        .insert({ activity_id: activityId, user_id: user.id })

    if (error && error.code !== '23505') throw new Error("Failed to like")
    return { success: true }
}

export async function unlikeActivity(activityId: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(activityId)) throw new Error("Invalid activity ID")

    const supabase = await createClient()

    await supabase
        .from('activity_likes')
        .delete()
        .eq('activity_id', activityId)
        .eq('user_id', user.id)

    return { success: true }
}

export async function commentOnActivity(activityId: string, content: string) {
    const user = await getUser()
    if (!user) throw new Error("Unauthorized")

    if (!isValidUUID(activityId)) throw new Error("Invalid activity ID")

    const supabase = await createClient()

    const { error } = await supabase
        .from('activity_comments')
        .insert({
            activity_id: activityId,
            user_id: user.id,
            content
        })

    if (error) throw new Error("Failed to comment")

    revalidatePath('/dashboard')
    return { success: true }
}

// =====================================================
// USER SEARCH FOR MENTIONS
// =====================================================

export async function searchUsersForMention(query: string) {
    const user = await getUser()
    if (!user) return []

    const sanitizedQuery = sanitizeFilterValue(query)
    if (!sanitizedQuery || sanitizedQuery.length < 1) return []
    const pattern = `%${sanitizedQuery}%`

    // Get user's friends and following for priority matching
    const friendRows = await db
        .select({ requesterId: friendships.requesterId, addresseeId: friendships.addresseeId })
        .from(friendships)
        .where(
            and(
                eq(friendships.status, "accepted"),
                or(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, user.id)),
            ),
        )
    const followingRows = await db
        .select({ followingId: follows.followingId })
        .from(follows)
        .where(eq(follows.followerId, user.id))

    const connectedIds = new Set<string>()
    for (const c of friendRows) {
        connectedIds.add(c.requesterId === user.id ? c.addresseeId : c.requesterId)
    }
    for (const f of followingRows) connectedIds.add(f.followingId)

    const rows = await db
        .select({
            id: profiles.id,
            username: profiles.username,
            full_name: profiles.fullName,
            profile_picture: profiles.profilePicture,
        })
        .from(profiles)
        .where(
            and(
                ne(profiles.id, user.id),
                or(ilike(profiles.username, pattern), ilike(profiles.fullName, pattern)),
            ),
        )
        .limit(10)

    // Sort: connected users first, then alphabetically
    return rows
        .sort((a, b) => {
            const aConnected = connectedIds.has(a.id)
            const bConnected = connectedIds.has(b.id)
            if (aConnected && !bConnected) return -1
            if (!aConnected && bConnected) return 1
            return (a.full_name || a.username).localeCompare(b.full_name || b.username)
        })
        .slice(0, 8)
}

export async function processMentions(
    text: string,
    relatedId: string,
    type: 'post' | 'comment',
    currentUserId: string
) {
    const mentionRegex = /@(\w+)/g
    const matches = text.match(mentionRegex)
    if (!matches) return

    const usernames = [...new Set(matches.map(m => m.slice(1)))] // Remove @ and duplicates
    if (usernames.length === 0) return

    const supabase = await createClient()

    // Find users by username
    const { data: users } = await supabase
        .from('profiles')
        .select('id, username')
        .in('username', usernames)

    if (!users || users.length === 0) return

    // Create notifications in a single bulk insert instead of N queries
    const notificationsToCreate = users
        .filter(u => u.id !== currentUserId)
        .map(u => ({
            userId: u.id,
            type: 'info',
            message: type === 'post' ? 'mentioned you in a post' : 'mentioned you in a comment',
            link: `/dashboard/feed?id=${relatedId}`,
            options: {
                relatedUserId: currentUserId,
                relatedPostId: type === 'post' ? relatedId : undefined,
                relatedCommentId: type === 'comment' ? relatedId : undefined,
                category: type === 'post' ? 'mention_post' : 'mention_comment'
            }
        }))

    await createNotificationsBulk(notificationsToCreate)
}
