import { db } from "@/lib/db"
import { libraryRequests, profiles } from "@/lib/db/schema"
import { getUser } from "@/lib/supabase/server"
import { and, desc, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { Button } from "@/components/ui/button"

async function updateRequest(formData: FormData) {
    "use server"
    const user = await getUser()
    const id = String(formData.get("id") || "")
    const status = String(formData.get("status") || "")
    if (!user || !id || !["approved", "declined"].includes(status)) return
    await db.update(libraryRequests).set({ status }).where(and(eq(libraryRequests.id, id), eq(libraryRequests.ownerId, user.id)))
    revalidatePath("/dashboard/requests")
}

export default async function RequestsPage() {
    const user = await getUser()
    if (!user) return null
    const requests = await db.select({ request: libraryRequests, requester: profiles.fullName })
        .from(libraryRequests).leftJoin(profiles, eq(libraryRequests.requesterId, profiles.id))
        .where(and(eq(libraryRequests.ownerId, user.id), eq(libraryRequests.status, "open")))
        .orderBy(desc(libraryRequests.createdAt))
    return <div className="space-y-6"><div><h1 className="text-3xl font-bold">Book Requests</h1><p className="text-muted-foreground">আপনার library-এর বইয়ের request approve বা decline করুন।</p></div>
        <div className="space-y-3">{requests.map(({ request, requester }) => <div key={request.id} className="rounded-xl border bg-card p-4 flex items-center justify-between gap-4"><div><p className="font-semibold">{request.title}</p><p className="text-sm text-muted-foreground">Requested by {requester || "A reader"} · {request.author}</p></div><div className="flex gap-2"><form action={updateRequest}><input type="hidden" name="id" value={request.id} /><input type="hidden" name="status" value="approved" /><Button size="sm" type="submit">Approve</Button></form><form action={updateRequest}><input type="hidden" name="id" value={request.id} /><input type="hidden" name="status" value="declined" /><Button size="sm" variant="outline" type="submit">Decline</Button></form></div></div>)}{!requests.length && <p className="text-muted-foreground">কোনো pending request নেই।</p>}</div></div>
}
