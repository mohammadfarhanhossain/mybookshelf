import { createClient, getUser, getUserWithProfile } from "@/lib/supabase/server"
import { ProfileForm } from "@/components/settings/profile-form"
import { PrivacySettings } from "@/components/settings/privacy-settings"
import { ReadingPreferences } from "@/components/settings/reading-preferences"
import { NotificationSettings } from "@/components/settings/notification-settings"
import { SettingsTabs } from "@/components/settings/settings-tabs"
import { Separator } from "@/components/ui/separator"

export default async function SettingsPage() {
    const userWithProfile = await getUserWithProfile()
    if (!userWithProfile) return null

    const profile = userWithProfile.profile || {
        full_name: userWithProfile.user_metadata?.name || "Reader",
        profile_picture: userWithProfile.user_metadata?.avatar_url || "",
        bio: "",
        location: "",
        favorite_genre: "",
        profile_visibility: "public",
        show_reading_activity: true,
        show_lending_history: true,
        show_collections: true,
        allow_messages_from: "everyone",
        yearly_goal: 12,
        favorite_authors: [],
        reading_interests: [],
        email_notifications: true,
        push_notifications: false,
        reading_reminders: true,
        social_notifications: true,
    }

    // Profile form values
    const profileDefaults = {
        full_name: profile.full_name || "",
        profile_picture: profile.profile_picture || "",
        bio: profile.bio || "",
        location: profile.location || "",
        favorite_genre: profile.favorite_genre || "",
    }

    // Privacy settings values
    const privacyDefaults = {
        profile_visibility: profile.profile_visibility || "public",
        show_reading_activity: profile.show_reading_activity ?? true,
        show_lending_history: profile.show_lending_history ?? true,
        show_collections: profile.show_collections ?? true,
        allow_messages_from: profile.allow_messages_from || "everyone",
    }

    // Reading preferences values
    const preferencesDefaults = {
        yearly_goal: profile.yearly_goal || 12,
        favorite_authors: profile.favorite_authors || [],
        reading_interests: profile.reading_interests || [],
    }

    // Notification settings values
    const notificationDefaults = {
        email_notifications: profile.email_notifications ?? true,
    }

    return (
        <div className="space-y-6 max-w-4xl">
            <div>
                <h2 className="text-2xl font-bold tracking-tight">Settings</h2>
                <p className="text-muted-foreground">
                    Manage your account settings and preferences.
                </p>
            </div>
            <Separator />
            <SettingsTabs
                profileTab={
                    <div className="space-y-6">
                        <div>
                            <h3 className="text-lg font-medium">Profile</h3>
                            <p className="text-sm text-muted-foreground">
                                This is how others will see you on the site.
                            </p>
                        </div>
                        <ProfileForm defaultValues={profileDefaults} />
                    </div>
                }
                privacyTab={<PrivacySettings defaultValues={privacyDefaults} />}
                preferencesTab={<ReadingPreferences defaultValues={preferencesDefaults} />}
                notificationsTab={<NotificationSettings defaultValues={notificationDefaults} />}
            />
        </div>
    )
}
