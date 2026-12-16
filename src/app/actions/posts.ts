"use server"

/**
 * P2-10: Posts action facade.
 * Business logic is decomposed into sub-modules:
 * - src/app/actions/posts/comments.ts
 * - src/app/actions/posts/interactions.ts
 * - src/app/actions/posts/feed.ts
 */

import * as comments from "./posts/comments"
import * as interactions from "./posts/interactions"
import * as feed from "./posts/feed"

export async function addComment(postId: string, content: string, parentId?: string) {
    return comments.addComment(postId, content, parentId)
}

export async function deleteComment(commentId: string) {
    return comments.deleteComment(commentId)
}

export async function toggleCommentLike(commentId: string) {
    return comments.toggleCommentLike(commentId)
}

export async function getPostComments(postId: string) {
    return comments.getPostComments(postId)
}

export async function likePost(postId: string) {
    return interactions.likePost(postId)
}

export async function unlikePost(postId: string) {
    return interactions.unlikePost(postId)
}

export async function bookmarkPost(postId: string) {
    return interactions.bookmarkPost(postId)
}

export async function unbookmarkPost(postId: string) {
    return interactions.unbookmarkPost(postId)
}

export async function repostPost(postId: string, quote?: string) {
    return interactions.repostPost(postId, quote)
}

export async function unrepost(postId: string) {
    return interactions.unrepost(postId)
}

export async function getBookmarkedPosts(cursor?: string, limit: number = 20) {
    return interactions.getBookmarkedPosts(cursor, limit)
}

export async function createPost(data: {
    content: string
    visibility: "public" | "connections" | "private"
    bookId?: string
}) {
    return feed.createPost(data)
}

export async function deletePost(postId: string) {
    return feed.deletePost(postId)
}

export async function getFeed(mode: 'global' | 'connections', cursor?: string, limit: number = 20) {
    return feed.getFeed(mode, cursor, limit)
}

export async function getUserPosts(userId: string, cursor?: string, limit: number = 20) {
    return feed.getUserPosts(userId, cursor, limit)
}
