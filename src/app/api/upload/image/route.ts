import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { uploadedImages } from "@/lib/db/schema"
import { getUser } from "@/lib/supabase/server"

const MAX_BYTES = 3 * 1024 * 1024
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"])

export async function POST(request: Request) {
    const user = await getUser()
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    try {
        const formData = await request.formData()
        const file = formData.get("file")
        if (!(file instanceof File)) {
            return NextResponse.json({ error: "No image file provided" }, { status: 400 })
        }
        if (!ALLOWED_TYPES.has(file.type)) {
            return NextResponse.json({ error: "Unsupported image type" }, { status: 400 })
        }
        if (file.size === 0 || file.size > MAX_BYTES) {
            return NextResponse.json({ error: "Image must be less than 3MB" }, { status: 400 })
        }

        const buffer = Buffer.from(await file.arrayBuffer())
        const [row] = await db
            .insert(uploadedImages)
            .values({
                userId: user.id,
                mimeType: file.type,
                sizeBytes: buffer.length,
                data: buffer.toString("base64"),
            })
            .returning({ id: uploadedImages.id })

        return NextResponse.json({ url: `/api/images/${row.id}`, id: row.id })
    } catch (error) {
        console.error("Image upload failed:", error)
        return NextResponse.json({ error: "Upload failed" }, { status: 500 })
    }
}
