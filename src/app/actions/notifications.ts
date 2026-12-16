"use server"
import { and, desc, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { notifications } from "@/lib/db/schema"
import { getUser } from "@/lib/supabase/server"
export async function getNotifications(){const u=await getUser();if(!u)return[];const rows=await db.select().from(notifications).where(eq(notifications.userId,u.id)).orderBy(desc(notifications.createdAt)).limit(20);return rows.map(n=>({...n,message:n.message||n.title,_id:n.id,user_id:n.userId,is_read:n.isRead,created_at:n.createdAt,notification_category:n.type}))}
export async function markAsRead(id:string){const u=await getUser();if(!u)return;await db.update(notifications).set({isRead:true}).where(and(eq(notifications.id,id),eq(notifications.userId,u.id)));revalidatePath('/dashboard')}
export async function markAllAsRead(){const u=await getUser();if(!u)return;await db.update(notifications).set({isRead:true}).where(and(eq(notifications.userId,u.id),eq(notifications.isRead,false)));revalidatePath('/dashboard')}
export async function createNotification(userId:string,type:string,message:string,link?:string,options?:{relatedUserId?:string;relatedPostId?:string;relatedFriendshipId?:string;relatedBookRequestId?:string;relatedCommentId?:string;category?:string}){await db.insert(notifications).values({userId,type:options?.category||type,title:message,message,link:link||null})}
export async function createNotificationsBulk(items:Array<{userId:string;type:string;message:string;link?:string;options?:{category?:string}}>){if(!items.length)return;await db.insert(notifications).values(items.map(n=>({userId:n.userId,type:n.options?.category||n.type,title:n.message,message:n.message,link:n.link||null})))}
