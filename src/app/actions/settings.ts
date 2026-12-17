"use server"

import { getUser } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { profiles } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { normalizeFacebookUrl, normalizeWhatsAppNumber } from "@/lib/contact"

export async function updateProfile(data: any) {
    try {
        const user = await getUser()
        if (!user) {
            throw new Error("Unauthorized")
        }

        const fullName = typeof data.full_name === "string" ? data.full_name.trim() : ""
        if (fullName.length < 2) {
            throw new Error("Name must be at least 2 characters")
        }

        const rawWhatsApp = typeof data.whatsapp_number === "string" ? data.whatsapp_number.trim() : ""
        const whatsappNumber = rawWhatsApp ? normalizeWhatsAppNumber(rawWhatsApp) : null
        if (rawWhatsApp && !whatsappNumber) {
            throw new Error("Please enter a valid WhatsApp number")
        }

        const rawFacebook = typeof data.facebook_url === "string" ? data.facebook_url.trim() : ""
        const facebookUrl = rawFacebook ? normalizeFacebookUrl(rawFacebook) : null
        if (rawFacebook && !facebookUrl) {
            throw new Error("Please enter a valid Facebook profile link")
        }

        await db.update(profiles).set({
            fullName,
            profilePicture: data.profile_picture || null,
            bio: data.bio || null,
            location: data.location || null,
            favoriteGenre: data.favorite_genre || null,
            whatsappNumber,
            facebookUrl,
            updatedAt: new Date(),
        }).where(eq(profiles.id, user.id))

        revalidatePath("/dashboard/settings")
        return { success: true }
    } catch (error) {
        console.error("Failed to update profile:", error)
        throw new Error("Failed to update profile")
    }
}

export async function updatePrivacySettings(data: {
    profile_visibility: string
    show_reading_activity: boolean
    show_lending_history: boolean
    show_collections: boolean
    allow_messages_from: string
}) {
    try {
        const user = await getUser()
        if (!user) {
            throw new Error("Unauthorized")
        }

        await db.update(profiles).set({ profileVisibility: data.profile_visibility, showReadingActivity: data.show_reading_activity, showLendingHistory: data.show_lending_history, showCollections: data.show_collections, allowMessagesFrom: data.allow_messages_from, updatedAt: new Date() }).where(eq(profiles.id, user.id))

        revalidatePath("/dashboard/settings")
        return { success: true }
    } catch (error) {
        console.error("Failed to update privacy settings:", error)
        throw new Error("Failed to update privacy settings")
    }
}

export async function updateReadingPreferences(data: {
    yearly_goal: number
    favorite_authors: string[]
    reading_interests: string[]
}) {
    try {
        const user = await getUser()
        if (!user) {
            throw new Error("Unauthorized")
        }

        await db.update(profiles).set({ yearlyGoal: data.yearly_goal, favoriteAuthors: data.favorite_authors, readingInterests: data.reading_interests, updatedAt: new Date() }).where(eq(profiles.id, user.id))

        revalidatePath("/dashboard/settings")
        return { success: true }
    } catch (error) {
        console.error("Failed to update reading preferences:", error)
        throw new Error("Failed to update reading preferences")
    }
}

export async function updateNotificationSettings(data: {
    email_notifications: boolean
}) {
    try {
        const user = await getUser()
        if (!user) {
            throw new Error("Unauthorized")
        }

        await db.update(profiles).set({ emailNotifications: data.email_notifications, updatedAt: new Date() }).where(eq(profiles.id, user.id))

        revalidatePath("/dashboard/settings")
        return { success: true }
    } catch (error) {
        console.error("Failed to update notification settings:", error)
        throw new Error("Failed to update notification settings")
    }
}

const PROFILE_SELECT_COLUMNS = `
    id, email, username, full_name, profile_picture, bio, location,
    favorite_genre, email_notifications, dark_mode, language,
    default_lending_period, yearly_goal, current_year_count,
    profile_visibility, created_at, updated_at
`

export async function getProfile() {
    try {
        const user = await getUser()
        if (!user) {
            return null
        }

        const [profile] = await db.select().from(profiles).where(eq(profiles.id, user.id)).limit(1)
        return profile || null
    } catch (error) {
        console.error("Failed to get profile:", error)
        return null
    }
}
