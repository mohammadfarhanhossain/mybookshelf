"use server"
import { revalidatePath } from "next/cache"
import { and, desc, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { posts, postLikes, postBookmarks, postReposts } from "@/lib/db/schema"
import { getUser } from "@/lib/supabase/server"
export async function likePost(postId:string){const u=await getUser();if(!u)throw new Error('Unauthorized');await db.insert(postLikes).values({postId,userId:u.id}).onConflictDoNothing();return{success:true}}
export async function unlikePost(postId:string){const u=await getUser();if(!u)throw new Error('Unauthorized');await db.delete(postLikes).where(and(eq(postLikes.postId,postId),eq(postLikes.userId,u.id)));return{success:true}}
export async function bookmarkPost(postId:string){const u=await getUser();if(!u)throw new Error('Unauthorized');await db.insert(postBookmarks).values({postId,userId:u.id}).onConflictDoNothing();return{success:true}}
export async function unbookmarkPost(postId:string){const u=await getUser();if(!u)throw new Error('Unauthorized');await db.delete(postBookmarks).where(and(eq(postBookmarks.postId,postId),eq(postBookmarks.userId,u.id)));return{success:true}}
export async function repostPost(postId:string,quote?:string){const u=await getUser();if(!u)throw new Error('Unauthorized');await db.insert(postReposts).values({originalPostId:postId,userId:u.id,quote:quote?.trim()||null}).onConflictDoNothing();revalidatePath('/dashboard/feed');return{success:true,error:undefined}}
export async function unrepost(postId:string){const u=await getUser();if(!u)throw new Error('Unauthorized');await db.delete(postReposts).where(and(eq(postReposts.originalPostId,postId),eq(postReposts.userId,u.id)));revalidatePath('/dashboard/feed');return{success:true}}
export async function getBookmarkedPosts(_cursor?:string,limit=20){const u=await getUser();if(!u)return{posts:[],nextCursor:undefined};const rows=await db.select({post:posts,bookmarkId:postBookmarks.id}).from(postBookmarks).innerJoin(posts,eq(posts.id,postBookmarks.postId)).where(eq(postBookmarks.userId,u.id)).orderBy(desc(postBookmarks.createdAt)).limit(limit);return{posts:rows.map(x=>x.post),nextCursor:undefined}}
