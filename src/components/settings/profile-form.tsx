"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useTransition } from "react"
import { toast } from "sonner"
import { updateProfile } from "@/app/actions/settings"
import { ImageUpload } from "@/components/upload/image-upload"
import { Button } from "@/components/ui/button"
import {
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { isValidFacebookUrl, isValidWhatsAppNumber } from "@/lib/contact"

const profileSchema = z.object({
    full_name: z.string().min(2, "Name must be at least 2 characters"),
    profile_picture: z.string().optional(),
    bio: z.string().max(300, "Bio must be less than 300 characters").optional(),
    location: z.string().max(100).optional(),
    favorite_genre: z.string().max(50).optional(),
    whatsapp_number: z
        .string()
        .max(24, "WhatsApp number is too long")
        .optional()
        .refine((value) => isValidWhatsAppNumber(value), {
            message: "Enter a valid WhatsApp number (e.g. 01712345678 or +8801712345678)",
        }),
    facebook_url: z
        .string()
        .max(200, "Facebook link is too long")
        .optional()
        .refine((value) => isValidFacebookUrl(value), {
            message: "Enter a valid Facebook profile link (e.g. https://facebook.com/your.name)",
        }),
})

interface ProfileFormProps {
    defaultValues: {
        full_name?: string
        profile_picture?: string
        bio?: string
        location?: string
        favorite_genre?: string
        whatsapp_number?: string
        facebook_url?: string
    }
}

export function ProfileForm({ defaultValues }: ProfileFormProps) {
    const [isPending, startTransition] = useTransition()
    const form = useForm<z.infer<typeof profileSchema>>({
        resolver: zodResolver(profileSchema),
        defaultValues: {
            full_name: defaultValues.full_name || "",
            profile_picture: defaultValues.profile_picture || "",
            bio: defaultValues.bio || "",
            location: defaultValues.location || "",
            favorite_genre: defaultValues.favorite_genre || "",
            whatsapp_number: defaultValues.whatsapp_number || "",
            facebook_url: defaultValues.facebook_url || "",
        },
    })

    function onSubmit(data: z.infer<typeof profileSchema>) {
        startTransition(async () => {
            try {
                await updateProfile(data)
                toast.success("Profile updated")
            } catch (error) {
                toast.error("Failed to update profile")
            }
        })
    }

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
                <FormField
                    control={form.control}
                    name="profile_picture"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Profile Picture</FormLabel>
                            <FormControl>
                                <div className="max-w-md">
                                    <ImageUpload
                                        value={field.value}
                                        onChange={field.onChange}
                                    />
                                </div>
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />

                <FormField
                    control={form.control}
                    name="full_name"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Full Name</FormLabel>
                            <FormControl>
                                <Input placeholder="Your name" {...field} />
                            </FormControl>
                            <FormDescription>
                                This is your public display name.
                            </FormDescription>
                            <FormMessage />
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="bio"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Bio</FormLabel>
                            <FormControl>
                                <Textarea
                                    placeholder="Tell us a little bit about yourself"
                                    className="resize-none"
                                    {...field}
                                />
                            </FormControl>
                            <FormDescription>
                                You can include your reading interests here.
                            </FormDescription>
                            <FormMessage />
                        </FormItem>
                    )}
                />
                <div className="grid gap-4 md:grid-cols-2">
                    <FormField
                        control={form.control}
                        name="location"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Location</FormLabel>
                                <FormControl>
                                    <Input placeholder="City, Country" {...field} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="favorite_genre"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Favorite Genre</FormLabel>
                                <FormControl>
                                    <Input placeholder="e.g. Science Fiction" {...field} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                </div>

                <div className="space-y-4">
                    <div>
                        <h3 className="text-lg font-medium">Contact for Lending & Borrowing</h3>
                        <p className="text-sm text-muted-foreground">
                            Optional. When you set these, signed-in readers can reach you on WhatsApp or Facebook
                            about a book you own or want to borrow. Leave them blank to only use in-app messages.
                        </p>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                        <FormField
                            control={form.control}
                            name="whatsapp_number"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>WhatsApp Number</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="tel"
                                            inputMode="tel"
                                            placeholder="01712345678"
                                            autoComplete="tel"
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormDescription>
                                        Shown as a WhatsApp chat button on your profile and on your books.
                                    </FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="facebook_url"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Facebook Profile Link</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="url"
                                            inputMode="url"
                                            placeholder="https://facebook.com/your.profile"
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormDescription>
                                        Full link to your Facebook profile.
                                    </FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>
                </div>

                <Button type="submit" disabled={isPending}>
                    {isPending ? "Saving..." : "Update Profile"}
                </Button>
            </form>
        </Form>
    )
}
