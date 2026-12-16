"use server"
import { ilike, inArray, ne } from "drizzle-orm"
import { db } from "@/lib/db"
import { profiles } from "@/lib/db/schema"
import { getUser } from "@/lib/supabase/server"
import { createNotificationsBulk } from "./notifications"
export async function searchUsersForMention(query:string){const u=await getUser();if(!u||!query.trim())return[];return db.select({id:profiles.id,username:profiles.username,full_name:profiles.fullName,profile_picture:profiles.profilePicture}).from(profiles).where(ilike(profiles.username,`%${query.trim()}%`)).limit(8)}
export async function processMentions(text:string,relatedId:string,type:'post'|'comment',currentUserId:string){const names=[...new Set((text.match(/@(\w+)/g)||[]).map(x=>x.slice(1)))];if(!names.length)return;const users=await db.select({id:profiles.id,username:profiles.username}).from(profiles).where(inArray(profiles.username,names));const items=users.filter(x=>x.id!==currentUserId).map(x=>({userId:x.id,type:'info',message:type==='post'?'You were mentioned in a post':'You were mentioned in a comment',link:`/dashboard/feed?id=${relatedId}`,options:{category:type==='post'?'mention_post':'mention_comment'}}));await createNotificationsBulk(items)}
