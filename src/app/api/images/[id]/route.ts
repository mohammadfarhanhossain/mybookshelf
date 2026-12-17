import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { uploadedImages } from "@/lib/db/schema"
import { isValidUUID } from "@/lib/utils"

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!isValidUUID(id)) {
        return new Response("Not found", { status: 404 })
    }

    try {
        const [image] = await db
            .select({ mimeType: uploadedImages.mimeType, data: uploadedImages.data })
            .from(uploadedImages)
            .where(eq(uploadedImages.id, id))
            .limit(1)

        if (!image) {
            return new Response("Not found", { status: 404 })
        }

        const bytes = Buffer.from(image.data, "base64")
        return new Response(new Uint8Array(bytes), {
            headers: {
                "Content-Type": image.mimeType,
                "Content-Length": String(bytes.length),
                "Cache-Control": "public, max-age=31536000, immutable",
            },
        })
    } catch (error) {
        console.error("Image fetch failed:", error)
        return new Response("Internal error", { status: 500 })
    }
}
